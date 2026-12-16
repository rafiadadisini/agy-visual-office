import * as THREE from "three";
import { DEFAULT_LOCALE, type Locale } from "@/lib/i18n";
import { AREA_BOUNDS } from "@/lib/three/area";
import {
  animateVisitingRackPose,
  applyBasePosture,
  applyWalkCycle,
  resetStandingBodyOffsets,
} from "@/lib/three/avatar/poses";
import {
  applyRigOpacity,
  resolveFolderDisplayName,
  setHandPropsVisible,
  syncActivityProp,
  syncAvatarBadge,
} from "@/lib/three/avatar/rigBuilder";
import {
  type AvatarActivity,
  type AvatarRig,
  EPHEMERAL_BASE_OPACITY,
  RACK_VISIT_COOLDOWN_SECONDS,
  RACK_VISIT_DURATION_SECONDS,
  SIGNIFICANT_MOVE_DIST_SQ,
  VISIT_STAND_DISTANCE,
  WALK_TRANSITION_SPEED,
  type Waypoint2D,
} from "@/lib/three/avatar/types";
import { OfficeNavigationGrid } from "@/lib/three/navigation";
import {
  FLOOR_SURFACE_Y,
  LOUNGE_ACTIVITY_SLOTS,
  LOUNGE_STROLL_POINTS,
  normalizeFolderKey,
  WORKING_OVERFLOW_SLOTS,
  WORKSTATION_SAFE_BOUNDS,
} from "@/lib/three/properti";
import type {
  IdleActivityType,
  OfficeAgentInput,
  OfficeEphemeralSubagentInput,
  SceneSlot,
} from "@/lib/three/types";
import { hashString } from "@/lib/three/utils";

const IDLE_ACTIVITIES: readonly IdleActivityType[] = [
  "drinking_coffee",
  "sitting_sofa",
  "reading_book",
  "playing_game",
  "eating",
  "using_pantry",
  "walking_lounge",
];

/**
 * Menyediakan jenis aktivitas santai ber-slot di lounge area yang memiliki kapasitas tetap.
 */
export type LoungeSlotActivity = Exclude<IdleActivityType, "walking_lounge">;

/**
 * Menyediakan daftar aktivitas ber-slot di lounge area untuk rotasi bergantian.
 */
export const LOUNGE_SLOT_ACTIVITIES: readonly LoungeSlotActivity[] = [
  "drinking_coffee",
  "sitting_sofa",
  "reading_book",
  "playing_game",
  "eating",
  "using_pantry",
];

const STROLL_COPRIME_STEPS: readonly number[] = [3, 5, 11, 13];
const LOUNGE_ROTATION_MIN_SECONDS = 16;
const LOUNGE_ROTATION_MAX_SECONDS = 28;

/**
 * Menyusun antrean waypoint bebas halangan dengan rute dua arah (A*) dari posisi asal ke tujuan.
 */
export function buildTransitionWaypoints(
  fromX: number,
  fromZ: number,
  toX: number,
  toZ: number,
  navGrid: OfficeNavigationGrid,
): Waypoint2D[] {
  const dx = toX - fromX;
  const dz = toZ - fromZ;
  if (dx * dx + dz * dz <= SIGNIFICANT_MOVE_DIST_SQ) {
    return [];
  }
  return navGrid.findPath(fromX, fromZ, toX, toZ);
}

/**
 * Menetapkan antrean waypoint baru serta mereset timer kemacetan dan jarak acuan waypoint pada rig.
 */
export function assignTransitionWaypoints(rig: AvatarRig, waypoints: Waypoint2D[]): void {
  rig.waypoints = waypoints;
  rig.stuckTimer = 0;
  rig.lastWaypointDist = Number.POSITIVE_INFINITY;
  rig.isTransitioning = waypoints.length > 0;
}

/**
 * Menyelesaikan status transisi ketika avatar tiba di titik tujuan serta menjadwalkan jeda rak atau jalan santai.
 */
export function completeTransitionArrival(rig: AvatarRig, elapsedSeconds: number): void {
  rig.isTransitioning = false;
  rig.root.rotation.y = rig.targetSlot.rotationY;
  setHandPropsVisible(rig, true);
  applyBasePosture(rig);
  if (rig.activity === "visiting_rack" && !rig.rackVisitArrived) {
    rig.rackVisitArrived = true;
    rig.rackVisitUntil = elapsedSeconds + RACK_VISIT_DURATION_SECONDS;
  }
  if (rig.activity === "walking_lounge") {
    rig.strollPauseUntil =
      elapsedSeconds + computeStrollPauseDuration(hashString(rig.agent.id), rig.strollPointIndex);
  }
}

/**
 * Menghitung durasi jeda berdiri santai di titik jelajah lounge (2.5 hingga 5.4 detik) secara deterministik.
 */
