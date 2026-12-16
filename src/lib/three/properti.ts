import * as THREE from "three";
import { DEFAULT_LOCALE, type Locale } from "@/lib/i18n";
import { AREA_BOUNDS, FLOOR_SURFACE_Y } from "@/lib/three/area";
import { createPongScreen } from "@/lib/three/pongScreen";
import {
  createLoungeFurniture,
  LOUNGE_ACTIVITY_SLOTS,
  LOUNGE_STROLL_POINTS,
  type LoungeStrollPoint,
  WORKING_OVERFLOW_SLOTS,
} from "@/lib/three/props/loungeFurniture";
import { createWorkstation, detachSharedTextures } from "@/lib/three/props/workstationBuilder";
import {
  buildFoldersSignature,
  buildWorkstationsSignature,
  computeHierarchicalWorkstationLayout,
  EXECUTIVE_DESK_SPEC,
  normalizeFolderKey,
  STANDARD_DESK_SPEC,
  WORKSTATION_SAFE_BOUNDS,
  type WorkstationLayoutItem,
} from "@/lib/three/props/workstationLayout";
import {
  applyServerRackGlowStatus,
  createServerRack,
  type ServerRackGlowEntry,
  type ServerRackVisualStatus,
} from "@/lib/three/serverRackBuilder";
import type {
  DeskMouseMotionState,
  ObstacleRect,
  OfficeAgentInput,
  OfficeServerFolderInput,
  SceneSlot,
} from "@/lib/three/types";
import { clearGroup } from "@/lib/three/utils";
import {
  createWorkstationPropsCache,
  type WorkstationMouseParts,
} from "@/lib/three/workstationProps";

export {
  computeHierarchicalWorkstationLayout,
  FLOOR_SURFACE_Y,
  LOUNGE_ACTIVITY_SLOTS,
  LOUNGE_STROLL_POINTS,
  normalizeFolderKey,
  WORKING_OVERFLOW_SLOTS,
  WORKSTATION_SAFE_BOUNDS,
};
export type { LoungeStrollPoint, WorkstationLayoutItem };

const MONITOR_ALERT_EMISSIVE = 0xef4444;
const MONITOR_ACTIVE_INTENSITY = 0.85;

/**
 * Menyimpan referensi material layar dan LED daya monitor satu meja kerja.
 */
interface WorkstationMonitorMaterials {
  screenMaterial: THREE.MeshStandardMaterial;
  powerLedMaterial: THREE.MeshStandardMaterial;
}

/**
 * Mendefinisikan kontroler properti kantor 3D termasuk sinkronisasi meja kerja hirarki, monitor reaktif, dan rak server dinamis.
 */
export interface PropertiSystem {
  group: THREE.Group;
  syncWorkstations: (agents: readonly OfficeAgentInput[]) => ReadonlyMap<string, SceneSlot>;
  syncWorkstationMonitorStates: (
    agents: readonly OfficeAgentInput[],
    workingAtDeskAgentIds?: ReadonlySet<string>,
  ) => void;
  updateWorkstationMice: (mouseStates: ReadonlyMap<string, DeskMouseMotionState>) => void;
  updateWorkstationAlerts: (elapsedSeconds: number) => void;
  getWorkstationSlotMap: () => ReadonlyMap<string, SceneSlot>;
  getServerRackSlotMap: () => ReadonlyMap<string, SceneSlot>;
  syncServerRacks: (folders: readonly OfficeServerFolderInput[]) => void;
  syncActiveServerFolders: (
    agents: readonly OfficeAgentInput[],
    folders?: readonly OfficeServerFolderInput[],
  ) => void;
  updateServerRackPulse: (elapsedSeconds: number) => void;
  updateLoungeGameScreen: (isPlaying: boolean, elapsedSeconds: number) => void;
  setLocale: (locale: Locale) => void;
  getObstacleBounds: () => readonly ObstacleRect[];
  dispose: () => void;
}

/**
 * Membangun modul Properti kantor 3D termasuk workstation hirarki dinamis, lounge furniture, dan rak server dinamis.
 */
