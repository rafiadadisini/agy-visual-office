"use client";

import type { ReactNode } from "react";
import { useEffect, useRef, useState } from "react";
import { RuntimeStatusState } from "@/components/RuntimeStatusState";
import { useTheme } from "@/components/ThemeProvider";
import type { RuntimeSnapshot } from "@/lib/runtime/types";
import {
  createOfficeSceneController,
  type OfficeSceneController,
} from "@/lib/three/officeScene";
import type {
  BlueprintInspectionData,
  OfficeAgentInput,
  OfficeEphemeralSubagentInput,
  OfficeServerFolderInput,
  OfficeWallboardData,
  SceneThemeMode,
} from "@/lib/three/types";

/**
 * Mendefinisikan properti komponen kanvas visualisasi kantor 3D yang tersinkronisasi dengan runtime.
 */
export interface OfficeCanvas3DProps {
  snapshot: RuntimeSnapshot | null;
  isLoading: boolean;
  streamError: string | null;
  onControllerReady: (controller: OfficeSceneController | null) => void;
  onTargetAgentChange: (agentId: string | null) => void;
  onTourModeChange?: (enabled: boolean) => void;
  onBlueprintInspect?: (data: BlueprintInspectionData | null) => void;
  onSelectAgent?: (agentId: string) => void;
  onSelectServerRack?: (folderName: string) => void;
}

/**
 * Memetakan data agent, folder kerja, live wallboard, dan subagent sementara dari snapshot runtime ke format input engine Three.js.
 */
function mapSnapshotToSceneInputs(snapshot: RuntimeSnapshot | null): {
  agents: OfficeAgentInput[];
  folders: OfficeServerFolderInput[];
  wallboard: OfficeWallboardData;
  ephemeralSubagents: OfficeEphemeralSubagentInput[];
} {
  if (!snapshot || snapshot.connection.status === "disconnected") {
    return {
      agents: [],
      folders: [],
      ephemeralSubagents: [],
      wallboard: {
        activeTaskTitle: null,
        activeAgents: 0,
        totalAgents: 0,
        connectionStatus: snapshot?.connection.status ?? "disconnected",
        generatedAtWib: snapshot?.generatedAtWib ?? "Terputus",
        activeWorks: [],
        activeChecklist: null,
        pendingFeedbackActive: false,
        workflowCycle: undefined,
        manualActivityFolders: [],
      },
    };
  }

  const agents: OfficeAgentInput[] = snapshot.agents.map((agent) => ({
    id: agent.id,
    name: agent.name,
    nickname: agent.nickname,
    status: agent.status,
    healthState: agent.healthState,
    role: agent.role,
    tier: agent.tier,
    currentActivity: agent.currentActivity,
    activityKind: agent.activityKind,
    activeInteraction: agent.activeInteraction,
    undeliveredCount: agent.undeliveredCount,
    targetFolder: agent.targetFolder,
  }));

  const folders: OfficeServerFolderInput[] = snapshot.workspaceFolders.map((folder) => ({
    name: folder.name,
    itemCount: folder.itemCount ?? undefined,
    kind: folder.kind,
    git: folder.git,
    manualActivityActive: folder.manualActivityActive,
    lastActivitySource: folder.lastActivitySource,
    lastActivitySummary: folder.lastActivitySummary,
    updatedAtWib: folder.updatedAtWib,
  }));

  const ephemeralSubagents: OfficeEphemeralSubagentInput[] = snapshot.ephemeralSubagents.map(
    (subagent) => ({
      id: subagent.id,
      agentType: subagent.agentType,
      label: subagent.label,
      parentAgentId: subagent.parentAgentId,
      activityKind: subagent.activityKind,
      currentActivity: subagent.currentActivity,
      targetFolder: subagent.targetFolder,
      healthState: subagent.healthState,
    }),
  );

  const activeWorks = agents
    .filter((agent) => agent.status === "active")
    .map((agent) => ({
      agentName: agent.nickname?.trim() || agent.name,
      activity: agent.currentActivity?.trim() || "Sedang bekerja",
    }));

  const manualActivityFolders = snapshot.workspaceFolders
    .filter((folder) => folder.manualActivityActive)
    .map((folder) => folder.name);

  const wallboard: OfficeWallboardData = {
    activeTaskTitle: snapshot.activeTaskTitle,
    activeAgents: snapshot.telemetry.activeAgents,
    totalAgents: snapshot.telemetry.totalAgents,
    connectionStatus: snapshot.connection.status,
    generatedAtWib: snapshot.generatedAtWib,
    activeWorks,
    activeChecklist: snapshot.activeChecklist,
    pendingFeedbackActive: snapshot.pendingFeedback.active,
    workflowCycle: snapshot.workflowCycle,
    manualActivityFolders,
  };

  return { agents, folders, wallboard, ephemeralSubagents };
}

