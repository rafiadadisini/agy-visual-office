import * as THREE from "three";
import type { SceneThemeMode } from "@/lib/three/types";

/**
 * Mendefinisikan kumpulan referensi lampu utama yang dapat disesuaikan terhadap tema visual.
 */
export interface LandscapeLightingRig {
  hemisphere: THREE.HemisphereLight;
  directional: THREE.DirectionalLight;
  ambient: THREE.AmbientLight;
}

/**
 * Mendefinisikan hasil konstruksi modul Landscape beserta referensi pencahayaan.
 */
export interface LandscapeBundle {
  group: THREE.Group;
  lighting: LandscapeLightingRig;
}

/**
 * Membangun pondasi tanah, hamparan rumput, jalur pelataran luar, dan sistem pencahayaan alami.
 */
export function createLandscape(theme: SceneThemeMode = "light"): LandscapeBundle {
  const group = new THREE.Group();
  group.name = "Landscape";

  const earthBase = new THREE.Mesh(
    new THREE.BoxGeometry(86, 1.4, 54),
    new THREE.MeshStandardMaterial({ color: 0x6b5b4b, roughness: 0.95 }),
  );
  earthBase.position.set(7, -0.82, 0);
  earthBase.receiveShadow = true;
  group.add(earthBase);

  const grassLawn = new THREE.Mesh(
    new THREE.BoxGeometry(86, 0.12, 54),
    new THREE.MeshStandardMaterial({ color: 0x6f9954, roughness: 0.92 }),
  );
  grassLawn.position.set(7, -0.06, 0);
  grassLawn.receiveShadow = true;
  group.add(grassLawn);

  const buildingFoundation = new THREE.Mesh(
    new THREE.BoxGeometry(52.4, 0.16, 20.4),
    new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.85 }),
  );
  buildingFoundation.position.set(7, 0.02, 0);
  buildingFoundation.receiveShadow = true;
  group.add(buildingFoundation);

  const walkwayMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.88 });
  const frontPath = new THREE.Mesh(new THREE.BoxGeometry(54, 0.08, 2.8), walkwayMat);
  frontPath.position.set(7, 0.04, 12.2);
  frontPath.receiveShadow = true;
  group.add(frontPath);

  const coridorPlaza = new THREE.Mesh(new THREE.BoxGeometry(6.8, 0.08, 8.2), walkwayMat);
  coridorPlaza.position.set(11, 0.044, 6.7);
  coridorPlaza.receiveShadow = true;
  group.add(coridorPlaza);

  const hemisphere = new THREE.HemisphereLight(0xeef6ff, 0x6f9954, 0.85);
  hemisphere.position.set(0, 30, 0);
  group.add(hemisphere);

  const ambient = new THREE.AmbientLight(0xffffff, 0.35);
  group.add(ambient);

  const directional = new THREE.DirectionalLight(0xfff6e5, 1.15);
  directional.position.set(18, 28, 22);
  directional.castShadow = true;
  directional.shadow.mapSize.set(2048, 2048);
  directional.shadow.camera.near = 4;
  directional.shadow.camera.far = 100;
  directional.shadow.camera.left = -42;
  directional.shadow.camera.right = 44;
  directional.shadow.camera.top = 30;
  directional.shadow.camera.bottom = -30;
  directional.shadow.bias = -0.0005;
  directional.shadow.normalBias = 0.02;
  directional.shadow.radius = 2.5;
  group.add(directional);

  const lighting: LandscapeLightingRig = { hemisphere, directional, ambient };
  updateLightingForTheme(lighting, theme);

  return { group, lighting };
}

/**
 * Memperbarui warna dan intensitas pencahayaan sesuai mode tema terang atau gelap.
 */
export function updateLightingForTheme(
  lighting: LandscapeLightingRig,
  theme: SceneThemeMode,
): void {
  const isDark = theme === "dark";
  lighting.hemisphere.color.setHex(isDark ? 0x64748b : 0xeef6ff);
  lighting.hemisphere.groundColor.setHex(isDark ? 0x1e293b : 0x6f9954);
  lighting.hemisphere.intensity = isDark ? 0.55 : 0.85;

  lighting.ambient.color.setHex(isDark ? 0x94a3b8 : 0xffffff);
  lighting.ambient.intensity = isDark ? 0.32 : 0.35;

  lighting.directional.color.setHex(isDark ? 0xcbd5f5 : 0xfff6e5);
  lighting.directional.intensity = isDark ? 0.85 : 1.15;
}

/**
 * Menerapkan warna latar belakang dan kabut jarak pada scene sesuai tema aktif.
 */
export function applyLandscapeTheme(
  scene: THREE.Scene,
  lighting: LandscapeLightingRig,
  theme: SceneThemeMode,
): void {
  const bgHex = theme === "dark" ? 0x0f172a : 0xdbeafe;
  scene.background = new THREE.Color(bgHex);
  scene.fog = new THREE.Fog(bgHex, 52, 115);
  updateLightingForTheme(lighting, theme);
}
