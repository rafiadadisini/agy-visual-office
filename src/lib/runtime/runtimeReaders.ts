import path from "node:path";
import {
  applyWaitingCoordinatorState,
  applyWaitingStatusToProgressItems,
  collectActiveWaitingParents,
  readCoordinatorActivity,
  resolveActiveSessionMetadata,
} from "./activeSessionResolver";
import { buildDelegationTree, traverseConversationHierarchy } from "./delegationTreeBuilder";
import { resolvePendingFeedback } from "./feedbackDetector";
import { listRecentBrainDirs, setLruMapEntry } from "./fileCacheReader";
import { directoryExists } from "./format";
import { getRuntimeConfig, type RuntimeConfig } from "./runtimeConfig";
import type { ObservedAgentActivity, RuntimeObservation } from "./runtimeReaderTypes";
import {
  buildEphemeralSubagents,
  evaluateSubagentRecord,
  indexEvaluatedSubagents,
  mergeEvaluatedSubagents,
} from "./subagentEvaluator";
import {
  assignFallbackTokenModels,
  readAllBrainTranscripts,
  readHistoryEntries,
} from "./transcriptReader";

export type { ObservedAgentActivity, RuntimeObservation } from "./runtimeReaderTypes";

const MAX_OBSERVATION_CACHE = 16;

interface CachedObservation {
  expiresAt: number;
  value: RuntimeObservation;
}

interface ObservationInFlightEntry {
  generation: number;
  promise: Promise<RuntimeObservation>;
}

const observationCache = new Map<string, CachedObservation>();
const observationInFlight = new Map<string, ObservationInFlightEntry>();
let observationGeneration = 0;

/**
 * Membentuk objek RuntimeObservation kosong ketika direktori mount runtime tidak tersedia.
 */
function createEmptyObservation(): RuntimeObservation {
  return {
    mounted: false,
    agentActivities: new Map<string, ObservedAgentActivity>(),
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
    pendingFeedback: { active: false, reason: null, updatedAt: null },
  };
}

/**
 * Mengumpulkan seluruh observasi operasional asli dari direktori runtime Antigravity secara read-only.
 */
