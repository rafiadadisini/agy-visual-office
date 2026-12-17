# Antigravity Runtime and Workspace Schema

This document describes the generic host workspace and Antigravity CLI runtime directory schema read by AGY Visual Office, including agent discovery, workspace folder classification, SQLite and transcript readers, and mapping to `RuntimeSnapshot`.

## 1. Mount Paths and Operational Tuning

AGY Visual Office reads two read-only directory roots configured via `src/lib/runtime/format.ts`:

| Variable | Container Default | Access Mode | Purpose |
| --- | --- | --- | --- |
| `WORKSPACE_MOUNT_PATH` | `/host/workspace` | Read-only (`:ro` in Docker) | Workspace root scanned for folders, Git status, and optional `.agents/agents/` definitions. |
| `RUNTIME_MOUNT_PATH` | `/host/antigravity-cli` | Read-only (`:ro` in Docker) | Antigravity CLI runtime root scanned for `brain/`, `history.jsonl`, and `conversation_summaries.db`. |

Operational reader limits and adaptive profile presets in `src/lib/runtime/runtimeConfig.ts`:

- `PERFORMANCE_PROFILE` (default `auto`; resolves to `low`, `balanced`, or `high`)
- `RUNTIME_MAX_RECENT_BRAINS` (preset `12` / `20` / `24`)
- `RUNTIME_CACHE_TTL_MS` / `OBSERVATION_CACHE_TTL_MS` (preset `4000` / `3000` / `2000` ms)
- `RUNTIME_STREAM_INTERVAL_MS` / `STREAM_INTERVAL_MS` (preset `4000` / `3000` / `2000` ms)
- `RUNTIME_GIT_CACHE_TTL_MS` (preset `8000` / `6000` / `4000` ms)
- `RUNTIME_WATCH_DEBOUNCE_MS` (preset `400` / `250` / `150` ms)
- `RUNTIME_INVALIDATION_COOLDOWN_MS` (preset `300` / `200` / `100` ms)
- `RUNTIME_WORKSPACE_SCAN_CONCURRENCY` (preset `2` / `3` / `4`)
- `RUNTIME_MAX_LOG_ENTRIES` (default `250`)
- `RUNTIME_MAX_HISTORY_ENTRIES` (default `50`)
- `RUNTIME_ACTIVE_WINDOW_MS` (default `300000`)
- `RUNTIME_MAX_FILE_CACHE` (default `256`)

## 2. Workspace Directory Schema (`WORKSPACE_MOUNT_PATH`)

### 2.1 Folder Discovery and Containment

`src/lib/runtime/workspaceFolders.ts` scans top-level entries inside `WORKSPACE_MOUNT_PATH`:

- Includes visible directories and symlinks whose `realpath` resolves strictly inside `WORKSPACE_MOUNT_PATH` (`isResolvedPathInsideRoot`). Symlinks resolving outside the workspace root are excluded.
- Excludes all dot-prefixed entries (`.*`) and explicitly excludes `.agents`, `.creadentials`, and `.git`.

### 2.2 Workspace Folder Classification (`WorkspaceFolderKind`)

Each discovered root folder is classified into one of four `WorkspaceFolderKind` values by `resolveWorkspaceFolderKind()` in `src/lib/runtime/workspaceFolders.ts` and enriched by `readWorkspaceActivities()` in `src/lib/runtime/workspaceActivityReader.ts`:

| `kind` | Matching Rule |
| --- | --- |
| `trash` | Folder name equals `trash` (case-insensitive). Skipped during Git repository scanning. |
| `docs` | Folder name matches `docs`, `doc`, or `documentation` (case-insensitive). |
| `code` | Folder name matches `project`, `projects`, `src`, `app`, `apps`, `packages`, `scripts`, or `lib` (case-insensitive), or the folder contains a direct `.git` entry or child directories containing `.git` repositories. |
| `workspace` | All other non-hidden workspace directories that do not match the rules above. |

For `code` container folders without a top-level `.git`, `workspaceActivityReader.ts` scans immediate non-hidden child directories (also validated with `isRealPathInsideRoot`) and aggregates their branch, dirty counts, and latest commit metadata.

### 2.3 Agent Definitions (`.agents/agents/`) and Primary-Agent-Only Behavior

Agent discovery (`src/lib/runtime/agentDefinitions.ts` and `src/lib/runtime/runtimeService.ts`) reads static definitions exclusively from the mounted workspace without synthesizing fallback definitions from `brain/*` runtime observations:

1. **Workspace Definition Mode (`.agents/agents/` present and non-empty)**:
   - Reads `<workspace>/.agents/agents/<agent-id>/agent.md` for every non-hidden directory inside `.agents/agents/` (validated via `isRealPathInsideRoot`).
   - Parses YAML frontmatter fields `name`, `description`, and optional `tier` / `category` / `kategori`, plus Markdown `nickname` fields.
   - Reads `coordinator-agent` metadata from root `IDENTITY.md` and `AGENTS.md` if no separate `.agents/agents/coordinator-agent/agent.md` exists.
   - Determines `tier` (`utama`, `orkestrator`, `pengawas`, `spesialis`, `otomatis`) via `resolveAgentTier()`: checks frontmatter first, then ID patterns (`coordinator` -> `utama`, `orkestrator`/`orchestrator` -> `orkestrator`, `pengawas` -> `pengawas`, `memory`/`knowledge`/`glosarium` -> `otomatis`, default `spesialis`).
   - Sets `connection.agentsDirectoryFound = true` (`definitionMeta.hasDirectoryDefinitions === true`) and populates `ephemeralSubagents` from active runtime observations.
2. **Primary-Agent-Only Mode (`.agents/agents/` missing or empty)**:
   - Activated when `.agents/agents/` is missing or contains no valid `agent.md` definitions (`definitionMeta.hasDirectoryDefinitions === false`).
   - Sets `connection.agentsDirectoryFound = false`.
   - Includes only the primary agent (`coordinator-agent`) in `snapshot.agents` via `buildMainAgentOnlyDefinition()` (using metadata from root `IDENTITY.md` and `AGENTS.md` when available, or default primary agent metadata otherwise).
   - Returns `snapshot.ephemeralSubagents` as an empty array (`[]`).
   - When `connection.workspaceMounted === true` and `connection.agentsDirectoryFound === false`, the UI displays a warning banner indicating that `.agents/agents/` was not found or is empty on `HOST_WORKSPACE_PATH`.

## 3. Antigravity Runtime Directory Schema (`RUNTIME_MOUNT_PATH`)

### 3.1 `conversation_summaries.db` (SQLite)

`src/lib/runtime/conversationSummaryReader.ts` reads `<runtime>/conversation_summaries.db` without writing to the host mount:

- **WAL-Safe Snapshot Strategy**: Copies `conversation_summaries.db` and `conversation_summaries.db-wal` (up to `128 MiB` combined) into a private `0o700` directory under `/tmp/agy-visual-office-sqlite-*`, verifies identical `(mtimeMs, size)` file signatures before and after copy (up to `2` retries), and queries via `node:sqlite` `DatabaseSync` with `PRAGMA query_only = ON`.
- **Fallback**: If snapshot creation fails, opens the source database using read-only immutable URI mode (`file:<path>?mode=ro&immutable=1`). If `node:sqlite` or the database file is unavailable, returns empty maps gracefully.
- **Dynamic Column Discovery**: Runs `PRAGMA table_info(conversation_summaries)` and queries `conversation_id` (or `id`) plus optional columns: `status`, `not_fully_idle`, `killed`, `title`, `preview`, `parent_conversation_id`, `nesting_depth`, `step_count`, `workspace_uris`, and `agent_name`.
- **Functions**: `readConversationSummaries()` retrieves summary records for known IDs; `readChildConversationIds()` resolves child IDs from `parent_conversation_id` so multi-level delegation trees are preserved beyond `RUNTIME_MAX_RECENT_BRAINS`.

### 3.2 Conversation Directories under `brain/<conversation-uuid>/`

`src/lib/runtime/runtimeReaders.ts` coordinates the refactored runtime observation pipeline across eight specialized modules (`runtimeReaders.ts`, `runtimeReaderTypes.ts`, `fileCacheReader.ts`, `transcriptReader.ts`, `subagentEvaluator.ts`, `feedbackDetector.ts`, `delegationTreeBuilder.ts`, and `activeSessionResolver.ts`). It scans recent directories in `<runtime>/brain/` via `fileCacheReader.ts`, prioritizing parent directories that contain `.system_generated/subagents`, then traverses parent-child delegation chains via `delegationTreeBuilder.ts` up to `MAX_TRAVERSAL_DEPTH = 12` and `MAX_TRAVERSED_CONVERSATIONS = 256`:

- **Subagent Metadata (`.system_generated/subagents/<subagent-uuid>.json`)**:
  - `conversationId` (`string`): Subagent conversation UUID.
  - `subagentDescriptor` (`object`): Contains `typeName` (matched to agent ID) and `role` (role description).
  - `state` (`string`): Lifecycle state such as `SUBAGENT_STATE_ALIVE` or `SUBAGENT_STATE_KILLED`.
