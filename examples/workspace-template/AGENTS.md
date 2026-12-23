# Agent Collaboration Rules

> 模板文件：复制到新工作区后，请替换 `<...>` 占位符。

## Cross-Harness Collaboration

Before performing any project task:

1. Read `HIVE_PROTOCOL.md`.
2. Identify yourself using your configured Agent ID / `CONCORD_AGENT_ID`.
3. Check Concord for active tasks and messages.
4. Follow the shared ownership and approval rules.
5. Report progress and handoffs through Concord.

Current Coordinator: **<coordinator-agent-id>**
Backup Coordinator: **<backup-coordinator-id>** (if any)

## Workspace Rules

- Work only on your assigned branch/worktree; never commit to `main` or force-push.
- Before editing, inspect `git status` and active Concord work; claim the files/module you touch.
- Do not touch secrets, personal data, or another agent's uncommitted changes.
- Handoffs must include changed files and test evidence.