function computeStrollPauseDuration(hash: number, pointIndex: number): number {
  const safeIndex = Math.max(0, pointIndex);
  return 2.5 + ((hash + safeIndex * 11) % 30) * 0.1;
}

/**
 * Mengonversi indeks titik jelajah lounge menjadi slot 3D walkable pada grid navigasi.
 */
function resolveWalkableStrollSlot(pointIndex: number, navGrid: OfficeNavigationGrid): SceneSlot {
  const count = LOUNGE_STROLL_POINTS.length;
  const safeIndex = ((pointIndex % count) + count) % count;
  const point = LOUNGE_STROLL_POINTS[safeIndex];
  const safePos = navGrid.isWalkablePoint(point.x, point.z)
    ? point
    : navGrid.findNearestWalkablePoint(point.x, point.z);
  return {
    x: safePos.x,
    y: FLOOR_SURFACE_Y,
    z: safePos.z,
    rotationY: point.rotationY,
  };
}

/**
 * Mengumpulkan indeks titik jelajah lounge aktif milik avatar berjalan lainnya.
 */
export function collectOccupiedStrollIndices(
  allRigs: ReadonlyMap<string, AvatarRig>,
  excludeRig?: AvatarRig,
): Set<number> {
  const occupied = new Set<number>();
  for (const other of allRigs.values()) {
    if (other !== excludeRig && other.activity === "walking_lounge" && other.strollPointIndex >= 0) {
      occupied.add(other.strollPointIndex);
    }
  }
  return occupied;
}

/**
 * Memilih indeks titik awal jelajah lounge secara tersebar tanpa menumpuk dengan avatar lain.
 */
function selectInitialStrollPointIndex(
  hash: number,
  walkOrderIndex: number,
  occupiedStrollIndices: ReadonlySet<number>,
): number {
  const count = LOUNGE_STROLL_POINTS.length;
  const baseIndex = (hash + walkOrderIndex * 5) % count;
  for (let i = 0; i < count; i += 1) {
    const candidate = (baseIndex + i * 3) % count;
    if (!occupiedStrollIndices.has(candidate)) {
      return candidate;
    }
  }
  return baseIndex;
}

/**
 * Memilih indeks titik tujuan jalan santai berikutnya memakai langkah koprima agar tidak berulang dan tidak menumpuk.
 */
function selectNextStrollPointIndex(
  currentIndex: number,
  hash: number,
  occupiedStrollIndices: ReadonlySet<number>,
): number {
  const count = LOUNGE_STROLL_POINTS.length;
  const safeCurrent = currentIndex >= 0 ? currentIndex % count : -1;
  const step = STROLL_COPRIME_STEPS[(hash + Math.max(0, currentIndex)) % STROLL_COPRIME_STEPS.length];
  const start = safeCurrent >= 0 ? (safeCurrent + step) % count : (hash + step) % count;

  let fallbackIndex = -1;
  for (let i = 0; i < count; i += 1) {
    const candidate = (start + i * step) % count;
    if (candidate === safeCurrent) {
      continue;
    }
    if (fallbackIndex === -1) {
      fallbackIndex = candidate;
    }
    if (!occupiedStrollIndices.has(candidate)) {
      return candidate;
    }
  }
  return fallbackIndex >= 0 ? fallbackIndex : (Math.max(0, safeCurrent) + 1) % count;
}

/**
 * Membentuk tanda tangan ringkas peta slot 3D untuk mendeteksi perubahan posisi meja kerja maupun rak server.
 */
export function buildSlotMapSignature(slots?: ReadonlyMap<string, SceneSlot>): string {
  if (!slots || slots.size === 0) {
    return "";
  }
  return Array.from(slots.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([key, slot]) => `${key}:${slot.x.toFixed(2)},${slot.z.toFixed(2)},${slot.rotationY.toFixed(2)}`)
    .join(";");
}

/**
 * Membentuk tanda tangan ringkas daftar agent beserta aktivitas, interaksi, kesehatan, folder target, dan slot meja.
 */
export function buildAgentsSignature(
  agents: readonly OfficeAgentInput[],
  workstationSlots?: ReadonlyMap<string, SceneSlot>,
): string {
  return agents
    .map((agent) => {
      const slot = workstationSlots?.get(agent.id);
      const slotKey = slot
        ? [
            slot.x.toFixed(2),
            slot.z.toFixed(2),
            slot.rotationY.toFixed(2),
            (slot.deskScale ?? 1).toFixed(3),
            (slot.deskInputZ ?? 0).toFixed(3),
          ].join(",")
        : "";
      const interactionKey = agent.activeInteraction
        ? `${agent.activeInteraction.targetAgentId}:${agent.activeInteraction.kind}:${agent.activeInteraction.summary}`
        : "";
      return [
        agent.id,
        agent.name,
        agent.nickname ?? "",
        agent.status,
        agent.healthState ?? "normal",
        agent.tier ?? "",
        agent.activityKind ?? "",
        agent.currentActivity ?? "",
        agent.undeliveredCount ?? 0,
        agent.targetFolder ?? "",
        interactionKey,
        slotKey,
      ].join("|");
    })
    .join(";");
}

