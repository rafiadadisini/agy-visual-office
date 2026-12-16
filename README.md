# AGY Visual Office

## Overview

`AGY Visual Office` is a web-based 3D virtual office visualization and real-time runtime monitoring dashboard for Antigravity workspaces. The application combines an interactive procedural `Three.js` 3D office scene, a four-corner floating control interface, a full navigation sidebar, a single persistent Server-Sent Events (SSE) stream on `/api/runtime/stream` managed by `RuntimeProvider` (`src/components/runtime/`), and dedicated monitoring and history pages.

Key architectural and operational characteristics:

- **Zero Dummy Policy**: All agent states, workspace server racks, telemetry counters, token usage metrics, task progress, logs, activity history, and Git summaries are read directly in read-only mode (`:ro`) from the host workspace and Antigravity runtime directories without synthetic fallbacks, mock data, or hardcoded placeholder records.
- **Generic Workspace Auto-Detection**: Static agent definitions are loaded from `.agents/agents/<agent-id>/agent.md` (along with `IDENTITY.md` and `AGENTS.md` for `coordinator-agent` when present). When `.agents/agents/` is absent or empty, `buildObservedAgentDefinitions` (`src/lib/runtime/agentDefinitions.ts`) automatically discovers and builds agent entries from observed runtime sessions under `brain/*` and active subagent descriptors.
- **Generic Server Area Categorization**: Non-hidden root directories in the workspace (excluding dot-prefixed directories such as `.agents`, `.creadentials`, and `.git`) are rendered as dynamic server racks in the 3D Server Area and classified generically into `code` (directories matching common source container names such as `project`, `projects`, `src`, `app`, `apps`, `packages`, `scripts`, `lib`, or containing a direct `.git` directory or child Git repositories), `docs` (`docs`, `doc`, `documentation`), `trash` (`trash`), and `workspace` (all other root directories).
- **Five Generic Wallboard Activity Phases**: The North wall LED wallboard renders five generic runtime activity phases (`Idle`, `Active`, `Delegating`, `Waiting Input`, and `Error`) derived factually from active agents, ephemeral subagents, and pending user input states.
- **Real-Time Stream Coordination**: A single server-side SSE broadcaster (`src/lib/runtime/runtimeStreamBroadcaster.ts`) pushes runtime snapshots with a concurrency limit (`20` simultaneous connections) and `15`s keepalive heartbeats. On the client, `BroadcastChannel` leader-follower election synchronizes updates across browser tabs, pauses inactive hidden tabs via `document.hidden`, recovers from `bfcache` via `pageshow`, applies a `5`s grace period before surfacing temporary stream interruptions, and falls back to HTTP polling on `/api/runtime` every `2500` ms when SSE is unavailable.
- **Automatic Timezone Formatting**: Timestamps are formatted automatically in the browser or system local timezone using `Intl.DateTimeFormat`, with an optional server-side IANA timezone override via `APP_TIMEZONE` (`src/lib/runtime/timezone.ts`).
- **Bilingual UI (i18n)**: Supports English (`en`, default) and Indonesian (`id`) through `LocaleProvider` and `LocaleToggle`, persisted in browser `localStorage`.
- **Authentication Enabled by Default**: Access to dashboard views and runtime endpoints requires authentication (`AUTH_ENABLED=true` by default) unless explicitly disabled for localhost-only usage.
- **Theming and Motion Accessibility**: Built with a five-color design palette defined in `src/lib/themeColors.ts` and `tailwind.config.ts`, Light and Dark modes (`ThemeProvider`), and `@media (prefers-reduced-motion: reduce)` rules in `src/app/globals.css`.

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

