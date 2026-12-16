import * as THREE from "three";
import { DEFAULT_LOCALE, getDictionary, type Locale } from "@/lib/i18n";
import {
  getSharedBoxGeometry,
  getSharedStandardMaterial,
  markAsSharedAsset,
} from "@/lib/three/sharedAssets";
import type { AreaBounds, AreaCameraPreset, OfficeAreaId } from "@/lib/three/types";
import { createLabelTexture } from "@/lib/three/utils";

const wallMaterialPool = new Map<number, THREE.MeshStandardMaterial>();
let sharedGlassMaterial: THREE.MeshStandardMaterial | null = null;
let sharedRugMaterial: THREE.MeshStandardMaterial | null = null;

/**
 * Mengambil atau membuat material dinding statis bersama dengan dukungan polygonOffset untuk mencegah z-fighting.
 */
function getSharedWallMaterial(color: number): THREE.MeshStandardMaterial {
  const cached = wallMaterialPool.get(color);
  if (cached) {
    return cached;
  }
  const material = markAsSharedAsset(
    new THREE.MeshStandardMaterial({
      color,
      roughness: 0.8,
      polygonOffset: true,
      polygonOffsetFactor: 1,
      polygonOffsetUnits: 1,
    }),
  );
  wallMaterialPool.set(color, material);
  return material;
}

/**
 * Mengambil atau membuat material panel kaca transparan statis bersama untuk partisi ruangan.
 */
function getSharedGlassMaterial(): THREE.MeshStandardMaterial {
  if (!sharedGlassMaterial) {
    sharedGlassMaterial = markAsSharedAsset(
      new THREE.MeshStandardMaterial({
        color: 0xcbe8f6,
        transparent: true,
        opacity: 0.28,
        roughness: 0.12,
        metalness: 0.1,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
      }),
    );
  }
  return sharedGlassMaterial;
}

/**
 * Mengambil atau membuat material karpet lounge statis bersama dengan polygonOffset agar menyatu bersih di atas lantai.
 */
function getSharedRugMaterial(): THREE.MeshStandardMaterial {
  if (!sharedRugMaterial) {
    sharedRugMaterial = markAsSharedAsset(
      new THREE.MeshStandardMaterial({
        color: 0x8ea39b,
        roughness: 0.95,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
      }),
    );
  }
  return sharedRugMaterial;
}

/**
 * Menghitung batas koordinat dan titik pusat area dari rentang sumbu X dan Z.
 */
function buildBounds(minX: number, maxX: number, minZ: number, maxZ: number): AreaBounds {
  return {
    minX,
    maxX,
    minZ,
    maxZ,
    centerX: (minX + maxX) / 2,
    centerZ: (minZ + maxZ) / 2,
    width: maxX - minX,
    depth: maxZ - minZ,
  };
}

/**
 * Menetapkan ketinggian permukaan lantai ruangan internal kantor.
 */
export const FLOOR_SURFACE_Y = 0.18;

/**
 * Menyediakan sumber tunggal koordinat batas untuk lima area utama kantor 3D.
 */
export const AREA_BOUNDS: Record<Exclude<OfficeAreaId, "overview">, AreaBounds> = {
  server: buildBounds(-18, -10, -9, 9),
  working: buildBounds(-10, 8, -9, 9),
  coridor: buildBounds(8, 14, -3, 3),
  lounge: buildBounds(14, 32, -9, 9),
  outdoor: buildBounds(-34, 48, -24, 24),
};

/**
 * Menyediakan preset posisi kamera dan titik fokus untuk setiap area kantor 3D.
 */
export const AREA_CAMERA_PRESETS: Record<OfficeAreaId, AreaCameraPreset> = {
  overview: { position: [7, 29, 38], target: [7, 0.5, 0] },
  server: { position: [-14, 12, 17], target: [-14, 0.8, 0] },
  working: { position: [-1, 15, 20], target: [-1, 0.8, 0] },
  coridor: { position: [11, 8, 12], target: [11, 0.8, 0] },
  lounge: { position: [23, 15, 20], target: [23, 0.8, 0] },
  outdoor: { position: [7, 22, 34], target: [7, 0.5, 9] },
};

/**
 * Membuat panel dinding padat berbentuk kotak pada posisi dan ukuran tertentu.
 */