/**
 * Membentuk tanda tangan ringkas daftar subagent sementara beserta slot induk dan rak server terkait.
 */
export function buildEphemeralSignature(
  subagents: readonly OfficeEphemeralSubagentInput[],
  workstationSlots?: ReadonlyMap<string, SceneSlot>,
  serverRackSlots?: ReadonlyMap<string, SceneSlot>,
): string {
  if (subagents.length === 0) {
    return "";
  }
  return subagents
    .map((sub) => {
      const parentSlot = sub.parentAgentId ? workstationSlots?.get(sub.parentAgentId) : undefined;
      const parentKey = parentSlot ? `${parentSlot.x.toFixed(2)},${parentSlot.z.toFixed(2)}` : "";
      const rackKey = sub.targetFolder ? normalizeFolderKey(sub.targetFolder) : "";
      const rackSlot = rackKey ? serverRackSlots?.get(rackKey) : undefined;
      const rackSlotKey = rackSlot ? `${rackSlot.x.toFixed(2)},${rackSlot.z.toFixed(2)}` : "";
      return [
        sub.id,
        sub.agentType,
        sub.label,
        sub.parentAgentId ?? "",
        sub.activityKind,
        sub.currentActivity ?? "",
        sub.targetFolder ?? "",
        sub.healthState,
        parentKey,
        rackSlotKey,
      ].join("|");
    })
    .join(";");
}

/**
 * Mengonversi data subagent sementara menjadi struktur OfficeAgentInput untuk membangun rig bersama.
 */
export function subagentToAgentInput(sub: OfficeEphemeralSubagentInput): OfficeAgentInput {
  return {
    id: sub.id,
    name: sub.label || sub.agentType,
    nickname: null,
    status: "active",
    healthState: sub.healthState,
    tier: "spesialis",
    activityKind: sub.activityKind,
    currentActivity: sub.currentActivity,
    targetFolder: sub.targetFolder,
  };
}

/**
 * Menghitung titik berdiri aman berjarak ~1.1 unit di samping avatar penerima tanpa bertabrakan atau menembus dinding.
 */
export function resolveVisitSlot(
  senderPos: { x: number; z: number },
  targetPos: { x: number; z: number },
  senderHash: number,
  navGrid: OfficeNavigationGrid,
): SceneSlot {
  let dx = senderPos.x - targetPos.x;
  let dz = senderPos.z - targetPos.z;
  const dist = Math.hypot(dx, dz);

  if (dist < 0.05) {
    const angle = ((senderHash % 8) / 8) * Math.PI * 2;
    dx = Math.cos(angle);
    dz = Math.sin(angle);
  } else {
    dx /= dist;
    dz /= dist;
  }

  let visitX = targetPos.x + dx * VISIT_STAND_DISTANCE;
  let visitZ = targetPos.z + dz * VISIT_STAND_DISTANCE;

  // Menjaga posisi berdiri tetap berada di dalam batas area server, working, koridor, atau lounge penerima
  if (targetPos.x >= AREA_BOUNDS.lounge.minX) {
    visitX = THREE.MathUtils.clamp(
      visitX,
      AREA_BOUNDS.lounge.minX + 0.8,
      AREA_BOUNDS.lounge.maxX - 0.8,
    );
    visitZ = THREE.MathUtils.clamp(
      visitZ,
      AREA_BOUNDS.lounge.minZ + 1.0,
      AREA_BOUNDS.lounge.maxZ - 1.0,
    );
  } else if (targetPos.x <= AREA_BOUNDS.server.maxX) {
    visitX = THREE.MathUtils.clamp(
      visitX,
      AREA_BOUNDS.server.minX + 0.8,
      AREA_BOUNDS.server.maxX - 0.8,
    );
    visitZ = THREE.MathUtils.clamp(
      visitZ,
      AREA_BOUNDS.server.minZ + 1.0,
      AREA_BOUNDS.server.maxZ - 1.0,
    );
  } else if (targetPos.x <= AREA_BOUNDS.working.maxX) {
    visitX = THREE.MathUtils.clamp(
      visitX,
      AREA_BOUNDS.working.minX + 0.8,
      AREA_BOUNDS.working.maxX - 0.8,
    );
    visitZ = THREE.MathUtils.clamp(
      visitZ,
      AREA_BOUNDS.working.minZ + 1.0,
      AREA_BOUNDS.working.maxZ - 1.0,
    );
  } else {
    visitZ = THREE.MathUtils.clamp(
      visitZ,
      AREA_BOUNDS.coridor.minZ + 0.8,
      AREA_BOUNDS.coridor.maxZ - 0.8,
    );
  }

  const safePoint = navGrid.findNearestWalkablePoint(visitX, visitZ);
  const rotationY = Math.atan2(targetPos.x - safePoint.x, targetPos.z - safePoint.z);
  return { x: safePoint.x, y: FLOOR_SURFACE_Y, z: safePoint.z, rotationY };
}

