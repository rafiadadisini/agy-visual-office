import * as THREE from "three";
import {
  AVATAR_BODY_SCALE,
  type AvatarActivity,
  type AvatarRig,
  FOREARM_LENGTH,
  SHOULDER_Y,
  UPPER_ARM_LENGTH,
} from "@/lib/three/avatar/types";
import type { DeskMouseMotionState, OfficeAgentActivityKind } from "@/lib/three/types";
import { DESK_KEYBOARD_LOCAL_X, DESK_MOUSE_LOCAL_X } from "@/lib/three/workstationProps";

/**
 * Mendefinisikan profil posisi dan sudut sendi duduk ergonomis untuk setiap jenis dudukan kantor.
 */
interface SeatedPostureProfile {
  pivotY: number;
  pivotZ: number;
  torsoPitch: number;
  hipAngle: number;
  kneeAngle: number;
  thighSpread: number;
}

const SEATED_POSTURE_PROFILES: Record<
  "working" | "sitting_sofa" | "reading_book" | "playing_game" | "eating",
  SeatedPostureProfile
> = {
  working: {
    pivotY: 0.16,
    pivotZ: 0.14,
    torsoPitch: 0.10,
    hipAngle: -Math.PI / 2 - 0.10,
    kneeAngle: Math.PI / 2 - 0.05,
    thighSpread: 0.06,
  },
  eating: {
    pivotY: 0.1,
    pivotZ: 0.11,
    torsoPitch: 0.04,
    hipAngle: -Math.PI / 2 - 0.06,
    kneeAngle: Math.PI / 2 - 0.06,
    thighSpread: 0.06,
  },
  sitting_sofa: {
    pivotY: 0.09,
    pivotZ: 0.13,
    torsoPitch: -0.05,
    hipAngle: -Math.PI / 2 + 0.01,
    kneeAngle: Math.PI / 2 - 0.14,
    thighSpread: 0.1,
  },
  reading_book: {
    pivotY: 0.06,
    pivotZ: 0.16,
    torsoPitch: 0.03,
    hipAngle: -Math.PI / 2 - 0.07,
    kneeAngle: Math.PI / 2 - 0.1,
    thighSpread: 0.08,
  },
  playing_game: {
    pivotY: -0.015,
    pivotZ: 0.08,
    torsoPitch: -0.08,
    hipAngle: -Math.PI / 2 - 0.02,
    kneeAngle: Math.PI / 2 - 0.18,
    thighSpread: 0.12,
  },
};

/**
 * Mendefinisikan profil rasio waktu dan irama gerak tangan untuk setiap kategori aktivitas teknis di meja kerja.
 */
interface WorkingActivityProfile {
  cycleSeconds: number;
  mouseRatio: number;
  pauseRatio: number;
  typingSpeed: number;
  mouseSpeed: number;
  mouseAmp: number;
  scrollMode: boolean;
  dragMode: boolean;
  headScanAmp: number;
  headPitchBase: number;
}

