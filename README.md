# Newagy Dashboard

## Overview

`Newagy Dashboard` adalah aplikasi pemantauan internal berbasis web untuk workspace `newagy-studio`. Aplikasi ini mengintegrasikan visualisasi ruang kerja 3D interaktif menggunakan `Three.js`, panel kontrol mengambang (floating menu) pada empat sudut layar, sidebar penuh untuk navigasi antar halaman, pemantauan data runtime secara real-time melalui satu koneksi persisten Server-Sent Events (SSE pada `/api/runtime/stream`) yang dikelola oleh `RuntimeProvider` di level root dengan modul transport dan koordinasi pada `src/components/runtime/` (dilengkapi single SSE broadcaster sisi server pada `src/lib/runtime/runtimeStreamBroadcaster.ts`, sinkronisasi lintas tab melalui `BroadcastChannel` dengan mekanisme leader-follower, failover ber-jitter acak via `scheduleElection`, pemulihan bfcache melalui event `pageshow`, jeda otomatis saat tab tersembunyi via `document.hidden`, grace period `5` detik sebelum menampilkan gangguan koneksi sementara, prioritas `fallbackError` atas `SSE_DISCONNECT_MESSAGE`, serta HTTP polling cadangan ke `/api/runtime` dengan interval `2500` ms saat aliran terputus), serta halaman pemantauan (Monitoring) dan riwayat (History).

Seluruh data operasional yang ditampilkan pada aplikasi ini menerapkan prinsip data jujur (Zero Dummy Policy). Informasi status agent, rak server folder kerja, telemetri, penggunaan token, progres, log, riwayat, serta aktivitas lintas workspace (`Git`, `Wiki`, `Trash`, `Manual`) dibaca langsung secara read-only dari sumber runtime dan workspace tanpa data dummy, data fallback tiruan, maupun nilai hardcode. Pembacaan folder root workspace mengecualikan direktori bertitik (`.agents`, `.creadentials`, `.git`), sedangkan pemindaian Git dan sistem file aktivitas workspace mengecualikan direktori `storage/` yang berisi symlink eksternal (`skipFsScan`).

Antarmuka web menggunakan lima palet warna resmi sesuai PRD `v1.6.1` yang didefinisikan sebagai sumber tunggal pada `src/lib/themeColors.ts` dan direferensikan oleh `tailwind.config.ts`:

| Nama Palet | Nilai DEFAULT | Keterangan Skala |
| :--- | :--- | :--- |
| `dark_teal` | `#1a535c` | Skala `100` (`#051112`) hingga `900` (`#c2e8ee`) |
| `strong_cyan` | `#4ecdc4` | Skala `100` (`#0c2c2a`) hingga `900` (`#dbf5f3`) |
| `mint_cream` | `#f7fff7` | Skala `100` (`#006400`) hingga `900` (`#fdfffd`) |
| `grapefruit_pink` | `#ff6b6b` | Skala `100` (`#480000`) hingga `900` (`#ffe1e1`) |
| `royal_gold` | `#ffe66d` | Skala `100` (`#483c00`) hingga `900` (`#fffae1`) |

Selain palet utama tersebut, `src/lib/themeColors.ts` mendefinisikan token `CHART_SERIES_COLORS` untuk seri grafik mode terang dan mode gelap dengan rasio kontras non-teks Light Mode minimal `3:1`, serta `src/app/globals.css` menyediakan aturan `@media (prefers-reduced-motion: reduce)` pada `@layer base` untuk menonaktifkan animasi gerakan, scroll halus, dan transisi spasial saat preferensi pengurangan gerak sistem aktif.

## User Guide

### Akses Aplikasi

Aplikasi berjalan pada port `8888` (terikat ke `0.0.0.0:8888`) dengan akses terbuka terbatas di jaringan lokal tanpa mekanisme login:

- **Akses Lokal**: `http://localhost:8888`
- **Akses Jaringan LAN**: `http://<host-ip>:8888` (contoh alamat aktual host: `http://192.168.0.190:8888`)

### Fitur Utama