/**
 * Menentukan pesan status jujur non-destruktif untuk ditampilkan di atas kanvas 3D bila diperlukan.
 */
function resolveCanvasStatusNotice(
  snapshot: RuntimeSnapshot | null,
  isLoading: boolean,
  streamError: string | null,
): {
  variant: "waiting" | "empty" | "error";
  title: string;
  description: string;
  compact: boolean;
} | null {
  if (isLoading && !snapshot) {
    return {
      variant: "waiting",
      title: "Menghubungkan ke Runtime",
      description: "Memuat data agent dan folder kerja asli dari backend secara real-time.",
      compact: true,
    };
  }

  if (snapshot?.connection.status === "disconnected") {
    return {
      variant: "error",
      title: "Koneksi Runtime Terputus",
      description:
        snapshot.connection.message ||
        "Mount workspace dan runtime Antigravity tidak terdeteksi. Tidak ada avatar atau rak server dummy yang dirender.",
      compact: false,
    };
  }

  if (streamError && !snapshot) {
    return {
      variant: "error",
      title: "Gagal Terhubung ke Backend Runtime",
      description: streamError,
      compact: false,
    };
  }

  if (snapshot?.connection.status === "empty") {
    return {
      variant: "empty",
      title: "Belum Ada Data Operasional",
      description:
        snapshot.connection.message ||
        "Workspace terhubung, namun belum ditemukan agent maupun folder kerja aktif pada runtime.",
      compact: true,
    };
  }

  if (streamError && snapshot) {
    return {
      variant: "error",
      title: "Aliran SSE Terputus Sementara",
      description: streamError,
      compact: true,
    };
  }

  return null;
}

/**
 * Merender kanvas WebGL kantor 3D prosedural penuh dengan sinkronisasi tema, data runtime real-time, dan status jujur.
 */