- **Execution Transcript (`.system_generated/logs/transcript.jsonl`)**:
  - Read via tail-read (`MAX_JSONL_TAIL_BYTES = 2 MiB`) and cached in an LRU map keyed by `(mtimeMs, size)`.
  - Common fields: `step_index`, `source` (`SYSTEM`, `MODEL`, etc.), `type` (`SYSTEM_MESSAGE`, `PLANNER_RESPONSE`, `GENERIC`), `status` (`DONE`, `RUNNING`, `ERROR`, `INVALID`, etc.), `created_at` (ISO-8601), `thinking`, `content`, `error`.
  - Model response fields (`PLANNER_RESPONSE`): `model`, `input_tokens`, `output_tokens`, `cache_read_tokens`, `tool_calls` (array of `{ name, args }`).
- **Pending Messages (`.system_generated/messages/undelivered/`)**:
  - Non-hidden files inside this directory are counted for each conversation's `undeliveredCount` metric.
- **Artifact Feedback Metadata (`*.metadata.json`)**:
  - Top `MAX_FEEDBACK_SCAN_BRAINS` (`6`) brain directories are scanned for `*.metadata.json` files with `requestFeedback: true` (or `RequestFeedback: true`) and `summary` (or `Summary`).

### 3.3 Prompt History (`history.jsonl`)

`<runtime>/history.jsonl` is read (tail up to `2 MiB`, last `RUNTIME_MAX_HISTORY_ENTRIES` entries reversed) with fields:

- `display` (`string`): Recorded command or prompt text (redacted and truncated to `140` chars).
- `timestamp` (`number`): Unix epoch milliseconds converted to ISO-8601 UTC (`null` if missing or invalid).
- `workspace` (`string`): Host workspace path (`path.basename(workspace)` is mapped to `HistoryEntry.source`).
- `conversationId` (`string`, optional): Associated conversation ID.
- `type` (`string`, optional): `"slash_command"` maps to `status: "command"`; other entries map to `status: "recorded"`.

### 3.4 Credential Protection and Redaction

- Sensitive runtime files and credential directories are never surfaced in API payloads.
- `redactSensitiveText()` in `src/lib/runtime/runtimeTranscriptHelpers.ts` strips private key blocks, `Bearer` tokens, JWTs, AWS access keys (`AKIA`/`ASIA`), API key prefixes (`sk-`, `AIza`, `gh[pousr]_`), URLs containing embedded user/password credentials, and sensitive header/config assignments (`authorization`, `x-api-key`, `cookie`, `password`, `secret`, `token`, etc.) across titles, logs, errors, commands, thinking text, and Git commit messages.

## 4. Generic Activity Mapping and `RuntimeSnapshot` Contract

### 4.1 Generic Workflow Activity States (`WorkflowCycleState`)

`resolveWorkflowCycleState()` in `src/lib/runtime/runtimeService.ts` maps runtime observations into five generic states (`WorkflowStageId`):

| Stage Label | `currentStage` | `stageNumber` | Activation Condition |
| --- | --- | --- | --- |
| `Idle` | `idle` | `0` (`active: false`) | Default when no agent is active, no feedback is pending, and no recent error exists. |
| `Active` | `active` | `1` | At least one agent has `status === "active"` without delegation, pending feedback, or error. |
| `Delegating` | `delegating` | `2` (`completedStages: ["active"]`) | `ephemeralSubagents.length > 0`, more than one agent is active, or an active agent has `activeInteraction.kind === "delegation"` or `activityKind === "orchestrating"`. |
| `Waiting Input` | `waiting_input` | `3` | `pendingFeedback.active === true` (active `ask_question` tool call or `*.metadata.json` with `requestFeedback: true` inside `activeWindowMs` without newer transcript steps or killed/error states). |
| `Error` | `error` | `4` | Any active agent or ephemeral subagent has `healthState === "error"`, or an agent has `healthState === "error"` with `lastActiveAt` inside `activeWindowMs`. |

### 4.2 Tool-to-Activity Classification

`mapToolNameToActivity()` in `src/lib/runtime/runtimeTranscriptHelpers.ts` maps transcript `tool_calls` to `AgentActivityKind`:

- `coding`: `edit_file`, `write_file`, `replace_file_content`, `write_to_file`, `generate_image`
- `reading`: `read_file`, `view_file`, `list_dir`, `find_by_name`, `grep_search`
- `terminal`: `run_command`, `manage_task`
- `orchestrating`: `invoke_subagent`, `send_message`, `manage_subagents`, `update_steps`, `schedule`, `define_subagent`, `exit_plan_mode`
- `researching`: `search_web`
- `thinking`: `ask_question`, or `PLANNER_RESPONSE` without mapped tool calls
- `idle`: default when agent `isActive` is `false`