1. **Ruang Kerja 3D Interaktif (`/`)**
   - Merender lingkungan kantor virtual secara real-time (target 60 FPS) dengan modul prosedural 3D (`Landscape`, `Area`, `Avatar`, `Properti`, `WorkstationProps`, `ServerRackBuilder`, `Dekorasi`, `Blueprint`, serta `Navigation` berbasis algoritma A*) tanpa aset eksternal `.glb`/`.gltf`, dengan pemakaian pool geometri dan material statis bersama melalui `src/lib/three/sharedAssets.ts`.
   - Mencakup 5 area ruangan (`src/lib/three/area.ts` dan `src/lib/three/landscape.ts`):
     - **`working area`**:
       - Meja kerja dinamis sesuai tier hirarki (`utama`, `orkestrator`, `pengawas`, `spesialis`, `otomatis`) dengan skala adaptif di dalam batas aman ruangan.
       - Monitor V-stand metalik dengan tiang miring `8` derajat, layar miring `4` derajat, bezel 3 sisi, serta tampilan layar dan LED daya reaktif sesuai aktivitas (`coding`, `terminal`, `orchestrating`, `reading`, `researching`, `thinking`), berkedip merah pada kondisi `error`/`killed`, dan padam saat avatar tidak sedang bekerja di meja. Sinkronisasi layar monitor hanya memutakhirkan meja saat dirty counter `getWorkingDeskVersion()` berubah (`src/lib/three/officeScene.ts` dan `src/lib/three/avatar.ts`).
       - Keyboard mekanikal miring `6` derajat bertekstur layout QWERTY lengkap (`Esc`, deret fungsi `F1`-`F12`, `Enter`, `Spacebar`).
       - Mouse ergonomis gelap (`0x1e293b`) di atas mousepad kain terang kontras (`0xdbeafe` bertepi `0x0284c7`), ditambah properti meja khusus per spesialisasi `agentId` (`WorkstationProps`).
       - Postur duduk ergonomis dan animasi mengetik realistis (burst mengetik, jeda berpikir, transisi ke mouse pada aktivitas `coding`, serta lirikan kepala).
       - Wallboard LED dinding utara (`Dekorasi`) yang menampilkan pekerjaan aktif, status koneksi, jumlah agent bekerja, badge edit manual folder, waktu WIB, daftar aktivitas berjalan multi-kolom, serta strip 7 tahap alur kerja (`1.Prompt`, `2.Delegasi`, `3.Orkestrasi`, `4.Eksekusi`, `5.Audit`, `6.Hasil`, `7.Memory`).
       - Subagent semi-transparan sementara (`ephemeralSubagents`, opasitas dasar `0.56` dengan efek fade-out `0.5` detik) yang berdiri membawa tablet di samping meja agent induk atau slot overflow.
       - Grace timer anti-idle-to-lounge selama `4` detik (`IDLE_LEAVE_DESK_GRACE_SECONDS`) untuk menahan avatar tetap di meja kerja sebelum berpindah ke `lounge area` saat status baru beralih menjadi `idle`.
       - Status menunggu dependensi siklus kerja (`runtimeReaders.ts` dan `runtimeService.ts`) yang mempertahankan status aktif agent induk (termasuk `coordinator-agent`) dengan keterangan `Menunggu hasil ...` selama delegasi/subagent masih berjalan, serta menampilkan status `Menunggu jawaban pengguna` dan badge amber berdenyut `MENUNGGU FEEDBACK` saat menunggu input pengguna.
     - **`server area`**:
       - Rak server dinamis (`ServerRackBuilder`) untuk setiap folder kerja non-tersembunyi di root workspace (dikategorikan sebagai `code`, `wiki_memory`, `wiki_knowledge`, `wiki_glosarium`, `trash`, atau `workspace`) lengkap dengan ornamen pembeda dan indikator LED aktif berprioritas (`manual` kuning emas berkedip, `agent_active` cyan berdenyut, `dirty` amber stabil, dan `clean` hijau).
       - Kunjungan fisik avatar aktif ke depan rak server target selama `6` detik (`RACK_VISIT_DURATION_SECONDS`) dengan pose pengecekan tablet dan jeda cooldown `25` detik per folder sebelum kembali ke posisi kerja asal.
       - Panel `RackInspectorDrawer` dapat dibuka melalui klik unit rak server pada kanvas 3D maupun melalui kontrol keyboard pada panel **Rak Server** di `CameraControlMenu`.
     - **`lounge area`**:
       - Aktivitas santai idle duduk dan berdiri presisi (`LOUNGE_ACTIVITY_SLOTS`): duduk di sofa (`sitting_sofa`), minum kopi (`drinking_coffee`), membaca di 4 kursi baca (`reading_book`), bermain game di 2 beanbag (`playing_game`), makan di meja makan 6 kursi (`eating`), serta 3 titik pantry di dinding barat (`using_pantry`: `Cuci di Pantry`, `Di Microwave`, dan `Ambil Minum`).
       - Aktivitas jalan santai fleksibel (`walking_lounge`) berbasis pathfinding A* (`OfficeNavigationGrid`) menuju 14 titik `LOUNGE_STROLL_POINTS` dengan langkah indeks koprima agar tersebar merata, disertai jeda berdiri melihat sekeliling (`2.5` hingga `5.4` detik) dan rotasi berkala antar aktivitas santai.
     - **`coridor`**: koridor berdinding dan beratap kaca transparan yang menghubungkan `working area` dan `lounge area` dengan pembagian lajur kanan dua arah pada navigasi A*.
     - **`outdoor area`**: area pelataran luar bangunan yang mencakup fondasi tanah, hamparan rumput, jalur pejalan kaki depan, pohon, semak hias, dan lampu taman.
   - **Kontrol Kamera dan Efisiensi Render (`src/lib/three/officeScene.ts`)**:
     - Mendukung orbit, pan, dan zoom dengan mouse (`OrbitControls`), navigasi keyboard horizontal `WASD` (ditambah `Shift` untuk percepatan `1.6x`), serta gestur sentuh (`1` jari rotate, `2` jari dolly/pan).
     - Mode `Tour` mengikuti target pada sudut elevasi `28` derajat dengan perpindahan fokus setiap `15` detik.
     - Menjeda siklus render WebGL secara otomatis saat tab browser tidak aktif melalui `document.hidden` dan menjalankan guard pembersihan sumber daya WebGL terpusat (`cleanupAllResources`) pasca-inisialisasi `WebGLRenderer` baik saat `dispose` normal maupun saat terjadi kegagalan inisialisasi.
   - **Mode Blueprint (`src/lib/three/blueprint.ts`)**:
     - Menampilkan overlay grid berukuran `86 x 54` unit (`43 x 27` sel berukuran `2 x 2` unit dengan kode sel `A1` hingga `AQ27`).
     - Menggunakan konfigurasi `fog: false` dan material X-ray anti-oklusi (`depthTest: false`, `depthWrite: false`, `transparent: true`).
     - Menerapkan layering khusus avatar (`renderOrder` `950` untuk mesh tubuh, `955` untuk indikator/amplop, dan `960` untuk sprite badge di atas grid `900`-`920`) sehingga avatar tetap terlihat utuh dan tidak terhalang grid.
     - Memvisualisasikan penanda 14 titik jelajah lounge (`LOUNGE_STROLL_POINTS`), rute koridor statis dua arah (`BlueprintRouteStatic`), serta rute A* dinamis aktif (`BlueprintRouteDynamic`: `visit`, `transition`, `lounge_walk`) dengan pembaruan buffer vertex in-place (`Float32Array` dan `BufferAttribute`) serta pool marker waypoint persisten per agent.
     - Dilengkapi HUD inspeksi (`BlueprintControlMenu`) untuk memantau koordinat dunia (`X`, `Y`, `Z`), kode sel, nama area, nama objek, mengunci atau melepas kunci sel saat diklik, serta menyalin ringkasan inspeksi ke clipboard.

