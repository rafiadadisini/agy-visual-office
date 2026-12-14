import { readAgentDefinitions } from "./agentDefinitions";
import { formatWibTimestamp, getRuntimeMountPath, getWorkspaceMountPath } from "./format";
import { readRuntimeObservation } from "./runtimeReaders";
import {
  buildModelTokenBreakdown,
  calculateCacheHitRatio,
  calculateTotalTokens,
} from "./tokenMetrics";
import type {
  RuntimeAgent,
  RuntimeConnection,
  RuntimeEphemeralSubagent,
  RuntimeSnapshot,
  WorkflowCycleState,
  WorkflowStageId,
} from "./types";
import { readWorkspaceActivities } from "./workspaceActivityReader";
import { readWorkspaceFolders } from "./workspaceFolders";

const WORKFLOW_STAGE_ORDER: WorkflowStageId[] = [
  "prompt",
  "delegation",
  "orchestration",
  "execution",
  "reporting",
  "delivery",
  "memory",
];

const WORKFLOW_STAGE_LABELS: Record<WorkflowStageId, string> = {
  idle: "Tidak ada siklus aktif",
  prompt: "Menerima Prompt Pengguna",
  delegation: "Delegasi ke Orkestrator & Pengawas",
  orchestration: "Orkestrasi & Pembagian Tugas",
  execution: "Eksekusi oleh Agent Spesialis",
  reporting: "Pelaporan Hasil ke Orkestrator",
  delivery: "Penyampaian Hasil ke Pengguna",
  memory: "Penyimpanan Wiki-Memory",
};

/**
 * Membentuk objek WorkflowCycleState lengkap dari pengenal tahap siklus aktif.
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
  const index = WORKFLOW_STAGE_ORDER.indexOf(stage);
  return {
    active: true,
    currentStage: stage,
    stageNumber: index + 1,
    stageLabel: WORKFLOW_STAGE_LABELS[stage],
    completedStages: WORKFLOW_STAGE_ORDER.slice(0, index),
  };
}

/**
 * Menentukan pengenal tahap siklus alur kerja aktif berdasarkan status runtime agent dan subagent efemeral.
 */
function resolveActiveWorkflowStage(
  agents: RuntimeAgent[],
  ephemeralSubagents: RuntimeEphemeralSubagent[],
): WorkflowStageId {
  const activeAgents = agents.filter((agent) => agent.status === "active");
  if (activeAgents.length === 0 && ephemeralSubagents.length === 0) return "idle";

  const coordinator = activeAgents.find((a) => a.tier === "utama" || a.id === "coordinator-agent");
  const orchestrator = activeAgents.find(
    (a) => a.tier === "orkestrator" || a.id === "orkestrator-agent",
  );
  const supervisor = activeAgents.find((a) => a.tier === "pengawas" || a.id === "pengawas-agent");
  const memoryActive = activeAgents.filter((a) => a.tier === "otomatis" || a.id.includes("memory"));
  const specialistsActive = activeAgents.filter((a) => a.tier === "spesialis");
  const ephemeralSpecialists = ephemeralSubagents.filter(
    (s) =>
      !s.agentType.includes("memory") &&
      s.agentType !== "orkestrator-agent" &&
      s.agentType !== "pengawas-agent",
  );

  if (memoryActive.length > 0 && specialistsActive.length === 0 && ephemeralSpecialists.length === 0) {
    return "memory";
  }

  if (specialistsActive.length > 0 || ephemeralSpecialists.length > 0) {
    const allReporting =
      ephemeralSpecialists.length === 0 &&
      specialistsActive.length > 0 &&
      specialistsActive.every(
        (s) =>
          s.activeInteraction?.kind === "message" &&
          (!orchestrator || s.activeInteraction.targetAgentId === orchestrator.id),
      );
    return allReporting ? "reporting" : "execution";
  }

  if (
    orchestrator &&
    (orchestrator.activeInteraction?.kind === "message" ||
      (Boolean(coordinator?.currentActivity?.includes("Menunggu hasil")) &&
        orchestrator.activityKind !== "orchestrating" &&
        coordinator !== undefined &&
        coordinator.undeliveredCount > 0))
  ) {
    return "reporting";
  }

  if (orchestrator) return "orchestration";

  if (
    supervisor ||
    coordinator?.activityKind === "orchestrating" ||
    coordinator?.activeInteraction?.kind === "delegation" ||
    Boolean(coordinator?.currentActivity?.includes("Menunggu hasil"))
  ) {
    return "delegation";
  }

  if (
    coordinator &&
    (Boolean(coordinator.currentActivity?.includes("Menunggu jawaban pengguna")) ||
      coordinator.undeliveredCount > 0)
  ) {
    return "delivery";
  }

  return "prompt";
}