export async function collectRuntimeObservation(
  runtimePath: string,
  workspaceFolderNames: string[],
  config: RuntimeConfig,
  permanentAgentIds: readonly string[] = [],
  agentNameMap: ReadonlyMap<string, string> = new Map(),
): Promise<RuntimeObservation> {
  if (!(await directoryExists(runtimePath))) {
    return createEmptyObservation();
  }

  const nowMs = Date.now();
  const workspaceFolderSet = new Set(workspaceFolderNames);
  const brainRoot = path.join(runtimePath, "brain");
  const agentActivities = new Map<string, ObservedAgentActivity>();

  const [recentBrains, historyEntries] = await Promise.all([
    listRecentBrainDirs(brainRoot, config.maxRecentBrains),
    readHistoryEntries(runtimePath, config),
  ]);

  const hierarchy = await traverseConversationHierarchy(
    runtimePath,
    brainRoot,
    recentBrains,
    config,
  );

  const [transcriptData, evaluatedSubagents] = await Promise.all([
    readAllBrainTranscripts(
      brainRoot,
      hierarchy.allBrains,
      hierarchy.summaryMap,
      hierarchy.parentByConversationId,
      hierarchy.conversationToAgentId,
      agentNameMap,
      workspaceFolderSet,
      config,
    ),
    Promise.all(
      hierarchy.subagentRecords.map((record) =>
        evaluateSubagentRecord(
          brainRoot,
          record,
          hierarchy.summaryMap,
          hierarchy.conversationToAgentId,
          workspaceFolderSet,
          nowMs,
          config,
        ),
      ),
    ),
  ]);

  assignFallbackTokenModels(
    transcriptData.tokenSeries,
    transcriptData.brainLastValidModel,
    hierarchy.summaryMap,
    hierarchy.parentByConversationId,
    hierarchy.brainDirMap,
    transcriptData.transcriptSummaryMap,
  );

  const { subagentByConvId, killedConversationIds } = indexEvaluatedSubagents(
    evaluatedSubagents,
    hierarchy.summaryMap,
  );

  const { activeWaitingParentIds, waitingTextByParentId } = collectActiveWaitingParents(
    subagentByConvId,
    killedConversationIds,
    hierarchy.summaryMap,
    hierarchy.parentByConversationId,
    hierarchy.conversationToAgentId,
    hierarchy.allBrains.length,
    nowMs,
  );

  const ephemeralSubagents = buildEphemeralSubagents(
    evaluatedSubagents,
    permanentAgentIds,
    hierarchy.conversationToAgentId,
  );

  mergeEvaluatedSubagents(evaluatedSubagents, agentActivities);

  const primaryBrainId = await readCoordinatorActivity(
    brainRoot,
    hierarchy.allBrains,
    hierarchy.subagentConversationIds,
    hierarchy.summaryMap,
    hierarchy.conversationToAgentId,
    workspaceFolderSet,
    nowMs,
    config,
    agentActivities,
  );

  const pendingFeedback = await resolvePendingFeedback(
    brainRoot,
    hierarchy.allBrains,
    transcriptData.askQuestionCandidates,
    config.maxFileCache,
    nowMs,
    config.activeWindowMs,
    primaryBrainId,
    hierarchy.summaryMap,
    transcriptData.transcriptSummaryMap,
  );

  transcriptData.tokenSeries.sort((a, b) => a.timestamp.localeCompare(b.timestamp));
  transcriptData.progressItems.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  applyWaitingStatusToProgressItems(
    transcriptData.progressItems,
    activeWaitingParentIds,
    killedConversationIds,
  );
  transcriptData.logEntries.sort((a, b) => b.timestamp.localeCompare(a.timestamp));
  transcriptData.workspaceToolEvents.sort((a, b) => b.timestampMs - a.timestampMs);
  transcriptData.checklistCandidates.sort((a, b) => b.timestampMs - a.timestampMs);

  applyWaitingCoordinatorState(
    agentActivities,
    primaryBrainId,
    activeWaitingParentIds,
    waitingTextByParentId,
    killedConversationIds,
    pendingFeedback,
  );

  const sessionMeta = resolveActiveSessionMetadata(
    hierarchy.allBrains,
    hierarchy.allConversationIds,
    hierarchy.subagentConversationIds,
    hierarchy.summaryMap,
    hierarchy.parentByConversationId,
    primaryBrainId,
    agentActivities,
    activeWaitingParentIds,
    killedConversationIds,
    subagentByConvId,
    transcriptData.transcriptSummaryMap,
    hierarchy.brainDirMap,
    transcriptData.tokenSeries,
    historyEntries,
    nowMs,
    config,
  );

  const delegationTree = buildDelegationTree(
    hierarchy.allBrains,
    hierarchy.subagentConversationIds,
    hierarchy.summaryMap,
    hierarchy.conversationToAgentId,
    hierarchy.parentByConversationId,
    transcriptData.transcriptSummaryMap,
    activeWaitingParentIds,
    killedConversationIds,
  );

  return {
    mounted: true,
    agentActivities,
    ephemeralSubagents,
    tokenSeries: transcriptData.tokenSeries,
    activeSessionId: sessionMeta.activeSessionId,
    activeSessionTitle: sessionMeta.activeSessionTitle,
    activeConversationCount: sessionMeta.activeConversationCount,
    progressItems: transcriptData.progressItems,
    logEntries: transcriptData.logEntries.slice(0, config.maxLogEntries),
    historyEntries,
    workspaceToolEvents: transcriptData.workspaceToolEvents,
    activeChecklist: transcriptData.checklistCandidates[0]?.checklist ?? null,
    activeTaskTitle: sessionMeta.activeTaskTitle,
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
