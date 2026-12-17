# Troubleshooting Guide

This guide covers factual diagnosis and resolution steps for operational issues in AGY Visual Office.

## 1. Runtime or Workspace Not Detected

### Symptoms

- The 3D canvas or monitoring views report `disconnected`, `partial`, or `empty` connection status (`RuntimeSnapshot.connection`).
- `workspaceFolders`, `agents`, `logs`, or `history` appear empty.

### Causes and Resolution

1. **Missing or Incorrect Host Paths**:
   - Check `HOST_WORKSPACE_PATH` and `HOST_RUNTIME_PATH` in `.env` (for Docker Compose) or `WORKSPACE_MOUNT_PATH` and `RUNTIME_MOUNT_PATH` (for local Node.js).
   - In Docker mode, `WORKSPACE_MOUNT_PATH` and `RUNTIME_MOUNT_PATH` inside the container must match the volume targets `/host/workspace` and `/host/antigravity-cli`.
2. **Symlinks Pointing Outside Workspace Root**:
   - `workspaceFolders.ts` and `agentDefinitions.ts` validate paths with `isRealPathInsideRoot()`. Any folder or file under the workspace whose `realpath` resolves outside `WORKSPACE_MOUNT_PATH` is ignored.
   - Replace external symlinks inside the workspace root with real directories, or adjust `HOST_WORKSPACE_PATH` so the parent directory containing those targets is the workspace root.
3. **Empty Antigravity Runtime Directory**:
   - Verify that `HOST_RUNTIME_PATH` points to the active Antigravity CLI directory (typically `~/.gemini/antigravity-cli` on Linux/macOS or `%USERPROFILE%\.gemini\antigravity-cli` on Windows) containing `brain/`, `history.jsonl`, or `conversation_summaries.db`.

### Missing `.agents/agents/` Warning Banner or Empty Server Area

- **Symptoms**:
  - The dashboard UI (`HomepageShell`) displays a dismissible warning banner stating that `.agents/agents/` was not found or is empty (`connection.agentsDirectoryFound === false`), renders only the primary agent (`coordinator-agent`) in Primary-Agent-Only mode, and keeps `ephemeralSubagents` empty.
  - The 3D Server Area displays no server racks (`workspaceFolders` is empty) even when `connection.workspaceMounted` is `true`.
- **Cause**:
  - `HOST_WORKSPACE_PATH` (default `../dashboard` in `.env.example` and `docker-compose.yaml`, or `<parent_dir>/dashboard` in the interactive installers) points to a directory that does not contain `.agents/agents/<agent-id>/agent.md` definitions or non-hidden project folders.
- **Resolution**:
  - Verify `HOST_WORKSPACE_PATH` in `.env` (Docker Compose) or `WORKSPACE_MOUNT_PATH` (local Node.js) points to the intended Antigravity workspace root containing your project directories and optional `.agents/agents/<agent-id>/agent.md` definitions.
  - Recreate or restart the service (`docker compose --env-file .env up -d --force-recreate`) after updating `.env`.
  - If your workspace intentionally uses only a single primary agent without `.agents/agents/`, the warning banner is informational and can be dismissed.

## 2. Authentication Errors (HTTP `401`, `429`, `503`)

### HTTP `503` (`AUTH_NOT_CONFIGURED` / `SESSION_TOKEN_FAILED`)

- **Cause**: `AUTH_ENABLED` is `true` (default), but `AUTH_USERNAME` is empty, `AUTH_PASSWORD_HASH` does not match `scrypt$<saltHex>$<128-hex>`, or `AUTH_SECRET` is shorter than `32` characters.
- **Resolution**:
  - Run `./install/set-password.sh` (Linux/macOS) or `.\install\set-password.ps1` (Windows), or generate values with `npm run auth:hash` and update `.env`.
  - Restart/recreate the service (`docker compose --env-file .env up -d --force-recreate`) so the updated `.env` is loaded.

### HTTP `401` (`INVALID_CREDENTIALS` or Redirect to `/login`)

- **Cause**:
  1. Submitted username or password does not match `AUTH_USERNAME` / `AUTH_PASSWORD_HASH`.
  2. The `agy_session` cookie expired (`AUTH_SESSION_TTL_SECONDS`, default `43200` seconds), was revoked server-side on `POST /api/auth/logout` (`revokedSessionStore`), `AUTH_USERNAME` changed, or `AUTH_SECRET` was rotated (including automatic `AUTH_SECRET` rotation performed by `install/set-password.sh` and `install/set-password.ps1`).
  3. Over plain HTTP, `TRUST_PROXY=true` was enabled while an upstream header sent `X-Forwarded-Proto: https`, causing the server to set the `Secure` cookie attribute which browsers refuse to store or send over `http://`.
- **Resolution**:
  - Verify credentials or reset them with `set-password.sh` / `set-password.ps1`, then restart the service and sign in again.
  - Set `TRUST_PROXY=false` if accessing the dashboard directly over plain `http://`.