export function createPropertiSystem(initialLocale: Locale = DEFAULT_LOCALE): PropertiSystem {
  let currentLocale: Locale = initialLocale;
  const group = new THREE.Group();
  group.name = "Properti";

  // Membuat wadah khusus meja kerja yang diperbarui secara dinamis berdasarkan hirarki agent
  const workingGroup = new THREE.Group();
  workingGroup.name = "WorkingFurniture";
  group.add(workingGroup);

  // Membangun tekstur layar TV game Pong dan seluruh perabot santai di lounge area
  const pongScreen = createPongScreen();
  const { group: loungeGroup, gameTvMaterial } = createLoungeFurniture(pongScreen.texture);
  loungeGroup.name = "LoungeFurniture";
  group.add(loungeGroup);
  let lastGamePlayingState: boolean | null = null;

  // Membuat wadah khusus rak server yang diperbarui secara dinamis berdasarkan folder workspace
  const serverRacksGroup = new THREE.Group();
  serverRacksGroup.name = "DynamicServerRacks";
  group.add(serverRacksGroup);

  const propsCache = createWorkstationPropsCache();
  const workstationSlotMap = new Map<string, SceneSlot>();
  const workstationScreenMap = new Map<string, WorkstationMonitorMaterials>();
  const workstationMouseMap = new Map<string, WorkstationMouseParts>();
  const alertAgentIds = new Set<string>();
  const serverRackGlowMap = new Map<string, ServerRackGlowEntry[]>();
  const serverRackSlotMap = new Map<string, SceneSlot>();
  const rackLabelUpdaters: Array<(locale: Locale) => void> = [];
  const activeTargetFolders = new Set<string>();
  const manualTargetFolders = new Set<string>();
  const dirtyTargetFolders = new Set<string>();
  const pulsingFolderKeys = new Set<string>();
  let workstationObstacles: ObstacleRect[] = [];
  let serverRackObstacles: ObstacleRect[] = [];
  let hasDirtyRackPulse = false;
  let lastWorkstationsSignature: string | null = null;
  let lastFoldersSignature: string | null = null;

  /**
   * Menentukan status visual prioritas untuk satu kunci folder rak server (manual > agent aktif > dirty > bersih).
   */
  const resolveRackVisualStatus = (folderKey: string): ServerRackVisualStatus => {
    if (manualTargetFolders.has(folderKey)) {
      return "manual";
    }
    if (activeTargetFolders.has(folderKey)) {
      return "agent_active";
    }
    return dirtyTargetFolders.has(folderKey) ? "dirty" : "clean";
  };

  /**
   * Memperbarui himpunan status manual dan Git dirty dari daftar folder workspace terkini.
   */
  const syncFolderFlags = (folders: readonly OfficeServerFolderInput[]): void => {
    manualTargetFolders.clear();
    dirtyTargetFolders.clear();
    for (const folder of folders) {
      const key = normalizeFolderKey(folder.name);
      if (!key) {
        continue;
      }
      if (folder.manualActivityActive) {
        manualTargetFolders.add(key);
      }
      if (folder.git?.isDirty) {
        dirtyTargetFolders.add(key);
      }
    }
  };

  /**
   * Menerapkan status pencahayaan awal atau statis ke seluruh rak server sesuai prioritas terbaru.
   */
  const applyAllRackStatuses = (): void => {
    for (const [folderKey, entries] of serverRackGlowMap.entries()) {
      const status = resolveRackVisualStatus(folderKey);
      for (const glow of entries) {
        applyServerRackGlowStatus(glow, status, 0.5);
      }
    }
  };

  /**
   * Menyinkronkan tata letak meja kerja 3D berbasis hirarki agent hanya saat daftar atau hirarki berubah.
   */
  const syncWorkstations = (
    agents: readonly OfficeAgentInput[],
  ): ReadonlyMap<string, SceneSlot> => {
    const nextSignature = buildWorkstationsSignature(agents);
    if (nextSignature === lastWorkstationsSignature) {
      return workstationSlotMap;
    }
    lastWorkstationsSignature = nextSignature;

    detachSharedTextures(workingGroup);
    clearGroup(workingGroup);
    workstationSlotMap.clear();
    workstationScreenMap.clear();
    workstationMouseMap.clear();
    workstationObstacles = [];

    const layoutItems = computeHierarchicalWorkstationLayout(agents);
    for (const item of layoutItems) {
      const { unit, screenMaterial, powerLedMaterial, mouseParts } = createWorkstation(
        item,
        propsCache,
      );
      workingGroup.add(unit);
      workstationSlotMap.set(item.agentId, item.slot);
      workstationScreenMap.set(item.agentId, { screenMaterial, powerLedMaterial });
      workstationMouseMap.set(item.agentId, mouseParts);

      const isExecutive =
        item.tier === "utama" || item.tier === "orkestrator" || item.tier === "pengawas";
      const spec = isExecutive ? EXECUTIVE_DESK_SPEC : STANDARD_DESK_SPEC;
      const deskCenterZ =
        item.slot.z +
        (item.facingSouth ? spec.deskOffset * item.unitScale : -spec.deskOffset * item.unitScale);
      const halfW = (spec.deskWidth * item.unitScale) / 2;
      const halfD = (spec.deskDepth * item.unitScale) / 2;
      workstationObstacles.push({
        minX: item.slot.x - halfW,
        maxX: item.slot.x + halfW,
        minZ: deskCenterZ - halfD,
        maxZ: deskCenterZ + halfD,
      });
    }

    return workstationSlotMap;
  };

  /**
   * Menyelaraskan kondisi nyala-mati layar monitor, tekstur antarmuka aktivitas, dan LED daya meja kerja.
   */
  const syncWorkstationMonitorStates = (
    agents: readonly OfficeAgentInput[],
    workingAtDeskAgentIds?: ReadonlySet<string>,
  ): void => {
    alertAgentIds.clear();
    for (const agent of agents) {
      const entry = workstationScreenMap.get(agent.id);
      if (!entry) {
        continue;
      }

      const { screenMaterial, powerLedMaterial } = entry;
      const isWorkingAtDesk = workingAtDeskAgentIds
        ? workingAtDeskAgentIds.has(agent.id)
        : agent.status === "active";

      if (!isWorkingAtDesk) {
        screenMaterial.color.setHex(0x070b14);
        screenMaterial.emissive.setHex(0x000000);
        screenMaterial.emissiveIntensity = 0;
        if (screenMaterial.map !== null || screenMaterial.emissiveMap !== null) {
          screenMaterial.map = null;
          screenMaterial.emissiveMap = null;
          screenMaterial.needsUpdate = true;
        }
        powerLedMaterial.color.setHex(0x1e293b);
        powerLedMaterial.emissive.setHex(0x000000);
        powerLedMaterial.emissiveIntensity = 0;
        continue;
      }

      if (agent.healthState === "error" || agent.healthState === "killed") {
        alertAgentIds.add(agent.id);
        screenMaterial.color.setHex(MONITOR_ALERT_EMISSIVE);
        screenMaterial.emissive.setHex(MONITOR_ALERT_EMISSIVE);
        screenMaterial.emissiveIntensity = 0.95;
        if (screenMaterial.map !== null || screenMaterial.emissiveMap !== null) {
          screenMaterial.map = null;
          screenMaterial.emissiveMap = null;
          screenMaterial.needsUpdate = true;
        }
        powerLedMaterial.color.setHex(MONITOR_ALERT_EMISSIVE);
        powerLedMaterial.emissive.setHex(MONITOR_ALERT_EMISSIVE);
        powerLedMaterial.emissiveIntensity = 1.2;
        continue;
      }

      const activeKind =
        agent.activityKind && agent.activityKind !== "idle" ? agent.activityKind : "thinking";
      const screenTexture = propsCache.getScreenTexture(activeKind);
      screenMaterial.color.setHex(0xffffff);
      screenMaterial.emissive.setHex(0xffffff);
      screenMaterial.emissiveIntensity = MONITOR_ACTIVE_INTENSITY;
      if (screenMaterial.map !== screenTexture || screenMaterial.emissiveMap !== screenTexture) {
        screenMaterial.map = screenTexture;
        screenMaterial.emissiveMap = screenTexture;
        screenMaterial.needsUpdate = true;
      }
      powerLedMaterial.color.setHex(0x22c55e);
      powerLedMaterial.emissive.setHex(0x22c55e);
      powerLedMaterial.emissiveIntensity = 1.2;
    }
  };

  /**
   * Memperbarui posisi dan rotasi mouse di atas mousepad setiap meja kerja secara halus mengikuti gerak tangan avatar.
   */
  const updateWorkstationMice = (
    mouseStates: ReadonlyMap<string, DeskMouseMotionState>,
  ): void => {
    if (workstationMouseMap.size === 0) {
      return;
    }
    const lerpAlpha = 0.28;
    for (const [agentId, parts] of workstationMouseMap.entries()) {
      const state = mouseStates.get(agentId);
      const { mouseGroup, restX, restY, restZ } = parts;
      // Membatasi offset posisi mouse agar tetap berada di dalam luas area mousepad 0.22 x 0.20
      const clampedX = state ? THREE.MathUtils.clamp(state.offsetX, -0.065, 0.065) : 0;
      const clampedZ = state ? THREE.MathUtils.clamp(state.offsetZ, -0.048, 0.048) : 0;
      const clampedClick = state ? THREE.MathUtils.clamp(state.clickDepth, 0, 1) : 0;

      const targetX = restX + clampedX;
      const targetY = restY - clampedClick * 0.002;
      const targetZ = restZ + clampedZ;
      const targetRotY = state ? -clampedX * 1.4 : 0;

      mouseGroup.position.x = THREE.MathUtils.lerp(mouseGroup.position.x, targetX, lerpAlpha);
      mouseGroup.position.y = THREE.MathUtils.lerp(mouseGroup.position.y, targetY, lerpAlpha);
      mouseGroup.position.z = THREE.MathUtils.lerp(mouseGroup.position.z, targetZ, lerpAlpha);
      mouseGroup.rotation.y = THREE.MathUtils.lerp(mouseGroup.rotation.y, targetRotY, lerpAlpha);
    }
  };

  /**
   * Menjalankan animasi kedipan merah halus pada layar monitor dan LED daya meja milik agent berstatus error atau killed.
   */
  const updateWorkstationAlerts = (elapsedSeconds: number): void => {
    if (alertAgentIds.size === 0) {
      return;
    }
    const pulse = 0.5 + 0.5 * Math.sin(elapsedSeconds * 6.0);
    const intensity = 0.25 + pulse * 0.95;
    for (const agentId of alertAgentIds) {
      const entry = workstationScreenMap.get(agentId);
      if (!entry) {
        continue;
      }
      entry.screenMaterial.emissive.setHex(MONITOR_ALERT_EMISSIVE);
      entry.screenMaterial.emissiveIntensity = intensity;
      entry.powerLedMaterial.color.setHex(MONITOR_ALERT_EMISSIVE);
      entry.powerLedMaterial.emissive.setHex(MONITOR_ALERT_EMISSIVE);
      entry.powerLedMaterial.emissiveIntensity = 0.4 + pulse * 1.1;
    }
  };

  /**
   * Mengembalikan peta slot kursi meja kerja terkini berdasarkan pengenal agent.
   */
  const getWorkstationSlotMap = (): ReadonlyMap<string, SceneSlot> => workstationSlotMap;

  /**
   * Mengembalikan peta slot berdiri aman di depan setiap rak server berdasarkan kunci nama folder.
   */
  const getServerRackSlotMap = (): ReadonlyMap<string, SceneSlot> => serverRackSlotMap;

  /**
   * Menyinkronkan jumlah, kategori visual, slot berdiri, dan label rak server 3D hanya saat daftar folder berubah.
   */
  const syncServerRacks = (folders: readonly OfficeServerFolderInput[]): void => {
    const nextSignature = buildFoldersSignature(folders);
    if (nextSignature === lastFoldersSignature) {
      return;
    }
    lastFoldersSignature = nextSignature;

    clearGroup(serverRacksGroup);
    serverRackGlowMap.clear();
    serverRackSlotMap.clear();
    rackLabelUpdaters.length = 0;
    pulsingFolderKeys.clear();
    serverRackObstacles = [];
    hasDirtyRackPulse = false;
    syncFolderFlags(folders);
    if (folders.length === 0) {
      return;
    }

    const bounds = AREA_BOUNDS.server;
    const usableWidth = bounds.width - 2.4;
    const usableDepth = bounds.depth - 3.2;
    const aspect = usableWidth / Math.max(usableDepth, 1);
    const columns =
      folders.length <= 1
        ? 1
        : folders.length <= 4
          ? 2
          : folders.length <= 12
            ? 3
            : Math.min(6, Math.max(3, Math.ceil(Math.sqrt(folders.length * aspect))));
    const rows = Math.ceil(folders.length / columns);
    const colSpacing = columns > 1 ? usableWidth / (columns - 1) : usableWidth;
    const rowSpacing = rows > 1 ? usableDepth / (rows - 1) : usableDepth;
    const rackScale = Math.min(1, colSpacing / 1.35, rowSpacing / 1.15);

    folders.forEach((folder, index) => {
      const col = index % columns;
      const row = Math.floor(index / columns);

      const xRatio = columns === 1 ? 0.5 : col / (columns - 1);
      const zRatio = rows === 1 ? 0.5 : row / (rows - 1);
      const x = bounds.minX + 1.2 + xRatio * usableWidth;
      const z = bounds.minZ + 1.6 + zRatio * usableDepth;

      const built = createServerRack(folder, x, z, currentLocale);
      rackLabelUpdaters.push(built.updateLabelLocale);
      const clampedScale = rackScale < 0.98 ? Math.max(0.45, rackScale) : 1;
      if (rackScale < 0.98) {
        built.rack.scale.set(clampedScale, 1, clampedScale);
      }
      serverRackObstacles.push({
        minX: x - (1.15 * clampedScale) / 2,
        maxX: x + (1.15 * clampedScale) / 2,
        minZ: z - (0.9 * clampedScale) / 2,
        maxZ: z + (0.9 * clampedScale) / 2,
      });
      serverRacksGroup.add(built.rack);

      const folderKey = normalizeFolderKey(folder.name);
      if (folderKey) {
        const standX = THREE.MathUtils.clamp(x, bounds.minX + 0.45, bounds.maxX - 0.45);
        const standZ = THREE.MathUtils.clamp(z + 0.85, bounds.minZ + 0.45, bounds.maxZ - 0.45);
        serverRackSlotMap.set(folderKey, {
          x: standX,
          y: FLOOR_SURFACE_Y,
          z: standZ,
          rotationY: Math.PI,
        });

        const entries = serverRackGlowMap.get(folderKey);
        if (entries) {
          entries.push(built.glow);
        } else {
          serverRackGlowMap.set(folderKey, [built.glow]);
        }
      }
    });

    applyAllRackStatuses();
  };

  /**
   * Menyinkronkan daftar folder yang menerima edit manual, akses agent aktif, dan status Git dirty untuk LED rak server.
   */
  const syncActiveServerFolders = (
    agents: readonly OfficeAgentInput[],
    folders?: readonly OfficeServerFolderInput[],
  ): void => {
    if (folders) {
      syncFolderFlags(folders);
    }

    activeTargetFolders.clear();
    for (const agent of agents) {
      if (agent.status === "active" && agent.targetFolder) {
        const key = normalizeFolderKey(agent.targetFolder);
        if (key) {
          activeTargetFolders.add(key);
        }
      }
    }

    applyAllRackStatuses();
    if (manualTargetFolders.size === 0 && activeTargetFolders.size === 0) {
      pulsingFolderKeys.clear();
      hasDirtyRackPulse = false;
    }
  };

  /**
   * Menjalankan animasi sorotan emas, denyut cyan, amber stabil, dan hijau pada LED rak server.
   */
  const updateServerRackPulse = (elapsedSeconds: number): void => {
    if (serverRackGlowMap.size === 0) {
      return;
    }
    const hasPulseTarget = manualTargetFolders.size > 0 || activeTargetFolders.size > 0;
    if (!hasPulseTarget) {
      if (!hasDirtyRackPulse) {
        return;
      }
      applyAllRackStatuses();
      pulsingFolderKeys.clear();
      hasDirtyRackPulse = false;
      return;
    }

    const pulse = 0.5 + 0.5 * Math.sin(elapsedSeconds * 5.2);
    for (const [folderKey, entries] of serverRackGlowMap.entries()) {
      const status = resolveRackVisualStatus(folderKey);
      if (status === "manual" || status === "agent_active") {
        pulsingFolderKeys.add(folderKey);
        for (const glow of entries) {
          applyServerRackGlowStatus(glow, status, pulse);
        }
      } else if (pulsingFolderKeys.has(folderKey)) {
        pulsingFolderKeys.delete(folderKey);
        for (const glow of entries) {
          applyServerRackGlowStatus(glow, status, 0.5);
        }
      }
    }
    hasDirtyRackPulse = true;
  };

  /**
   * Memperbarui animasi permainan Pong pada layar TV game lounge sesuai status aktivitas bermain avatar.
   */
  const updateLoungeGameScreen = (isPlaying: boolean, elapsedSeconds: number): void => {
    if (lastGamePlayingState !== isPlaying) {
      gameTvMaterial.emissiveIntensity = isPlaying ? 0.85 : 0.35;
      lastGamePlayingState = isPlaying;
    }
    pongScreen.update(isPlaying, elapsedSeconds);
  };

  /**
   * Memperbarui bahasa papan label rak server secara in-place tanpa membangun ulang unit rak.
   */
  const setLocale = (locale: Locale): void => {
    if (currentLocale === locale) {
      return;
    }
    currentLocale = locale;
    for (const updateLabel of rackLabelUpdaters) {
      updateLabel(locale);
    }
  };

  /**
   * Mengembalikan daftar batas halangan furnitur meja kerja dan rak server terkini.
   */
  const getObstacleBounds = (): readonly ObstacleRect[] => [
    ...workstationObstacles,
    ...serverRackObstacles,
  ];

  /**
   * Membersihkan seluruh geometri, material, tekstur, peta slot, peta monitor, peta rak, dan cache modul Properti.
   */
  const dispose = (): void => {
    lastWorkstationsSignature = null;
    lastFoldersSignature = null;
    lastGamePlayingState = null;
    workstationSlotMap.clear();
    workstationScreenMap.clear();
    workstationMouseMap.clear();
    workstationObstacles = [];
    serverRackObstacles = [];
    alertAgentIds.clear();
    serverRackGlowMap.clear();
    serverRackSlotMap.clear();
    rackLabelUpdaters.length = 0;
    activeTargetFolders.clear();
    manualTargetFolders.clear();
    dirtyTargetFolders.clear();
    pulsingFolderKeys.clear();
    gameTvMaterial.map = null;
    gameTvMaterial.emissiveMap = null;
    pongScreen.dispose();
    detachSharedTextures(workingGroup);
    clearGroup(group);
    propsCache.dispose();
  };

  return {
    group,
    syncWorkstations,
    syncWorkstationMonitorStates,
    updateWorkstationMice,
    updateWorkstationAlerts,
    getWorkstationSlotMap,
    getServerRackSlotMap,
    syncServerRacks,
    syncActiveServerFolders,
    updateServerRackPulse,
    updateLoungeGameScreen,
    setLocale,
    getObstacleBounds,
    dispose,
  };
}