const WORKING_ACTIVITY_PROFILES: Record<OfficeAgentActivityKind, WorkingActivityProfile> = {
  coding: {
    cycleSeconds: 11.2,
    mouseRatio: 0.45,
    pauseRatio: 0,
    typingSpeed: 1.0,
    mouseSpeed: 1.0,
    mouseAmp: 0.92,
    scrollMode: false,
    dragMode: false,
    headScanAmp: 0.11,
    headPitchBase: 0.03,
  },
  terminal: {
    cycleSeconds: 10.5,
    mouseRatio: 0.18,
    pauseRatio: 0,
    typingSpeed: 1.24,
    mouseSpeed: 1.05,
    mouseAmp: 0.72,
    scrollMode: false,
    dragMode: false,
    headScanAmp: 0.09,
    headPitchBase: 0.06,
  },
  reading: {
    cycleSeconds: 12.0,
    mouseRatio: 0.80,
    pauseRatio: 0,
    typingSpeed: 0.75,
    mouseSpeed: 0.72,
    mouseAmp: 0.62,
    scrollMode: true,
    dragMode: false,
    headScanAmp: 0.22,
    headPitchBase: 0.04,
  },
  researching: {
    cycleSeconds: 12.0,
    mouseRatio: 0.80,
    pauseRatio: 0,
    typingSpeed: 0.8,
    mouseSpeed: 0.82,
    mouseAmp: 0.72,
    scrollMode: true,
    dragMode: false,
    headScanAmp: 0.24,
    headPitchBase: 0.03,
  },
  orchestrating: {
    cycleSeconds: 11.0,
    mouseRatio: 0.55,
    pauseRatio: 0,
    typingSpeed: 1.05,
    mouseSpeed: 1.12,
    mouseAmp: 1.0,
    scrollMode: false,
    dragMode: true,
    headScanAmp: 0.26,
    headPitchBase: 0.01,
  },
  thinking: {
    cycleSeconds: 12.5,
    mouseRatio: 0.50,
    pauseRatio: 0.20,
    typingSpeed: 0.72,
    mouseSpeed: 0.55,
    mouseAmp: 0.55,
    scrollMode: false,
    dragMode: false,
    headScanAmp: 0.14,
    headPitchBase: 0.03,
  },
  idle: {
    cycleSeconds: 12.5,
    mouseRatio: 0.50,
    pauseRatio: 0.20,
    typingSpeed: 0.72,
    mouseSpeed: 0.55,
    mouseAmp: 0.55,
    scrollMode: false,
    dragMode: false,
    headScanAmp: 0.14,
    headPitchBase: 0.03,
  },
};

/**
 * Memeriksa apakah jenis aktivitas avatar menggunakan postur duduk pada kursi atau sofa.
 */
export function isSeatedActivity(activity: AvatarActivity): boolean {
  return (
    activity === "working" ||
    activity === "sitting_sofa" ||
    activity === "reading_book" ||
    activity === "playing_game" ||
    activity === "eating"
  );
}

/**
 * Mengembalikan profil posisi dan sudut sendi duduk sesuai jenis dudukan aktivitas avatar.
 */
function resolveSeatedPosture(activity: AvatarActivity): SeatedPostureProfile {
  if (activity in SEATED_POSTURE_PROFILES) {
    return SEATED_POSTURE_PROFILES[activity as keyof typeof SEATED_POSTURE_PROFILES];
  }
  return SEATED_POSTURE_PROFILES.working;
}

/**
 * Mengembalikan seluruh offset posisi dan rotasi duduk pada badan serta pangkal paha ke posisi berdiri bersih.
 */
export function resetStandingBodyOffsets(rig: AvatarRig): void {
  rig.bodyPivot.position.y = 0;
  rig.bodyPivot.position.z = 0;
  rig.bodyPivot.rotation.x = 0;
  rig.bodyPivot.rotation.z = 0;
  rig.leftLeg.rotation.y = 0;
  rig.rightLeg.rotation.y = 0;
}

/**
 * Mengembalikan rotasi yaw bahu dan fleksi pergelangan kedua tangan ke nilai netral di luar pose kerja meja.
 */
export function resetArmYawAndWrists(rig: AvatarRig): void {
  rig.leftArm.rotation.y = 0;
  rig.rightArm.rotation.y = 0;
  rig.leftHand.rotation.x = 0;
  rig.rightHand.rotation.x = 0;
}

/**
 * Menerapkan postur dasar duduk atau berdiri serta mengembalikan seluruh rotasi sendi tubuh ke posisi bersih.
 */
