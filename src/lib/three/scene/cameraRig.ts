import * as THREE from "three";
import type { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { AREA_BOUNDS, AREA_CAMERA_PRESETS } from "@/lib/three/area";
import {
  CAMERA_FOCUS_DAMPING,
  CAMERA_FOLLOW_DAMPING,
  DEFAULT_FOLLOW_OFFSET,
  type MoveKey,
  TOUR_INTERVAL_SECONDS,
  WORLD_UP,
} from "@/lib/three/scene/constants";
import type { CameraTourMode, OfficeAgentInput, OfficeAreaId } from "@/lib/three/types";

/**
 * Mendefinisikan parameter pembaruan kamera tiap frame di dalam loop animasi scene.
 */
export interface CameraFrameUpdateParams {
  delta: number;
  agents: readonly OfficeAgentInput[];
  pressedMoveKeys: ReadonlySet<MoveKey>;
  isShiftPressed: boolean;
  getAvatarPosition: (agentId: string, out: THREE.Vector3) => THREE.Vector3 | null;
}

/**
 * Mendefinisikan antarmuka controller kamera, mode tur, zoom, dan pelacakan avatar agent.
 */
export interface CameraRig {
  focusArea: (area: OfficeAreaId) => void;
  zoomBy: (factor: number) => void;
  followAgent: (agentId: string | null, agents: readonly OfficeAgentInput[]) => void;
  setTourMode: (mode: CameraTourMode, agents: readonly OfficeAgentInput[]) => void;
  syncAgents: (agents: readonly OfficeAgentInput[]) => void;
  getActiveTargetAgentId: () => string | null;
  updateFrame: (params: CameraFrameUpdateParams) => void;
  dispose: () => void;
}

/**
 * Membangun rig kontrol kamera 3D yang mengelola OrbitControls, fokus area, zoom, WASD, dan tur agent otomatis.
 */
export function createCameraRig(params: {
  camera: THREE.PerspectiveCamera;
  controls: OrbitControls;
  onTargetAgentChange?: (agentId: string | null) => void;
  onTourModeChange?: (enabled: boolean) => void;
}): CameraRig {
  const { camera, controls, onTargetAgentChange, onTourModeChange } = params;

  let tourMode: CameraTourMode = "none";
  let activeTargetAgentId: string | null = null;
  let tourIndex = 0;
  let tourElapsedSeconds = 0;

  let desiredCameraPos: THREE.Vector3 | null = null;
  let desiredLookTarget: THREE.Vector3 | null = null;
  let isUserOrbiting = false;
  let isUserDamping = false;
  let hasPrevFollowPos = false;

  const followOffset = DEFAULT_FOLLOW_OFFSET.clone();
  const prevCamSnapshot = new THREE.Vector3();
  const prevTargetSnapshot = new THREE.Vector3();
  const prevFollowAvatarPos = new THREE.Vector3();
  const scratchAvatarPos = new THREE.Vector3();
  const scratchFocusPoint = new THREE.Vector3();
  const scratchCamGoal = new THREE.Vector3();
  const scratchOffset = new THREE.Vector3();
  const scratchAvatarDelta = new THREE.Vector3();
  const scratchForward = new THREE.Vector3();
  const scratchRight = new THREE.Vector3();
  const scratchMoveDir = new THREE.Vector3();

  /**
   * Memperbarui pengenal agent target, mengatur izin pan, mereset offset sesi follow baru, dan memicu callback perubahan.
   */
  const updateTargetAgent = (nextAgentId: string | null): void => {
    const prevTargetId = activeTargetAgentId;
    if (prevTargetId === nextAgentId) {
      return;
    }
    activeTargetAgentId = nextAgentId;
    controls.enablePan = nextAgentId === null;
    hasPrevFollowPos = false;
    if (nextAgentId !== null && prevTargetId === null) {
      followOffset.copy(DEFAULT_FOLLOW_OFFSET);
    }
    onTargetAgentChange?.(nextAgentId);
  };

  /**
   * Memperbarui mode tur kamera dan memberi tahu callback boolean apabila status aktif tur berubah.
   */
  const updateTourMode = (nextMode: CameraTourMode): void => {
    const wasEnabled = tourMode !== "none";
    const isEnabled = nextMode !== "none";
    tourMode = nextMode;
    if (wasEnabled !== isEnabled) {
      onTourModeChange?.(isEnabled);
    }
  };

  /**
   * Mengambil daftar kandidat agent yang valid sesuai mode tur kamera aktif.
   */
  const getTourCandidates = (agents: readonly OfficeAgentInput[]): readonly OfficeAgentInput[] =>
    tourMode === "active_only"
      ? agents.filter((agent) => agent.status === "active")
      : agents;

  /**
   * Memilih target agent aktif berikutnya saat mode tur otomatis berjalan tanpa reset overview berulang.
   */
  const advanceTourTarget = (
    resetIndex: boolean,
    moveToOverviewOnEmpty: boolean,
    agents: readonly OfficeAgentInput[],
  ): void => {
    const candidates = getTourCandidates(agents);
    if (candidates.length === 0) {
      tourIndex = 0;
      const hadTarget = activeTargetAgentId !== null;
      updateTargetAgent(null);
      if (hadTarget || moveToOverviewOnEmpty) {
        const defaultView = AREA_CAMERA_PRESETS.overview;
        desiredCameraPos = new THREE.Vector3(...defaultView.position);
        desiredLookTarget = new THREE.Vector3(...defaultView.target);
      }
      return;
    }
    desiredCameraPos = null;
    desiredLookTarget = null;
    const currentIndex = activeTargetAgentId
      ? candidates.findIndex((agent) => agent.id === activeTargetAgentId)
      : -1;
    const baseIndex = currentIndex >= 0 ? currentIndex : tourIndex;
    tourIndex = resetIndex ? 0 : (baseIndex + 1) % candidates.length;
    updateTargetAgent(candidates[tourIndex].id);
  };

  /**
   * Menyelaraskan offset pelacakan kamera dari posisi relatif kamera terhadap titik fokus aktif dalam batas jarak valid.
   */
  const syncFollowOffsetFromCamera = (): void => {
    if (!activeTargetAgentId) {
      return;
    }
    scratchOffset.copy(camera.position).sub(controls.target);
    const len = scratchOffset.length();
    if (Number.isFinite(len) && len > 0.01) {
      const clampedLen = THREE.MathUtils.clamp(len, controls.minDistance, controls.maxDistance);
      followOffset.copy(scratchOffset).setLength(clampedLen);
    }
  };

  /**
   * Membatasi posisi target OrbitControls agar tetap berada di dalam batas area ruangan kantor.
   */
  const clampControlsTarget = (): boolean => {
    const bounds = AREA_BOUNDS.outdoor;
    const clampedX = THREE.MathUtils.clamp(controls.target.x, bounds.minX, bounds.maxX);
    const clampedY = THREE.MathUtils.clamp(controls.target.y, 0, 8);
    const clampedZ = THREE.MathUtils.clamp(controls.target.z, bounds.minZ, bounds.maxZ);
    const changed =
      clampedX !== controls.target.x ||
      clampedY !== controls.target.y ||
      clampedZ !== controls.target.z;
    if (changed) {
      controls.target.set(clampedX, clampedY, clampedZ);
    }
    return changed;
  };

  /**
   * Menandai awal interaksi orbit manual pengguna serta membatalkan transisi kamera satu arah.
   */
  const handleManualOrbitStart = (): void => {
    isUserOrbiting = true;
    isUserDamping = false;
    desiredCameraPos = null;
    desiredLookTarget = null;
  };

  /**
   * Memperbarui offset pelacakan secara langsung selama pengguna memutar atau melakukan zoom kamera manual.
   */
  const handleManualOrbitChange = (): void => {
    if (isUserOrbiting || isUserDamping) {
      syncFollowOffsetFromCamera();
    }
  };

  /**
   * Menyimpan offset kamera akhir dan menandai fase damping setelah pengguna selesai berinteraksi manual.
   */
  const handleManualOrbitEnd = (): void => {
    syncFollowOffsetFromCamera();
    isUserOrbiting = false;
    isUserDamping = controls.enableDamping;
  };

  controls.addEventListener("start", handleManualOrbitStart);
  controls.addEventListener("change", handleManualOrbitChange);
  controls.addEventListener("end", handleManualOrbitEnd);

  /**
   * Mengarahkan kamera dengan transisi halus menuju area kantor 3D tertentu.
   */
  const focusArea = (area: OfficeAreaId): void => {
    updateTourMode("none");
    updateTargetAgent(null);
    const preset = AREA_CAMERA_PRESETS[area];
    desiredCameraPos = new THREE.Vector3(...preset.position);
    desiredLookTarget = new THREE.Vector3(...preset.target);
  };

  /**
   * Memperbesar atau memperkecil jarak kamera terhadap titik fokus aktif sambil mempertahankan transisi yang sedang berjalan.
   */
  const zoomBy = (factor: number): void => {
    if (!Number.isFinite(factor) || factor <= 0) {
      return;
    }

    if (activeTargetAgentId) {
      const currentLength = followOffset.length();
      if (!Number.isFinite(currentLength) || currentLength < 1e-4) {
        followOffset.copy(DEFAULT_FOLLOW_OFFSET);
      }
      const nextFollowLength = THREE.MathUtils.clamp(
        followOffset.length() * factor,
        controls.minDistance,
        controls.maxDistance,
      );
      if (Number.isFinite(nextFollowLength)) {
        followOffset.setLength(nextFollowLength);
      }
      return;
    }

    const baseTarget = desiredLookTarget ?? controls.target;
    const baseCameraPos = desiredCameraPos ?? camera.position;
    const offset = baseCameraPos.clone().sub(baseTarget);
    const currentLength = offset.length();
    if (!Number.isFinite(currentLength) || currentLength < 1e-4) {
      offset.copy(DEFAULT_FOLLOW_OFFSET);
    }
    const nextLength = THREE.MathUtils.clamp(
      offset.length() * factor,
      controls.minDistance,
      controls.maxDistance,
    );
    if (!Number.isFinite(nextLength)) {
      return;
    }
    offset.setLength(nextLength);
    desiredCameraPos = baseTarget.clone().add(offset);
    desiredLookTarget = baseTarget.clone();
  };

  /**
   * Mengaktifkan atau menghentikan pelacakan kamera terhadap satu agent tertentu yang valid di scene.
   */
  const followAgent = (agentId: string | null, agents: readonly OfficeAgentInput[]): void => {
    isUserDamping = false;
    updateTourMode("none");
    desiredCameraPos = null;
    desiredLookTarget = null;
    if (agentId !== null && !agents.some((agent) => agent.id === agentId)) {
      updateTargetAgent(null);
      return;
    }
    updateTargetAgent(agentId);
  };

  /**
   * Mengatur mode tur kamera otomatis (none, auto_follow, atau active_only) dengan interval 15 detik.
   */
  const setTourMode = (mode: CameraTourMode, agents: readonly OfficeAgentInput[]): void => {
    isUserDamping = false;
    updateTourMode(mode);
    tourElapsedSeconds = 0;
    desiredCameraPos = null;
    desiredLookTarget = null;

    if (mode === "none") {
      updateTargetAgent(null);
      return;
    }
    advanceTourTarget(true, true, agents);
  };

  /**
   * Menyelaraskan target kamera aktif terhadap perubahan daftar agent dari sinkronisasi data terbaru.
   */
  const syncAgents = (agents: readonly OfficeAgentInput[]): void => {
    if (tourMode !== "none") {
      const candidates = getTourCandidates(agents);
      if (candidates.length === 0) {
        tourIndex = 0;
        if (activeTargetAgentId !== null) {
          tourElapsedSeconds = 0;
          advanceTourTarget(true, false, agents);
        }
        return;
      }
      const matchedIndex = candidates.findIndex((agent) => agent.id === activeTargetAgentId);
      if (matchedIndex === -1) {
        tourElapsedSeconds = 0;
        advanceTourTarget(true, false, agents);
      } else {
        tourIndex = matchedIndex;
      }
      return;
    }

    if (activeTargetAgentId && !agents.some((agent) => agent.id === activeTargetAgentId)) {
      updateTargetAgent(null);
    }
  };

  /**
   * Mengembalikan id agent yang sedang diikuti kamera saat ini.
   */
  const getActiveTargetAgentId = (): string | null => activeTargetAgentId;

  /**
   * Memperbarui pergerakan keyboard WASD, tur otomatis, pelacakan agent, dan damping OrbitControls pada satu frame.
   */
  const updateFrame = ({
    delta,
    agents,
    pressedMoveKeys,
    isShiftPressed,
    getAvatarPosition,
  }: CameraFrameUpdateParams): void => {
    if (pressedMoveKeys.size > 0) {
      desiredCameraPos = null;
      desiredLookTarget = null;
      updateTourMode("none");
      updateTargetAgent(null);

      scratchForward.set(
        controls.target.x - camera.position.x,
        0,
        controls.target.z - camera.position.z,
      );
      if (scratchForward.lengthSq() < 1e-6) {
        scratchForward.set(0, 0, -1);
      } else {
        scratchForward.normalize();
      }
      scratchRight.crossVectors(scratchForward, WORLD_UP).normalize();

      scratchMoveDir.set(0, 0, 0);
      if (pressedMoveKeys.has("w")) {
        scratchMoveDir.add(scratchForward);
      }
      if (pressedMoveKeys.has("s")) {
        scratchMoveDir.sub(scratchForward);
      }
      if (pressedMoveKeys.has("d")) {
        scratchMoveDir.add(scratchRight);
      }
      if (pressedMoveKeys.has("a")) {
        scratchMoveDir.sub(scratchRight);
      }

      if (scratchMoveDir.lengthSq() > 1e-6) {
        const distance = camera.position.distanceTo(controls.target);
        const speed = THREE.MathUtils.clamp(distance * 0.65, 8, 28) * (isShiftPressed ? 1.6 : 1);
        scratchMoveDir.normalize().multiplyScalar(speed * delta);

        const bounds = AREA_BOUNDS.outdoor;
        const prevTargetX = controls.target.x;
        const prevTargetZ = controls.target.z;
        controls.target.x = THREE.MathUtils.clamp(
          prevTargetX + scratchMoveDir.x,
          bounds.minX,
          bounds.maxX,
        );
        controls.target.z = THREE.MathUtils.clamp(
          prevTargetZ + scratchMoveDir.z,
          bounds.minZ,
          bounds.maxZ,
        );
        camera.position.x += controls.target.x - prevTargetX;
        camera.position.z += controls.target.z - prevTargetZ;
      }
    }

    if (tourMode !== "none" && !isUserOrbiting && !isUserDamping) {
      tourElapsedSeconds += delta;
      if (tourElapsedSeconds >= TOUR_INTERVAL_SECONDS) {
        tourElapsedSeconds = 0;
        advanceTourTarget(false, false, agents);
      }
    }

    const camFollowAlpha = THREE.MathUtils.clamp(
      1 - Math.exp(-CAMERA_FOLLOW_DAMPING * delta),
      0,
      1,
    );
    const focusAlpha = THREE.MathUtils.clamp(1 - Math.exp(-CAMERA_FOCUS_DAMPING * delta), 0, 1);

    if (activeTargetAgentId) {
      const avatarPos = getAvatarPosition(activeTargetAgentId, scratchAvatarPos);
      if (avatarPos) {
        if (hasPrevFollowPos) {
          scratchAvatarDelta.copy(avatarPos).sub(prevFollowAvatarPos);
          if (scratchAvatarDelta.lengthSq() > 0) {
            camera.position.add(scratchAvatarDelta);
            controls.target.add(scratchAvatarDelta);
          }
        }
        prevFollowAvatarPos.copy(avatarPos);
        hasPrevFollowPos = true;

        if (!isUserOrbiting && !isUserDamping) {
          scratchFocusPoint.set(avatarPos.x, avatarPos.y + 1.15, avatarPos.z);
          scratchCamGoal.copy(scratchFocusPoint).add(followOffset);
          camera.position.lerp(scratchCamGoal, camFollowAlpha);
          controls.target.lerp(scratchFocusPoint, focusAlpha);
        }
      } else {
        hasPrevFollowPos = false;
      }
    } else {
      hasPrevFollowPos = false;
      if (desiredCameraPos && desiredLookTarget) {
        camera.position.lerp(desiredCameraPos, focusAlpha);
        controls.target.lerp(desiredLookTarget, focusAlpha);
        if (
          camera.position.distanceTo(desiredCameraPos) < 0.08 &&
          controls.target.distanceTo(desiredLookTarget) < 0.08
        ) {
          desiredCameraPos = null;
          desiredLookTarget = null;
        }
      }
    }

    clampControlsTarget();
    prevCamSnapshot.copy(camera.position);
    prevTargetSnapshot.copy(controls.target);
    controls.update();

    if (isUserDamping) {
      const camSettled = camera.position.distanceToSquared(prevCamSnapshot) < 1e-6;
      const targetSettled = controls.target.distanceToSquared(prevTargetSnapshot) < 1e-6;
      if (camSettled && targetSettled) {
        isUserDamping = false;
        syncFollowOffsetFromCamera();
        if (activeTargetAgentId) {
          const avatarPos = getAvatarPosition(activeTargetAgentId, scratchAvatarPos);
          if (avatarPos) {
            scratchFocusPoint.set(avatarPos.x, avatarPos.y + 1.15, avatarPos.z);
            if (controls.target.distanceTo(scratchFocusPoint) > 1.5) {
              updateTourMode("none");
              updateTargetAgent(null);
            }
          }
        }
      }
    }

    if (clampControlsTarget()) {
      camera.lookAt(controls.target);
    }
  };

  /**
   * Melepas listener interaksi OrbitControls saat controller scene dibersihkan.
   */
  const dispose = (): void => {
    controls.removeEventListener("start", handleManualOrbitStart);
    controls.removeEventListener("change", handleManualOrbitChange);
    controls.removeEventListener("end", handleManualOrbitEnd);
  };

  return {
    focusArea,
    zoomBy,
    followAgent,
    setTourMode,
    syncAgents,
    getActiveTargetAgentId,
    updateFrame,
    dispose,
  };
}