2. **Floating Menu 4 Sudut dan Panel Inspeksi (`src/components/floating/`)**
   - **Kiri Atas (`SidebarTrigger`)**: Tombol pemicu untuk membuka dan menutup panel drawer Sidebar navigasi utama.
   - **Kanan Atas (`TelemetryWidget`)**: Widget telemetri real-time yang secara default tampil dalam keadaan terlipat (collapsed) dengan indikator status koneksi, dan dapat diperluas dengan batas tinggi gulir (`max-h-[calc(100dvh-8.5rem)]`) untuk melihat ringkasan metrik operasional (`Agent`, `Token Usage`, `Progress`, `Server Area`, hitungan `Logs` dan `History`, stempel waktu WIB, status runtime, banner `Menunggu Feedback Pengguna` saat aktif, serta daftar pekerjaan aktif yang dihitung secara lazy hanya saat widget diperluas).
   - **Kanan Bawah (`ViewportControlMenu` dan Kontrol Visibilitas Menu)**: `ViewportControlMenu` menyediakan kontrol navigasi tampilan 3D (`Reset Sudut Pandang`, `Zoom In`, `Zoom Out`, `Fokus Area` untuk `Working Area`, `Server Area`, `Lounge Area`, `Coridor`, dan `Outdoor Area` dengan penyesuaian lebar popover pada layar sempit `w-[min(16rem,calc(100vw-5.5rem))]`, serta `Layar Penuh`) dan `ThemeToggle` (`Light Mode`/`Dark Mode`). Tepat di sisi kanannya tersedia tombol untuk menyembunyikan atau menampilkan seluruh floating menu pada kanvas 3D (`HomepageShell.tsx`).
   - **Kiri Bawah (`CameraControlMenu` dan `BlueprintControlMenu`)**: `CameraControlMenu` menyediakan kontrol `Follow Agent` (lengkap dengan tombol aksi inspeksi detail per agent), mode `Tour` (`Auto Follow` untuk seluruh agent dan `Follow Agent Aktif` khusus agent yang sedang bekerja) pada sudut elevasi `28` derajat dengan perpindahan fokus setiap `15` detik, serta panel **Rak Server** untuk membuka `RackInspectorDrawer` melalui keyboard. `BlueprintControlMenu` menyediakan tombol toggle Mode Blueprint beserta HUD inspeksi grid dan objek dengan pengumuman `aria-live="polite"` terbatas pada ringkasan sel terkunci dan status salin clipboard (`Tersalin`/`Salin`).
   - **Panel Inspeksi Agent (`AgentInspectorDrawer`)**: Drawer sisi kanan yang dapat dibuka melalui klik avatar agent pada kanvas 3D maupun tombol aksi inspeksi pada `CameraControlMenu`, dilengkapi focus trap (`useDialogFocusTrap`) serta formatter waktu WIB terpusat (`formatTimestampWib`), menampilkan tier hirarki, status operasional (`Active`/`Idle`), status kesehatan (`Normal`/`Error`/`Killed`), aktivitas saat ini, rata-rata latensi, antrean pesan, aktivitas terakhir WIB, target file/folder, perintah terakhir, interaksi aktif, detail error, pemikiran terakhir, serta kontrol follow kamera.
   - **Panel Inspeksi Rak Server (`RackInspectorDrawer`)**: Drawer sisi kanan yang dapat dibuka melalui klik rak server pada kanvas 3D maupun panel **Rak Server** di `CameraControlMenu`, dilengkapi focus trap (`useDialogFocusTrap`) dan formatter WIB terpusat (`formatTimestampWib`), menampilkan nama folder, path relatif, kategori folder, badge aktivitas manual, jumlah item, waktu perubahan terakhir WIB, status Git (branch, kondisi bersih/dirty, hash dan pesan commit terakhir), serta sumber dan ringkasan aktivitas terakhir.