export function applyBasePosture(rig: AvatarRig): void {
  if (isSeatedActivity(rig.activity)) {
    const posture = resolveSeatedPosture(rig.activity);
    rig.bodyPivot.position.y = posture.pivotY;
    rig.bodyPivot.position.z = posture.pivotZ;
    rig.bodyPivot.rotation.x = posture.torsoPitch;
    rig.bodyPivot.rotation.z = 0;

    rig.leftLeg.rotation.x = posture.hipAngle;
    rig.rightLeg.rotation.x = posture.hipAngle;
    rig.leftLeg.rotation.y = -posture.thighSpread;
    rig.rightLeg.rotation.y = posture.thighSpread;
    rig.leftKnee.rotation.x = posture.kneeAngle;
    rig.rightKnee.rotation.x = posture.kneeAngle;
  } else {
    resetStandingBodyOffsets(rig);
    rig.leftLeg.rotation.x = 0;
    rig.rightLeg.rotation.x = 0;
    rig.leftKnee.rotation.x = 0;
    rig.rightKnee.rotation.x = 0;
  }

  rig.leftArm.rotation.x = 0;
  rig.leftArm.rotation.z = 0;
  rig.rightArm.rotation.x = 0;
  rig.rightArm.rotation.z = 0;
  rig.leftElbow.rotation.x = 0;
  rig.rightElbow.rotation.x = 0;
  resetArmYawAndWrists(rig);

  rig.head.rotation.x = 0;
  rig.head.rotation.y = 0;
}

/**
 * Menerapkan siklus ayunan langkah berjalan natural pada sendi paha, lutut, bahu, dan siku.
 */
export function applyWalkCycle(rig: AvatarRig, phase: number, strideAmplitude: number): void {
  const stride = Math.sin(phase) * strideAmplitude;
  const kneePhase = Math.cos(phase);

  rig.leftLeg.rotation.x = stride;
  rig.rightLeg.rotation.x = -stride;
  rig.leftKnee.rotation.x = Math.max(0, kneePhase) * 0.65;
  rig.rightKnee.rotation.x = Math.max(0, -kneePhase) * 0.65;

  rig.leftArm.rotation.x = -stride * 0.68;
  rig.rightArm.rotation.x = stride * 0.68;
  rig.leftArm.rotation.z = 0;
  rig.rightArm.rotation.z = 0;
  rig.leftElbow.rotation.x = -0.22 - Math.max(0, -stride) * 0.45;
  rig.rightElbow.rotation.x = -0.22 - Math.max(0, stride) * 0.45;
  resetArmYawAndWrists(rig);
}

/**
 * Mengarahkan lengan avatar duduk menuju titik sasaran meja kerja memakai kinematika balik analitik 2-segmen tanpa alokasi vektor.
 */
function aimSeatedArmToDeskTarget(
  arm: THREE.Group,
  elbow: THREE.Group,
  hand: THREE.Group,
  sideSign: -1 | 1,
  torsoPitch: number,
  targetX: number,
  targetY: number,
  targetZ: number,
  wristPitch: number,
): void {
  const posture = SEATED_POSTURE_PROFILES.working;
  const px = targetX / AVATAR_BODY_SCALE;
  const py = (targetY - posture.pivotY) / AVATAR_BODY_SCALE;
  const pz = (targetZ - posture.pivotZ) / AVATAR_BODY_SCALE;

  const cosPitch = Math.cos(torsoPitch);
  const sinPitch = Math.sin(torsoPitch);
  const by = py * cosPitch + pz * sinPitch;
  const bz = -py * sinPitch + pz * cosPitch;

  const lx = px - sideSign * 0.265;
  const ly = by - SHOULDER_Y;
  const lz = bz;

  const l1 = UPPER_ARM_LENGTH;
  const l2 = FOREARM_LENGTH + 0.055;
  const pf = Math.hypot(lx, lz);
  const d = THREE.MathUtils.clamp(Math.hypot(pf, ly), 0.08, l1 + l2 - 0.008);

  const phi = Math.atan2(pf, -ly);
  const bend = Math.acos(
    THREE.MathUtils.clamp((d * d - l1 * l1 - l2 * l2) / (2 * l1 * l2), -1, 1),
  );
  const alpha = Math.acos(
    THREE.MathUtils.clamp((d * d + l1 * l1 - l2 * l2) / (2 * d * l1), -1, 1),
  );

  arm.rotation.y = Math.atan2(lx, Math.max(0.05, lz));
  arm.rotation.x = -(phi - alpha);
  arm.rotation.z = 0;
  elbow.rotation.x = -bend;
  hand.rotation.x = wristPitch;
}