/**
 * Menentukan posisi duduk pada meja hirarki atau fallback berdiri aman di working area bagi avatar aktif.
 */
export function resolveActivePlacement(
  agentId: string,
  fallbackIndex: number,
  workstationSlots?: ReadonlyMap<string, SceneSlot>,
): {
  activity: "working" | "working_standing";
  slot: SceneSlot;
  usedFallback: boolean;
} {
  const assignedSlot = workstationSlots?.get(agentId);
  if (assignedSlot) {
    return { activity: "working", slot: assignedSlot, usedFallback: false };
  }

  const baseSlot = WORKING_OVERFLOW_SLOTS[fallbackIndex % WORKING_OVERFLOW_SLOTS.length];
  const extraLayer = Math.floor(fallbackIndex / WORKING_OVERFLOW_SLOTS.length);
  const lateralShift =
    extraLayer === 0
      ? 0
      : (extraLayer % 2 === 1 ? 1 : -1) * Math.ceil(extraLayer / 2) * 0.65;

  return {
    activity: "working_standing",
    usedFallback: true,
    slot: {
      x: THREE.MathUtils.clamp(
        baseSlot.x + lateralShift,
        WORKSTATION_SAFE_BOUNDS.minX,
        WORKSTATION_SAFE_BOUNDS.maxX,
      ),
      y: baseSlot.y,
      z: THREE.MathUtils.clamp(
        baseSlot.z,
        WORKSTATION_SAFE_BOUNDS.minZ,
        WORKSTATION_SAFE_BOUNDS.maxZ,
      ),
      rotationY: baseSlot.rotationY,
    },
  };
}

/**
 * Memeriksa apakah aktivitas termasuk kategori santai di lounge area.
 */
export function isIdleLoungeActivity(activity: AvatarActivity): activity is IdleActivityType {
  return (
    activity !== "working" &&
    activity !== "working_standing" &&
    activity !== "visiting" &&
    activity !== "visiting_rack"
  );
}

/**
 * Menghitung slot berdiri aman yang tidak bertabrakan untuk avatar yang mengakses rak server yang sama secara bersamaan.
 */
function resolveRackVisitSlot(
  baseSlot: SceneSlot,
  folderKey: string,
  rackVisitorCounts: Map<string, number>,
  navGrid: OfficeNavigationGrid,
): SceneSlot {
  const count = rackVisitorCounts.get(folderKey) ?? 0;
  rackVisitorCounts.set(folderKey, count + 1);
  if (count === 0) {
    return baseSlot;
  }

  const xOffsets = [0.55, -0.55, 0.9, -0.9, 1.2, -1.2];
  const offset = xOffsets[(count - 1) % xOffsets.length];
  const candX = THREE.MathUtils.clamp(
    baseSlot.x + offset,
    AREA_BOUNDS.server.minX + 0.45,
    AREA_BOUNDS.server.maxX - 0.45,
  );
  if (navGrid.isWalkablePoint(candX, baseSlot.z)) {
    return { ...baseSlot, x: candX };
  }
  const safe = navGrid.findNearestWalkablePoint(candX, baseSlot.z);
  return { x: safe.x, y: FLOOR_SURFACE_Y, z: safe.z, rotationY: baseSlot.rotationY };
}

/**
 * Menghitung lebih awal avatar atau subagent sementara yang sedang melanjutkan kunjungan rak agar pengunjung baru tidak menumpuk.
 */
export function preCountOngoingRackVisitors<T>(
  items: readonly T[],
  existingRigs: ReadonlyMap<string, AvatarRig>,
  serverRackSlots: ReadonlyMap<string, SceneSlot> | undefined,
  rackLayoutChanged: boolean,
  rackVisitorCounts: Map<string, number>,
  resolveCandidate: (item: T) => { id: string; targetFolder?: string | null } | null,
): Set<string> {
  const preCountedIds = new Set<string>();
  if (rackLayoutChanged) {
    return preCountedIds;
  }

  for (const item of items) {
    const candidate = resolveCandidate(item);
    if (!candidate || !candidate.targetFolder) {
      continue;
    }
    const existingRig = existingRigs.get(candidate.id);
    const nextKey = normalizeFolderKey(candidate.targetFolder);
    const prevKey = existingRig?.rackVisitFolder
      ? normalizeFolderKey(existingRig.rackVisitFolder)
      : null;
    if (
      existingRig &&
      existingRig.activity === "visiting_rack" &&
      prevKey === nextKey &&
      nextKey &&
      serverRackSlots?.has(nextKey)
    ) {
      rackVisitorCounts.set(nextKey, (rackVisitorCounts.get(nextKey) ?? 0) + 1);
      preCountedIds.add(candidate.id);
    }
  }

  return preCountedIds;
}

