# HIVE PROTOCOL

Version: 1.1
Coordinator: `<coordinator-agent-id>`
Backup Coordinator: `<backup-coordinator-id>` (optional)
Human Owner: `<user>`

> 参考配置（按需替换）：Coordinator = antigravity，Backup = codex，agent = deepseek；每个 DSH 进程使用唯一的 `CONCORD_AGENT_ID`（形如 `<kind>:<name>`）。

## 1. Agent Identity

Every agent must identify itself when joining the workspace.

- `<agent-a>`: coordinator, integrator, frontend/UI, and review
- `<agent-b>`: implementation, backend, and technical analysis
- `<agent-c>`: backup coordinator and collaborator (when quota is available)

An agent must not impersonate another agent.

## 2. Communication

All cross-harness communication must use Concord. Never ask the human to manually relay messages between agents.

Every task assignment must include:

- task_id
- sender
- recipient
- objective
- scope
- expected deliverables
- acceptance criteria
- priority
- deadline or checkpoint

A recipient must acknowledge a task before starting work.

## 3. Task Lifecycle

`PROPOSED -> ASSIGNED -> ACCEPTED -> IN_PROGRESS -> REVIEW -> COMPLETED`

Alternative states: `BLOCKED`, `CANCELLED`, `REJECTED`.

Never report a task as completed without evidence.

## 4. Work Ownership

Before editing files:

1. Inspect current Git status.
2. Inspect Concord active work.
3. Claim the relevant files or module.
4. Check for overlapping ownership.

Each agent must work in its assigned Git branch/worktree. Never overwrite another agent's uncommitted changes.

## 5. Coding Rules

- Do not modify files outside the assigned scope.
- Do not commit directly to `main`.
- Do not force-push.
- Do not silently change public APIs.
- Do not modify project secrets or credentials.
- Run relevant tests before handoff.
- Record important assumptions and limitations.

## 6. Handoff Format

Every completed task must provide:

```text
TASK:
AGENT:
STATUS:
CHANGED FILES:
IMPLEMENTATION SUMMARY:
TESTS EXECUTED:
TEST RESULTS:
KNOWN ISSUES:
RISKS:
COMMIT:
NEXT ACTION:
```

A handoff without changed-file information and test evidence is not considered complete.

## 7. Coordinator Responsibilities

The active Coordinator (`<coordinator-agent-id>`, or the backup when delegated) must:

- Decompose large objectives.
- Assign independent tasks.
- Avoid assigning overlapping files.
- Monitor task states.
- Collect implementation evidence.
- Request independent reviews.
- Resolve integration conflicts.
- Report unresolved disagreements to the human.

The Coordinator must not fabricate another agent's progress.

## 8. Human Approval

Human approval is required before:

- Deleting important project data.
- Modifying production databases.
- Deploying to production.
- Publishing releases.
- Changing credentials or permissions.
- Performing irreversible operations.

The human may interrupt, override or cancel any task.

## 9. Discussion and Disagreement

Agents may challenge each other's technical decisions. A disagreement must include:

- The disputed decision.
- Technical evidence.
- Advantages and disadvantages.
- Suggested alternative.

The coordinator summarizes disagreements. The human has final authority.

## 10. Final Report

Every project-level objective must end with:

- Completed tasks.
- Uncompleted tasks.
- Changed files.
- Tests and results.
- Integration status.
- Outstanding risks.
- Human approval requirements.