/**
 * Menjalankan animasi penggunaan keyboard dan mouse secara realistis sesuai kategori aktivitas teknis dan koordinat meja.
 */
export function animateWorkingPose(
  rig: AvatarRig,
  t: number,
  deskMouseStates: Map<string, DeskMouseMotionState>,
): void {
  const kind: OfficeAgentActivityKind = rig.agent.activityKind ?? "thinking";
  const profile = WORKING_ACTIVITY_PROFILES[kind] ?? WORKING_ACTIVITY_PROFILES.thinking;
  const deskScale = rig.targetSlot.deskScale ?? rig.homeSlot.deskScale ?? 1;
  const deskInputZ = rig.targetSlot.deskInputZ ?? rig.homeSlot.deskInputZ ?? 0.51 * deskScale;

  const progress = (t % profile.cycleSeconds) / profile.cycleSeconds;
  const typingEnd = 1 - profile.mouseRatio - profile.pauseRatio;
  const mouseStart = typingEnd;
  const mouseEnd = typingEnd + profile.mouseRatio;
  const blend = Math.min(0.05, profile.mouseRatio * 0.28);
  const enterMouse = THREE.MathUtils.smoothstep(progress, mouseStart, mouseStart + blend);
  const exitMouse = 1 - THREE.MathUtils.smoothstep(progress, mouseEnd - blend, mouseEnd);
  const mouseWeight =
    progress < mouseStart || progress >= mouseEnd ? 0 : Math.min(enterMouse, exitMouse);
  const inPause = progress >= mouseEnd;

  const torsoPitch = SEATED_POSTURE_PROFILES.working.torsoPitch + Math.sin(t * 1.5) * 0.008;
  rig.bodyPivot.position.y = SEATED_POSTURE_PROFILES.working.pivotY;
  rig.bodyPivot.position.z = SEATED_POSTURE_PROFILES.working.pivotZ;
  rig.bodyPivot.rotation.x = torsoPitch;
  rig.bodyPivot.rotation.z = 0;

  // Menghitung irama burst ketikan kedua tangan dan ketukan tombol Enter pada keyboard
  const burstActive = Math.sin(t * 1.65 + rig.phaseOffset * 0.5) > -0.45;
  const baseTypingEnergy = inPause ? 0.04 : burstActive ? 1 : 0.16;
  const shortcutEnergy = Math.sin(t * 1.4) > 0.58 ? 0.55 : 0.08;
  const leftTypingEnergy = THREE.MathUtils.lerp(baseTypingEnergy, shortcutEnergy, mouseWeight);
  const enterImpulse = kind === "terminal" ? Math.pow(Math.max(0, Math.sin(t * 2.55)), 8) : 0;

  const rawLeftTap = Math.pow(Math.max(0, Math.sin(t * 13.8 * profile.typingSpeed)), 2) * leftTypingEnergy;
  const shortcutTap = Math.pow(Math.max(0, Math.sin(t * 2.2 + 0.4)), 6);
  const leftTap = THREE.MathUtils.lerp(rawLeftTap, shortcutTap, mouseWeight);
  const rightTap =
    Math.pow(Math.max(0, Math.cos(t * 15.2 * profile.typingSpeed + 0.8)), 2) * baseTypingEnergy +
    enterImpulse * 0.65;

  // Menghitung posisi sasaran pergerakan dan klik mouse dalam batas aman area mousepad 0.22 x 0.20
  const mouseTime = t * profile.mouseSpeed;
  const rawOffsetX = profile.scrollMode
    ? Math.sin(mouseTime * 1.1) * 0.028
    : (Math.sin(mouseTime * 1.8) * 0.65 + Math.sin(mouseTime * 3.1 + 1.1) * 0.35) * 0.046;
  const rawOffsetZ = profile.scrollMode
    ? Math.sin(mouseTime * 1.7 + 0.5) * 0.032
    : (Math.cos(mouseTime * 1.45) * 0.6 + Math.sin(mouseTime * 2.7) * 0.4) * 0.036;

  const activeMouseOffsetX =
    THREE.MathUtils.clamp(rawOffsetX * profile.mouseAmp, -0.05, 0.05) * mouseWeight;
  const activeMouseOffsetZ =
    THREE.MathUtils.clamp(rawOffsetZ * profile.mouseAmp, -0.04, 0.04) * mouseWeight;

  const clickEnable = profile.dragMode
    ? Math.sin(t * 1.25) > -0.15
    : Math.sin(t * 1.35) > 0.15;
  const clickWave = profile.dragMode
    ? Math.max(0, Math.sin(t * 2.4 + rig.phaseOffset))
    : Math.pow(Math.max(0, Math.sin(t * 4.8 + rig.phaseOffset)), 4);
  const clickDepth = (clickEnable ? clickWave : 0) * mouseWeight;
  const scrollOsc = profile.scrollMode
    ? Math.max(0, Math.sin(t * 6.4)) * (Math.sin(t * 1.3) > 0 ? 1 : 0) * mouseWeight
    : 0;

  // Memetakan koordinat keyboard dari ruang lokal meja ke ruang lokal avatar
  const kbCenterX = -DESK_KEYBOARD_LOCAL_X * deskScale;
  const kbRightX =
    kbCenterX -
    (0.125 - Math.sin(t * 3.1 * profile.typingSpeed) * 0.03 + enterImpulse * 0.025) * deskScale;
  const kbRightZ =
    deskInputZ + Math.cos(t * 2.3 * profile.typingSpeed) * 0.022 * deskScale * baseTypingEnergy;
  const kbRightY = 0.852 - Math.min(1, rightTap) * 0.014 + (inPause ? 0.01 : 0);

  const mouseTargetX = -(DESK_MOUSE_LOCAL_X + activeMouseOffsetX) * deskScale;
  const mouseTargetZ = deskInputZ - activeMouseOffsetZ * deskScale;
  const mouseTargetY = 0.858 - clickDepth * 0.008;
  const hopLift = 4 * mouseWeight * (1 - mouseWeight) * 0.032;

  const rightHandX = THREE.MathUtils.lerp(kbRightX, mouseTargetX, mouseWeight);
  const rightHandY = THREE.MathUtils.lerp(kbRightY, mouseTargetY, mouseWeight) + hopLift;
  const rightHandZ = THREE.MathUtils.lerp(kbRightZ, mouseTargetZ, mouseWeight);
  const kbRightWrist = 0.26 + Math.min(1, rightTap) * 0.22;
  const mouseWrist = 0.22 + clickDepth * 0.2 + scrollOsc * 0.08;
  const rightWristPitch = THREE.MathUtils.lerp(kbRightWrist, mouseWrist, mouseWeight);

  // Menggerakkan lengan kanan anatomis menuju keyboard atau mouse
  aimSeatedArmToDeskTarget(
    rig.leftArm,
    rig.leftElbow,
    rig.leftHand,
    -1,
    torsoPitch,
    rightHandX,
    rightHandY,
    rightHandZ,
    rightWristPitch,
  );

  // Menggerakkan lengan kiri anatomis di sisi kiri keyboard
  const leftTypingX = kbCenterX + (0.058 + Math.cos(t * 2.8 * profile.typingSpeed) * 0.036) * deskScale;
  const leftShortcutX = kbCenterX + (0.06 + Math.sin(t * 1.1) * 0.036) * deskScale;
  const leftHandX = THREE.MathUtils.lerp(leftTypingX, leftShortcutX, mouseWeight);
  const leftHandZ =
    deskInputZ + Math.sin(t * 2.1 * profile.typingSpeed) * 0.022 * deskScale * leftTypingEnergy;
  const leftHandY = 0.852 - leftTap * 0.014 + (inPause ? 0.01 : 0);
  const leftWristPitch = 0.26 + leftTap * 0.22;

  aimSeatedArmToDeskTarget(
    rig.rightArm,
    rig.rightElbow,
    rig.rightHand,
    1,
    torsoPitch,
    leftHandX,
    leftHandY,
    leftHandZ,
    leftWristPitch,
  );

  const glanceDown =
    kind === "coding" || kind === "terminal"
      ? Math.max(0, Math.sin(t * 0.68) - 0.72) * 0.22 * (1 - mouseWeight)
      : 0;
  rig.head.rotation.x = profile.headPitchBase + glanceDown + Math.sin(t * 1.1) * 0.028;
  rig.head.rotation.y = Math.sin(t * 0.95) * profile.headScanAmp - mouseWeight * 0.06;

  if (!rig.isEphemeral && !rig.isTransitioning && mouseWeight > 0.04) {
    rig.deskMouseState.offsetX = activeMouseOffsetX;
    rig.deskMouseState.offsetZ = activeMouseOffsetZ;
    rig.deskMouseState.clickDepth = clickDepth;
    deskMouseStates.set(rig.agent.id, rig.deskMouseState);
  } else {
    deskMouseStates.delete(rig.agent.id);
  }
}

