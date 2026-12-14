# Skema Runtime Host dan Workspace Newagy Dashboard

Dokumen ini mencatat struktur aktual mount kontainer `newagy-dash` pada `/host/antigravity-cli` dan `/host/newagy-studio` serta pemetaannya ke kontrak data `RuntimeSnapshot` yang disajikan oleh endpoint `/api/runtime` dan `/api/runtime/stream`.

## 1. Konfigurasi Mount dan Variabel Lingkungan

Kontainer `newagy-dash` memasang dua volume host dalam mode baca saja (`:ro`) melalui `docker-compose.yaml`:

| Variabel Lingkungan | Nilai Default Kontainer | Sumber Host | Mode |
| --- | --- | --- | --- |
| `WORKSPACE_MOUNT_PATH` | `/host/newagy-studio` | `/home/agentdisini/newagy-studio` | `:ro` |
| `RUNTIME_MOUNT_PATH` | `/host/antigravity-cli` | `/home/agentdisini/.gemini/antigravity-cli` | `:ro` |

Variabel lingkungan operasional opsional untuk penyetelan backend (`src/lib/runtime/runtimeConfig.ts`):

- `RUNTIME_MAX_RECENT_BRAINS` (default `24`)
- `RUNTIME_MAX_LOG_ENTRIES` (default `250`)
- `RUNTIME_MAX_HISTORY_ENTRIES` (default `50`)
- `RUNTIME_ACTIVE_WINDOW_MS` (default `300000`)
- `RUNTIME_CACHE_TTL_MS` / `OBSERVATION_CACHE_TTL_MS` (default `2000`)
- `RUNTIME_MAX_FILE_CACHE` (default `256`)
- `RUNTIME_STREAM_INTERVAL_MS` / `STREAM_INTERVAL_MS` (default `2000`)

## 2. Struktur `/host/newagy-studio`

### 2.1 Folder Kerja Root Workspace

Direktori non-tersembunyi pada root `/host/newagy-studio` yang dipetakan sebagai folder kerja (`workspaceFolders`):

- `newagy-dash`
- `others`
- `planning`
- `project`
- `scripts`
- `storage`
- `wiki-glosarium`
- `wiki-knowledge`
- `wiki-memory`

Direktori yang dikecualikan dari daftar folder kerja sesuai aturan workspace:

- Seluruh direktori yang diawali titik (`.`), termasuk `.agents`, `.creadentials`, dan `.git`.
- Direktori `trash`.

### 2.2 Definisi Agent di `.agents/agents/`

Setiap agent tersimpan dalam subdirektori `/host/newagy-studio/.agents/agents/<agent-id>/agent.md`. Definisi `coordinator-agent` dibaca dari `IDENTITY.md` dan `AGENTS.md` pada root workspace apabila tidak memiliki direktori terpisah. Struktur file `agent.md` terdiri dari:

1. Frontmatter YAML yang memuat `name`, `description`, `mainAgent`, `subagent`, `tools`, serta metadata hirarki opsional (`tier`, `category`, atau `kategori`).
2. Konten Markdown yang memuat metadata peran, termasuk `nickname` serta deskripsi tugas.

Klasifikasi hirarki (`tier`) ditentukan secara berurutan dari metadata frontmatter eksplisit, pola identitas `id`, hingga fallback `"spesialis"`.

## 3. Struktur `/host/antigravity-cli`

### 3.1 Ringkasan Percakapan pada `conversation_summaries.db`

Database SQLite `/host/antigravity-cli/conversation_summaries.db` dibaca secara read-only melalui `node:sqlite` dengan penyalinan snapshot WAL-safe ke direktori privat `/tmp` (mode `query_only = ON`) serta fallback URI `?mode=ro&immutable=1` apabila snapshot gagal, dilengkapi debounce TTL cache berbasis signature database + WAL serta fallback graceful apabila database tidak tersedia.

Selain fungsi `readConversationSummaries`, modul `src/lib/runtime/conversationSummaryReader.ts` juga menyediakan fungsi read-only `readChildConversationIds` untuk memetakan anak percakapan dari kolom `parent_conversation_id` agar penelusuran pohon delegasi tidak terpotong oleh `RUNTIME_MAX_RECENT_BRAINS`.

Kolom yang dibaca dari tabel `conversation_summaries` (disesuaikan secara dinamis melalui `PRAGMA table_info`):

- `conversation_id` atau `id`
- `status`, `not_fully_idle`, `killed`
- `title`, `preview`
- `parent_conversation_id`, `nesting_depth`, `step_count`
- `workspace_uris`, `agent_name`

### 3.2 Metadata Subagent pada `brain/<conversation-uuid>/.system_generated/subagents/`

Setiap subagent yang dijalankan dalam suatu percakapan memiliki file JSON `<subagent-uuid>.json` dengan struktur field aktual:

- `conversationId` (`string`): identitas percakapan subagent.
- `subagentDescriptor` (`object`): memuat `typeName` (cocok dengan `<agent-id>` pada `.agents/agents/`) serta `role` (deskripsi peran singkat).
- `state` (`string`): status siklus hidup subagent (`SUBAGENT_STATE_ALIVE`, `SUBAGENT_STATE_KILLED`, dan sebagainya).
- `spawnStepIndex` (`number`): indeks langkah saat subagent dibuat.
- `workspaceUris` (`string[]`): daftar URI workspace target.

### 3.3 Transkrip Langkah dan Token pada `brain/<conversation-uuid>/.system_generated/logs/transcript.jsonl`

Setiap baris merupakan objek JSON independen yang mencatat langkah eksekusi percakapan:

- Umum di semua tipe baris: `step_index`, `source` (`SYSTEM`, `MODEL`, dan lainnya), `type` (`SYSTEM_MESSAGE`, `PLANNER_RESPONSE`, `GENERIC`), `status` (`DONE`, `RUNNING`, `ERROR`, `INVALID`, dan lainnya), `created_at` (format ISO-8601 UTC), `thinking` (opsional), dan `error` (opsional).
- Khusus baris bertipe `PLANNER_RESPONSE`: `model`, `input_tokens`, `cache_read_tokens`, `output_tokens`, dan `tool_calls`.

### 3.4 Riwayat Prompt pada `history.jsonl`

File JSONL di `/host/antigravity-cli/history.jsonl` mencatat riwayat interaksi CLI:

- `display` (`string`): teks perintah atau prompt pengguna.
- `timestamp` (`number`): waktu dalam milidetik sejak Unix epoch.
- `workspace` (`string`): path direktori workspace tempat perintah dijalankan.
- `conversationId` (`string`, opsional): identitas percakapan terkait.
- `type` (`string`, opsional): penanda jenis perintah, misalnya `slash_command`.

### 3.5 Metadata Artifact dan Pesan Tertunda

- File `brain/<conversation-uuid>/*.metadata.json` dipindai untuk mendeteksi `requestFeedback` yang masih aktif dalam `activeWindowMs` dan belum memiliki langkah lanjutan.
- Direktori `brain/<conversation-uuid>/.system_generated/messages/undelivered/` dihitung jumlah file non-tersembunyinya untuk metrik `undeliveredCount`.

### 3.6 File Lain dan Batasan Privasi

- Direktori `log/` dan symlink `cli.log` berisi log internal CLI berformat glog dan tidak dibaca oleh backend dashboard.
- File kredensial dan konfigurasi privat (`antigravity-oauth-token`, `installation_id`, `settings.json`, serta direktori `.creadentials/` di workspace) tidak pernah dibaca, dicetak, atau diekspos ke API.
- Teks log, perintah, pemikiran, judul, dan pesan galat disensor terhadap pola kredensial sensitif sebelum dikirim ke klien.

## 4. Kontrak `RuntimeSnapshot` Aktual

Seluruh stempel waktu tampilan pengguna menggunakan Waktu Indonesia Barat (WIB / UTC+7) dengan format `YYYY-MM-DD HH:mm:ss WIB`.

### 4.1 Pemetaan Field Tingkat Atas

| Field `RuntimeSnapshot` | Sumber Data Aktual | Kondisi Jika Tidak Tersedia |
| --- | --- | --- |
| `generatedAt` / `generatedAtWib` | Waktu pembuatan snapshot saat permintaan diproses (ISO-8601 UTC dan WIB) | Selalu terisi |
| `connection` | Pemeriksaan eksistensi direktori `WORKSPACE_MOUNT_PATH` dan `RUNTIME_MOUNT_PATH` serta keberadaan data | `disconnected`, `partial`, atau `empty` disertai pesan faktual |
| `workspaceFolders` | Direktori root non-tersembunyi pada `WORKSPACE_MOUNT_PATH` selain folder yang dikecualikan, diperkaya status Git dan atribusi aktivitas (`workspaceToolEvents` untuk `Agent` vs `Manual User` vs `system`) | Array kosong `[]` |
| `agents` | Gabungan definisi `.agents/agents/*/agent.md` + `IDENTITY.md`/`AGENTS.md` dengan aktivitas `subagents/*.json`, `transcript.jsonl`, dan `conversation_summaries.db` | Array kosong `[]` jika definisi tidak tersedia; status default `"idle"` |
| `telemetry` | Agregasi ringkas jumlah agent, folder workspace, total token (`calculateTotalTokens`), rata-rata progres, dan status koneksi | Field numerik bernilai `null` saat sumber terkait tidak tersedia |
| `tokenUsage` | Agregasi `input_tokens`, `output_tokens`, `cache_read_tokens`, `totalTokens`, `cacheHitRatio`, `modelBreakdown`, serta metadata sesi aktif (`activeSessionId`, `activeSessionTitle`, `activeConversationCount`) dari penelusuran penuh pohon percakapan `PLANNER_RESPONSE` | `available: false`, `series: []`, `cacheHitRatio: null`, `modelBreakdown: []`, `activeSessionId: null`, `activeSessionTitle: null`, `activeConversationCount: 0` |
| `progress` | Rasio langkah berstatus `DONE` terhadap total langkah pada `transcript.jsonl` per sesi terbaru | `available: false`, `items: []` |
| `logs` | Ringkasan kejadian terstruktur (`step_index`, `source`, `type`, `status`, `model`, `tool_calls`, `error`, `agentId`, `agentName`, `conversationId`, `sessionLabel`) dari `transcript.jsonl` terbaru | `available: false`, `entries: []` |
| `history` | Entri terbaru dari `/host/antigravity-cli/history.jsonl` | `available: false`, `entries: []` |
| `activeChecklist` | Pemanggilan tool `update_steps` terbaru pada transkrip sesi terbaru | `null` |
| `activeTaskTitle` | Judul sesi utama dari `conversation_summaries.db` atau fallback `history.jsonl` non-slash-command | `null` |
| `delegationTree` | Pohon relasi parent-child percakapan dari `conversation_summaries.db`, `subagents/*.json`, dan latensi transkrip | Array kosong `[]` |
| `pendingFeedback` | Deteksi `ask_question` atau `*.metadata.json` (`requestFeedback: true`) pada sesi aktif dalam `activeWindowMs` yang belum memiliki langkah lanjutan dan tidak berstatus `killed`/`ERROR`/`INVALID` | `{ active: false, reason: null, updatedAtWib: null }` |