### HTTP `429` (`RATE_LIMITED`)

- **Cause**:
  1. `rateLimit.ts` enforces synchronous slot reservation (`reserveLoginAttempt`) across two buckets within a `60`-second window (`LOGIN_WINDOW_MS = 60000`): `5` attempts per IP+username bucket (`MAX_LOGIN_ATTEMPTS = 5`) and `25` attempts per IP bucket (`MAX_IP_LOGIN_ATTEMPTS = 25`, active when `clientIp !== "direct"`).
  2. Parallel login requests exceeded the `scrypt` concurrency cap (`1` per bucket, `4` globally), returning HTTP `429` with `Retry-After: 1`.
- **Resolution**:
  - Wait until the `Retry-After` window expires and avoid submitting concurrent login requests from the same client.
  - If multiple users behind a reverse proxy are locked out simultaneously, verify `TRUST_PROXY=true` and confirm the proxy sends `X-Forwarded-For` or `X-Real-IP`. When `TRUST_PROXY=false`, all clients share the `"direct"` identifier.

### Installer Warning When Setting `AUTH_ENABLED=false`

- **Behavior**: In `install/install.sh` and `install/install.ps1`, both `BIND_ADDRESS` and `AUTH_ENABLED` inputs are normalized (trimmed and lowercased). Choosing `AUTH_ENABLED=false` on any non-localhost bind address (other than `127.0.0.1`, `localhost`, or `::1`) triggers a security warning and prompts for explicit `[y/N]` confirmation (default `n`). Pressing Enter or entering `n` returns to the `AUTH_ENABLED` prompt.
- **Resolution**: Keep `BIND_ADDRESS=127.0.0.1` for localhost-only passwordless access, or keep `AUTH_ENABLED=true` when exposing the service on non-localhost interfaces.

## 3. UID/GID Permission Errors on Read-Only Host Mounts

### Symptoms

- Container logs or behavior show inaccessible workspace folders, missing `agent.md` files, or empty runtime data even though files exist on the Linux/macOS host.
- `conversation_summaries.db` fails to copy into `/tmp` snapshot storage.

### Cause

The Docker container runs as the non-root user `nextjs` (`nodejs` group) built with `APP_UID` and `APP_GID` (default `1000:1000`). If host directories or files have restrictive permissions (such as `0700` or `0600`) owned by a different host UID or GID, the container receives `EACCES` on `:ro` mounts.

### Resolution

1. Check your host user and group IDs:

```bash
id -u
id -g
```

2. Update `APP_UID` and `APP_GID` in `.env` to match those IDs.
3. Rebuild and recreate the container so `Dockerfile` build arguments and `tmpfs` mount permissions update:

```bash
docker compose --env-file .env up -d --build --force-recreate
```

## 4. WebGL and 3D Canvas Rendering Issues

### Symptoms

- `OfficeCanvas3D` displays the WebGL unavailable error or the WebGL context lost notice instead of the 3D office scene.

### Causes and Resolution

1. **WebGL Disabled or Unsupported**:
   - `createOfficeSceneController()` requires a working `THREE.WebGLRenderer` context.
   - Verify WebGL support and hardware acceleration are enabled in the browser settings, and ensure GPU drivers are operational.
2. **WebGL Context Lost (`webglcontextlost`)**:
   - Triggered when the browser or OS resets the GPU context due to memory pressure or driver resets.
   - Close competing GPU-intensive tabs or reload the page once the GPU context recovers.
3. **Headless or Restricted Environments**:
   - The textual and chart-based pages (`/monitoring/logs`, `/monitoring/progress`, `/monitoring/token-usage`, `/history`, and `/docs`) operate without WebGL and remain usable if WebGL is unavailable.

## 5. SSE Connection Interruptions and Stream Limits

### Symptoms

- The dashboard briefly displays an SSE interruption notice, switches to periodic updates, or `/api/runtime/stream` returns HTTP `429`.

### Causes and Resolution

1. **Simultaneous SSE Connection Limit (`HTTP 429`)**:
   - `runtimeStreamBroadcaster.ts` enforces `MAX_CONCURRENT_SSE_CONNECTIONS = 20` and returns HTTP `429` with `Retry-After: 5` when exceeded.
   - Ensure browser tabs are on the same origin with `BroadcastChannel` allowed so `leaderCoordinator.ts` maintains one active SSE connection per browser session across tabs.
2. **Reverse Proxy Buffering or Short Timeouts**:
   - Although `/api/runtime/stream` sends `X-Accel-Buffering: no`, `Cache-Control: no-cache, no-store, no-transform`, and `: keepalive` every `15000` ms, some reverse proxies buffer responses or close idle HTTP streams.
   - Configure the reverse proxy to disable response buffering for `/api/runtime/stream` (for example `proxy_buffering off;` in Nginx) and set a proxy read timeout above `60` seconds.
