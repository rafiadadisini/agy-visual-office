"use client";

import type { ComponentType, ReactNode } from "react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { useLocale } from "@/components/LocaleProvider";
import { OfficeCanvas3D, type OfficeCanvas3DProps } from "@/components/OfficeCanvas3D";
import { Sidebar } from "@/components/Sidebar";
import { AgentInspectorDrawer } from "@/components/floating/AgentInspectorDrawer";
import { BlueprintControlMenu } from "@/components/floating/BlueprintControlMenu";
import {
  CameraControlMenu,
  type CameraControlPanel,
} from "@/components/floating/CameraControlMenu";
import { RackInspectorDrawer } from "@/components/floating/RackInspectorDrawer";
import { SidebarTrigger } from "@/components/floating/SidebarTrigger";
import { TelemetryWidget } from "@/components/floating/TelemetryWidget";
import { ViewportControlMenu } from "@/components/floating/ViewportControlMenu";
import { DASHBOARD_ICONS } from "@/lib/icons";
import { useRuntimeStream } from "@/lib/runtime/useRuntimeStream";
import type { OfficeSceneController } from "@/lib/three/officeScene";
import type { BlueprintInspectionData, CameraTourMode, OfficeAreaId } from "@/lib/three/types";

type ActiveControlPanel = Exclude<CameraControlPanel, null> | "blueprint" | "area" | null;

const ZOOM_IN_FACTOR = 0.82;
const ZOOM_OUT_FACTOR = 1.22;

type OfficeCanvasWithTourProp = ComponentType<
  OfficeCanvas3DProps & {
    onTourModeChange?: (enabled: boolean) => void;
  }
>;

const OfficeCanvasView = OfficeCanvas3D as OfficeCanvasWithTourProp;

/**
 * Merender halaman utama Homepage 3D dengan kanvas WebGL real-time penuh, kontrol kamera 3D, floating menu, dan drawer Sidebar.
 */
