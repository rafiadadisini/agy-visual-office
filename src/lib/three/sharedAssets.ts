import * as THREE from "three";

/**
 * Mendefinisikan parameter pembuatan material standar bersama yang bersifat statis dan tidak dimutasi setelah dibuat.
 */
export interface SharedStandardMaterialParams {
  color: THREE.ColorRepresentation;
  roughness?: number;
  metalness?: number;
  emissive?: THREE.ColorRepresentation;
  emissiveIntensity?: number;
  opacity?: number;
  transparent?: boolean;
  side?: THREE.Side;
  depthWrite?: boolean;
  depthTest?: boolean;
}

/**
 * Mendefinisikan parameter pembuatan material dasar bersama tanpa pencahayaan untuk elemen overlay atau layar statis.
 */
export interface SharedBasicMaterialParams {
  color: THREE.ColorRepresentation;
  opacity?: number;
  transparent?: boolean;
  side?: THREE.Side;
  depthWrite?: boolean;
  depthTest?: boolean;
  fog?: boolean;
}

/**
 * Mendefinisikan parameter pembuatan material garis bersama untuk overlay atau tepian statis.
 */
export interface SharedLineBasicMaterialParams {
  color: THREE.ColorRepresentation;
  opacity?: number;
  transparent?: boolean;
  depthWrite?: boolean;
  depthTest?: boolean;
  fog?: boolean;
}

const geometryPool = new Map<string, THREE.BufferGeometry>();
const standardMaterialPool = new Map<string, THREE.MeshStandardMaterial>();
const basicMaterialPool = new Map<string, THREE.MeshBasicMaterial>();
const lineMaterialPool = new Map<string, THREE.LineBasicMaterial>();
const scratchColor = new THREE.Color();

/**
 * Menormalkan representasi warna Three.js menjadi string heksadesimal deterministik untuk kunci cache.
 */
function toColorKey(color: THREE.ColorRepresentation): string {
  return scratchColor.set(color).getHexString();
}

/**
 * Menandai geometri atau material sebagai aset bersama agar tidak ikut dibuang saat pembersihan parsial subtree.
 */
export function markAsSharedAsset<T extends THREE.BufferGeometry | THREE.Material>(asset: T): T {
  asset.userData.sharedAsset = true;
  return asset;
}

/**
 * Memeriksa apakah sebuah geometri atau material bertanda aset bersama yang harus dipertahankan.
 */
export function isSharedAsset(
  asset: { userData?: Record<string, unknown> } | null | undefined,
): boolean {
  return asset?.userData?.sharedAsset === true;
}

/**
 * Mengambil atau membuat geometri kotak bersama dari cache sesuai dimensi yang diminta.
 */
export function getSharedBoxGeometry(width = 1, height = 1, depth = 1): THREE.BoxGeometry {
  const key = `box:${width}:${height}:${depth}`;
  const cached = geometryPool.get(key);
  if (cached instanceof THREE.BoxGeometry) {
    return cached;
  }
  const geometry = markAsSharedAsset(new THREE.BoxGeometry(width, height, depth));
  geometryPool.set(key, geometry);
  return geometry;
}

/**
 * Mengambil atau membuat geometri silinder bersama dari cache sesuai radius, tinggi, dan jumlah segmen.
 */
export function getSharedCylinderGeometry(
  radiusTop = 1,
  radiusBottom = 1,
  height = 1,
  radialSegments = 16,
): THREE.CylinderGeometry {
  const key = `cyl:${radiusTop}:${radiusBottom}:${height}:${radialSegments}`;
  const cached = geometryPool.get(key);
  if (cached instanceof THREE.CylinderGeometry) {
    return cached;
  }
  const geometry = markAsSharedAsset(
    new THREE.CylinderGeometry(radiusTop, radiusBottom, height, radialSegments),
  );
  geometryPool.set(key, geometry);
  return geometry;
}

/**
 * Mengambil atau membuat geometri bola bersama dari cache sesuai radius dan pembagian segmen.
 */