3. **Sidebar Penuh**
   - Menyediakan navigasi utama antara seluruh rute aplikasi:
     - Homepage 3D (`/`)
     - Monitoring: Token Usage (`/monitoring/token-usage`)
     - Monitoring: Progress (`/monitoring/progress`)
     - Monitoring: Logs (`/monitoring/logs`)
     - History (`/history`)
   - Mendukung mode drawer responsif pada layar berukuran kecil maupun saat dibuka dari `SidebarTrigger`.

4. **Halaman Monitoring dan History**
   - **Token Usage (`/monitoring/token-usage`)**: Menampilkan filter cakupan waktu/sesi (`Sesi Aktif` sebagai default dengan fallback otomatis faktual ke `Hari Ini (WIB)` atau `Semua Sesi Terbaca` saat tidak ada sesi aktif sesuai Zero Dummy Policy), kartu ringkasan token (`Total Token`, `Input`, `Cache Read`, `Output`, `Cache Hit Ratio`, `Model Terdeteksi`) yang dihitung ulang konsisten dengan rumus backend (`src/lib/runtime/tokenMetrics.ts`), grafik `Apache ECharts` dengan import modular (`echarts/core`, `LineChart`, `GridComponent`, `LegendComponent`, `TooltipComponent`, `CanvasRenderer`), konfigurasi `tooltip.confine: true`, identitas `agentId` pada tooltip, dan palet seri `CHART_SERIES_COLORS` (rasio kontras Light Mode >= `3:1`), tabel perbandingan per model, serta sampel penggunaan token terbaru lengkap dengan kolom `Agent`, `Input`, `Cache Read`, `Output`, `Total Token`, dan `Cache Hit Ratio` secara real-time.
   - **Progress (`/monitoring/progress`)**: Menampilkan tugas aktif saat ini, kartu ringkasan metrik progres, checklist tugas aktif (`update_steps`), pohon delegasi dan latensi per agent, serta bilah progres sesi runtime secara real-time.
   - **Logs (`/monitoring/logs`)**: Menyediakan dua tab aksesibel, yaitu tab `Log Runtime` (catatan langkah transkrip runtime lengkap dengan badge identitas `agentName`/`agentId` dan `sessionLabel`, filter `Level`, filter `Agent`, pencarian teks yang mencocokkan pesan, sumber, ID, `agentId`, `agentName`, `conversationId`, dan `sessionLabel`, serta pagination sisi klien `MonitoringPagination` sebanyak `20` item per halaman) dan tab `Aktivitas Workspace` (ringkasan aktivitas `Git`, `Wiki`, `Trash`, dan `Folder` lintas workspace dengan atribusi `Agent`, `Manual User`, dan `Sistem`, filter sumber `Semua`/`Agent`/`Manual User`/`Sistem`, filter kategori `Semua`/`Git`/`Wiki`/`Trash`/`Folder`, pencarian teks, serta pagination sisi klien `MonitoringPagination` sebanyak `20` item per halaman).
   - **History (`/history`)**: Menampilkan daftar riwayat aktivitas workspace dari `history.jsonl` beserta filter status, pencarian teks, waktu WIB terpusat (`formatTimestampWib`), dan pagination sisi klien (`MonitoringPagination`, `20` item per halaman).
   - **Aksesibilitas, Pemformatan Waktu, dan Penanganan Error Terpusat**: Seluruh halaman pemantauan menggunakan formatter waktu `formatTimestampWib` (`src/components/monitoring/runtimeViewUtils.ts`) dan guard status `RuntimeStatusGuard`. Antarmuka menerapkan skip-link `#main-content` pada `SubPageShell`, heading `<h1 className="sr-only">` pada `HomepageShell`, target sentuh tombol minimal `44px` (`min-h-[2.75rem]` / `min-w-[2.75rem]`), focus trap serta pemulihan fokus saat menekan `Escape` (`useDialogFocusTrap` untuk drawer/modal dan `useDismissibleLayer` untuk popover), serta batas error `src/app/error.tsx` dan `src/app/global-error.tsx` dengan `role="alert"` dan tombol pemulihan/muat ulang (`Coba Lagi`, `Coba Pulihkan`, `Muat Ulang Penuh`).

