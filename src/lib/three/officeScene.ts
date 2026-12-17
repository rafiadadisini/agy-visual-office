import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { DEFAULT_LOCALE, formatTemplate, getDictionary, type Locale } from "@/lib/i18n";
import {
  AREA_CAMERA_PRESETS,
  createAreas,
  setAreaSignsVisible,
  updateAreaSignsLocale,
} from "@/lib/three/area";
import { type AvatarSystem, createAvatarSystem } from "@/lib/three/avatar";
import { type BlueprintSystem, createBlueprintSystem } from "@/lib/three/blueprint";
import { createDekorasi, type DekorasiSystem } from "@/lib/three/dekorasi";
import { applyLandscapeTheme, createLandscape } from "@/lib/three/landscape";
import { createPropertiSystem, type PropertiSystem } from "@/lib/three/properti";
import { type CameraRig, createCameraRig } from "@/lib/three/scene/cameraRig";
import {
  createSceneInputHandlers,
  type SceneInputHandlers,
} from "@/lib/three/scene/inputHandlers";
import { detectClientRenderProfile } from "@/lib/three/scene/performanceProfile";
import { createSceneRaycaster } from "@/lib/three/scene/raycast";
import type {
  CameraTourMode,
  OfficeAgentInput,
  OfficeAreaId,
  OfficeEphemeralSubagentInput,
  OfficeSceneOptions,
  OfficeServerFolderInput,
  OfficeWallboardData,
  SceneThemeMode,
} from "@/lib/three/types";
import { disposeObject3D } from "@/lib/three/utils";

/**
 * Menyediakan akses opsional terhadap versi state meja kerja avatar tanpa memaksa perubahan kontrak Wave 3B.
 */
type VersionedAvatarSystem = AvatarSystem & {
  getWorkingDeskVersion?: () => number;
};

/**
 * Mendefinisikan antarmuka publik controller scene kantor 3D untuk komponen React.
 */
export interface OfficeSceneController {
  syncData: (
    agents: readonly OfficeAgentInput[],
    folders: readonly OfficeServerFolderInput[],
    wallboard?: OfficeWallboardData | null,
    ephemeralSubagents?: readonly OfficeEphemeralSubagentInput[],
  ) => void;
  setTheme: (theme: SceneThemeMode) => void;
  setLocale: (locale: Locale) => void;
  focusArea: (area: OfficeAreaId) => void;
  zoomBy: (factor: number) => void;
  resetView: () => void;
  followAgent: (agentId: string | null) => void;
  setTourMode: (mode: CameraTourMode) => void;
  getActiveTargetAgentId: () => string | null;
  setBlueprintMode: (enabled: boolean) => void;
  clearBlueprintPin: () => void;
  dispose: () => void;
}

/**
 * Menginisialisasi scene kantor 3D lengkap dengan 5 modul kategori, OrbitControls, ResizeObserver, dan disposal memori.
 */