export function getSharedSphereGeometry(
  radius = 1,
  widthSegments = 16,
  heightSegments = 12,
): THREE.SphereGeometry {
  const key = `sphere:${radius}:${widthSegments}:${heightSegments}`;
  const cached = geometryPool.get(key);
  if (cached instanceof THREE.SphereGeometry) {
    return cached;
  }
  const geometry = markAsSharedAsset(
    new THREE.SphereGeometry(radius, widthSegments, heightSegments),
  );
  geometryPool.set(key, geometry);
  return geometry;
}

/**
 * Mengambil atau membuat geometri bidang datar bersama dari cache sesuai lebar dan tinggi.
 */
export function getSharedPlaneGeometry(width = 1, height = 1): THREE.PlaneGeometry {
  const key = `plane:${width}:${height}`;
  const cached = geometryPool.get(key);
  if (cached instanceof THREE.PlaneGeometry) {
    return cached;
  }
  const geometry = markAsSharedAsset(new THREE.PlaneGeometry(width, height));
  geometryPool.set(key, geometry);
  return geometry;
}

/**
 * Mengambil atau membuat geometri lingkaran 2D bersama dari cache sesuai radius dan segmen.
 */
export function getSharedCircleGeometry(radius = 1, segments = 16): THREE.CircleGeometry {
  const key = `circle:${radius}:${segments}`;
  const cached = geometryPool.get(key);
  if (cached instanceof THREE.CircleGeometry) {
    return cached;
  }
  const geometry = markAsSharedAsset(new THREE.CircleGeometry(radius, segments));
  geometryPool.set(key, geometry);
  return geometry;
}

/**
 * Mengambil atau membuat geometri cincin 2D bersama dari cache sesuai radius dalam, luar, dan segmen.
 */
export function getSharedRingGeometry(
  innerRadius = 0.5,
  outerRadius = 1,
  thetaSegments = 16,
): THREE.RingGeometry {
  const key = `ring:${innerRadius}:${outerRadius}:${thetaSegments}`;
  const cached = geometryPool.get(key);
  if (cached instanceof THREE.RingGeometry) {
    return cached;
  }
  const geometry = markAsSharedAsset(
    new THREE.RingGeometry(innerRadius, outerRadius, thetaSegments),
  );
  geometryPool.set(key, geometry);
  return geometry;
}

/**
 * Mengambil atau membuat geometri kerucut bersama dari cache sesuai radius, tinggi, dan segmen.
 */
export function getSharedConeGeometry(
  radius = 0.5,
  height = 1,
  radialSegments = 12,
): THREE.ConeGeometry {
  const key = `cone:${radius}:${height}:${radialSegments}`;
  const cached = geometryPool.get(key);
  if (cached instanceof THREE.ConeGeometry) {
    return cached;
  }
  const geometry = markAsSharedAsset(new THREE.ConeGeometry(radius, height, radialSegments));
  geometryPool.set(key, geometry);
  return geometry;
}

/**
 * Mengambil atau membuat geometri oktahedron bersama dari cache sesuai radius dan tingkat detail.
 */
export function getSharedOctahedronGeometry(radius = 1, detail = 0): THREE.OctahedronGeometry {
  const key = `octa:${radius}:${detail}`;
  const cached = geometryPool.get(key);
  if (cached instanceof THREE.OctahedronGeometry) {
    return cached;
  }
  const geometry = markAsSharedAsset(new THREE.OctahedronGeometry(radius, detail));
  geometryPool.set(key, geometry);
  return geometry;
}

/**
 * Mengambil atau membuat geometri torus bersama dari cache sesuai radius, ketebalan tabung, dan segmen.
 */
export function getSharedTorusGeometry(
  radius = 1,
  tube = 0.2,
  radialSegments = 8,
  tubularSegments = 16,
): THREE.TorusGeometry {
  const key = `torus:${radius}:${tube}:${radialSegments}:${tubularSegments}`;
  const cached = geometryPool.get(key);
  if (cached instanceof THREE.TorusGeometry) {
    return cached;
  }
  const geometry = markAsSharedAsset(
    new THREE.TorusGeometry(radius, tube, radialSegments, tubularSegments),
  );
  geometryPool.set(key, geometry);
  return geometry;
}

/**
 * Mengambil atau membuat MeshStandardMaterial statis bersama dari cache berdasarkan parameter kunci visual.
 */
