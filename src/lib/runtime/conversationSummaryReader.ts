import { rmSync } from "node:fs";
import { chmod, copyFile, mkdir, mkdtemp, stat } from "node:fs/promises";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";
import { getRuntimeConfig } from "./runtimeConfig";
import { toOptionalString } from "./runtimeTranscriptHelpers";

/**
 * Mendefinisikan kontrak data ringkasan satu percakapan dari tabel conversation_summaries.
 */
export interface ConversationSummaryRecord {
  conversationId: string;
  status: string | null;
  notFullyIdle: boolean;
  killed: boolean;
  title: string | null;
  preview: string | null;
  parentConversationId: string | null;
  nestingDepth: number;
  stepCount: number | null;
  workspaceUris: string[];
  agentName: string | null;
}

interface SqliteStatementLike {
  all(...params: unknown[]): Record<string, unknown>[];
}

interface SqliteDatabaseLike {
  prepare(sql: string): SqliteStatementLike;
  exec?(sql: string): void;
  close(): void;
}

type DatabaseSyncConstructor = new (
  location: string,
  options?: { readOnly?: boolean },
) => SqliteDatabaseLike;

interface SummaryCacheEntry<T> {
  idsKey: string;
  fileSignature: string;
  expiresAt: number;
  isFallback: boolean;
  records: T;
}

interface DbFileInspection {
  signature: string;
  dbSize: number;
  walSize: number;
  hasWal: boolean;
}

interface SnapshotHandle {
  fileSignature: string;
  dirPath: string;
  dbPath: string;
  inUse: number;
  retired: boolean;
}

const OPTIONAL_COLUMNS = [
  "status",
  "not_fully_idle",
  "killed",
  "title",
  "preview",
  "parent_conversation_id",
  "nesting_depth",
  "step_count",
  "workspace_uris",
  "agent_name",
] as const;

const SQLITE_IN_CHUNK_SIZE = 500;
const MAX_SNAPSHOT_BYTES = 128 * 1024 * 1024;
const MAX_SNAPSHOT_RETRIES = 2;
const FALLBACK_CACHE_TTL_MS = 1000;
const SNAPSHOT_TEMP_PREFIX = path.join(os.tmpdir(), "agy-visual-office-sqlite-");

const summaryCache = new Map<string, SummaryCacheEntry<Map<string, ConversationSummaryRecord>>>();
const childIdsCache = new Map<string, SummaryCacheEntry<Map<string, string[]>>>();
const activeSnapshots = new Map<string, SnapshotHandle>();
const snapshotInFlight = new Map<string, Promise<SnapshotHandle | null>>();

let cachedDatabaseSyncCtor: DatabaseSyncConstructor | null | undefined;
let snapshotSequence = 0;
let snapshotRootDir: string | null = null;
let snapshotRootInitPromise: Promise<string | null> | null = null;
let exitCleanupRegistered = false;

/**
 * Memecah array menjadi beberapa bagian berukuran maksimum tertentu secara berurutan.
 */
function chunkArray<T>(items: T[], size: number): T[][] {
  if (items.length === 0) return [];
  const safeSize = Math.max(1, Math.floor(size));
  const chunks: T[][] = [];
  for (let index = 0; index < items.length; index += safeSize) {
    chunks.push(items.slice(index, index + safeSize));
  }
  return chunks;
}

/**
 * Memuat konstruktor DatabaseSync dari modul bawaan node:sqlite dengan prioritas process.getBuiltinModule dan fallback createRequire.
 */
function loadDatabaseSync(): DatabaseSyncConstructor | null {
  if (cachedDatabaseSyncCtor !== undefined) return cachedDatabaseSyncCtor;
  const moduleName = "node:sqlite";
  try {
    const runtimeProcess = process as NodeJS.Process & {
      getBuiltinModule?: (id: string) => unknown;
    };
    const sqliteMod =
      typeof runtimeProcess.getBuiltinModule === "function"
        ? (runtimeProcess.getBuiltinModule(moduleName) as
            | { DatabaseSync?: DatabaseSyncConstructor }
            | undefined)
        : (createRequire(import.meta.url)(moduleName) as
            | { DatabaseSync?: DatabaseSyncConstructor }
            | undefined);
    cachedDatabaseSyncCtor =
      typeof sqliteMod?.DatabaseSync === "function" ? sqliteMod.DatabaseSync : null;
  } catch {
    cachedDatabaseSyncCtor = null;
  }
  return cachedDatabaseSyncCtor;
}

