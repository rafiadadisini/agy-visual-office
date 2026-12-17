import {
  buildMainAgentOnlyDefinition,
  readAgentDefinitionsWithMeta,
} from "./agentDefinitions";
import { getRuntimeMountPath, getWorkspaceMountPath } from "./format";
import { getRuntimeConfig } from "./runtimeConfig";
import { readRuntimeObservation } from "./runtimeReaders";
import { getConfiguredTimeZone } from "./timezone";
import {
  buildModelTokenBreakdown,
  calculateCacheHitRatio,
  calculateTotalTokens,
} from "./tokenMetrics";
import type {
  PendingFeedbackState,
  RuntimeAgent,
  RuntimeConnection,
  RuntimeEphemeralSubagent,
  RuntimeSnapshot,
  WorkflowCycleState,
  WorkflowStageId,
} from "./types";
import { readWorkspaceActivities } from "./workspaceActivityReader";
import { readWorkspaceFolders } from "./workspaceFolders";

const ACTIVE_STAGE_ORDER: WorkflowStageId[] = [
  "active",
  "delegating",
  "waiting_input",
  "error",
];

const WORKFLOW_STAGE_LABELS: Record<WorkflowStageId, string> = {
  idle: "Idle",
  active: "Active",
  delegating: "Delegating",
  waiting_input: "Waiting Input",
  error: "Error",
};

/**
 * Membentuk objek WorkflowCycleState lengkap dari pengenal fase aktivitas generik.
 */
function buildWorkflowCycleState(stage: WorkflowStageId): WorkflowCycleState {
  if (stage === "idle") {
    return {
      active: false,
      currentStage: "idle",
      stageNumber: 0,
      stageLabel: WORKFLOW_STAGE_LABELS.idle,
      completedStages: [],
    };
  }
  const index = ACTIVE_STAGE_ORDER.indexOf(stage);
  return {
    active: true,
    currentStage: stage,
    stageNumber: index + 1,
    stageLabel: WORKFLOW_STAGE_LABELS[stage],
    completedStages: stage === "delegating" ? ["active"] : [],
  };
}

/**
 * Menentukan fase aktivitas generik berdasarkan kondisi aktual agent, subagent efemeral, dan status menunggu input.
 */
function resolveActiveWorkflowStage(
  agents: RuntimeAgent[],
  ephemeralSubagents: RuntimeEphemeralSubagent[],
  pendingFeedback?: PendingFeedbackState | null,
  nowMs: number = Date.now(),
  activeWindowMs: number = getRuntimeConfig().activeWindowMs,
): WorkflowStageId {
  const activeAgents = agents.filter((agent) => agent.status === "active");
  const hasRecentErrorAgent = agents.some((agent) => {
    if (agent.healthState !== "error" || !agent.lastActiveAt) return false;
    const lastActiveMs = Date.parse(agent.lastActiveAt);
    return Number.isFinite(lastActiveMs) && Math.max(0, nowMs - lastActiveMs) <= activeWindowMs;
  });

  if (
    activeAgents.some((agent) => agent.healthState === "error") ||
    ephemeralSubagents.some((sub) => sub.healthState === "error") ||
    hasRecentErrorAgent
  ) {
    return "error";
  }

  if (pendingFeedback?.active === true) {
    return "waiting_input";
  }

  if (
    ephemeralSubagents.length > 0 ||
    activeAgents.length > 1 ||
    activeAgents.some(
      (agent) =>
        agent.activeInteraction?.kind === "delegation" || agent.activityKind === "orchestrating",
    )
  ) {
    return "delegating";
  }

  if (activeAgents.length > 0) {
    return "active";
  }

  return "idle";
}

/**
 * Menentukan status fase aktivitas workspace secara faktual dari agent, subagent efemeral, dan permintaan feedback.
 */
export function resolveWorkflowCycleState(
  agents: RuntimeAgent[],
  ephemeralSubagents: RuntimeEphemeralSubagent[],
  pendingFeedback?: PendingFeedbackState | null,
  nowMs: number = Date.now(),
  activeWindowMs: number = getRuntimeConfig().activeWindowMs,
): WorkflowCycleState {
  return buildWorkflowCycleState(
    resolveActiveWorkflowStage(agents, ephemeralSubagents, pendingFeedback, nowMs, activeWindowMs),
  );
}

/**
 * Menentukan status koneksi jujur berdasarkan ketersediaan mount workspace, mount runtime, direktori agent, dan keberadaan data.
 */
