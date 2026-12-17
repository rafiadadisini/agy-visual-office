# Configuration Reference

This document lists all environment variables used by AGY Visual Office across `.env.example`, `docker-compose.yaml`, `Dockerfile`, `next.config.ts`, authentication modules, and runtime reader modules.

## 1. Core Environment Variables (`.env.example` and `docker-compose.yaml`)

| Variable | Default Value | Description |
| --- | --- | --- |
| `BIND_ADDRESS` | `0.0.0.0` (`docker-compose.yaml`) / `127.0.0.1` (`.env.example`, installers) | Host IP address bound by Docker Compose (`${BIND_ADDRESS:-0.0.0.0}:${PORT:-8888}:8888`). Falls back to `0.0.0.0` when unset in `docker-compose.yaml`, while `install/install.sh`, `install/install.ps1`, and `.env.example` default to `127.0.0.1`. |
| `PORT` | `8888` | Host TCP port mapped by Docker Compose to container port `8888`. In local Node.js mode, pass this port via `-p` or `PORT`. |
| `APP_UID` | `1000` | Host user ID mapped to the non-root `nextjs` container user (build arg in `Dockerfile` and owner of `tmpfs` mounts in `docker-compose.yaml`). |
| `APP_GID` | `1000` | Host group ID mapped to the `nodejs` container group (build arg in `Dockerfile` and group owner of `tmpfs` mounts in `docker-compose.yaml`). |
| `HOST_WORKSPACE_PATH` | `../dashboard` (`.env.example`, `docker-compose.yaml`) / `<parent_dir>/dashboard` (installers) | Absolute or relative path on the host machine mounted read-only (`:ro`) to `/host/workspace` in Docker Compose. Interactive installers require this directory to already exist. |
| `HOST_RUNTIME_PATH` | `./.gemini/antigravity-cli` | Absolute or relative path on the host machine mounted read-only (`:ro`) to `/host/antigravity-cli` in Docker Compose. |
| `WORKSPACE_MOUNT_PATH` | `/host/workspace` | Directory path read by the backend (`getWorkspaceMountPath()`) to scan workspace folders and `.agents/agents/`. In local Node.js mode, set this to the host workspace path. |
| `RUNTIME_MOUNT_PATH` | `/host/antigravity-cli` | Directory path read by the backend (`getRuntimeMountPath()`) to scan Antigravity runtime state (`brain/`, `history.jsonl`, `conversation_summaries.db`). In local Node.js mode, set this to the host runtime path. |
| `APP_TIMEZONE` | `""` (empty) | Optional IANA timezone identifier (for example `UTC` or `Asia/Jakarta`) validated with `Intl.DateTimeFormat` in `src/lib/runtime/timezone.ts`. When empty or invalid, timestamps use the runtime/browser default timezone. |
| `AUTH_ENABLED` | `true` | Enables or disables dashboard authentication (`true` or `false`). Any value other than `"false"` (case-insensitive) keeps authentication active. |
| `AUTH_USERNAME` | `admin` | Username checked during `POST /api/auth/login`. Falls back to `"admin"` if empty. |
| `AUTH_PASSWORD_HASH` | `""` (empty) | Password hash in `scrypt$<saltHex>$<derivedKeyHex>` format (`16`-byte+ hex salt, `64`-byte hex key). Required when `AUTH_ENABLED=true`. |
| `AUTH_SECRET` | `""` (empty) | Signing secret for `HMAC-SHA256` session cookies. Minimum `32` characters required when `AUTH_ENABLED=true`. |
| `TRUST_PROXY` | `false` | Set to `true` only behind a trusted HTTPS reverse proxy so `X-Forwarded-Proto` enables `Secure` cookies and `X-Forwarded-For` / `X-Real-IP` supplies client IPs for login rate limiting. |

## 2. Docker Build Arguments and Container Resource Limits

The following variables in `.env.example`, `Dockerfile`, and `docker-compose.yaml` control build concurrency, compiler memory usage, and container resource caps:

| Variable | Default Value | Scope | Description |
| --- | --- | --- | --- |
| `BUILD_WORKERS` | `1` | `Dockerfile` (`builder`), `docker-compose.yaml` | Passed as `NEXT_BUILD_WORKERS` during `npm run build` to set Next.js `experimental.cpus`. When `NEXT_BUILD_WORKERS` is unset outside Docker, `next.config.ts` defaults to `2`. |
| `BUILD_NODE_HEAP_MB` | `1536` | `Dockerfile` (`builder`), `docker-compose.yaml` | Sets `NODE_OPTIONS="--max-old-space-size=${BUILD_NODE_HEAP_MB}"` (in megabytes) during the Next.js build stage. |
| `BUILD_NATIVE_THREADS` | `1` | `Dockerfile` (`builder`), `docker-compose.yaml` | Sets `RAYON_NUM_THREADS` and `TOKIO_WORKER_THREADS` during the Next.js build stage. |
| `BUILD_UV_THREADS` | `2` | `Dockerfile` (`builder`), `docker-compose.yaml` | Sets `UV_THREADPOOL_SIZE` during the `builder` stage. The `deps` stage sets `UV_THREADPOOL_SIZE=2` for `npm ci`. |
| `DOCKER_CPUS` | `2` | `docker-compose.yaml` | Container CPU quota (`cpus: "${DOCKER_CPUS:-2}"`). |
| `DOCKER_MEM_LIMIT` | `1536m` | `docker-compose.yaml` | Container memory cap (`mem_limit: "${DOCKER_MEM_LIMIT:-1536m}"`). |
| `DOCKER_PIDS_LIMIT` | `128` | `docker-compose.yaml` | Maximum number of processes/threads in the container (`pids_limit: ${DOCKER_PIDS_LIMIT:-128}`). |

## 3. Adaptive Performance Profiles and Runtime Tuning

### Server Runtime Performance Profiles (`src/lib/runtime/runtimeConfig.ts`)

`PERFORMANCE_PROFILE` (default: `auto` in `.env.example` and `docker-compose.yaml`) selects the server runtime preset. Valid values are `auto`, `low`, `balanced`, and `high`.

When `PERFORMANCE_PROFILE=auto` (or any unrecognized value), `resolvePerformanceProfile()` inspects `os.availableParallelism()` (falling back to `os.cpus().length`) and `os.totalmem()`:

- `low`: selected when CPU count `<= 2` or total memory `<= 4 GiB`.
- `high`: selected when CPU count `>= 8` and total memory `>= 16 GiB`.
- `balanced`: selected for all other host capacities.

Preset values applied by `PROFILE_PRESETS`:

| Setting (`RuntimeConfig` field) | `low` | `balanced` | `high` | Override Variable |
| --- | --- | --- | --- | --- |
| `streamIntervalMs` | `4000` | `3000` | `2000` | `RUNTIME_STREAM_INTERVAL_MS` (alias: `STREAM_INTERVAL_MS`) |
| `cacheTtlMs` | `4000` | `3000` | `2000` | `RUNTIME_CACHE_TTL_MS` (alias: `OBSERVATION_CACHE_TTL_MS`) |
| `maxRecentBrains` | `12` | `20` | `24` | `RUNTIME_MAX_RECENT_BRAINS` |
| `gitCacheTtlMs` | `8000` | `6000` | `4000` | `RUNTIME_GIT_CACHE_TTL_MS` |
| `watchDebounceMs` | `400` | `250` | `150` | `RUNTIME_WATCH_DEBOUNCE_MS` |
| `invalidationCooldownMs` | `300` | `200` | `100` | `RUNTIME_INVALIDATION_COOLDOWN_MS` |
| `workspaceScanConcurrency` | `2` | `3` | `4` | `RUNTIME_WORKSPACE_SCAN_CONCURRENCY` |

### Client WebGL Adaptive Rendering (`src/lib/three/scene/performanceProfile.ts`)

Independent of `PERFORMANCE_PROFILE`, the browser 3D scene detects client hardware via `detectClientRenderProfile()` and `resolveClientRenderProfile()` using `navigator.hardwareConcurrency`, `navigator.deviceMemory`, and WebGL renderer inspection (`WEBGL_debug_renderer_info` `UNMASKED_RENDERER_WEBGL` and `gl.RENDERER`):

- **Software Renderer Detection**: `isSoftwareWebGLRenderer()` checks renderer strings against `SwiftShader`, `llvmpipe`, and `Microsoft Basic Render`.
- **`low` tier**: Selected when a software renderer is detected, `hardwareConcurrency <= 4` (or unavailable), or `deviceMemory <= 4` GiB. Applies `maxPixelRatio: 1`, `targetFps: 30`, and `antialias: !isSoftwareRenderer`.
- **`balanced` tier**: Selected when hardware-accelerated and `4 < hardwareConcurrency <= 8` (with `deviceMemory > 4` or unavailable). Applies `maxPixelRatio: 1.5`, `targetFps: 45`, and `antialias: true`.
- **`high` tier**: Selected when hardware-accelerated and `hardwareConcurrency > 8` (with `deviceMemory > 4` or unavailable). Applies `maxPixelRatio: MAX_PIXEL_RATIO` (`1`, defined in `src/lib/three/scene/constants.ts`), `targetFps: 60`, and `antialias: true`.

