import * as THREE from "three";
import { FLOOR_SURFACE_Y } from "@/lib/three/area";
import {
  EXECUTIVE_DESK_SPEC,
  STANDARD_DESK_SPEC,
  type WorkstationLayoutItem,
} from "@/lib/three/props/workstationLayout";
import {
  getSharedBoxGeometry,
  getSharedCylinderGeometry,
  getSharedStandardMaterial,
} from "@/lib/three/sharedAssets";
import { tagBlueprintObject } from "@/lib/three/scene/blueprintNames";
import {
  createDeskKeyboard,
  createDeskMouseSet,
  createDeskNameplate,
  createSpecialtyDeskProps,
  createWorkstationMonitor,
  type WorkstationMouseParts,
  type WorkstationPropsCache,
} from "@/lib/three/workstationProps";

/**
 * Melepaskan referensi tekstur shared dari material monitor dan keyboard sebelum grup workstation dibersihkan.
 */
export function detachSharedTextures(root: THREE.Object3D): void {
  root.traverse((node) => {
    if (!(node instanceof THREE.Mesh)) {
      return;
    }
    const materials = Array.isArray(node.material) ? node.material : [node.material];
    for (const material of materials) {
      if (
        material instanceof THREE.MeshStandardMaterial &&
        material.userData?.usesSharedTexture === true
      ) {
        material.map = null;
        material.emissiveMap = null;
      }
    }
  });
}

/**
 * Membangun satu unit meja kerja prosedural sesuai hirarki tier agent beserta referensi material monitor dan LED daya.
 */
export function createWorkstation(
  item: WorkstationLayoutItem,
  propsCache: WorkstationPropsCache,
): {
  unit: THREE.Group;
  screenMaterial: THREE.MeshStandardMaterial;
  powerLedMaterial: THREE.MeshStandardMaterial;
  mouseParts: WorkstationMouseParts;
} {
  const unit = tagBlueprintObject(new THREE.Group(), {
    key: "workstation",
    tier: item.tier,
    agentId: item.agentId,
  });
  unit.position.set(item.slot.x, FLOOR_SURFACE_Y, item.slot.z);
  unit.rotation.y = item.facingSouth ? Math.PI : 0;
  unit.scale.set(item.unitScale, 1, item.unitScale);

  const isExecutive =
    item.tier === "utama" || item.tier === "orkestrator" || item.tier === "pengawas";
  const isOtomatis = item.tier === "otomatis";
  const spec = isExecutive ? EXECUTIVE_DESK_SPEC : STANDARD_DESK_SPEC;
  const deskZ = -spec.deskOffset;

  // Menentukan material visual pembeda untuk meja pimpinan, spesialis, dan otomatis
  const woodColor = isExecutive ? 0x5c3a21 : isOtomatis ? 0x94a3b8 : 0xb6895b;
  const chairColor = isExecutive ? 0x1e293b : isOtomatis ? 0x334155 : 0x475569;
  const accentColor =
    item.tier === "utama"
      ? 0xd97706
      : item.tier === "orkestrator"
        ? 0x6366f1
        : item.tier === "pengawas"
          ? 0xf59e0b
          : isOtomatis
            ? 0x14b8a6
            : 0x38bdf8;

  const woodMat = getSharedStandardMaterial({
    color: woodColor,
    roughness: isExecutive ? 0.52 : 0.65,
  });
  const darkMetalMat = getSharedStandardMaterial({
    color: 0x334155,
    roughness: 0.48,
    metalness: 0.45,
  });
  const accentMat =
    isExecutive || isOtomatis
      ? getSharedStandardMaterial({
          color: accentColor,
          roughness: 0.35,
          metalness: 0.5,
        })
      : null;
  const chairFabricMat = getSharedStandardMaterial({ color: chairColor, roughness: 0.82 });

  // Membuat daun meja, trim aksen hirarki, dan empat kaki meja
  const tabletop = new THREE.Mesh(
    getSharedBoxGeometry(spec.deskWidth, 0.08, spec.deskDepth),
    woodMat,
  );
  tabletop.position.set(0, 0.76, deskZ);
  tabletop.castShadow = true;
  tabletop.receiveShadow = true;
  unit.add(tabletop);

  if (accentMat) {
    const frontTrim = new THREE.Mesh(
      getSharedBoxGeometry(spec.deskWidth + 0.02, 0.045, 0.04),
      accentMat,
    );
    frontTrim.position.set(0, 0.76, deskZ - spec.deskDepth / 2 - 0.01);
    unit.add(frontTrim);
  }

  const legX = spec.deskWidth / 2 - 0.1;
  const legZ = spec.deskDepth / 2 - 0.1;
  const legGeom = getSharedBoxGeometry(0.07, 0.74, 0.07);
  const legOffsets: readonly (readonly [number, number])[] = [
    [-legX, -legZ],
    [legX, -legZ],
    [-legX, legZ],
    [legX, legZ],
  ];
  for (const [lx, lz] of legOffsets) {
    const leg = new THREE.Mesh(legGeom, darkMetalMat);
    leg.position.set(lx, 0.37, deskZ + lz);
    leg.castShadow = true;
    unit.add(leg);
  }

  // Memasang monitor modern, keyboard mekanikal, mouse ergonomis, papan nama, dan properti spesial
  const monitorWidth = isExecutive ? 1.06 : 0.76;
  const monitorHeight = isExecutive ? 0.48 : 0.44;
  const { monitorGroup, screenMaterial, powerLedMaterial } = createWorkstationMonitor(
    monitorWidth,
    monitorHeight,
    deskZ,
    darkMetalMat,
    isExecutive ? accentMat : null,
  );
  unit.add(monitorGroup);

  unit.add(createDeskKeyboard(deskZ, darkMetalMat, propsCache));
  const mouseParts = createDeskMouseSet(deskZ, darkMetalMat);
  unit.add(mouseParts.mouseSet);

  const nameplateLabel = item.nickname?.trim() || item.agentName;
  unit.add(
    createDeskNameplate(
      nameplateLabel,
      accentColor,
      deskZ,
      spec.deskWidth,
      spec.deskDepth,
      item.facingSouth,
    ),
  );
  unit.add(createSpecialtyDeskProps(item.agentId, deskZ, spec.deskWidth));

  // Membuat kursi kerja ergonomis berpusat pada titik lokal (0, 0, 0)
  const seat = new THREE.Mesh(getSharedBoxGeometry(0.54, 0.08, 0.52), chairFabricMat);
  seat.position.set(0, 0.48, 0);
  seat.castShadow = true;
  unit.add(seat);

  const backrestHeight = isExecutive ? 0.68 : 0.56;
  const backrest = new THREE.Mesh(
    getSharedBoxGeometry(0.52, backrestHeight, 0.08),
    chairFabricMat,
  );
  backrest.position.set(0, 0.5 + backrestHeight / 2, 0.24);
  backrest.castShadow = true;
  unit.add(backrest);

  const chairStem = new THREE.Mesh(
    getSharedCylinderGeometry(0.05, 0.05, 0.46, 8),
    darkMetalMat,
  );
  chairStem.position.set(0, 0.23, 0);
  unit.add(chairStem);

  const chairBase = new THREE.Mesh(
    getSharedCylinderGeometry(0.28, 0.28, 0.05, 10),
    darkMetalMat,
  );
  chairBase.position.set(0, 0.03, 0);
  unit.add(chairBase);

  return { unit, screenMaterial, powerLedMaterial, mouseParts };
}