### 4.2 Catatan Kontrak Field Khusus

- **`RuntimeAgent.lastActiveAtWib`** (`string | null`): representasi WIB dari `RuntimeAgent.lastActiveAt`. Bernilai `null` apabila `lastActiveAt` bernilai `null`, dan berisi string format WIB apabila `lastActiveAt` valid.
- **`RuntimeAgent.fullError`** (`string | null`): hanya terisi apabila `healthState === "error"` pada sesi pemenang dan tidak diwariskan dari sesi lama ke sesi aktif.
- **`ModelTokenBreakdown.cacheHitRatio`** (`number | null`): persentase cache hit per model LLM dengan pembulatan satu desimal melalui `calculateCacheHitRatio` di `src/lib/runtime/tokenMetrics.ts` (`Math.round((cacheReadTokens / (inputTokens + cacheReadTokens)) * 1000) / 10`). Bernilai `null` apabila total `inputTokens + cacheReadTokens <= 0`.
- **`TokenUsagePoint` dan `totalTokens`**: dihitung secara konsisten melalui `calculateTotalTokens` (`inputTokens + cacheReadTokens + outputTokens`), dilengkapi `parentConversationId`, `agentId`, serta penanda `activeSession` yang hanya bernilai `true` bagi percakapan dalam pohon `activeSessionId` aktif (Zero Dummy Policy). Label `model` yang kosong mewarisi model valid terakhir pada transkrip yang sama atau sibling satu sesi sebelum fallback ke `"unknown-model"`.
- **`LogEntry`**: menyertakan `agentId`, `agentName`, `conversationId`, `sessionLabel`, serta `message` hasil `buildStructuredLogMessage` yang memuat ringkasan `tool_calls` dan pesan galat tersensor aman via `redactSensitiveText`.
- **`workspaceActivities` (`readWorkspaceActivities`)**: melakukan cross-check atribusi `Agent` terhadap `workspaceToolEvents` (`write_file`, `edit_file`, `replace_file_content`, `write_to_file`, `generate_image`, `run_command`). Aktivitas baca saja tanpa tool call penulisan atau eksekusi pada folder terkait tidak diklaim sebagai `Agent`, sehingga perubahan disk atau status `git.isDirty` tetap diatribusikan ke `Pengguna (Manual)` (dalam jendela perubahan) atau `system`.
- **`HistoryEntry.updatedAt`** (`string | null`): stempel waktu ISO-8601 UTC dari `history.jsonl`. Bernilai `null` apabila field `timestamp` kosong atau tidak valid, dengan pasangan `HistoryEntry.updatedAtWib` bernilai `"-"`.
- **Endpoint HTTP & SSE**:
  - `GET /api/runtime`: mengembalikan JSON `RuntimeSnapshot` (status `200`) dengan header `Cache-Control: no-store, no-cache, must-revalidate`, atau JSON galat aman `{ error: string }` dengan status `500` bila terjadi kegagalan internal.
  - `GET /api/runtime/stream`: menggunakan broadcaster terpusat `src/lib/runtime/runtimeStreamBroadcaster.ts` dengan satu loop berkala (`streamIntervalMs` = `2000` ms) saat ada minimal 1 klien aktif, batas `20` koneksi simultan (HTTP `429` dengan `Retry-After: 5`), directive `retry: 3000`, heartbeat `: keepalive` setiap `15000` ms, coalescing `inFlight` dan `pendingPush`, pengecekan `desiredSize` untuk membersihkan subscriber lambat atau tertutup, serta `fs.watch` read-only ber-debounce (`~150` ms) pada workspace, definisi agent, direktori runtime, dan `brain/` (dengan fallback non-rekursif). Seluruh interval dan watcher dihentikan otomatis saat jumlah klien kembali ke `0`.