/**
 * Membangun URI file SQLite mode read-only dengan opsi fallback immutable untuk pembacaan darurat tanpa file -shm.
 */
function buildReadOnlySqliteUri(dbPath: string, immutableFallback = false): string {
  const normalized = path.resolve(dbPath).replace(/\\/g, "/");
  const encoded = normalized
    .split("/")
    .map((segment) => encodeURIComponent(segment))
    .join("/");
  return immutableFallback ? `file:${encoded}?mode=ro&immutable=1` : `file:${encoded}?mode=ro`;
}

/**
 * Menghapus direktori snapshot sementara yang berada di bawah direktori root non-deterministik pada /tmp secara aman.
 */
function removeSnapshotDirSafe(targetDir: string, rootDir: string | null = snapshotRootDir): void {
  if (!rootDir) return;
  const resolvedRoot = path.resolve(rootDir);
  const resolvedTarget = path.resolve(targetDir);
  if (resolvedTarget !== resolvedRoot && !resolvedTarget.startsWith(resolvedRoot + path.sep)) {
    return;
  }
  try {
    rmSync(resolvedTarget, { recursive: true, force: true });
  } catch {
    // Mengabaikan kegagalan pembersihan file sementara pada /tmp.
  }
}

/**
 * Membersihkan seluruh handle snapshot aktif beserta direktori sementara root pada /tmp.
 */
function cleanupAllSnapshots(): void {
  activeSnapshots.clear();
  const rootToRemove = snapshotRootDir;
  snapshotRootDir = null;
  if (rootToRemove) {
    removeSnapshotDirSafe(rootToRemove, rootToRemove);
  }
}

/**
 * Mendaftarkan pembersihan direktori snapshot proses ini pada peristiwa exit, SIGINT, dan SIGTERM Node.js.
 */
function registerExitCleanup(): void {
  if (exitCleanupRegistered) return;
  exitCleanupRegistered = true;

  process.once("exit", () => {
    cleanupAllSnapshots();
  });

  const handleSignal = (signal: NodeJS.Signals): void => {
    cleanupAllSnapshots();
    if (process.listenerCount(signal) === 0) {
      process.kill(process.pid, signal);
    }
  };

  process.once("SIGINT", () => handleSignal("SIGINT"));
  process.once("SIGTERM", () => handleSignal("SIGTERM"));
}

/**
 * Membuat atau mengambil direktori akar snapshot privat non-deterministik dengan mkdtemp dan izin akses 0o700.
 */
async function ensureSnapshotRootDir(): Promise<string | null> {
  registerExitCleanup();
  if (snapshotRootDir) {
    const exists = await stat(snapshotRootDir)
      .then((info) => info.isDirectory())
      .catch(() => false);
    if (exists) return snapshotRootDir;
    snapshotRootDir = null;
  }

  if (!snapshotRootInitPromise) {
    snapshotRootInitPromise = mkdtemp(SNAPSHOT_TEMP_PREFIX)
      .then(async (createdDir) => {
        await chmod(createdDir, 0o700).catch(() => undefined);
        snapshotRootDir = createdDir;
        return createdDir;
      })
      .catch(() => null)
      .finally(() => {
        snapshotRootInitPromise = null;
      });
  }

  return snapshotRootInitPromise;
}

/**
 * Mengonversi nilai mentah SQLite menjadi boolean secara ketat.
 */
function toBooleanFlag(value: unknown): boolean {
  if (typeof value === "boolean") return value;
  if (typeof value === "number") return value !== 0;
  if (typeof value === "string") return value === "1" || value.toLowerCase() === "true";
  return false;
}

/**
 * Mengonversi nilai mentah SQLite menjadi angka hingga atau null apabila tidak valid.
 */