/**
 * Menentukan status siklus alur kerja agent tahap 0 hingga 7 sesuai Pasal 1 AGENTS.md secara faktual.
 */
export function resolveWorkflowCycleState(
  agents: RuntimeAgent[],
  ephemeralSubagents: RuntimeEphemeralSubagent[],
): WorkflowCycleState {
  return buildWorkflowCycleState(resolveActiveWorkflowStage(agents, ephemeralSubagents));
}

/**
 * Menentukan status koneksi jujur berdasarkan ketersediaan mount workspace, mount runtime, dan keberadaan data.
 */
function buildConnectionStatus(
  workspaceMounted: boolean,
  runtimeMounted: boolean,
  hasAnyData: boolean,
): RuntimeConnection {
  if (!workspaceMounted && !runtimeMounted) {
    return {
      status: "disconnected",
      workspaceMounted: false,
      runtimeMounted: false,
      message: "Mount workspace dan runtime Antigravity tidak terdeteksi pada kontainer.",
    };
  }
  if (!workspaceMounted || !runtimeMounted) {
    const missing = !workspaceMounted ? "workspace" : "runtime Antigravity";
    return {
      status: "partial",
      workspaceMounted,
      runtimeMounted,
      message: `Koneksi parsial: mount ${missing} tidak tersedia pada kontainer.`,
    };
  }
  if (!hasAnyData) {
    return {
      status: "empty",
      workspaceMounted: true,
      runtimeMounted: true,
      message: "Kedua mount terhubung, namun belum ada data folder kerja maupun aktivitas runtime.",
    };
  }
  return {
    status: "connected",
    workspaceMounted: true,
    runtimeMounted: true,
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

  const [folderResult, definitions] = await Promise.all([
    readWorkspaceFolders(workspacePath),
    readAgentDefinitions(workspacePath),
  ]);
  const workspaceFolderNames = folderResult.folders.map((folder) => folder.name);
  const permanentAgentIds = definitions.map((def) => def.id);
  const agentNameMap = new Map<string, string>(definitions.map((def) => [def.id, def.name]));
  const observation = await readRuntimeObservation(
    runtimePath,
    workspaceFolderNames,
    permanentAgentIds,
    agentNameMap,
  );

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
      lastActiveAtWib: observed?.lastActiveAtWib ?? null,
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
    observation.ephemeralSubagents,
    now,
    observation.workspaceToolEvents,
  );
  const workflowCycle = resolveWorkflowCycleState(agents, observation.ephemeralSubagents);

  const hasAnyData =
    enrichment.folders.length > 0 ||
    agents.length > 0 ||
    observation.ephemeralSubagents.length > 0 ||
    tokenAvailable ||
    progressAvailable ||
    logsAvailable ||
    historyAvailable ||
    enrichment.activities.entries.length > 0;

  const connection = buildConnectionStatus(folderResult.mounted, observation.mounted, hasAnyData);

  return {
    generatedAt: now.toISOString(),
    generatedAtWib: formatWibTimestamp(now),
    connection,
    workspaceFolders: enrichment.folders,
    agents,
    ephemeralSubagents: observation.ephemeralSubagents,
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