function buildConnectionStatus(
  workspaceMounted: boolean,
  runtimeMounted: boolean,
  hasAnyData: boolean,
  agentsDirectoryFound: boolean,
): RuntimeConnection {
  if (!workspaceMounted && !runtimeMounted) {
    return {
      status: "disconnected",
      workspaceMounted: false,
      runtimeMounted: false,
      agentsDirectoryFound,
      message: "Mount workspace dan runtime Antigravity tidak terdeteksi pada kontainer.",
    };
  }
  if (!workspaceMounted || !runtimeMounted) {
    const missing = !workspaceMounted ? "workspace" : "runtime Antigravity";
    return {
      status: "partial",
      workspaceMounted,
      runtimeMounted,
      agentsDirectoryFound,
      message: `Koneksi parsial: mount ${missing} tidak tersedia pada kontainer.`,
    };
  }
  if (!hasAnyData) {
    return {
      status: "empty",
      workspaceMounted: true,
      runtimeMounted: true,
      agentsDirectoryFound,
      message: "Kedua mount terhubung, namun belum ada data folder kerja maupun aktivitas runtime.",
    };
  }
  return {
    status: "connected",
    workspaceMounted: true,
    runtimeMounted: true,
    agentsDirectoryFound,
    message: "Terhubung langsung ke mount workspace dan runtime Antigravity secara read-only.",
  };
}

/**
 * Membangun snapshot penuh kondisi workspace dan runtime Antigravity secara real-time tanpa data tiruan.
 */
