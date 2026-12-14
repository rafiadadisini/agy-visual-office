import { open, readdir, readFile, stat } from "node:fs/promises";
import path from "node:path";
import { mapWithConcurrency } from "./asyncHelpers";
import {
  readChildConversationIds,
  readConversationSummaries,
  type ConversationSummaryRecord,
} from "./conversationSummaryReader";
import {
  directoryExists,
  formatWibTimestamp,
  isRealPathInsideRoot,
  toIsoTimestamp,
} from "./format";
import { getRuntimeConfig, type RuntimeConfig } from "./runtimeConfig";
import {
  buildStructuredLogMessage,
  computeAvgStepLatencyMs,
  extractFullError,
  extractLastThinking,
  extractLatestChecklist,
  extractLatestInteraction,
  extractPendingAskQuestion,
  extractWorkspaceToolEvents,
  normalizeModelName,
  redactSensitiveText,
  resolveLogLevel,
  resolveTranscriptActivity,
  toEpochMs,
  toOptionalString,
  type RawTranscriptLine,
  type WorkspaceToolEvent,
} from "./runtimeTranscriptHelpers";
import { calculateTotalTokens } from "./tokenMetrics";
import type {
  ActiveChecklist,
  AgentActivityKind,
  AgentHealthState,
  AgentInteraction,
  DelegationTreeNode,
  HistoryEntry,
  LogEntry,
  PendingFeedbackState,
  ProgressItem,
  RuntimeEphemeralSubagent,
  TokenUsagePoint,
} from "./types";

const SUBAGENT_RECENT_WINDOW_MS = 60_000;
const SUBAGENT_MID_TASK_WINDOW_MS = 180_000;
const SUBAGENT_GENERIC_TRANSITION_WINDOW_MS = 15_000;
const PENGAWAS_CYCLE_WINDOW_MS = 1_800_000;
const MAX_FEEDBACK_SCAN_BRAINS = 6;
const MAX_DELEGATION_TREE_NODES = 40;
const MAX_WAITING_ACTIVITY_CHARS = 80;
const STAT_CONCURRENCY_LIMIT = 8;
const MAX_JSONL_TAIL_BYTES = 2 * 1024 * 1024;
const MAX_OBSERVATION_CACHE = 16;
const MAX_TRAVERSAL_DEPTH = 12;
const MAX_TRAVERSED_CONVERSATIONS = 256;

/**
 * Menyimpan himpunan ID agent permanen peran tunggal yang hanya berjalan satu instans per siklus.
 */
const SINGLETON_PERMANENT_AGENT_IDS = new Set<string>([
  "coordinator-agent",
  "orkestrator-agent",
  "pengawas-agent",
]);

interface CachedObservation {
  expiresAt: number;
  value: RuntimeObservation;
}

interface CachedParsedFile<T> {
  mtimeMs: number;
  size: number;
  value: T;
}

interface ObservationInFlightEntry {
  generation: number;
  promise: Promise<RuntimeObservation>;
}

const observationCache = new Map<string, CachedObservation>();
const observationInFlight = new Map<string, ObservationInFlightEntry>();
const parsedFileCache = new Map<string, CachedParsedFile<unknown>>();
let observationGeneration = 0;

/**
 * Mendefinisikan status aktivitas runtime lengkap yang terdeteksi untuk satu agent tertentu.
 */
export interface ObservedAgentActivity {
  isActive: boolean;
  isStrictlyRunning?: boolean;
  healthState: AgentHealthState;
  activityKind: AgentActivityKind;
  lastActiveAt: string | null;
  lastActiveAtWib: string | null;
  currentActivity: string | null;
  fullError: string | null;
  activeInteraction: AgentInteraction | null;
  undeliveredCount: number;
  targetFile: string | null;
  targetFolder: string | null;
  lastCommand: string | null;
  avgLatencyMs: number | null;
  lastThinking: string | null;
}

/**
 * Mendefinisikan hasil agregasi data operasional asli dari direktori runtime Antigravity.
 */
export interface RuntimeObservation {
  mounted: boolean;
  agentActivities: Map<string, ObservedAgentActivity>;
  ephemeralSubagents: RuntimeEphemeralSubagent[];
  tokenSeries: TokenUsagePoint[];
  activeSessionId: string | null;
  activeSessionTitle: string | null;
  activeConversationCount: number;
  progressItems: ProgressItem[];
  logEntries: LogEntry[];
  historyEntries: HistoryEntry[];
  workspaceToolEvents: WorkspaceToolEvent[];
  activeChecklist: ActiveChecklist | null;
  activeTaskTitle: string | null;
  delegationTree: DelegationTreeNode[];
  pendingFeedback: PendingFeedbackState;
}

interface RawSubagentFile {
  conversationId?: string;
  state?: string;
  subagentDescriptor?: {
    typeName?: string;
    role?: string;
  };
}

interface RawHistoryLine {
  display?: string;
  timestamp?: number;
  workspace?: string;
  conversationId?: string;
  type?: string;
}

interface RawArtifactMetadata {
  requestFeedback?: boolean;
  summary?: string;
  Summary?: string;
  RequestFeedback?: boolean;
}

interface SubagentRecord {
  subagentId: string;
  parentBrainId: string;
  agentId: string;
  state: string | undefined;
  role: string | undefined;
  mtimeMs: number;
}

interface BrainTranscriptSummary {
  avgStepLatencyMs: number | null;
  stepCount: number;
  lastStatus: string;
  lastTimestampIso: string;
}

/**
 * Memeriksa apakah sebuah nilai bertipe angka yang valid dan bernilai hingga.
 */
function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

/**
 * Memeriksa apakah suatu nilai merupakan plain object yang valid dan bukan null maupun array.
 */
function isPlainObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

/**
 * Memeriksa apakah teks judul merupakan slash command mentah seperti /resume agar tidak tampil sebagai judul tugas aktif.
 */
function isRawSlashCommandTitle(title: string | null | undefined): boolean {
  if (!title) return false;
  return /^\/[a-zA-Z0-9_-]+(?:\s|$)/.test(title.trim());
}

/**
 * Memparsing teks JSONL menjadi array objek dengan mengabaikan baris kosong, rusak, atau bukan plain object.
 */