- Auto-detects the default host workspace (`$PWD`) and Antigravity CLI runtime directory (`$HOME/.gemini/antigravity-cli` on Linux/macOS, `%USERPROFILE%\.gemini\antigravity-cli` on Windows).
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
- **Session Cookies (`src/lib/auth/session.ts`)**: Successful login issues an `HttpOnly`, `SameSite=Lax` cookie named `agy_session` signed with Web Crypto `HMAC-SHA256`. Default session TTL is `43200` seconds (`12` hours), configurable via `AUTH_SESSION_TTL_SECONDS`.
- **In-Memory Rate Limiter (`src/lib/auth/rateLimit.ts`)**: Limits failed login attempts to `5` attempts within a `60`-second window (returning HTTP `429` with a `Retry-After` header) and bounds memory usage to `1024` tracked client entries.
- **Middleware & Explicit API Guards**: `src/proxy.ts` enforces session checks across all non-public pages and API routes. Additionally, `/api/runtime` (`src/app/api/runtime/route.ts`) and `/api/runtime/stream` (`src/app/api/runtime/stream/route.ts`) invoke `requireApiSession` (`src/lib/auth/requestGuard.ts`) explicitly, and active SSE streams re-validate session tokens periodically.
- **Public Routes**: `/login`, `/api/auth/login`, `/api/auth/logout`, `/api/auth/session`, `/api/health`, `/icon.svg`, `/favicon.ico`, and `/_next/*` remain accessible without an active session so login, session inspection, and container health checks function properly.

### Credential Management Utilities

- **CLI Hash & Secret Generator (`npm run auth:hash`)**: Executes `scripts/hash-password.mjs` using interactive hidden TTY input or `--stdin` (CLI password arguments are rejected to avoid process-list exposure). Supports `--hash-only`, `--secret-only`, and `--json`.
- **Credential Update Scripts**:
  - Linux / macOS: `./install/set-password.sh [--env-file <path>]`
  - Windows: `powershell -NoProfile -ExecutionPolicy Bypass -File .\install\set-password.ps1 [-EnvFile <path>]`
  Both scripts update `AUTH_USERNAME` and `AUTH_PASSWORD_HASH` in `.env` (and generate `AUTH_SECRET` if empty) without altering other environment variables.

### Localhost Bypass & Reverse Proxy Notes

- **Localhost-Only Bypass**: Setting `AUTH_ENABLED=false` disables login enforcement. This configuration is intended strictly for localhost bindings (`127.0.0.1`, `localhost`, or `::1`), and the interactive installers disallow `AUTH_ENABLED=false` when `BIND_ADDRESS` is not a localhost address.
- **Network Binding & HTTPS Reverse Proxy**: `docker-compose.yaml` binds the exposed port to `BIND_ADDRESS=127.0.0.1` by default. If you expose the application externally, keep `BIND_ADDRESS=127.0.0.1` or bind behind an HTTPS reverse proxy with `TRUST_PROXY=true`. Enabling `TRUST_PROXY=true` instructs `isHttpsRequest` (`src/lib/auth/requestGuard.ts`) to inspect `X-Forwarded-Proto` for setting the cookie `Secure` flag and instructs `getClientIdentifier` (`src/lib/auth/rateLimit.ts`) to read `X-Forwarded-For` / `X-Real-IP` for per-client rate limiting. When `TRUST_PROXY=false`, forwarding headers are ignored.

## User Guide

### Accessing the Application

By default, the service listens on `http://127.0.0.1:8888`. When `AUTH_ENABLED=true`, unauthenticated requests redirect to `/login`.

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
   - Provides navigation across `/`, `/monitoring/token-usage`, `/monitoring/progress`, `/monitoring/logs`, and `/history`, along with `LocaleToggle` and a `Logout` button (rendered when `AUTH_ENABLED=true`, calling `POST /api/auth/logout` and redirecting to `/login`).

4. **Monitoring & History Pages**
   - **Token Usage (`/monitoring/token-usage`)**: Scope selector (`Active Session`, `Today`, `All Recorded Sessions` with factual fallback when no active session exists), summary cards (`Total Tokens`, `Input`, `Cache Read`, `Output`, `Cache Hit Ratio`, `Detected Models`), modular `Apache ECharts` trend graph (`TokenUsageChart.tsx`), model breakdown table, and recent token sample table.
   - **Progress (`/monitoring/progress`)**: Current active task banner, progress summary cards, active checklist (`update_steps`), per-agent delegation tree and latency, and session progress bars.
   - **Logs (`/monitoring/logs`)**: Two keyboard-accessible tabs: `Runtime Logs` (structured transcript logs filtered by level, agent, and search query with `20`-item client-side pagination) and `Workspace Activity` (`Git`, `Docs`, `Trash`, and `Folder` events attributed to `Agent`, `Manual User`, or `System` with source/category filters, search, and `20`-item pagination).
   - **History (`/history`)**: Workspace activity history from `history.jsonl` with status filter, search, localized timestamps, and `20`-item pagination.

