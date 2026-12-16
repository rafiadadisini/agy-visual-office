"use client";

import type { ReactNode } from "react";
import { useEffect, useRef, useState } from "react";
import { useLocale } from "@/components/LocaleProvider";
import { RuntimeStatusState } from "@/components/RuntimeStatusState";
import { useTheme } from "@/components/ThemeProvider";
import { formatLocaleTimestamp } from "@/components/localeFormat";
import type { I18nDictionary, Locale } from "@/lib/i18n";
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
function mapSnapshotToSceneInputs(
  snapshot: RuntimeSnapshot | null,
  locale: Locale,
  t: I18nDictionary,
): {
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
        generatedAtLabel: formatLocaleTimestamp(
          snapshot?.generatedAt,
          locale,
          snapshot?.timezone,
          t.homepage.canvasDisconnectedFallback,
        ),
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
      activity: agent.currentActivity?.trim() || t.homepage.canvasWorkingFallback,
    }));

  const manualActivityFolders = snapshot.workspaceFolders
    .filter((folder) => folder.manualActivityActive)
    .map((folder) => folder.name);

  const wallboard: OfficeWallboardData = {
    activeTaskTitle: snapshot.activeTaskTitle,
    activeAgents: snapshot.telemetry.activeAgents,
    totalAgents: snapshot.telemetry.totalAgents,
    connectionStatus: snapshot.connection.status,
    generatedAtLabel: formatLocaleTimestamp(snapshot.generatedAt, locale, snapshot.timezone, "-"),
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
  t: I18nDictionary,
): {
  variant: "waiting" | "empty" | "error";
  title: string;
  description: string;
  compact: boolean;
} | null {
  if (isLoading && !snapshot) {
    return {
      variant: "waiting",
      title: t.homepage.status.connectingTitle,
      description: t.homepage.status.connectingDescription,
      compact: true,
    };
  }

  if (snapshot?.connection.status === "disconnected") {
    return {
      variant: "error",
      title: t.homepage.status.disconnectedTitle,
      description: snapshot.connection.message || t.homepage.status.disconnectedDescriptionFallback,
      compact: false,
    };
  }

  if (streamError && !snapshot) {
    return {
      variant: "error",
      title: t.homepage.status.backendErrorTitle,
      description: streamError,
      compact: false,
    };
  }

  if (snapshot?.connection.status === "empty") {
    return {
      variant: "empty",
      title: t.homepage.status.emptyTitle,
      description: snapshot.connection.message || t.homepage.status.emptyDescriptionFallback,
      compact: true,
    };
  }

  if (streamError && snapshot) {
    return {
      variant: "error",
      title: t.homepage.status.sseInterruptedTitle,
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
  const { locale, t } = useLocale();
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
  const latestLocaleRef = useRef(locale);
  const latestDictionaryRef = useRef(t);
  const appliedThemeRef = useRef<SceneThemeMode | null>(null);
  const lastSyncedSnapshotRef = useRef<typeof snapshot | undefined>(undefined);
  const lastSyncedLocaleRef = useRef<Locale | undefined>(undefined);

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
    latestLocaleRef.current = locale;
    latestDictionaryRef.current = t;
  }, [locale, t]);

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
        locale: latestLocaleRef.current,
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
      const message = error instanceof Error ? error.message : "";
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

    const initialLocale = latestLocaleRef.current;
    const initialInputs = mapSnapshotToSceneInputs(
      latestSnapshotRef.current,
      initialLocale,
      latestDictionaryRef.current,
    );
    controller.syncData(
      initialInputs.agents,
      initialInputs.folders,
      initialInputs.wallboard,
      initialInputs.ephemeralSubagents,
    );
    lastSyncedSnapshotRef.current = latestSnapshotRef.current;
    lastSyncedLocaleRef.current = initialLocale;

    return () => {
      isActive = false;
      onControllerReadyRef.current(null);
      controller.dispose();
      controllerRef.current = null;
      appliedThemeRef.current = null;
      lastSyncedSnapshotRef.current = undefined;
      lastSyncedLocaleRef.current = undefined;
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
    const localeChanged = lastSyncedLocaleRef.current !== locale;
    const snapshotChanged = lastSyncedSnapshotRef.current !== snapshot;
    if (!controller || (!localeChanged && !snapshotChanged)) {
      return;
    }
    if (localeChanged) {
      controller.setLocale(locale);
    }
    lastSyncedSnapshotRef.current = snapshot;
    lastSyncedLocaleRef.current = locale;
    const { agents, folders, wallboard, ephemeralSubagents } = mapSnapshotToSceneInputs(
      snapshot,
      locale,
      t,
    );
    controller.syncData(agents, folders, wallboard, ephemeralSubagents);
  }, [snapshot, locale, t]);

  const statusNotice =
    webglError !== null
      ? {
          variant: "error" as const,
          title: t.homepage.status.webglUnavailableTitle,
          description: webglError || t.homepage.status.webglUnavailableFallback,
          compact: false,
        }
      : contextLost
        ? {
            variant: "error" as const,
            title: t.homepage.status.webglLostTitle,
            description: t.homepage.status.webglLostDescription,
            compact: false,
          }
        : resolveCanvasStatusNotice(snapshot, isLoading, streamError, t);

  return (
    <div className="relative h-full w-full overflow-hidden">
      <div
        ref={containerRef}
        data-office-canvas="true"
        aria-label={t.homepage.canvasAriaLabel}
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
