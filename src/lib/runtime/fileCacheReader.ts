import { open, readdir, readFile, stat } from "node:fs/promises";
import path from "node:path";
import { mapWithConcurrency } from "./asyncHelpers";
import { directoryExists, isRealPathInsideRoot } from "./format";
import { STAT_CONCURRENCY_LIMIT, type BrainDirEntry } from "./runtimeReaderTypes";

const MAX_JSONL_TAIL_BYTES = 2 * 1024 * 1024;

interface CachedParsedFile<T> {
  mtimeMs: number;
  size: number;
  value: T;
}

const parsedFileCache = new Map<string, CachedParsedFile<unknown>>();

/**
 * Memeriksa apakah sebuah nilai bertipe angka yang valid dan bernilai hingga.
 */
export function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

/**
 * Memeriksa apakah suatu nilai merupakan plain object yang valid dan bukan null maupun array.
 */
export function isPlainObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

/**
 * Memparsing teks JSONL menjadi array objek dengan mengabaikan baris kosong, rusak, atau bukan plain object.
 */
export function parseJsonLines<T>(rawContent: string): T[] {
  const results: T[] = [];
  for (const line of rawContent.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    try {
      const parsed = JSON.parse(trimmed) as unknown;
      if (isPlainObject(parsed)) {
        results.push(parsed as T);
      }
    } catch {
      continue;
    }
  }
  return results;
}

/**
 * Memparsing teks JSON menjadi plain object tunggal dengan mengembalikan null apabila konten tidak valid.
 */
export function parseJsonObject<T>(rawContent: string): T | null {
  try {
    const parsed = JSON.parse(rawContent) as unknown;
    return isPlainObject(parsed) ? (parsed as T) : null;
  } catch {
    return null;
  }
}

/**
 * Memvalidasi bahwa satu segmen path aman dan tidak mengandung karakter traversal direktori.
 */
export function isSafePathSegment(segment: string): boolean {
  return segment !== "." && segment !== ".." && /^[A-Za-z0-9._-]+$/.test(segment);
}

/**
 * Memastikan path target berada di dalam direktori root yang diizinkan setelah resolusi absolut.
 */
export function isPathInsideRoot(rootPath: string, targetPath: string): boolean {
  const resolvedRoot = path.resolve(rootPath);
  const resolvedTarget = path.resolve(targetPath);
  return resolvedTarget.startsWith(resolvedRoot + path.sep);
}

/**
 * Menyimpan entri ke dalam Map dengan kebijakan eviksi LRU saat jumlah entri mencapai batas maksimum.
 */
export function setLruMapEntry<K, V>(
  map: Map<K, V>,
  key: K,
  value: V,
  maxEntries: number,
): void {
  if (maxEntries <= 0) return;
  if (map.has(key)) map.delete(key);
  while (map.size >= maxEntries) {
    const oldestKey = map.keys().next().value;
    if (oldestKey === undefined) break;
    map.delete(oldestKey);
  }
  map.set(key, value);
}

/**
 * Membaca bagian akhir file teks berukuran besar dengan penanganan partial read secara tuntas dan membuang baris pertama terpotong.
 */
export async function readFileTailUtf8(
  filePath: string,
  fileSize: number,
  maxBytes: number,
): Promise<string | null> {
  if (fileSize <= maxBytes) {
    return readFile(filePath, "utf8").catch(() => null);
  }
  let handle: Awaited<ReturnType<typeof open>> | null = null;
  try {
    handle = await open(filePath, "r");
    const startOffset = Math.max(0, fileSize - maxBytes);
    const bytesToRead = fileSize - startOffset;
    const buffer = Buffer.allocUnsafe(bytesToRead);
    let totalRead = 0;
    while (totalRead < bytesToRead) {
      const { bytesRead } = await handle.read(
        buffer,
        totalRead,
        bytesToRead - totalRead,
        startOffset + totalRead,
      );
      if (bytesRead === 0) break;
      totalRead += bytesRead;
    }
    let text = buffer.subarray(0, totalRead).toString("utf8");
    if (startOffset > 0) {
      const firstNewline = text.indexOf("\n");
      text = firstNewline >= 0 ? text.slice(firstNewline + 1) : "";
    }
    return text;
  } catch {
    return null;
  } finally {
    await handle?.close().catch(() => undefined);
  }
}

/**
 * Menyimpan hasil parsing file ke cache memori menggunakan kebijakan eviksi LRU sesuai batas maksimum entri.
 */
function saveParsedFileCache<T>(
  filePath: string,
  mtimeMs: number,
  size: number,
  value: T,
  maxFileCache: number,
): void {
  setLruMapEntry(parsedFileCache, filePath, { mtimeMs, size, value }, maxFileCache);
}