function parseJsonLines<T>(rawContent: string): T[] {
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
function parseJsonObject<T>(rawContent: string): T | null {
  try {
    const parsed = JSON.parse(rawContent) as unknown;
    return isPlainObject(parsed) ? (parsed as T) : null;
  } catch {
    return null;
  }
}

/**
 * Mengonversi stempel waktu ISO menjadi format WIB atau null apabila nilai kosong atau tidak valid.
 */
function toWibOrNull(value: string | null): string | null {
  if (!value) return null;
  const formatted = formatWibTimestamp(value);
  return formatted === "-" ? null : formatted;
}

/**
 * Memvalidasi bahwa satu segmen path aman dan tidak mengandung karakter traversal direktori.
 */
function isSafePathSegment(segment: string): boolean {
  return segment !== "." && segment !== ".." && /^[A-Za-z0-9._-]+$/.test(segment);
}

/**
 * Memastikan path target berada di dalam direktori root yang diizinkan setelah resolusi absolut.
 */
function isPathInsideRoot(rootPath: string, targetPath: string): boolean {
  const resolvedRoot = path.resolve(rootPath);
  const resolvedTarget = path.resolve(targetPath);
  return resolvedTarget.startsWith(resolvedRoot + path.sep);
}

/**
 * Menyimpan entri ke dalam Map dengan kebijakan eviksi LRU saat jumlah entri mencapai batas maksimum.
 */
function setLruMapEntry<K, V>(map: Map<K, V>, key: K, value: V, maxEntries: number): void {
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
async function readFileTailUtf8(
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
async function readCachedParsedFile<T>(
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
 * Mengambil daftar direktori percakapan terbaru pada brain/ sambil menjaga sesi induk agar tidak tergeser subagent.
 */
async function listRecentBrainDirs(
  brainRoot: string,
  maxRecentBrains: number,
): Promise<Array<{ id: string; mtimeMs: number }>> {
  if (!(await directoryExists(brainRoot))) return [];
  try {
    const entries = await readdir(brainRoot, { withFileTypes: true });
    const dirs = entries.filter((entry) => entry.isDirectory() && !entry.name.startsWith("."));
    const withStats = await mapWithConcurrency(dirs, STAT_CONCURRENCY_LIMIT, async (entry) => {
      const dirPath = path.join(brainRoot, entry.name);
      const transcriptPath = path.join(dirPath, ".system_generated", "logs", "transcript.jsonl");
      const subagentsDir = path.join(dirPath, ".system_generated", "subagents");
      const [transcriptInfo, subagentsInfo] = await Promise.all([
        stat(transcriptPath).catch(() => null),
        stat(subagentsDir).catch(() => null),
      ]);
      const info = transcriptInfo ?? (await stat(dirPath).catch(() => null));
      if (!info) return null;
      const hasSubagents = Boolean(subagentsInfo?.isDirectory());
      const mtimeMs = Math.max(info.mtimeMs, subagentsInfo?.mtimeMs ?? 0);
      return { id: entry.name, mtimeMs, hasSubagents };
    });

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
async function countUndeliveredMessages(brainRoot: string, conversationId: string): Promise<number> {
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

/**
 * Menentukan status kesehatan agent dari metadata subagent, ringkasan SQLite, dan status baris transkrip terakhir.
 */
function resolveHealthState(
  subagentState: string | undefined,
  summary: ConversationSummaryRecord | undefined,
  lastLine: RawTranscriptLine | undefined,
): AgentHealthState {
  if (subagentState === "SUBAGENT_STATE_KILLED" || summary?.killed) return "killed";
  const lastStatus = toOptionalString(lastLine?.status);
  if (
    lastStatus === "ERROR" ||
    lastStatus === "INVALID" ||
    Boolean(toOptionalString(lastLine?.error))
  ) {
    return "error";
  }
  return "normal";
}

/**
 * Memeriksa apakah nilai status atau state runtime menunjukkan kondisi berjalan atau menunggu.
 */
function hasRunningOrWaitingStatus(value: string | null | undefined): boolean {
  if (!value) return false;
  const normalized = value.toUpperCase();
  return normalized.includes("WAITING") || normalized.includes("RUNNING");
}

/**
 * Memeriksa apakah ringkasan SQLite secara eksplisit menandakan percakapan berada dalam kondisi idle.
 */
function isSummaryExplicitlyIdle(summary: ConversationSummaryRecord | undefined): boolean {
  return Boolean(
    summary &&
      !summary.notFullyIdle &&
      !hasRunningOrWaitingStatus(summary.status) &&
      summary.status,
  );
}

/**
 * Memeriksa apakah baris terakhir transkrip menandakan jeda antargiliran akibat pemanggilan tool atau pesan sistem.
 */
function isMidTaskPendingNextTurn(lastLine: RawTranscriptLine | undefined): boolean {
  if (!lastLine) return false;
  return (
    (Array.isArray(lastLine.tool_calls) && lastLine.tool_calls.length > 0) ||
    lastLine.source === "SYSTEM" ||
    lastLine.type === "SYSTEM_MESSAGE"
  );
}

/**
 * Memeriksa apakah tiga baris terakhir transkrip memuat pemanggilan tool send_message penutup ke induk.
 */
function hasRecentSendMessageToolCall(lines: RawTranscriptLine[]): boolean {
  return lines.slice(-3).some(
    (line) =>
      Array.isArray(line.tool_calls) &&
      line.tool_calls.some((call) => toOptionalString(call?.name) === "send_message"),
  );
}

/**
 * Mendeteksi fase transisi singkat pada baris GENERIC model tanpa tool_calls sebelum subagent selesai melapor.
 */
function isPendingGenericMidTask(
  lines: RawTranscriptLine[],
  lastLine: RawTranscriptLine | undefined,
  summary: ConversationSummaryRecord | undefined,
  ageMs: number,
  activeWindowMs: number,
): boolean {
  if (!lastLine || isSummaryExplicitlyIdle(summary)) return false;
  const transitionWindowMs = Math.min(SUBAGENT_GENERIC_TRANSITION_WINDOW_MS, activeWindowMs);
  if (ageMs > transitionWindowMs) return false;

  const isGenericModelDone =
    lastLine.type === "GENERIC" &&
    lastLine.source === "MODEL" &&
    lastLine.status === "DONE" &&
    (!Array.isArray(lastLine.tool_calls) || lastLine.tool_calls.length === 0);
  if (!isGenericModelDone) return false;

  return !toOptionalString(lastLine.content) || !hasRecentSendMessageToolCall(lines);
}

/**
 * Menentukan apakah subagent sedang aktif berdasarkan state descriptor, status menunggu, pesan tertunda, ringkasan SQLite, dan waktu modifikasi.
 */
function resolveSubagentIsActive(
  state: string | undefined,
  summary: ConversationSummaryRecord | undefined,
  lines: RawTranscriptLine[],
  lastLine: RawTranscriptLine | undefined,
  undeliveredCount: number,
  latestMtimeMs: number,
  nowMs: number,
  config: RuntimeConfig,
): boolean {
  if (state === "SUBAGENT_STATE_KILLED" || summary?.killed) return false;
  const ageMs = Math.max(0, nowMs - latestMtimeMs);
  if (
    (hasRunningOrWaitingStatus(state) ||
      hasRunningOrWaitingStatus(summary?.status) ||
      summary?.notFullyIdle) &&
    ageMs <= config.activeWindowMs
  ) {
    return true;
  }
  if (state !== "SUBAGENT_STATE_ALIVE") return false;

  const recentWindowMs = Math.min(SUBAGENT_RECENT_WINDOW_MS, config.activeWindowMs);
  const midTaskWindowMs = Math.min(SUBAGENT_MID_TASK_WINDOW_MS, config.activeWindowMs);

  if (!lastLine) {
    return undeliveredCount > 0 ? ageMs <= config.activeWindowMs : ageMs <= recentWindowMs;
  }
  if (hasRunningOrWaitingStatus(lastLine.status)) return ageMs <= config.activeWindowMs;
  if (lastLine.status === "ERROR" || lastLine.status === "INVALID") return false;
  if (lastLine.status === "DONE") {
    if (
      isSummaryExplicitlyIdle(summary) &&
      undeliveredCount === 0 &&
      !isMidTaskPendingNextTurn(lastLine)
    ) {
      return false;
    }
    return (
      (undeliveredCount > 0 && ageMs <= config.activeWindowMs) ||
      (isMidTaskPendingNextTurn(lastLine) && ageMs <= midTaskWindowMs) ||
      isPendingGenericMidTask(lines, lastLine, summary, ageMs, config.activeWindowMs)
    );
  }
  return ageMs <= config.activeWindowMs;
}

/**
 * Menentukan apakah subagent benar-benar sedang berjalan atau menunggu giliran berikutnya di luar masa tenggang selesai.
 */
function resolveSubagentIsStrictlyRunning(
  state: string | undefined,
  summary: ConversationSummaryRecord | undefined,
  lines: RawTranscriptLine[],
  lastLine: RawTranscriptLine | undefined,
  undeliveredCount: number,
  latestMtimeMs: number,
  nowMs: number,
  config: RuntimeConfig,
): boolean {
  // Mengembalikan false apabila subagent berstatus dihentikan atau melampaui batas waktu aktif.
  if (state === "SUBAGENT_STATE_KILLED" || Boolean(summary?.killed)) return false;
  const ageMs = Math.max(0, nowMs - latestMtimeMs);
  if (ageMs > config.activeWindowMs) return false;

  if (
    hasRunningOrWaitingStatus(state) ||
    hasRunningOrWaitingStatus(summary?.status) ||
    Boolean(summary?.notFullyIdle) ||
    hasRunningOrWaitingStatus(lastLine?.status)
  ) {
    return true;
  }

  if (lastLine?.status === "DONE") {
    if (
      isSummaryExplicitlyIdle(summary) &&
      undeliveredCount === 0 &&
      !isMidTaskPendingNextTurn(lastLine)
    ) {
      return false;
    }
    const midTaskWindowMs = Math.min(SUBAGENT_MID_TASK_WINDOW_MS, config.activeWindowMs);
    return (
      undeliveredCount > 0 ||
      (isMidTaskPendingNextTurn(lastLine) && ageMs <= midTaskWindowMs) ||
      isPendingGenericMidTask(lines, lastLine, summary, ageMs, config.activeWindowMs)
    );
  }

  return false;
}

/**
 * Menentukan apakah sesi induk coordinator-agent sedang aktif berdasarkan ringkasan SQLite, pesan tertunda, status menunggu, langkah, dan mtime.
 */
function resolveCoordinatorIsActive(
  summary: ConversationSummaryRecord | undefined,
  lastLine: RawTranscriptLine | undefined,
  undeliveredCount: number,
  latestMtimeMs: number,
  nowMs: number,
  config: RuntimeConfig,
): boolean {
  if (summary?.killed) return false;
  const ageMs = Math.max(0, nowMs - latestMtimeMs);
  if (
    (hasRunningOrWaitingStatus(summary?.status) || summary?.notFullyIdle) &&
    ageMs <= config.activeWindowMs
  ) {
    return true;
  }
  if (undeliveredCount > 0 && ageMs <= config.activeWindowMs) return true;
  const midTaskWindowMs = Math.min(SUBAGENT_MID_TASK_WINDOW_MS, config.activeWindowMs);
  if (hasRunningOrWaitingStatus(lastLine?.status)) return ageMs <= config.activeWindowMs;
  if (!lastLine || lastLine.status === "ERROR" || lastLine.status === "INVALID") return false;
  if (lastLine.status === "DONE") {
    return isMidTaskPendingNextTurn(lastLine) && ageMs <= midTaskWindowMs;
  }
  return ageMs <= config.activeWindowMs;
}

/**
 * Menggabungkan observasi aktivitas agent baru ke dalam peta aktivitas sehingga status aktif dan konteks terbaru tetap terjaga.
 */
function mergeAgentActivity(
  agentActivities: Map<string, ObservedAgentActivity>,
  agentId: string,
  candidate: ObservedAgentActivity,
): void {
  const existing = agentActivities.get(agentId);
  if (!existing) {
    agentActivities.set(agentId, candidate);
    return;
  }

  const candidateMs = toEpochMs(candidate.lastActiveAt);
  const existingMs = toEpochMs(existing.lastActiveAt);
  const latestActiveAt = candidateMs > existingMs ? candidate.lastActiveAt : existing.lastActiveAt;
  const combinedUndelivered = existing.undeliveredCount + candidate.undeliveredCount;
  const latestInteraction =
    toEpochMs(candidate.activeInteraction?.timestamp) >= toEpochMs(existing.activeInteraction?.timestamp)
      ? (candidate.activeInteraction ?? existing.activeInteraction)
      : (existing.activeInteraction ?? candidate.activeInteraction);

  const pickWinner = (): ObservedAgentActivity => {
    const candidateRunning = Boolean(candidate.isStrictlyRunning);
    const existingRunning = Boolean(existing.isStrictlyRunning);
    if (candidateRunning !== existingRunning) {
      return candidateRunning ? candidate : existing;
    }
    if (candidate.isActive !== existing.isActive) {
      return candidate.isActive ? candidate : existing;
    }
    return candidateMs >= existingMs ? candidate : existing;
  };

  const winner = pickWinner();
  const fallback = winner === candidate ? existing : candidate;
  const inheritFallbackContext = !winner.isActive;

  agentActivities.set(agentId, {
    ...winner,
    lastActiveAt: latestActiveAt,
    lastActiveAtWib: toWibOrNull(latestActiveAt),
    undeliveredCount: combinedUndelivered,
    activeInteraction:
      winner.isActive && !fallback.isActive ? winner.activeInteraction : latestInteraction,
    fullError: winner.healthState === "error" ? winner.fullError : null,
    lastThinking: inheritFallbackContext
      ? (winner.lastThinking ?? fallback.lastThinking)
      : winner.lastThinking,
    avgLatencyMs: inheritFallbackContext
      ? (winner.avgLatencyMs ?? fallback.avgLatencyMs)
      : winner.avgLatencyMs,
    targetFile: inheritFallbackContext
      ? (winner.targetFile ?? fallback.targetFile)
      : winner.targetFile,
    targetFolder: inheritFallbackContext
      ? (winner.targetFolder ?? fallback.targetFolder)
      : winner.targetFolder,
    lastCommand: inheritFallbackContext
      ? (winner.lastCommand ?? fallback.lastCommand)
      : winner.lastCommand,
  });
}

/**
 * Memindai direktori subagents/ pada satu brain untuk mengumpulkan metadata dan relasi parent-child subagent.
 */
async function collectSubagentRecords(
  brainId: string,
  brainPath: string,
  config: RuntimeConfig,
  subagentRecords: SubagentRecord[],
  subagentConversationIds: Set<string>,
  parentBrainIdsWithSubagents: Set<string>,
  conversationToAgentId: Map<string, string>,
  parentByConversationId: Map<string, string>,
): Promise<void> {
  const subagentsDir = path.join(brainPath, ".system_generated", "subagents");
  if (!(await directoryExists(subagentsDir))) return;
  if (!(await isRealPathInsideRoot(brainPath, subagentsDir))) return;
  parentBrainIdsWithSubagents.add(brainId);

  try {
    const files = await readdir(subagentsDir);
    await Promise.all(
      files
        .filter((file) => file.endsWith(".json"))
        .map(async (file) => {
          const fullPath = path.join(subagentsDir, file);
          if (!(await isRealPathInsideRoot(subagentsDir, fullPath))) return;
          const result = await readCachedParsedFile(
            fullPath,
            (raw) => parseJsonObject<RawSubagentFile>(raw),
            config.maxFileCache,
          );
          if (!result) return;

          const parsed = result.value;
          const rawSubagentId =
            toOptionalString(parsed.conversationId) ?? file.replace(/\.json$/i, "");
          const subagentId =
            rawSubagentId && isSafePathSegment(rawSubagentId) ? rawSubagentId : null;
          if (!subagentId) return;

          subagentConversationIds.add(subagentId);
          parentByConversationId.set(subagentId, brainId);

          const descriptor = isPlainObject(parsed.subagentDescriptor)
            ? parsed.subagentDescriptor
            : null;
          const agentId = toOptionalString(descriptor?.typeName);
          if (!agentId) return;

          conversationToAgentId.set(subagentId, agentId);
          subagentRecords.push({
            subagentId,
            parentBrainId: brainId,
            agentId,
            state: toOptionalString(parsed.state) ?? undefined,
            role: toOptionalString(descriptor?.role) ?? undefined,
            mtimeMs: result.mtimeMs,
          });
        }),
    );
  } catch {
    return;
  }
}

/**
 * Memproses satu catatan subagent dengan menggabungkan transkrip, ringkasan SQLite, dan jumlah pesan tertunda.
 */
async function evaluateSubagentRecord(
  brainRoot: string,
  record: SubagentRecord,
  summaryMap: Map<string, ConversationSummaryRecord>,
  conversationToAgentId: Map<string, string>,
  workspaceFolderSet: Set<string>,
  nowMs: number,
  config: RuntimeConfig,
): Promise<{
  record: SubagentRecord;
  agentId: string;
  subagentId: string;
  isStrictlyRunning: boolean;
  activity: ObservedAgentActivity;
}> {
  const transcriptPath = path.join(
    brainRoot,
    record.subagentId,
    ".system_generated",
    "logs",
    "transcript.jsonl",
  );
  const canReadSubagent =
    isSafePathSegment(record.subagentId) && isPathInsideRoot(brainRoot, transcriptPath);
  const [transcriptResult, undeliveredCount] = canReadSubagent
    ? await Promise.all([
        (await isRealPathInsideRoot(brainRoot, transcriptPath))
          ? readCachedParsedFile(
              transcriptPath,
              (raw) => parseJsonLines<RawTranscriptLine>(raw),
              config.maxFileCache,
            )
          : Promise.resolve(null),
        countUndeliveredMessages(brainRoot, record.subagentId),
      ])
    : [null, 0];

  const lines = transcriptResult?.value ?? [];
  const lastLine = lines.length > 0 ? lines[lines.length - 1] : undefined;
  const latestMtimeMs = transcriptResult
    ? Math.max(record.mtimeMs, transcriptResult.mtimeMs)
    : record.mtimeMs;
  const updatedIso = new Date(latestMtimeMs).toISOString();
  const summary = summaryMap.get(record.subagentId);

  const healthState = resolveHealthState(record.state, summary, lastLine);
  const isActive = resolveSubagentIsActive(
    record.state,
    summary,
    lines,
    lastLine,
    undeliveredCount,
    latestMtimeMs,
    nowMs,
    config,
  );
  const isStrictlyRunning = resolveSubagentIsStrictlyRunning(
    record.state,
    summary,
    lines,
    lastLine,
    undeliveredCount,
    latestMtimeMs,
    nowMs,
    config,
  );
  const detail = resolveTranscriptActivity(lines, workspaceFolderSet, record.role, false);
  const activeInteraction = extractLatestInteraction(
    lines,
    nowMs,
    updatedIso,
    conversationToAgentId,
    record.parentBrainId,
  );

  return {
    record,
    agentId: record.agentId,
    subagentId: record.subagentId,
    isStrictlyRunning,
    activity: {
      isActive,
      isStrictlyRunning,
      healthState,
      activityKind: isActive ? detail.activityKind : "idle",
      lastActiveAt: updatedIso,
      lastActiveAtWib: toWibOrNull(updatedIso),
      currentActivity: isActive ? detail.currentActivity : null,
      fullError: healthState === "error" ? extractFullError(lines) : null,
      activeInteraction,
      undeliveredCount,
      targetFile: detail.targetFile,
      targetFolder: detail.targetFolder,
      lastCommand: detail.lastCommand,
      avgLatencyMs: computeAvgStepLatencyMs(lines),
      lastThinking: extractLastThinking(lines),
    },
  };
}

/**
 * Mendeteksi status aktivitas real-time coordinator-agent dari transkrip sesi induk terbaru.
 */
async function readCoordinatorActivity(
  brainRoot: string,
  recentBrains: Array<{ id: string; mtimeMs: number }>,
  subagentConversationIds: Set<string>,
  summaryMap: Map<string, ConversationSummaryRecord>,
  conversationToAgentId: Map<string, string>,
  workspaceFolderSet: Set<string>,
  nowMs: number,
  config: RuntimeConfig,
  agentActivities: Map<string, ObservedAgentActivity>,
): Promise<string | null> {
  const mainBrainCandidates = recentBrains.filter(
    (brain) =>
      !subagentConversationIds.has(brain.id) &&
      !summaryMap.get(brain.id)?.parentConversationId,
  );

  for (const brain of mainBrainCandidates) {
    const transcriptPath = path.join(
      brainRoot,
      brain.id,
      ".system_generated",
      "logs",
      "transcript.jsonl",
    );
    const [transcriptResult, undeliveredCount] = await Promise.all([
      (await isRealPathInsideRoot(brainRoot, transcriptPath))
        ? readCachedParsedFile(
            transcriptPath,
            (raw) => parseJsonLines<RawTranscriptLine>(raw),
            config.maxFileCache,
          )
        : Promise.resolve(null),
      countUndeliveredMessages(brainRoot, brain.id),
    ]);
    if (!transcriptResult || transcriptResult.value.length === 0) continue;

    const lines = transcriptResult.value;
    const lastLine = lines[lines.length - 1];
    const latestMtimeMs = transcriptResult.mtimeMs;
    const updatedIso = new Date(latestMtimeMs).toISOString();
    const summary = summaryMap.get(brain.id);

    const healthState = resolveHealthState(undefined, summary, lastLine);
    const isActive = resolveCoordinatorIsActive(
      summary,
      lastLine,
      undeliveredCount,
      latestMtimeMs,
      nowMs,
      config,
    );
    const detail = resolveTranscriptActivity(lines, workspaceFolderSet, undefined, true);
    const activeInteraction = extractLatestInteraction(
      lines,
      nowMs,
      updatedIso,
      conversationToAgentId,
      null,
    );

    const coordinatorAgeMs = Math.max(0, nowMs - latestMtimeMs);
    const isStrictlyRunning =
      isActive &&
      (hasRunningOrWaitingStatus(summary?.status) ||
        Boolean(summary?.notFullyIdle) ||
        (undeliveredCount > 0 && coordinatorAgeMs <= config.activeWindowMs) ||
        hasRunningOrWaitingStatus(lastLine?.status) ||
        (lastLine?.status === "DONE" && isMidTaskPendingNextTurn(lastLine)));

    mergeAgentActivity(agentActivities, "coordinator-agent", {
      isActive,
      isStrictlyRunning,
      healthState,
      activityKind: isActive ? detail.activityKind : "idle",
      lastActiveAt: updatedIso,
      lastActiveAtWib: toWibOrNull(updatedIso),
      currentActivity: isActive ? detail.currentActivity : null,
      fullError: healthState === "error" ? extractFullError(lines) : null,
      activeInteraction,
      undeliveredCount,
      targetFile: detail.targetFile,
      targetFolder: detail.targetFolder,
      lastCommand: detail.lastCommand,
      avgLatencyMs: computeAvgStepLatencyMs(lines),
      lastThinking: extractLastThinking(lines),
    });
    return brain.id;
  }

  return null;
}

/**
 * Menelusuri ID percakapan akar (root) dengan memanjat rantai parentConversationId sambil mencegah siklus tak terbatas.
 */
function resolveRootConversationId(
  conversationId: string,
  summaryMap: Map<string, ConversationSummaryRecord>,
  parentByConversationId: Map<string, string>,
): string {
  let current = conversationId;
  const visited = new Set<string>([current]);
  for (let depth = 0; depth < MAX_TRAVERSAL_DEPTH; depth += 1) {
    const parentId =
      summaryMap.get(current)?.parentConversationId ?? parentByConversationId.get(current);
    if (!parentId || visited.has(parentId)) break;
    visited.add(parentId);
    current = parentId;
  }
  return current;
}

/**
 * Mengumpulkan seluruh himpunan conversationId dalam satu pohon sesi mulai dari simpul akar.
 */
function collectConversationTreeIds(
  rootId: string,
  childrenByParent: Map<string, Set<string>>,
): Set<string> {
  const treeIds = new Set<string>([rootId]);
  const queue: string[] = [rootId];
  while (queue.length > 0 && treeIds.size < MAX_TRAVERSED_CONVERSATIONS) {
    const current = queue.shift()!;
    const children = childrenByParent.get(current);
    if (!children) continue;
    for (const childId of children) {
      if (treeIds.has(childId)) continue;
      treeIds.add(childId);
      queue.push(childId);
    }
  }
  return treeIds;
}

/**
 * Memeriksa apakah suatu sesi akar memiliki aktivitas runtime yang benar-benar berjalan saat ini tanpa data tiruan.
 */
function isRootSessionTrulyActive(
  rootId: string,
  treeIds: Set<string>,
  primaryBrainId: string | null,
  agentActivities: Map<string, ObservedAgentActivity>,
  activeWaitingParentIds: Set<string>,
  killedConversationIds: Set<string>,
  subagentByConvId: Map<
    string,
    { record: SubagentRecord; isStrictlyRunning: boolean; activity: ObservedAgentActivity }
  >,
  summaryMap: Map<string, ConversationSummaryRecord>,
  transcriptSummaryMap: Map<string, BrainTranscriptSummary>,
  brainDirMap: Map<string, { id: string; mtimeMs: number }>,
  nowMs: number,
  config: RuntimeConfig,
): boolean {
  if (killedConversationIds.has(rootId) || summaryMap.get(rootId)?.killed) return false;
  if (rootId === primaryBrainId && agentActivities.get("coordinator-agent")?.isActive) {
    return true;
  }
  if (activeWaitingParentIds.has(rootId)) return true;

  for (const convId of treeIds) {
    if (killedConversationIds.has(convId)) continue;
    if (subagentByConvId.get(convId)?.activity.isActive) return true;
    if (activeWaitingParentIds.has(convId)) return true;

    const summary = summaryMap.get(convId);
    const transcript = transcriptSummaryMap.get(convId);
    const latestMs = Math.max(
      brainDirMap.get(convId)?.mtimeMs ?? 0,
      toEpochMs(transcript?.lastTimestampIso),
    );
    const ageMs = latestMs > 0 ? Math.max(0, nowMs - latestMs) : Number.POSITIVE_INFINITY;
    if (
      ageMs <= config.activeWindowMs &&
      (Boolean(summary?.notFullyIdle) ||
        hasRunningOrWaitingStatus(summary?.status) ||
        hasRunningOrWaitingStatus(transcript?.lastStatus))
    ) {
      return true;
    }
  }

  return false;
}

/**
 * Membaca transkrip langkah pada satu direktori brain untuk mengumpulkan token usage, progres, log, tool event, checklist, dan latensi.
 */
async function readBrainTranscript(
  brainId: string,
  brainPath: string,
  brainMtimeMs: number,
  maxFileCache: number,
  maxLogEntries: number,
  summary: ConversationSummaryRecord | undefined,
  parentConversationId: string | null,
  agentId: string,
  agentName: string,
  workspaceFolderSet: Set<string>,
  tokenSeries: TokenUsagePoint[],
  progressItems: ProgressItem[],
  logEntries: LogEntry[],
  workspaceToolEvents: WorkspaceToolEvent[],
  transcriptSummaryMap: Map<string, BrainTranscriptSummary>,
  brainLastValidModel: Map<string, string>,
  checklistCandidates: Array<{ checklist: ActiveChecklist; timestampMs: number }>,
  askQuestionCandidates: Array<{ brainId: string; reason: string; timestampIso: string }>,
): Promise<void> {
  const transcriptPath = path.join(brainPath, ".system_generated", "logs", "transcript.jsonl");
  if (!(await isRealPathInsideRoot(brainPath, transcriptPath))) return;
  const cached = await readCachedParsedFile(
    transcriptPath,
    (raw) => parseJsonLines<RawTranscriptLine>(raw),
    maxFileCache,
  );
  if (!cached || cached.value.length === 0) return;

  const lines = cached.value;
  let completedSteps = 0;
  let lastTimestampIso = new Date(brainMtimeMs).toISOString();
  let lastStatus = "UNKNOWN";
  let lastValidModelInTranscript: string | null = null;

  for (let lineIdx = 0; lineIdx < lines.length; lineIdx += 1) {
    const line = lines[lineIdx];
    const createdAt = toOptionalString(line.created_at);
    const iso = (createdAt ? toIsoTimestamp(createdAt) : null) ?? lastTimestampIso;
    lastTimestampIso = iso;
    const status = toOptionalString(line.status);
    if (status) lastStatus = status;
    if (status === "DONE") completedSteps += 1;

    const lineModel = normalizeModelName(line.model);
    if (lineModel && lineModel !== "unknown-model") {
      lastValidModelInTranscript = lineModel;
    }

    if (
      toOptionalString(line.type) === "PLANNER_RESPONSE" &&
      (isFiniteNumber(line.input_tokens) ||
        isFiniteNumber(line.output_tokens) ||
        isFiniteNumber(line.cache_read_tokens))
    ) {
      const inputTokens = isFiniteNumber(line.input_tokens) ? Math.max(0, line.input_tokens) : 0;
      const outputTokens = isFiniteNumber(line.output_tokens) ? Math.max(0, line.output_tokens) : 0;
      const cacheReadTokens = isFiniteNumber(line.cache_read_tokens)
        ? Math.max(0, line.cache_read_tokens)
        : 0;
      tokenSeries.push({
        timestamp: iso,
        timestampWib: formatWibTimestamp(iso),
        model: lineModel ?? lastValidModelInTranscript ?? "",
        conversationId: brainId,
        parentConversationId,
        agentId,
        activeSession: false,
        inputTokens,
        outputTokens,
        cacheReadTokens,
        totalTokens: calculateTotalTokens(inputTokens, outputTokens, cacheReadTokens),
      });
    }
  }

  if (lastValidModelInTranscript) {
    brainLastValidModel.set(brainId, lastValidModelInTranscript);
  }

  const rawTitle = summary?.title
    ? redactSensitiveText(summary.title.replace(/\s+/g, " ").trim())
    : null;
  const humanTitle = rawTitle && rawTitle.length > 0 ? rawTitle.slice(0, 120) : null;
  const sessionLabel = rawTitle && rawTitle.length > 0 ? rawTitle.slice(0, 80) : `Sesi ${brainId.slice(0, 8)}`;

  const recentLogLines = maxLogEntries > 0 ? lines.slice(-maxLogEntries) : [];
  const logBaseIndex = Math.max(0, lines.length - recentLogLines.length);
  let logLastIso = new Date(brainMtimeMs).toISOString();
  for (let idx = 0; idx < recentLogLines.length; idx += 1) {
    const line = recentLogLines[idx];
    const createdAt = toOptionalString(line.created_at);
    logLastIso = (createdAt ? toIsoTimestamp(createdAt) : null) ?? logLastIso;
    logEntries.push({
      id: `${brainId}-${line.step_index ?? "na"}-${logBaseIndex + idx}`,
      timestamp: logLastIso,
      timestampWib: formatWibTimestamp(logLastIso),
      level: resolveLogLevel(line),
      source: toOptionalString(line.source) ?? "RUNTIME",
      agentId,
      agentName,
      conversationId: brainId,
      sessionLabel,
      message: buildStructuredLogMessage(line),
    });
  }

  const toolEvents = extractWorkspaceToolEvents(
    lines,
    brainId,
    agentId,
    agentName,
    new Date(brainMtimeMs).toISOString(),
    workspaceFolderSet,
  );
  for (const event of toolEvents) {
    workspaceToolEvents.push(event);
  }

  const totalSteps = lines.length;
  const percentage = Math.round((completedSteps / totalSteps) * 100);
  const avgStepLatencyMs = computeAvgStepLatencyMs(lines);

  transcriptSummaryMap.set(brainId, {
    avgStepLatencyMs,
    stepCount: totalSteps,
    lastStatus,
    lastTimestampIso,
  });

  progressItems.push({
    id: brainId,
    label: humanTitle || `Sesi ${brainId.slice(0, 8)}`,
    status: lastStatus,
    completedSteps,
    totalSteps,
    percentage,
    updatedAt: lastTimestampIso,
    updatedAtWib: formatWibTimestamp(lastTimestampIso),
    source: `brain/${brainId.slice(0, 8)}`,
  });

  const checklist = extractLatestChecklist(lines, humanTitle || `Checklist ${brainId.slice(0, 8)}`);
  if (checklist) {
    checklistCandidates.push({
      checklist: checklist.checklist,
      timestampMs: checklist.timestampMs || brainMtimeMs,
    });
  }

  const lastLine = lines[lines.length - 1];
  const canAskFeedback =
    !summary?.killed && lastLine?.status !== "ERROR" && lastLine?.status !== "INVALID";
  const pendingAsk = canAskFeedback ? extractPendingAskQuestion(lines, lastTimestampIso) : null;
  if (pendingAsk) {
    askQuestionCandidates.push({
      brainId,
      reason: pendingAsk.reason,
      timestampIso: pendingAsk.timestampIso,
    });
  }
}

/**
 * Memeriksa apakah permintaan feedback pada suatu sesi brain masih aktif dalam activeWindowMs dan belum terselesaikan.
 */
function isBrainFeedbackEligible(
  brainId: string,
  feedbackMs: number,
  nowMs: number,
  activeWindowMs: number,
  primaryBrainId: string | null,
  summaryMap: Map<string, ConversationSummaryRecord>,
  transcriptSummaryMap: Map<string, BrainTranscriptSummary>,
): boolean {
  if (feedbackMs <= 0 || Math.max(0, nowMs - feedbackMs) > activeWindowMs) {
    return false;
  }

  const summary = summaryMap.get(brainId);
  if (summary?.killed) return false;
  const normalizedSummaryStatus = summary?.status?.toUpperCase() ?? "";
  if (
    normalizedSummaryStatus.includes("ERROR") ||
    normalizedSummaryStatus.includes("INVALID") ||
    normalizedSummaryStatus.includes("KILLED")
  ) {
    return false;
  }

  const transcript = transcriptSummaryMap.get(brainId);
  const isSummaryRunning =
    summary?.status === "CASCADE_RUN_STATUS_RUNNING" || Boolean(summary?.notFullyIdle);

  if (transcript) {
    if (transcript.lastStatus === "ERROR" || transcript.lastStatus === "INVALID") {
      return false;
    }
    if (transcript.lastStatus === "DONE" && !isSummaryRunning) {
      return false;
    }
    const transcriptMs = toEpochMs(transcript.lastTimestampIso);
    if (transcriptMs > feedbackMs + 2_000) {
      return false;
    }
    if (transcriptMs > 0 && Math.max(0, nowMs - transcriptMs) > activeWindowMs) {
      return false;
    }
  }

  if (primaryBrainId && brainId !== primaryBrainId && !isSummaryRunning) {
    return false;
  }

  return true;
}

/**
 * Memindai file *.metadata.json pada beberapa direktori brain terbaru untuk mendeteksi permintaan feedback pengguna yang masih aktif.
 */
async function detectArtifactPendingFeedback(
  brainRoot: string,
  recentBrains: Array<{ id: string; mtimeMs: number }>,
  maxFileCache: number,
  nowMs: number,
  activeWindowMs: number,
  primaryBrainId: string | null,
  summaryMap: Map<string, ConversationSummaryRecord>,
  transcriptSummaryMap: Map<string, BrainTranscriptSummary>,
): Promise<{ reason: string; timestampIso: string } | null> {
  const candidates = recentBrains.slice(0, MAX_FEEDBACK_SCAN_BRAINS);
  const matches: Array<{ reason: string; timestampIso: string; mtimeMs: number }> = [];

  await Promise.all(
    candidates.map(async (brain) => {
      const brainDir = path.join(brainRoot, brain.id);
      if (!(await isRealPathInsideRoot(brainRoot, brainDir))) return;
      const entries = await readdir(brainDir).catch(() => []);
      const metaFiles = entries.filter((name) => name.endsWith(".metadata.json"));

      await Promise.all(
        metaFiles.map(async (file) => {
          const fullPath = path.join(brainDir, file);
          if (!(await isRealPathInsideRoot(brainDir, fullPath))) return;
          const parsed = await readCachedParsedFile(
            fullPath,
            (raw) => parseJsonObject<RawArtifactMetadata>(raw),
            maxFileCache,
          );
          if (!parsed) return;

          const requiresFeedback =
            parsed.value.requestFeedback === true || parsed.value.RequestFeedback === true;
          if (!requiresFeedback) return;

          if (
            !isBrainFeedbackEligible(
              brain.id,
              parsed.mtimeMs,
              nowMs,
              activeWindowMs,
              primaryBrainId,
              summaryMap,
              transcriptSummaryMap,
            )
          ) {
            return;
          }

          const rawSummary =
            toOptionalString(parsed.value.summary) ?? toOptionalString(parsed.value.Summary) ?? "";
          const reason = rawSummary
            ? redactSensitiveText(rawSummary.replace(/\s+/g, " ")).slice(0, 180)
            : `Artifact ${file.replace(/\.metadata\.json$/i, "")} menunggu persetujuan pengguna`;

          matches.push({
            reason,
            timestampIso: new Date(parsed.mtimeMs).toISOString(),
            mtimeMs: parsed.mtimeMs,
          });
        }),
      );
    }),
  );

  if (matches.length === 0) return null;
  matches.sort((a, b) => b.mtimeMs - a.mtimeMs);
  return { reason: matches[0].reason, timestampIso: matches[0].timestampIso };
}

/**
 * Menyusun teks aktivitas menunggu dari daftar subagent anak yang sedang aktif.
 */
function buildWaitingActivityText(
  childIds: string[],
  conversationToAgentId: Map<string, string>,
  summaryMap: Map<string, ConversationSummaryRecord>,
): string {
  const labels = Array.from(
    new Set(
      childIds.map(
        (childId) =>
          conversationToAgentId.get(childId) ?? summaryMap.get(childId)?.agentName ?? "subagent",
      ),
    ),
  );
  const fullText = `Menunggu hasil ${labels.join(", ")}`;
  return fullText.length <= MAX_WAITING_ACTIVITY_CHARS
    ? fullText
    : `Menunggu ${childIds.length} subagent`.slice(0, MAX_WAITING_ACTIVITY_CHARS);
}

/**
 * Mengumpulkan seluruh ID percakapan induk yang menunggu anak aktif serta mempropagasi status aktif dan isStrictlyRunning ke atas hierarki delegasi.
 */
function collectActiveWaitingParents(
  subagentByConvId: Map<
    string,
    { record: SubagentRecord; isStrictlyRunning: boolean; activity: ObservedAgentActivity }
  >,
  killedConversationIds: Set<string>,
  summaryMap: Map<string, ConversationSummaryRecord>,
  parentByConversationId: Map<string, string>,
  conversationToAgentId: Map<string, string>,
  recentBrainCount: number,
  nowMs: number,
): { activeWaitingParentIds: Set<string>; waitingTextByParentId: Map<string, string> } {
  const activeConversationIds = new Set<string>();
  for (const [subagentId, entry] of subagentByConvId.entries()) {
    if (
      entry.activity.isActive &&
      entry.activity.isStrictlyRunning &&
      !killedConversationIds.has(subagentId)
    ) {
      activeConversationIds.add(subagentId);
    }
  }

  const activeWaitingParentIds = new Set<string>();
  const waitingTextByParentId = new Map<string, string>();
  const maxIterations = subagentByConvId.size + recentBrainCount + 2;

  for (let iter = 0; iter < maxIterations; iter += 1) {
    const activeChildrenByParent = new Map<string, string[]>();
    for (const convId of activeConversationIds) {
      const parentId = summaryMap.get(convId)?.parentConversationId ?? parentByConversationId.get(convId);
      if (!parentId || parentId === convId || killedConversationIds.has(parentId)) continue;
      const children = activeChildrenByParent.get(parentId) ?? [];
      children.push(convId);
      activeChildrenByParent.set(parentId, children);
    }

    let changed = false;
    for (const [parentId, childIds] of activeChildrenByParent.entries()) {
      if (childIds.length === 0 || killedConversationIds.has(parentId)) continue;
      const waitingText = buildWaitingActivityText(childIds, conversationToAgentId, summaryMap);
      waitingTextByParentId.set(parentId, waitingText);

      if (!activeWaitingParentIds.has(parentId)) {
        activeWaitingParentIds.add(parentId);
        changed = true;
      }

      const parentEntry = subagentByConvId.get(parentId);
      if (
        parentEntry &&
        parentEntry.record.state !== "SUBAGENT_STATE_KILLED" &&
        !summaryMap.get(parentId)?.killed &&
        parentEntry.activity.healthState !== "killed"
      ) {
        if (!parentEntry.activity.isActive) {
          parentEntry.activity.isActive = true;
          parentEntry.activity.activityKind = "orchestrating";
          parentEntry.activity.currentActivity = waitingText;
        }
        parentEntry.activity.isStrictlyRunning = true;
        parentEntry.isStrictlyRunning = true;
        if (!activeConversationIds.has(parentId)) {
          activeConversationIds.add(parentId);
          changed = true;
        }
      }
    }

    if (!changed) break;
  }

  // Memetakan induk yang sudah memiliki pengawas-agent aktif dan memilih satu kandidat terbaru per induk yang menunggu.
  const parentHasActivePengawas = new Set<string>();
  const latestPengawasByParent = new Map<
    string,
    {
      subagentId: string;
      entry: { record: SubagentRecord; isStrictlyRunning: boolean; activity: ObservedAgentActivity };
      lastActiveMs: number;
    }
  >();

  for (const [subagentId, entry] of subagentByConvId.entries()) {
    if (entry.record.agentId !== "pengawas-agent") continue;
    const isBlocked =
      entry.record.state === "SUBAGENT_STATE_KILLED" ||
      killedConversationIds.has(subagentId) ||
      Boolean(summaryMap.get(subagentId)?.killed) ||
      entry.activity.healthState === "killed" ||
      entry.activity.healthState === "error";
    if (isBlocked) continue;

    const parentId =
      summaryMap.get(subagentId)?.parentConversationId ??
      parentByConversationId.get(subagentId) ??
      entry.record.parentBrainId;
    if (!parentId) continue;

    if (entry.activity.isActive) {
      parentHasActivePengawas.add(parentId);
      continue;
    }

    if (entry.record.state !== "SUBAGENT_STATE_ALIVE" || !activeWaitingParentIds.has(parentId)) {
      continue;
    }

    const lastActiveMs = toEpochMs(entry.activity.lastActiveAt);
    const ageMs = Math.max(0, nowMs - lastActiveMs);
    if (ageMs > PENGAWAS_CYCLE_WINDOW_MS) continue;

    const currentBest = latestPengawasByParent.get(parentId);
    const isNewerCandidate =
      !currentBest ||
      lastActiveMs > currentBest.lastActiveMs ||
      (lastActiveMs === currentBest.lastActiveMs &&
        subagentId.localeCompare(currentBest.subagentId) < 0);
    if (isNewerCandidate) {
      latestPengawasByParent.set(parentId, { subagentId, entry, lastActiveMs });
    }
  }

  // Mengaktifkan satu kandidat pengawas-agent terbaru untuk setiap induk menunggu yang belum memiliki pengawas aktif.
  for (const [parentId, candidate] of latestPengawasByParent.entries()) {
    if (parentHasActivePengawas.has(parentId)) continue;
    candidate.entry.activity.isActive = true;
    candidate.entry.activity.activityKind = "orchestrating";
    candidate.entry.activity.currentActivity = "Memantau kepatuhan siklus";
  }

  return { activeWaitingParentIds, waitingTextByParentId };
}

/**
 * Mempertahankan status aktif coordinator-agent ketika menunggu hasil delegasi subagent atau feedback pengguna.
 */
function applyWaitingCoordinatorState(
  agentActivities: Map<string, ObservedAgentActivity>,
  primaryBrainId: string | null,
  activeWaitingParentIds: Set<string>,
  waitingTextByParentId: Map<string, string>,
  killedConversationIds: Set<string>,
  pendingFeedback: PendingFeedbackState,
): void {
  if (!primaryBrainId || killedConversationIds.has(primaryBrainId)) return;
  const existing = agentActivities.get("coordinator-agent");
  if (!existing || existing.healthState === "killed") return;

  const updated: ObservedAgentActivity = { ...existing };

  if (activeWaitingParentIds.has(primaryBrainId)) {
    const wasIdle = !updated.isActive || !updated.currentActivity;
    updated.isActive = true;
    updated.activityKind = "orchestrating";
    if (wasIdle) {
      updated.currentActivity =
        waitingTextByParentId.get(primaryBrainId) ?? "Menunggu hasil subagent";
    }
  }

  if (pendingFeedback.active) {
    if (!updated.isActive) {
      updated.activityKind = "thinking";
      updated.currentActivity = "Menunggu jawaban pengguna";
    }
    updated.isActive = true;
  }

  agentActivities.set("coordinator-agent", updated);
}

/**
 * Memperbarui status dan persentase progres menjadi menunggu pada sesi induk yang memiliki delegasi aktif.
 */
function applyWaitingStatusToProgressItems(
  progressItems: ProgressItem[],
  activeWaitingParentIds: Set<string>,
  killedConversationIds: Set<string>,
): void {
  for (const item of progressItems) {
    if (!activeWaitingParentIds.has(item.id) || killedConversationIds.has(item.id)) continue;
    if (item.status === "DONE" || item.status === "UNKNOWN") {
      item.status = "WAITING";
    }
    item.percentage = Math.min(item.percentage, 95);
  }
}

/**
 * Memeriksa apakah status node delegasi menandakan percakapan sedang aktif atau menunggu respons.
 */
function isActiveDelegationStatus(status: string): boolean {
  const upper = status.toUpperCase();
  return (
    upper.includes("RUNNING") ||
    upper.includes("WAITING") ||
    upper.includes("PENDING") ||
    upper.includes("IN_PROGRESS") ||
    upper.includes("ACTIVE")
  );
}

/**
 * Membangun pohon delegasi percakapan dengan memprioritaskan node aktif serta menjaga relasi parentConversationId.
 */
function buildDelegationTree(
  recentBrains: Array<{ id: string; mtimeMs: number }>,
  subagentConversationIds: Set<string>,
  summaryMap: Map<string, ConversationSummaryRecord>,
  conversationToAgentId: Map<string, string>,
  parentByConversationId: Map<string, string>,
  transcriptSummaryMap: Map<string, BrainTranscriptSummary>,
  activeWaitingParentIds: Set<string>,
  killedConversationIds: Set<string>,
): DelegationTreeNode[] {
  const allIds = new Set<string>([
    ...recentBrains.map((item) => item.id),
    ...subagentConversationIds,
  ]);
  const nodes: DelegationTreeNode[] = [];

  for (const conversationId of allIds) {
    const summary = summaryMap.get(conversationId);
    const transcript = transcriptSummaryMap.get(conversationId);
    const parentConversationId =
      summary?.parentConversationId ?? parentByConversationId.get(conversationId) ?? null;
    const depth = summary?.nestingDepth ?? (parentConversationId ? 1 : 0);
    const agentId =
      conversationToAgentId.get(conversationId) ??
      summary?.agentName ??
      (parentConversationId ? "subagent" : "coordinator-agent");
    const rawTitle = summary?.title || summary?.preview || `Sesi ${conversationId.slice(0, 8)}`;
    const isKilled = killedConversationIds.has(conversationId) || Boolean(summary?.killed);
    const rawStatus = summary?.status || transcript?.lastStatus || "UNKNOWN";
    const status = isKilled
      ? "KILLED"
      : activeWaitingParentIds.has(conversationId) &&
          (rawStatus === "DONE" || rawStatus === "UNKNOWN")
        ? "WAITING"
        : rawStatus;

    nodes.push({
      conversationId,
      parentConversationId,
      agentId,
      title: redactSensitiveText(rawTitle.replace(/\s+/g, " ").trim()).slice(0, 120),
      depth,
      status,
      avgStepLatencyMs: transcript?.avgStepLatencyMs ?? null,
      stepCount: summary?.stepCount ?? transcript?.stepCount ?? 0,
    });
  }

  const nodeById = new Map(nodes.map((node) => [node.conversationId, node]));
  const prioritized = [...nodes].sort(
    (a, b) =>
      Number(isActiveDelegationStatus(b.status)) - Number(isActiveDelegationStatus(a.status)) ||
      a.depth - b.depth ||
      b.stepCount - a.stepCount,
  );

  const selected = new Map<string, DelegationTreeNode>();
  for (const node of prioritized) {
    if (selected.size >= MAX_DELEGATION_TREE_NODES) break;
    const chain: DelegationTreeNode[] = [];
    const visited = new Set<string>();
    let current: DelegationTreeNode | undefined = node;
    while (current && !selected.has(current.conversationId) && !visited.has(current.conversationId)) {
      visited.add(current.conversationId);
      chain.push(current);
      current = current.parentConversationId ? nodeById.get(current.parentConversationId) : undefined;
    }
    for (let index = chain.length - 1; index >= 0 && selected.size < MAX_DELEGATION_TREE_NODES; index -= 1) {
      selected.set(chain[index].conversationId, chain[index]);
    }
  }

  return Array.from(selected.values()).sort(
    (a, b) =>
      a.depth - b.depth ||
      Number(isActiveDelegationStatus(b.status)) - Number(isActiveDelegationStatus(a.status)) ||
      b.stepCount - a.stepCount,
  );
}

/**
 * Membaca file history.jsonl pada mount runtime untuk mendapatkan riwayat interaksi terbaru.
 */
async function readHistoryEntries(
  runtimePath: string,
  config: RuntimeConfig,
): Promise<HistoryEntry[]> {
  const historyPath = path.join(runtimePath, "history.jsonl");
  if (!(await isRealPathInsideRoot(runtimePath, historyPath))) return [];
  const cached = await readCachedParsedFile(
    historyPath,
    (raw) => parseJsonLines<RawHistoryLine>(raw),
    config.maxFileCache,
  );
  if (!cached) return [];

  const parsed = cached.value;
  return parsed
    .slice(-config.maxHistoryEntries)
    .reverse()
    .map((item, index): HistoryEntry => {
      const iso =
        isFiniteNumber(item.timestamp) && item.timestamp > 0
          ? toIsoTimestamp(item.timestamp)
          : null;
      const workspace = toOptionalString(item.workspace);
      const workspaceName = workspace ? path.basename(workspace) : "unknown";
      const conversationId = toOptionalString(item.conversationId);
      const displayTitle = toOptionalString(item.display) ?? "(tanpa judul)";
      const itemType = toOptionalString(item.type);
      return {
        id: conversationId ? `${conversationId}-${index}` : `history-${index}`,
        title: redactSensitiveText(displayTitle).slice(0, 140),
        status: itemType === "slash_command" ? "command" : "recorded",
        updatedAt: iso,
        updatedAtWib: iso ? formatWibTimestamp(iso) : "-",
        source: workspaceName,
      };
    });
}

/**
 * Menyaring subagent aktif yang bukan bagian dari agent permanen atau merupakan instans paralel tambahan.
 */
function buildEphemeralSubagents(
  evaluatedSubagents: Array<{
    record: SubagentRecord;
    agentId: string;
    subagentId: string;
    isStrictlyRunning: boolean;
    activity: ObservedAgentActivity;
  }>,
  permanentAgentIds: readonly string[],
  conversationToAgentId: Map<string, string>,
): RuntimeEphemeralSubagent[] {
  const permanentSet = new Set(permanentAgentIds);
  const hasPermanentList = permanentSet.size > 0;
  const activeItems = evaluatedSubagents
    .filter((item) => item.activity.isActive)
    .sort(
      (a, b) =>
        toEpochMs(b.activity.lastActiveAt) - toEpochMs(a.activity.lastActiveAt) ||
        a.subagentId.localeCompare(b.subagentId),
    );

  const activeCountByType = new Map<string, number>();
  const ephemeralSubagents: RuntimeEphemeralSubagent[] = [];

  for (const item of activeItems) {
    // Mengecualikan agent permanen peran tunggal agar tidak tampil sebagai subagent sementara.
    if (SINGLETON_PERMANENT_AGENT_IDS.has(item.agentId)) continue;

    const instanceNumber = (activeCountByType.get(item.agentId) ?? 0) + 1;
    const isNonPermanent = hasPermanentList && !permanentSet.has(item.agentId);
    const isExtraInstance = instanceNumber >= 2;
    // Menolak instans tambahan agent permanen non-tunggal apabila tidak benar-benar sedang berjalan.
    if (!isNonPermanent && isExtraInstance && !item.isStrictlyRunning) continue;

    activeCountByType.set(item.agentId, instanceNumber);
    if (!isNonPermanent && !isExtraInstance) continue;

    ephemeralSubagents.push({
      id: item.subagentId,
      agentType: item.agentId,
      label: instanceNumber === 1 ? item.agentId : `${item.agentId} #${instanceNumber}`,
      parentAgentId: conversationToAgentId.get(item.record.parentBrainId) ?? null,
      role: item.record.role ? redactSensitiveText(item.record.role) : null,
      activityKind: item.activity.activityKind,
      currentActivity: item.activity.currentActivity,
      targetFolder: item.activity.targetFolder,
      healthState: item.activity.healthState,
    });
  }

  return ephemeralSubagents;
}

/**
 * Mengumpulkan seluruh observasi operasional asli dari direktori runtime Antigravity secara read-only.
 */
async function collectRuntimeObservation(
  runtimePath: string,
  workspaceFolderNames: string[],
  config: RuntimeConfig,
  permanentAgentIds: readonly string[] = [],
  agentNameMap: ReadonlyMap<string, string> = new Map(),
): Promise<RuntimeObservation> {
  const mounted = await directoryExists(runtimePath);
  const agentActivities = new Map<string, ObservedAgentActivity>();

  if (!mounted) {
    return {
      mounted: false,
      agentActivities,
      ephemeralSubagents: [],
      tokenSeries: [],
      activeSessionId: null,
      activeSessionTitle: null,
      activeConversationCount: 0,
      progressItems: [],
      logEntries: [],
      historyEntries: [],
      workspaceToolEvents: [],
      activeChecklist: null,
      activeTaskTitle: null,
      delegationTree: [],
      pendingFeedback: { active: false, reason: null, updatedAtWib: null },
    };
  }

  const nowMs = Date.now();
  const workspaceFolderSet = new Set(workspaceFolderNames);
  const brainRoot = path.join(runtimePath, "brain");
  const [recentBrains, historyEntries] = await Promise.all([
    listRecentBrainDirs(brainRoot, config.maxRecentBrains),
    readHistoryEntries(runtimePath, config),
  ]);

  const subagentRecords: SubagentRecord[] = [];
  const seenSubagentIds = new Set<string>();
  const subagentConversationIds = new Set<string>();
  const parentBrainIdsWithSubagents = new Set<string>();
  const conversationToAgentId = new Map<string, string>();
  const parentByConversationId = new Map<string, string>();
  const brainDirMap = new Map<string, { id: string; mtimeMs: number }>(
    recentBrains.map((brain) => [brain.id, brain]),
  );

  // Menelusuri seluruh relasi parent-child secara iteratif dari subagents/*.json dan conversation_summaries.db.
  let frontier = recentBrains.map((brain) => brain.id);
  const visitedTraversal = new Set<string>(frontier);

  for (
    let depth = 0;
    depth < MAX_TRAVERSAL_DEPTH &&
    frontier.length > 0 &&
    visitedTraversal.size < MAX_TRAVERSED_CONVERSATIONS;
    depth += 1
  ) {
    const batchRecords: SubagentRecord[] = [];
    const [dbChildrenMap] = await Promise.all([
      readChildConversationIds(runtimePath, frontier),
      Promise.all(
        frontier.map(async (brainId) => {
          if (!isSafePathSegment(brainId)) return;
          const brainDir = path.join(brainRoot, brainId);
          if (!(await directoryExists(brainDir))) return;
          if (!(await isRealPathInsideRoot(brainRoot, brainDir))) return;
          await collectSubagentRecords(
            brainId,
            brainDir,
            config,
            batchRecords,
            subagentConversationIds,
            parentBrainIdsWithSubagents,
            conversationToAgentId,
            parentByConversationId,
          );
        }),
      ),
    ]);

    for (const record of batchRecords) {
      if (seenSubagentIds.has(record.subagentId)) continue;
      seenSubagentIds.add(record.subagentId);
      subagentRecords.push(record);
    }

    const discoveredChildren: Array<{ childId: string; parentId: string }> = [];
    for (const record of batchRecords) {
      if (!visitedTraversal.has(record.subagentId)) {
        discoveredChildren.push({ childId: record.subagentId, parentId: record.parentBrainId });
      }
    }
    for (const [parentId, childIds] of dbChildrenMap.entries()) {
      for (const childId of childIds) {
        if (!isSafePathSegment(childId)) continue;
        subagentConversationIds.add(childId);
        if (!parentByConversationId.has(childId)) {
          parentByConversationId.set(childId, parentId);
        }
        if (!visitedTraversal.has(childId)) {
          discoveredChildren.push({ childId, parentId });
        }
      }
    }

    const nextFrontier: string[] = [];
    const dirsToStat: string[] = [];
    for (const item of discoveredChildren) {
      if (visitedTraversal.size >= MAX_TRAVERSED_CONVERSATIONS) break;
      if (visitedTraversal.has(item.childId)) continue;
      visitedTraversal.add(item.childId);
      nextFrontier.push(item.childId);
      if (!brainDirMap.has(item.childId)) {
        dirsToStat.push(item.childId);
      }
    }

    if (dirsToStat.length > 0) {
      const statResults = await mapWithConcurrency(
        dirsToStat,
        STAT_CONCURRENCY_LIMIT,
        async (convId): Promise<{ id: string; mtimeMs: number } | null> => {
          if (!isSafePathSegment(convId)) return null;
          const dirPath = path.join(brainRoot, convId);
          if (!(await isRealPathInsideRoot(brainRoot, dirPath))) return null;
          const transcriptPath = path.join(dirPath, ".system_generated", "logs", "transcript.jsonl");
          const subagentsDir = path.join(dirPath, ".system_generated", "subagents");
          const [transcriptInfo, subagentsInfo] = await Promise.all([
            stat(transcriptPath).catch(() => null),
            stat(subagentsDir).catch(() => null),
          ]);
          const dirInfo = transcriptInfo ?? (await stat(dirPath).catch(() => null));
          if (!dirInfo) return null;
          return {
            id: convId,
            mtimeMs: Math.max(dirInfo.mtimeMs, subagentsInfo?.mtimeMs ?? 0),
          };
        },
      );
      for (const item of statResults) {
        if (item) brainDirMap.set(item.id, item);
      }
    }

    frontier = nextFrontier;
  }

  const allBrains = Array.from(brainDirMap.values()).sort((a, b) => b.mtimeMs - a.mtimeMs);
  const allConversationIds = Array.from(
    new Set([...allBrains.map((brain) => brain.id), ...subagentConversationIds]),
  );
  const summaryMap = await readConversationSummaries(runtimePath, allConversationIds);

  for (const [conversationId, summary] of summaryMap.entries()) {
    if (!conversationToAgentId.has(conversationId) && summary.agentName) {
      conversationToAgentId.set(conversationId, summary.agentName);
    }
    if (summary.parentConversationId && !parentByConversationId.has(conversationId)) {
      parentByConversationId.set(conversationId, summary.parentConversationId);
      subagentConversationIds.add(conversationId);
    }
  }
  for (const brain of allBrains) {
    if (
      !subagentConversationIds.has(brain.id) &&
      !parentByConversationId.has(brain.id) &&
      !conversationToAgentId.has(brain.id)
    ) {
      conversationToAgentId.set(brain.id, "coordinator-agent");
    }
  }

  const tokenSeries: TokenUsagePoint[] = [];
  const progressItems: ProgressItem[] = [];
  const logEntries: LogEntry[] = [];
  const workspaceToolEvents: WorkspaceToolEvent[] = [];
  const transcriptSummaryMap = new Map<string, BrainTranscriptSummary>();
  const brainLastValidModel = new Map<string, string>();
  const checklistCandidates: Array<{ checklist: ActiveChecklist; timestampMs: number }> = [];
  const askQuestionCandidates: Array<{ brainId: string; reason: string; timestampIso: string }> = [];

  subagentRecords.sort((a, b) => a.subagentId.localeCompare(b.subagentId));

  const [, evaluatedSubagents] = await Promise.all([
    Promise.all(
      allBrains.map((brain) => {
        const summary = summaryMap.get(brain.id);
        const parentId =
          summary?.parentConversationId ?? parentByConversationId.get(brain.id) ?? null;
        const agentId =
          conversationToAgentId.get(brain.id) ??
          summary?.agentName ??
          (parentId ? "subagent" : "coordinator-agent");
        const agentName = agentNameMap.get(agentId) ?? summary?.agentName ?? agentId;
        return readBrainTranscript(
          brain.id,
          path.join(brainRoot, brain.id),
          brain.mtimeMs,
          config.maxFileCache,
          config.maxLogEntries,
          summary,
          parentId,
          agentId,
          agentName,
          workspaceFolderSet,
          tokenSeries,
          progressItems,
          logEntries,
          workspaceToolEvents,
          transcriptSummaryMap,
          brainLastValidModel,
          checklistCandidates,
          askQuestionCandidates,
        );
      }),
    ),
    Promise.all(
      subagentRecords.map((record) =>
        evaluateSubagentRecord(
          brainRoot,
          record,
          summaryMap,
          conversationToAgentId,
          workspaceFolderSet,
          nowMs,
          config,
        ),
      ),
    ),
  ]);

  // Mewarisi label model valid terakhir dari transkrip yang sama atau sibling dalam pohon sesi sebelum fallback.
  const rootLastValidModel = new Map<string, { model: string; timestampMs: number }>();
  for (const [convId, model] of brainLastValidModel.entries()) {
    const rootId = resolveRootConversationId(convId, summaryMap, parentByConversationId);
    const tsMs = Math.max(
      brainDirMap.get(convId)?.mtimeMs ?? 0,
      toEpochMs(transcriptSummaryMap.get(convId)?.lastTimestampIso),
    );
    const existing = rootLastValidModel.get(rootId);
    if (!existing || tsMs >= existing.timestampMs) {
      rootLastValidModel.set(rootId, { model, timestampMs: tsMs });
    }
  }
  for (const point of tokenSeries) {
    if (point.model.length > 0) continue;
    const rootId = resolveRootConversationId(
      point.conversationId,
      summaryMap,
      parentByConversationId,
    );
    point.model =
      brainLastValidModel.get(point.conversationId) ??
      rootLastValidModel.get(rootId)?.model ??
      "unknown-model";
  }

  const subagentByConvId = new Map<
    string,
    { record: SubagentRecord; isStrictlyRunning: boolean; activity: ObservedAgentActivity }
  >();
  const killedConversationIds = new Set<string>();
  for (const [conversationId, summary] of summaryMap.entries()) {
    if (summary.killed) killedConversationIds.add(conversationId);
  }
  for (const item of evaluatedSubagents) {
    subagentByConvId.set(item.subagentId, item);
    if (item.record.state === "SUBAGENT_STATE_KILLED") {
      killedConversationIds.add(item.subagentId);
    }
  }

  const { activeWaitingParentIds, waitingTextByParentId } = collectActiveWaitingParents(
    subagentByConvId,
    killedConversationIds,
    summaryMap,
    parentByConversationId,
    conversationToAgentId,
    allBrains.length,
    nowMs,
  );

  const ephemeralSubagents = buildEphemeralSubagents(
    evaluatedSubagents,
    permanentAgentIds,
    conversationToAgentId,
  );

  evaluatedSubagents
    .sort(
      (a, b) =>
        toEpochMs(a.activity.lastActiveAt) - toEpochMs(b.activity.lastActiveAt) ||
        a.subagentId.localeCompare(b.subagentId),
    )
    .forEach((item) => {
      mergeAgentActivity(agentActivities, item.agentId, item.activity);
    });

  const primaryBrainId = await readCoordinatorActivity(
    brainRoot,
    allBrains,
    subagentConversationIds,
    summaryMap,
    conversationToAgentId,
    workspaceFolderSet,
    nowMs,
    config,
    agentActivities,
  );

  const artifactFeedback = await detectArtifactPendingFeedback(
    brainRoot,
    allBrains,
    config.maxFileCache,
    nowMs,
    config.activeWindowMs,
    primaryBrainId,
    summaryMap,
    transcriptSummaryMap,
  );

  tokenSeries.sort((a, b) => a.timestamp.localeCompare(b.timestamp));
  progressItems.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  applyWaitingStatusToProgressItems(progressItems, activeWaitingParentIds, killedConversationIds);
  logEntries.sort((a, b) => b.timestamp.localeCompare(a.timestamp));
  workspaceToolEvents.sort((a, b) => b.timestampMs - a.timestampMs);
  checklistCandidates.sort((a, b) => b.timestampMs - a.timestampMs);

  const eligibleAskCandidates = askQuestionCandidates
    .filter((candidate) =>
      isBrainFeedbackEligible(
        candidate.brainId,
        toEpochMs(candidate.timestampIso),
        nowMs,
        config.activeWindowMs,
        primaryBrainId,
        summaryMap,
        transcriptSummaryMap,
      ),
    )
    .sort((a, b) => toEpochMs(b.timestampIso) - toEpochMs(a.timestampIso));

  const latestAsk = eligibleAskCandidates[0] ?? null;
  const feedbackWinner =
    latestAsk && (!artifactFeedback || toEpochMs(latestAsk.timestampIso) >= toEpochMs(artifactFeedback.timestampIso))
      ? latestAsk
      : artifactFeedback;

  const pendingFeedback: PendingFeedbackState = feedbackWinner
    ? {
        active: true,
        reason: feedbackWinner.reason,
        updatedAtWib: formatWibTimestamp(feedbackWinner.timestampIso),
      }
    : { active: false, reason: null, updatedAtWib: null };

  applyWaitingCoordinatorState(
    agentActivities,
    primaryBrainId,
    activeWaitingParentIds,
    waitingTextByParentId,
    killedConversationIds,
    pendingFeedback,
  );

  // Menentukan sesi aktif root dan pohon conversationId aktif secara jujur tanpa data tiruan.
  const childrenByParent = new Map<string, Set<string>>();
  for (const convId of allConversationIds) {
    const parentId = summaryMap.get(convId)?.parentConversationId ?? parentByConversationId.get(convId);
    if (!parentId || parentId === convId) continue;
    const set = childrenByParent.get(parentId) ?? new Set<string>();
    set.add(convId);
    childrenByParent.set(parentId, set);
  }

  const rootCandidateIds = Array.from(
    new Set(
      allConversationIds.filter((convId) => {
        const parentId =
          summaryMap.get(convId)?.parentConversationId ?? parentByConversationId.get(convId);
        return !parentId && !subagentConversationIds.has(convId);
      }),
    ),
  );

  const activeRootCandidates: Array<{ id: string; treeIds: Set<string>; latestMs: number }> = [];
  for (const rootId of rootCandidateIds) {
    const treeIds = collectConversationTreeIds(rootId, childrenByParent);
    const active = isRootSessionTrulyActive(
      rootId,
      treeIds,
      primaryBrainId,
      agentActivities,
      activeWaitingParentIds,
      killedConversationIds,
      subagentByConvId,
      summaryMap,
      transcriptSummaryMap,
      brainDirMap,
      nowMs,
      config,
    );
    if (!active) continue;

    let latestMs = brainDirMap.get(rootId)?.mtimeMs ?? 0;
    for (const cid of treeIds) {
      latestMs = Math.max(
        latestMs,
        brainDirMap.get(cid)?.mtimeMs ?? 0,
        toEpochMs(transcriptSummaryMap.get(cid)?.lastTimestampIso),
      );
    }
    activeRootCandidates.push({ id: rootId, treeIds, latestMs });
  }

  activeRootCandidates.sort((a, b) => b.latestMs - a.latestMs || a.id.localeCompare(b.id));
  const selectedActiveRoot =
    (primaryBrainId
      ? activeRootCandidates.find((candidate) => candidate.id === primaryBrainId)
      : undefined) ??
    activeRootCandidates[0] ??
    null;

  const activeSessionId = selectedActiveRoot ? selectedActiveRoot.id : null;
  const activeSessionConvIds = selectedActiveRoot ? selectedActiveRoot.treeIds : new Set<string>();
  const activeConversationCount = activeSessionConvIds.size;

  if (activeSessionConvIds.size > 0) {
    for (const point of tokenSeries) {
      point.activeSession = activeSessionConvIds.has(point.conversationId);
    }
  }

  const rawActiveSessionTitle = activeSessionId
    ? (summaryMap.get(activeSessionId)?.title ?? summaryMap.get(activeSessionId)?.preview ?? null)
    : null;
  const validActiveSessionTitle =
    rawActiveSessionTitle && !isRawSlashCommandTitle(rawActiveSessionTitle)
      ? redactSensitiveText(rawActiveSessionTitle.replace(/\s+/g, " ").trim()).slice(0, 140)
      : null;

  const primaryTitle = primaryBrainId ? summaryMap.get(primaryBrainId)?.title : null;
  const validPrimaryTitle =
    primaryTitle && !isRawSlashCommandTitle(primaryTitle) ? primaryTitle : null;
  const fallbackSummaryTitle = allBrains
    .map((brain) => summaryMap.get(brain.id)?.title)
    .find((title): title is string => Boolean(title) && !isRawSlashCommandTitle(title));
  const fallbackHistoryTitle =
    historyEntries.find(
      (entry) =>
        entry.status !== "command" &&
        !isRawSlashCommandTitle(entry.title) &&
        entry.title !== "(tanpa judul)",
    )?.title ?? null;
  const activeTaskTitle = validPrimaryTitle
    ? redactSensitiveText(validPrimaryTitle).slice(0, 140)
    : fallbackSummaryTitle
      ? redactSensitiveText(fallbackSummaryTitle).slice(0, 140)
      : fallbackHistoryTitle;

  const activeSessionTitle = activeSessionId
    ? validActiveSessionTitle || activeTaskTitle || `Sesi ${activeSessionId.slice(0, 8)}`
    : null;

  const delegationTree = buildDelegationTree(
    allBrains,
    subagentConversationIds,
    summaryMap,
    conversationToAgentId,
    parentByConversationId,
    transcriptSummaryMap,
    activeWaitingParentIds,
    killedConversationIds,
  );

  return {
    mounted: true,
    agentActivities,
    ephemeralSubagents,
    tokenSeries,
    activeSessionId,
    activeSessionTitle,
    activeConversationCount,
    progressItems,
    logEntries: logEntries.slice(0, config.maxLogEntries),
    historyEntries,
    workspaceToolEvents,
    activeChecklist: checklistCandidates[0]?.checklist ?? null,
    activeTaskTitle,
    delegationTree,
    pendingFeedback,
  };
}

/**
 * Menghapus seluruh cache observasi runtime dan menaikkan versi generasi agar permintaan in-flight lama tidak menimpa cache terbaru.
 */
export function invalidateRuntimeObservationCache(): void {
  observationGeneration += 1;
  observationCache.clear();
  observationInFlight.clear();
}

/**
 * Mengambil observasi runtime dengan shared in-memory cache sesuai konfigurasi TTL dan pelindung generasi terhadap invalidasi.
 */
export async function readRuntimeObservation(
  runtimePath: string,
  workspaceFolderNames: string[] = [],
  permanentAgentIds: readonly string[] = [],
  agentNameMap: ReadonlyMap<string, string> = new Map(),
): Promise<RuntimeObservation> {
  const config = getRuntimeConfig();
  const nowMs = Date.now();
  const agentNamesKey = Array.from(agentNameMap.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([id, name]) => `${id}=${name}`)
    .join(",");
  const cacheKey = `${runtimePath}::${permanentAgentIds.join(",")}::${workspaceFolderNames.join(",")}::${agentNamesKey}`;
  const cached = observationCache.get(cacheKey);
  if (cached && cached.expiresAt > nowMs) {
    observationCache.delete(cacheKey);
    observationCache.set(cacheKey, cached);
    return cached.value;
  }

  const requestGeneration = observationGeneration;
  const inFlight = observationInFlight.get(cacheKey);
  if (inFlight && inFlight.generation === requestGeneration) {
    return inFlight.promise;
  }

  const pending = collectRuntimeObservation(
    runtimePath,
    workspaceFolderNames,
    config,
    permanentAgentIds,
    agentNameMap,
  )
    .then((observation) => {
      if (observationGeneration === requestGeneration) {
        setLruMapEntry(
          observationCache,
          cacheKey,
          {
            expiresAt: Date.now() + config.cacheTtlMs,
            value: observation,
          },
          MAX_OBSERVATION_CACHE,
        );
      }
      return observation;
    })
    .finally(() => {
      if (observationInFlight.get(cacheKey)?.promise === pending) {
        observationInFlight.delete(cacheKey);
      }
    });

  observationInFlight.set(cacheKey, { generation: requestGeneration, promise: pending });
  return pending;
}
