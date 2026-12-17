import path from "node:path";
import { mapWithConcurrency } from "./asyncHelpers";
import {
  readChildConversationIds,
  readConversationSummaries,
  type ConversationSummaryRecord,
} from "./conversationSummaryReader";
import { isSafePathSegment, statBrainDirMetadata } from "./fileCacheReader";
import { directoryExists, isRealPathInsideRoot } from "./format";
import type { RuntimeConfig } from "./runtimeConfig";
import {
  MAX_TRAVERSAL_DEPTH,
  MAX_TRAVERSED_CONVERSATIONS,
  STAT_CONCURRENCY_LIMIT,
  type BrainDirEntry,
  type BrainTranscriptSummary,
  type ConversationHierarchyContext,
  type SubagentRecord,
} from "./runtimeReaderTypes";
import { redactSensitiveText } from "./runtimeTranscriptHelpers";
import { collectSubagentRecords } from "./subagentEvaluator";
import type { DelegationTreeNode } from "./types";

const MAX_DELEGATION_TREE_NODES = 40;

/**
 * Mengambil metadata direktori percakapan anak secara aman dengan batas konkurensi.
 */
async function statDiscoveredBrainDirs(
  brainRoot: string,
  dirsToStat: string[],
): Promise<BrainDirEntry[]> {
  if (dirsToStat.length === 0) return [];
  const statResults = await mapWithConcurrency(
    dirsToStat,
    STAT_CONCURRENCY_LIMIT,
    async (convId): Promise<BrainDirEntry | null> => {
      if (!isSafePathSegment(convId)) return null;
      const dirPath = path.join(brainRoot, convId);
      if (!(await isRealPathInsideRoot(brainRoot, dirPath))) return null;
      const entry = await statBrainDirMetadata(dirPath, convId);
      return entry ? { id: entry.id, mtimeMs: entry.mtimeMs } : null;
    },
  );
  return statResults.filter((item): item is BrainDirEntry => item !== null);
}

/**
 * Menelusuri seluruh relasi parent-child percakapan dari subagents/*.json dan conversation_summaries.db.
 */
export async function traverseConversationHierarchy(
  runtimePath: string,
  brainRoot: string,
  recentBrains: BrainDirEntry[],
  config: RuntimeConfig,
): Promise<ConversationHierarchyContext> {
  const subagentRecords: SubagentRecord[] = [];
  const seenSubagentIds = new Set<string>();
  const subagentConversationIds = new Set<string>();
  const parentBrainIdsWithSubagents = new Set<string>();
  const conversationToAgentId = new Map<string, string>();
  const parentByConversationId = new Map<string, string>();
  const brainDirMap = new Map<string, BrainDirEntry>(
    recentBrains.map((brain) => [brain.id, brain]),
  );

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

    const stattedDirs = await statDiscoveredBrainDirs(brainRoot, dirsToStat);
    for (const item of stattedDirs) {
      brainDirMap.set(item.id, item);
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

  subagentRecords.sort((a, b) => a.subagentId.localeCompare(b.subagentId));

  return {
    subagentRecords,
    subagentConversationIds,
    parentBrainIdsWithSubagents,
    conversationToAgentId,
    parentByConversationId,
    brainDirMap,
    allBrains,
    allConversationIds,
    summaryMap,
  };
}

/**
 * Menelusuri ID percakapan akar (root) dengan memanjat rantai parentConversationId sambil mencegah siklus tak terbatas.
 */
export function resolveRootConversationId(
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
export function collectConversationTreeIds(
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
export function buildDelegationTree(
  recentBrains: BrainDirEntry[],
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
    for (
      let index = chain.length - 1;
      index >= 0 && selected.size < MAX_DELEGATION_TREE_NODES;
      index -= 1
    ) {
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
