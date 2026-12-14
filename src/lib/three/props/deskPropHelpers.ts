import * as THREE from "three";
import {
  getSharedBoxGeometry,
  getSharedCylinderGeometry,
  getSharedStandardMaterial,
} from "@/lib/three/sharedAssets";

/**
 * Menetapkan elevasi permukaan atas daun meja kerja sebagai acuan dasar penempatan properti.
 */
export const DESK_SURFACE_Y = 0.80;

/**
 * Mengambil atau membuat material standar statis bersama untuk komponen properti meja kerja.
 */
export function makeSharedDeskMat(
  color: number,
  roughness = 0.55,
  metalness = 0.15,
  emissive?: number,
  emissiveIntensity = 0,
): THREE.MeshStandardMaterial {
  return getSharedStandardMaterial({
    color,
    roughness,
    metalness,
    ...(emissive !== undefined ? { emissive, emissiveIntensity } : {}),
  });
}

/**
 * Menambahkan mesh kotak ke grup induk dengan elevasi dasar tepat di atas permukaan meja.
 */
export function addDeskBox(
  parent: THREE.Object3D,
  w: number,
  h: number,
  d: number,
  material: THREE.Material,
  x: number,
  yOffset: number,
  z: number,
  rotY = 0,
  castShadow = true,
): THREE.Mesh {
  const mesh = new THREE.Mesh(getSharedBoxGeometry(w, h, d), material);
  mesh.position.set(x, DESK_SURFACE_Y + yOffset + h / 2, z);
  if (rotY !== 0) {
    mesh.rotation.y = rotY;
  }
  mesh.castShadow = castShadow;
  parent.add(mesh);
  return mesh;
}

/**
 * Menambahkan mesh silinder ke grup induk dengan elevasi dasar tepat di atas permukaan meja.
 */
export function addDeskCyl(
  parent: THREE.Object3D,
  rTop: number,
  rBot: number,
  h: number,
  material: THREE.Material,
  x: number,
  yOffset: number,
  z: number,
  radialSegments = 10,
  castShadow = true,
): THREE.Mesh {
  const mesh = new THREE.Mesh(
    getSharedCylinderGeometry(rTop, rBot, h, radialSegments),
    material,
  );
  mesh.position.set(x, DESK_SURFACE_Y + yOffset + h / 2, z);
  mesh.castShadow = castShadow;
  parent.add(mesh);
  return mesh;
}

/**
 * Membangun mug kopi keramik berisi minuman hangat sebagai pelengkap properti meja.
 */
export function addCoffeeMug(
  group: THREE.Group,
  x: number,
  z: number,
  mugColor = 0xf8fafc,
): void {
  const mugMat = makeSharedDeskMat(mugColor, 0.35, 0.05);
  addDeskCyl(group, 0.036, 0.032, 0.072, mugMat, x, 0, z, 12);
  addDeskCyl(group, 0.029, 0.029, 0.004, makeSharedDeskMat(0x451a03, 0.25, 0), x, 0.064, z, 10, false);
  addDeskBox(group, 0.014, 0.038, 0.01, mugMat, x + 0.038, 0.018, z, 0, false);
}

/**
 * Membangun wadah silinder berisi beberapa batang pensil berwarna di atas meja.
 */
export function addPencilCup(group: THREE.Group, x: number, z: number, cupColor = 0x334155): void {
  addDeskCyl(group, 0.032, 0.028, 0.076, makeSharedDeskMat(cupColor, 0.45, 0.35), x, 0, z, 10);
  const penSpecs: readonly (readonly [number, number, number, number])[] = [
    [-0.01, -0.006, 0xf59e0b, 0.14],
    [0.01, 0.008, 0x38bdf8, -0.12],
    [0.0, -0.012, 0xef4444, 0.08],
  ];
  for (const [dx, dz, color, tilt] of penSpecs) {
    const pen = addDeskCyl(
      group,
      0.004,
      0.004,
      0.09,
      makeSharedDeskMat(color, 0.5, 0.1),
      x + dx,
      0.03,
      z + dz,
      6,
      false,
    );
    pen.rotation.z = tilt;
  }
}

/**
 * Membangun tumpukan kertas catatan tempel warna-warni di atas meja kerja.
 */
export function addStickyNotes(group: THREE.Group, x: number, z: number): void {
  addDeskBox(group, 0.078, 0.012, 0.078, makeSharedDeskMat(0xfef08a, 0.78, 0), x, 0, z, 0.08);
  addDeskBox(
    group,
    0.074,
    0.008,
    0.074,
    makeSharedDeskMat(0xfda4af, 0.78, 0),
    x + 0.006,
    0.012,
    z - 0.004,
    -0.14,
    false,
  );
  addDeskBox(
    group,
    0.07,
    0.005,
    0.07,
    makeSharedDeskMat(0x7dd3fc, 0.78, 0),
    x - 0.004,
    0.02,
    z + 0.005,
    0.22,
    false,
  );
}