/**
 * Menjalankan animasi pose berdiri memegang tablet kerja untuk avatar fallback dan subagent sementara.
 */
export function animateWorkingStandingPose(rig: AvatarRig, t: number): void {
  resetArmYawAndWrists(rig);
  rig.leftArm.rotation.x = -0.42;
  rig.rightArm.rotation.x = -0.46;
  rig.leftElbow.rotation.x = -0.96;
  rig.rightElbow.rotation.x = -0.98 + Math.sin(t * 5) * 0.14;
  rig.head.rotation.x = 0.22 + Math.sin(t * 1.3) * 0.05;
  rig.head.rotation.y = Math.sin(t * 1.1) * 0.16;
}

/**
 * Menjalankan animasi gestur koordinasi dan berbicara saat avatar berdiri di samping agent penerima.
 */
export function animateVisitingPose(rig: AvatarRig, t: number): void {
  const leftWave = Math.max(0, Math.sin(t * 2.6));
  const rightWave = Math.max(0, Math.cos(t * 2.6));

  resetStandingBodyOffsets(rig);
  resetArmYawAndWrists(rig);
  rig.bodyPivot.rotation.z = Math.sin(t * 1.4) * 0.025;

  rig.leftLeg.rotation.x = 0;
  rig.rightLeg.rotation.x = 0;
  rig.leftKnee.rotation.x = 0;
  rig.rightKnee.rotation.x = 0;

  rig.leftArm.rotation.x = -0.32 - leftWave * 0.36;
  rig.rightArm.rotation.x = -0.32 - rightWave * 0.36;
  rig.leftArm.rotation.z = 0.1 + leftWave * 0.14;
  rig.rightArm.rotation.z = -0.1 - rightWave * 0.14;
  rig.leftElbow.rotation.x = -0.62 - leftWave * 0.45;
  rig.rightElbow.rotation.x = -0.62 - rightWave * 0.45;

  rig.head.rotation.x = Math.sin(t * 3.1) * 0.09;
  rig.head.rotation.y = Math.sin(t * 1.6) * 0.14;
}