export async function getRuntimeSnapshot(): Promise<RuntimeSnapshot> {
  const now = new Date();
  const workspacePath = getWorkspaceMountPath();
  const runtimePath = getRuntimeMountPath();

  const [folderResult, definitionMeta] = await Promise.all([
    readWorkspaceFolders(workspacePath),
    readAgentDefinitionsWithMeta(workspacePath),
  ]);
  const workspaceFolderNames = folderResult.folders.map((folder) => folder.name);
  const permanentAgentIds = definitionMeta.hasDirectoryDefinitions
    ? definitionMeta.definitions.map((def) => def.id)
    : [];
  const agentNameMap = new Map<string, string>(
    definitionMeta.definitions.map((def) => [def.id, def.name]),
  );
  if (!definitionMeta.hasDirectoryDefinitions && !agentNameMap.has("coordinator-agent")) {
    agentNameMap.set("coordinator-agent", "Main Agent");
  }
  const observation = await readRuntimeObservation(
    runtimePath,
    workspaceFolderNames,
    permanentAgentIds,
    agentNameMap,
  );
  const definitions = definitionMeta.hasDirectoryDefinitions
    ? definitionMeta.definitions
    : buildMainAgentOnlyDefinition(definitionMeta.definitions);
  const ephemeralSubagents = definitionMeta.hasDirectoryDefinitions
    ? observation.ephemeralSubagents
    : [];

  const agents: RuntimeAgent[] = definitions.map((def) => {
    const observed = observation.agentActivities.get(def.id);
    const isActive = Boolean(observed?.isActive);
    const lastActiveAt = observed?.lastActiveAt ?? null;
    return {
      id: def.id,
      name: def.name,
      nickname: def.nickname,
      role: def.role,
      tier: def.tier,
      status: isActive ? "active" : "idle",
      healthState: observed?.healthState ?? "normal",
      activityKind: isActive ? (observed?.activityKind ?? "thinking") : "idle",
      lastActiveAt,
      currentActivity: isActive ? (observed?.currentActivity ?? null) : null,
      fullError: observed?.fullError ?? null,
      activeInteraction: observed?.activeInteraction ?? null,
      undeliveredCount: observed?.undeliveredCount ?? 0,
      targetFile: observed?.targetFile ?? null,
      targetFolder: observed?.targetFolder ?? null,
      lastCommand: observed?.lastCommand ?? null,
      avgLatencyMs: observed?.avgLatencyMs ?? null,
      lastThinking: observed?.lastThinking ?? null,
    };
  });

  const activeAgents = agents.filter((agent) => agent.status === "active").length;
  const idleAgents = agents.length - activeAgents;

  const tokenAvailable = observation.tokenSeries.length > 0;
  const totalTokens = tokenAvailable
    ? observation.tokenSeries.reduce(
        (acc, point) =>
          acc +
          calculateTotalTokens(point.inputTokens, point.outputTokens, point.cacheReadTokens),
        0,
      )
    : null;
  const totalInputTokens = observation.tokenSeries.reduce((acc, point) => acc + point.inputTokens, 0);
  const totalCacheReadTokens = observation.tokenSeries.reduce(
    (acc, point) => acc + point.cacheReadTokens,
    0,
  );
  const cacheHitRatio = tokenAvailable
    ? calculateCacheHitRatio(totalInputTokens, totalCacheReadTokens)
    : null;
  const modelBreakdown = tokenAvailable ? buildModelTokenBreakdown(observation.tokenSeries) : [];
  const tokenNote = tokenAvailable
    ? `Terkumpul dari ${observation.tokenSeries.length} respons model pada transkrip sesi terbaru.`
    : observation.mounted
      ? "Belum ada catatan penggunaan token pada transkrip sesi terbaru."
      : "Mount runtime tidak terhubung sehingga data token tidak tersedia.";

  const progressAvailable = observation.progressItems.length > 0;
  const avgProgress = progressAvailable
    ? Math.round(
        observation.progressItems.reduce((acc, item) => acc + item.percentage, 0) /
          observation.progressItems.length,
      )
    : null;
  const progressNote = progressAvailable
    ? `Dihitung dari ${observation.progressItems.length} sesi percakapan terbaru pada brain/.`
    : observation.mounted
      ? "Belum ada sesi transkrip yang dapat dihitung progresnya."
      : "Mount runtime tidak terhubung sehingga data progres tidak tersedia.";

  const logsAvailable = observation.logEntries.length > 0;
  const logsNote = logsAvailable
    ? `Menampilkan ${observation.logEntries.length} catatan langkah terstruktur terbaru.`
    : observation.mounted
      ? "Belum ada entri log transkrip pada sesi terbaru."
      : "Mount runtime tidak terhubung sehingga log tidak tersedia.";

  const historyAvailable = observation.historyEntries.length > 0;
  const historyNote = historyAvailable
    ? `Menampilkan ${observation.historyEntries.length} riwayat interaksi terbaru dari history.jsonl.`
    : observation.mounted
      ? "File history.jsonl kosong atau belum memiliki entri."
      : "Mount runtime tidak terhubung sehingga riwayat tidak tersedia.";

  const enrichment = await readWorkspaceActivities(
    workspacePath,
    folderResult,
    agents,
    ephemeralSubagents,
    now,
    observation.workspaceToolEvents,
  );
  const workflowCycle = resolveWorkflowCycleState(
    agents,
    ephemeralSubagents,
    observation.pendingFeedback,
    now.getTime(),
    getRuntimeConfig().activeWindowMs,
  );

  const hasRegisteredAgents = definitionMeta.hasDirectoryDefinitions && agents.length > 0;
  const hasAnyData =
    enrichment.folders.length > 0 ||
    hasRegisteredAgents ||
    observation.agentActivities.size > 0 ||
    ephemeralSubagents.length > 0 ||
    tokenAvailable ||
    progressAvailable ||
    logsAvailable ||
    historyAvailable ||
    enrichment.activities.entries.length > 0;

  const connection = buildConnectionStatus(
    folderResult.mounted,
    observation.mounted,
    hasAnyData,
    definitionMeta.hasDirectoryDefinitions,
  );

  return {
    generatedAt: now.toISOString(),
    timezone: getConfiguredTimeZone(),
    connection,
    workspaceFolders: enrichment.folders,
    agents,
    ephemeralSubagents,
    telemetry: {
      totalAgents: agents.length,
      activeAgents,
      idleAgents,
      serverFolderCount: enrichment.folders.length,
      tokenUsage: {
        available: tokenAvailable,
        totalTokens,
        note: tokenNote,
      },
      progress: {
        available: progressAvailable,
        percentage: avgProgress,
        summary: progressNote,
      },
      runtimeSummary: connection.message,
    },
    tokenUsage: {
      available: tokenAvailable,
      series: observation.tokenSeries,
      cacheHitRatio,
      modelBreakdown,
      activeSessionId: observation.activeSessionId,
      activeSessionTitle: observation.activeSessionTitle,
      activeConversationCount: observation.activeConversationCount,
      note: tokenNote,
    },
    progress: {
      available: progressAvailable,
      items: observation.progressItems,
      note: progressNote,
    },
    logs: {
      available: logsAvailable,
      entries: observation.logEntries,
      note: logsNote,
    },
    history: {
      available: historyAvailable,
      entries: observation.historyEntries,
      note: historyNote,
    },
    workspaceActivities: enrichment.activities,
    workflowCycle,
    activeChecklist: observation.activeChecklist,
    activeTaskTitle: observation.activeTaskTitle,
    delegationTree: observation.delegationTree,
    pendingFeedback: observation.pendingFeedback,
  };
}
