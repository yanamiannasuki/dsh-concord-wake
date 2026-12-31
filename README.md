> **敏感信息红线（每次修改本仓库前必读）**
>
> 本仓库准备公开到 GitHub（public）。任何文件、提交、示例、注释、测试数据中都**不得**留下敏感信息：本机绝对路径、用户名、计算机名、真实 session id / agent id、API Key、令牌、个人数据、日志、截图、构建产物。
>
> 开发时用到的真实路径、id、地址一律用占位符（如 `<WORKSPACE_ROOT>`、`<SESSION_ID>`、`<AGENT_ID>`、`<PROVIDER>`）。本机的真实配置只写在用户目录的状态文件或 profile 配置里，不写进仓库。提交前 grep 检查一遍并保持工作树干净。

# dsh-concord-wake

A DeepSeek Harness (DSH) plugin that watches the Concord durable inbox and **wakes selected DSH sessions** when new messages arrive. It delivers messages through DSH's built-in schedule service, so the agent handles them in its existing conversation context and decides itself whether to reply.

一个 DeepSeek Harness（DSH）插件：轮询 Concord 持久收件箱，有新消息时通过 DSH 内置的 schedule 服务唤醒被选中的会话。消息进入原对话上下文，由 agent 自行判断处理与回复；插件不自动回复。空闲时不调用模型，也不向模型注入任何工具。

- Requires DSH `0.4.0-rc.2` (`engines.dsh: ^0.4.0-rc.2`) and the Concord CLI with a durable inbox on the same machine. (DSH 0.3.x users should stay on `dsh-concord-wake@0.1.1`.)
- Off by default. Nothing is polled or drained until you turn the system switch on.
- No agent tools are registered: zero tool-schema tokens in any session.
- State file (not in this repo): `<DSH_HOME or ~/.dsh>/concord-wake/state.json`.
- Sidebar entry: bottom of the left sidebar, `Concord 唤醒` / `Concord wake`. Click it to open the menu.

## Install

### From npm (recommended)

After the package is published to npm (`dsh-concord-wake`):

- DSH Desktop: **Plugins** → **Add plugin** → enter `dsh-concord-wake` → install / enable.
- DSH web profile: `dsh plugin --profile web add dsh-concord-wake` (use the profile name your host uses).

### From GitHub source

- DSH Desktop: **Plugins** → **Add plugin** → use the repository URL / local directory.
- CLI: `dsh plugin --profile web add github:yanamiannasuki/dsh-concord-wake`.

### From a local checkout

From the DSH **Plugins** page, add this directory as a local plugin:

1. Open **Plugins** → **Add plugin** → choose this repository directory (the folder containing `package.json`).
2. Enable the `dsh-concord-wake` bundle if it is not enabled yet.
3. Reload the page if the sidebar entry is not there yet (client plugin updates need a page reload).

Repository: <https://github.com/yanamiannasuki/dsh-concord-wake>

Requires DSH 0.4.0-rc.2 on Windows x64 (desktop profile). The plugin uses the following Host services: `schedule`, `webServer`, `sessionController` (optional, for the session list), and the Concord CLI via a child process. Version 0.1.2 is the DSH `^0.4.0-rc.2` compatibility release; version 0.1.1 remains for DSH 0.3.x.

## Use

1. Click **Concord 唤醒** at the bottom of the left sidebar.
2. Click **注册新会话 / Register conversation** and fill in:
   - **Conversation**: pick an existing DSH session from the list or paste its `session-...` id;
   - **Display name** (optional): defaults to the session title;
   - **provider**: e.g. `deepseek`;
   - **agentId**: the Concord agent id, e.g. `<kind>:<name>`;
   - **repoRoot**: absolute path of the Concord workspace root (the main copy, not a worktree).
3. Turn on the **system switch** in the menu. The plugin now polls that inbox every 15 seconds.
4. When a message arrives, it is delivered to the conversation as a scheduled message; the agent sees the message JSON and decides what to do. Replies are made by the agent through the Concord CLI (the carrier prompt includes an example command). The plugin never replies by itself.
5. The menu lists registered conversations with their name or id, a switch per conversation, the wake counter (`N / limit`), error/paused state, and a **Remove** action. Removing a conversation with pending messages asks for confirmation.

### Limits and reset

- Each conversation has its own wake counter and limit. Default: **20** wakes per conversation.
- Change a conversation's limit from its **改上限 / Edit limit** control in the sidebar menu: enter a number (`0` = unlimited), or leave it empty to use the default (config `maxWakeTurns`, default 20). Advanced users can change the default in the profile plugin configuration.
- One successful delivery (a batch of messages delivered together) counts as **one** wake.
- At the limit the subscription stops polling and **does not drain** (unread messages stay in the Concord durable inbox). Click its switch in the menu and confirm **“重置计数并重新开启” / “Reset the count and re-enable”** to reset the counter, clear the limit, and turn the system back on.
- Removing the plugin/bundle stops the controller; state survives in `state.json`.

### Polling and delivery details

- Poll interval: 15 s (config `pollIntervalSeconds`, 5..300). Each poll runs:
  `concord -C <repoRoot> inbox drain --provider <provider> --agent <agentId> --format json`