/**
 * Menetapkan antrean waypoint kunjungan rak server saat rig baru dibuat dalam status visiting_rack.
 */
export function initCreatedRackVisitWaypoints(
  rig: AvatarRig,
  startSlot: SceneSlot,
  targetSlot: SceneSlot,
  navGrid: OfficeNavigationGrid,
): void {
  const waypoints = buildTransitionWaypoints(
    startSlot.x,
    startSlot.z,
    targetSlot.x,
    targetSlot.z,
    navGrid,
  );
  if (waypoints.length > 0) {
    assignTransitionWaypoints(rig, waypoints);
    setHandPropsVisible(rig, false);
    return;
  }
  rig.root.position.set(targetSlot.x, targetSlot.y, targetSlot.z);
  rig.root.rotation.y = targetSlot.rotationY;
}

/**
 * Menentukan apakah avatar harus menuju atau mempertahankan kunjungan fisik ke rak server beserta cooldown per folder.
 */
export function resolveRackVisitAssignment(
  existingRig: AvatarRig | undefined,
  isEligible: boolean,
  targetFolderRaw: string | null | undefined,
  homeActivity: AvatarActivity,
  homeSlot: SceneSlot,
  serverRackSlots: ReadonlyMap<string, SceneSlot> | undefined,
  currentElapsed: number,
  rackVisitorCounts: Map<string, number>,
  navGrid: OfficeNavigationGrid,
  rackLayoutChanged = false,
  isPreservedPreCounted = false,
): {
  activity: AvatarActivity;
  slot: SceneSlot;
  rackVisitFolder: string | null;
  preserveVisit: boolean;
} {
  const prevFolder = existingRig?.rackVisitFolder ?? null;
  const prevKey = prevFolder ? normalizeFolderKey(prevFolder) : null;
  const targetFolder = targetFolderRaw?.trim() || "";
  const targetKey = targetFolder ? normalizeFolderKey(targetFolder) : "";
  const baseRackSlot = targetKey ? serverRackSlots?.get(targetKey) : undefined;

  if (!isEligible || !targetKey || !baseRackSlot) {
    if (prevKey && existingRig) {
      existingRig.rackVisitArrived = false;
      existingRig.rackVisitUntil = 0;
    }
    return { activity: homeActivity, slot: homeSlot, rackVisitFolder: null, preserveVisit: false };
  }

  const displayFolder = resolveFolderDisplayName(targetFolder) || targetKey;

  if (
    existingRig &&
    prevKey === targetKey &&
    existingRig.activity === "visiting_rack" &&
    !rackLayoutChanged
  ) {
    if (!isPreservedPreCounted) {
      rackVisitorCounts.set(targetKey, (rackVisitorCounts.get(targetKey) ?? 0) + 1);
    }
    return {
      activity: "visiting_rack",
      slot: existingRig.targetSlot,
      rackVisitFolder: displayFolder,
      preserveVisit: true,
    };
  }

  if (prevKey && prevKey !== targetKey && existingRig) {
    existingRig.rackVisitCooldownMap.set(prevKey, currentElapsed + RACK_VISIT_COOLDOWN_SECONDS);
    existingRig.rackVisitArrived = false;
    existingRig.rackVisitUntil = 0;
  }

  const cooldownUntil = existingRig?.rackVisitCooldownMap.get(targetKey) ?? 0;
  if (currentElapsed < cooldownUntil) {
    return { activity: homeActivity, slot: homeSlot, rackVisitFolder: null, preserveVisit: false };
  }

  if (existingRig) {
    existingRig.rackVisitArrived = false;
    existingRig.rackVisitUntil = 0;
  }

  return {
    activity: "visiting_rack",
    slot: resolveRackVisitSlot(baseRackSlot, targetKey, rackVisitorCounts, navGrid),
    rackVisitFolder: displayFolder,
    preserveVisit: false,
  };
}

/**
 * Menentukan titik berdiri walkable di samping meja agent induk atau slot overflow untuk subagent sementara.
 */
