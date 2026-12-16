# System Architecture

AGY Visual Office is a Next.js App Router application providing a 3D WebGL visual office and real-time runtime monitoring dashboard for Antigravity CLI workspaces.

## 1. High-Level Architecture

```
Browser Client (React 19 + Three.js + ECharts)
  |-- Page routes: /, /login, /docs, /history, /monitoring/{logs,progress,token-usage}
  |-- Shared Contexts: ThemeProvider -> LocaleProvider (EN/ID) -> RuntimeProvider
  |-- LeaderCoordinator (BroadcastChannel) -> EventSource (/api/runtime/stream)
  |-- HTTP Snapshot Fallback -> GET /api/runtime
  v
Next.js Standalone Server (Node.js runtime, port 8888)
  |-- src/proxy.ts (Auth session gate, public exemptions)
  |-- Security Headers + CSP (next.config.ts)
  |-- API Routes:
  |     |-- GET  /api/health
  |     |-- POST /api/auth/login, POST /api/auth/logout, GET /api/auth/session
  |     |-- GET  /api/runtime
  |     |-- GET  /api/runtime/stream (Centralized SSE Broadcaster)
  |-- Runtime Readers (src/lib/runtime/*)
  |     |-- workspaceFolders.ts, workspaceActivityReader.ts
  |     |-- agentDefinitions.ts
  |     |-- conversationSummaryReader.ts (WAL-safe /tmp snapshot + node:sqlite)
  |     |-- runtimeReaders.ts, runtimeTranscriptHelpers.ts, tokenMetrics.ts
  v
Read-Only Host Mounts
  |-- WORKSPACE_MOUNT_PATH (/host/workspace, :ro)
  |-- RUNTIME_MOUNT_PATH   (/host/antigravity-cli, :ro)
```

## 2. Next.js App Router and Provider Hierarchy

The application uses Next.js `16.4.6` (`output: "standalone"` in `next.config.ts`) and React `19.3.1` with Tailwind CSS.

### Root Layout (`src/app/layout.tsx`)

The root layout injects an inline initialization script (`THEME_INIT_SCRIPT`) before hydration to set the `dark` class and `colorScheme` from `localStorage` (`ThemeProvider`) and wraps all pages in three client providers:

1. `ThemeProvider`: Manages light/dark theme state.
2. `LocaleProvider` (`src/components/LocaleProvider.tsx`): Manages `EN` / `ID` localization (`agy-visual-office-locale` in `localStorage`) and updates `document.documentElement.lang`.
3. `RuntimeProvider` (`src/components/RuntimeProvider.tsx`): Maintains a single shared runtime data stream across routes (suspended automatically on `/login`), translates runtime error tokens to the active locale, and redirects to `/login` on HTTP `401`.

### Application Routes

- `/`: `HomepageShell` and `OfficeCanvas3D` (full-viewport 3D scene with floating camera, viewport, blueprint controls, telemetry widget, agent/rack inspector drawers, and sidebar).
- `/login`: Authentication form (`src/app/login/page.tsx`) with locale/theme toggles and safe `next` redirect validation (`resolveSafeRedirectPath`).
- `/monitoring/logs`, `/monitoring/progress`, `/monitoring/token-usage`, `/history`: Structured monitoring and history views wrapped in `SubPageShell`, using ECharts (`echarts`) and FontAwesome icons (`@fortawesome/react-fontawesome`).
- `/docs`: In-app technical documentation and operational reference (`src/app/docs/page.tsx`) rendered via `src/components/docs/` (`DocsView`, `DocsSectionCard`, `DocsTocNav`, `DocsTable`, `DocsCodeBlock`) inside `SubPageShell` with category filtering and localized search.

### HTTP Security Headers (`next.config.ts`)

`next.config.ts` disables `X-Powered-By` (`poweredByHeader: false`) and attaches security headers to `/:path*`:

- `X-Content-Type-Options: nosniff`
- `X-Frame-Options: DENY`
- `Referrer-Policy: no-referrer`
- `Permissions-Policy: camera=(), microphone=(), geolocation=()`
- `Content-Security-Policy`: `default-src 'self'`, `script-src 'self' 'unsafe-inline'` in production (`'unsafe-eval'` disabled in production), `script-src-attr 'none'`, `style-src 'self' 'unsafe-inline'`, `img-src 'self' data: blob:`, `font-src 'self' data:`, `connect-src 'self'` (plus `ws: wss:` in development), `worker-src 'self' blob:`, `child-src 'self' blob:`, `media-src 'none'`, `manifest-src 'self'`, `object-src 'none'`, `base-uri 'self'`, `form-action 'self'`, `frame-src 'none'`, `frame-ancestors 'none'`.

