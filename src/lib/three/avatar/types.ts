import * as THREE from "three";
import type { Locale } from "@/lib/i18n";
import type {
  BlueprintAgentRoute,
  DeskMouseMotionState,
  IdleActivityType,
  ObstacleRect,
  OfficeAgentActivityKind,
  OfficeAgentHealthState,
  OfficeAgentInput,
  OfficeAgentStatus,
  OfficeEphemeralSubagentInput,
  SceneSlot,
} from "@/lib/three/types";

/**
 * Mendefinisikan seluruh ragam aktivitas animasi avatar termasuk posisi kerja berdiri dan kunjungan ke agent maupun rak server.
 */
export type AvatarActivity =
  | "working"
  | "working_standing"
  | "visiting"
  | "visiting_rack"
  | IdleActivityType;

/**
 * Mendefinisikan titik koordinat lintasan berjalan pada bidang XZ.
 */
export interface Waypoint2D {
  x: number;
  z: number;
}

/**
 * Mendefinisikan entri cache rute Blueprint yang dapat dipakai ulang per rig tanpa alokasi objek per frame.
 */
export interface AvatarRouteCacheEntry {
  points: { x: number; z: number }[];
  route: BlueprintAgentRoute;
}

/**
 * Mendefinisikan kumpulan material standar matte voxel untuk satu rig avatar prosedural.
 */
export interface AvatarMaterials {
  skin: THREE.MeshStandardMaterial;
  shirt: THREE.MeshStandardMaterial;
  secondary: THREE.MeshStandardMaterial;
  accent?: THREE.MeshStandardMaterial;
  pants: THREE.MeshStandardMaterial;
  belt: THREE.MeshStandardMaterial;
  shoe: THREE.MeshStandardMaterial;
  sole: THREE.MeshStandardMaterial;
  hair: THREE.MeshStandardMaterial;
  eye: THREE.MeshStandardMaterial;
  blush?: THREE.MeshStandardMaterial;
  glassesFrame?: THREE.MeshStandardMaterial;
  glassesLens?: THREE.MeshStandardMaterial;
}

/**
 * Mendefinisikan referensi bagian tubuh, sendi artikulasi, badge, properti, dan state transisi avatar.
 */
export interface AvatarRig {
  agent: OfficeAgentInput;
  materials: AvatarMaterials;
  root: THREE.Group;
  bodyPivot: THREE.Group;
  head: THREE.Group;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  leftElbow: THREE.Group;
  rightElbow: THREE.Group;
  leftHand: THREE.Group;
  rightHand: THREE.Group;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
  leftKnee: THREE.Group;
  rightKnee: THREE.Group;
  leftHandPropGroup: THREE.Group;
  rightHandPropGroup: THREE.Group;
  propActivity: AvatarActivity | null;
  labelSprite: THREE.Sprite;
  labelKey: string;
  envelopeGroup: THREE.Group;
  feedbackBadgeSprite: THREE.Sprite | null;
  visitingTargetId: string | null;
  pendingIdleSince: number | null;
  rackVisitFolder: string | null;
  rackVisitArrived: boolean;
  rackVisitUntil: number;
  rackVisitCooldownMap: Map<string, number>;
  homeActivity: AvatarActivity;
  homeSlot: SceneSlot;
  isEphemeral: boolean;
  isFadingOut: boolean;
  fadeRemaining: number;
  activity: AvatarActivity;
  loungeSlotKey: string | null;
  nextLoungeSwitchAt: number;
  loungeRotationStep: number;
  targetSlot: SceneSlot;
  waypoints: Waypoint2D[];
  stuckTimer: number;
  lastWaypointDist: number;
  isTransitioning: boolean;
  phaseOffset: number;
  strollPointIndex: number;
  strollPauseUntil: number;
  deskMouseState: DeskMouseMotionState;
  routeCache: AvatarRouteCacheEntry;
  wasWorkingAtDesk: boolean;
  lastWorkingDeskKind: OfficeAgentActivityKind | undefined;
  lastWorkingDeskStatus: OfficeAgentStatus | undefined;
  lastWorkingDeskHealth: OfficeAgentHealthState | undefined;
}

/**
 * Mendefinisikan kontroler sistem avatar 3D yang tersinkronisasi dinamis dengan status agent, rak server, dan subagent sementara.
 */
export interface AvatarSystem {
  group: THREE.Group;
  syncAvatars: (
    agents: readonly OfficeAgentInput[],
    workstationSlots?: ReadonlyMap<string, SceneSlot>,
    obstacles?: readonly ObstacleRect[],
    serverRackSlots?: ReadonlyMap<string, SceneSlot>,
    ephemeralSubagents?: readonly OfficeEphemeralSubagentInput[],
  ) => void;
  setPendingFeedback: (active: boolean) => void;
  setBlueprintMode: (enabled: boolean) => void;
  setLocale: (locale: Locale) => void;
  updateAvatars: (elapsedSeconds: number) => void;
  getAvatarPosition: (agentId: string, target?: THREE.Vector3) => THREE.Vector3 | null;
  getAgentRoutes: () => readonly BlueprintAgentRoute[];
  getWorkingDeskVersion: () => number;
  getWorkingAtDeskAgentIds: () => ReadonlySet<string>;
  hasPlayingGameAvatar: () => boolean;
  getDeskMouseStates: () => ReadonlyMap<string, DeskMouseMotionState>;
  dispose: () => void;
}

/**
 * Menetapkan konstanta proporsi anatomi voxel chibi dan parameter durasi transisi avatar.
 */
export const AVATAR_BASE_HEAD_TOP = 1.54;
export const AVATAR_TARGET_HEAD_TOP = 1.25;
export const AVATAR_BODY_SCALE = AVATAR_TARGET_HEAD_TOP / AVATAR_BASE_HEAD_TOP;
export const HIP_Y = 0.54;
export const THIGH_LENGTH = 0.24;
export const CALF_LENGTH = 0.22;
export const SHOE_UPPER_HEIGHT = 0.06;
export const SHOE_SOLE_HEIGHT = 0.02;
export const SHOULDER_Y = 0.94;
export const UPPER_ARM_LENGTH = 0.19;
export const FOREARM_LENGTH = 0.18;
export const IDLE_LEAVE_DESK_GRACE_SECONDS = 4;
export const LABEL_SPRITE_Y = 1.68;
export const LABEL_SCALE_X = 2.35 * 0.75;
export const LABEL_SCALE_Y = 0.63 * 0.75;
export const FEEDBACK_BADGE_BASE_Y = LABEL_SPRITE_Y + 0.42;
export const ENVELOPE_BASE_Y = 1.24;
export const VISIT_STAND_DISTANCE = 1.1;
export const RACK_VISIT_DURATION_SECONDS = 6;
export const RACK_VISIT_COOLDOWN_SECONDS = 25;
export const EPHEMERAL_BASE_OPACITY = 0.56;
export const EPHEMERAL_FADE_OUT_SECONDS = 0.5;
export const WALK_TRANSITION_SPEED = 3.2;
export const SIGNIFICANT_MOVE_DIST_SQ = 0.04;
export const ALERT_COLOR = new THREE.Color(0xef4444);
export const NORMAL_TINT_COLOR = new THREE.Color(0xffffff);