### Optional Authentication and Runtime Override Variables

These variables are optional overrides read directly from `process.env` by `src/lib/auth/config.ts`, `src/lib/runtime/runtimeConfig.ts`, and `next.config.ts`. Leaving a `RUNTIME_*` override empty uses the active `PERFORMANCE_PROFILE` preset value:

| Variable | Default Value | Module | Description |
| --- | --- | --- | --- |
| `AUTH_SESSION_TTL_SECONDS` | `43200` | `src/lib/auth/config.ts` | Positive integer session cookie lifetime in seconds (`43200` = 12 hours). |
| `PERFORMANCE_PROFILE` | `auto` | `src/lib/runtime/runtimeConfig.ts` | Adaptive server runtime profile (`auto`, `low`, `balanced`, or `high`). |
| `RUNTIME_STREAM_INTERVAL_MS` | Preset (`4000` / `3000` / `2000`) | `src/lib/runtime/runtimeConfig.ts` | Periodic SSE snapshot broadcast interval in milliseconds when at least one client is connected. Fallback alias: `STREAM_INTERVAL_MS`. |
| `RUNTIME_CACHE_TTL_MS` | Preset (`4000` / `3000` / `2000`) | `src/lib/runtime/runtimeConfig.ts` | In-memory TTL cache duration in milliseconds for workspace, agent definition, SQLite summary, and runtime observation readers. Fallback alias: `OBSERVATION_CACHE_TTL_MS`. |
| `RUNTIME_MAX_RECENT_BRAINS` | Preset (`12` / `20` / `24`) | `src/lib/runtime/runtimeConfig.ts` | Maximum number of recent parent and non-parent directories selected per scan in `brain/`. |
| `RUNTIME_GIT_CACHE_TTL_MS` | Preset (`8000` / `6000` / `4000`) | `src/lib/runtime/runtimeConfig.ts` | Cache TTL in milliseconds for read-only Git repository status inspection. |
| `RUNTIME_WATCH_DEBOUNCE_MS` | Preset (`400` / `250` / `150`) | `src/lib/runtime/runtimeConfig.ts` | Debounce window in milliseconds for filesystem watch event aggregation. |
| `RUNTIME_INVALIDATION_COOLDOWN_MS` | Preset (`300` / `200` / `100`) | `src/lib/runtime/runtimeConfig.ts` | Cooldown interval in milliseconds between runtime cache invalidations. |
| `RUNTIME_WORKSPACE_SCAN_CONCURRENCY` | Preset (`2` / `3` / `4`) | `src/lib/runtime/runtimeConfig.ts` | Maximum number of concurrent workspace folder scans. |
| `RUNTIME_MAX_LOG_ENTRIES` | `250` | `src/lib/runtime/runtimeConfig.ts` | Maximum number of structured log entries returned in `RuntimeSnapshot.logs.entries`. |
| `RUNTIME_MAX_HISTORY_ENTRIES` | `50` | `src/lib/runtime/runtimeConfig.ts` | Maximum number of recent entries read from `history.jsonl`. |
| `RUNTIME_ACTIVE_WINDOW_MS` | `300000` | `src/lib/runtime/runtimeConfig.ts` | Activity recency window in milliseconds (`300000` = 5 minutes) used to evaluate active agents, pending feedback, and active root sessions. |
| `RUNTIME_MAX_FILE_CACHE` | `256` | `src/lib/runtime/runtimeConfig.ts` | Maximum number of parsed JSON/JSONL files retained in the LRU file cache (`parsedFileCache`). |
| `NEXT_BUILD_WORKERS` | `2` (`1` via `BUILD_WORKERS` in `Dockerfile`) | `next.config.ts` | Number of worker CPUs passed to Next.js `experimental.cpus` during `next build`. |

### Example `.env` Presets by Hardware Tier

Low-end host (2 vCPU, 2-4 GiB RAM):

