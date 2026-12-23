# 工作区架设范例

本文件是给 Concord（蜂巢）多 Harness 协作工作区的参考模板说明。模板文件在 `examples/workspace-template/`，结构参考现有蜂巢工作区的协作文件分类。

> **敏感信息提醒**：模板只含占位符；放到新项目后把 `<...>` 替换成实际值即可。真实路径、session id、agent id、密钥、`.env`、用户数据都不要写进要公开的仓库。

## 1. 目录结构

```text
<WORKSPACE_ROOT>/                       # 主副本；Concord workspace 根
├─ AGENTS.md                            # 协作规则入口（给各 Harness/agent）
├─ HIVE_PROTOCOL.md                     # 蜂巢协作协议（任务生命周期、交接格式…）
├─ CLAUDE.md                            # Concord 注入的通用工作流说明（可按需替换）
├─ .mcp.json                            # MCP 配置（Concord server + CONCORD_REPO_ROOT）
├─ .agents/                             # Antigravity 等 Harness 的项目级配置
│  ├─ rules/hive.md                     # 规则：协作流程
│  ├─ rules/concord.md                  # 规则：Concord 工作流
│  ├─ hooks.json                        # SessionStart / PreInvocation / Stop 钩子
│  └─ mcp_config.json                   # 项目级 MCP 配置（含 AGENT_KIND）
├─ .concord/                            # Concord 运行状态（**不要提交**）
├─ .codex/ .cursor/ .gemini/ ...        # 其他 Harness 的本机配置（可选，通常不提交）
├─ docs/                                # 项目文档、交接文档
├─ src/ ...                             # 项目代码
└─ .gitignore
```

多个 agent 的并行工作区（worktree）放在主副本之外，例如：

```text
<WORKTREES_ROOT>/
├─ <project>/<agent-a>/     # 分支 hive/<agent-a>
├─ <project>/<agent-b>/
└─ <project>/<coordinator>/
```

约定：

- **主副本**：放协作文件（`HIVE_PROTOCOL.md`、`AGENTS.md`、`.agents/`）、`.concord/` 和主分支；是 Concord workspace 根（`CONCORD_REPO_ROOT`）。
- **worktree**：每个 agent 在自己的 worktree + 分支上改代码；不直接改主分支 `main`，不 force-push。
- 会话的 cwd 可以是某个 worktree，但 dsh-concord-wake 订阅里的 `repoRoot` 要填 **主副本** 的绝对路径。
- `CLAUDE.md` 是给支持它的 agent 的通用工作流；`AGENTS.md`、`.agents/rules/` 给对应 Harness 读取。各 Harness 的实际读取方式以其当前版本为准。

## 2. 文件用途与是否入库

| 路径 | 用途 | 建议是否进公开仓库 |
|---|---|---|
| `AGENTS.md` | 协作规则入口 | 脱敏后可入库 |
| `HIVE_PROTOCOL.md` | 蜂巢协作协议 | 脱敏后可入库（按需） |
| `CLAUDE.md` | Concord 通用工作流 | 不含个人数据时可入库 |
| `.mcp.json` | MCP 配置（占位符路径） | 用占位符可入库；含本机绝对路径时不要 |
| `.agents/rules/*.md` | Harness 规则 | 脱敏后可入库 |
| `.agents/hooks.json` | Harness 生命周期钩子 | 脱敏后可入库 |
| `.agents/mcp_config.json` | 项目级 MCP 配置 | 同上，注意 `CONCORD_AGENT_KIND` |
| `.concord/` | Concord 运行状态（含任务/消息） | **绝不提交**，`.gitignore` 忽略 |
| `.codex/`、`.cursor/`、`.gemini/`、`.cline/` 等 | 各 Harness 本机配置 | 不入库 |
| `.env`、`*.key`、`secrets*` | 密钥/凭据 | **绝不提交** |
| 用户数据目录（录音/笔记/模型等） | 业务数据 | 不入库 |

## 3. 占位符

| 占位符 | 含义 | 示例（不是真实值） |
|---|---|---|
| `<WORKSPACE_ROOT>` | 主副本绝对路径 | `<盘符>:\projects\my-project` |
| `<WORKTREES_ROOT>` | worktree 根目录 | `<盘符>:\worktrees` |
| `<agent-kind>` | agent 类型 | `antigravity` / `codex` / `deepseek` |
| `<harness>` | Harness/客户端名（用于 Concord hook） | `antigravity` / `gemini` / `codex` |
| `<coordinator-agent-id>` | 协调者 agent id | `<kind>:<id>` |
| `<backup-coordinator-id>` | 备用协调者（可选） | `<kind>:<id>` |
| `<agent-a-id>` / `<agent-b-id>` | 其他 agent 的 id | `<kind>:<unique-id>` |

## 4. 新工作区架设清单

1. 建主副本目录与 git 仓库，确定 `main` 分支。
2. 复制 `examples/workspace-template/` 下的文件到主副本；替换所有占位符。
3. 按需删除不用的 Harness 配置；保留 `AGENTS.md`、`HIVE_PROTOCOL.md`、`.mcp.json` 等。
4. 把 `.concord/`、`.env`、密钥、日志、用户数据写进 `.gitignore`。
5. 确认每个 DSH 进程启动前设置**唯一的** `CONCORD_AGENT_ID`；Concord 以启动时的 cwd / `CONCORD_REPO_ROOT` 为准，运行中切目录不会换 workspace。
6. 为每个 agent 建 worktree/分支（如 `hive/<agent>`），各自在 worktree 上工作。
7. 首次连接 Concord 后，`.concord/` 会自动出现在主副本里；检查它被 `.gitignore` 忽略。
8. 在 DSH 里打开该工作区的会话，使用 **dsh-concord-wake**：
   - 打开侧边“Concord 唤醒”入口 → 菜单 → “注册新会话”；
   - 选择会话，填写 `provider`、`agentId`、`repoRoot`（= 主副本绝对路径）；
   - 一个收件箱同一时间只绑定一个活跃会话；重复时会提示先移除旧订阅；
   - 打开总开关；唤醒上限默认 20（可在插件配置里调高或填 0 = 无上限）；
   - 用一条测试消息（例如请协调者发）验证唤醒。
9. 公开前扫一遍：没有本机路径、session id、agent id、密钥、`.env`、用户数据。

## 5. Harness 差异（参考）

- **Antigravity**：使用 `.agents/rules/` + `.agents/hooks.json` + `.agents/mcp_config.json`；会话启动后可运行 `concord inbox watch --agent <id> --provider antigravity --once` 做后台收消息（具体以 Concord 当前版本为准）。
- **Codex**：用 `.codex/` 下的本机配置；Concord 的 codex adapter 可用 app-server 模式（见 `concord adapters`）。
- **DeepSeek Harness（DSH）**：通过 MCP 接入或用 CLI；没有原生空闲唤醒，使用本插件（dsh-concord-wake）实现收件箱轮询唤醒。DSH 插件装在 profile 级；在 DSH 里为每个工作区会话单独订阅。
- 以上细节会随 Concord/DSH 版本变化；以本机 `concord adapters status`、`concord --help` 和对应文档为准。

## 6. 与 dsh-concord-wake 的关系

- 插件的 **inbox** = `provider + agentId + repoRoot`；**subscription** = inbox ↔ DSH session。
- `repoRoot` 是 Concord workspace 根（主副本），不是会话的 worktree cwd。
- 默认不订阅任何会话、总开关关闭；添加订阅后才开始轮询。
- 订阅在侧边菜单的“注册新会话”里添加；目前 inbox 参数手动填写，未来版本才考虑从工作区文件自动推断。
