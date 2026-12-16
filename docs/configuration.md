# Configuration Reference

This document lists all environment variables used by AGY Visual Office across `.env.example`, `docker-compose.yaml`, `Dockerfile`, `next.config.ts`, authentication modules, and runtime reader modules.

## 1. Core Environment Variables (`.env.example` and `docker-compose.yaml`)

| Variable | Default Value | Description |
| --- | --- | --- |
| `BIND_ADDRESS` | `127.0.0.1` | Host IP address bound by Docker Compose (`${BIND_ADDRESS:-127.0.0.1}:${PORT:-8888}:8888`). Defaults to localhost-only access; use `0.0.0.0` only behind a trusted HTTPS reverse proxy. |
| `PORT` | `8888` | Host TCP port mapped by Docker Compose to container port `8888`. In local Node.js mode, pass this port via `-p` or `PORT`. |
| `APP_UID` | `1000` | Host user ID mapped to the non-root `nextjs` container user (build arg in `Dockerfile` and owner of `tmpfs` mounts in `docker-compose.yaml`). |
| `APP_GID` | `1000` | Host group ID mapped to the `nodejs` container group (build arg in `Dockerfile` and group owner of `tmpfs` mounts in `docker-compose.yaml`). |
| `HOST_WORKSPACE_PATH` | `./workspace` | Absolute or relative path on the host machine mounted read-only (`:ro`) to `/host/workspace` in Docker Compose. |
| `HOST_RUNTIME_PATH` | `./.gemini/antigravity-cli` | Absolute or relative path on the host machine mounted read-only (`:ro`) to `/host/antigravity-cli` in Docker Compose. |
| `WORKSPACE_MOUNT_PATH` | `/host/workspace` | Directory path read by the backend (`getWorkspaceMountPath()`) to scan workspace folders and `.agents/agents/`. In local Node.js mode, set this to the host workspace path. |
| `RUNTIME_MOUNT_PATH` | `/host/antigravity-cli` | Directory path read by the backend (`getRuntimeMountPath()`) to scan Antigravity runtime state (`brain/`, `history.jsonl`, `conversation_summaries.db`). In local Node.js mode, set this to the host runtime path. |
| `APP_TIMEZONE` | `""` (empty) | Optional IANA timezone identifier (for example `UTC` or `Asia/Jakarta`) validated with `Intl.DateTimeFormat` in `src/lib/runtime/timezone.ts`. When empty or invalid, timestamps use the runtime/browser default timezone. |
| `AUTH_ENABLED` | `true` | Enables or disables dashboard authentication (`true` or `false`). Any value other than `"false"` (case-insensitive) keeps authentication active. |
| `AUTH_USERNAME` | `admin` | Username checked during `POST /api/auth/login`. Falls back to `"admin"` if empty. |
| `AUTH_PASSWORD_HASH` | `""` (empty) | Password hash in `scrypt$<saltHex>$<derivedKeyHex>` format (`16`-byte+ hex salt, `64`-byte hex key). Required when `AUTH_ENABLED=true`. |
| `AUTH_SECRET` | `""` (empty) | Signing secret for `HMAC-SHA256` session cookies. Minimum `32` characters required when `AUTH_ENABLED=true`. |
| `TRUST_PROXY` | `false` | Set to `true` only behind a trusted HTTPS reverse proxy so `X-Forwarded-Proto` enables `Secure` cookies and `X-Forwarded-For` / `X-Real-IP` supplies client IPs for login rate limiting. |

## 2. Optional Authentication and Runtime Tuning Variables

These variables are optional overrides read directly from `process.env` by `src/lib/auth/config.ts`, `src/lib/runtime/runtimeConfig.ts`, and `next.config.ts`:

| Variable | Default Value | Module | Description |
| --- | --- | --- | --- |
| `AUTH_SESSION_TTL_SECONDS` | `43200` | `src/lib/auth/config.ts` | Positive integer session cookie lifetime in seconds (`43200` = 12 hours). |
| `RUNTIME_MAX_RECENT_BRAINS` | `24` | `src/lib/runtime/runtimeConfig.ts` | Maximum number of recent parent and non-parent directories selected per scan in `brain/`. |
| `RUNTIME_MAX_LOG_ENTRIES` | `250` | `src/lib/runtime/runtimeConfig.ts` | Maximum number of structured log entries returned in `RuntimeSnapshot.logs.entries`. |
| `RUNTIME_MAX_HISTORY_ENTRIES` | `50` | `src/lib/runtime/runtimeConfig.ts` | Maximum number of recent entries read from `history.jsonl`. |
| `RUNTIME_ACTIVE_WINDOW_MS` | `300000` | `src/lib/runtime/runtimeConfig.ts` | Activity recency window in milliseconds (`300000` = 5 minutes) used to evaluate active agents, pending feedback, and active root sessions. |
| `RUNTIME_CACHE_TTL_MS` | `2000` | `src/lib/runtime/runtimeConfig.ts` | In-memory TTL cache duration in milliseconds for workspace, agent definition, SQLite summary, and runtime observation readers. Also accepts fallback key `OBSERVATION_CACHE_TTL_MS`. |
| `RUNTIME_MAX_FILE_CACHE` | `256` | `src/lib/runtime/runtimeConfig.ts` | Maximum number of parsed JSON/JSONL files retained in the LRU file cache (`parsedFileCache`). |
| `RUNTIME_STREAM_INTERVAL_MS` | `2000` | `src/lib/runtime/runtimeConfig.ts` | Periodic SSE snapshot broadcast interval in milliseconds when at least one client is connected. Also accepts fallback key `STREAM_INTERVAL_MS`. |
| `NEXT_BUILD_WORKERS` | `2` (`1` in `Dockerfile`) | `next.config.ts` | Number of worker CPUs passed to Next.js `experimental.cpus` during `next build`. |

## 3. Fixed Container Environment Settings

In `docker-compose.yaml` and `Dockerfile`, the container service sets the following internal runtime values:

- `NODE_ENV=production`
- `PORT=8888`
- `HOSTNAME=0.0.0.0` (container-internal listener; host exposure remains controlled by `BIND_ADDRESS` and `PORT` in `ports`)
- `NEXT_TELEMETRY_DISABLED=1` (in `Dockerfile`)
- `NODE_OPTIONS="--max-old-space-size=1536"` (during `Dockerfile` builder stage)

## 4. Docker Read-Only Mounts and Bind Address Behavior

### Read-Only Volume Mounts (`:ro`)

`docker-compose.yaml` mounts both host paths with the `:ro` flag:

```yaml
volumes:
  - ${HOST_WORKSPACE_PATH:-./workspace}:/host/workspace:ro
  - ${HOST_RUNTIME_PATH:-./.gemini/antigravity-cli}:/host/antigravity-cli:ro
```

Because the container root filesystem is also mounted `read_only: true`, all runtime inspection is strictly non-destructive:

- **SQLite WAL/SHM Handling**: `src/lib/runtime/conversationSummaryReader.ts` never writes to the `:ro` mount. It copies `conversation_summaries.db` and `conversation_summaries.db-wal` (up to `128 MiB` combined) into a private directory under `/tmp` (backed by a `128m` `tmpfs` mount) and opens the copy with `PRAGMA query_only = ON`. If snapshot creation fails, it falls back to opening the source file via `file:...?mode=ro&immutable=1`.
- **Git Inspection**: `src/lib/runtime/workspaceActivityReader.ts` executes `git` with `--no-optional-locks`, `core.fsmonitor=false`, `core.hooksPath=/dev/null`, `protocol.file.allow=never`, `GIT_CONFIG_NOSYSTEM=1`, `GIT_CONFIG_GLOBAL=/dev/null`, and `HOME=/tmp` so Git commands do not create lock files or write to `:ro` host repositories.

### Bind Address Policy

- `BIND_ADDRESS=127.0.0.1` restricts host port exposure to the local loopback interface.
- If external access is required, keep `BIND_ADDRESS=127.0.0.1` and terminate TLS with a reverse proxy on the same host, or set `BIND_ADDRESS=0.0.0.0` only behind a trusted HTTPS reverse proxy with `AUTH_ENABLED=true` and `TRUST_PROXY=true`.
- Keep `env_file` optional flag (`required: false`) in mind: if `.env` does not exist when running `docker compose`, Docker Compose uses inline defaults (`AUTH_ENABLED=true` with empty `AUTH_PASSWORD_HASH` and `AUTH_SECRET`), causing authentication endpoints to fail closed with HTTP `503` until `.env` is populated.