export function resolveEphemeralHomeSlot(
  sub: OfficeEphemeralSubagentInput,
  overflowIndex: number,
  workstationSlots: ReadonlyMap<string, SceneSlot> | undefined,
  usedPositions: { x: number; z: number }[],
  navGrid: OfficeNavigationGrid,
): { slot: SceneSlot; usedOverflow: boolean } {
  const parentSlot = sub.parentAgentId ? workstationSlots?.get(sub.parentAgentId) : undefined;
  if (parentSlot) {
    const offsets: readonly (readonly [number, number])[] = [
      [1.15, 0],
      [-1.15, 0],
      [1.15, 0.55],
      [-1.15, 0.55],
      [0, 0.95],
      [0, -0.95],
      [1.45, -0.45],
      [-1.45, -0.45],
    ];
    for (const [ox, oz] of offsets) {
      const cx = THREE.MathUtils.clamp(
        parentSlot.x + ox,
        WORKSTATION_SAFE_BOUNDS.minX,
        WORKSTATION_SAFE_BOUNDS.maxX,
      );
      const cz = THREE.MathUtils.clamp(
        parentSlot.z + oz,
        WORKSTATION_SAFE_BOUNDS.minZ,
        WORKSTATION_SAFE_BOUNDS.maxZ,
      );
      const collides = usedPositions.some((pos) => Math.hypot(pos.x - cx, pos.z - cz) < 0.65);
      if (!collides && navGrid.isWalkablePoint(cx, cz)) {
        usedPositions.push({ x: cx, z: cz });
        return {
          usedOverflow: false,
          slot: {
            x: cx,
            y: FLOOR_SURFACE_Y,
            z: cz,
            rotationY: Math.atan2(parentSlot.x - cx, parentSlot.z - cz),
          },
        };
      }
    }
    const safe = navGrid.findNearestWalkablePoint(parentSlot.x + 1.15, parentSlot.z);
    usedPositions.push({ x: safe.x, z: safe.z });
    return {
      usedOverflow: false,
      slot: {
        x: safe.x,
        y: FLOOR_SURFACE_Y,
        z: safe.z,
        rotationY: Math.atan2(parentSlot.x - safe.x, parentSlot.z - safe.z),
      },
    };
  }

  const base = WORKING_OVERFLOW_SLOTS[overflowIndex % WORKING_OVERFLOW_SLOTS.length];
  const extraLayer = Math.floor(overflowIndex / WORKING_OVERFLOW_SLOTS.length);
  const lateralShift =
    extraLayer === 0
      ? 0
      : (extraLayer % 2 === 1 ? 1 : -1) * Math.ceil(extraLayer / 2) * 0.65;
  const candX = THREE.MathUtils.clamp(
    base.x + lateralShift,
    WORKSTATION_SAFE_BOUNDS.minX,
    WORKSTATION_SAFE_BOUNDS.maxX,
  );
  const candZ = THREE.MathUtils.clamp(
    base.z,
    WORKSTATION_SAFE_BOUNDS.minZ,
    WORKSTATION_SAFE_BOUNDS.maxZ,
  );
  const safe = navGrid.findNearestWalkablePoint(candX, candZ);
  usedPositions.push({ x: safe.x, z: safe.z });
  return {
    usedOverflow: true,
    slot: {
      x: safe.x,
      y: FLOOR_SURFACE_Y,
      z: safe.z,
      rotationY: base.rotationY,
    },
  };
}

/**
 * Mengakhiri kunjungan rak server setelah durasi selesai, mencatat cooldown, dan mengarahkan avatar kembali ke posisi kerja asal.
 */
function finishRackVisitAndReturnHome(
  rig: AvatarRig,
  elapsedSeconds: number,
  navGrid: OfficeNavigationGrid,
  blueprintModeEnabled: boolean,
  locale: Locale,
): void {
  if (rig.rackVisitFolder) {
    rig.rackVisitCooldownMap.set(
      normalizeFolderKey(rig.rackVisitFolder),
      elapsedSeconds + RACK_VISIT_COOLDOWN_SECONDS,
    );
  }
  rig.rackVisitFolder = null;
  rig.rackVisitArrived = false;
  rig.rackVisitUntil = 0;
  rig.activity = rig.homeActivity;
  rig.targetSlot = { ...rig.homeSlot };
  syncActivityProp(rig, rig.activity, blueprintModeEnabled);
  syncAvatarBadge(rig, rig.agent, rig.activity, locale);

  const waypoints = buildTransitionWaypoints(
    rig.root.position.x,
    rig.root.position.z,
    rig.homeSlot.x,
    rig.homeSlot.z,
    navGrid,
  );
  if (waypoints.length > 0) {
    assignTransitionWaypoints(rig, waypoints);
    setHandPropsVisible(rig, false);
    return;
  }

  assignTransitionWaypoints(rig, []);
  rig.root.position.set(rig.homeSlot.x, rig.homeSlot.y, rig.homeSlot.z);
  rig.root.rotation.y = rig.homeSlot.rotationY;
  setHandPropsVisible(rig, true);
  applyBasePosture(rig);
  if (rig.isEphemeral) {
    applyRigOpacity(rig, EPHEMERAL_BASE_OPACITY);
  }
}