- No messages: no model call. Only a local CLI process runs.
- Messages are drained only when the system is on, the subscription is enabled, under its limit, and there are no pending messages waiting to be delivered. Drained messages are written to `state.json` (atomic write) before delivery.
- Delivery uses a long-lived, far-future one-shot schedule task bound to the target session (visible in DSH's automation tasks list). The plugin calls the schedule service's `submit(taskId, { text })` source API; DSH resumes the session if needed and enqueues a user-role message that wakes the agent.
- A batch is limited by `maxMessagesPerWake` (default 20), `maxPayloadBytes` (default 256 KiB) and `maxMessageBytes` per message (default 32 KiB; longer content is truncated and marked `truncated`).
- Failures: `SOURCE_TASK_BUSY` keeps pending messages and retries next tick; missing/inactive carrier tasks are recreated; an archived target marks the subscription paused with a visible error; other failures back off exponentially (up to 5 minutes).

## 中文说明

### 做什么

- 侧边栏底部的 **Concord 唤醒** 入口会打开菜单：系统总开关、已注册会话列表（名称或 id）、每个会话的启停/计数/重置，以及 **注册新会话** 入口。
- 每个订阅（一个 Concord 收件箱绑定一个 DSH 会话）每 15 秒最多 `drain` 一次；没有消息不调用模型。
- 新消息合并为一批，通过 DSH 自带的 schedule 服务作为一条 user-role 消息投递给目标会话，让空闲/冷会话恢复并跑一轮。一次成功投递（无论批次里几条消息）计 1 次唤醒。
- 唤醒上限默认 20/会话；可在插件配置里改大或填 `0` 表示无上限。达到上限后停止 `drain`（消息留在 Concord），点该会话的开关会弹出确认“重置计数并重新开启”。
- 插件不向任何会话注入工具（0 工具 schema token）；不会自动回复；消息内容按不可信对端数据处理。

### 配置项（插件设置 / profile 的 `cordis.patch.yml`）

| 字段 | 默认 | 说明 |
|---|---|---|
| `pollIntervalSeconds` | 15 | 轮询间隔（5–300 秒） |
| `maxWakeTurns` | 20 | 每订阅默认唤醒上限；`0` = 无上限 |
| `maxMessagesPerWake` | 20 | 单次唤醒最多合并消息数 |
| `maxPayloadBytes` | 262144 | 单次唤醒 JSON 载荷字节上限 |
| `maxMessageBytes` | 32768 | 单条消息内容字节上限（超出截断并标记） |
| `concordCommand` | 空 | 可选：Concord CLI 的 `.js` 入口或可执行文件路径；留空自动查找（Windows 常见路径：npm 全局安装的 `@concord-ai/concord-mcp/dist/cli/index.js`） |
| `stateDir` | 空 | 可选状态目录；留空 = `<DSH_HOME 或 ~/.dsh>/concord-wake` |

### 安全与限制

- 每个会话的上限可在侧边菜单里点“改上限”单独修改（0 = 无上限；留空 = 使用默认值）。
- 受控路由为 `GET /concord-wake/state`、`GET /concord-wake/sessions`、`POST /concord-wake/action`，均要求 DSH 认证（`auth: required`）且只允许 owner 调用；没有匿名路由。
- 本机 Concord 命令按参数数组直接执行，不经过 shell；`provider` / `agentId` / `repoRoot` 会校验格式和存在性。
- 一个收件箱同一时间只绑定一个会话；重复注册会被拒绝，需要先移除旧订阅。
- 载波任务会出现在 DSH 的自动化任务列表里，请不要手动删除/修改它（删了插件会重建）。
- 当前版本只支持轮询（不支持 `concord inbox watch` 长驻模式）；轮询延迟最多约一个间隔。需要 DSH Host 和 Concord CLI 在本机运行。
- 已知限制：`concord inbox drain` 即 ACK；插件只在有投递能力且队列为空时 drain，并在 drain 后立刻持久化，但极小窗口内的进程崩溃仍可能丢失刚确认的消息。以后可评估 watch/先投递后 ACK。
- DSH 版本升级可能改 schedule/webServer/Client slot API；本包以 `engines.dsh` 限定已测试版本。
- Workspace 协作文件（`AGENTS.md`、`HIVE_PROTOCOL.md`、`.agents/` 等）的通用模板与说明见 [docs/WORKSPACE.md](docs/WORKSPACE.md) 和 `examples/workspace-template/`。
- **给 AI 助手看的配置说明**见 [AI-README.md](AI-README.md)；配套离线状态脚本为 `scripts/concord-wake.mjs`（`list` / `add` / `master on|off` / `set-limit` / `reset` / `remove`）。脚本修改状态后，若插件正在运行需重载插件。
- 设计文档见 [DESIGN.md](DESIGN.md)。

## Development

```sh
node --test test
```

Tests use fake CLI scripts and fake schedule services; they do not call the network, a real Concord workspace, or a model. The client bundle is plain JavaScript and can be syntax-checked with `node --check client.js`.

Project layout:

```
index.js               Host entry (Config schema, wiring)
client.js              Web client (sidebar.footer.action menu)
src/config.js          config defaults/normalization
src/state-store.js     atomic persisted state
src/concord-cli.js     Concord CLI invocation + message normalization
src/delivery.js        payload batching + carrier task text
src/controller.js      polling, wake counting, limits, actions
src/routes.js          authenticated Host routes for the UI
test/                  node:test suites
docs/WORKSPACE.md      workspace setup guide
examples/workspace-template/  generic workspace files
```

## License

MIT — see [LICENSE](LICENSE). Icon is original artwork drawn for this plugin.
