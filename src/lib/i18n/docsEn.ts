import type { DocsDictionary } from "@/lib/i18n/types";

/**
 * Menyediakan kamus konten dokumentasi operasional Bahasa Inggris untuk tujuh topik faktual AGY Visual Office.
 */
export const DOCS_EN: DocsDictionary = {
  page: {
    title: "Docs",
    subtitle: "Operational documentation and technical reference for AGY Visual Office.",
  },
  navTitle: "Documentation Sections",
  searchPlaceholder: "Search topics, flags, or variables...",
  searchAriaLabel: "Search documentation",
  clearSearch: "Clear search",
  resetSearchButton: "Reset Search & Filter",
  emptySearch: "No documentation sections match your search query.",
  tocTitle: "On This Page",
  mobileTocLabel: "Jump to Section",
  lastUpdatedLabel: "Last Updated",
  sourceLabel: "Source File",
  sourceFilesLabel: "Referenced Source Files",
  loadingError: "Failed to load documentation content.",
  notFoundTitle: "Document Not Found",
  notFoundDescription: "The requested documentation page is not available.",
  allCategoriesLabel: "All",
  filterAriaLabel: "Filter documentation by category",
  topicsCountTemplate: "Showing {shown} of {total} sections",
  copyCodeAriaTemplate: "Copy {title} snippet to clipboard",
  copyFailed: "Copy failed",
  sections: {
    overview: "Overview",
    architecture: "Architecture",
    workflow: "Workflow",
    operations: "Operations",
    reference: "Reference",
  },
  topics: [
    {
      id: "quick-start",
      navLabel: "1. Quick Start",
      category: "overview",
      title: "1. Quick Start",
      summary:
        "Deploy AGY Visual Office using Docker Compose or local Node.js (>= 20.9.0) via the interactive installers in install/ or manual configuration.",
      sourceFiles: [
        ".env.example",
        "docker-compose.yaml",
        "package.json",
        "install/install.sh",
        "install/install.ps1",
        "install/install.bat",
      ],
      subsections: [
        {
          id: "quick-start-installers",
          title: "Interactive Installers (Linux, macOS, and Windows)",
          paragraphs: [
            "The install/ directory provides non-root interactive setup scripts that default HOST_WORKSPACE_PATH to <parent_dir>/dashboard, detect your runtime path ($HOME/.gemini/antigravity-cli on Linux/macOS or %USERPROFILE%\\.gemini\\antigravity-cli on Windows), default BIND_ADDRESS to 127.0.0.1, validate workspace directories, generate scrypt password hashes and AUTH_SECRET, and write .env atomically with restricted permissions.",
          ],
          items: [
            {
              label: "Linux / macOS",
              badge: "install/install.sh",
              detail:
                "Supports --env-file <path>, --no-start (write .env without starting services), --dry-run (preview summary only), and --help.",
            },
            {
              label: "Windows PowerShell / CMD",
              badge: "install/install.bat",
              detail:
                "Launches install/install.ps1 with -NoProfile -ExecutionPolicy Bypass. Supports -EnvFile <path>, -NoStart, -EnvOnly, and -Help while applying strict NTFS ACLs on .env.",
            },
            {
              label: "Non-Localhost Auth Guardrail",
              detail:
                "AUTH_ENABLED input is normalized (trimmed and lowercased, accepting true/1/y/yes or false/0/n/no). Selecting AUTH_ENABLED=false on a non-localhost BIND_ADDRESS (anything other than 127.0.0.1, localhost, or ::1) displays a security warning and requires explicit [y/N] confirmation. Symlinked or reparse-point .env targets are rejected.",
            },
          ],
          codeBlocks: [
            {
              id: "cmd-install-unix",
              title: "Linux / macOS interactive installer",
              language: "bash",
              code: "./install/install.sh\n# Preview without writing .env:\n./install/install.sh --dry-run\n# Generate .env only without starting Docker or Node:\n./install/install.sh --no-start",
            },
            {
              id: "cmd-install-win",
              title: "Windows installer",
              language: "powershell",
              code: ".\\install\\install.bat\n# Or invoke PowerShell directly with options:\npowershell.exe -NoProfile -ExecutionPolicy Bypass -File .\\install\\install.ps1 -NoStart",
            },
          ],
        },
        {
          id: "quick-start-docker",
          title: "Docker Compose Deployment",
          paragraphs: [
            "Docker Compose runs the container as a non-root user mapped via APP_UID and APP_GID, with read_only: true root filesystem, cap_drop: [ALL], no-new-privileges:true, configurable resource limits (DOCKER_CPUS default 2, DOCKER_MEM_LIMIT default 1536m, DOCKER_PIDS_LIMIT default 128), and read-only (:ro) host mounts for workspace (default ../dashboard) and runtime.",
            "When BIND_ADDRESS is unset, docker-compose.yaml falls back to 0.0.0.0 (whereas .env.example and the interactive installers default to 127.0.0.1). Writable temporary directories are mounted as tmpfs at /tmp (128m) and /app/.next/cache (64m). A built-in healthcheck polls http://127.0.0.1:8888/api/health every 30s.",
          ],
          codeBlocks: [
            {
              id: "cmd-docker-manual",
              title: "Manual Docker Compose setup",
              language: "bash",
              code: "cp .env.example .env\nnpm run auth:hash\n# Copy AUTH_PASSWORD_HASH and AUTH_SECRET into .env\ndocker compose up -d --build",
            },
          ],
        },
        {
          id: "quick-start-node",
          title: "Local Node.js Execution",
          paragraphs: [
            "Local Node.js mode requires Node.js >= 20.9.0. Unlike Docker Compose (which defaults WORKSPACE_MOUNT_PATH to /host/workspace and RUNTIME_MOUNT_PATH to /host/antigravity-cli), local Node.js execution must point WORKSPACE_MOUNT_PATH and RUNTIME_MOUNT_PATH directly to the host directories in .env.",
          ],
          codeBlocks: [
            {
              id: "cmd-node-manual",
              title: "Build and run locally with Node.js",
              language: "bash",
              code: "npm install\nnpm run build\nnode --env-file=.env ./node_modules/next/dist/bin/next start -H 127.0.0.1 -p 8888",
            },
          ],
        },
      ],
    },
    {
      id: "camera-controls",
      navLabel: "2. 3D Camera Controls",
      category: "operations",
      title: "2. 3D Camera Controls",
      summary:
        "Navigate the 3D office scene using WASD keyboard panning, OrbitControls mouse/touch gestures, area camera presets, Follow Agent tracking, and 15-second Camera Tour modes.",
      sourceFiles: [
        "src/lib/three/officeScene.ts",
        "src/lib/three/scene/cameraRig.ts",
        "src/lib/three/scene/constants.ts",
        "src/lib/three/area.ts",
        "src/components/floating/ViewportControlMenu.tsx",
        "src/components/floating/CameraControlMenu.tsx",
      ],
      subsections: [
        {
          id: "camera-keyboard-mouse",
          title: "Keyboard (WASD) & Mouse / Touch OrbitControls",
          table: {
            caption: "3D scene keyboard and pointer navigation controls",
            headers: ["Input", "Action", "Behavior & Bounds"],
            rows: [
              [
                "W / A / S / D",
                "Horizontal camera pan",
                "Moves camera and target relative to facing direction, clamped to AREA_BOUNDS.outdoor (X: -34..48, Z: -24..24). Automatically exits Follow or Tour mode.",
              ],
              [
                "Shift + WASD",
                "Fast pan boost",
                "Multiplies horizontal movement speed by 1.6x (base speed scales with camera distance between 8 and 28 units/s).",
              ],
              [
                "Left Drag / 1-Finger",
                "Orbit / Rotate",
                "Rotates around OrbitControls target with damping (0.08) and maxPolarAngle below floor horizon.",
              ],
              [
                "Right Drag / 2-Finger",
                "Pan & Dolly Zoom",
                "Pans horizontally when not following an agent; 2-finger pinch or scroll wheel zooms between minDistance 4 and maxDistance 85.",
              ],
              [
                "Left Click (Normal Mode)",
                "Inspect Agent or Rack",
                "Click within 5 px drag (14 px touch) on an avatar or server rack to open AgentInspectorDrawer or RackInspectorDrawer.",
              ],
            ],
          },
          note: "WASD input is automatically ignored while focus is inside an INPUT, TEXTAREA, SELECT, or contentEditable element.",
        },
        {
          id: "camera-presets-viewport",
          title: "Viewport Controls & Area Presets",
          paragraphs: [
            "The bottom-right ViewportControlMenu provides Reset Viewpoint (overview preset), Zoom In (0.82x distance factor), Zoom Out (1.22x distance factor), Focus Area popover, and browser Fullscreen toggle, alongside LocaleToggle and ThemeToggle.",
          ],
          items: [
            {
              label: "Overview (Reset Viewpoint)",
              badge: "[7, 29, 38]",
              detail: "Targets [7, 0.5, 0] to show the entire office compound.",
            },
            {
              label: "Working Area",
              badge: "[-1, 15, 20]",
              detail: "Focuses on agent workstations and the live wall LED monitor (target [-1, 0.8, 0]).",
            },
            {
              label: "Server Area",
              badge: "[-14, 12, 17]",
              detail: "Focuses on dynamic workspace folder server racks (target [-14, 0.8, 0]).",
            },
            {
              label: "Lounge Area",
              badge: "[23, 15, 20]",
              detail: "Focuses on the coffee, sofa, bookshelf, dining, and game areas (target [23, 0.8, 0]).",
            },
            {
              label: "Corridor & Outdoor",
              badge: "Preset",
              detail: "Corridor focuses [11, 8, 12] -> [11, 0.8, 0]; Outdoor focuses [7, 22, 34] -> [7, 0.5, 9].",
            },
          ],
        },
        {
          id: "camera-follow-tour",
          title: "Follow Agent, Tour Mode, and Server Racks Menu",
          paragraphs: [
            "The bottom-left CameraControlMenu manages live agent tracking, automated 15-second camera tours, and quick access to the Server Racks list.",
          ],
          items: [
            {
              label: "Follow Agent",
              detail:
                "Smoothly tracks the chosen avatar using DEFAULT_FOLLOW_OFFSET ([0, 4.323, 8.131]) and damping 3.8. User orbit/zoom adjustments during Follow mode update the relative tracking offset.",
            },
            {
              label: "Tour: Auto Follow (15s / agent)",
              detail:
                "Alternates across all detected agents (active and idle) every 15 seconds while not manually orbiting.",
            },
            {
              label: "Tour: Follow Active Agents (15s / agent)",
              detail:
                "Follows only agents with status === \"active\". When no agent is active, the camera returns to the overview preset and resumes automatically once an active agent appears.",
            },
            {
              label: "Server Racks",
              detail:
                "Lists all detected workspace folders with manual activity badges and opens RackInspectorDrawer on selection.",
            },
          ],
        },
      ],
    },
    {
      id: "blueprint-mode",
      navLabel: "3. Blueprint Mode",
      category: "operations",
      title: "3. Blueprint Mode",
      summary:
        "Inspect exact 3D world coordinates, spreadsheet-style grid cell codes, area bounds, object names, and live X-ray agent navigation routes.",
      sourceFiles: [
        "src/components/floating/BlueprintControlMenu.tsx",
        "src/lib/three/blueprint.ts",
        "src/lib/three/scene/inputHandlers.ts",
        "src/lib/three/scene/raycast.ts",
      ],
      subsections: [
        {
          id: "blueprint-grid-spec",
          title: "Coordinate Grid & X-Ray Route Overlay",
          paragraphs: [
            "Toggling Blueprint Mode activates a 2m x 2m checkerboard grid texture placed at FLOOR_SURFACE_Y - 0.01 (just beneath avatar feet) and applies transparent blueprint layering to avatars.",
          ],
          items: [
            {
              label: "Grid Dimensions",
              badge: "43 x 27 cells",
              detail:
                "Covers X: -36..50 (columns A..AQ) and Z: -27..27 (rows 1..27), totaling 86 x 54 world units centered at (7, 0).",
            },
            {
              label: "Static & Dynamic Routes",
              detail:
                "Displays static lounge stroll markers, two-way corridor lanes, and live dynamic X-ray agent paths color-coded by kind: visit (pink), transition (yellow), and lounge_walk (emerald) with waypoint markers and goal rings.",
            },
          ],
        },
        {
          id: "blueprint-hud-pin",
          title: "Hover, Pin Cell, and Blueprint HUD",
          paragraphs: [
            "While Blueprint Mode is active, pointer movement and clicks on the 3D canvas update the Blueprint Inspection HUD without dismissing when clicking the canvas itself.",
          ],
          items: [
            {
              label: "Hover Inspection",
              badge: "Cyan",
              detail:
                "Moving the cursor highlights the hovered grid cell in cyan and streams live Cell Code, X/Y/Z world coordinates (2 decimal places), Area name, and Object name.",
            },
            {
              label: "Click to Pin Cell",
              badge: "Pinned",
              detail:
                "Clicking an object or floor cell locks the inspection target in coral-red (Pinned badge) so coordinates stay fixed while moving the mouse. Clicking the same pinned cell again or clicking Unpin releases the lock.",
            },
            {
              label: "Copy & Minimize HUD",
              detail:
                "The HUD Copy button writes '<cellCode> | <x, y, z> | <areaName> | <objectName>' to the clipboard. Closing the HUD minimizes it to a compact 'Blueprint: <code >' chip while keeping Blueprint Mode active.",
            },
          ],
        },
      ],
    },
    {
      id: "workspace-detection",
      navLabel: "4. Workspace Detection",
      category: "architecture",
      title: "4. Generic Workspace Detection",
      summary:
        "Automatically detects workspace agents from .agents/agents/ (showing only the main agent with a UI warning banner when missing or empty), classifies Server Area folders, and resolves display timezones.",
      sourceFiles: [
        "src/lib/runtime/agentDefinitions.ts",
        "src/lib/runtime/workspaceFolders.ts",
        "src/lib/runtime/runtimeService.ts",
        "src/lib/runtime/timezone.ts",
        "src/components/localeFormat.ts",
      ],
      subsections: [
        {
          id: "workspace-agent-detection",
          title: "Agent Definitions: .agents/agents/ and Primary-Agent-Only Fallback",
          paragraphs: [
            "readAgentDefinitionsWithMeta checks <WORKSPACE_MOUNT_PATH>/.agents/agents/*/agent.md plus root IDENTITY.md and AGENTS.md for coordinator-agent, verifying via realpath that all files stay inside the workspace root and exposing connection.agentsDirectoryFound.",
            "When .agents/agents/ is missing or empty (agentsDirectoryFound === false), buildMainAgentOnlyDefinition returns only the primary agent (coordinator-agent) and the UI displays a dismissible warning banner advising a HOST_WORKSPACE_PATH check.",
          ],
          items: [
            {
              label: "Tier Classification (resolveAgentTier)",
              detail:
                "Assigns each agent to utama, orkestrator, pengawas, spesialis, or otomatis based on frontmatter tier/category/kategori fields or ID keywords (coordinator, orkestrator/orchestrator, pengawas, memory/knowledge/glosarium).",
            },
            {
              label: "Live Reload & Adaptive Cache",
              detail:
                "Uses a shared FSWatcher (subscribeAgentDefinitionChanges) with 120ms debounce and adaptive TTL cache (RUNTIME_CACHE_TTL_MS: 4000ms low, 3000ms balanced, 2000ms high) so newly added or edited agent definitions appear automatically.",
            },
          ],
        },
        {
          id: "workspace-folder-kinds",
          title: "Server Area Folder Classification",
          paragraphs: [
            "loadWorkspaceFolders scans non-hidden top-level directories (and valid symlinks whose realpath remains inside WORKSPACE_MOUNT_PATH), excluding .agents, .creadentials, and .git. Each folder is rendered as a Server Rack and classified by resolveWorkspaceFolderKind:",
          ],
          table: {
            caption: "Workspace folder classification rules in resolveWorkspaceFolderKind",
            headers: ["Rack Kind", "Detection Rule", "Enriched Metadata"],
            rows: [
              [
                "code",
                "Folder name in {project, projects, src, app, apps, packages, scripts, lib} OR contains a .git directory (direct or child repo).",
                "Git branch, dirty flag and dirty count, latest commit hash/message/timestamp, item count.",
              ],
              [
                "docs",
                "Folder name matches docs, doc, or documentation (case-insensitive).",
                "Item count, modification timestamp, manual vs agent activity attribution.",
              ],
              [
                "trash",
                "Folder name equals trash (case-insensitive).",
                "Item count, modification timestamp, manual vs agent activity attribution.",
              ],
              [
                "workspace",
                "All other non-hidden top-level directories inside the workspace root.",
                "Item count, modification timestamp, manual vs agent activity attribution.",
              ],
            ],
          },
        },
        {
          id: "workspace-timezone",
          title: "Automatic Timezone & APP_TIMEZONE Override",
          paragraphs: [
            "getConfiguredTimeZone() reads APP_TIMEZONE from the server environment and validates it as an IANA timezone identifier via Intl.DateTimeFormat. The resolved value is included in every RuntimeSnapshot.",
            "When APP_TIMEZONE is left empty (default in .env.example) or invalid, resolveValidTimeZone returns null so formatLocaleTimestamp omits timeZone and automatically formats timestamps using the local runtime/browser timezone.",
          ],
        },
      ],
    },
    {
      id: "auth-flow",
      navLabel: "5. Authentication Flow",
      category: "workflow",
      title: "5. Authentication Flow",
      summary:
        "Fail-closed dashboard authentication powered by scrypt password verification, constant-time checks, HttpOnly HMAC-SHA256 session cookies, rate limiting, and src/proxy.ts route protection.",
      sourceFiles: [
        "src/lib/auth/config.ts",
        "src/lib/auth/password.ts",
        "src/lib/auth/session.ts",
        "src/lib/auth/rateLimit.ts",
        "src/lib/auth/requestGuard.ts",
        "src/proxy.ts",
        "src/app/login/page.tsx",
        "src/app/api/auth/login/route.ts",
        "src/app/api/auth/logout/route.ts",
        "src/app/api/auth/session/route.ts",
        "src/app/api/health/route.ts",
        "src/components/Sidebar.tsx",
        "install/set-password.sh",
        "install/set-password.ps1",
      ],
      subsections: [
        {
          id: "auth-config-scrypt",
          title: "Fail-Closed Config, scrypt Verification, and Secret Rotation",
          paragraphs: [
            "Authentication is enabled by default unless AUTH_ENABLED=false. When enabled, getAuthConfig() requires a non-empty AUTH_USERNAME (defaults to admin), a valid AUTH_PASSWORD_HASH in scrypt$<saltHex>$<derivedHex> format (salt >= 16 bytes hex, key = 64 bytes hex), and an AUTH_SECRET of at least 32 characters.",
            "Password verification uses Node.js crypto.scrypt (N=65536, r=8, p=1) and crypto.timingSafeEqual. Username verification hashes both strings with SHA-256 and compares digests with timingSafeEqual. Running install/set-password.sh or install/set-password.ps1 updates credentials atomically and automatically rotates AUTH_SECRET so all previously issued session tokens become invalid.",
          ],
          codeBlocks: [
            {
              id: "cmd-auth-hash",
              title: "Generate password hash and rotate session secret",
              language: "bash",
              code: "# Interactive CLI (never passes password in CLI args):\nnpm run auth:hash\n# Or update .env atomically and rotate AUTH_SECRET:\n./install/set-password.sh",
            },
          ],
        },
        {
          id: "auth-cookie-ratelimit",
          title: "HMAC-SHA256 Session Cookie, Revocation, and Login Rate Limiting",
          items: [
            {
              label: "Cookie Format, jti, & expectedUsername",
              badge: "agy_session",
              detail:
                "POST /api/auth/login issues an HttpOnly, SameSite=Lax, Path=/ cookie signed with Web Crypto HMAC-SHA256 (<payloadBase64Url>.<signatureBase64Url>) containing u, unique UUID jti, iat, and exp. Default TTL is 43200s (12 hours, configurable via AUTH_SESSION_TTL_SECONDS). verifySessionToken validates the signature, expectedUsername (matching active AUTH_USERNAME), expiration, and in-memory jti revocation (revokedSessionStore, capped at 4096 entries with automatic pruning).",
            },
            {
              label: "Secure Cookie Flag (TRUST_PROXY)",
              detail:
                "isHttpsRequest sets Secure=true for HTTPS requests. Forwarded x-forwarded-proto headers are trusted only when TRUST_PROXY=true.",
            },
            {
              label: "Dual-Bucket Rate Limiting & scrypt Concurrency (429)",
              badge: "5 / 60s & 25 / 60s",
              detail:
                "POST /api/auth/login enforces both an IP+username bucket (5 attempts / 60s) and an IP bucket (25 attempts / 60s when client IP is not 'direct'). reserveLoginAttempt synchronously reserves each attempt before async scrypt runs, while tryAcquireScryptSlot / releaseScryptSlot limit concurrent scrypt verifications to 1 per bucket and 4 globally (returning HTTP 429 with Retry-After). Client identifiers use 'direct' unless TRUST_PROXY=true (rightmost valid IP from x-forwarded-for or validated x-real-ip).",
            },
          ],
        },
        {
          id: "auth-proxy-logout",
          title: "Route Protection (src/proxy.ts), /api/health, and Sidebar Logout",
          paragraphs: [
            "src/proxy.ts intercepts all non-static routes. When AUTH_ENABLED=false, all routes pass through. When AUTH_ENABLED=true, unauthenticated requests to protected pages (/, /docs, /history, /monitoring/*) redirect to /login?next=<path> (validated by resolveSafeRedirectPath on /login), while protected /api/* routes return HTTP 401 (or HTTP 503 if server auth configuration is incomplete).",
          ],
          items: [
            {
              label: "Public Exceptions",
              detail:
                "/login, /login/*, /api/health, /api/auth, /api/auth/*, /_next/*, /icon.svg, and /favicon.ico remain accessible without a session cookie so healthchecks and login continue working.",
            },
            {
              label: "Sidebar Logout & Token Revocation",
              detail:
                "Sidebar queries GET /api/auth/session and displays the Logout button only when authEnabled is true. Clicking Logout sends POST /api/auth/logout, which revokes the active session jti in revokedSessionStore via revokeSessionToken, clears agy_session with maxAge: 0, and redirects to /login.",
            },
          ],
        },
      ],
    },
    {
      id: "env-reference",
      navLabel: "6. Environment Variables",
      category: "reference",
      title: "6. Environment Variables Reference",
      summary:
        "Complete reference of server, path, localization, authentication, and optional runtime tuning variables aligned with .env.example and docker-compose.yaml.",
      sourceFiles: [
        ".env.example",
        "docker-compose.yaml",
        "src/lib/auth/config.ts",
        "src/lib/runtime/format.ts",
        "src/lib/runtime/timezone.ts",
        "src/lib/runtime/runtimeConfig.ts",
        "src/lib/three/scene/performanceProfile.ts",
      ],
      subsections: [
        {
          id: "env-core-table",
          title: "Core Deployment & Security Variables (.env.example & docker-compose.yaml)",
          table: {
            caption: "Core environment variables for Docker Compose and Node.js",
            headers: ["Variable", "Default", "Description"],
            rows: [
              [
                "BIND_ADDRESS",
                "127.0.0.1 (.env.example & installer) / 0.0.0.0 (docker-compose.yaml fallback)",
                "Host IP bound by Docker Compose. Keep 127.0.0.1 for localhost-only access; use 0.0.0.0 only behind an HTTPS reverse proxy.",
              ],
              [
                "PORT",
                "8888",
                "Host TCP port mapped to container port 8888 in docker-compose.yaml.",
              ],
              [
                "APP_UID",
                "1000",
                "Host user ID mapped to the non-root container user and tmpfs mounts.",
              ],
              [
                "APP_GID",
                "1000",
                "Host group ID mapped to the non-root container user and tmpfs mounts.",
              ],
              [
                "HOST_WORKSPACE_PATH",
                "../dashboard (.env.example & docker-compose.yaml) / <parent_dir>/dashboard (installer)",
                "Host directory mounted read-only (:ro) into WORKSPACE_MOUNT_PATH by Docker Compose.",
              ],
              [
                "HOST_RUNTIME_PATH",
                "./.gemini/antigravity-cli",
                "Host Antigravity CLI runtime directory mounted read-only (:ro) into RUNTIME_MOUNT_PATH by Docker Compose.",
              ],
              [
                "WORKSPACE_MOUNT_PATH",
                "/host/workspace",
                "Target workspace directory read by the server (set to host path when running Node.js directly).",
              ],
              [
                "RUNTIME_MOUNT_PATH",
                "/host/antigravity-cli",
                "Target runtime directory read by the server (set to host path when running Node.js directly).",
              ],
              [
                "APP_TIMEZONE",
                "(empty)",
                "Optional IANA timezone (e.g., UTC, Asia/Jakarta, America/New_York). Empty uses runtime/browser default.",
              ],
              [
                "AUTH_ENABLED",
                "true",
                "Enables or disables dashboard authentication. Any value other than 'false' keeps auth enabled.",
              ],
              [
                "AUTH_USERNAME",
                "admin",
                "Login username verified in constant time when AUTH_ENABLED=true.",
              ],
              [
                "AUTH_PASSWORD_HASH",
                "(empty)",
                "Required when AUTH_ENABLED=true. Format: scrypt$<saltHex>$<derivedHex>. Wrap in single quotes in .env.",
              ],
              [
                "AUTH_SECRET",
                "(empty)",
                "Required when AUTH_ENABLED=true. High-entropy secret >= 32 chars used to sign HMAC-SHA256 session tokens.",
              ],
              [
                "TRUST_PROXY",
                "false",
                "Set true only behind a trusted HTTPS reverse proxy to honor X-Forwarded-Proto and X-Forwarded-For / X-Real-IP.",
              ],
            ],
          },
        },
        {
          id: "env-docker-build-table",
          title: "Docker Build & Container Resource Limit Variables",
          table: {
            caption: "Build arguments and container resource limits in .env.example and docker-compose.yaml",
            headers: ["Variable", "Default", "Description"],
            rows: [
              [
                "BUILD_WORKERS",
                "1",
                "Number of Next.js build workers used during Docker image compilation.",
              ],
              [
                "BUILD_NODE_HEAP_MB",
                "1536",
                "Node.js heap memory limit (MB) during Docker image compilation.",
              ],
              [
                "BUILD_NATIVE_THREADS",
                "1",
                "Native Rayon and Tokio thread count during Docker image compilation.",
              ],
              [
                "BUILD_UV_THREADS",
                "2",
                "libuv thread pool size during Docker image compilation.",
              ],
              [
                "DOCKER_CPUS",
                "2",
                "Container CPU allocation limit at runtime in docker-compose.yaml.",
              ],
              [
                "DOCKER_MEM_LIMIT",
                "1536m",
                "Container RAM allocation limit at runtime in docker-compose.yaml.",
              ],
              [
                "DOCKER_PIDS_LIMIT",
                "128",
                "Maximum number of processes (PIDs) allowed inside the container.",
              ],
            ],
          },
        },
        {
          id: "env-tuning-table",
          title: "Adaptive Performance Profile & Runtime Tuning Variables",
          paragraphs: [
            "PERFORMANCE_PROFILE defaults to auto and selects low (<= 2 CPUs or <= 4 GiB RAM), high (>= 8 CPUs and >= 16 GiB RAM), or balanced (otherwise). On the client side, src/lib/three/scene/performanceProfile.ts independently adapts WebGL rendering into low (30 FPS, dpr 1), balanced (45 FPS, dpr 1.5), or high (60 FPS, MAX_PIXEL_RATIO) tiers based on hardwareConcurrency, deviceMemory, and software renderer detection.",
          ],
          table: {
            caption: "Adaptive performance profile and optional tuning variables in src/lib/auth and src/lib/runtime",
            headers: ["Variable", "Default", "Description"],
            rows: [
              [
                "PERFORMANCE_PROFILE",
                "auto",
                "Adaptive runtime profile: auto, low, balanced, or high. Sets baseline polling, cache, debounce, and concurrency presets.",
              ],
              [
                "AUTH_SESSION_TTL_SECONDS",
                "43200",
                "Session cookie lifetime in seconds (12 hours by default).",
              ],
              [
                "RUNTIME_STREAM_INTERVAL_MS",
                "4000 / 3000 / 2000 (low / balanced / high)",
                "SSE broadcast snapshot refresh interval in ms (alias: STREAM_INTERVAL_MS). Leave empty to follow active profile.",
              ],
              [
                "RUNTIME_CACHE_TTL_MS",
                "4000 / 3000 / 2000 (low / balanced / high)",
                "Server TTL cache duration (ms) for folder, agent definition, and observation reads (alias: OBSERVATION_CACHE_TTL_MS).",
              ],
              [
                "RUNTIME_MAX_RECENT_BRAINS",
                "12 / 20 / 24 (low / balanced / high)",
                "Maximum number of recent brain/* sessions scanned per observation cycle.",
              ],
              [
                "RUNTIME_GIT_CACHE_TTL_MS",
                "8000 / 6000 / 4000 (low / balanced / high)",
                "Cache duration (ms) for Git repository status reads in workspace folders.",
              ],
              [
                "RUNTIME_WATCH_DEBOUNCE_MS",
                "400 / 250 / 150 (low / balanced / high)",
                "Debounce delay (ms) for runtime filesystem change watchers.",
              ],
              [
                "RUNTIME_INVALIDATION_COOLDOWN_MS",
                "300 / 200 / 100 (low / balanced / high)",
                "Cooldown interval (ms) between consecutive cache invalidations.",
              ],
              [
                "RUNTIME_WORKSPACE_SCAN_CONCURRENCY",
                "2 / 3 / 4 (low / balanced / high)",
                "Maximum concurrent workspace directory scans per cycle.",
              ],
              [
                "RUNTIME_MAX_LOG_ENTRIES",
                "250",
                "Maximum structured log entries returned in a runtime snapshot.",
              ],
              [
                "RUNTIME_MAX_HISTORY_ENTRIES",
                "50",
                "Maximum history entries parsed from history.jsonl.",
              ],
              [
                "RUNTIME_ACTIVE_WINDOW_MS",
                "300000",
                "Time window (ms) used to evaluate recent agent activity and error recency.",
              ],
              [
                "RUNTIME_MAX_FILE_CACHE",
                "256",
                "Maximum parsed file entries retained in memory cache.",
              ],
            ],
          },
        },
      ],
    },
    {
      id: "troubleshooting",
      navLabel: "7. Troubleshooting",
      category: "reference",
      title: "7. Troubleshooting Guide",
      summary:
        "Diagnostic steps for disconnected runtime mounts, authentication HTTP 503/401/429 errors, container UID/GID permissions, WebGL rendering issues, and SSE stream interruptions.",
      sourceFiles: [
        "src/lib/runtime/runtimeService.ts",
        "src/lib/runtime/workspaceFolders.ts",
        "src/lib/auth/config.ts",
        "src/app/api/auth/login/route.ts",
        "src/components/OfficeCanvas3D.tsx",
        "src/components/runtime/streamTransport.ts",
      ],
      subsections: [
        {
          id: "troubleshooting-matrix",
          title: "Common Symptoms & Verified Fixes",
          table: {
            caption: "Troubleshooting matrix for AGY Visual Office",
            headers: ["Issue / Symptom", "Root Cause", "Resolution"],
            rows: [
              [
                "Runtime status shows Disconnected or Partial",
                "WORKSPACE_MOUNT_PATH or RUNTIME_MOUNT_PATH does not exist or is not mounted.",
                "Verify HOST_WORKSPACE_PATH and HOST_RUNTIME_PATH in .env. In local Node.js mode, set WORKSPACE_MOUNT_PATH and RUNTIME_MOUNT_PATH to actual host paths.",
              ],
              [
                "Symlinked workspace folder is missing from Server Area",
                "loadWorkspaceFolders validates realpath and excludes symlinks pointing outside WORKSPACE_MOUNT_PATH.",
                "Mount the target directory directly under HOST_WORKSPACE_PATH or keep symlinks inside the workspace root.",
              ],
              [
                "HTTP 503 AUTH_NOT_CONFIGURED on login or API",
                "AUTH_ENABLED=true but AUTH_PASSWORD_HASH or AUTH_SECRET (>= 32 chars) is missing or invalid, or $ in scrypt hash was expanded by shell/dotenv.",
                "Run npm run auth:hash or ./install/set-password.sh and ensure AUTH_PASSWORD_HASH is wrapped in single quotes ('scrypt$...') in .env.",
              ],
              [
                "HTTP 401 INVALID_CREDENTIALS or HTTP 429 RATE_LIMITED",
                "Incorrect username/password, IP+username limit (5 attempts / 60s), IP bucket limit (25 attempts / 60s), or scrypt concurrency limit (1 per bucket / 4 global).",
                "Wait for the Retry-After window (1s for concurrency, up to 60s for rate limit), verify AUTH_USERNAME, or reset credentials using install/set-password.sh (or set-password.ps1), which also rotates AUTH_SECRET.",
              ],
              [
                "Permission denied reading host files in Docker",
                "Container runs non-root with APP_UID/APP_GID that does not match host directory ownership.",
                "Update APP_UID and APP_GID in .env to match id -u and id -g on the host, then rebuild with docker compose up -d --build.",
              ],
              [
                "WebGL Unavailable or WebGL Context Lost",
                "Browser WebGL is disabled, GPU driver crashed, or hardware acceleration is blocked.",
                "Enable WebGL / hardware acceleration in browser settings and reload the page if automatic context restoration does not recover.",
              ],
              [
                "SSE Stream Interrupted / Fallback Polling",
                "Reverse proxy buffers text/event-stream, session expired (401), or backend restarted.",
                "Check GET /api/health returns HTTP 200. Disable proxy response buffering for /api/runtime/stream, or sign in again if redirected to /login.",
              ],
            ],
          },
        },
        {
          id: "troubleshooting-healthcheck",
          title: "Quick Diagnostic Commands",
          codeBlocks: [
            {
              id: "cmd-diag-health",
              title: "Verify health endpoint, UID/GID, and container logs",
              language: "bash",
              code: "# Check health endpoint (exempt from authentication):\ncurl -fsS http://127.0.0.1:8888/api/health\n\n# Check host UID/GID for APP_UID and APP_GID:\nid -u && id -g\n\n# Inspect container status and logs:\ndocker compose ps\ndocker compose logs --tail=100 agy-visual-office",
            },
          ],
        },
      ],
    },
  ],
};