/**
 * Memperbarui state dan animasi kunjungan rak server pada setiap frame serta menangani kepulangan saat durasi selesai.
 */
export function tickVisitingRackState(
  rig: AvatarRig,
  elapsedSeconds: number,
  t: number,
  navGrid: OfficeNavigationGrid,
  blueprintModeEnabled: boolean,
  locale: Locale = DEFAULT_LOCALE,
): boolean {
  if (rig.activity !== "visiting_rack") {
    return false;
  }
  if (!rig.rackVisitArrived) {
    rig.rackVisitArrived = true;
    rig.rackVisitUntil = elapsedSeconds + RACK_VISIT_DURATION_SECONDS;
  }
  if (elapsedSeconds >= rig.rackVisitUntil) {
    finishRackVisitAndReturnHome(rig, elapsedSeconds, navGrid, blueprintModeEnabled, locale);
    return true;
  }
  animateVisitingRackPose(rig, t);
  return true;
}

/**
 * Menghitung waktu rotasi aktivitas santai berikutnya secara deterministik dan bertahap per avatar.
 */
export function scheduleNextLoungeSwitch(elapsedSeconds: number, hash: number, step: number): number {
  const span = LOUNGE_ROTATION_MAX_SECONDS - LOUNGE_ROTATION_MIN_SECONDS + 1;
  return elapsedSeconds + LOUNGE_ROTATION_MIN_SECONDS + ((hash + step * 7) % span);
}

/**
 * Mengambil slot aktivitas santai kosong di lounge area secara deterministik atau mengembalikan null bila seluruh slot penuh.
 */
export function claimFreeLoungeSlot(
  preferred: LoungeSlotActivity,
  occupiedSlotKeys: Set<string>,
  excludeSlotKey: string | null = null,
): { activity: LoungeSlotActivity; slot: SceneSlot; slotKey: string } | null {
  const startIndex = LOUNGE_SLOT_ACTIVITIES.indexOf(preferred);
  for (let i = 0; i < LOUNGE_SLOT_ACTIVITIES.length; i += 1) {
    const candidate = LOUNGE_SLOT_ACTIVITIES[(startIndex + i) % LOUNGE_SLOT_ACTIVITIES.length];
    const slots = LOUNGE_ACTIVITY_SLOTS[candidate];
    for (let slotIndex = 0; slotIndex < slots.length; slotIndex += 1) {
      const slotKey = `${candidate}:${slotIndex}`;
      if (!occupiedSlotKeys.has(slotKey) && slotKey !== excludeSlotKey) {
        occupiedSlotKeys.add(slotKey);
        return { activity: candidate, slot: slots[slotIndex], slotKey };
      }
    }
  }
  return null;
}

/**
 * Mengalokasikan slot aktivitas santai atau titik jelajah jalan santai walkable di lounge area untuk sync dan transisi grace.
 */
export function allocateIdleLoungeDestination(
  agentId: string,
  occupiedSlotKeys: Set<string>,
  occupiedStrollIndices: Set<number>,
  walkOrderIndex: number,
  navGrid: OfficeNavigationGrid,
): {
  activity: IdleActivityType;
  slot: SceneSlot;
  loungeSlotKey: string | null;
  strollPointIndex: number;
} {
  const hash = hashString(agentId);
  const preferredRaw = IDLE_ACTIVITIES[hash % IDLE_ACTIVITIES.length];

  if (preferredRaw !== "walking_lounge") {
    const claimed = claimFreeLoungeSlot(preferredRaw, occupiedSlotKeys);
    if (claimed) {
      return {
        activity: claimed.activity,
        slot: claimed.slot,
        loungeSlotKey: claimed.slotKey,
        strollPointIndex: -1,
      };
    }
  }

  const pointIndex = selectInitialStrollPointIndex(hash, walkOrderIndex, occupiedStrollIndices);
  occupiedStrollIndices.add(pointIndex);
  return {
    activity: "walking_lounge",
    slot: resolveWalkableStrollSlot(pointIndex, navGrid),
    loungeSlotKey: null,
    strollPointIndex: pointIndex,
  };
}

/**
 * Mengarahkan avatar walking_lounge berjalan menuju titik jelajah baru via rute A* bebas halangan.
 */
export function startLoungeStrollToPoint(
  rig: AvatarRig,
  allRigs: ReadonlyMap<string, AvatarRig>,
  navGrid: OfficeNavigationGrid,
  elapsedSeconds: number,
): void {
  const hash = hashString(rig.agent.id);
  const occupiedIndices = collectOccupiedStrollIndices(allRigs, rig);
  const nextIndex = selectNextStrollPointIndex(rig.strollPointIndex, hash, occupiedIndices);
  const nextSlot = resolveWalkableStrollSlot(nextIndex, navGrid);

  rig.strollPointIndex = nextIndex;
  rig.targetSlot = { ...nextSlot };

  const waypoints = buildTransitionWaypoints(
    rig.root.position.x,
    rig.root.position.z,
    nextSlot.x,
    nextSlot.z,
    navGrid,
  );
  if (waypoints.length > 0) {
    assignTransitionWaypoints(rig, waypoints);
    setHandPropsVisible(rig, false);
    return;
  }

  assignTransitionWaypoints(rig, []);
  rig.root.position.set(nextSlot.x, nextSlot.y, nextSlot.z);
  completeTransitionArrival(rig, elapsedSeconds);
}