### Status Kekosongan dan Gangguan Koneksi

Apabila direktori mount runtime atau workspace belum tersedia, koneksi backend terputus, atau belum ada aktivitas operasional yang tercatat, antarmuka menampilkan indikator `empty state` atau `disconnected state` secara faktual (`RuntimeStatusState`). Sistem tidak merender avatar, rak server, grafik, maupun data log tiruan dalam kondisi tersebut.

### Fitur yang Ditunda

Sesuai keputusan pengguna pada PRD `v1.6.1` (`TBD-08`), fitur `Setting` dan komponen `Footer` ditunda dari rilis fase awal. Keduanya tidak ditampilkan sebagai menu maupun elemen placeholder tanpa fungsi.

## Development Guide

### Tumpukan Teknologi Aktual

Spesifikasi dependensi berikut mengacu langsung pada `package.json`:

- **Framework Web**: `Next.js` (`^16.4.6`)
- **Library UI**: `React` (`^19.3.1`) dan `React DOM` (`^19.3.1`)
- **Bahasa Pemrograman**: `TypeScript` (`^5.9.3`, cakupan penuh 100% tanpa JavaScript murni)
- **Styling UI**: `Tailwind CSS` (`^3.4.19`), `PostCSS` (`^8.5.34`), dan `Autoprefixer` (`^10.7.1`)
- **Engine Visualisasi 3D**: `Three.js` (`^0.187.0`)
- **Visualisasi Grafik**: `Apache ECharts` (`^6.1.0`)
- **Ikonografi**: `Font Awesome` (`@fortawesome/fontawesome-svg-core` `^7.3.1`, `@fortawesome/free-solid-svg-icons` `^7.3.1`, `@fortawesome/react-fontawesome` `^3.5.0`)
- **Linting**: `ESLint` (`^9.39.5`) dan `eslint-config-next` (`^16.4.6`)