function toOptionalNumber(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim().length > 0) {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

/**
 * Memparsing kolom workspace_uris dari teks JSON array atau daftar dipisahkan koma menjadi array string.
 */
function parseWorkspaceUris(value: unknown): string[] {
  if (Array.isArray(value)) {
    return value.filter((item): item is string => typeof item === "string" && item.trim().length > 0);
  }
  if (typeof value !== "string" || value.trim().length === 0) return [];
  const trimmed = value.trim();
  if (trimmed.startsWith("[")) {
    try {
      const parsed = JSON.parse(trimmed) as unknown;
      if (Array.isArray(parsed)) {
        return parsed.filter((item): item is string => typeof item === "string" && item.trim().length > 0);
      }
    } catch {
      return [];
    }
  }
  return trimmed
    .split(",")
    .map((item) => item.trim())
    .filter((item) => item.length > 0);
}

/**
 * Mendeteksi nama kolom identitas dan kolom opsional yang tersedia pada tabel conversation_summaries.
 */
function resolveSummaryColumns(db: SqliteDatabaseLike): { idColumn: string; selectColumns: string[] } | null {
  const rows = db.prepare("PRAGMA table_info(conversation_summaries)").all();
  if (rows.length === 0) return null;

  const available = new Set<string>();
  for (const row of rows) {
    if (typeof row.name === "string" && row.name.length > 0) {
      available.add(row.name);
    }
  }

  const idColumn = available.has("conversation_id")
    ? "conversation_id"
    : available.has("id")
      ? "id"
      : null;
  if (!idColumn) return null;

  const selectColumns: string[] = [idColumn];
  for (const col of OPTIONAL_COLUMNS) {
    if (available.has(col)) selectColumns.push(col);
  }
  return { idColumn, selectColumns };
}

/**
 * Membaca metadata ukuran dan stempel waktu file database utama beserta file WAL pendamping.
 */
async function inspectDbFiles(dbPath: string): Promise<DbFileInspection | null> {
  const [dbInfo, walInfo] = await Promise.all([
    stat(dbPath).catch(() => null),
    stat(`${dbPath}-wal`).catch(() => null),
  ]);
  if (!dbInfo) return null;
  const walPart = walInfo ? `${walInfo.mtimeMs}:${walInfo.size}` : "no-wal";
  return {
    signature: `${dbInfo.mtimeMs}:${dbInfo.size}:${walPart}`,
    dbSize: dbInfo.size,
    walSize: walInfo ? walInfo.size : 0,
    hasWal: Boolean(walInfo),
  };
}

/**
 * Menghitung tanda tangan versi file database dan file WAL pendamping secara terpisah dari daftar ID.
 */
async function computeFileSignature(dbPath: string): Promise<string | null> {
  const meta = await inspectDbFiles(dbPath);
  return meta ? meta.signature : null;
}

/**
 * Mengonversi satu baris hasil query SQLite menjadi struktur ConversationSummaryRecord.
 */
function mapSummaryRow(row: Record<string, unknown>, idColumn: string): ConversationSummaryRecord | null {
  const conversationId = toOptionalString(row[idColumn]);
  if (!conversationId) return null;

  return {
    conversationId,
    status: toOptionalString(row.status),
    notFullyIdle: toBooleanFlag(row.not_fully_idle),
    killed: toBooleanFlag(row.killed),
    title: toOptionalString(row.title),
    preview: toOptionalString(row.preview),
    parentConversationId: toOptionalString(row.parent_conversation_id),
    nestingDepth: toOptionalNumber(row.nesting_depth) ?? 0,
    stepCount: toOptionalNumber(row.step_count),
    workspaceUris: parseWorkspaceUris(row.workspace_uris),
    agentName: toOptionalString(row.agent_name),
  };
}

/**
 * Menjalankan penyalinan snapshot WAL-safe ke direktori privat /tmp dengan verifikasi tanda tangan sebelum dan sesudah salin.
 */
async function createWalSafeSnapshot(dbPath: string): Promise<SnapshotHandle | null> {
  const rootDir = await ensureSnapshotRootDir();
  if (!rootDir) return null;

  for (let attempt = 0; attempt <= MAX_SNAPSHOT_RETRIES; attempt += 1) {
    const beforeMeta = await inspectDbFiles(dbPath);
    if (!beforeMeta) return null;
    if (beforeMeta.dbSize + beforeMeta.walSize > MAX_SNAPSHOT_BYTES) return null;

    const dirPath = path.join(rootDir, `snap-${++snapshotSequence}`);
    const snapshotDbPath = path.join(dirPath, "conversation_summaries.db");
    let committed = false;

    try {
      await mkdir(dirPath, { recursive: true, mode: 0o700 });
      await copyFile(dbPath, snapshotDbPath);

      try {
        await copyFile(`${dbPath}-wal`, `${snapshotDbPath}-wal`);
      } catch (err) {
        const code = (err as NodeJS.ErrnoException | null)?.code;
        if (code !== "ENOENT") throw err;
      }

      const afterSig = await computeFileSignature(dbPath);
      if (afterSig === beforeMeta.signature) {
        committed = true;
        return {
          fileSignature: afterSig,
          dirPath,
          dbPath: snapshotDbPath,
          inUse: 0,
          retired: false,
        };
      }
    } catch {
      return null;
    } finally {
      if (!committed) removeSnapshotDirSafe(dirPath, rootDir);
    }
  }

  return null;
}

/**
 * Mengambil atau membuat snapshot WAL-safe dengan mekanisme single-flight per path database dan rotasi snapshot lama.
 */
async function acquireSnapshot(
  dbPath: string,
  expectedFileSignature: string,
): Promise<SnapshotHandle | null> {
  const existing = activeSnapshots.get(dbPath);
  if (existing && !existing.retired && existing.fileSignature === expectedFileSignature) {
    existing.inUse += 1;
    return existing;
  }

  let pending = snapshotInFlight.get(dbPath);
  if (!pending) {
    pending = createWalSafeSnapshot(dbPath)
      .then((fresh) => {
        if (!fresh) return null;
        const previous = activeSnapshots.get(dbPath);
        activeSnapshots.set(dbPath, fresh);
        if (previous && previous !== fresh) {
          previous.retired = true;
          if (previous.inUse <= 0) removeSnapshotDirSafe(previous.dirPath);
        }
        return fresh;
      })
      .finally(() => {
        snapshotInFlight.delete(dbPath);
      });
    snapshotInFlight.set(dbPath, pending);
  }

  const resolved = await pending;
  if (!resolved) return null;
  resolved.inUse += 1;
  return resolved;
}

/**
 * Melepaskan referensi pembacaan pada handle snapshot dan menghapus file sementara apabila snapshot telah dirotasi.
 */
function releaseSnapshot(handle: SnapshotHandle | null): void {
  if (!handle) return;
  handle.inUse = Math.max(0, handle.inUse - 1);
  if (handle.retired && handle.inUse === 0) {
    removeSnapshotDirSafe(handle.dirPath);
  }
}

/**
 * Mengeksekusi query SELECT terpecah pada tabel conversation_summaries dari koneksi SQLite yang terbuka.
 */
function executeSummarySelect(
  db: SqliteDatabaseLike,
  uniqueIds: string[],
): Map<string, ConversationSummaryRecord> {
  const schema = resolveSummaryColumns(db);
  if (!schema) return new Map();

  const records = new Map<string, ConversationSummaryRecord>();
  for (const chunk of chunkArray(uniqueIds, SQLITE_IN_CHUNK_SIZE)) {
    const placeholders = chunk.map(() => "?").join(", ");
    const sql = `SELECT ${schema.selectColumns.join(", ")} FROM conversation_summaries WHERE ${schema.idColumn} IN (${placeholders})`;
    const rows = db.prepare(sql).all(...chunk);

    for (const row of rows) {
      const mapped = mapSummaryRow(row, schema.idColumn);
      if (mapped) records.set(mapped.conversationId, mapped);
    }
  }
  return records;
}

/**
 * Mengeksekusi query SELECT untuk memetakan daftar anak percakapan dari kolom parent_conversation_id.
 */
function executeChildIdsSelect(
  db: SqliteDatabaseLike,
  uniqueParentIds: string[],
): Map<string, string[]> {
  const schema = resolveSummaryColumns(db);
  if (!schema || !schema.selectColumns.includes("parent_conversation_id")) {
    return new Map();
  }

  const childrenByParent = new Map<string, string[]>();
  const seenPairs = new Set<string>();

  for (const chunk of chunkArray(uniqueParentIds, SQLITE_IN_CHUNK_SIZE)) {
    const placeholders = chunk.map(() => "?").join(", ");
    const sql = `SELECT ${schema.idColumn} AS child_id, parent_conversation_id AS parent_id FROM conversation_summaries WHERE parent_conversation_id IN (${placeholders})`;
    const rows = db.prepare(sql).all(...chunk);

    for (const row of rows) {
      const childId = toOptionalString(row.child_id);
      const parentId = toOptionalString(row.parent_id);
      if (!childId || !parentId || childId === parentId) continue;
      const pairKey = `${parentId}::${childId}`;
      if (seenPairs.has(pairKey)) continue;
      seenPairs.add(pairKey);

      const list = childrenByParent.get(parentId) ?? [];
      list.push(childId);
      childrenByParent.set(parentId, list);
    }
  }

  return childrenByParent;
}

/**
 * Membuka file snapshot lokal dalam mode query_only untuk menjalankan fungsi pembacaan tanpa menyentuh file sumber.
 */
function runSnapshotQuery<T>(
  DatabaseSync: DatabaseSyncConstructor,
  snapshotDbPath: string,
  queryFn: (db: SqliteDatabaseLike) => T,
): T | null {
  let db: SqliteDatabaseLike | null = null;
  try {
    db = new DatabaseSync(snapshotDbPath, { readOnly: false });
    if (typeof db.exec === "function") {
      db.exec("PRAGMA query_only = ON");
    } else {
      db.prepare("PRAGMA query_only = ON").all();
    }
    return queryFn(db);
  } catch {
    return null;
  } finally {
    try {
      db?.close();
    } catch {
      // Mengabaikan kesalahan penutupan koneksi snapshot database.
    }
  }
}

/**
 * Menjalankan pembacaan darurat langsung ke database sumber dengan URI immutable apabila pembuatan snapshot gagal.
 */
function runImmutableFallbackQuery<T>(
  DatabaseSync: DatabaseSyncConstructor,
  dbPath: string,
  queryFn: (db: SqliteDatabaseLike) => T,
): T | null {
  let db: SqliteDatabaseLike | null = null;
  try {
    db = new DatabaseSync(buildReadOnlySqliteUri(dbPath, true), { readOnly: true });
    return queryFn(db);
  } catch {
    return null;
  } finally {
    try {
      db?.close();
    } catch {
      // Mengabaikan kesalahan penutupan koneksi fallback immutable.
    }
  }
}

/**
 * Menjalankan query SQLite ter-cache berbasis snapshot WAL-safe dan fallback immutable untuk sekumpulan ID percakapan.
 */
async function readCachedSqliteByIds<T>(
  runtimePath: string,
  inputIds: string[],
  cache: Map<string, SummaryCacheEntry<T>>,
  queryFn: (db: SqliteDatabaseLike, uniqueIds: string[]) => T,
  createEmpty: () => T,
): Promise<T> {
  const uniqueIds = Array.from(new Set(inputIds.map((id) => id.trim()).filter((id) => id.length > 0))).sort();
  if (uniqueIds.length === 0) return createEmpty();

  const DatabaseSync = loadDatabaseSync();
  if (!DatabaseSync) return createEmpty();

  const dbPath = path.join(runtimePath, "conversation_summaries.db");
  const idsKey = uniqueIds.join(",");
  const nowMs = Date.now();
  const { cacheTtlMs } = getRuntimeConfig();

  const cached = cache.get(dbPath);
  if (cached && cached.idsKey === idsKey && nowMs < cached.expiresAt) {
    return cached.records;
  }

  const fileSignature = await computeFileSignature(dbPath);
  if (!fileSignature) {
    cache.delete(dbPath);
    return createEmpty();
  }

  if (
    cached &&
    !cached.isFallback &&
    cached.fileSignature === fileSignature &&
    cached.idsKey === idsKey
  ) {
    cached.expiresAt = nowMs + cacheTtlMs;
    return cached.records;
  }

  let snapshot: SnapshotHandle | null = null;
  let records: T | null = null;
  try {
    snapshot = await acquireSnapshot(dbPath, fileSignature);
    if (snapshot) {
      records = runSnapshotQuery(DatabaseSync, snapshot.dbPath, (db) => queryFn(db, uniqueIds));
    }
  } finally {
    releaseSnapshot(snapshot);
  }

  const usedFallback = records === null;
  const finalRecords =
    records ?? runImmutableFallbackQuery(DatabaseSync, dbPath, (db) => queryFn(db, uniqueIds));
  if (!finalRecords) return createEmpty();

  const ttlMs = usedFallback ? Math.min(cacheTtlMs, FALLBACK_CACHE_TTL_MS) : cacheTtlMs;
  cache.set(dbPath, {
    idsKey,
    fileSignature: snapshot?.fileSignature ?? fileSignature,
    expiresAt: Date.now() + ttlMs,
    isFallback: usedFallback,
    records: finalRecords,
  });
  return finalRecords;
}

/**
 * Membaca ringkasan percakapan dari conversation_summaries.db melalui snapshot WAL-safe dengan debounce TTL dan fallback immutable.
 */
export async function readConversationSummaries(
  runtimePath: string,
  conversationIds: string[],
): Promise<Map<string, ConversationSummaryRecord>> {
  return readCachedSqliteByIds(
    runtimePath,
    conversationIds,
    summaryCache,
    executeSummarySelect,
    () => new Map<string, ConversationSummaryRecord>(),
  );
}

/**
 * Membaca daftar ID anak percakapan berdasarkan parent_conversation_id dari conversation_summaries.db secara read-only.
 */
export async function readChildConversationIds(
  runtimePath: string,
  parentIds: string[],
): Promise<Map<string, string[]>> {
  return readCachedSqliteByIds(
    runtimePath,
    parentIds,
    childIdsCache,
    executeChildIdsSelect,
    () => new Map<string, string[]>(),
  );
}
