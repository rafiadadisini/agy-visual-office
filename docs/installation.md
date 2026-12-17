# Installation Guide

This document describes system prerequisites, automated cross-platform installation, manual credential generation, deployment modes, and initial health verification for AGY Visual Office.

## 1. System Prerequisites

The required dependencies depend on the selected runtime mode.

### Docker Compose Mode (Recommended)

- Docker Engine with the Docker Compose plugin (`docker compose version`).
- Read access from the Docker daemon to the host workspace directory (`HOST_WORKSPACE_PATH`) and the Antigravity CLI runtime directory (`HOST_RUNTIME_PATH`).
- Note: On Linux, `APP_UID` and `APP_GID` in `.env` should match the host user owning `HOST_WORKSPACE_PATH` and `HOST_RUNTIME_PATH` so the non-root container user can read `:ro` volume mounts.

### Local Node.js Mode

- Node.js `>= 20.9.0` (the repository includes `.nvmrc` targeting `v26.13.1`, and the container image uses `node:26-alpine`).
- `npm` (bundled with Node.js).
- `git` on `PATH` for read-only repository status and commit inspection of workspace folders.
- Built-in `node:sqlite` (`DatabaseSync`) support in Node.js if reading `conversation_summaries.db` locally.

## 2. Automated Cross-Platform Installation

The `install/` directory provides interactive installers that validate paths, generate `scrypt` password hashes and `AUTH_SECRET`, write `.env` with restricted permissions, and optionally build and start the service.

### Linux and macOS (`install/install.sh`)

Run the POSIX installer from the project root:

```bash
chmod +x install/install.sh install/set-password.sh
./install/install.sh
```

Supported CLI options:

- `--env-file <path>`: Specify the target `.env` file path (default: `<project_root>/.env`).
- `--no-start`: Write the `.env` file without running dependency installation, build, or the runtime server.
- `--dry-run`: Display the configuration summary without writing any file or starting any runtime.
- `--help`, `-h`: Display usage instructions.

During execution, `install/install.sh` performs the following steps:

1. Prompts for runtime mode (`docker` or `node`).
2. Checks prerequisites for the chosen mode (`docker` + `docker compose`, or `node` + `npm`).
3. Records `APP_UID=$(id -u)` and `APP_GID=$(id -g)`.
4. Prompts for `HOST_WORKSPACE_PATH` (defaulting to `<parent_dir>/dashboard` in the project's parent directory, which must already exist) and `HOST_RUNTIME_PATH` (auto-detecting `$HOME/.gemini/antigravity-cli` when present).
5. Sets `WORKSPACE_MOUNT_PATH` and `RUNTIME_MOUNT_PATH` to `/host/workspace` and `/host/antigravity-cli` in Docker mode, or directly to the host paths in Node.js mode.
6. Prompts for `PORT` (default `8888`), `BIND_ADDRESS` (default `127.0.0.1`), and optional IANA `APP_TIMEZONE`.
7. Prompts for `AUTH_ENABLED` (default `true`; input is trimmed and lowercased). If `false` is selected on a non-localhost `BIND_ADDRESS` (anything other than `127.0.0.1`, `localhost`, or `::1` after normalization), the installer displays a security warning and requires explicit `[y/N]` confirmation (default `n`).
8. When `AUTH_ENABLED=true`, prompts for `AUTH_USERNAME` (characters matching `[A-Za-z0-9._@-]+`, default `admin`) and hidden password with confirmation, then generates `AUTH_PASSWORD_HASH` and a 64-character hex `AUTH_SECRET` via `scripts/hash-password.mjs` (or `docker run --rm -i node:20-alpine` fallback).
9. Rejects symlinks or directories at the target `.env` path, writes atomically via `mktemp` (`umask 077`), and applies file mode `600`.

### Windows PowerShell (`install/install.ps1`) and Command Prompt (`install/install.bat`)

Run the PowerShell installer from the project root:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\install\install.ps1
```

Or run the Command Prompt wrapper, which forwards all arguments to `install\install.ps1`:

```bat
install\install.bat
```

Supported parameters for `install.ps1`:

- `-EnvFile <path>`: Specify the target `.env` file path (default: `<project_root>\.env`).
- `-NoStart`: Write `.env` without installing dependencies, building, or starting the service.
- `-EnvOnly`: Write `.env` only and skip prerequisite checks and runtime execution.
- `-Help`: Display usage instructions.

`install/install.ps1` defaults `HOST_WORKSPACE_PATH` to `<parent_dir>\dashboard` (must already exist), auto-detects `%USERPROFILE%\.gemini\antigravity-cli`, defaults `BIND_ADDRESS` to `127.0.0.1`, defaults `APP_UID` and `APP_GID` to `1000`, enforces the same normalized input check with security warning and `[y/N]` confirmation when `AUTH_ENABLED=false` is chosen on non-localhost binds, captures the login password as a `SecureString`, rejects reparse points or symlinks at the target `.env` path, and writes `.env` atomically as UTF-8 without BOM with an NTFS ACL restricted to the current user and `NT AUTHORITY\SYSTEM`.

## 3. Running in Docker Compose vs Local Node.js Mode

### Docker Compose Mode

When `docker` mode is selected (or started manually after `--no-start`), build and start the container in detached mode:

```bash
docker compose --env-file .env up -d --build
```

The service builds the multi-stage `Dockerfile`, maps `${BIND_ADDRESS:-0.0.0.0}:${PORT:-8888}:8888` (`docker-compose.yaml` falls back to `0.0.0.0` when `BIND_ADDRESS` is unset, while `install/install.sh`, `install/install.ps1`, and `.env.example` default to `127.0.0.1`), mounts `HOST_WORKSPACE_PATH` (default `../dashboard`) to `/host/workspace` (`:ro`), and mounts `HOST_RUNTIME_PATH` to `/host/antigravity-cli` (`:ro`).

To stop the container:

```bash
docker compose --env-file .env down
```

### Local Node.js Mode

When `node` mode is selected, ensure `WORKSPACE_MOUNT_PATH` and `RUNTIME_MOUNT_PATH` in `.env` point to the actual host directories rather than `/host/*` container paths. Install dependencies, build the Next.js application, and start the server:

```bash
npm install
npm run build
node --env-file=.env ./node_modules/next/dist/bin/next start -H 127.0.0.1 -p 8888
```

For local development with environment variables already loaded into the shell, `package.json` also defines:

- `npm run dev`: Starts `next dev --port 8888`.
- `npm run start`: Starts `next start --port 8888`.
- `npm run lint`: Runs `eslint .`.
- `npm run typecheck`: Runs `tsc --noEmit`.

## 4. Generating Hashes Manually (`npm run auth:hash`)

To generate an `AUTH_PASSWORD_HASH` and `AUTH_SECRET` without running the full installer, run:

```bash
npm run auth:hash
```

This executes `node scripts/hash-password.mjs`. The script prompts interactively on a TTY without echoing characters, or accepts standard input via `--stdin`:

```bash
printf '%s\n' 'your-strong-password' | node scripts/hash-password.mjs --stdin
```

Supported flags for `scripts/hash-password.mjs`:

- `--stdin`: Read the password from standard input (trailing newline stripped) instead of an interactive TTY.
- `--hash-only`: Output only the `scrypt$<saltHex>$<derivedKeyHex>` hash string.
- `--secret-only`: Output only a newly generated 64-character hex `AUTH_SECRET`.
- `--json`: Format the output as a JSON object (`{"hash":...,"secret":...}` or `{"secret":...}`).
- `-h`, `--help`: Print usage help.

Positional password arguments are strictly rejected so passwords do not appear in OS process lists.

## 5. Updating or Resetting Credentials

Dedicated credential update scripts modify only `AUTH_USERNAME`, `AUTH_PASSWORD_HASH`, and `AUTH_SECRET` in `.env` without overwriting other configuration keys. Every run automatically rotates `AUTH_SECRET` to a newly generated 64-character hex secret so all previously issued session tokens become invalid after restarting the service.

### Linux and macOS (`install/set-password.sh`)

```bash
./install/set-password.sh
```

Optional flags: `--env-file <path>`, `--help` / `-h`.

### Windows PowerShell (`install/set-password.ps1`)

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\install\set-password.ps1
```

Optional parameters: `-EnvFile <path>`, `-Help`.

Both scripts:

- Fall back to `.env.example` as the structural template if the target `.env` file does not exist yet.
- Automatically generate and rotate `AUTH_SECRET` to a new 64-character hex secret on every run, invalidating all existing session cookies once the service restarts.
- Write the updated `.env` atomically with strict file permissions (`600` on POSIX, restricted NTFS ACL on Windows).

After updating `.env`, restart the running service so the server loads the new credentials:

```bash
docker compose --env-file .env up -d --force-recreate
```

For local Node.js mode, stop and restart the `node --env-file=.env ...` process. Note that changing `AUTH_SECRET` immediately invalidates all previously issued session cookies.

## 6. Initial Verification

Verify that the HTTP server is reachable using the unauthenticated health endpoint:

```bash
curl -fsS http://127.0.0.1:8888/api/health
```

Expected response (HTTP `200`):

```json
{"status":"ok","timestamp":"2026-01-01T00:00:00.000Z"}
```

If running in Docker Compose mode, verify container health status:

```bash
docker compose ps
```

The container is configured with a `HEALTHCHECK` polling `http://127.0.0.1:8888/api/health` every `30s` with a `5s` timeout, `15s` start period, and `3` retries. After health checks pass, open the configured URL (default `http://127.0.0.1:8888`) in a browser and sign in on `/login` when `AUTH_ENABLED=true`.