### Struktur Direktori Utama

- `src/app/`: Routing App Router Next.js (halaman `/`, `/monitoring/token-usage`, `/monitoring/progress`, `/monitoring/logs`, `/history`, endpoint API `/api/health`, `/api/runtime`, dan `/api/runtime/stream`, serta `layout.tsx`, `globals.css`, `error.tsx`, dan `global-error.tsx`).
- `src/components/`:
  - Komponen UI root dan hook aksesibilitas (`HomepageShell.tsx`, `OfficeCanvas3D.tsx`, `RuntimeProvider.tsx`, `RuntimeStatusState.tsx`, `Sidebar.tsx`, `SubPageShell.tsx`, `ThemeProvider.tsx`, `ThemeToggle.tsx`, `useDialogFocusTrap.ts`, `useDismissibleLayer.ts`).
  - `src/components/floating/`: Komponen menu sudut dan panel inspeksi (`SidebarTrigger.tsx`, `TelemetryWidget.tsx`, `CameraControlMenu.tsx`, `BlueprintControlMenu.tsx`, `ViewportControlMenu.tsx`, `AgentInspectorDrawer.tsx`, `RackInspectorDrawer.tsx`, `InspectorField.tsx`).
  - `src/components/monitoring/`: Komponen dan utilitas halaman pemantauan (`TokenUsageView.tsx`, `TokenUsageChart.tsx`, `ProgressView.tsx`, `LogsView.tsx`, `LogsRawTab.tsx`, `LogsActivityTab.tsx`, `LogsEmptyFilterState.tsx`, `HistoryView.tsx`, `MonitoringPagination.tsx`, `RuntimeMetaBar.tsx`, `RuntimeStatusGuard.tsx`, `logsFilterUtils.ts`, `runtimeViewUtils.ts`).
  - `src/components/runtime/`: Modul transport SSE/polling dan koordinator kepemimpinan tab (`constants.ts`, `helpers.ts`, `leaderCoordinator.ts`, `streamTransport.ts`, `types.ts`).