/**
 * Menjalankan animasi pose inspeksi dan pengecekan tablet di depan rak server.
 */
export function animateVisitingRackPose(rig: AvatarRig, t: number): void {
  resetStandingBodyOffsets(rig);
  resetArmYawAndWrists(rig);

  rig.leftLeg.rotation.x = 0;
  rig.rightLeg.rotation.x = 0;
  rig.leftKnee.rotation.x = 0;
  rig.rightKnee.rotation.x = 0;

  rig.leftArm.rotation.x = -0.45;
  rig.leftArm.rotation.z = 0;
  rig.leftElbow.rotation.x = -0.95;

  rig.rightArm.rotation.x = -0.58;
  rig.rightArm.rotation.z = 0;
  rig.rightElbow.rotation.x = -0.78 + Math.sin(t * 4.2) * 0.14;

  rig.head.rotation.x = -0.06 + Math.sin(t * 1.4) * 0.05;
  rig.head.rotation.y = Math.sin(t * 1.1) * 0.16;
}

/**
 * Menjalankan animasi pose berdiri santai saat avatar jalan santai berhenti mengamati area sekitar lounge.
 */
export function animateLoungeStrollPausePose(rig: AvatarRig, t: number): void {
  resetStandingBodyOffsets(rig);
  resetArmYawAndWrists(rig);
  rig.leftLeg.rotation.x = 0;
  rig.rightLeg.rotation.x = 0;
  rig.leftKnee.rotation.x = 0;
  rig.rightKnee.rotation.x = 0;

  const breath = Math.sin(t * 1.4) * 0.025;
  rig.leftArm.rotation.x = -0.05 + breath;
  rig.rightArm.rotation.x = -0.05 - breath;
  rig.leftArm.rotation.z = 0.05;
  rig.rightArm.rotation.z = -0.05;
  rig.leftElbow.rotation.x = -0.16;
  rig.rightElbow.rotation.x = -0.16;

  rig.head.rotation.x = Math.sin(t * 0.7) * 0.04;
  rig.head.rotation.y = Math.sin(t * 0.95) * 0.28;
}