export function getSharedStandardMaterial(
  params: SharedStandardMaterialParams,
): THREE.MeshStandardMaterial {
  const colorKey = toColorKey(params.color);
  const roughness = params.roughness ?? 1;
  const metalness = params.metalness ?? 0;
  const emissiveKey = params.emissive !== undefined ? toColorKey(params.emissive) : "000000";
  const emissiveIntensity = params.emissiveIntensity ?? 1;
  const opacity = params.opacity ?? 1;
  const transparent = params.transparent ?? opacity < 1;
  const side = params.side ?? THREE.FrontSide;
  const depthWrite = params.depthWrite ?? true;
  const depthTest = params.depthTest ?? true;

  const key = `std:${colorKey}:${roughness}:${metalness}:${emissiveKey}:${emissiveIntensity}:${opacity}:${transparent}:${side}:${depthWrite}:${depthTest}`;
  const cached = standardMaterialPool.get(key);
  if (cached) {
    return cached;
  }

  const material = markAsSharedAsset(
    new THREE.MeshStandardMaterial({
      color: params.color,
      roughness,
      metalness,
      emissive: params.emissive ?? 0x000000,
      emissiveIntensity,
      opacity,
      transparent,
      side,
      depthWrite,
      depthTest,
    }),
  );
  standardMaterialPool.set(key, material);
  return material;
}

/**
 * Mengambil atau membuat MeshBasicMaterial statis bersama dari cache berdasarkan parameter kunci visual.
 */
export function getSharedBasicMaterial(
  params: SharedBasicMaterialParams,
): THREE.MeshBasicMaterial {
  const colorKey = toColorKey(params.color);
  const opacity = params.opacity ?? 1;
  const transparent = params.transparent ?? opacity < 1;
  const side = params.side ?? THREE.FrontSide;
  const depthWrite = params.depthWrite ?? true;
  const depthTest = params.depthTest ?? true;
  const fog = params.fog ?? true;

  const key = `basic:${colorKey}:${opacity}:${transparent}:${side}:${depthWrite}:${depthTest}:${fog}`;
  const cached = basicMaterialPool.get(key);
  if (cached) {
    return cached;
  }

  const material = markAsSharedAsset(
    new THREE.MeshBasicMaterial({
      color: params.color,
      opacity,
      transparent,
      side,
      depthWrite,
      depthTest,
      fog,
    }),
  );
  basicMaterialPool.set(key, material);
  return material;
}

/**
 * Mengambil atau membuat LineBasicMaterial statis bersama dari cache berdasarkan parameter kunci visual.
 */
export function getSharedLineBasicMaterial(
  params: SharedLineBasicMaterialParams,
): THREE.LineBasicMaterial {
  const colorKey = toColorKey(params.color);
  const opacity = params.opacity ?? 1;
  const transparent = params.transparent ?? opacity < 1;
  const depthWrite = params.depthWrite ?? true;
  const depthTest = params.depthTest ?? true;
  const fog = params.fog ?? true;

  const key = `line:${colorKey}:${opacity}:${transparent}:${depthWrite}:${depthTest}:${fog}`;
  const cached = lineMaterialPool.get(key);
  if (cached) {
    return cached;
  }

  const material = markAsSharedAsset(
    new THREE.LineBasicMaterial({
      color: params.color,
      opacity,
      transparent,
      depthWrite,
      depthTest,
      fog,
    }),
  );
  lineMaterialPool.set(key, material);
  return material;
}

/**
 * Membebaskan seluruh pool geometri dan material bersama apabila dibutuhkan pembersihan total di luar siklus render normal.
 */
export function disposeSharedAssetPools(): void {
  for (const geometry of geometryPool.values()) {
    geometry.dispose();
  }
  geometryPool.clear();

  for (const material of standardMaterialPool.values()) {
    material.dispose();
  }
  standardMaterialPool.clear();

  for (const material of basicMaterialPool.values()) {
    material.dispose();
  }
  basicMaterialPool.clear();

  for (const material of lineMaterialPool.values()) {
    material.dispose();
  }
  lineMaterialPool.clear();
}