export function OfficeCanvas3D({
  snapshot,
  isLoading,
  streamError,
  onControllerReady,
  onTargetAgentChange,
  onTourModeChange,
  onBlueprintInspect,
  onSelectAgent,
  onSelectServerRack,
}: Readonly<OfficeCanvas3DProps>): ReactNode {
  const { theme } = useTheme();
  const [webglError, setWebglError] = useState<string | null>(null);
  const [contextLost, setContextLost] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const controllerRef = useRef<OfficeSceneController | null>(null);
  const onControllerReadyRef = useRef(onControllerReady);
  const onTargetAgentChangeRef = useRef(onTargetAgentChange);
  const onTourModeChangeRef = useRef(onTourModeChange);
  const onBlueprintInspectRef = useRef(onBlueprintInspect);
  const onSelectAgentRef = useRef(onSelectAgent);
  const onSelectServerRackRef = useRef(onSelectServerRack);
  const latestSnapshotRef = useRef(snapshot);
  const appliedThemeRef = useRef<SceneThemeMode | null>(null);
  const lastSyncedSnapshotRef = useRef<typeof snapshot | undefined>(undefined);

  useEffect(() => {
    onControllerReadyRef.current = onControllerReady;
  }, [onControllerReady]);

  useEffect(() => {
    onTargetAgentChangeRef.current = onTargetAgentChange;
  }, [onTargetAgentChange]);

  useEffect(() => {
    onTourModeChangeRef.current = onTourModeChange;
  }, [onTourModeChange]);

  useEffect(() => {
    onBlueprintInspectRef.current = onBlueprintInspect;
  }, [onBlueprintInspect]);

  useEffect(() => {
    onSelectAgentRef.current = onSelectAgent;
  }, [onSelectAgent]);

  useEffect(() => {
    onSelectServerRackRef.current = onSelectServerRack;
  }, [onSelectServerRack]);

  useEffect(() => {
    latestSnapshotRef.current = snapshot;
  }, [snapshot]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) {
      return;
    }

    let isActive = true;
    const initialTheme: SceneThemeMode = document.documentElement.classList.contains("dark")
      ? "dark"
      : "light";

    let controller: OfficeSceneController;
    try {
      controller = createOfficeSceneController(container, {
        theme: initialTheme,
        onTargetAgentChange: (agentId) => {
          onTargetAgentChangeRef.current(agentId);
        },
        onTourModeChange: (enabled) => {
          onTourModeChangeRef.current?.(enabled);
        },
        onBlueprintInspect: (data) => {
          onBlueprintInspectRef.current?.(data);
        },
        onSelectAgent: (agentId) => {
          onSelectAgentRef.current?.(agentId);
        },
        onSelectServerRack: (folderName) => {
          onSelectServerRackRef.current?.(folderName);
        },
        onContextStatusChange: (lost) => {
          if (isActive) {
            setContextLost(lost);
          }
        },
      });
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : "Perangkat atau browser Anda tidak mendukung rendering WebGL 3D.";
      queueMicrotask(() => {
        if (isActive) {
          setWebglError(message);
        }
      });
      onControllerReadyRef.current(null);
      return () => {
        isActive = false;
      };
    }

    controllerRef.current = controller;
    appliedThemeRef.current = initialTheme;
    onControllerReadyRef.current(controller);

    const initialInputs = mapSnapshotToSceneInputs(latestSnapshotRef.current);
    controller.syncData(
      initialInputs.agents,
      initialInputs.folders,
      initialInputs.wallboard,
      initialInputs.ephemeralSubagents,
    );
    lastSyncedSnapshotRef.current = latestSnapshotRef.current;

    return () => {
      isActive = false;
      onControllerReadyRef.current(null);
      controller.dispose();
      controllerRef.current = null;
      appliedThemeRef.current = null;
      lastSyncedSnapshotRef.current = undefined;
    };
  }, []);

  useEffect(() => {
    if (appliedThemeRef.current === theme) {
      return;
    }
    appliedThemeRef.current = theme;
    controllerRef.current?.setTheme(theme);
  }, [theme]);

  useEffect(() => {
    const controller = controllerRef.current;
    if (!controller || lastSyncedSnapshotRef.current === snapshot) {
      return;
    }
    lastSyncedSnapshotRef.current = snapshot;
    const { agents, folders, wallboard, ephemeralSubagents } = mapSnapshotToSceneInputs(snapshot);
    controller.syncData(agents, folders, wallboard, ephemeralSubagents);
  }, [snapshot]);

  const statusNotice = webglError
    ? {
        variant: "error" as const,
        title: "WebGL Tidak Tersedia",
        description: webglError,
        compact: false,
      }
    : contextLost
      ? {
          variant: "error" as const,
          title: "Konteks WebGL Terputus",
          description:
            "Browser menghentikan sementara konteks grafis 3D. Menunggu pemulihan otomatis atau muat ulang halaman.",
          compact: false,
        }
      : resolveCanvasStatusNotice(snapshot, isLoading, streamError);

  return (
    <div className="relative h-full w-full overflow-hidden">
      <div
        ref={containerRef}
        aria-label="Kanvas visualisasi 3D kantor newagy-studio"
        className="h-full w-full touch-none select-none cursor-grab active:cursor-grabbing"
      />

      {statusNotice && (
        <div
          className={`pointer-events-none absolute inset-x-4 z-10 flex justify-center ${
            statusNotice.compact ? "top-24" : "inset-y-0 items-center"
          }`}
        >
          <div className="pointer-events-auto w-full max-w-md">
            <RuntimeStatusState
              variant={statusNotice.variant}
              title={statusNotice.title}
              description={statusNotice.description}
            />
          </div>
        </div>
      )}
    </div>
  );
}