- `src/lib/`:
  - `src/lib/runtime/`: Pembacaan mount read-only, pengayaan aktivitas workspace, streaming SSE (single broadcaster), perhitungan metrik token, konfigurasi env, cache TTL, dan tipe kontrak (`runtimeConfig.ts`, `format.ts`, `runtimeService.ts`, `runtimeReaders.ts`, `runtimeStreamBroadcaster.ts`, `asyncHelpers.ts`, `tokenMetrics.ts`, `agentDefinitions.ts`, `workspaceFolders.ts`, `workspaceActivityReader.ts`, `conversationSummaryReader.ts`, `runtimeTranscriptHelpers.ts`, `ttlCache.ts`, `useRuntimeStream.ts`, `types.ts`).
  - `src/lib/three/`: Engine scene prosedural `Three.js` (`officeScene.ts`, `landscape.ts`, `area.ts`, `avatar.ts`, `properti.ts`, `workstationProps.ts`, `serverRackBuilder.ts`, `dekorasi.ts`, `blueprint.ts`, `navigation.ts`, `pongScreen.ts`, `sharedAssets.ts`, `utils.ts`, `types.ts`), beserta subdirektori modular:
    - `src/lib/three/avatar/`: `navigation.ts`, `poses.ts`, `rigBuilder.ts`, `types.ts`.
    - `src/lib/three/props/`: `deskPropHelpers.ts`, `loungeFurniture.ts`, `specialtyDeskProps.ts`, `workstationBuilder.ts`, `workstationLayout.ts`.
    - `src/lib/three/scene/`: `cameraRig.ts`, `constants.ts`, `inputHandlers.ts`, `raycast.ts`.
  - `src/lib/themeColors.ts`, `src/lib/navigation.ts`, `src/lib/icons.ts`.
- `docs/`: Dokumentasi teknis pendukung (`docs/runtime-schema.md`).
- `Dockerfile`: Konfigurasi build multi-stage `node:26-alpine` mode standalone dengan user non-root (`APP_UID`/`APP_GID` default `1002`, dilengkapi penanganan bentrokan UID/GID bawaan image), paket `tini` sebagai entrypoint PID 1 (`/sbin/tini --`), paket `git` untuk pembacaan status repositori workspace secara read-only, dan `HEALTHCHECK` ke `/api/health`.
- `docker-compose.yaml`: Konfigurasi kontainer Docker dengan hardening (`read_only`, `cap_drop: ["ALL"]`, `no-new-privileges`, `stop_grace_period: 15s`), pembatasan sumber daya (`cpus`, `mem_limit`, `pids_limit`), rotasi log `json-file`, `healthcheck` ke `/api/health`, dan mount read-only (`:ro`).

### Aturan Penulisan Kode

- Kode program ditulis 100% menggunakan `TypeScript` tanpa file JavaScript murni.
- Styling menggunakan utility class `Tailwind CSS` tanpa CSS custom manual di luar konfigurasi standar `Tailwind CSS` (kecuali aturan `@media (prefers-reduced-motion: reduce)` pada `@layer base` di `src/app/globals.css`).
- Setiap fungsi didahului komentar berbahasa Indonesia aktif dan formal yang menjelaskan tugas fungsi tersebut secara faktual.
- Struktur kode menerapkan modularitas, prinsip `Keep It Simple, Stupid` (KISS), dan Zero Dummy Policy.

### Variabel Lingkungan Konfigurasi

Aplikasi mendukung variabel lingkungan berikut untuk konfigurasi mount, build kontainer, dan parameter runtime (`src/lib/runtime/runtimeConfig.ts` dan `src/lib/runtime/format.ts`):

| Variabel | Nilai Default | Fungsi |
| :--- | :--- | :--- |
| `HOST_WORKSPACE_PATH` | `/home/agentdisini/newagy-studio` | Path direktori root workspace pada host yang di-mount ke kontainer (`docker-compose.yaml`) |
| `HOST_RUNTIME_PATH` | `/home/agentdisini/.gemini/antigravity-cli` | Path direktori runtime Antigravity pada host yang di-mount ke kontainer (`docker-compose.yaml`) |
| `WORKSPACE_MOUNT_PATH` | `/host/newagy-studio` | Path mount root workspace di dalam kontainer |
| `RUNTIME_MOUNT_PATH` | `/host/antigravity-cli` | Path mount runtime Antigravity di dalam kontainer |
| `APP_UID` / `APP_GID` | `1002` / `1002` | Argumen build UID dan GID user non-root runtime pada `Dockerfile` dan `docker-compose.yaml` |
| `RUNTIME_MAX_RECENT_BRAINS` | `24` | Jumlah maksimum direktori sesi `brain/` terbaru yang dipindai |
| `RUNTIME_MAX_LOG_ENTRIES` | `250` | Jumlah maksimum entri log transkrip yang dikembalikan |
| `RUNTIME_MAX_HISTORY_ENTRIES` | `50` | Jumlah maksimum entri riwayat dari `history.jsonl` |
| `RUNTIME_ACTIVE_WINDOW_MS` | `300000` | Jendela waktu (ms) untuk menentukan status agent aktif |
| `RUNTIME_CACHE_TTL_MS` | `2000` | Masa berlaku cache observasi runtime, folder workspace, dan definisi agent di memori (alias: `OBSERVATION_CACHE_TTL_MS`) |
| `RUNTIME_MAX_FILE_CACHE` | `256` | Batas maksimum entri cache LRU parsing file berbasis `mtimeMs` dan ukuran file |
| `RUNTIME_STREAM_INTERVAL_MS` | `2000` | Interval pembaruan aliran SSE dalam milidetik (alias: `STREAM_INTERVAL_MS`) |