## 3. 3D Frontend Engine (`src/lib/three/` and `OfficeCanvas3D`)

`OfficeCanvas3D` (`src/components/OfficeCanvas3D.tsx`) mounts a full-container WebGL canvas controlled by `createOfficeSceneController()` (`src/lib/three/officeScene.ts`).

- **Core Three.js Setup**: Initializes `THREE.Scene`, `THREE.PerspectiveCamera` (FOV `45`, near `0.2`, far `220`), `THREE.WebGLRenderer` (`antialias: true`, `powerPreference: "low-power"`, capped pixel ratio `MAX_PIXEL_RATIO`), `OrbitControls`, and `ResizeObserver`.
- **Modular Scene Systems**: `area` (camera presets and localized area signs), `avatar` (agent avatars, status indicators, and inter-agent interactions), `blueprint` (blueprint inspection mode), `dekorasi`, `landscape` (theme-aware sky/ground), `properti` (workstations, wallboard, and server racks representing workspace folders), `cameraRig`, `inputHandlers`, and `raycast`.
- **Snapshot Synchronization**: `mapSnapshotToSceneInputs()` maps `RuntimeSnapshot` fields (`agents`, `workspaceFolders`, `ephemeralSubagents`, `activeTaskTitle`, `activeChecklist`, `pendingFeedback`, `workflowCycle`) into `OfficeSceneController.syncData()`.
- **Resilience**: Catches WebGL initialization exceptions (`webglError`) and tracks `webglcontextlost` / `webglcontextrestored` (`contextLost`) to render non-destructive status notices (`RuntimeStatusState`).

## 4. Real-Time SSE Stream and HTTP Snapshot Fallback

AGY Visual Office pairs a centralized server broadcaster with a multi-tab client leader coordinator so multiple browser tabs do not exhaust SSE connection limits.

### Server-Side SSE Broadcaster (`src/lib/runtime/runtimeStreamBroadcaster.ts`)

- **Connection Cap**: `MAX_CONCURRENT_SSE_CONNECTIONS = 20`. Additional requests to `GET /api/runtime/stream` receive HTTP `429` with `Retry-After: 5`.
- **Stream Protocol**: Sends `retry: 3000`, emits `event: snapshot` payloads encoded as JSON, sends `: keepalive` heartbeat comments every `15000` ms (`HEARTBEAT_INTERVAL_MS`), and emits `event: error` if snapshot collection throws.
- **Broadcast Scheduling and Coalescing**: Runs a single `setInterval` at `streamIntervalMs` (default `2000` ms) while `subscribers.size > 0`. Concurrent triggers coalesce via `inFlight` and `pendingPush`.
- **Backpressure and Session Pruning**: Checks `controller.desiredSize` on enqueue and disconnects subscribers after `3` consecutive backpressure drops (`MAX_CONSECUTIVE_BACKPRESSURE`). Re-validates subscriber sessions (`validateSession`) before broadcasts and heartbeats.
- **File System Watchers**: Attaches debounced (`150` ms) read-only `fs.watch` listeners on `RUNTIME_MOUNT_PATH` (non-recursive) and `RUNTIME_MOUNT_PATH/brain` (recursive with non-recursive fallback), plus shared watchers for workspace root (`120` ms) and `.agents/agents` (`120` ms), with a `100` ms invalidation cooldown. All timers and watchers stop automatically when `subscribers.size` returns to `0`.

### HTTP Snapshot Fallback (`GET /api/runtime`)

`GET /api/runtime` (`src/app/api/runtime/route.ts`) returns a single `RuntimeSnapshot` JSON payload (`Cache-Control: no-store, no-cache, must-revalidate`) for initial fallback or polling when SSE is unavailable.

### Client Transport and Tab Coordination (`src/components/runtime/`)

- **Leader Election (`leaderCoordinator.ts`)**: Uses `BroadcastChannel("agy-visual-office-runtime-stream-v1")` with leader heartbeats (`2000` ms), leader timeout (`5000` ms), watchdog (`1000` ms), and jittered election delays so only one visible leader tab opens `EventSource("/api/runtime/stream")`.
- **Visibility & Lifecycle**: Hidden tabs (`visibilitychange`), closing tabs (`pagehide`), and bfcache restores (`pageshow`) trigger clean step-down or re-election so background tabs do not hold idle connections.
- **SSE + Polling Fallback (`streamTransport.ts`)**:
  - Connects `EventSource` to `/api/runtime/stream`.
  - Enforces freshness ordering using `generatedAt` timestamps.
  - On SSE error, waits `5000` ms grace period (`SSE_GRACE_PERIOD_MS`) before surfacing a disconnect notice, fetches `GET /api/runtime` (with `8000` ms `REQUEST_TIMEOUT_MS`), activates HTTP polling every `2500` ms (`FALLBACK_POLL_INTERVAL_MS`), and reconnects SSE using exponential backoff from `3000` ms up to `30000` ms.