/**
 * Memajukan rig tepat ke waypoint tujuan, mereset timer kemacetan, dan menyelesaikan transisi bila rute habis.
 */
function advanceToNextWaypoint(
  rig: AvatarRig,
  target: Waypoint2D,
  elapsedSeconds: number,
): void {
  rig.root.position.set(target.x, FLOOR_SURFACE_Y, target.z);
  rig.waypoints.shift();
  rig.stuckTimer = 0;
  rig.lastWaypointDist = Number.POSITIVE_INFINITY;

  if (rig.waypoints.length === 0) {
    completeTransitionArrival(rig, elapsedSeconds);
  }
}

/**
 * Menggerakkan rig avatar melewati antrean waypoint transisi dengan animasi berjalan tegak natural dan pemulihan kemacetan.
 */
export function advanceTransitionWalk(
  rig: AvatarRig,
  elapsedSeconds: number,
  delta: number,
  allRigGroups: readonly ReadonlyMap<string, AvatarRig>[],
  navGrid: OfficeNavigationGrid,
): void {
  const nextWaypoint = rig.waypoints[0];
  if (!nextWaypoint) {
    assignTransitionWaypoints(rig, []);
    completeTransitionArrival(rig, elapsedSeconds);
    return;
  }

  setHandPropsVisible(rig, false);
  resetStandingBodyOffsets(rig);

  const dx = nextWaypoint.x - rig.root.position.x;
  const dz = nextWaypoint.z - rig.root.position.z;
  const dist = Math.hypot(dx, dz);
  const step = WALK_TRANSITION_SPEED * delta;

  if (dist <= step || dist < 0.02) {
    advanceToNextWaypoint(rig, nextWaypoint, elapsedSeconds);
    return;
  }

  // Memantau progres jarak untuk mendeteksi avatar tertahan dan melewati belokan macet
  if (dist < rig.lastWaypointDist - 0.01) {
    rig.stuckTimer = 0;
    rig.lastWaypointDist = dist;
  } else {
    rig.stuckTimer += delta;
  }

  if (rig.stuckTimer > 3.2) {
    advanceToNextWaypoint(rig, nextWaypoint, elapsedSeconds);
    return;
  }

  const dirX = dx / dist;
  const dirZ = dz / dist;
  let moveX = dirX * step;
  let moveZ = dirZ * step;

  // Menghindari tabrakan saat berpapasan kecuali saat mendekati tujuan atau saat avatar mulai tertahan
  const isNearFinalTarget = rig.waypoints.length === 1 && dist < 1.0;
  const allowYield = dist >= 0.55 && !isNearFinalTarget && rig.stuckTimer <= 0.8;

  if (allowYield) {
    let yielded = false;
    for (const rigGroup of allRigGroups) {
      for (const other of rigGroup.values()) {
        if (other === rig || other.isFadingOut) {
          continue;
        }
        const relX = other.root.position.x - rig.root.position.x;
        const relZ = other.root.position.z - rig.root.position.z;
        const sepDist = Math.hypot(relX, relZ);
        if (sepDist > 0.01 && sepDist < 0.72) {
          const forwardDot = (relX * dirX + relZ * dirZ) / sepDist;
          if (forwardDot > 0.15) {
            const rightX = -dirZ;
            const rightZ = dirX;
            const yieldStep = step * 0.75;
            const candX = rig.root.position.x + moveX + rightX * yieldStep;
            const candZ = rig.root.position.z + moveZ + rightZ * yieldStep;
            if (navGrid.isWalkablePoint(candX, candZ)) {
              moveX += rightX * yieldStep;
              moveZ += rightZ * yieldStep;
            }
            yielded = true;
            break;
          }
        }
      }
      if (yielded) {
        break;
      }
    }
  }

  rig.root.position.x += moveX;
  rig.root.position.z += moveZ;
  rig.root.position.y = FLOOR_SURFACE_Y;
  rig.root.rotation.y = Math.atan2(dirX, dirZ);

  applyWalkCycle(rig, elapsedSeconds * 7.2 + rig.phaseOffset, 0.58);
  rig.head.rotation.x = 0;
  rig.head.rotation.y = Math.sin(elapsedSeconds * 2.2 + rig.phaseOffset) * 0.08;
}

export { EPHEMERAL_BASE_OPACITY };