/**
 * Membaca dan memparsing file dengan cache LRU berbasis mtimeMs dan ukuran file serta membersihkan entri apabila file hilang.
 */
export async function readCachedParsedFile<T>(
  filePath: string,
  parser: (rawContent: string) => T | null,
  maxFileCache: number,
): Promise<{ mtimeMs: number; value: T } | null> {
  const info = await stat(filePath).catch(() => null);
  if (!info) {
    parsedFileCache.delete(filePath);
    return null;
  }

  const cached = parsedFileCache.get(filePath);
  if (cached && cached.mtimeMs === info.mtimeMs && cached.size === info.size) {
    parsedFileCache.delete(filePath);
    parsedFileCache.set(filePath, cached);
    return { mtimeMs: cached.mtimeMs, value: cached.value as T };
  }

  const raw = filePath.endsWith(".jsonl")
    ? await readFileTailUtf8(filePath, info.size, MAX_JSONL_TAIL_BYTES)
    : await readFile(filePath, "utf8").catch(() => null);
  if (raw === null) {
    parsedFileCache.delete(filePath);
    return null;
  }

  const parsed = parser(raw);
  if (parsed === null) {
    parsedFileCache.delete(filePath);
    return null;
  }

  saveParsedFileCache(filePath, info.mtimeMs, info.size, parsed, maxFileCache);
  return { mtimeMs: info.mtimeMs, value: parsed };
}

/**
 * Mengambil metadata waktu modifikasi terbaru dan keberadaan direktori subagent untuk satu direktori percakapan.
 */
export async function statBrainDirMetadata(
  dirPath: string,
  id: string,
): Promise<{ id: string; mtimeMs: number; hasSubagents: boolean } | null> {
  const transcriptPath = path.join(dirPath, ".system_generated", "logs", "transcript.jsonl");
  const subagentsDir = path.join(dirPath, ".system_generated", "subagents");
  const [transcriptInfo, subagentsInfo] = await Promise.all([
    stat(transcriptPath).catch(() => null),
    stat(subagentsDir).catch(() => null),
  ]);
  const info = transcriptInfo ?? (await stat(dirPath).catch(() => null));
  if (!info) return null;
  return {
    id,
    mtimeMs: Math.max(info.mtimeMs, subagentsInfo?.mtimeMs ?? 0),
    hasSubagents: Boolean(subagentsInfo?.isDirectory()),
  };
}

/**
 * Mengambil daftar direktori percakapan terbaru pada brain/ sambil menjaga sesi induk agar tidak tergeser subagent.
 */
export async function listRecentBrainDirs(
  brainRoot: string,
  maxRecentBrains: number,
): Promise<BrainDirEntry[]> {
  if (!(await directoryExists(brainRoot))) return [];
  try {
    const entries = await readdir(brainRoot, { withFileTypes: true });
    const dirs = entries.filter((entry) => entry.isDirectory() && !entry.name.startsWith("."));
    const withStats = await mapWithConcurrency(dirs, STAT_CONCURRENCY_LIMIT, (entry) =>
      statBrainDirMetadata(path.join(brainRoot, entry.name), entry.name),
    );

    const valid = withStats
      .filter((item): item is { id: string; mtimeMs: number; hasSubagents: boolean } => item !== null)
      .sort((a, b) => b.mtimeMs - a.mtimeMs);

    const parentDirs = valid.filter((item) => item.hasSubagents).slice(0, maxRecentBrains);
    const otherDirs = valid.filter((item) => !item.hasSubagents).slice(0, maxRecentBrains);

    return [...parentDirs, ...otherDirs]
      .sort((a, b) => b.mtimeMs - a.mtimeMs)
      .map(({ id, mtimeMs }) => ({ id, mtimeMs }));
  } catch {
    return [];
  }
}

/**
 * Menghitung jumlah file pesan yang belum terkirim pada direktori messages/undelivered suatu percakapan dengan validasi path aman.
 */
export async function countUndeliveredMessages(
  brainRoot: string,
  conversationId: string,
): Promise<number> {
  if (!isSafePathSegment(conversationId)) return 0;
  const undeliveredDir = path.join(
    brainRoot,
    conversationId,
    ".system_generated",
    "messages",
    "undelivered",
  );
  if (!isPathInsideRoot(brainRoot, undeliveredDir)) return 0;
  if (!(await directoryExists(undeliveredDir))) return 0;
  if (!(await isRealPathInsideRoot(brainRoot, undeliveredDir))) return 0;
  try {
    const entries = await readdir(undeliveredDir);
    return entries.filter((name) => !name.startsWith(".")).length;
  } catch {
    return 0;
  }
}
