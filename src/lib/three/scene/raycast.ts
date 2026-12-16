import * as THREE from "three";
import { DEFAULT_LOCALE, getDictionary, type Locale } from "@/lib/i18n";
import { resolveBlueprintAreaName, worldToBlueprintCell } from "@/lib/three/blueprint";
import {
  formatBlueprintObjectMeta,
  isBlueprintObjectMeta,
} from "@/lib/three/scene/blueprintNames";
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
 * Menyimpan detail hit raycasting terakhir untuk pembaruan label inspeksi blueprint saat bahasa berubah.
 */
export interface BlueprintInspectionHitResult {
  data: BlueprintInspectionData;
  point: THREE.Vector3;
  targetObject: THREE.Object3D | null;
}

/**
 * Mendefinisikan antarmuka helper raycasting untuk inspeksi blueprint dan pemilihan objek klik normal.
 */
export interface SceneRaycaster {
  setLocale: (locale: Locale) => void;
  inspectBlueprintPointer: (
    event: PointerEvent,
    isPinned: boolean,
  ) => BlueprintInspectionHitResult | null;
  resolveBlueprintHit: (
    point: THREE.Vector3,
    targetObject: THREE.Object3D | null,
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
 * Menelusuri rantai induk objek 3D untuk mendapatkan nama objek terlokalisasi atau fallback lantai dasar.
 */
export function resolveBlueprintObjectName(
  target: THREE.Object3D,
  locale: Locale = DEFAULT_LOCALE,
): string {
  let current: THREE.Object3D | null = target;
  while (current) {
    if (isBlueprintObjectMeta(current.userData?.blueprintObject)) {
      return formatBlueprintObjectMeta(current.userData.blueprintObject, locale);
    }
    if (current.name && !IGNORED_OBJECT_NAMES.has(current.name)) {
      return current.name;
    }
    current = current.parent;
  }
  return getDictionary(locale).scene3d.objects.floorBase;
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
  initialLocale?: Locale;
}): SceneRaycaster {
  const { domElement, camera, inspectableTargets, getBlueprintBasePlane } = params;
  let currentLocale: Locale = params.initialLocale ?? DEFAULT_LOCALE;
  const raycaster = new THREE.Raycaster();
  const pointerNdc = new THREE.Vector2();

  /**
   * Memperbarui kode bahasa aktif yang digunakan untuk memetakan nama area dan objek blueprint.
   */
  const setLocale = (locale: Locale): void => {
    currentLocale = locale;
  };

  /**
   * Menyusun data inspeksi blueprint terlokalisasi dari titik tumbukan dunia dan objek target opsional.
   */
  const resolveBlueprintHit = (
    point: THREE.Vector3,
    targetObject: THREE.Object3D | null,
    isPinned: boolean,
  ): BlueprintInspectionData | null => {
    const cell = worldToBlueprintCell(point.x, point.z);
    if (!cell) {
      return null;
    }
    return {
      cellCode: cell.cellCode,
      colIndex: cell.colIndex,
      rowIndex: cell.rowIndex,
      x: point.x,
      y: point.y,
      z: point.z,
      areaName: resolveBlueprintAreaName(point.x, point.z, currentLocale),
      objectName: targetObject
        ? resolveBlueprintObjectName(targetObject, currentLocale)
        : getDictionary(currentLocale).scene3d.objects.floorBase,
      isPinned,
    };
  };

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
  ): BlueprintInspectionHitResult | null => {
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
      const data = resolveBlueprintHit(primaryHit.point, primaryHit.object, isPinned);
      if (data) {
        return {
          data,
          point: primaryHit.point.clone(),
          targetObject: primaryHit.object,
        };
      }
    }

    const baseHits = raycaster.intersectObject(getBlueprintBasePlane(), false);
    const baseHit = baseHits.find((hit) => isObjectChainVisible(hit.object));
    if (!baseHit) {
      return null;
    }

    const data = resolveBlueprintHit(baseHit.point, null, isPinned);
    return data
      ? {
          data,
          point: baseHit.point.clone(),
          targetObject: null,
        }
      : null;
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
    setLocale,
    inspectBlueprintPointer,
    resolveBlueprintHit,
    pickNormalTarget,
  };
}
