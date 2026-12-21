# AGY Visual Office

## Overview

`AGY Visual Office` is a web-based 3D virtual office visualization and real-time runtime monitoring dashboard for Antigravity workspaces. The application combines an interactive procedural `Three.js` 3D office scene, a four-corner floating control interface, a full navigation sidebar, a single persistent Server-Sent Events (SSE) stream on `/api/runtime/stream` managed by `RuntimeProvider` (`src/components/runtime/`), and dedicated monitoring and history pages.

Key architectural and operational characteristics:

- **Zero Dummy Policy**: All agent states, workspace server racks, telemetry counters, token usage metrics, task progress, logs, activity history, and Git summaries are read directly in read-only mode (`:ro`) from the host workspace and Antigravity runtime directories without synthetic fallbacks, mock data, or hardcoded placeholder records.
- **Workspace Agent Discovery**: Static agent definitions are loaded from `.agents/agents/<agent-id>/agent.md` (along with `IDENTITY.md` and `AGENTS.md` for `coordinator-agent` when present). When `.agents/agents/` is absent or empty on `HOST_WORKSPACE_PATH`, no observed-session fallback is used; the application renders only the primary agent (`coordinator-agent`), keeps `ephemeralSubagents` empty, and displays a warning banner in the UI.
- **Generic Server Area Categorization**: Non-hidden root directories in the workspace (excluding dot-prefixed directories such as `.agents`, `.creadentials`, and `.git`) are rendered as dynamic server racks in the 3D Server Area and classified generically into `code` (directories matching common source container names such as `project`, `projects`, `src`, `app`, `apps`, `packages`, `scripts`, `lib`, or containing a direct `.git` directory or child Git repositories), `docs` (`docs`, `doc`, `documentation`), `trash` (`trash`), and `workspace` (all other root directories).
- **Five Generic Wallboard Activity Phases**: The North wall LED wallboard renders five generic runtime activity phases (`Idle`, `Active`, `Delegating`, `Waiting Input`, and `Error`) derived factually from active agents, ephemeral subagents, and pending user input states.
- **Real-Time Stream Coordination**: A single server-side SSE broadcaster (`src/lib/runtime/runtimeStreamBroadcaster.ts`) pushes runtime snapshots with a concurrency limit (`20` simultaneous connections) and `15`s keepalive heartbeats. On the client, `BroadcastChannel` leader-follower election synchronizes updates across browser tabs, pauses inactive hidden tabs via `document.hidden`, recovers from `bfcache` via `pageshow`, applies a `5`s grace period before surfacing temporary stream interruptions, and falls back to HTTP polling on `/api/runtime` every `2500` ms when SSE is unavailable.
- **Automatic Timezone Formatting**: Timestamps are formatted automatically in the browser or system local timezone using `Intl.DateTimeFormat`, with an optional server-side IANA timezone override via `APP_TIMEZONE` (`src/lib/runtime/timezone.ts`).
- **Bilingual UI (i18n)**: Supports English (`en`, default) and Indonesian (`id`) through `LocaleProvider` and `LocaleToggle`, persisted in browser `localStorage`.
- **Authentication Enabled by Default**: Access to dashboard views and runtime endpoints requires authentication (`AUTH_ENABLED=true` by default) unless explicitly disabled (`AUTH_ENABLED=false`, intended for localhost-only usage).
- **Theming and Motion Accessibility**: Built with a five-color design palette defined in `src/lib/themeColors.ts` and `tailwind.config.ts`, Light and Dark modes (`ThemeProvider`), and `@media (prefers-reduced-motion: reduce)` rules in `src/app/globals.css`.

## Screenshots

### Full Office Overview

![Full 3D virtual office overview displaying the Server Area, Working Area, Corridor, Lounge Area, Outdoor Area, and four-corner floating menus](screenshots/Screenshot%20from%202026-12-21%2009-24-24.png)

Full 3D virtual office overview displaying the Server Area, Working Area, Corridor, Lounge Area, Outdoor Area, and four-corner floating menus.

### Working Area and LED Wallboard

![Working Area view showing the North wall LED wallboard, active coordinator-agent workstation, and user feedback waiting status](screenshots/Screenshot%20from%202026-12-21%2009-26-34.png)

Working Area view showing the North wall LED wallboard, active coordinator-agent workstation, and user feedback waiting status.

### Lounge Area and Viewport Controls

![Lounge Area view showing idle agents, the top-right telemetry notification banner, and bottom viewport controls](screenshots/Screenshot%20from%202026-12-21%2009-27-30.png)

Lounge Area view showing idle agents, the top-right telemetry notification banner, and bottom viewport controls.

### Server Area Close-Up

![Server Area close-up displaying dynamic workspace folder racks with Git branch and status labels alongside the Working Area](screenshots/Screenshot%20from%202026-12-21%2009-34-20.png)

Server Area close-up displaying dynamic workspace folder racks with Git branch and status labels alongside the Working Area.