export function HomepageShell(): ReactNode {
  const { t } = useLocale();
  const { snapshot, isLoading, streamError } = useRuntimeStream();
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [selectedAgentId, setSelectedAgentId] = useState<string | null>(null);
  const [selectedRackName, setSelectedRackName] = useState<string | null>(null);
  const [followedAgentId, setFollowedAgentId] = useState<string | null>(null);
  const [tourMode, setTourMode] = useState<CameraTourMode>("none");
  const [activeTourAgentId, setActiveTourAgentId] = useState<string | null>(null);
  const [activeControlPanel, setActiveControlPanel] = useState<ActiveControlPanel>(null);
  const [areFloatingMenusHidden, setAreFloatingMenusHidden] = useState(false);
  const [isBlueprintMode, setIsBlueprintMode] = useState(false);
  const [blueprintInspection, setBlueprintInspection] = useState<BlueprintInspectionData | null>(
    null,
  );
  const [prevIsDisconnected, setPrevIsDisconnected] = useState(false);
  const [isAgentsWarningDismissed, setIsAgentsWarningDismissed] = useState(false);

  const controllerRef = useRef<OfficeSceneController | null>(null);
  const followedAgentIdRef = useRef<string | null>(null);
  const tourModeRef = useRef<CameraTourMode>("none");
  const isBlueprintModeRef = useRef(false);

  const agents = useMemo(
    () => (snapshot?.connection.status === "disconnected" ? [] : (snapshot?.agents ?? [])),
    [snapshot],
  );
  const workspaceFolders = useMemo(
    () => (snapshot?.connection.status === "disconnected" ? [] : (snapshot?.workspaceFolders ?? [])),
    [snapshot],
  );
  const connectionStatus = snapshot?.connection.status ?? (streamError ? "disconnected" : null);
  const isDisconnected = connectionStatus === "disconnected";

  if (prevIsDisconnected !== isDisconnected) {
    setPrevIsDisconnected(isDisconnected);
    if (isDisconnected) {
      setTourMode("none");
      setFollowedAgentId(null);
      setActiveTourAgentId(null);
      setActiveControlPanel((current) => (current === "tour" ? null : current));
    }
  }

  /**
   * Menyimpan referensi controller Three.js saat kanvas 3D siap dan menyinkronkan ulang state kamera serta blueprint.
   */
  const handleControllerReady = useCallback((controller: OfficeSceneController | null): void => {
    controllerRef.current = controller;
    if (!controller) {
      return;
    }

    if (isBlueprintModeRef.current) {
      controller.setBlueprintMode(true);
    }

    if (tourModeRef.current !== "none") {
      controller.setTourMode(tourModeRef.current);
      setActiveTourAgentId(controller.getActiveTargetAgentId() ?? null);
      return;
    }

    if (followedAgentIdRef.current !== null) {
      controller.followAgent(followedAgentIdRef.current);
      setActiveTourAgentId(followedAgentIdRef.current);
    }
  }, []);

  /**
   * Menyimpan data inspeksi grid dan objek terbaru dari controller 3D saat Mode Blueprint aktif.
   */
  const handleBlueprintInspect = useCallback((data: BlueprintInspectionData | null): void => {
    setBlueprintInspection(data);
  }, []);

  /**
   * Mengaktifkan atau menonaktifkan Mode Blueprint pada antarmuka sekaligus lapisan grid scene 3D.
   */
  const handleToggleBlueprintMode = useCallback((): void => {
    const nextState = !isBlueprintModeRef.current;
    isBlueprintModeRef.current = nextState;
    setIsBlueprintMode(nextState);
    if (nextState) {
      setActiveControlPanel("blueprint");
    } else {
      setBlueprintInspection(null);
      setActiveControlPanel((current) => (current === "blueprint" ? null : current));
    }
    controllerRef.current?.setBlueprintMode(nextState);
  }, []);

  /**
   * Membuka atau menutup panel pop-over kamera secara eksklusif terhadap panel kontrol lain.
   */
  const handleToggleCameraPanel = useCallback(
    (panel: Exclude<CameraControlPanel, null>): void => {
      setActiveControlPanel((current) => (current === panel ? null : panel));
    },
    [],
  );

  /**
   * Menutup panel pop-over kontrol yang sedang aktif di area floating menu.
   */
  const handleCloseControlPanel = useCallback((): void => {
    setActiveControlPanel(null);
  }, []);

  /**
   * Membalik status tampilan floating menu dan menutup panel kontrol aktif saat menu disembunyikan.
   */
  const handleToggleFloatingMenus = useCallback((): void => {
    const nextHidden = !areFloatingMenusHidden;
    setAreFloatingMenusHidden(nextHidden);
    if (nextHidden) {
      setActiveControlPanel(null);
    }
  }, [areFloatingMenusHidden]);

  /**
   * Membuka kembali HUD inspeksi blueprint sambil menutup panel kontrol lain yang terbuka.
   */
  const handleOpenBlueprintHud = useCallback((): void => {
    setActiveControlPanel("blueprint");
  }, []);

  /**
   * Membuka atau menutup menu pilihan fokus area 3D secara eksklusif.
   */
  const handleToggleAreaMenu = useCallback((): void => {
    setActiveControlPanel((current) => (current === "area" ? null : "area"));
  }, []);

  /**
   * Melepas kunci sel inspeksi Mode Blueprint pada antarmuka dan controller scene 3D.
   */
  const handleClearBlueprintPin = useCallback((): void => {
    setBlueprintInspection(null);
    controllerRef.current?.clearBlueprintPin();
  }, []);

  /**
   * Menyinkronkan perubahan target agent dari controller 3D ke state antarmuka kontrol kamera.
   */
  const handleTargetAgentChange = useCallback((agentId: string | null): void => {
    setActiveTourAgentId(agentId);
    if (tourModeRef.current === "none") {
      followedAgentIdRef.current = agentId;
      setFollowedAgentId(agentId);
    }
  }, []);

  /**
   * Mengunci atau melepas pelacakan kamera 3D pada satu agent spesifik secara manual.
   */
  const handleFollowAgent = useCallback(
    (agentId: string | null): void => {
      if (isDisconnected && agentId !== null) {
        return;
      }
      tourModeRef.current = "none";
      followedAgentIdRef.current = agentId;
      setTourMode("none");
      setFollowedAgentId(agentId);
      setActiveTourAgentId(agentId);
      controllerRef.current?.followAgent(agentId);
    },
    [isDisconnected],
  );

  /**
   * Menyinkronkan perubahan status mode tur dari kanvas 3D ke state antarmuka kontrol kamera.
   */
  const handleTourModeChange = useCallback((enabled: boolean): void => {
    if (!enabled) {
      tourModeRef.current = "none";
      setTourMode("none");
      setActiveTourAgentId(null);
    }
  }, []);

  /**
   * Mengaktifkan mode tur kamera otomatis (Auto Follow atau Follow Agent Aktif) dengan interval 15 detik.
   */
  const handleSelectTourMode = useCallback(
    (mode: CameraTourMode): void => {
      if (isDisconnected) {
        return;
      }
      tourModeRef.current = mode;
      followedAgentIdRef.current = null;
      setTourMode(mode);
      setFollowedAgentId(null);
      controllerRef.current?.setTourMode(mode);
      setActiveTourAgentId(controllerRef.current?.getActiveTargetAgentId() ?? null);
    },
    [isDisconnected],
  );

  /**
   * Menghentikan mode Follow Agent maupun Tour aktif dan mengembalikan kendali kamera ke mode bebas.
   */
  const handleStopCameraMode = useCallback((): void => {
    tourModeRef.current = "none";
    followedAgentIdRef.current = null;
    setTourMode("none");
    setFollowedAgentId(null);
    setActiveTourAgentId(null);
    controllerRef.current?.setTourMode("none");
    controllerRef.current?.followAgent(null);
  }, []);

  /**
   * Mengembalikan sudut pandang kamera ke tampilan keseluruhan kantor 3D.
   */
  const handleResetView = useCallback((): void => {
    tourModeRef.current = "none";
    followedAgentIdRef.current = null;
    setTourMode("none");
    setFollowedAgentId(null);
    setActiveTourAgentId(null);
    controllerRef.current?.resetView();
  }, []);

  /**
   * Memperbesar sudut pandang kamera 3D ke titik fokus aktif.
   */
  const handleZoomIn = useCallback((): void => {
    controllerRef.current?.zoomBy(ZOOM_IN_FACTOR);
  }, []);

  /**
   * Memperkecil sudut pandang kamera 3D dari titik fokus aktif.
   */
  const handleZoomOut = useCallback((): void => {
    controllerRef.current?.zoomBy(ZOOM_OUT_FACTOR);
  }, []);

  /**
   * Mengarahkan kamera 3D menuju preset area kantor tertentu sambil melepas mode tur atau follow aktif.
   */
  const handleFocusArea = useCallback((area: Exclude<OfficeAreaId, "overview">): void => {
    tourModeRef.current = "none";
    followedAgentIdRef.current = null;
    setTourMode("none");
    setFollowedAgentId(null);
    setActiveTourAgentId(null);
    controllerRef.current?.focusArea(area);
  }, []);

  /**
   * Memilih satu agent dari interaksi klik kanvas 3D untuk membuka drawer inspeksi langsung.
   */
  const handleSelectAgent = useCallback((agentId: string): void => {
    setActiveControlPanel(null);
    setSelectedRackName(null);
    setSelectedAgentId(agentId);
  }, []);

  /**
   * Menutup drawer inspeksi langsung dan menghapus pilihan agent aktif.
   */
  const handleCloseInspector = useCallback((): void => {
    setSelectedAgentId(null);
  }, []);

  /**
   * Memilih satu rak server folder workspace dari interaksi klik kanvas 3D untuk membuka drawer inspeksi rak.
   */
  const handleSelectServerRack = useCallback((folderName: string): void => {
    setActiveControlPanel(null);
    setSelectedAgentId(null);
    setSelectedRackName(folderName);
  }, []);

  /**
   * Menutup drawer inspeksi rak server dan menghapus pilihan rak aktif.
   */
  const handleCloseRackInspector = useCallback((): void => {
    setSelectedRackName(null);
  }, []);

  /**
   * Membuka drawer inspeksi rak server dari menu kontrol dan mengarahkan kamera ke area server.
   */
  const handleInspectRackFromMenu = useCallback(
    (folderName: string): void => {
      handleFocusArea("server");
      handleSelectServerRack(folderName);
    },
    [handleFocusArea, handleSelectServerRack],
  );

  /**
   * Membuka atau menutup drawer Sidebar navigasi utama sambil menutup panel kontrol aktif.
   */
  const handleToggleSidebar = useCallback((): void => {
    setActiveControlPanel(null);
    setIsSidebarOpen((current) => !current);
  }, []);

  /**
   * Menutup drawer Sidebar navigasi utama.
   */
  const handleCloseSidebar = useCallback((): void => {
    setIsSidebarOpen(false);
  }, []);

  /**
   * Menghentikan pelacakan kamera agent dari drawer inspeksi agent.
   */
  const handleStopInspectorFollow = useCallback((): void => {
    handleFollowAgent(null);
  }, [handleFollowAgent]);

  /**
   * Menutup sementara banner peringatan direktori agent tidak ditemukan pada sesi tampilan saat ini.
   */
  const handleDismissAgentsWarning = useCallback((): void => {
    setIsAgentsWarningDismissed(true);
  }, []);

  const effectiveTourMode: CameraTourMode = isDisconnected ? "none" : tourMode;
  const effectiveFollowedAgentId: string | null =
    !isDisconnected &&
    effectiveTourMode === "none" &&
    followedAgentId !== null &&
    agents.some((agent) => agent.id === followedAgentId)
      ? followedAgentId
      : null;
  const effectiveActiveTourAgentId: string | null = isDisconnected
    ? null
    : effectiveTourMode === "none"
      ? effectiveFollowedAgentId
      : activeTourAgentId !== null && agents.some((agent) => agent.id === activeTourAgentId)
        ? activeTourAgentId
        : null;
  const selectedAgent =
    !isDisconnected && selectedAgentId !== null
      ? (agents.find((agent) => agent.id === selectedAgentId) ?? null)
      : null;
  const selectedRack =
    !isDisconnected && selectedRackName !== null
      ? (snapshot?.workspaceFolders.find((folder) => folder.name === selectedRackName) ?? null)
      : null;

  // Menyinkronkan perubahan status koneksi dan target kamera aktif ke controller scene 3D eksternal tanpa membatalkan transisi fokus area.
  useEffect(() => {
    tourModeRef.current = effectiveTourMode;
    followedAgentIdRef.current = effectiveFollowedAgentId;

    if (!controllerRef.current) {
      return;
    }

    const shouldResetController =
      isDisconnected ||
      (effectiveTourMode === "none" &&
        effectiveFollowedAgentId === null &&
        controllerRef.current.getActiveTargetAgentId() !== null);

    if (shouldResetController) {
      controllerRef.current.setTourMode("none");
      controllerRef.current.followAgent(null);
    }
  }, [isDisconnected, effectiveTourMode, effectiveFollowedAgentId]);

  const cameraActivePanel: CameraControlPanel =
    activeControlPanel === "follow" ||
    activeControlPanel === "rack" ||
    (activeControlPanel === "tour" && !isDisconnected)
      ? activeControlPanel
      : null;
  const toggleFloatingMenusLabel = areFloatingMenusHidden
    ? t.homepage.showFloatingMenus
    : t.homepage.hideFloatingMenus;
  const showAgentsMissingWarning =
    Boolean(
      snapshot &&
        snapshot.connection.workspaceMounted &&
        !snapshot.connection.agentsDirectoryFound &&
        !isDisconnected,
    ) && !isAgentsWarningDismissed;

  return (
    <div className="relative h-dvh w-full overflow-hidden bg-mint_cream-500 text-dark_teal-100 dark:bg-dark_teal-100 dark:text-mint_cream-500">
      <main aria-label={t.homepage.mainAriaLabel} className="h-full w-full">
        <h1 className="sr-only">{t.homepage.srHeading}</h1>
        <OfficeCanvasView
          snapshot={snapshot}
          isLoading={isLoading}
          streamError={streamError}
          onControllerReady={handleControllerReady}
          onTargetAgentChange={handleTargetAgentChange}
          onTourModeChange={handleTourModeChange}
          onBlueprintInspect={handleBlueprintInspect}
          onSelectAgent={handleSelectAgent}
          onSelectServerRack={handleSelectServerRack}
        />
      </main>

      {showAgentsMissingWarning && (
        <div className="pointer-events-none fixed inset-x-0 top-4 z-20 flex justify-center px-4 sm:top-5 sm:px-16 xl:top-6">
          <div
            role="status"
            aria-live="polite"
            className="pointer-events-auto flex w-full max-w-md items-start gap-2.5 rounded-xl border border-amber-400/70 bg-amber-50/95 px-3.5 py-2.5 text-amber-950 shadow-md backdrop-blur-md dark:border-amber-500/50 dark:bg-amber-950/90 dark:text-amber-100"
          >
            <FontAwesomeIcon
              icon={DASHBOARD_ICONS.errorTriangle}
              aria-hidden="true"
              className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400"
            />
            <div className="min-w-0 flex-1">
              <p className="text-xs font-semibold leading-snug">
                {t.homepage.agentsMissingWarning.title}
              </p>
              <p className="mt-0.5 text-xs leading-relaxed text-amber-900/90 dark:text-amber-200/90">
                {t.homepage.agentsMissingWarning.description}
              </p>
            </div>
            <button
              type="button"
              onClick={handleDismissAgentsWarning}
              aria-label={t.homepage.agentsMissingWarning.dismissAriaLabel}
              title={t.common.actions.close}
              className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-amber-800 transition-colors hover:bg-amber-200/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 dark:text-amber-200 dark:hover:bg-amber-800/60"
            >
              <FontAwesomeIcon icon={DASHBOARD_ICONS.close} className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}

      <div className="pointer-events-none fixed inset-4 z-10 flex flex-col justify-between gap-3 sm:inset-5 xl:inset-6">
        {!areFloatingMenusHidden && (
          <div className="flex min-w-0 items-start justify-between gap-3">
            <div className="pointer-events-auto shrink-0">
              <SidebarTrigger isOpen={isSidebarOpen} onToggle={handleToggleSidebar} />
            </div>
            <div className="pointer-events-auto min-w-0 max-w-full">
              <TelemetryWidget
                snapshot={snapshot}
                isLoading={isLoading}
                streamError={streamError}
              />
            </div>
          </div>
        )}

        <div className="mt-auto flex flex-wrap items-end justify-between gap-3">
          {!areFloatingMenusHidden && (
            <div className="pointer-events-auto relative flex flex-wrap items-end gap-2">
              <CameraControlMenu
                agents={agents}
                folders={workspaceFolders}
                connectionStatus={connectionStatus}
                followedAgentId={effectiveFollowedAgentId}
                tourMode={effectiveTourMode}
                activeTourAgentId={effectiveActiveTourAgentId}
                activePanel={cameraActivePanel}
                onTogglePanel={handleToggleCameraPanel}
                onClosePanel={handleCloseControlPanel}
                onFollowAgent={handleFollowAgent}
                onInspectAgent={handleSelectAgent}
                onInspectRack={handleInspectRackFromMenu}
                onSelectTourMode={handleSelectTourMode}
                onStopCameraMode={handleStopCameraMode}
              />
              <BlueprintControlMenu
                isActive={isBlueprintMode}
                isHudOpen={activeControlPanel === "blueprint"}
                inspection={blueprintInspection}
                onToggle={handleToggleBlueprintMode}
                onOpenHud={handleOpenBlueprintHud}
                onCloseHud={handleCloseControlPanel}
                onClearPin={handleClearBlueprintPin}
              />
            </div>
          )}
          <div className="pointer-events-auto ml-auto flex items-center gap-2">
            {!areFloatingMenusHidden && (
              <ViewportControlMenu
                isAreaMenuOpen={activeControlPanel === "area"}
                onToggleAreaMenu={handleToggleAreaMenu}
                onCloseAreaMenu={handleCloseControlPanel}
                onResetView={handleResetView}
                onZoomIn={handleZoomIn}
                onZoomOut={handleZoomOut}
                onFocusArea={handleFocusArea}
              />
            )}
            <button
              type="button"
              onClick={handleToggleFloatingMenus}
              aria-pressed={areFloatingMenusHidden}
              aria-label={toggleFloatingMenusLabel}
              title={toggleFloatingMenusLabel}
              className={`inline-flex min-h-[2.75rem] min-w-[2.75rem] items-center justify-center rounded-xl border border-dark_teal-900 bg-mint_cream-900/90 p-2.5 text-dark_teal-100 shadow-sm backdrop-blur-md transition-all duration-150 hover:bg-strong_cyan-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-strong_cyan-500 dark:border-dark_teal-400 dark:bg-dark_teal-200/90 dark:text-mint_cream-500 dark:hover:bg-dark_teal-300${
                areFloatingMenusHidden ? " opacity-75 hover:opacity-100" : ""
              }`}
            >
              <FontAwesomeIcon
                icon={areFloatingMenusHidden ? DASHBOARD_ICONS.eyeOpen : DASHBOARD_ICONS.eyeSlash}
                className="h-4 w-4"
              />
            </button>
          </div>
        </div>
      </div>

      <Sidebar
        mode="drawer"
        zIndexClass="z-40"
        isOpen={isSidebarOpen}
        onClose={handleCloseSidebar}
      />

      <AgentInspectorDrawer
        agent={selectedAgent}
        agents={agents}
        timezone={snapshot?.timezone ?? null}
        isFollowed={
          effectiveTourMode === "none" &&
          selectedAgent !== null &&
          effectiveFollowedAgentId === selectedAgent.id
        }
        isTopLayer={!isSidebarOpen}
        onFollowAgent={handleFollowAgent}
        onStopFollow={handleStopInspectorFollow}
        onClose={handleCloseInspector}
      />

      <RackInspectorDrawer
        folder={selectedRack}
        timezone={snapshot?.timezone ?? null}
        isTopLayer={!isSidebarOpen}
        onClose={handleCloseRackInspector}
      />
    </div>
  );
}
