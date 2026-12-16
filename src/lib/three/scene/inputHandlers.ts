import type * as THREE from "three";
import type { BlueprintSystem } from "@/lib/three/blueprint";
import {
  isEditableTarget,
  MAX_CLICK_DRAG_PX,
  type MoveKey,
  toMoveKey,
} from "@/lib/three/scene/constants";
import type { SceneRaycaster } from "@/lib/three/scene/raycast";
import type { BlueprintInspectionData } from "@/lib/three/types";

/**
 * Mendefinisikan antarmuka pengelola event pointer kanvas dan keyboard navigasi kamera scene.
 */
export interface SceneInputHandlers {
  setBlueprintMode: (enabled: boolean) => void;
  clearBlueprintPin: () => void;
  refreshBlueprintInspection: () => void;
  clearKeyboardState: () => void;
  getPressedMoveKeys: () => ReadonlySet<MoveKey>;
  isShiftActive: () => boolean;
  dispose: () => void;
}

/**
 * Mendaftarkan seluruh listener pointer pada kanvas WebGL serta listener keyboard WASD pada window.
 */
export function createSceneInputHandlers(params: {
  domElement: HTMLElement;
  raycaster: SceneRaycaster;
  blueprintSystem: BlueprintSystem;
  onBlueprintInspect?: (data: BlueprintInspectionData | null) => void;
  onSelectAgent?: (agentId: string) => void;
  onSelectServerRack?: (folderName: string) => void;
}): SceneInputHandlers {
  const {
    domElement,
    raycaster,
    blueprintSystem,
    onBlueprintInspect,
    onSelectAgent,
    onSelectServerRack,
  } = params;

  let isBlueprintMode = false;
  let pinnedCellCode: string | null = null;
  let lastInspectionHit: {
    point: THREE.Vector3;
    targetObject: THREE.Object3D | null;
    isPinned: boolean;
  } | null = null;
  let pointerDownPos: { x: number; y: number } | null = null;
  const activePointers = new Set<number>();
  let hadMultiTouch = false;
  const pressedMoveKeys = new Set<MoveKey>();
  let isShiftPressed = false;

  /**
   * Memperbarui pratinjau hover grid dan koordinat blueprint saat pointer bergerak di atas kanvas.
   */
  const handlePointerMove = (event: PointerEvent): void => {
    if (!isBlueprintMode || pinnedCellCode !== null) {
      return;
    }
    const hit = raycaster.inspectBlueprintPointer(event, false);
    if (!hit) {
      lastInspectionHit = null;
      blueprintSystem.clearHighlight();
      onBlueprintInspect?.(null);
      return;
    }
    lastInspectionHit = {
      point: hit.point,
      targetObject: hit.targetObject,
      isPinned: false,
    };
    blueprintSystem.setHighlight(hit.data.colIndex, hit.data.rowIndex, false);
    onBlueprintInspect?.(hit.data);
  };

  /**
   * Mencatat pointer aktif dan posisi awal penekanan untuk mencegah klik palsu saat gestur multi-sentuh.
   */
  const handlePointerDown = (event: PointerEvent): void => {
    activePointers.add(event.pointerId);
    if (activePointers.size > 1) {
      hadMultiTouch = true;
      pointerDownPos = null;
      return;
    }
    if (event.button !== 0) {
      return;
    }
    hadMultiTouch = false;
    pointerDownPos = { x: event.clientX, y: event.clientY };
  };

  /**
   * Menangani klik singkat pada kanvas baik untuk pin inspeksi Mode Blueprint maupun pemilihan objek scene.
   */
  const handlePointerUp = (event: PointerEvent): void => {
    activePointers.delete(event.pointerId);
    if (hadMultiTouch) {
      pointerDownPos = null;
      if (activePointers.size === 0) {
        hadMultiTouch = false;
      }
      return;
    }
    if (!pointerDownPos) {
      return;
    }
    const moveDistance = Math.hypot(
      event.clientX - pointerDownPos.x,
      event.clientY - pointerDownPos.y,
    );
    pointerDownPos = null;

    const maxDragPx = event.pointerType === "touch" ? 14 : MAX_CLICK_DRAG_PX;
    if (moveDistance > maxDragPx) {
      return;
    }

    if (!isBlueprintMode) {
      const clicked = raycaster.pickNormalTarget(event);
      if (clicked?.kind === "agent") {
        onSelectAgent?.(clicked.id);
      } else if (clicked?.kind === "server") {
        onSelectServerRack?.(clicked.folderName);
      }
      return;
    }

    const hit = raycaster.inspectBlueprintPointer(event, true);
    if (!hit || pinnedCellCode === hit.data.cellCode) {
      pinnedCellCode = null;
      lastInspectionHit = null;
      blueprintSystem.clearHighlight();
      onBlueprintInspect?.(null);
      return;
    }

    pinnedCellCode = hit.data.cellCode;
    lastInspectionHit = {
      point: hit.point,
      targetObject: hit.targetObject,
      isPinned: true,
    };
    blueprintSystem.setHighlight(hit.data.colIndex, hit.data.rowIndex, true);
    onBlueprintInspect?.(hit.data);
  };

  /**
   * Membersihkan pelacakan pointer aktif dan posisi tekan saat gestur sentuh dibatalkan oleh browser.
   */
  const handlePointerCancel = (event: PointerEvent): void => {
    activePointers.delete(event.pointerId);
    pointerDownPos = null;
    if (activePointers.size === 0) {
      hadMultiTouch = false;
    }
  };

  /**
   * Membersihkan highlight hover serta pointer aktif saat pointer meninggalkan kanvas apabila tidak ada titik terkunci.
   */
  const handlePointerLeave = (event: PointerEvent): void => {
    activePointers.delete(event.pointerId);
    if (activePointers.size === 0) {
      hadMultiTouch = false;
    }
    pointerDownPos = null;
    if (!isBlueprintMode || pinnedCellCode !== null) {
      return;
    }
    lastInspectionHit = null;
    blueprintSystem.clearHighlight();
    onBlueprintInspect?.(null);
  };

  /**
   * Mencatat tombol navigasi WASD dan tombol Shift saat ditekan di luar kolom input teks.
   */
  const handleWindowKeyDown = (event: KeyboardEvent): void => {
    if (
      event.ctrlKey ||
      event.metaKey ||
      event.altKey ||
      isEditableTarget(event.target) ||
      isEditableTarget(document.activeElement)
    ) {
      return;
    }
    isShiftPressed = event.shiftKey;
    const moveKey = toMoveKey(event.key);
    if (moveKey) {
      pressedMoveKeys.add(moveKey);
    }
  };

  /**
   * Melepaskan status tombol navigasi WASD dan Shift ketika tombol keyboard dilepas pengguna.
   */
  const handleWindowKeyUp = (event: KeyboardEvent): void => {
    isShiftPressed = event.shiftKey;
    const moveKey = toMoveKey(event.key);
    if (moveKey) {
      pressedMoveKeys.delete(moveKey);
    }
  };

  /**
   * Mengosongkan tombol navigasi yang tertahan ketika jendela browser kehilangan fokus aktif.
   */
  const clearKeyboardState = (): void => {
    pressedMoveKeys.clear();
    isShiftPressed = false;
  };

  domElement.addEventListener("pointermove", handlePointerMove);
  domElement.addEventListener("pointerdown", handlePointerDown);
  domElement.addEventListener("pointerup", handlePointerUp);
  domElement.addEventListener("pointercancel", handlePointerCancel);
  domElement.addEventListener("pointerleave", handlePointerLeave);
  window.addEventListener("keydown", handleWindowKeyDown);
  window.addEventListener("keyup", handleWindowKeyUp);
  window.addEventListener("blur", clearKeyboardState);

  /**
   * Melepas kunci inspeksi titik blueprint dan membersihkan highlight sel aktif.
   */
  const clearBlueprintPin = (): void => {
    pinnedCellCode = null;
    lastInspectionHit = null;
    blueprintSystem.clearHighlight();
    onBlueprintInspect?.(null);
  };

  /**
   * Memperbarui teks inspeksi blueprint aktif saat bahasa antarmuka berubah tanpa menggeser sel terpilih.
   */
  const refreshBlueprintInspection = (): void => {
    if (!isBlueprintMode || !lastInspectionHit) {
      return;
    }
    const updated = raycaster.resolveBlueprintHit(
      lastInspectionHit.point,
      lastInspectionHit.targetObject,
      lastInspectionHit.isPinned,
    );
    if (updated) {
      onBlueprintInspect?.(updated);
    }
  };

  /**
   * Menyelaraskan status Mode Blueprint pada handler input pointer dan membersihkan pin saat mode dimatikan.
   */
  const setBlueprintMode = (enabled: boolean): void => {
    isBlueprintMode = enabled;
    if (!enabled) {
      pointerDownPos = null;
      clearBlueprintPin();
    }
  };

  /**
   * Mengembalikan himpunan tombol arah WASD yang sedang ditekan pengguna.
   */
  const getPressedMoveKeys = (): ReadonlySet<MoveKey> => pressedMoveKeys;

  /**
   * Memeriksa apakah tombol Shift sedang ditekan untuk mempercepat gerakan kamera WASD.
   */
  const isShiftActive = (): boolean => isShiftPressed;

  /**
   * Melepas seluruh event listener pointer dan keyboard serta membersihkan state input.
   */
  const dispose = (): void => {
    clearKeyboardState();
    activePointers.clear();
    lastInspectionHit = null;
    pointerDownPos = null;
    domElement.removeEventListener("pointermove", handlePointerMove);
    domElement.removeEventListener("pointerdown", handlePointerDown);
    domElement.removeEventListener("pointerup", handlePointerUp);
    domElement.removeEventListener("pointercancel", handlePointerCancel);
    domElement.removeEventListener("pointerleave", handlePointerLeave);
    window.removeEventListener("keydown", handleWindowKeyDown);
    window.removeEventListener("keyup", handleWindowKeyUp);
    window.removeEventListener("blur", clearKeyboardState);
  };

  return {
    setBlueprintMode,
    clearBlueprintPin,
    refreshBlueprintInspection,
    clearKeyboardState,
    getPressedMoveKeys,
    isShiftActive,
    dispose,
  };
}