5. **Login (`/login`)**
   - Displays session pre-check, username and password fields with visibility toggle, localized validation and rate-limit error messages, `LocaleToggle`, `ThemeToggle`, and safe internal `next` query redirect validation.

6. **Empty & Disconnected States**
   - When host mounts are unavailable, partially connected, or contain no operational data, `RuntimeStatusState` displays factual waiting, empty, or disconnected banners without rendering dummy avatars, racks, charts, or logs.

## Configuration

The following environment variables are read by `docker-compose.yaml`, `.env.example`, `src/lib/auth/`, `src/lib/runtime/timezone.ts`, and `src/lib/runtime/runtimeConfig.ts`:

| Variable | Default Value | Description |
| :--- | :--- | :--- |
| `BIND_ADDRESS` | `127.0.0.1` | Host IP address bound by Docker Compose (`docker-compose.yaml`). Use `0.0.0.0` only behind a trusted HTTPS reverse proxy. |
| `PORT` | `8888` | Host TCP port exposed by Docker Compose and mapped to container port `8888`. |
| `APP_UID` | `1000` | Host user ID mapped to the non-root `nextjs` container user during build and `tmpfs` mount permissions. |
| `APP_GID` | `1000` | Host group ID mapped to the non-root `nextjs` container user during build and `tmpfs` mount permissions. |
| `HOST_WORKSPACE_PATH` | `./workspace` | Host path to the workspace root mounted read-only into the container. |
| `HOST_RUNTIME_PATH` | `./.gemini/antigravity-cli` | Host path to the Antigravity CLI runtime directory mounted read-only into the container. |
| `WORKSPACE_MOUNT_PATH` | `/host/workspace` | Target path inside the container (or local Node.js path) for reading the workspace root. |
| `RUNTIME_MOUNT_PATH` | `/host/antigravity-cli` | Target path inside the container (or local Node.js path) for reading Antigravity runtime data. |
| `APP_TIMEZONE` | *(empty)* | Optional IANA timezone identifier (e.g., `UTC`, `America/New_York`). When empty, timestamps use the browser/system local timezone. |
| `AUTH_ENABLED` | `true` | Enables (`true`) or disables (`false`) login authentication. |
| `AUTH_USERNAME` | `admin` | Username required for dashboard login when `AUTH_ENABLED=true`. |
| `AUTH_PASSWORD_HASH` | *(empty)* | `scrypt` password hash (`scrypt$<saltHex>$<derivedKeyHex>`). Required when `AUTH_ENABLED=true`. |
| `AUTH_SECRET` | *(empty)* | Secret key (minimum `32` characters) used to sign and verify `HMAC-SHA256` session cookies. Required when `AUTH_ENABLED=true`. |
| `AUTH_SESSION_TTL_SECONDS` | `43200` | Optional session cookie lifetime in seconds (`12` hours default, parsed in `src/lib/auth/config.ts`). |
| `TRUST_PROXY` | `false` | Trusts `X-Forwarded-Proto`, `X-Forwarded-For`, and `X-Real-IP` headers when running behind a trusted HTTPS reverse proxy. |
| `RUNTIME_MAX_RECENT_BRAINS` | `24` | Maximum number of recent `brain/` session directories scanned (`src/lib/runtime/runtimeConfig.ts`). |
| `RUNTIME_MAX_LOG_ENTRIES` | `250` | Maximum number of structured transcript log entries returned in a snapshot. |
| `RUNTIME_MAX_HISTORY_ENTRIES` | `50` | Maximum number of history entries read from `history.jsonl`. |
| `RUNTIME_ACTIVE_WINDOW_MS` | `300000` | Time window (ms) used to evaluate active agent status. |
| `RUNTIME_CACHE_TTL_MS` | `2000` | In-memory TTL cache duration (ms) for runtime observations, workspace folders, and agent definitions (alias: `OBSERVATION_CACHE_TTL_MS`). |
| `RUNTIME_MAX_FILE_CACHE` | `256` | Maximum number of `mtimeMs`/size-keyed parsed file entries cached in memory. |
| `RUNTIME_STREAM_INTERVAL_MS` | `2000` | Server-side SSE snapshot broadcast interval in milliseconds (alias: `STREAM_INTERVAL_MS`). |