### Active Agents in Working Area

![Full 3D virtual office overview with multiple active agents operating inside the Working Area](screenshots/Screenshot%20from%202026-12-21%2009-34-34.png)

Full 3D virtual office overview with multiple active agents operating inside the Working Area.

## Prerequisites

- **Docker Compose Mode (Primary)**: Docker Engine with the Docker Compose plugin (`docker compose version`), user-space execution without root or administrator privileges, and read access to `HOST_WORKSPACE_PATH` and `HOST_RUNTIME_PATH` (on Linux, `APP_UID` and `APP_GID` default to `1000` and should match the host directory owner).
- **Local Node.js Mode**: Node.js `>=20.9.0` (`.nvmrc`: `v26.13.1`; container base image: `node:26-alpine`), `npm`, `git` on `PATH`, and built-in `node:sqlite` (`DatabaseSync`) support when reading `conversation_summaries.db` locally (`src/lib/runtime/conversationSummaryReader.ts`).
- **Client Browser**: Modern web browser with WebGL support (hardware GPU acceleration recommended; `src/lib/three/scene/performanceProfile.ts` automatically detects software renderers such as `SwiftShader`, `llvmpipe`, and `Microsoft Basic Render` and switches to the `low` render tier).
- **Host Directories**:
  - `HOST_WORKSPACE_PATH`: Existing host workspace directory (defaults to `<parent_dir>/dashboard` in the interactive installers and `../dashboard` in `.env.example` and `docker-compose.yaml`). This directory must already exist because the installers do not create it automatically.
  - `HOST_RUNTIME_PATH`: Antigravity CLI runtime directory (defaults to `$HOME/.gemini/antigravity-cli` on Linux/macOS or `%USERPROFILE%\.gemini\antigravity-cli` on Windows in the interactive installers, and `./.gemini/antigravity-cli` in `.env.example` and `docker-compose.yaml`).

## Quick Install

All installation workflows operate in user-space without root or administrator privileges.

### Option 1: Cross-Platform Interactive Installer

The `install/` directory provides interactive installers that configure `.env`, generate `AUTH_PASSWORD_HASH` and `AUTH_SECRET`, and optionally build and launch the application in **Docker Compose mode (primary)** or **local Node.js mode**.

#### Linux / macOS

```bash
./install/install.sh
```

Supported flags:

- `--env-file <path>`: Write the configuration to a custom `.env` file path (default: `.env` in the project root).
- `--no-start`: Generate `.env` without installing dependencies, building, or starting the runtime.
- `--dry-run`: Print the configuration summary without writing files or starting services.
- `--help`: Display CLI usage information.

#### Windows (Batch or PowerShell)

Using Command Prompt:

```bat
install\install.bat
```