3. **Slow Client Backpressure**:
   - Subscribers whose `desiredSize <= 0` for `3` consecutive broadcasts are closed by the server and automatically reconnected by `streamTransport.ts` using exponential backoff (`3000` ms up to `30000` ms) with HTTP `GET /api/runtime` polling (`2500` ms) in the interim.
4. **Mid-Stream Session Expiration**:
   - `isStreamSessionValid` closes active SSE streams if the `agy_session` cookie expires or `AUTH_SECRET` changes, prompting `RuntimeProvider` to redirect to `/login`.

## 6. Verifying `TRUST_PROXY` Behind an HTTPS Reverse Proxy

Enable `TRUST_PROXY=true` only when the application is reachable exclusively through a trusted TLS-terminating reverse proxy.

### Step-by-Step Verification

1. **Configure Reverse Proxy Headers**:
   - Ensure the reverse proxy sets `X-Forwarded-Proto: https` and passes the client IP via `X-Forwarded-For` or `X-Real-IP`.
2. **Enable `TRUST_PROXY` in `.env`**:
   - Set `TRUST_PROXY=true` in `.env` and restart or recreate the service.
3. **Verify `Secure` Cookie Issuance Over HTTPS**:
   - Test `POST /api/auth/login` through the HTTPS proxy (replace `<domain>` and credentials with your deployment values):

```bash
curl -i -X POST "https://<domain>/api/auth/login" \
  -H "Content-Type: application/json" \
  -d '{"username":"admin","password":"<your-password>"}'
```

   - Inspect the `Set-Cookie` response header. When `TRUST_PROXY=true` and `X-Forwarded-Proto: https` are correctly forwarded, the header contains:

```text
Set-Cookie: agy_session=...; Path=/; HttpOnly; SameSite=Lax; Secure
```

   - Also check `Set-Cookie` on `POST /api/auth/logout` over HTTPS to confirm the `Secure` attribute matches so the browser clears the cookie cleanly.
4. **Verify Spoof Resistance for Direct Localhost Access**:
   - When `TRUST_PROXY=false`, sending `-H "X-Forwarded-Proto: https"` directly to `http://127.0.0.1:8888/api/auth/login` must **not** add the `Secure` attribute to `Set-Cookie`, because `isHttpsRequest()` ignores forwarded protocol headers unless `TRUST_PROXY=true`.

## 7. High CPU Usage During Build or Runtime

### Symptoms

- Host CPU usage spikes during Docker image compilation (`docker compose up -d --build`) or while the container and 3D dashboard run on low-spec hardware.

### Causes and Resolution

1. **Docker Build Compilation Concurrency**:
   - Next.js and native Rust toolchains (SWC/LightningCSS) spawn multiple workers by default if unbounded.
   - Lower build resource arguments in `.env` before rebuilding:
     - `BUILD_WORKERS=1` (sets `NEXT_BUILD_WORKERS` / `experimental.cpus`)
     - `BUILD_NATIVE_THREADS=1` (sets `RAYON_NUM_THREADS` and `TOKIO_WORKER_THREADS`)
     - `BUILD_UV_THREADS=2` (sets `UV_THREADPOOL_SIZE`)
     - `BUILD_NODE_HEAP_MB=1024` (or `1536` for mid-tier hosts)
2. **Container Runtime Resource Caps**:
   - Constrain container CPU, memory, and thread counts in `.env` (`docker-compose.yaml`):
     - `DOCKER_CPUS=1` (default `2`)
     - `DOCKER_MEM_LIMIT=1024m` (default `1536m`)
     - `DOCKER_PIDS_LIMIT=96` (default `128`)
3. **Server Runtime Polling and Scanning Load (`PERFORMANCE_PROFILE`)**:
   - Set `PERFORMANCE_PROFILE=low` in `.env` (default `auto`) to apply conservative intervals (`streamIntervalMs: 4000`, `cacheTtlMs: 4000`, `maxRecentBrains: 12`, `gitCacheTtlMs: 8000`, `watchDebounceMs: 400`, `invalidationCooldownMs: 300`, `workspaceScanConcurrency: 2`), or override individual `RUNTIME_*` variables as needed.
   - Recreate the container (`docker compose --env-file .env up -d --force-recreate`) for runtime `.env` updates to take effect.
4. **Client Browser 3D Rendering Load**:
   - `src/lib/three/scene/performanceProfile.ts` automatically selects the `low` render tier (`targetFps: 30`, `maxPixelRatio: 1`, `antialias: false` on software renderers) when `SwiftShader`, `llvmpipe`, `Microsoft Basic Render`, `<= 4` logical cores, or `<= 4` GiB `deviceMemory` is detected.
   - Ensure browser hardware acceleration is enabled when a GPU is available, or use the non-WebGL monitoring views (`/monitoring/logs`, `/monitoring/progress`, `/monitoring/token-usage`, `/history`).