### Validasi Lokal Ramah CPU

Jalankan pemeriksaan tipe TypeScript (`npm run typecheck`) dan lint secara lokal dengan pembatasan inti CPU melalui `taskset`:

```bash
taskset -c 0-1 env NODE_OPTIONS="--max-old-space-size=1536" npm run typecheck
taskset -c 0-1 npm run lint
```

### Build dan Menjalankan Kontainer Docker (User-Space)

Seluruh operasi Docker dijalankan di tingkat user-space tanpa hak administrator menggunakan Docker Buildx dan Docker Compose. Pembatasan worker kompilasi Next.js (`NEXT_BUILD_WORKERS=1`) dan heap memori telah dikonfigurasi di dalam `Dockerfile`. Kontainer melakukan mount direktori host secara read-only (`:ro`) untuk root workspace dan runtime sesuai definisi pada `docker-compose.yaml`:

```bash
# Opsi 1: Build image eksplisit dengan Buildx lalu jalankan kontainer
docker buildx build --load \
  --build-arg APP_UID="${APP_UID:-1002}" \
  --build-arg APP_GID="${APP_GID:-1002}" \
  -t newagy-dash-newagy-dash:latest \
  /home/agentdisini/newagy-studio/newagy-dash

docker compose -f /home/agentdisini/newagy-studio/newagy-dash/docker-compose.yaml up -d --no-build

# Opsi 2: Build dan jalankan ringkas menggunakan Docker Compose (dari direktori project atau dengan flag -f)
cd /home/agentdisini/newagy-studio/newagy-dash && docker compose up -d --build
# Atau dari direktori kerja lain:
docker compose -f /home/agentdisini/newagy-studio/newagy-dash/docker-compose.yaml up -d --build
```

## Information

- **Lokasi Proyek**: `/home/agentdisini/newagy-studio/newagy-dash/` (pengecualian dari aturan lokasi `./project/*` pada `AGENTS.md` Pasal 3 berdasarkan persetujuan eksplisit pengguna pada PRD `v1.6.1`).
- **Repositori Git**: Repositori Git mandiri yang terpisah dari repositori Git root workspace dan diabaikan pada file `.gitignore` root.
- **Port Layanan**: `8888` (terikat pada `0.0.0.0:8888` untuk akses lokal dan jaringan LAN).
- **Referensi Dokumen Perencanaan**:
  - Product Requirements Document (`v1.6.1`): `planning/planning-newagy-dash/prd-newagy-dash.md`
  - Dokumen Inti: `planning/planning-newagy-dash/core-newagy-dash.md`
  - Timeline Implementasi: `planning/planning-newagy-dash/timeline-newagy-dash.md`
  - UI Design System: `planning/planning-newagy-dash/ui-design-system-newagy-dash.md`
- **Pembaruan Terakhir**: 2026-12-14 12:11 WIB (UTC+7)

## Licence

Proyek ini belum ditetapkan dengan lisensi sumber terbuka eksternal. Seluruh kode sumber dan aplikasi `Newagy Dashboard` digunakan secara terbatas untuk kebutuhan operasional internal pada workspace `newagy-studio`.
