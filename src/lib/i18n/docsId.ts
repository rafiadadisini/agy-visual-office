import type { DocsDictionary } from "@/lib/i18n/types";

/**
 * Menyediakan kamus konten dokumentasi operasional Bahasa Indonesia untuk tujuh topik faktual AGY Visual Office.
 */
export const DOCS_ID: DocsDictionary = {
  page: {
    title: "Docs",
    subtitle: "Dokumentasi operasional dan referensi teknis AGY Visual Office.",
  },
  navTitle: "Bagian Dokumentasi",
  searchPlaceholder: "Cari topik, flag, atau variabel...",
  searchAriaLabel: "Cari dokumentasi",
  clearSearch: "Hapus pencarian",
  resetSearchButton: "Reset Pencarian & Filter",
  emptySearch: "Tidak ditemukan bagian dokumentasi yang sesuai dengan kata kunci.",
  tocTitle: "Di Halaman Ini",
  mobileTocLabel: "Lompat ke Bagian",
  lastUpdatedLabel: "Terakhir Diperbarui",
  sourceLabel: "File Sumber",
  sourceFilesLabel: "File Sumber Rujukan",
  loadingError: "Gagal memuat konten dokumentasi.",
  notFoundTitle: "Dokumen Tidak Ditemukan",
  notFoundDescription: "Halaman dokumentasi yang diminta tidak tersedia.",
  allCategoriesLabel: "Semua",
  filterAriaLabel: "Filter dokumentasi berdasarkan kategori",
  topicsCountTemplate: "Menampilkan {shown} dari {total} bagian",
  copyCodeAriaTemplate: "Salin potongan {title} ke clipboard",
  copyFailed: "Gagal menyalin",
  sections: {
    overview: "Ringkasan",
    architecture: "Arsitektur",
    workflow: "Alur Kerja",
    operations: "Operasional",
    reference: "Referensi",
  },
  topics: [
    {
      id: "quick-start",
      navLabel: "1. Quick Start",
      category: "overview",
      title: "1. Quick Start",
      summary:
        "Jalankan AGY Visual Office menggunakan Docker Compose atau Node.js lokal (>= 20.9.0) melalui skrip instalasi interaktif di install/ atau konfigurasi manual.",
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
          title: "Skrip Instalasi Interaktif (Linux, macOS, dan Windows)",
          paragraphs: [
            "Direktori install/ menyediakan skrip penyiapan interaktif tanpa hak root yang mendeteksi direktori runtime ($HOME/.gemini/antigravity-cli pada Linux/macOS atau %USERPROFILE%\\.gemini\\antigravity-cli pada Windows), memvalidasi path workspace, membangkitkan hash scrypt kata sandi serta AUTH_SECRET, dan menulis file .env secara atomik dengan izin terbatas.",
          ],
          items: [
            {
              label: "Linux / macOS",
              badge: "install/install.sh",
              detail:
                "Mendukung opsi --env-file <path>, --no-start (menulis file .env tanpa menjalankan layanan), --dry-run (pratinjau ringkasan konfigurasi), dan --help.",
            },
            {
              label: "Windows PowerShell / CMD",
              badge: "install/install.bat",
              detail:
                "Menjalankan install/install.ps1 dengan -NoProfile -ExecutionPolicy Bypass. Mendukung parameter -EnvFile <path>, -NoStart, -EnvOnly, dan -Help serta menerapkan NTFS ACL ketat pada file .env.",
            },
            {
              label: "Pembatasan Keamanan",
              detail:
                "AUTH_ENABLED=false hanya diizinkan ketika BIND_ADDRESS menggunakan alamat localhost (127.0.0.1, localhost, atau ::1). Target .env berupa symlink ditolak.",
            },
          ],
          codeBlocks: [
            {
              id: "cmd-install-unix",
              title: "Skrip instalasi interaktif Linux / macOS",
              language: "bash",
              code: "./install/install.sh\n# Pratinjau tanpa menulis file .env:\n./install/install.sh --dry-run\n# Buat file .env saja tanpa menjalankan Docker atau Node:\n./install/install.sh --no-start",
            },
            {
              id: "cmd-install-win",
              title: "Skrip instalasi Windows",
              language: "powershell",
              code: ".\\install\\install.bat\n# Atau jalankan PowerShell secara langsung dengan parameter:\npowershell.exe -NoProfile -ExecutionPolicy Bypass -File .\\install\\install.ps1 -NoStart",
            },
          ],
        },
        {
          id: "quick-start-docker",
          title: "Deployment Docker Compose",
          paragraphs: [
            "Docker Compose menjalankan kontainer sebagai pengguna non-root melalui pemetaan APP_UID dan APP_GID dengan hardening read_only: true pada filesystem root, cap_drop: [ALL], no-new-privileges:true, pids_limit: 128, cpus: 4, mem_limit: 2g, serta mount host read-only (:ro) untuk workspace dan runtime.",
            "Direktori tulis sementara menggunakan tmpfs pada /tmp (128m) dan /app/.next/cache (64m). Healthcheck bawaan memeriksa http://127.0.0.1:8888/api/health setiap 30 detik.",
          ],
          codeBlocks: [
            {
              id: "cmd-docker-manual",
              title: "Penyiapan Docker Compose manual",
              language: "bash",
              code: "cp .env.example .env\nnpm run auth:hash\n# Salin AUTH_PASSWORD_HASH dan AUTH_SECRET ke file .env\ndocker compose up -d --build",
            },
          ],
        },
        {
          id: "quick-start-node",
          title: "Eksekusi Node.js Lokal",
          paragraphs: [
            "Mode Node.js lokal memerlukan Node.js >= 20.9.0. Berbeda dengan Docker Compose (yang memetakan WORKSPACE_MOUNT_PATH ke /host/workspace dan RUNTIME_MOUNT_PATH ke /host/antigravity-cli), eksekusi Node.js lokal harus mengarahkan WORKSPACE_MOUNT_PATH dan RUNTIME_MOUNT_PATH langsung ke direktori host pada file .env.",
          ],
          codeBlocks: [
            {
              id: "cmd-node-manual",
              title: "Build dan jalankan secara lokal dengan Node.js",
              language: "bash",
              code: "npm install\nnpm run build\nnode --env-file=.env ./node_modules/next/dist/bin/next start -H 127.0.0.1 -p 8888",
            },
          ],
        },
      ],
    },
    {
      id: "camera-controls",
      navLabel: "2. Kontrol Kamera 3D",
      category: "operations",
      title: "2. Kontrol Kamera 3D",
      summary:
        "Navigasikan scene kantor 3D menggunakan keyboard WASD, gestur OrbitControls mouse/sentuh, preset fokus area, pelacakan Follow Agent, dan mode Tour 15 detik.",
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
          title: "Navigasi Keyboard (WASD) & Mouse / Sentuh OrbitControls",
          table: {
            caption: "Kontrol navigasi keyboard dan pointer pada scene 3D",
            headers: ["Input", "Aksi", "Perilaku & Batasan"],
            rows: [
              [
                "W / A / S / D",
                "Geser kamera horizontal",
                "Menggeser posisi kamera dan target mengikuti arah hadap di bidang XZ dalam batas AREA_BOUNDS.outdoor (X: -34..48, Z: -24..24). Otomatis menghentikan mode Follow atau Tour.",
              ],
              [
                "Shift + WASD",
                "Percepatan gerak",
                "Mengalikan kecepatan gerak horizontal sebesar 1,6x (kecepatan dasar menyesuaikan jarak kamera antara 8 hingga 28 unit/detik).",
              ],
              [
                "Seret Kiri / 1 Jari",
                "Orbit / Putar",
                "Memutar sudut pandang mengelilingi target OrbitControls dengan damping 0,08 dan batas maxPolarAngle di atas lantai.",
              ],
              [
                "Seret Kanan / 2 Jari",
                "Pan & Dolly Zoom",
                "Menggeser target secara horizontal saat tidak mengikuti agent; cubit 2 jari atau roda mouse mengatur zoom antara minDistance 4 dan maxDistance 85.",
              ],
              [
                "Klik Kiri (Mode Normal)",
                "Inspeksi Agent atau Rak",
                "Klik dengan geseran <= 5 px (14 px sentuh) pada avatar atau rak server untuk membuka AgentInspectorDrawer atau RackInspectorDrawer.",
              ],
            ],
          },
          note: "Input WASD diabaikan secara otomatis ketika fokus berada di dalam elemen INPUT, TEXTAREA, SELECT, atau contentEditable.",
        },
        {
          id: "camera-presets-viewport",
          title: "Kontrol Viewport & Preset Fokus Area",
          paragraphs: [
            "ViewportControlMenu di sudut kanan bawah menyediakan tombol Reset Sudut Pandang (preset overview), Zoom In (faktor 0,82x), Zoom Out (faktor 1,22x), menu pop-over Fokus Area, tombol Layar Penuh (Fullscreen API), serta LocaleToggle dan ThemeToggle.",
          ],
          items: [
            {
              label: "Overview (Reset Sudut Pandang)",
              badge: "[7, 29, 38]",
              detail: "Mengarahkan kamera ke target [7, 0.5, 0] untuk menampilkan keseluruhan kompleks kantor.",
            },
            {
              label: "Working Area",
              badge: "[-1, 15, 20]",
              detail: "Memfokuskan meja kerja agent dan monitor LED dinding (target [-1, 0.8, 0]).",
            },
            {
              label: "Server Area",
              badge: "[-14, 12, 17]",
              detail: "Memfokuskan rak server dinamis folder kerja workspace (target [-14, 0.8, 0]).",
            },
            {
              label: "Lounge Area",
              badge: "[23, 15, 20]",
              detail: "Memfokuskan area kopi, sofa, rak buku, meja makan, dan konsol game (target [23, 0.8, 0]).",
            },
            {
              label: "Coridor & Outdoor Area",
              badge: "Preset",
              detail: "Coridor memfokuskan [11, 8, 12] -> [11, 0.8, 0]; Outdoor memfokuskan [7, 22, 34] -> [7, 0.5, 9].",
            },
          ],
        },
        {
          id: "camera-follow-tour",
          title: "Menu Follow Agent, Mode Tour, dan Rak Server",
          paragraphs: [
            "CameraControlMenu di sudut kiri bawah mengelola pelacakan avatar secara langsung, tur kamera otomatis 15 detik, dan daftar cepat Rak Server.",
          ],
          items: [
            {
              label: "Follow Agent",
              detail:
                "Melacak posisi avatar terpilih secara halus menggunakan DEFAULT_FOLLOW_OFFSET ([0, 4.323, 8.131]) dan damping 3,8. Penyesuaian orbit/zoom pengguna memperbarui offset pelacakan secara langsung.",
            },
            {
              label: "Tour: Auto Follow (15 detik / agent)",
              detail:
                "Mengikuti seluruh agent aktif maupun idle secara bergantian setiap 15 detik selama pengguna tidak melakukan orbit manual.",
            },
            {
              label: "Tour: Follow Agent Aktif (15 detik / agent)",
              detail:
                "Hanya mengikuti agent dengan status active. Ketika tidak ada agent aktif, kamera kembali ke preset overview dan otomatis melacak kembali saat agent aktif muncul.",
            },
            {
              label: "Rak Server",
              detail:
                "Menampilkan seluruh folder kerja workspace beserta badge aktivitas manual dan membuka RackInspectorDrawer saat dipilih.",
            },
          ],
        },
      ],
    },
    {
      id: "blueprint-mode",
      navLabel: "3. Mode Blueprint",
      category: "operations",
      title: "3. Mode Blueprint",
      summary:
        "Menginspeksi koordinat dunia 3D presisi, kode sel grid bergaya spreadsheet, batas area, nama objek, dan jalur navigasi agent X-ray secara real-time.",
      sourceFiles: [
        "src/components/floating/BlueprintControlMenu.tsx",
        "src/lib/three/blueprint.ts",
        "src/lib/three/scene/inputHandlers.ts",
        "src/lib/three/scene/raycast.ts",
      ],
      subsections: [
        {
          id: "blueprint-grid-spec",
          title: "Spesifikasi Grid Koordinat & Overlay Rute X-Ray",
          paragraphs: [
            "Mengaktifkan Mode Blueprint menampilkan tekstur grid papan catur berukuran 2m x 2m pada ketinggian FLOOR_SURFACE_Y - 0.01 (tepat di bawah kaki avatar) serta menerapkan lapisan transparansi blueprint pada avatar.",
          ],
          items: [
            {
              label: "Dimensi Grid",
              badge: "43 x 27 sel",
              detail:
                "Mencakup sumbu X: -36..50 (kolom A..AQ) dan Z: -27..27 (baris 1..27), seluas 86 x 54 unit dunia dengan pusat di (7, 0).",
            },
            {
              label: "Rute Statis & Dinamis",
              detail:
                "Menampilkan penanda titik jelajah lounge, jalur koridor dua arah, serta rute navigasi dinamis X-ray agent berwarna berdasarkan jenis: visit (merah muda), transition (kuning), dan lounge_walk (hijau) lengkap dengan marker waypoint dan cincin tujuan.",
            },
          ],
        },
        {
          id: "blueprint-hud-pin",
          title: "Hover, Pin Cell, dan HUD Inspeksi Blueprint",
          paragraphs: [
            "Saat Mode Blueprint aktif, pergerakan pointer dan klik pada kanvas 3D memperbarui HUD Inspeksi Blueprint tanpa menutup panel HUD ketika pengguna mengklik area kanvas.",
          ],
          items: [
            {
              label: "Inspeksi Hover",
              badge: "Hover",
              detail:
                "Mengarahkan kursor menyorot sel grid dengan warna cyan dan menampilkan Kode Kotak, koordinat X/Y/Z (2 angka desimal), nama Area, dan nama Objek secara langsung.",
            },
            {
              label: "Klik untuk Mengunci Sel (Pin)",
              badge: "Terkunci",
              detail:
                "Mengklik objek atau bidang grid mengunci sorotan sel dengan warna merah koral (badge Terkunci) agar koordinat tetap stabil saat kursor digeser. Klik sel terkunci yang sama atau tekan Lepas Kunci untuk membebaskannya.",
            },
            {
              label: "Salin & Ringkas HUD",
              detail:
                "Tombol Salin menyalin format '<cellCode> | <x, y, z> | <areaName> | <objectName>' ke clipboard. Menutup HUD meringkasnya menjadi tombol 'Blueprint: <kode>' sambil mempertahankan Mode Blueprint tetap aktif.",
            },
          ],
        },
      ],
    },
    {
      id: "workspace-detection",
      navLabel: "4. Deteksi Workspace",
      category: "architecture",
      title: "4. Generic Workspace Detection",
      summary:
        "Mendeteksi daftar agent dari .agents/agents/ atau observasi runtime brain/* secara otomatis, mengklasifikasikan folder Rak Server, dan menyelesaikan zona waktu tampilan.",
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
          title: "Deteksi Agent: .agents/agents/ vs Fallback brain/*",
          paragraphs: [
            "readAgentDefinitionsWithMeta memeriksa <WORKSPACE_MOUNT_PATH>/.agents/agents/*/agent.md serta file IDENTITY.md dan AGENTS.md di root workspace untuk coordinator-agent, dengan validasi realpath agar seluruh file tetap berada di dalam batas root workspace.",
            "Apabila direktori .agents/agents/ tidak tersedia atau kosong, buildObservedAgentDefinitions menyusun definisi agent secara otomatis dari observasi runtime pada brain/* (agentActivities, ephemeralSubagents, dan delegationTree), memetakan coordinator-agent ke 'Main Agent' dan memformat pengenal slug menjadi label nama yang rapi.",
          ],
          items: [
            {
              label: "Klasifikasi Hirarki (resolveAgentTier)",
              detail:
                "Mengelompokkan agent ke tier utama, orkestrator, pengawas, spesialis, atau otomatis berdasarkan metadata frontmatter (tier/category/kategori) atau kata kunci ID (coordinator, orkestrator/orchestrator, pengawas, memory/knowledge/glosarium).",
            },
            {
              label: "Pembaruan Langsung & Debounce",
              detail:
                "Menggunakan satu FSWatcher bersama (subscribeAgentDefinitionChanges) dengan debounce 120ms dan cache TTL (RUNTIME_CACHE_TTL_MS, default 2000ms).",
            },
          ],
        },
        {
          id: "workspace-folder-kinds",
          title: "Klasifikasi Folder Server Area",
          paragraphs: [
            "loadWorkspaceFolders memindai direktori level atas non-tersembunyi (termasuk symlink valid yang realpath-nya berada di dalam WORKSPACE_MOUNT_PATH), mengecualikan .agents, .creadentials, dan .git. Setiap folder dirender sebagai Rak Server dan diklasifikasikan oleh resolveWorkspaceFolderKind:",
          ],
          table: {
            caption: "Aturan klasifikasi folder workspace pada resolveWorkspaceFolderKind",
            headers: ["Jenis Rak", "Aturan Deteksi", "Metadata Tambahan"],
            rows: [
              [
                "code",
                "Nama folder berada pada himpunan {project, projects, src, app, apps, packages, scripts, lib} ATAU memiliki direktori .git (langsung maupun sub-repositori).",
                "Branch Git, status dirty dan jumlah perubahan, hash/pesan/waktu commit terakhir, jumlah item.",
              ],
              [
                "docs",
                "Nama folder cocok dengan docs, doc, atau documentation (tidak peka huruf besar/kecil).",
                "Jumlah item, waktu perubahan terakhir, atribusi aktivitas manual vs agent.",
              ],
              [
                "trash",
                "Nama folder sama dengan trash (tidak peka huruf besar/kecil).",
                "Jumlah item, waktu perubahan terakhir, atribusi aktivitas manual vs agent.",
              ],
              [
                "workspace",
                "Seluruh direktori level atas non-tersembunyi lainnya di dalam root workspace.",
                "Jumlah item, waktu perubahan terakhir, atribusi aktivitas manual vs agent.",
              ],
            ],
          },
        },
        {
          id: "workspace-timezone",
          title: "Zona Waktu Otomatis & Override APP_TIMEZONE",
          paragraphs: [
            "getConfiguredTimeZone() membaca APP_TIMEZONE dari variabel lingkungan server dan memvalidasinya sebagai pengenal zona waktu IANA melalui Intl.DateTimeFormat. Nilai tervalidasi dikirimkan pada setiap RuntimeSnapshot.",
            "Apabila APP_TIMEZONE kosong (default pada .env.example) atau tidak valid, resolveValidTimeZone mengembalikan null sehingga formatLocaleTimestamp tidak mengunci timeZone dan otomatis memakai zona waktu default runtime/browser pengguna.",
          ],
        },
      ],
    },
    {
      id: "auth-flow",
      navLabel: "5. Alur Autentikasi",
      category: "workflow",
      title: "5. Authentication Flow",
      summary:
        "Mekanisme autentikasi fail-closed dengan verifikasi scrypt, perbandingan constant-time, cookie sesi HttpOnly HMAC-SHA256, pembatasan percobaan login, dan proteksi rute pada src/proxy.ts.",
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
      ],
      subsections: [
        {
          id: "auth-config-scrypt",
          title: "Konfigurasi Fail-Closed & Verifikasi scrypt",
          paragraphs: [
            "Autentikasi aktif secara default kecuali AUTH_ENABLED=false. Saat aktif, getAuthConfig() mewajibkan AUTH_USERNAME terisi (default admin), AUTH_PASSWORD_HASH valid berformat scrypt$<saltHex>$<derivedHex> (salt >= 16 byte hex, kunci = 64 byte hex), serta AUTH_SECRET minimal 32 karakter.",
            "Verifikasi kata sandi menggunakan crypto.scrypt Node.js (N=65536, r=8, p=1) dan crypto.timingSafeEqual. Perbandingan username menggunakan digest SHA-256 dan timingSafeEqual.",
          ],
          codeBlocks: [
            {
              id: "cmd-auth-hash",
              title: "Membuat hash kata sandi dan secret sesi",
              language: "bash",
              code: "# CLI interaktif (tidak pernah mengirim kata sandi via argumen CLI):\nnpm run auth:hash\n# Atau perbarui .env secara atomik dengan skrip kredensial:\n./install/set-password.sh",
            },
          ],
        },
        {
          id: "auth-cookie-ratelimit",
          title: "Cookie Sesi HMAC-SHA256 & Pembatasan Laju Login",
          items: [
            {
              label: "Format & Atribut Cookie",
              badge: "agy_session",
              detail:
                "POST /api/auth/login menerbitkan cookie HttpOnly, SameSite=Lax, Path=/ yang ditandatangani dengan Web Crypto HMAC-SHA256 (<payloadBase64Url>.<signatureBase64Url>). Masa berlaku default 43200 detik (12 jam, dapat diatur via AUTH_SESSION_TTL_SECONDS).",
            },
            {
              label: "Flag Secure Cookie (TRUST_PROXY)",
              detail:
                "isHttpsRequest mengaktifkan Secure=true pada koneksi HTTPS. Header x-forwarded-proto hanya dipercaya ketika TRUST_PROXY=true.",
            },
            {
              label: "Rate Limit Login (429)",
              badge: "5 percobaan / 60 dtk",
              detail:
                "checkLoginRateLimit dan recordLoginFailure memblokir sementara setelah 5 kegagalan dalam 60 detik dan mengembalikan HTTP 429 beserta header Retry-After. Pengenal klien bernilai 'direct' kecuali TRUST_PROXY=true (memakai IP tervalidasi dari x-forwarded-for atau x-real-ip).",
            },
          ],
        },
        {
          id: "auth-proxy-logout",
          title: "Proteksi Rute (src/proxy.ts), /api/health, dan Logout Sidebar",
          paragraphs: [
            "src/proxy.ts memeriksa seluruh rute non-statis. Saat AUTH_ENABLED=false, seluruh permintaan diteruskan tanpa hambatan. Saat AUTH_ENABLED=true, halaman terproteksi (/, /docs, /history, /monitoring/*) tanpa sesi valid dialihkan ke /login?next=<path> (divalidasi resolveSafeRedirectPath di /login), sedangkan endpoint /api/* mengembalikan HTTP 401 (atau HTTP 503 bila konfigurasi autentikasi server belum lengkap).",
          ],
          items: [
            {
              label: "Pengecualian Rute Publik",
              detail:
                "/login, /login/*, /api/health, /api/auth, /api/auth/*, /_next/*, /icon.svg, dan /favicon.ico dikecualikan agar healthcheck kontainer dan halaman login tetap dapat diakses.",
            },
            {
              label: "Tombol Logout di Sidebar",
              detail:
                "Sidebar memanggil GET /api/auth/session dan menampilkan tombol Logout hanya ketika authEnabled bernilai true. Menekan Logout mengirim POST /api/auth/logout (menghapus cookie agy_session dengan maxAge: 0) lalu mengarahkan ke /login.",
            },
          ],
        },
      ],
    },
    {
      id: "env-reference",
      navLabel: "6. Referensi Variabel Env",
      category: "reference",
      title: "6. Environment Variables Reference",
      summary:
        "Referensi lengkap variabel lingkungan untuk server, path workspace/runtime, zona waktu, autentikasi, dan penyetelan runtime opsional sesuai .env.example dan docker-compose.yaml.",
      sourceFiles: [
        ".env.example",
        "docker-compose.yaml",
        "src/lib/auth/config.ts",
        "src/lib/runtime/format.ts",
        "src/lib/runtime/timezone.ts",
        "src/lib/runtime/runtimeConfig.ts",
      ],
      subsections: [
        {
          id: "env-core-table",
          title: "Variabel Inti Deployment & Keamanan (.env.example & docker-compose.yaml)",
          table: {
            caption: "Variabel lingkungan inti untuk Docker Compose dan Node.js",
            headers: ["Variabel", "Default", "Keterangan"],
            rows: [
              [
                "BIND_ADDRESS",
                "127.0.0.1",
                "Alamat IP host yang diikat Docker Compose. Gunakan 127.0.0.1 untuk akses localhost; gunakan 0.0.0.0 hanya di belakang reverse proxy HTTPS.",
              ],
              [
                "PORT",
                "8888",
                "Port TCP host yang dipetakan ke port kontainer 8888 pada docker-compose.yaml.",
              ],
              [
                "APP_UID",
                "1000",
                "User ID host yang dipetakan ke pengguna non-root kontainer dan mount tmpfs.",
              ],
              [
                "APP_GID",
                "1000",
                "Group ID host yang dipetakan ke pengguna non-root kontainer dan mount tmpfs.",
              ],
              [
                "HOST_WORKSPACE_PATH",
                "./workspace",
                "Direktori workspace host yang dimount read-only (:ro) ke WORKSPACE_MOUNT_PATH pada Docker Compose.",
              ],
              [
                "HOST_RUNTIME_PATH",
                "./.gemini/antigravity-cli",
                "Direktori runtime Antigravity CLI host yang dimount read-only (:ro) ke RUNTIME_MOUNT_PATH pada Docker Compose.",
              ],
              [
                "WORKSPACE_MOUNT_PATH",
                "/host/workspace",
                "Path direktori workspace yang dibaca server (isi dengan path host saat menjalankan Node.js lokal).",
              ],
              [
                "RUNTIME_MOUNT_PATH",
                "/host/antigravity-cli",
                "Path direktori runtime yang dibaca server (isi dengan path host saat menjalankan Node.js lokal).",
              ],
              [
                "APP_TIMEZONE",
                "(kosong)",
                "Pengenal zona waktu IANA opsional (misalnya UTC, Asia/Jakarta, America/New_York). Kosong berarti memakai zona waktu default runtime/browser.",
              ],
              [
                "AUTH_ENABLED",
                "true",
                "Mengaktifkan atau menonaktifkan autentikasi login dashboard. Nilai selain 'false' mengaktifkan autentikasi.",
              ],
              [
                "AUTH_USERNAME",
                "admin",
                "Username login yang diverifikasi secara constant-time saat AUTH_ENABLED=true.",
              ],
              [
                "AUTH_PASSWORD_HASH",
                "(kosong)",
                "Wajib diisi saat AUTH_ENABLED=true. Format: scrypt$<saltHex>$<derivedHex>. Apit dengan kutip tunggal ('...') di .env.",
              ],
              [
                "AUTH_SECRET",
                "(kosong)",
                "Wajib diisi saat AUTH_ENABLED=true. Kunci rahasia acak minimal 32 karakter untuk menandatangani token sesi HMAC-SHA256.",
              ],
              [
                "TRUST_PROXY",
                "false",
                "Aktifkan true hanya di belakang reverse proxy HTTPS tepercaya untuk membaca X-Forwarded-Proto dan X-Forwarded-For / X-Real-IP.",
              ],
            ],
          },
        },
        {
          id: "env-tuning-table",
          title: "Variabel Opsional Penyetelan Sesi & Runtime",
          table: {
            caption: "Variabel opsional yang didukung oleh src/lib/auth dan src/lib/runtime",
            headers: ["Variabel", "Default", "Keterangan"],
            rows: [
              [
                "AUTH_SESSION_TTL_SECONDS",
                "43200",
                "Masa berlaku cookie sesi dalam detik (default 12 jam).",
              ],
              [
                "RUNTIME_MAX_RECENT_BRAINS",
                "24",
                "Jumlah maksimum sesi brain/* terbaru yang dipindai per siklus observasi.",
              ],
              [
                "RUNTIME_MAX_LOG_ENTRIES",
                "250",
                "Jumlah maksimum entri log terstruktur yang dikembalikan pada snapshot runtime.",
              ],
              [
                "RUNTIME_MAX_HISTORY_ENTRIES",
                "50",
                "Jumlah maksimum entri riwayat yang dibaca dari history.jsonl.",
              ],
              [
                "RUNTIME_ACTIVE_WINDOW_MS",
                "300000",
                "Rentang waktu (ms) untuk menentukan status agent aktif dan keterbaruan error.",
              ],
              [
                "RUNTIME_CACHE_TTL_MS",
                "2000",
                "Durasi cache TTL server (ms) untuk pembacaan folder, definisi agent, dan observasi (alias: OBSERVATION_CACHE_TTL_MS).",
              ],
              [
                "RUNTIME_MAX_FILE_CACHE",
                "256",
                "Batas maksimum entri file hasil parsing yang disimpan di cache memori.",
              ],
              [
                "RUNTIME_STREAM_INTERVAL_MS",
                "2000",
                "Interval pembaruan snapshot broadcast SSE dalam milidetik (alias: STREAM_INTERVAL_MS).",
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
        "Panduan diagnosis kendala mount runtime tidak terdeteksi, error autentikasi 503/401/429, masalah izin UID/GID kontainer, gangguan rendering WebGL/3D, dan pemutusan aliran SSE.",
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
          title: "Daftar Gejala Umum & Langkah Perbaikan",
          table: {
            caption: "Matriks troubleshooting operasional AGY Visual Office",
            headers: ["Gejala / Error", "Akar Masalah", "Solusi Perbaikan"],
            rows: [
              [
                "Status runtime Terputus atau Parsial",
                "WORKSPACE_MOUNT_PATH atau RUNTIME_MOUNT_PATH tidak ditemukan atau belum terpasang.",
                "Periksa HOST_WORKSPACE_PATH dan HOST_RUNTIME_PATH pada .env. Untuk Node.js lokal, arahkan WORKSPACE_MOUNT_PATH dan RUNTIME_MOUNT_PATH ke path host sebenarnya.",
              ],
              [
                "Folder symlink workspace tidak muncul di Server Area",
                "loadWorkspaceFolders memvalidasi realpath dan mengabaikan symlink yang mengarah ke luar WORKSPACE_MOUNT_PATH.",
                "Mount direktori target langsung ke dalam HOST_WORKSPACE_PATH atau pastikan symlink mengarah ke dalam root workspace.",
              ],
              [
                "HTTP 503 AUTH_NOT_CONFIGURED saat login atau akses API",
                "AUTH_ENABLED=true namun AUTH_PASSWORD_HASH atau AUTH_SECRET (< 32 karakter) kosong/tidak valid, atau karakter $ pada hash scrypt terekspansi oleh shell.",
                "Jalankan npm run auth:hash atau ./install/set-password.sh dan pastikan AUTH_PASSWORD_HASH diapit kutip tunggal ('scrypt$...') pada file .env.",
              ],
              [
                "HTTP 401 INVALID_CREDENTIALS atau HTTP 429 RATE_LIMITED",
                "Username/kata sandi salah, atau terjadi 5 kali kegagalan login dalam 60 detik.",
                "Tunggu selama durasi Retry-After (maksimal 60 detik), periksa AUTH_USERNAME, atau perbarui kredensial melalui install/set-password.sh (atau set-password.ps1).",
              ],
              [
                "Error izin baca file host di dalam Docker",
                "Kontainer berjalan non-root dengan APP_UID/APP_GID yang berbeda dari pemilik direktori host.",
                "Sesuaikan APP_UID dan APP_GID di .env dengan hasil id -u dan id -g pada host, lalu jalankan ulang docker compose up -d --build.",
              ],
              [
                "WebGL Tidak Tersedia atau Konteks WebGL Terputus",
                "WebGL dinonaktifkan di browser, driver GPU bermasalah, atau akselerasi perangkat keras dimatikan.",
                "Aktifkan dukungan WebGL / hardware acceleration di pengaturan browser lalu muat ulang halaman apabila pemulihan otomatis tidak berjalan.",
              ],
              [
                "Aliran SSE Terputus / Beralih ke Polling",
                "Reverse proxy melakukan buffering pada text/event-stream, sesi kedaluwarsa (401), atau server restart.",
                "Pastikan GET /api/health mengembalikan HTTP 200. Nonaktifkan response buffering proxy untuk /api/runtime/stream atau login ulang jika dialihkan ke /login.",
              ],
            ],
          },
        },
        {
          id: "troubleshooting-healthcheck",
          title: "Perintah Diagnosis Cepat",
          codeBlocks: [
            {
              id: "cmd-diag-health",
              title: "Memeriksa endpoint health, UID/GID, dan log kontainer",
              language: "bash",
              code: "# Periksa endpoint health (dikecualikan dari autentikasi):\ncurl -fsS http://127.0.0.1:8888/api/health\n\n# Periksa UID/GID host untuk APP_UID dan APP_GID:\nid -u && id -g\n\n# Tinjau status dan log kontainer:\ndocker compose ps\ndocker compose logs --tail=100 agy-visual-office",
            },
          ],
        },
      ],
    },
  ],
};