Note: `AUTH_SESSION_TTL_SECONDS` and `RUNTIME_*` variables are not listed in `.env.example` or `docker-compose.yaml` `environment:` explicitly, but can be added to `.env` (loaded into the container via `env_file: ./.env` in `docker-compose.yaml`) or supplied to the Node.js process environment.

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

### Directory Structure

- `src/app/`: Next.js App Router routes (`/`, `/login`, `/history`, `/monitoring/token-usage`, `/monitoring/progress`, `/monitoring/logs`), API routes (`/api/health`, `/api/runtime`, `/api/runtime/stream`, `/api/auth/{login,logout,session}`), `layout.tsx`, `globals.css`, `error.tsx`, and `global-error.tsx`.
- `src/proxy.ts`: Request authentication proxy protecting routes and APIs when `AUTH_ENABLED=true`.
- `src/components/`: Root UI shell, providers, accessibility hooks, floating corner widgets/drawers (`src/components/floating/`), monitoring views (`src/components/monitoring/`), and SSE/BroadcastChannel transport modules (`src/components/runtime/`).
- `src/lib/`:
  - `src/lib/auth/`: Auth config, `scrypt` password verification, `HMAC-SHA256` session signing, rate limiting, and API request guards.
  - `src/lib/i18n/`: `EN` and `ID` translation dictionaries (`en.ts`, `id.ts`, `index.ts`, `types.ts`).
  - `src/lib/runtime/`: Read-only runtime and workspace readers, SQLite WAL-safe summary reader, SSE broadcaster, token metrics, timezone formatter, TTL cache, and `RuntimeConfig`.
  - `src/lib/three/`: Procedural `Three.js` scene, area layout, avatar rigs/poses/navigation (`avatar/`), furniture/workstation props (`props/`), camera/raycast/input controllers (`scene/`), `ServerRackBuilder`, `Dekorasi`, `Blueprint`, and `sharedAssets.ts`.
  - `src/lib/themeColors.ts`, `src/lib/navigation.ts`, `src/lib/icons.ts`.
- `scripts/`: CLI utilities (`hash-password.mjs`).
- `install/`: Cross-OS user-space installers and credential updaters (`install.sh`, `install.ps1`, `install.bat`, `set-password.sh`, `set-password.ps1`).
- `docs/`: Technical schema documentation (`docs/runtime-schema.md`).
- `Dockerfile`: Multi-stage `node:26-alpine` standalone build running as non-root `nextjs` (`APP_UID`/`APP_GID` default `1000`), `tini` PID 1 init, `git` for read-only repository status checks, and `/api/health` healthcheck.
- `docker-compose.yaml`: Hardened container deployment with `read_only: true`, `cap_drop: [ALL]`, `no-new-privileges: true`, `tmpfs` mounts, resource caps, log rotation, and `:ro` host volume mounts.

### Available Scripts

| Command | Description |
| :--- | :--- |
| `npm run dev` | Starts the Next.js development server on port `8888`. |
| `npm run build` | Builds the Next.js standalone production bundle. |
| `npm run start` | Starts the Next.js production server on port `8888`. |
| `npm run lint` | Runs ESLint across the codebase. |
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
- **Default Host Bind**: `127.0.0.1`
- **Container Hardening**: `read_only: true`, `cap_drop: ["ALL"]`, `no-new-privileges: true`, non-root user (`APP_UID`/`APP_GID` default `1000`), `tini` PID 1 entrypoint, `tmpfs` for `/tmp` (`128m`) and `/app/.next/cache` (`64m`), resource limits (`cpus: "4"`, `mem_limit: "2g"`, `pids_limit: 128`), read-only host mounts (`:ro`), and `HEALTHCHECK` against `/api/health`.
- **HTTP Security Headers (`next.config.ts`)**: `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, `Permissions-Policy: camera=(), microphone=(), geolocation=()`, `poweredByHeader: false`, and strict `Content-Security-Policy`.

## License

This project is licensed under the GNU General Public License v3.0 (`GPL-3.0`), as declared in `package.json`.