Or directly using PowerShell (`5.1+`):

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\install\install.ps1
```

Supported parameters for `install.ps1` (also forwarded by `install.bat`):

- `-EnvFile <path>`: Write the configuration to a custom `.env` file path.
- `-NoStart` / `-EnvOnly`: Write `.env` only and skip dependency installation, builds, and service startup.
- `-Help`: Display parameter help.

Installer behavior across platforms:

- Auto-detects the default host workspace (`<parent_dir>/dashboard`, relative to the project parent directory, which must already exist) and Antigravity CLI runtime directory (`$HOME/.gemini/antigravity-cli` on Linux/macOS, `%USERPROFILE%\.gemini\antigravity-cli` on Windows).
- Validates path inputs against control characters, quotes, and shell metacharacters, and rejects symlink/reparse-point `.env` targets.
- Writes `.env` atomically with restricted file permissions (`0600` on Linux/macOS, owner-and-SYSTEM NTFS ACL on Windows).
- Generates password hashes via `scripts/hash-password.mjs` using local Node.js, or falls back to an isolated `node:20-alpine` Docker container when local Node.js is not installed.

### Option 2: Manual `.env` Setup

1. Copy the template file:

   ```bash
   cp .env.example .env
   ```

2. Generate a `scrypt` password hash and 64-character hex `AUTH_SECRET`:

   ```bash
   npm run auth:hash
   ```

3. Update `.env` with your `HOST_WORKSPACE_PATH`, `HOST_RUNTIME_PATH`, `AUTH_PASSWORD_HASH`, and `AUTH_SECRET`.
4. Start the service using Docker Compose:

   ```bash
   docker compose up -d --build
   ```

   Or run locally with Node.js (`>=20.9.0`):

   ```bash
   npm ci
   npm run build
   node --env-file=.env ./node_modules/next/dist/bin/next start -H 127.0.0.1 -p 8888
   ```

## Authentication

Dashboard authentication is enabled by default (`AUTH_ENABLED=true`) and follows a fail-closed security model. If `AUTH_ENABLED=true` and either `AUTH_PASSWORD_HASH` or `AUTH_SECRET` (minimum `32` characters) is missing or invalid, API routes return HTTP `503` and page requests redirect to `/login`.

### Security Mechanism

- **Password Hashing (`src/lib/auth/password.ts`)**: Passwords are hashed and verified with Node.js `crypto.scrypt` (`N=65536, r=8, p=1`, 16-byte random salt, 64-byte derived key) stored in `scrypt$<saltHex>$<derivedKeyHex>` format. Verification uses `crypto.timingSafeEqual`; usernames are compared in constant time via SHA-256 digests.
- **Session Cookies (`src/lib/auth/session.ts`)**: Successful login issues an `HttpOnly`, `SameSite=Lax` cookie named `agy_session` signed with Web Crypto `HMAC-SHA256` and containing a unique `jti` (`crypto.randomUUID()`). `POST /api/auth/logout` (`src/app/api/auth/logout/route.ts`) performs server-side in-memory revocation (`revokedSessionStore`, bounded to `4096` entries), and `verifySessionToken` validates `expectedUsername` against the configured `AUTH_USERNAME`. Default session TTL is `43200` seconds (`12` hours), configurable via `AUTH_SESSION_TTL_SECONDS`.
- **In-Memory Rate Limiter (`src/lib/auth/rateLimit.ts`)**: Synchronously reserves an attempt slot (`reserveLoginAttempt`) before `verifyPassword` and enforces `scrypt` concurrency limits (`1` per bucket and `4` parallel globally). Separates per-IP+username buckets (`5` attempts per `60`-second window) and per-IP buckets (`25` attempts when `clientIp !== "direct"`), returning HTTP `429` with `Retry-After`, and applies controlled eviction at a `1024`-entry capacity (evicting the oldest non-lockout entry first).
- **Middleware & Explicit API Guards**: `src/proxy.ts` enforces session checks across all non-public pages and API routes. Additionally, `/api/runtime` (`src/app/api/runtime/route.ts`) and `/api/runtime/stream` (`src/app/api/runtime/stream/route.ts`) invoke `requireApiSession` (`src/lib/auth/requestGuard.ts`) explicitly, and active SSE streams re-validate session tokens periodically.
- **Public Routes**: `/login`, `/api/auth/login`, `/api/auth/logout`, `/api/auth/session`, `/api/health`, `/icon.svg`, `/favicon.ico`, and `/_next/*` remain accessible without an active session so login, session inspection, and container health checks function properly.

### Credential Management Utilities

- **CLI Hash & Secret Generator (`npm run auth:hash`)**: Executes `scripts/hash-password.mjs` using interactive hidden TTY input or `--stdin` (CLI password arguments are rejected to avoid process-list exposure). Supports `--hash-only`, `--secret-only`, and `--json`.
- **Credential Update Scripts**:
  - Linux / macOS: `./install/set-password.sh [--env-file <path>]`
  - Windows: `powershell -NoProfile -ExecutionPolicy Bypass -File .\install\set-password.ps1 [-EnvFile <path>]`
  Both scripts update `AUTH_USERNAME` and `AUTH_PASSWORD_HASH` in `.env` and automatically rotate `AUTH_SECRET` to a newly generated key (invalidating existing session tokens) without altering other environment variables.

### Localhost Bypass & Reverse Proxy Notes

- **Localhost-Only Bypass**: Setting `AUTH_ENABLED=false` disables login enforcement. This configuration is intended for localhost bindings (`127.0.0.1`, `localhost`, or `::1`). When `AUTH_ENABLED=false` is selected on a non-localhost `BIND_ADDRESS`, the interactive installers (`install/install.sh` and `install/install.ps1`) normalize the bind address input (trimmed, case-insensitive), display a security warning, and require explicit `[y/N]` confirmation.
- **Network Binding & HTTPS Reverse Proxy**: `docker-compose.yaml` falls back to `0.0.0.0` when `BIND_ADDRESS` is unset, while `install/install.sh`, `install/install.ps1`, and `.env.example` default to `BIND_ADDRESS=127.0.0.1`. If you expose the application externally, keep `BIND_ADDRESS=127.0.0.1` or bind behind an HTTPS reverse proxy with `TRUST_PROXY=true`. Enabling `TRUST_PROXY=true` instructs `isHttpsRequest` (`src/lib/auth/requestGuard.ts`) to inspect `X-Forwarded-Proto` for setting the cookie `Secure` flag and instructs `getClientIdentifier` (`src/lib/auth/rateLimit.ts`) to read `X-Forwarded-For` / `X-Real-IP` for per-client rate limiting. When `TRUST_PROXY=false`, forwarding headers are ignored.

## User Guide

### Accessing the Application

When configured with the installers or `.env.example`, the service binds to `http://127.0.0.1:8888` by default; when running `docker-compose.yaml` with `BIND_ADDRESS` unset, it falls back to `0.0.0.0:8888` (accessible locally via `http://127.0.0.1:8888`). When `AUTH_ENABLED=true`, unauthenticated requests redirect to `/login`.

### Core Features

1. **Interactive 3D Workspace (`/`)**
   - Renders a procedural `Three.js` office (`Landscape`, `Area`, `Avatar`, `Properti`, `WorkstationProps`, `ServerRackBuilder`, `Dekorasi`, `Blueprint`, and A* `Navigation`) using shared geometry/material pools (`src/lib/three/sharedAssets.ts`) without external `.glb`/`.gltf` model downloads.
   - Divided into five rooms and zones (`src/lib/three/area.ts`):
     - **`Working Area`**: Dynamic workstations scaled by hierarchy tier (`utama`, `orkestrator`, `pengawas`, `spesialis`, `otomatis`), reactive workstation monitors and power LEDs (`coding`, `terminal`, `orchestrating`, `reading`, `researching`, `thinking`, blinking red on `error`/`killed`), mechanical keyboards, mice, specialty desk props, ephemeral subagents (`ephemeralSubagents`, translucent with tablet animations), anti-idle grace delay (`4` seconds), and the North wall LED wallboard displaying active tasks, connection status badge, working agent counts, manual edit badges, localized timestamps, multi-column active jobs, and the five generic activity phases (`Idle`, `Active`, `Delegating`, `Waiting Input`, `Error`).
     - **`Server Area`**: Dynamic server racks (`ServerRackBuilder`) for each non-hidden root workspace folder (`code`, `docs`, `trash`, `workspace`) with priority LEDs (`manual` blinking gold, `agent_active` pulsing cyan, `dirty` steady amber, `clean` green) and physical avatar rack visits (`6`s visit duration with `25`s per-folder cooldown).
     - **`Lounge Area`**: Idle relaxation slots (sofa, coffee mugs, reading chairs, game beanbags/console, dining table, and 3 pantry slots) plus A* strolling across 14 `LOUNGE_STROLL_POINTS`.
     - **`Corridor`**: Glass-walled connector between `Working Area` and `Lounge Area` with two-way right-lane A* navigation.
     - **`Outdoor Area`**: Exterior terrain, walkways, trees, bushes, and garden lamps.
   - **Camera & Keyboard Controls (`src/lib/three/officeScene.ts`)**:
     - Mouse/touch `OrbitControls` (orbit, pan, zoom; `1`-finger rotate, `2`-finger dolly/pan).
     - Keyboard `W`, `A`, `S`, `D` horizontal movement (`Shift` for `1.6x` speed).
     - Automatic render pause when `document.hidden` is true, plus centralized WebGL resource disposal.
   - **Blueprint Mode (`src/lib/three/blueprint.ts`)**:
     - Displays an `86 x 54` unit X-ray overlay grid (`43 x 27` cells, `2 x 2` units each, indexed `A1` through `AQ27`) with elevated avatar render ordering (`950`-`960` above grid `900`-`920`), lounge stroll markers, static corridor lanes, and live dynamic A* agent paths (`visit`, `transition`, `lounge_walk`).

2. **Four-Corner Floating Menu & Inspector Drawers (`src/components/floating/`)**
   - **Top-Left (`SidebarTrigger`)**: Opens and closes the full navigation drawer.
   - **Top-Right (`TelemetryWidget`)**: Collapsed by default with live connection status badge; expands to show `Agent`, `Token Usage`, `Progress`, `Server Area`, `Logs` and `History` counts, localized update timestamp, `Waiting for User Feedback` banner when active, and active agent job rows.
   - **Bottom-Left (`CameraControlMenu` & `BlueprintControlMenu`)**:
     - `Follow Agent`: Lock camera onto a specific agent or open its detail inspector.
     - `Tour`: `Auto Follow` (cycles all agents every `15` seconds) or `Follow Active Agents` (cycles active agents in the working area at `28`-degree elevation, returning to overview when idle).
     - `Server Racks`: Keyboard-accessible rack selector that focuses the camera on the Server Area and opens `RackInspectorDrawer`.
     - `Blueprint Mode`: Toggles the blueprint overlay and inspection HUD showing world coordinates (`X`, `Y`, `Z`), cell code, area name, object name, pin/unpin controls, and clipboard copy.
   - **Bottom-Right (`ViewportControlMenu` & Visibility Toggle)**: `Reset Viewpoint`, `Zoom In`, `Zoom Out`, `Focus Area` (5 room presets), `Fullscreen`, `LocaleToggle` (`EN` / `ID`), `ThemeToggle` (`Light` / `Dark`), and the floating-menu visibility toggle button (`HomepageShell.tsx`).
   - **Inspector Drawers**:
     - `AgentInspectorDrawer`: Displays tier, operational status, health (`Normal`, `Error`, `Killed`), current activity, average latency, undelivered message queue, last active timestamp, target file/folder, last command, active interaction, error details, latest thinking summary, and camera follow controls.
     - `RackInspectorDrawer`: Displays folder name, relative path, category (`Source Code`, `Documents`, `Trash`, `Workspace`), manual activity badge, item count, last modified timestamp, Git repository status (branch, clean/dirty count, last commit hash/message), and last activity source/summary.

3. **Sidebar & Logout (`src/components/Sidebar.tsx`)**
   - Provides navigation across `/`, `/monitoring/token-usage`, `/monitoring/progress`, `/monitoring/logs`, `/history`, and `/docs` (`src/app/docs/page.tsx`), along with `LocaleToggle` and a `Logout` button (rendered when `AUTH_ENABLED=true`, calling `POST /api/auth/logout` and redirecting to `/login`).

4. **Monitoring & History Pages**
   - **Token Usage (`/monitoring/token-usage`)**: Scope selector (`Active Session`, `Today`, `All Recorded Sessions` with factual fallback when no active session exists), summary cards (`Total Tokens`, `Input`, `Cache Read`, `Output`, `Cache Hit Ratio`, `Detected Models`), modular `Apache ECharts` trend graph (`TokenUsageChart.tsx`), model breakdown table, and recent token sample table.
   - **Progress (`/monitoring/progress`)**: Current active task banner, progress summary cards, active checklist (`update_steps`), per-agent delegation tree and latency, and session progress bars.
   - **Logs (`/monitoring/logs`)**: Two keyboard-accessible tabs: `Runtime Logs` (structured transcript logs filtered by level, agent, and search query with `20`-item client-side pagination) and `Workspace Activity` (`Git`, `Docs`, `Trash`, and `Folder` events attributed to `Agent`, `Manual User`, or `System` with source/category filters, search, and `20`-item pagination).
   - **History (`/history`)**: Workspace activity history from `history.jsonl` with status filter, search, localized timestamps, and `20`-item pagination.

5. **Login (`/login`)**
   - Displays session pre-check, username and password fields with visibility toggle, localized validation and rate-limit error messages, `LocaleToggle`, `ThemeToggle`, and safe internal `next` query redirect validation.

6. **Empty, Warning & Disconnected States**
   - When host mounts are unavailable, partially connected, or contain no operational data, `RuntimeStatusState` displays factual waiting, empty, or disconnected banners without rendering dummy avatars, racks, charts, or logs.
   - When the workspace mount is connected (`workspaceMounted: true`) but `.agents/agents/` is missing or contains no valid agent definitions (`agentsDirectoryFound: false`), the UI displays a warning banner and renders only the primary agent (`coordinator-agent`).

## Configuration

The following environment variables are read by `docker-compose.yaml`, `Dockerfile`, `.env.example`, `src/lib/auth/`, `src/lib/runtime/timezone.ts`, and `src/lib/runtime/runtimeConfig.ts`:

| Variable | Default Value | Description |
| :--- | :--- | :--- |
| `BIND_ADDRESS` | `0.0.0.0` (`docker-compose.yaml` fallback) / `127.0.0.1` (`.env.example` and installers) | Host IP address bound by Docker Compose (`docker-compose.yaml`). Falls back to `0.0.0.0` when unset; `install/install.sh`, `install/install.ps1`, and `.env.example` default to `127.0.0.1`. |
| `PORT` | `8888` | Host TCP port exposed by Docker Compose and mapped to container port `8888`. |
| `APP_UID` | `1000` | Host user ID mapped to the non-root `nextjs` container user during build and `tmpfs` mount permissions. |
| `APP_GID` | `1000` | Host group ID mapped to the non-root `nextjs` container user during build and `tmpfs` mount permissions. |
| `HOST_WORKSPACE_PATH` | `../dashboard` | Host path to the workspace root mounted read-only into the container (interactive installers default to `<parent_dir>/dashboard`). |
| `HOST_RUNTIME_PATH` | `./.gemini/antigravity-cli` | Host path to the Antigravity CLI runtime directory mounted read-only into the container (interactive installers auto-detect `$HOME/.gemini/antigravity-cli` on Linux/macOS or `%USERPROFILE%\.gemini\antigravity-cli` on Windows). |
| `WORKSPACE_MOUNT_PATH` | `/host/workspace` | Target path inside the container (or local Node.js path) for reading the workspace root. |
| `RUNTIME_MOUNT_PATH` | `/host/antigravity-cli` | Target path inside the container (or local Node.js path) for reading Antigravity runtime data. |
| `APP_TIMEZONE` | *(empty)* | Optional IANA timezone identifier (e.g., `UTC`, `America/New_York`). When empty, timestamps use the browser/system local timezone. |
| `AUTH_ENABLED` | `true` | Enables (`true`) or disables (`false`) login authentication. |
| `AUTH_USERNAME` | `admin` | Username required for dashboard login when `AUTH_ENABLED=true`. |
| `AUTH_PASSWORD_HASH` | *(empty)* | `scrypt` password hash (`scrypt$<saltHex>$<derivedKeyHex>`). Required when `AUTH_ENABLED=true`. |
| `AUTH_SECRET` | *(empty)* | Secret key (minimum `32` characters) used to sign and verify `HMAC-SHA256` session cookies. Required when `AUTH_ENABLED=true`. |
| `AUTH_SESSION_TTL_SECONDS` | `43200` | Optional session cookie lifetime in seconds (`12` hours default, parsed in `src/lib/auth/config.ts`). |
| `TRUST_PROXY` | `false` | Trusts `X-Forwarded-Proto`, `X-Forwarded-For`, and `X-Real-IP` headers when running behind a trusted HTTPS reverse proxy. |
| `BUILD_WORKERS` | `1` | Build argument passed as `NEXT_BUILD_WORKERS` to limit Next.js `experimental.cpus` during Docker image compilation. |
| `BUILD_NODE_HEAP_MB` | `1536` | Build argument setting Node.js `--max-old-space-size` (MB) during the `Dockerfile` builder stage. |
| `BUILD_NATIVE_THREADS` | `1` | Build argument setting `RAYON_NUM_THREADS` and `TOKIO_WORKER_THREADS` during the `Dockerfile` builder stage. |
| `BUILD_UV_THREADS` | `2` | Build argument setting `UV_THREADPOOL_SIZE` during the `Dockerfile` builder stage (`deps` stage fixes `UV_THREADPOOL_SIZE=2`). |
| `DOCKER_CPUS` | `2` | Container CPU quota configured in `docker-compose.yaml`. |
| `DOCKER_MEM_LIMIT` | `1536m` | Container memory limit configured in `docker-compose.yaml`. |
| `DOCKER_PIDS_LIMIT` | `128` | Maximum container process/thread count (`pids_limit`) configured in `docker-compose.yaml`. |
| `PERFORMANCE_PROFILE` | `auto` | Adaptive server runtime profile (`auto`, `low`, `balanced`, `high`) resolved in `src/lib/runtime/runtimeConfig.ts`. |
| `RUNTIME_STREAM_INTERVAL_MS` | Preset (`4000` / `3000` / `2000`) | Server-side SSE snapshot broadcast interval in milliseconds (alias: `STREAM_INTERVAL_MS`). Inherits the active profile preset when empty. |
| `RUNTIME_CACHE_TTL_MS` | Preset (`4000` / `3000` / `2000`) | In-memory TTL cache duration (ms) for runtime observations, workspace folders, and agent definitions (alias: `OBSERVATION_CACHE_TTL_MS`). |
| `RUNTIME_MAX_RECENT_BRAINS` | Preset (`12` / `20` / `24`) | Maximum number of recent `brain/` session directories scanned (`src/lib/runtime/runtimeConfig.ts`). |
| `RUNTIME_GIT_CACHE_TTL_MS` | Preset (`8000` / `6000` / `4000`) | In-memory TTL cache duration (ms) for read-only Git repository status checks. |
| `RUNTIME_WATCH_DEBOUNCE_MS` | Preset (`400` / `250` / `150`) | Debounce delay (ms) for filesystem watch notifications. |
| `RUNTIME_INVALIDATION_COOLDOWN_MS` | Preset (`300` / `200` / `100`) | Minimum cooldown (ms) between runtime cache invalidation cycles. |
| `RUNTIME_WORKSPACE_SCAN_CONCURRENCY` | Preset (`2` / `3` / `4`) | Maximum number of concurrent workspace folder scans. |
| `RUNTIME_MAX_LOG_ENTRIES` | `250` | Maximum number of structured transcript log entries returned in a snapshot. |
| `RUNTIME_MAX_HISTORY_ENTRIES` | `50` | Maximum number of history entries read from `history.jsonl`. |
| `RUNTIME_ACTIVE_WINDOW_MS` | `300000` | Time window (ms) used to evaluate active agent status. |
| `RUNTIME_MAX_FILE_CACHE` | `256` | Maximum number of `mtimeMs`/size-keyed parsed file entries cached in memory. |

Note: `AUTH_SESSION_TTL_SECONDS`, `RUNTIME_MAX_LOG_ENTRIES`, `RUNTIME_MAX_HISTORY_ENTRIES`, `RUNTIME_ACTIVE_WINDOW_MS`, `RUNTIME_MAX_FILE_CACHE`, `RUNTIME_INVALIDATION_COOLDOWN_MS`, and `RUNTIME_WORKSPACE_SCAN_CONCURRENCY` are not listed in `.env.example` or `docker-compose.yaml` `environment:` explicitly, but can be added to `.env` (loaded into the container via `env_file: ./.env` in `docker-compose.yaml`) or supplied to the Node.js process environment.

### Adaptive Performance Profiles and Hardware Presets

`PERFORMANCE_PROFILE` controls server polling, cache TTL, Git cache TTL, watcher debounce, invalidation cooldown, and scan concurrency (`src/lib/runtime/runtimeConfig.ts`). Supported values are `auto` (detects host CPU count and RAM: `low` for `<= 2` CPUs or `<= 4 GiB` RAM, `high` for `>= 8` CPUs and `>= 16 GiB` RAM, `balanced` otherwise), `low`, `balanced`, and `high`. Client WebGL rendering (`src/lib/three/scene/performanceProfile.ts`) independently adapts `maxPixelRatio`, `targetFps`, and `antialias` for `low`, `balanced`, and `high` hardware tiers, including software renderer detection (`SwiftShader`, `llvmpipe`, `Microsoft Basic Render`). See [docs/configuration.md](docs/configuration.md) for the complete preset matrix.

Example `.env` presets by device class:

- **Low-end (2 vCPU, 2-4 GiB RAM)**: `BUILD_WORKERS=1`, `BUILD_NODE_HEAP_MB=1024`, `BUILD_NATIVE_THREADS=1`, `BUILD_UV_THREADS=2`, `DOCKER_CPUS=1`, `DOCKER_MEM_LIMIT=1024m`, `DOCKER_PIDS_LIMIT=96`, `PERFORMANCE_PROFILE=low`
- **Mid-end (4 vCPU, 8 GiB RAM)**: `BUILD_WORKERS=1`, `BUILD_NODE_HEAP_MB=1536`, `BUILD_NATIVE_THREADS=1`, `BUILD_UV_THREADS=2`, `DOCKER_CPUS=2`, `DOCKER_MEM_LIMIT=1536m`, `DOCKER_PIDS_LIMIT=128`, `PERFORMANCE_PROFILE=balanced`
- **High-end (8+ vCPU, 16+ GiB RAM)**: `BUILD_WORKERS=2`, `BUILD_NODE_HEAP_MB=2048`, `BUILD_NATIVE_THREADS=2`, `BUILD_UV_THREADS=4`, `DOCKER_CPUS=4`, `DOCKER_MEM_LIMIT=2048m`, `DOCKER_PIDS_LIMIT=192`, `PERFORMANCE_PROFILE=high`

## Development Guide

### Technology Stack

All dependencies listed below are sourced directly from `package.json`:

- **Framework**: `Next.js` (`^16.4.6`)
- **UI Library**: `React` (`^19.3.1`), `React DOM` (`^19.3.1`)
- **Language**: `TypeScript` (`^5.9.3`)
- **Styling**: `Tailwind CSS` (`^3.4.19`), `PostCSS` (`^8.5.34`), `Autoprefixer` (`^10.7.1`)
- **3D Engine**: `Three.js` (`^0.187.0`)
- **Charts**: `Apache ECharts` (`^6.1.0`)
- **Icons**: `Font Awesome` (`@fortawesome/fontawesome-svg-core` `^7.3.1`, `@fortawesome/free-solid-svg-icons` `^7.3.1`, `@fortawesome/react-fontawesome` `^3.5.0`)
- **Linting**: `ESLint` (`^9.39.5`), `eslint-config-next` (`^16.4.6`)
- **Testing**: Node.js built-in `node:test` runner with `jiti` (`^2.7.0`)

### Directory Structure

- `src/app/`: Next.js App Router routes (`/`, `/login` including `redirect.ts`, `/docs`, `/history`, `/monitoring/token-usage`, `/monitoring/progress`, `/monitoring/logs`), API routes (`/api/health`, `/api/runtime`, `/api/runtime/stream`, `/api/auth/{login,logout,session}`), `layout.tsx`, `globals.css`, `error.tsx`, and `global-error.tsx`.
- `src/proxy.ts`: Request authentication proxy protecting routes and APIs when `AUTH_ENABLED=true`.
- `src/components/`: Root UI shell, providers, accessibility hooks, floating corner widgets/drawers (`src/components/floating/`), monitoring views (`src/components/monitoring/`), and SSE/BroadcastChannel transport modules (`src/components/runtime/`).
- `src/lib/`:
  - `src/lib/auth/`: Auth config, `scrypt` password verification, `HMAC-SHA256` session signing/revocation, rate limiting, and API request guards.
  - `src/lib/i18n/`: `EN` and `ID` translation dictionaries (`en.ts`, `id.ts`, `docsEn.ts`, `docsId.ts`, `index.ts`, `types.ts`).
  - `src/lib/runtime/`: Read-only runtime and workspace modules (`runtimeReaders.ts`, `runtimeReaderTypes.ts`, `fileCacheReader.ts`, `transcriptReader.ts`, `subagentEvaluator.ts`, `feedbackDetector.ts`, `delegationTreeBuilder.ts`, `activeSessionResolver.ts`, `agentDefinitions.ts`, `conversationSummaryReader.ts`, `runtimeService.ts`, `runtimeStreamBroadcaster.ts`, `runtimeTranscriptHelpers.ts`, `workspaceActivityReader.ts`, `workspaceFolders.ts`, `tokenMetrics.ts`, `timezone.ts`, `ttlCache.ts`, `runtimeConfig.ts`, `types.ts`, `format.ts`, `asyncHelpers.ts`, `useRuntimeStream.ts`).
  - `src/lib/three/`: Procedural `Three.js` scene, area layout, avatar rigs/poses/navigation (`avatar/`), furniture/workstation props (`props/`), camera/raycast/input/render-profile controllers (`scene/`, including `performanceProfile.ts`), `ServerRackBuilder`, `Dekorasi`, `Blueprint`, and `sharedAssets.ts`.
  - `src/lib/themeColors.ts`, `src/lib/navigation.ts`, `src/lib/icons.ts`.
- `scripts/`: CLI utilities (`hash-password.mjs`, `run-tests.mjs`).
- `tests/`: Automated unit and security test suites for `node:test` (`agent-definitions.test.ts`, `auth-password.test.ts`, `auth-rate-limit.test.ts`, `auth-session.test.ts`, `performance-profile.test.ts`, `redact.test.ts`, `security-guards.test.ts`).
- `install/`: Cross-OS user-space installers and credential updaters (`install.sh`, `install.ps1`, `install.bat`, `set-password.sh`, `set-password.ps1`).
- `docs/`: Technical and operational documentation:
  - `docs/architecture.md`: System architecture, Next.js App Router hierarchy, and runtime stream coordination.
  - `docs/authentication.md`: Authentication architecture, `scrypt` password hashing, signed session cookies, rate limiting, and reverse proxy trust behavior.
  - `docs/configuration.md`: Environment variable reference for `.env.example`, Docker Compose, authentication, and runtime tuning.
  - `docs/installation.md`: System prerequisites, automated cross-platform installers, manual setup, and health verification.
  - `docs/runtime-schema.md`: Antigravity runtime and workspace schema, agent discovery, folder classification, and `RuntimeSnapshot` mapping.
  - `docs/troubleshooting.md`: Diagnosis and resolution steps for runtime detection, missing `.agents/agents/` warnings, authentication errors, and build/runtime CPU tuning.
- `Dockerfile`: Multi-stage `node:26-alpine` standalone build running as non-root `nextjs` (`APP_UID`/`APP_GID` default `1000`), `tini` PID 1 init, `git` for read-only repository status checks, and `/api/health` healthcheck.
- `docker-compose.yaml`: Hardened container deployment with `read_only: true`, `cap_drop: [ALL]`, `no-new-privileges: true`, `tmpfs` mounts, resource caps, log rotation, and `:ro` host volume mounts.

### Available Scripts

| Command | Description |
| :--- | :--- |
| `npm run dev` | Starts the Next.js development server on port `8888`. |
| `npm run build` | Builds the Next.js standalone production bundle. |
| `npm run start` | Starts the Next.js production server on port `8888`. |
| `npm run lint` | Runs ESLint across the codebase. |
| `npm test` | Runs automated unit and security tests using `node:test`. |
| `npm run typecheck` | Runs TypeScript type checking (`tsc --noEmit`). |
| `npm run auth:hash` | Runs `scripts/hash-password.mjs` to generate `AUTH_PASSWORD_HASH` and `AUTH_SECRET`. |

### Building and Running with Docker Compose (User-Space)

Run all Docker commands from the project root as a non-root user:

```bash
# Build and start in detached mode using .env in the project root
docker compose up -d --build

# Or build explicitly with Docker Buildx using matching host UID/GID
docker buildx build --load \
  --build-arg APP_UID="${APP_UID:-1000}" \
  --build-arg APP_GID="${APP_GID:-1000}" \
  -t agy-visual-office:latest \
  .

docker compose up -d --no-build
```

## Information

- **Package Name**: `agy-visual-office`
- **Version**: `0.1.0`
- **Node.js Requirement**: `>=20.9.0` (`.nvmrc`: `v26.13.1`, container base image: `node:26-alpine`)
- **Default Port**: `8888`
- **Default Host Bind**: `0.0.0.0` (`docker-compose.yaml` fallback when `BIND_ADDRESS` is unset); `127.0.0.1` in `install/install.sh`, `install/install.ps1`, and `.env.example`
- **Container Hardening**: `read_only: true`, `cap_drop: ["ALL"]`, `no-new-privileges: true`, non-root user (`APP_UID`/`APP_GID` default `1000`), `tini` PID 1 entrypoint, `tmpfs` for `/tmp` (`128m`) and `/app/.next/cache` (`64m`), resource limits (`cpus: "${DOCKER_CPUS:-2}"`, `mem_limit: "${DOCKER_MEM_LIMIT:-1536m}"`, `pids_limit: ${DOCKER_PIDS_LIMIT:-128}`), read-only host mounts (`:ro`), and `HEALTHCHECK` against `/api/health`.
- **HTTP Security Headers (`next.config.ts`)**: `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, `Permissions-Policy: camera=(), microphone=(), geolocation=()`, `poweredByHeader: false`, and strict `Content-Security-Policy`.

## License

This project is licensed under the GNU General Public License v3.0 (`GPL-3.0`), as declared in `package.json` and [LICENSE](LICENSE).
