import * as THREE from "three";
import { resolveBlueprintAreaName, worldToBlueprintCell } from "@/lib/three/blueprint";
import { IGNORED_OBJECT_NAMES } from "@/lib/three/scene/constants";
import type { BlueprintInspectionData } from "@/lib/three/types";
import { isObjectChainVisible } from "@/lib/three/utils";

/**
 * Mendefinisikan hasil deteksi klik target pada mode tampilan normal scene 3D.
 */
export type NormalClickTarget =
  | { kind: "agent"; id: string }
  | { kind: "server"; folderName: string }
  | null;

/**
 * Mendefinisikan antarmuka helper raycasting untuk inspeksi blueprint dan pemilihan objek klik normal.
 */
export interface SceneRaycaster {
  inspectBlueprintPointer: (
    event: PointerEvent,
    isPinned: boolean,
  ) => BlueprintInspectionData | null;
  pickNormalTarget: (event: PointerEvent) => NormalClickTarget;
}

/**
 * Menghitung koordinat pointer ternormalisasi (NDC) dari event DOM terhadap bounding box elemen kanvas.
 */
export function updatePointerNdc(
  event: PointerEvent,
  domElement: HTMLElement,
  target: THREE.Vector2,
): boolean {
  const rect = domElement.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) {
    return false;
  }
  target.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
  target.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
  return true;
}

/**
 * Memeriksa apakah objek 3D atau induknya ditandai untuk diabaikan pada proses raycasting pointer.
 */
export function isRaycastIgnored(target: THREE.Object3D): boolean {
  let current: THREE.Object3D | null = target;
  while (current) {
    if (current.userData?.ignoreRaycast === true) {
      return true;
    }
    current = current.parent;
  }
  return false;
}

/**
 * Menelusuri rantai induk objek 3D untuk mendapatkan nama objek bermakna atau fallback Lantai / Base.
 */
export function resolveBlueprintObjectName(target: THREE.Object3D): string {
  let current: THREE.Object3D | null = target;
  while (current) {
    if (current.name && !IGNORED_OBJECT_NAMES.has(current.name)) {
      return current.name;
    }
    current = current.parent;
  }
  return "Lantai / Base";
}

/**
 * Menelusuri rantai induk objek 3D untuk menemukan pengenal agentId pada grup avatar yang diklik.
 */
export function resolveClickedAgentId(target: THREE.Object3D): string | null {
  let current: THREE.Object3D | null = target;
  while (current) {
    if (typeof current.userData?.agentId === "string" && current.userData.agentId.length > 0) {
      return current.userData.agentId;
    }
    current = current.parent;
  }
  return null;
}

/**
 * Menelusuri rantai induk objek 3D untuk menemukan nama folder pada grup rak server yang diklik.
 */
export function resolveClickedServerFolder(target: THREE.Object3D): string | null {
  let current: THREE.Object3D | null = target;
  while (current) {
    if (
      typeof current.userData?.serverFolderName === "string" &&
      current.userData.serverFolderName.length > 0
    ) {
      return current.userData.serverFolderName;
    }
    current = current.parent;
  }
  return null;
}

/**
 * Membangun instance raycaster scene yang menyatukan perhitungan NDC pointer untuk Mode Blueprint dan mode normal.
 */
export function createSceneRaycaster(params: {
  domElement: HTMLElement;
  camera: THREE.PerspectiveCamera;
  inspectableTargets: THREE.Object3D[];
  getBlueprintBasePlane: () => THREE.Mesh;
}): SceneRaycaster {
  const { domElement, camera, inspectableTargets, getBlueprintBasePlane } = params;
  const raycaster = new THREE.Raycaster();
  const pointerNdc = new THREE.Vector2();

  /**
   * Menyiapkan raycaster dari posisi pointer terhadap kamera apabila elemen kanvas memiliki ukuran valid.
   */
  const prepareRayFromEvent = (event: PointerEvent): boolean => {
    if (!updatePointerNdc(event, domElement, pointerNdc)) {
      return false;
    }
    raycaster.setFromCamera(pointerNdc, camera);
    return true;
  };

  /**
   * Menghitung data inspeksi blueprint dari posisi pointer terhadap objek scene maupun bidang grid dasar.
   */
  const inspectBlueprintPointer = (
    event: PointerEvent,
    isPinned: boolean,
  ): BlueprintInspectionData | null => {
    if (!prepareRayFromEvent(event)) {
      return null;
    }

    const sceneHits = raycaster.intersectObjects(inspectableTargets, true);
    const primaryHit = sceneHits.find(
      (hit) =>
        !(hit.object instanceof THREE.Sprite) &&
        !isRaycastIgnored(hit.object) &&
        isObjectChainVisible(hit.object),
    );

    if (primaryHit) {
      const cell = worldToBlueprintCell(primaryHit.point.x, primaryHit.point.z);
      if (cell) {
        return {
          cellCode: cell.cellCode,
          colIndex: cell.colIndex,
          rowIndex: cell.rowIndex,
          x: primaryHit.point.x,
          y: primaryHit.point.y,
          z: primaryHit.point.z,
          areaName: resolveBlueprintAreaName(primaryHit.point.x, primaryHit.point.z),
          objectName: resolveBlueprintObjectName(primaryHit.object),
          isPinned,
        };
      }
    }

    const baseHits = raycaster.intersectObject(getBlueprintBasePlane(), false);
    const baseHit = baseHits.find((hit) => isObjectChainVisible(hit.object));
    if (!baseHit) {
      return null;
    }

    const cell = worldToBlueprintCell(baseHit.point.x, baseHit.point.z);
    if (!cell) {
      return null;
    }

    return {
      cellCode: cell.cellCode,
      colIndex: cell.colIndex,
      rowIndex: cell.rowIndex,
      x: baseHit.point.x,
      y: baseHit.point.y,
      z: baseHit.point.z,
      areaName: resolveBlueprintAreaName(baseHit.point.x, baseHit.point.z),
      objectName: "Lantai / Base",
      isPinned,
    };
  };

  /**
   * Mendeteksi klik avatar agent atau rak server pada mode tampilan normal sambil menghormati oklusi scene.
   */
  const pickNormalTarget = (event: PointerEvent): NormalClickTarget => {
    if (!prepareRayFromEvent(event)) {
      return null;
    }

    const hits = raycaster.intersectObjects(inspectableTargets, true);
    for (const hit of hits) {
      if (!isObjectChainVisible(hit.object) || isRaycastIgnored(hit.object)) {
        continue;
      }
      const agentId = resolveClickedAgentId(hit.object);
      if (agentId) {
        return { kind: "agent", id: agentId };
      }
      const folderName = resolveClickedServerFolder(hit.object);
      if (folderName) {
        return { kind: "server", folderName };
      }
      if (!(hit.object instanceof THREE.Sprite)) {
        return null;
      }
    }
    return null;
  };

  return {
    inspectBlueprintPointer,
    pickNormalTarget,
  };
}