/**
 * Menjalankan animasi pose berdiri aktivitas pantry sesuai titik wastafel, microwave, atau dispenser.
 */
export function animateUsingPantryPose(rig: AvatarRig, t: number): void {
  resetStandingBodyOffsets(rig);
  resetArmYawAndWrists(rig);
  rig.leftLeg.rotation.x = 0;
  rig.rightLeg.rotation.x = 0;
  rig.leftKnee.rotation.x = 0;
  rig.rightKnee.rotation.x = 0;

  if (rig.loungeSlotKey === "using_pantry:0") {
    // Menggerakkan kedua lengan ke depan untuk animasi mencuci di wastafel
    const wash = Math.sin(t * 4.4);
    rig.leftArm.rotation.x = -0.68 + wash * 0.08;
    rig.rightArm.rotation.x = -0.68 - wash * 0.08;
    rig.leftArm.rotation.z = -0.08;
    rig.rightArm.rotation.z = 0.08;
    rig.leftElbow.rotation.x = -0.58 + Math.cos(t * 4.4) * 0.14;
    rig.rightElbow.rotation.x = -0.58 - Math.cos(t * 4.4) * 0.14;
    rig.head.rotation.x = 0.16 + Math.sin(t * 1.6) * 0.04;
    rig.head.rotation.y = Math.sin(t * 1.1) * 0.08;
    return;
  }

  if (rig.loungeSlotKey === "using_pantry:1") {
    // Mengangkat tangan kanan untuk menekan panel microwave sambil menunggu
    const press = Math.max(0, Math.sin(t * 1.9));
    rig.leftArm.rotation.x = -0.16;
    rig.leftArm.rotation.z = 0.06;
    rig.leftElbow.rotation.x = -0.35;
    rig.rightArm.rotation.x = -0.78 - press * 0.24;
    rig.rightArm.rotation.z = -0.04;
    rig.rightElbow.rotation.x = -0.62 - press * 0.28;
    rig.head.rotation.x = -0.04 + Math.sin(t * 1.2) * 0.04;
    rig.head.rotation.y = Math.sin(t * 0.85) * 0.12;
    return;
  }

  // Menjulurkan cangkir dengan tangan kanan sambil menekan tuas dispenser dengan tangan kiri
  const leverPress = Math.max(0, Math.sin(t * 1.5));
  rig.rightArm.rotation.x = -0.74;
  rig.rightArm.rotation.z = 0.06;
  rig.rightElbow.rotation.x = -0.48 + Math.sin(t * 2.0) * 0.03;
  rig.leftArm.rotation.x = -0.82 - leverPress * 0.18;
  rig.leftArm.rotation.z = -0.06;
  rig.leftElbow.rotation.x = -0.55 - leverPress * 0.22;
  rig.head.rotation.x = 0.08;
  rig.head.rotation.y = Math.sin(t * 0.9) * 0.08;
}

