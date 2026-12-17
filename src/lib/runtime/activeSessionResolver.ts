import path from "node:path";
import type { ConversationSummaryRecord } from "./conversationSummaryReader";
import { collectConversationTreeIds } from "./delegationTreeBuilder";
import { countUndeliveredMessages, parseJsonLines, readCachedParsedFile } from "./fileCacheReader";
import { isRealPathInsideRoot } from "./format";
import type { RuntimeConfig } from "./runtimeConfig";
import {
  SUBAGENT_MID_TASK_WINDOW_MS,
  type BrainDirEntry,
  type BrainTranscriptSummary,
  type EvaluatedSubagent,
  type ObservedAgentActivity,
} from "./runtimeReaderTypes";
import {
  computeAvgStepLatencyMs,
  extractFullError,
  extractLastThinking,
  extractLatestInteraction,
  redactSensitiveText,
  resolveTranscriptActivity,
  toEpochMs,
  type RawTranscriptLine,
} from "./runtimeTranscriptHelpers";
import {
  hasRunningOrWaitingStatus,
  isMidTaskPendingNextTurn,
  mergeAgentActivity,
  resolveHealthState,
} from "./subagentEvaluator";
import type { HistoryEntry, PendingFeedbackState, ProgressItem, TokenUsagePoint } from "./types";

const PENGAWAS_CYCLE_WINDOW_MS = 1_800_000;
const MAX_WAITING_ACTIVITY_CHARS = 80;

/**
 * Memeriksa apakah teks judul merupakan slash command mentah seperti /resume agar tidak tampil sebagai judul tugas aktif.
 */
function isRawSlashCommandTitle(title: string | null | undefined): boolean {
  if (!title) return false;
  return /^\/[a-zA-Z0-9_-]+(?:\s|$)/.test(title.trim());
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
 * Mendeteksi status aktivitas real-time coordinator-agent dari transkrip sesi induk terbaru.
 */
export async function readCoordinatorActivity(
  brainRoot: string,
  recentBrains: BrainDirEntry[],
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
      discoveredRole: null,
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
    });
    return brain.id;
  }

  return null;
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
 * Mengaktifkan kandidat pengawas-agent terbaru untuk setiap induk yang sedang menunggu tanpa pengawas aktif.
 */
function activateCyclePengawasAgents(
  subagentByConvId: Map<string, EvaluatedSubagent>,
  activeWaitingParentIds: Set<string>,
  killedConversationIds: Set<string>,
  summaryMap: Map<string, ConversationSummaryRecord>,
  parentByConversationId: Map<string, string>,
  nowMs: number,
): void {
  const parentHasActivePengawas = new Set<string>();
  const latestPengawasByParent = new Map<
    string,
    { subagentId: string; entry: EvaluatedSubagent; lastActiveMs: number }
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

  for (const [parentId, candidate] of latestPengawasByParent.entries()) {
    if (parentHasActivePengawas.has(parentId)) continue;
    candidate.entry.activity.isActive = true;
    candidate.entry.activity.activityKind = "orchestrating";
    candidate.entry.activity.currentActivity = "Memantau kepatuhan siklus";
  }
}

/**
 * Mengumpulkan seluruh ID percakapan induk yang menunggu anak aktif serta mempropagasi status aktif dan isStrictlyRunning ke atas hierarki delegasi.
 */
export function collectActiveWaitingParents(
  subagentByConvId: Map<string, EvaluatedSubagent>,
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
      const parentId =
        summaryMap.get(convId)?.parentConversationId ?? parentByConversationId.get(convId);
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

  activateCyclePengawasAgents(
    subagentByConvId,
    activeWaitingParentIds,
    killedConversationIds,
    summaryMap,
    parentByConversationId,
    nowMs,
  );

  return { activeWaitingParentIds, waitingTextByParentId };
}

/**
 * Mempertahankan status aktif coordinator-agent ketika menunggu hasil delegasi subagent atau feedback pengguna.
 */
export function applyWaitingCoordinatorState(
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
export function applyWaitingStatusToProgressItems(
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
 * Memeriksa apakah suatu sesi akar memiliki aktivitas runtime yang benar-benar berjalan saat ini tanpa data tiruan.
 */
function isRootSessionTrulyActive(
  rootId: string,
  treeIds: Set<string>,
  primaryBrainId: string | null,
  agentActivities: Map<string, ObservedAgentActivity>,
  activeWaitingParentIds: Set<string>,
  killedConversationIds: Set<string>,
  subagentByConvId: Map<string, EvaluatedSubagent>,
  summaryMap: Map<string, ConversationSummaryRecord>,
  transcriptSummaryMap: Map<string, BrainTranscriptSummary>,
  brainDirMap: Map<string, BrainDirEntry>,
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
 * Menentukan sesi aktif root, jumlah percakapan aktif, label sesi, dan judul tugas aktif serta menandai titik token sesi aktif.
 */
export function resolveActiveSessionMetadata(
  allBrains: BrainDirEntry[],
  allConversationIds: string[],
  subagentConversationIds: Set<string>,
  summaryMap: Map<string, ConversationSummaryRecord>,
  parentByConversationId: Map<string, string>,
  primaryBrainId: string | null,
  agentActivities: Map<string, ObservedAgentActivity>,
  activeWaitingParentIds: Set<string>,
  killedConversationIds: Set<string>,
  subagentByConvId: Map<string, EvaluatedSubagent>,
  transcriptSummaryMap: Map<string, BrainTranscriptSummary>,
  brainDirMap: Map<string, BrainDirEntry>,
  tokenSeries: TokenUsagePoint[],
  historyEntries: HistoryEntry[],
  nowMs: number,
  config: RuntimeConfig,
): {
  activeSessionId: string | null;
  activeSessionTitle: string | null;
  activeConversationCount: number;
  activeTaskTitle: string | null;
} {
  const childrenByParent = new Map<string, Set<string>>();
  for (const convId of allConversationIds) {
    const parentId =
      summaryMap.get(convId)?.parentConversationId ?? parentByConversationId.get(convId);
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

  return {
    activeSessionId,
    activeSessionTitle,
    activeConversationCount,
    activeTaskTitle,
  };
}