function createWall(
  width: number,
  height: number,
  depth: number,
  x: number,
  y: number,
  z: number,
  color: number,
): THREE.Mesh {
  const mesh = new THREE.Mesh(
    getSharedBoxGeometry(width, height, depth),
    getSharedWallMaterial(color),
  );
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

/**
 * Membuat panel dinding kaca transparan beserta bingkai logam minimalis.
 */
function createGlassPanel(
  width: number,
  height: number,
  depth: number,
  x: number,
  y: number,
  z: number,
): THREE.Group {
  const panel = new THREE.Group();
  const glass = new THREE.Mesh(getSharedBoxGeometry(width, height, depth), getSharedGlassMaterial());
  glass.position.set(x, y, z);
  glass.userData.ignoreRaycast = true;
  panel.add(glass);

  const frameMat = getSharedStandardMaterial({
    color: 0x475569,
    roughness: 0.45,
    metalness: 0.6,
  });
  const frameGeom = getSharedBoxGeometry(width + 0.04, 0.08, Math.max(depth, 0.12));

  const topFrame = new THREE.Mesh(frameGeom, frameMat);
  topFrame.position.set(x, y + height / 2, z);
  panel.add(topFrame);

  const bottomFrame = new THREE.Mesh(frameGeom, frameMat);
  bottomFrame.position.set(x, y - height / 2, z);
  panel.add(bottomFrame);

  return panel;
}

type BlueprintAreaSignKey = Exclude<OfficeAreaId, "overview">;

/**
 * Membuat tekstur kanvas papan nama area dalam huruf kapital sesuai kode bahasa aktif.
 */
function createAreaSignTexture(areaKey: BlueprintAreaSignKey, locale: Locale): THREE.CanvasTexture {
  const label = getDictionary(locale).scene3d.areas[areaKey].toUpperCase();
  return createLabelTexture(label, {
    width: 448,
    height: 96,
    backgroundColor: "rgba(15, 23, 42, 0.82)",
    borderColor: "rgba(226, 232, 240, 0.55)",
    fontSize: 34,
  });
}

/**
 * Membuat papan penanda nama area yang hanya tampil saat Mode Blueprint aktif.
 */
function createAreaSign(
  areaKey: BlueprintAreaSignKey,
  x: number,
  y: number,
  z: number,
  locale: Locale,
): THREE.Sprite {
  const texture = createAreaSignTexture(areaKey, locale);
  const material = new THREE.SpriteMaterial({ map: texture, transparent: true });
  const sprite = new THREE.Sprite(material);
  sprite.position.set(x, y, z);
  sprite.scale.set(4.2, 0.9, 1);
  sprite.visible = false;
  sprite.userData.isAreaSign = true;
  sprite.userData.areaKey = areaKey;
  sprite.userData.locale = locale;
  return sprite;
}

/**
 * Memperbarui tekstur seluruh papan nama area pada grup Area saat bahasa antarmuka berubah.
 */
export function updateAreaSignsLocale(areasGroup: THREE.Group, locale: Locale): void {
  for (const child of areasGroup.children) {
    if (
      !(child instanceof THREE.Sprite) ||
      child.userData?.isAreaSign !== true ||
      child.userData.locale === locale
    ) {
      continue;
    }
    const areaKey = child.userData.areaKey as BlueprintAreaSignKey | undefined;
    if (!areaKey) {
      continue;
    }
    const previousMap = child.material.map;
    child.material.map = createAreaSignTexture(areaKey, locale);
    child.material.needsUpdate = true;
    child.userData.locale = locale;
    previousMap?.dispose();
  }
}

/**
 * Mengatur visibilitas seluruh papan nama area pada grup Area mengikuti status Mode Blueprint.
 */
export function setAreaSignsVisible(areasGroup: THREE.Group, visible: boolean): void {
  for (const child of areasGroup.children) {
    if (child.userData?.isAreaSign === true) {
      child.visible = visible;
    }
  }
}

/**
 * Membuat lantai ruangan berdasarkan koordinat batas area dan warna permukaan.
 */
function createRoomFloor(bounds: AreaBounds, color: number, elevation = 0.12): THREE.Mesh {
  const floor = new THREE.Mesh(
    getSharedBoxGeometry(bounds.width, 0.12, bounds.depth),
    getSharedStandardMaterial({ color, roughness: 0.78 }),
  );
  floor.position.set(bounds.centerX, elevation, bounds.centerZ);
  floor.receiveShadow = true;
  return floor;
}

/**
 * Membangun seluruh struktur lima area kantor 3D beserta dinding, kaca koridor, dan papan nama.
 */
export function createAreas(initialLocale: Locale = DEFAULT_LOCALE): THREE.Group {
  const group = new THREE.Group();
  group.name = "Area";

  const { server, working, coridor, lounge } = AREA_BOUNDS;
  const wallColor = 0xe8e4dc;
  const serverWallColor = 0xdbe2ea;
  const wallHeight = 1.55;
  const wallCenterY = 0.18 + wallHeight / 2;

  // Membuat lantai empat area internal di atas pondasi Landscape
  group.add(createRoomFloor(server, 0x475569));
  group.add(createRoomFloor(working, 0xc9a277));
  group.add(createRoomFloor(coridor, 0xd9d5cc));
  group.add(createRoomFloor(lounge, 0xd8be9a));

  // Menempatkan karpet santai di bawah zona sofa dan meja kopi pada sisi timur selatan lounge area
  const loungeRug = new THREE.Mesh(getSharedBoxGeometry(5.0, 0.03, 6.8), getSharedRugMaterial());
  loungeRug.position.set(27.4, 0.205, 4.2);
  loungeRug.receiveShadow = true;
  group.add(loungeRug);

  // Menambahkan dinding belakang (utara, z = -9) untuk server, working, dan lounge
  group.add(createWall(server.width, wallHeight, 0.22, server.centerX, wallCenterY, server.minZ, serverWallColor));
  group.add(createWall(working.width, wallHeight, 0.22, working.centerX, wallCenterY, working.minZ, wallColor));
  group.add(createWall(lounge.width, wallHeight, 0.22, lounge.centerX, wallCenterY, lounge.minZ, wallColor));

  // Menambahkan dinding samping luar kiri (server) dan kanan (lounge)
  group.add(createWall(0.22, wallHeight, server.depth, server.minX, wallCenterY, server.centerZ, serverWallColor));
  group.add(createWall(0.22, wallHeight, lounge.depth, lounge.maxX, wallCenterY, lounge.centerZ, wallColor));

  // Menambahkan partisi kaca antara server area dan working area dengan pintu terbuka di tengah
  group.add(createGlassPanel(0.1, 1.3, 6.8, server.maxX, 0.83, -5.6));
  group.add(createGlassPanel(0.1, 1.3, 6.8, server.maxX, 0.83, 5.6));

  // Menambahkan dinding pemisah working-coridor (x = 8) dengan bukaan lorong di z: [-3, 3]
  group.add(createWall(0.22, wallHeight, 6, working.maxX, wallCenterY, -6, wallColor));
  group.add(createWall(0.22, wallHeight, 6, working.maxX, wallCenterY, 6, wallColor));

  // Menambahkan dinding pemisah coridor-lounge (x = 14) dengan bukaan lorong di z: [-3, 3]
  group.add(createWall(0.22, wallHeight, 6, lounge.minX, wallCenterY, -6, wallColor));
  group.add(createWall(0.22, wallHeight, 6, lounge.minX, wallCenterY, 6, wallColor));

  // Menambahkan koridor berdinding kaca transparan penuh (utara dan selatan) yang menghubungkan working ke lounge
  group.add(createGlassPanel(coridor.width, 1.4, 0.1, coridor.centerX, 0.88, coridor.minZ));
  group.add(createGlassPanel(coridor.width, 1.4, 0.1, coridor.centerX, 0.88, coridor.maxZ));

  // Membuat atap tipis kaca di atas koridor
  const coridorRoof = new THREE.Mesh(
    getSharedBoxGeometry(coridor.width, 0.08, coridor.depth),
    getSharedStandardMaterial({
      color: 0xe2f1fa,
      transparent: true,
      opacity: 0.22,
      roughness: 0.15,
    }),
  );
  coridorRoof.position.set(coridor.centerX, 1.64, coridor.centerZ);
  coridorRoof.userData.ignoreRaycast = true;
  group.add(coridorRoof);

  // Menambahkan dinding depan (selatan, z = +9) model kaca rendah agar isi ruangan terlihat jelas dari kamera
  group.add(createWall(server.width, 0.325, 0.18, server.centerX, 0.3425, server.maxZ, serverWallColor));
  group.add(createGlassPanel(server.width - 0.4, 0.7, 0.08, server.centerX, 0.855, server.maxZ));

  group.add(createWall(working.width, 0.325, 0.18, working.centerX, 0.3425, working.maxZ, wallColor));
  group.add(createGlassPanel(working.width - 0.4, 0.7, 0.08, working.centerX, 0.855, working.maxZ));

  group.add(createWall(lounge.width, 0.325, 0.18, lounge.centerX, 0.3425, lounge.maxZ, wallColor));
  group.add(createGlassPanel(lounge.width - 0.4, 0.7, 0.08, lounge.centerX, 0.855, lounge.maxZ));

  // Menambahkan papan nama untuk lima area utama kantor
  group.add(createAreaSign("server", server.centerX, 2.35, server.minZ + 0.4, initialLocale));
  group.add(createAreaSign("working", working.centerX, 4.35, working.minZ + 0.4, initialLocale));
  group.add(createAreaSign("coridor", coridor.centerX, 2.2, coridor.minZ + 0.2, initialLocale));
  group.add(createAreaSign("lounge", lounge.centerX, 2.35, lounge.minZ + 0.4, initialLocale));
  group.add(createAreaSign("outdoor", 7, 1.9, 15.4, initialLocale));

  return group;
}