/**
 * Menjalankan animasi aktivitas santai di lounge area (minum kopi, duduk sofa, membaca, bermain game, atau makan).
 */
export function animateLoungeActivityPose(rig: AvatarRig, t: number): void {
  resetArmYawAndWrists(rig);

  if (rig.activity === "drinking_coffee") {
    const sipWave = Math.max(0, Math.sin(t * 1.6));
    rig.leftArm.rotation.x = -0.12;
    rig.leftElbow.rotation.x = -0.26;
    rig.rightArm.rotation.x = -0.34 - sipWave * 0.52;
    rig.rightElbow.rotation.x = -0.68 - sipWave * 0.78;
    rig.head.rotation.x = -sipWave * 0.16;
    return;
  }

  if (rig.activity === "sitting_sofa") {
    rig.leftArm.rotation.x = -0.24;
    rig.rightArm.rotation.x = -0.24;
    rig.leftElbow.rotation.x = -0.48;
    rig.rightElbow.rotation.x = -0.48;
    rig.head.rotation.y = Math.sin(t * 0.9) * 0.2;
    rig.bodyPivot.rotation.z = Math.sin(t * 0.7) * 0.03;
    return;
  }

  if (rig.activity === "reading_book") {
    const pageTurn = Math.max(0, Math.sin(t * 0.9));
    rig.leftArm.rotation.x = -0.44;
    rig.rightArm.rotation.x = -0.44;
    rig.leftElbow.rotation.x = -0.92;
    rig.rightElbow.rotation.x = -0.92 + pageTurn * 0.12;
    rig.head.rotation.x = 0.28 + Math.sin(t * 1.2) * 0.05;
    rig.head.rotation.y = Math.sin(t * 0.8) * 0.14;
    return;
  }

  if (rig.activity === "playing_game") {
    rig.leftArm.rotation.x = -0.48;
    rig.rightArm.rotation.x = -0.48;
    rig.leftElbow.rotation.x = -0.96 + Math.sin(t * 7) * 0.08;
    rig.rightElbow.rotation.x = -0.96 + Math.cos(t * 7) * 0.08;
    rig.bodyPivot.rotation.z = Math.sin(t * 2.5) * 0.06;
    return;
  }

  if (rig.activity === "eating") {
    const eatWave = Math.max(0, Math.sin(t * 2.1));
    rig.leftArm.rotation.x = -0.38;
    rig.leftElbow.rotation.x = -0.82;
    rig.rightArm.rotation.x = -0.42 - eatWave * 0.42;
    rig.rightElbow.rotation.x = -0.85 - eatWave * 0.65;
    rig.head.rotation.x = 0.12 + eatWave * 0.1;
    return;
  }

  if (rig.activity === "using_pantry") {
    animateUsingPantryPose(rig, t);
  }
}