## 5. Authentication and Runtime Reader Modules

### Authentication Module (`src/lib/auth/`)

- `src/proxy.ts` enforces session checks across pages and `/api/*` routes (exempting `/login`, `/api/health`, `/api/auth/*`, and static assets).
- `src/lib/auth/requestGuard.ts` provides `requireApiSession()` as route-level defense in depth for `/api/runtime` and `/api/runtime/stream`, plus `isHttpsRequest()` for `TRUST_PROXY`-aware cookie security.
- `src/lib/auth/password.ts`, `session.ts`, and `rateLimit.ts` handle `scrypt` verification, `HMAC-SHA256` tokens, and in-memory login rate limiting.

### Runtime Reader Subsystem (`src/lib/runtime/`)

- `runtimeService.ts`: Orchestrates `getRuntimeSnapshot()` and `resolveWorkflowCycleState()`.
- `workspaceFolders.ts`: Scans top-level directories under `WORKSPACE_MOUNT_PATH`, validates `realpath` containment, and classifies `WorkspaceFolderKind` (`code`, `docs`, `trash`, `workspace`).
- `agentDefinitions.ts`: Loads `.agents/agents/*/agent.md` plus `IDENTITY.md`/`AGENTS.md` or falls back to `buildObservedAgentDefinitions()`.
- `conversationSummaryReader.ts`: Reads `conversation_summaries.db` via WAL-safe `/tmp` snapshots and `node:sqlite` (`PRAGMA query_only = ON`) with immutable URI fallback.
- `runtimeReaders.ts` & `runtimeTranscriptHelpers.ts`: Scans `brain/` trees, `subagents/*.json`, `transcript.jsonl` (tail-read up to `2 MiB`), `*.metadata.json`, `messages/undelivered/`, and `history.jsonl`, while redacting secrets via `redactSensitiveText()`.
- `workspaceActivityReader.ts`: Runs read-only `git` commands with bounded concurrency (`4`) and cross-checks `workspaceToolEvents` to attribute folder changes to `agent`, `manual`, or `system`.

## 6. Internationalization (`EN` / `ID`)

- **Dictionaries**: `src/lib/i18n/en.ts` (`EN_DICTIONARY`) and `src/lib/i18n/id.ts` (`ID_DICTIONARY`), with `DEFAULT_LOCALE = "en"`.
- **State Sync**: `LocaleProvider` uses `useSyncExternalStore` backed by `localStorage` (`agy-visual-office-locale`) and a memory fallback when storage writes fail, synchronizing across tabs via the `storage` event.
- **Formatting**: `src/components/localeFormat.ts` and `src/lib/runtime/timezone.ts` format numbers (`en-US` / `id-ID`), compact metrics, latencies, and timestamps using `APP_TIMEZONE` when configured.

## 7. Container Hardening (`Dockerfile` and `docker-compose.yaml`)

The Docker deployment applies least-privilege container hardening:

- **Multi-Stage Minimal Build (`Dockerfile`)**: Builds Next.js standalone artifacts in `node:26-alpine` and copies only `public`, `.next/standalone`, and `.next/static` into the runner stage with `tini` (`/sbin/tini --`) as PID `1` and `git` for read-only repository checks.
- **Non-Root Runtime User**: Runs as `nextjs:nodejs` (`USER nextjs`) created with build arguments `APP_UID` and `APP_GID` (default `1000:1000`), automatically resolving UID/GID collisions in the base Alpine image.
- **Immutable Root & Capabilities (`docker-compose.yaml`)**:
  - `read_only: true`
  - `cap_drop: [ALL]`
  - `security_opt: [no-new-privileges:true]`
  - `pids_limit: 128`, `cpus: "4"`, `mem_limit: "2g"`, `stop_grace_period: 15s`
- **Scoped Writable `tmpfs` Mounts**:
  - `/tmp`: `rw,noexec,nosuid,nodev,size=128m,uid=${APP_UID:-1000},gid=${APP_GID:-1000},mode=0700` (used for WAL-safe SQLite snapshots)
  - `/app/.next/cache`: `rw,noexec,nosuid,nodev,size=64m,uid=${APP_UID:-1000},gid=${APP_GID:-1000},mode=0755`
- **Read-Only Host Volumes**: Both `HOST_WORKSPACE_PATH` and `HOST_RUNTIME_PATH` are mounted with `:ro`.
