import { readdir } from "node:fs/promises";
import path from "node:path";
import type { ConversationSummaryRecord } from "./conversationSummaryReader";
import {
  countUndeliveredMessages,
  isPathInsideRoot,
  isPlainObject,
  isSafePathSegment,
  parseJsonLines,
  parseJsonObject,
  readCachedParsedFile,
} from "./fileCacheReader";
import { directoryExists, isRealPathInsideRoot } from "./format";
import type { RuntimeConfig } from "./runtimeConfig";
import {
  SUBAGENT_MID_TASK_WINDOW_MS,
  type EvaluatedSubagent,
  type ObservedAgentActivity,
  type SubagentRecord,
} from "./runtimeReaderTypes";
import {
  computeAvgStepLatencyMs,
  extractFullError,
  extractLastThinking,
  extractLatestInteraction,
  redactSensitiveText,
  resolveTranscriptActivity,
  toEpochMs,
  toOptionalString,
  type RawTranscriptLine,
} from "./runtimeTranscriptHelpers";
import type { AgentHealthState, RuntimeEphemeralSubagent } from "./types";

const SUBAGENT_RECENT_WINDOW_MS = 60_000;
const SUBAGENT_GENERIC_TRANSITION_WINDOW_MS = 15_000;

/**
 * Menyimpan himpunan ID agent permanen peran tunggal yang hanya berjalan satu instans per siklus.
 */
const SINGLETON_PERMANENT_AGENT_IDS = new Set<string>([
  "coordinator-agent",
  "orkestrator-agent",
  "pengawas-agent",
]);

interface RawSubagentFile {
  conversationId?: string;
  state?: string;
  subagentDescriptor?: {
    typeName?: string;
    role?: string;
  };
}

/**
 * Menentukan status kesehatan agent dari metadata subagent, ringkasan SQLite, dan status baris transkrip terakhir.
 */
export function resolveHealthState(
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
export function hasRunningOrWaitingStatus(value: string | null | undefined): boolean {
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
export function isMidTaskPendingNextTurn(lastLine: RawTranscriptLine | undefined): boolean {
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
 * Menggabungkan observasi aktivitas agent baru ke dalam peta aktivitas sehingga status aktif dan konteks terbaru tetap terjaga.
 */
export function mergeAgentActivity(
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
    discoveredRole: winner.discoveredRole ?? fallback.discoveredRole ?? null,
    lastActiveAt: latestActiveAt,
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
export async function collectSubagentRecords(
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
export async function evaluateSubagentRecord(
  brainRoot: string,
  record: SubagentRecord,
  summaryMap: Map<string, ConversationSummaryRecord>,
  conversationToAgentId: Map<string, string>,
  workspaceFolderSet: Set<string>,
  nowMs: number,
  config: RuntimeConfig,
): Promise<EvaluatedSubagent> {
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
      discoveredRole: record.role ? redactSensitiveText(record.role) : null,
      healthState,
      activityKind: isActive ? detail.activityKind : "idle",
      lastActiveAt: updatedIso,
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
 * Menyaring subagent aktif yang bukan bagian dari agent permanen atau merupakan instans paralel tambahan.
 */
export function buildEphemeralSubagents(
  evaluatedSubagents: EvaluatedSubagent[],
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
 * Membangun peta pencarian subagent dan himpunan conversationId berstatus killed dari hasil evaluasi serta ringkasan SQLite.
 */
export function indexEvaluatedSubagents(
  evaluatedSubagents: EvaluatedSubagent[],
  summaryMap: Map<string, ConversationSummaryRecord>,
): {
  subagentByConvId: Map<string, EvaluatedSubagent>;
  killedConversationIds: Set<string>;
} {
  const subagentByConvId = new Map<string, EvaluatedSubagent>();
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
  return { subagentByConvId, killedConversationIds };
}

/**
 * Mengurutkan hasil evaluasi subagent secara kronologis dan menggabungkannya ke dalam peta aktivitas agent.
 */
export function mergeEvaluatedSubagents(
  evaluatedSubagents: EvaluatedSubagent[],
  agentActivities: Map<string, ObservedAgentActivity>,
): void {
  evaluatedSubagents
    .sort(
      (a, b) =>
        toEpochMs(a.activity.lastActiveAt) - toEpochMs(b.activity.lastActiveAt) ||
        a.subagentId.localeCompare(b.subagentId),
    )
    .forEach((item) => {
      mergeAgentActivity(agentActivities, item.agentId, item.activity);
    });
}