```dotenv
BUILD_WORKERS=1
BUILD_NODE_HEAP_MB=1024
BUILD_NATIVE_THREADS=1
BUILD_UV_THREADS=2
DOCKER_CPUS=1
DOCKER_MEM_LIMIT=1024m
DOCKER_PIDS_LIMIT=96
PERFORMANCE_PROFILE=low
```

Mid-end host (4 vCPU, 8 GiB RAM):

```dotenv
BUILD_WORKERS=1
BUILD_NODE_HEAP_MB=1536
BUILD_NATIVE_THREADS=1
BUILD_UV_THREADS=2
DOCKER_CPUS=2
DOCKER_MEM_LIMIT=1536m
DOCKER_PIDS_LIMIT=128
PERFORMANCE_PROFILE=balanced
```

High-end host (8+ vCPU, 16+ GiB RAM):

```dotenv
BUILD_WORKERS=2
BUILD_NODE_HEAP_MB=2048
BUILD_NATIVE_THREADS=2
BUILD_UV_THREADS=4
DOCKER_CPUS=4
DOCKER_MEM_LIMIT=2048m
DOCKER_PIDS_LIMIT=192
PERFORMANCE_PROFILE=high
```

## 4. Fixed Container Environment Settings

In `docker-compose.yaml` and `Dockerfile`, the container service sets the following internal runtime values:

- `NODE_ENV=production`
- `PORT=8888`
- `HOSTNAME=0.0.0.0` (container-internal listener; host exposure remains controlled by `BIND_ADDRESS` and `PORT` in `ports`)
- `NEXT_TELEMETRY_DISABLED=1` (in `Dockerfile`)
- `NODE_OPTIONS="--max-old-space-size=${BUILD_NODE_HEAP_MB}"` (during `Dockerfile` builder stage, default `1536`)
- `UV_THREADPOOL_SIZE=2` (during `Dockerfile` `deps` stage, and `${BUILD_UV_THREADS}` default `2` during `builder` stage)

## 5. Docker Read-Only Mounts and Bind Address Behavior

### Read-Only Volume Mounts (`:ro`)

`docker-compose.yaml` mounts both host paths with the `:ro` flag:

```yaml
volumes:
  - ${HOST_WORKSPACE_PATH:-../dashboard}:/host/workspace:ro
  - ${HOST_RUNTIME_PATH:-./.gemini/antigravity-cli}:/host/antigravity-cli:ro
```

Because the container root filesystem is also mounted `read_only: true`, all runtime inspection is strictly non-destructive:

- **SQLite WAL/SHM Handling**: `src/lib/runtime/conversationSummaryReader.ts` never writes to the `:ro` mount. It copies `conversation_summaries.db` and `conversation_summaries.db-wal` (up to `128 MiB` combined) into a private directory under `/tmp` (backed by a `128m` `tmpfs` mount) and opens the copy with `PRAGMA query_only = ON`. If snapshot creation fails, it falls back to opening the source file via `file:...?mode=ro&immutable=1`.
- **Git Inspection**: `src/lib/runtime/workspaceActivityReader.ts` executes `git` with `--no-optional-locks`, `core.fsmonitor=false`, `core.hooksPath=/dev/null`, `protocol.file.allow=never`, `GIT_CONFIG_NOSYSTEM=1`, `GIT_CONFIG_GLOBAL=/dev/null`, and `HOME=/tmp` so Git commands do not create lock files or write to `:ro` host repositories.

### Bind Address Policy

- `docker-compose.yaml` falls back to `0.0.0.0` (`${BIND_ADDRESS:-0.0.0.0}:${PORT:-8888}:8888`) when `BIND_ADDRESS` is unset, while `install/install.sh`, `install/install.ps1`, and `.env.example` default to `BIND_ADDRESS=127.0.0.1`.
- Setting `BIND_ADDRESS=127.0.0.1` restricts host port exposure to the local loopback interface.
- If external access is required, keep `BIND_ADDRESS=127.0.0.1` and terminate TLS with a reverse proxy on the same host, or use `BIND_ADDRESS=0.0.0.0` behind a trusted HTTPS reverse proxy with `AUTH_ENABLED=true` and `TRUST_PROXY=true`.
- Keep `env_file` optional flag (`required: false`) in mind: if `.env` does not exist when running `docker compose`, Docker Compose uses inline defaults (`BIND_ADDRESS` fallback `0.0.0.0` and `AUTH_ENABLED=true` with empty `AUTH_PASSWORD_HASH` and `AUTH_SECRET`), causing authentication endpoints to fail closed with HTTP `503` until `.env` is populated.