### 4.3 Workspace Activity Attribution (`workspaceActivities`)

`readWorkspaceActivities()` cross-checks `workspaceToolEvents` (`write_file`, `edit_file`, `replace_file_content`, `write_to_file`, `generate_image`, `run_command`) against workspace folders:

- `agent`: Folder has a verified write or terminal tool event within the `90000` ms manual window or `300000` ms active execution window.
- `manual`: Folder signature (`mtimeMs`, `dirtyCount`, `lastCommitHash`, `itemCount`) changed within `90000` ms without a matching agent tool event.
- `system`: Git commit metadata or folder state entries without active agent/manual attribution.

### 4.4 `RuntimeConnection` and `RuntimeSnapshot` Top-Level Contract

`RuntimeConnection` fields:

- `status` (`"connected" | "partial" | "empty" | "disconnected"`): Factual mount and data availability status.
- `workspaceMounted` (`boolean`): Indicates whether `WORKSPACE_MOUNT_PATH` is accessible.
- `runtimeMounted` (`boolean`): Indicates whether `RUNTIME_MOUNT_PATH` is accessible.
- `agentsDirectoryFound` (`boolean`): Indicates whether `.agents/agents/` exists and contains at least one valid `agent.md` definition (`false` triggers primary-agent-only mode and the UI warning banner when `workspaceMounted` is `true`).
- `message` (`string`): Factual connection status message.

| Field | Source | Fallback When Unavailable |
| --- | --- | --- |
| `generatedAt` | Server UTC ISO-8601 timestamp when snapshot was built | Always populated |
| `timezone` | Validated `APP_TIMEZONE` IANA string | `null` |
| `connection` | Directory checks on `WORKSPACE_MOUNT_PATH`, `RUNTIME_MOUNT_PATH`, and `.agents/agents/` (`status`, `workspaceMounted`, `runtimeMounted`, `agentsDirectoryFound`, `message`) | `disconnected`, `partial`, or `empty` with factual message; `agentsDirectoryFound: false` when `.agents/agents/` is missing or empty |
| `workspaceFolders` | Non-hidden folders under `WORKSPACE_MOUNT_PATH` enriched with Git and activity status | `[]` |
| `agents` | `.agents/agents/*` (and root `IDENTITY.md` / `AGENTS.md` for `coordinator-agent`) merged with runtime activities | Primary agent (`coordinator-agent`) only when `.agents/agents/` is missing or empty (or status `"idle"`) |
| `ephemeralSubagents` | Active non-permanent or parallel extra subagent instances when `agentsDirectoryFound` is `true` | `[]` (always `[]` when `.agents/agents/` is missing or empty) |
| `telemetry` | Aggregate agent counts, folder count, total tokens, average progress, connection summary | `null` for unavailable metrics |
| `tokenUsage` | `PLANNER_RESPONSE` token totals (`input + cacheRead + output`), `cacheHitRatio`, `modelBreakdown`, `activeSessionId`, `activeSessionTitle`, `activeConversationCount` | `available: false`, `series: []`, `cacheHitRatio: null`, `modelBreakdown: []`, `activeSessionId: null` |
| `progress` | `DONE / totalSteps` ratio per recent `transcript.jsonl` (`WAITING` capped at `95%` when waiting on child subagents) | `available: false`, `items: []` |
| `logs` | Structured, redacted entries from recent `transcript.jsonl` files | `available: false`, `entries: []` |
| `history` | Recent entries from `history.jsonl` | `available: false`, `entries: []` |
| `workspaceActivities` | Unified folder, Git, docs, and trash activity entries | `available: false`, `entries: []` |
| `workflowCycle` | Generic workflow state (`Idle`, `Active`, `Delegating`, `Waiting Input`, `Error`) | `{ active: false, currentStage: "idle", stageNumber: 0, ... }` |
| `activeChecklist` | Latest `update_steps` tool call in recent transcripts | `null` |
| `activeTaskTitle` | Primary/fallback session title from `conversation_summaries.db` or non-slash `history.jsonl` | `null` |
| `delegationTree` | Up to `40` prioritized parent-child conversation nodes with step latency | `[]` |
| `pendingFeedback` | Active `ask_question` or `*.metadata.json` (`requestFeedback: true`) state | `{ active: false, reason: null, updatedAt: null }` |