export function createOfficeSceneController(
  container: HTMLElement,
  options: OfficeSceneOptions = {},
): OfficeSceneController {
  const scene = new THREE.Scene();
  const initialTheme: SceneThemeMode = options.theme ?? "light";
  let currentLocale: Locale = options.locale ?? DEFAULT_LOCALE;

  const width = Math.max(container.clientWidth, 1);
  const height = Math.max(container.clientHeight, 1);

  const camera = new THREE.PerspectiveCamera(45, width / height, 0.2, 220);
  const overview = AREA_CAMERA_PRESETS.overview;
  camera.position.set(...overview.position);

  const initialProfile = detectClientRenderProfile();

  let renderer: THREE.WebGLRenderer;
  try {
    renderer = new THREE.WebGLRenderer({
      antialias: initialProfile.antialias,
      powerPreference: "low-power",
    });
  } catch (error) {
    const sceneErrors = getDictionary(currentLocale).scene3d.errors;
    const detail = error instanceof Error ? error.message : sceneErrors.webglUnavailable;
    throw new Error(formatTemplate(sceneErrors.webglInitFailedTemplate, { detail }));
  }

  const renderProfile = detectClientRenderProfile(renderer.getContext());

  let controls: OrbitControls | null = null;
  let propertiSystem: PropertiSystem | null = null;
  let dekorasiSystem: DekorasiSystem | null = null;
  let avatarSystem: AvatarSystem | null = null;
  let blueprintSystem: BlueprintSystem | null = null;
  let cameraRig: CameraRig | null = null;
  let inputHandlers: SceneInputHandlers | null = null;
  let resizeObserver: ResizeObserver | null = null;

  let isDisposed = false;
  let isContextLost = false;
  let isBlueprintMode = false;
  let frameId = 0;

  let handleWebGLContextLost: ((event: Event) => void) | null = null;
  let handleWebGLContextRestored: (() => void) | null = null;
  let handleVisibilityChange: (() => void) | null = null;

  /**
   * Membebaskan seluruh sumber daya WebGL, listener, observer, dan node DOM baik saat dispose normal maupun gagal inisialisasi.
   */
  const cleanupAllResources = (): void => {
    if (frameId !== 0) {
      window.cancelAnimationFrame(frameId);
      frameId = 0;
    }
    if (handleVisibilityChange) {
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      handleVisibilityChange = null;
    }
    if (handleWebGLContextLost) {
      renderer.domElement.removeEventListener("webglcontextlost", handleWebGLContextLost);
      handleWebGLContextLost = null;
    }
    if (handleWebGLContextRestored) {
      renderer.domElement.removeEventListener("webglcontextrestored", handleWebGLContextRestored);
      handleWebGLContextRestored = null;
    }
    resizeObserver?.disconnect();
    resizeObserver = null;

    inputHandlers?.dispose();
    inputHandlers = null;
    cameraRig?.dispose();
    cameraRig = null;
    controls?.dispose();
    controls = null;

    blueprintSystem?.dispose();
    blueprintSystem = null;
    avatarSystem?.dispose();
    avatarSystem = null;
    dekorasiSystem?.dispose();
    dekorasiSystem = null;
    propertiSystem?.dispose();
    propertiSystem = null;

    disposeObject3D(scene);
    scene.clear();

    renderer.dispose();
    if (renderer.domElement.parentElement === container) {
      container.removeChild(renderer.domElement);
    }
  };

  let currentAgents: readonly OfficeAgentInput[] = [];
  let lastWorkingDeskVersion: number | null = null;
  let lastWorkingAtDeskKey: string | null = null;
  const clock = new THREE.Clock();
  const minFrameIntervalMs = 1000 / renderProfile.targetFps;
  let lastRenderTimestampMs = 0;

  let landscapeLighting: ReturnType<typeof createLandscape>["lighting"];
  let areasGroup: THREE.Group;

  try {
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, renderProfile.maxPixelRatio));
    renderer.setSize(width, height);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    renderer.domElement.style.touchAction = "none";
    container.appendChild(renderer.domElement);

    controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.screenSpacePanning = false;
    controls.touches = { ONE: THREE.TOUCH.ROTATE, TWO: THREE.TOUCH.DOLLY_PAN };
    controls.rotateSpeed = 0.78;
    controls.panSpeed = 0.95;
    controls.zoomSpeed = 1.0;
    controls.maxPolarAngle = Math.PI / 2 - 0.08;
    controls.minDistance = 4;
    controls.maxDistance = 85;
    controls.target.set(...overview.target);
    controls.update();

    const landscape = createLandscape(initialTheme);
    landscapeLighting = landscape.lighting;
    areasGroup = createAreas(currentLocale);
    propertiSystem = createPropertiSystem(currentLocale);
    dekorasiSystem = createDekorasi(currentLocale);
    avatarSystem = createAvatarSystem(currentLocale);
    blueprintSystem = createBlueprintSystem();

    scene.add(landscape.group);
    scene.add(areasGroup);
    scene.add(propertiSystem.group);
    scene.add(dekorasiSystem.group);
    scene.add(avatarSystem.group);
    scene.add(blueprintSystem.group);
    applyLandscapeTheme(scene, landscapeLighting, initialTheme);

    cameraRig = createCameraRig({
      camera,
      controls,
      onTargetAgentChange: options.onTargetAgentChange,
      onTourModeChange: options.onTourModeChange,
    });

    const activeBlueprint = blueprintSystem;
    const sceneRaycaster = createSceneRaycaster({
      domElement: renderer.domElement,
      camera,
      inspectableTargets: [
        propertiSystem.group,
        dekorasiSystem.group,
        avatarSystem.group,
        areasGroup,
        landscape.group,
      ],
      getBlueprintBasePlane: () => activeBlueprint.getBasePlane(),
      initialLocale: currentLocale,
    });

    inputHandlers = createSceneInputHandlers({
      domElement: renderer.domElement,
      raycaster: sceneRaycaster,
      blueprintSystem: activeBlueprint,
      onBlueprintInspect: options.onBlueprintInspect,
      onSelectAgent: options.onSelectAgent,
      onSelectServerRack: options.onSelectServerRack,
    });

    const activeProperti = propertiSystem;
    const activeAvatar = avatarSystem;
    const activeCameraRig = cameraRig;
    const activeInputHandlers = inputHandlers;

    /**
     * Menyinkronkan status nyala monitor meja kerja tanpa alokasi Set/array saat versi meja kerja avatar tidak berubah.
     */
    const syncDeskMonitorsIfNeeded = (force = false): void => {
      const versionedAvatar = activeAvatar as VersionedAvatarSystem;
      if (typeof versionedAvatar.getWorkingDeskVersion === "function") {
        const nextVersion = versionedAvatar.getWorkingDeskVersion();
        if (!force && nextVersion === lastWorkingDeskVersion) {
          return;
        }
        lastWorkingDeskVersion = nextVersion;
        activeProperti.syncWorkstationMonitorStates(
          currentAgents,
          activeAvatar.getWorkingAtDeskAgentIds(),
        );
        return;
      }

      const workingIds = activeAvatar.getWorkingAtDeskAgentIds();
      const nextKey = Array.from(workingIds).sort().join(",");
      if (!force && nextKey === lastWorkingAtDeskKey) {
        return;
      }
      lastWorkingAtDeskKey = nextKey;
      activeProperti.syncWorkstationMonitorStates(currentAgents, workingIds);
    };

    /**
     * Menjalankan loop animasi prosedural, pelacakan kamera, dan perenderan frame WebGL.
     */
    const animate = (): void => {
      frameId = 0;
      if (isDisposed || isContextLost || document.hidden) {
        return;
      }

      const nowMs = performance.now();
      if (
        renderProfile.targetFps < 60 &&
        lastRenderTimestampMs > 0 &&
        nowMs - lastRenderTimestampMs < minFrameIntervalMs
      ) {
        frameId = window.requestAnimationFrame(animate);
        return;
      }
      lastRenderTimestampMs = nowMs;
      frameId = window.requestAnimationFrame(animate);

      const delta = THREE.MathUtils.clamp(clock.getDelta(), 0, 0.1);
      const elapsed = clock.elapsedTime;
      activeAvatar.updateAvatars(elapsed);
      activeProperti.updateWorkstationMice(activeAvatar.getDeskMouseStates());
      activeProperti.updateLoungeGameScreen(activeAvatar.hasPlayingGameAvatar(), elapsed);
      syncDeskMonitorsIfNeeded(false);
      if (isBlueprintMode) {
        activeBlueprint.updateAgentRoutes(activeAvatar.getAgentRoutes());
      }
      activeProperti.updateWorkstationAlerts(elapsed);
      activeProperti.updateServerRackPulse(elapsed);

      activeCameraRig.updateFrame({
        delta,
        agents: currentAgents,
        pressedMoveKeys: activeInputHandlers.getPressedMoveKeys(),
        isShiftPressed: activeInputHandlers.isShiftActive(),
        getAvatarPosition: activeAvatar.getAvatarPosition,
      });

      renderer.render(scene, camera);
    };

    /**
     * Memulai penjadwalan loop animasi apabila scene aktif, konteks WebGL sehat, dan tab browser terlihat.
     */
    const scheduleNextFrame = (): void => {
      if (isDisposed || isContextLost || document.hidden || frameId !== 0) {
        return;
      }
      frameId = window.requestAnimationFrame(animate);
    };

    /**
     * Menyesuaikan aspek rasio kamera dan dimensi kanvas terhadap perubahan ukuran kontainer.
     */
    const handleResize = (): void => {
      if (isDisposed) {
        return;
      }
      const nextWidth = Math.max(container.clientWidth, 1);
      const nextHeight = Math.max(container.clientHeight, 1);
      camera.aspect = nextWidth / nextHeight;
      camera.updateProjectionMatrix();
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, renderProfile.maxPixelRatio));
      renderer.setSize(nextWidth, nextHeight);
    };

    resizeObserver = new ResizeObserver(handleResize);
    resizeObserver.observe(container);

    handleWebGLContextLost = (event: Event): void => {
      event.preventDefault();
      isContextLost = true;
      if (frameId !== 0) {
        window.cancelAnimationFrame(frameId);
        frameId = 0;
      }
      options.onContextStatusChange?.(true);
    };

    handleWebGLContextRestored = (): void => {
      isContextLost = false;
      options.onContextStatusChange?.(false);
      lastRenderTimestampMs = 0;
      clock.getDelta();
      scheduleNextFrame();
    };

    handleVisibilityChange = (): void => {
      if (isDisposed) {
        return;
      }
      if (document.hidden) {
        activeInputHandlers.clearKeyboardState();
        if (frameId !== 0) {
          window.cancelAnimationFrame(frameId);
          frameId = 0;
        }
        return;
      }
      lastRenderTimestampMs = 0;
      clock.getDelta();
      scheduleNextFrame();
    };

    renderer.domElement.addEventListener("webglcontextlost", handleWebGLContextLost);
    renderer.domElement.addEventListener("webglcontextrestored", handleWebGLContextRestored);
    document.addEventListener("visibilitychange", handleVisibilityChange);
    scheduleNextFrame();

    /**
     * Menyinkronkan data agent, folder workspace, live wallboard, dan subagent sementara terbaru ke dalam scene 3D.
     */
    const syncData = (
      agents: readonly OfficeAgentInput[],
      folders: readonly OfficeServerFolderInput[],
      wallboard?: OfficeWallboardData | null,
      ephemeralSubagents?: readonly OfficeEphemeralSubagentInput[],
    ): void => {
      if (isDisposed) {
        return;
      }
      currentAgents = agents;
      const workstationSlots = activeProperti.syncWorkstations(agents);
      activeProperti.syncServerRacks(folders);
      activeProperti.syncActiveServerFolders(agents, folders);
      activeAvatar.syncAvatars(
        agents,
        workstationSlots,
        activeProperti.getObstacleBounds(),
        activeProperti.getServerRackSlotMap(),
        ephemeralSubagents,
      );
      syncDeskMonitorsIfNeeded(true);

      if (wallboard) {
        dekorasiSystem?.updateWallboard(wallboard);
        activeAvatar.setPendingFeedback(wallboard.pendingFeedbackActive);
      }

      activeCameraRig.syncAgents(agents);
    };

    /**
     * Mengubah pencahayaan dan latar belakang scene 3D mengikuti tema terang atau gelap.
     */
    const setTheme = (theme: SceneThemeMode): void => {
      if (isDisposed) {
        return;
      }
      applyLandscapeTheme(scene, landscapeLighting, theme);
    };

    /**
     * Memperbarui seluruh teks dan label 3D (wallboard, badge avatar, rak server, papan area, dan inspeksi Blueprint) sesuai kode bahasa aktif.
     */
    const setLocale = (locale: Locale): void => {
      if (isDisposed || currentLocale === locale) {
        return;
      }
      currentLocale = locale;
      updateAreaSignsLocale(areasGroup, locale);
      activeProperti.setLocale(locale);
      dekorasiSystem?.setLocale(locale);
      activeAvatar.setLocale(locale);
      sceneRaycaster.setLocale(locale);
      activeInputHandlers.refreshBlueprintInspection();
    };

    /**
     * Mengarahkan kamera dengan transisi halus menuju area kantor 3D tertentu.
     */
    const focusArea = (area: OfficeAreaId): void => {
      if (isDisposed) {
        return;
      }
      activeCameraRig.focusArea(area);
    };

    /**
     * Memperbesar atau memperkecil jarak kamera terhadap titik fokus aktif.
     */
    const zoomBy = (factor: number): void => {
      if (isDisposed) {
        return;
      }
      activeCameraRig.zoomBy(factor);
    };

    /**
     * Mengembalikan sudut pandang kamera ke posisi tampilan keseluruhan kantor 3D.
     */
    const resetView = (): void => {
      if (isDisposed) {
        return;
      }
      activeCameraRig.focusArea("overview");
    };

    /**
     * Mengaktifkan atau menghentikan pelacakan kamera terhadap satu agent tertentu yang valid di scene.
     */
    const followAgent = (agentId: string | null): void => {
      if (isDisposed) {
        return;
      }
      activeCameraRig.followAgent(agentId, currentAgents);
    };

    /**
     * Mengatur mode tur kamera otomatis (none, auto_follow, atau active_only) dengan interval 15 detik.
     */
    const setTourMode = (mode: CameraTourMode): void => {
      if (isDisposed) {
        return;
      }
      activeCameraRig.setTourMode(mode, currentAgents);
    };

    /**
     * Mengembalikan id agent yang sedang diikuti kamera saat ini.
     */
    const getActiveTargetAgentId = (): string | null =>
      isDisposed ? null : activeCameraRig.getActiveTargetAgentId();

    /**
     * Melepas kunci inspeksi titik blueprint dan membersihkan highlight sel aktif.
     */
    const clearBlueprintPin = (): void => {
      if (isDisposed) {
        return;
      }
      activeInputHandlers.clearBlueprintPin();
    };

    /**
     * Mengaktifkan atau menonaktifkan lapisan Mode Blueprint, papan nama area, serta seluruh state inspeksi terkait.
     */
    const setBlueprintMode = (enabled: boolean): void => {
      if (isDisposed) {
        return;
      }
      isBlueprintMode = enabled;
      activeBlueprint.setVisible(enabled);
      activeAvatar.setBlueprintMode(enabled);
      setAreaSignsVisible(areasGroup, enabled);
      activeInputHandlers.setBlueprintMode(enabled);
      if (enabled) {
        activeBlueprint.updateAgentRoutes(activeAvatar.getAgentRoutes());
        return;
      }
      activeBlueprint.updateAgentRoutes([]);
    };

    /**
     * Membebaskan seluruh sumber daya WebGL, listener, observer, dan memori GPU saat komponen dilepas.
     */
    const dispose = (): void => {
      if (isDisposed) {
        return;
      }
      isDisposed = true;
      cleanupAllResources();
    };

    return {
      syncData,
      setTheme,
      setLocale,
      focusArea,
      zoomBy,
      resetView,
      followAgent,
      setTourMode,
      getActiveTargetAgentId,
      setBlueprintMode,
      clearBlueprintPin,
      dispose,
    };
  } catch (error) {
    isDisposed = true;
    cleanupAllResources();
    throw error;
  }
}
