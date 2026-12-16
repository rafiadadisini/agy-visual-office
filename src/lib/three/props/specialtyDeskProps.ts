import * as THREE from "three";
import {
  addCoffeeMug,
  addDeskBox,
  addDeskCyl,
  addPencilCup,
  addStickyNotes,
  DESK_SURFACE_Y,
  makeSharedDeskMat,
} from "@/lib/three/props/deskPropHelpers";
import { tagBlueprintObject } from "@/lib/three/scene/blueprintNames";
import {
  getSharedCylinderGeometry,
  getSharedSphereGeometry,
  getSharedTorusGeometry,
} from "@/lib/three/sharedAssets";

/**
 * Menyediakan kumpulan material statis bersama yang sering dipakai oleh properti spesial meja agent.
 */
interface SpecialtySharedPalette {
  darkSlate: THREE.MeshStandardMaterial;
  steelMat: THREE.MeshStandardMaterial;
  goldMat: THREE.MeshStandardMaterial;
  paperMat: THREE.MeshStandardMaterial;
}

/**
 * Mendefinisikan fungsi pembangun properti meja khusus untuk satu kategori agent.
 */
type SpecialtyDeskBuilder = (
  props: THREE.Group,
  rx: number,
  lx: number,
  deskZ: number,
  palette: SpecialtySharedPalette,
) => void;

/**
 * Membangun miniatur globe emas, mug kopi eksekutif, dan buku aturan untuk meja coordinator-agent.
 */
function buildCoordinatorDeskProps(
  props: THREE.Group,
  rx: number,
  lx: number,
  deskZ: number,
  palette: SpecialtySharedPalette,
): void {
  addDeskCyl(props, 0.042, 0.05, 0.014, palette.darkSlate, rx, 0, deskZ - 0.05, 12);
  addDeskCyl(props, 0.008, 0.01, 0.036, palette.goldMat, rx, 0.014, deskZ - 0.05, 8);

  const goldGlobe = new THREE.Mesh(getSharedSphereGeometry(0.056, 14, 12), palette.goldMat);
  goldGlobe.position.set(rx, DESK_SURFACE_Y + 0.104, deskZ - 0.05);
  goldGlobe.castShadow = true;
  props.add(goldGlobe);

  const goldMeridian = new THREE.Mesh(
    getSharedTorusGeometry(0.068, 0.004, 6, 18),
    palette.goldMat,
  );
  goldMeridian.position.set(rx, DESK_SURFACE_Y + 0.104, deskZ - 0.05);
  goldMeridian.rotation.set(Math.PI / 3, 0.4, 0);
  props.add(goldMeridian);

  addCoffeeMug(props, rx, deskZ + 0.12, 0x1e293b);
  addDeskCyl(props, 0.037, 0.037, 0.005, palette.goldMat, rx, 0.069, deskZ + 0.12, 12, false);

  const coverMat = makeSharedDeskMat(0x78350f, 0.55, 0.15);
  addDeskBox(props, 0.15, 0.008, 0.19, coverMat, lx, 0, deskZ);
  addDeskBox(props, 0.138, 0.028, 0.176, palette.paperMat, lx, 0.008, deskZ, 0, false);
  addDeskBox(props, 0.15, 0.008, 0.19, coverMat, lx, 0.036, deskZ);
  addDeskBox(props, 0.08, 0.004, 0.045, palette.goldMat, lx, 0.044, deskZ, 0, false);
}

/**
 * Membangun papan kanban mini dan hub antena komando untuk meja orkestrator-agent.
 */
function buildOrkestratorDeskProps(
  props: THREE.Group,
  rx: number,
  _lx: number,
  deskZ: number,
  palette: SpecialtySharedPalette,
): void {
  addDeskBox(props, 0.16, 0.012, 0.07, palette.darkSlate, rx, 0, deskZ - 0.04);
  const board = addDeskBox(props, 0.16, 0.13, 0.014, palette.darkSlate, rx, 0.012, deskZ - 0.055);
  board.rotation.x = -0.22;

  const cardColors = [0x6366f1, 0x38bdf8, 0x22c55e];
  cardColors.forEach((col, i) => {
    addDeskBox(
      props,
      0.036,
      0.068,
      0.006,
      makeSharedDeskMat(col, 0.4, 0.1, col, 0.25),
      rx - 0.045 + i * 0.045,
      0.045,
      deskZ - 0.043,
      0,
      false,
    );
  });

  addDeskBox(props, 0.07, 0.028, 0.06, palette.darkSlate, rx, 0, deskZ + 0.11);
  addDeskCyl(props, 0.003, 0.004, 0.11, palette.steelMat, rx + 0.02, 0.028, deskZ + 0.11, 6);
}

/**
 * Membangun papan checklist pengawasan dan palu disiplin untuk meja pengawas-agent.
 */
function buildPengawasDeskProps(
  props: THREE.Group,
  rx: number,
  lx: number,
  deskZ: number,
  palette: SpecialtySharedPalette,
): void {
  addDeskBox(props, 0.14, 0.012, 0.18, makeSharedDeskMat(0x78350f, 0.65, 0.05), rx, 0, deskZ + 0.02);
  addDeskBox(props, 0.115, 0.004, 0.15, palette.paperMat, rx, 0.012, deskZ + 0.025, 0, false);
  addDeskBox(props, 0.05, 0.01, 0.018, palette.steelMat, rx, 0.014, deskZ - 0.055, 0, false);
  addDeskBox(props, 0.08, 0.003, 0.012, makeSharedDeskMat(0x22c55e, 0.4, 0), rx, 0.016, deskZ - 0.01, 0, false);
  addDeskBox(props, 0.08, 0.003, 0.012, makeSharedDeskMat(0xf59e0b, 0.4, 0), rx, 0.016, deskZ + 0.025, 0, false);
  addDeskBox(props, 0.08, 0.003, 0.012, makeSharedDeskMat(0xef4444, 0.4, 0), rx, 0.016, deskZ + 0.06, 0, false);

  const woodGavelMat = makeSharedDeskMat(0x78350f, 0.48, 0.15);
  addDeskCyl(props, 0.048, 0.054, 0.018, makeSharedDeskMat(0x451a03, 0.6, 0.1), lx, 0, deskZ - 0.01, 12);

  const gavelHead = new THREE.Mesh(
    getSharedCylinderGeometry(0.02, 0.02, 0.068, 10),
    woodGavelMat,
  );
  gavelHead.rotation.z = Math.PI / 2;
  gavelHead.position.set(lx, DESK_SURFACE_Y + 0.038, deskZ - 0.015);
  gavelHead.castShadow = true;
  props.add(gavelHead);

  const gavelHandle = new THREE.Mesh(
    getSharedCylinderGeometry(0.007, 0.008, 0.095, 8),
    woodGavelMat,
  );
  gavelHandle.rotation.x = Math.PI / 2;
  gavelHandle.position.set(lx, DESK_SURFACE_Y + 0.038, deskZ + 0.036);
  gavelHandle.castShadow = true;
  props.add(gavelHandle);
}

/**
 * Membangun tablet preview vertikal dan kartu palet warna untuk meja frontend-agent.
 */
function buildFrontendDeskProps(
  props: THREE.Group,
  rx: number,
  lx: number,
  deskZ: number,
  palette: SpecialtySharedPalette,
): void {
  addDeskBox(props, 0.1, 0.012, 0.075, palette.darkSlate, rx, 0, deskZ - 0.02);
  const vTablet = addDeskBox(props, 0.088, 0.135, 0.01, palette.darkSlate, rx, 0.012, deskZ - 0.025);
  vTablet.rotation.x = -0.18;
  addDeskBox(
    props,
    0.074,
    0.116,
    0.004,
    makeSharedDeskMat(0x0ea5e9, 0.25, 0.1, 0x22d3ee, 0.5),
    rx,
    0.021,
    deskZ - 0.018,
    0,
    false,
  );
  addDeskBox(props, 0.058, 0.016, 0.004, palette.paperMat, rx, 0.105, deskZ - 0.015, 0, false);

  addDeskBox(props, 0.135, 0.01, 0.15, palette.paperMat, lx, 0, deskZ);
  const swatchPalette = [0xf43f5e, 0xf59e0b, 0x10b981, 0x38bdf8, 0x6366f1, 0xec4899];
  swatchPalette.forEach((col, i) => {
    const colX = lx - 0.028 + (i % 2) * 0.056;
    const rowZ = deskZ - 0.044 + Math.floor(i / 2) * 0.044;
    addDeskBox(props, 0.042, 0.005, 0.034, makeSharedDeskMat(col, 0.4, 0.05), colX, 0.01, rowZ, 0, false);
  });
}

/**
 * Membangun menara server mini dan tumpukan silinder basis data untuk meja backend-agent.
 */
function buildBackendDeskProps(
  props: THREE.Group,
  rx: number,
  _lx: number,
  deskZ: number,
  palette: SpecialtySharedPalette,
): void {
  addDeskBox(props, 0.095, 0.16, 0.12, palette.darkSlate, rx, 0, deskZ - 0.05);
  for (let i = 0; i < 3; i += 1) {
    const ledColor = i === 1 ? 0x22c55e : 0x22d3ee;
    addDeskBox(
      props,
      0.068,
      0.008,
      0.006,
      makeSharedDeskMat(ledColor, 0.25, 0.1, ledColor, 0.8),
      rx,
      0.04 + i * 0.042,
      deskZ + 0.012,
      0,
      false,
    );
  }
  const dbRingMat = makeSharedDeskMat(0x0ea5e9, 0.3, 0.2, 0x0ea5e9, 0.45);
  for (let tier = 0; tier < 3; tier += 1) {
    addDeskCyl(props, 0.042, 0.042, 0.02, palette.steelMat, rx, tier * 0.026, deskZ + 0.11, 12);
    if (tier < 2) {
      addDeskCyl(props, 0.036, 0.036, 0.006, dbRingMat, rx, tier * 0.026 + 0.02, deskZ + 0.11, 12, false);
    }
  }
}

/**
 * Membangun tumpukan mini kontainer dan panel indikator LED status untuk meja devops-agent.
 */
function buildDevopsDeskProps(
  props: THREE.Group,
  rx: number,
  _lx: number,
  deskZ: number,
  palette: SpecialtySharedPalette,
): void {
  const crateSpecs: readonly (readonly [number, number, number, number])[] = [
    [-0.036, 0, -0.04, 0x0284c7],
    [0.036, 0, -0.04, 0x0ea5e9],
    [-0.036, 0, 0.03, 0x06b6d4],
    [0.036, 0, 0.03, 0x22d3ee],
    [-0.018, 0.044, -0.005, 0x38bdf8],
    [0.036, 0.044, -0.005, 0x0284c7],
  ];
  for (const [dx, yOff, dz, color] of crateSpecs) {
    addDeskBox(props, 0.064, 0.042, 0.06, makeSharedDeskMat(color, 0.45, 0.25), rx + dx, yOff, deskZ + dz);
  }
  addDeskBox(props, 0.12, 0.022, 0.05, palette.darkSlate, rx, 0, deskZ + 0.115);
  addDeskBox(
    props,
    0.022,
    0.008,
    0.012,
    makeSharedDeskMat(0x22c55e, 0.2, 0.1, 0x22c55e, 0.9),
    rx - 0.026,
    0.022,
    deskZ + 0.115,
    0,
    false,
  );
  addDeskBox(
    props,
    0.022,
    0.008,
    0.012,
    makeSharedDeskMat(0x22d3ee, 0.2, 0.1, 0x22d3ee, 0.9),
    rx + 0.026,
    0.022,
    deskZ + 0.115,
    0,
    false,
  );
}

/**
 * Membangun matriks pengujian, stempel lulus, dan kaca pembesar untuk meja qa-agent.
 */
function buildQaDeskProps(
  props: THREE.Group,
  rx: number,
  lx: number,
  deskZ: number,
  palette: SpecialtySharedPalette,
): void {
  addDeskBox(props, 0.14, 0.012, 0.17, palette.darkSlate, rx, 0, deskZ - 0.02);
  addDeskBox(props, 0.116, 0.004, 0.144, palette.paperMat, rx, 0.012, deskZ - 0.015, 0, false);
  addDeskBox(props, 0.04, 0.004, 0.025, makeSharedDeskMat(0x22c55e, 0.4, 0), rx - 0.025, 0.016, deskZ - 0.04, 0, false);
  addDeskBox(props, 0.04, 0.004, 0.025, makeSharedDeskMat(0xef4444, 0.4, 0), rx + 0.025, 0.016, deskZ + 0.01, 0, false);
  addDeskCyl(props, 0.026, 0.026, 0.012, makeSharedDeskMat(0x22c55e, 0.45, 0.1), rx - 0.02, 0, deskZ + 0.12, 10);
  addDeskCyl(props, 0.012, 0.014, 0.042, makeSharedDeskMat(0x78350f, 0.6, 0.1), rx - 0.02, 0.012, deskZ + 0.12, 8);
  addDeskCyl(props, 0.032, 0.032, 0.01, palette.steelMat, lx, 0, deskZ, 12);
  addDeskCyl(props, 0.025, 0.025, 0.012, makeSharedDeskMat(0xbae6fd, 0.15, 0.1), lx, 0, deskZ, 12, false);
}

/**
 * Membangun miniatur perisai keamanan berlapis dan gembok mini untuk meja p-security-agent.
 */
function buildSecurityDeskProps(
  props: THREE.Group,
  rx: number,
  lx: number,
  deskZ: number,
  palette: SpecialtySharedPalette,
): void {
  addDeskBox(props, 0.11, 0.014, 0.065, palette.darkSlate, rx, 0, deskZ - 0.03);
  const shieldOuterMat = makeSharedDeskMat(0x1e3a8a, 0.38, 0.45);
  const shieldInnerMat = makeSharedDeskMat(0x06b6d4, 0.25, 0.25, 0x22d3ee, 0.55);
  addDeskBox(props, 0.044, 0.022, 0.016, shieldOuterMat, rx, 0.014, deskZ - 0.03);
  addDeskBox(props, 0.072, 0.026, 0.016, shieldOuterMat, rx, 0.036, deskZ - 0.03);
  addDeskBox(props, 0.094, 0.054, 0.016, shieldOuterMat, rx, 0.062, deskZ - 0.03);
  addDeskBox(props, 0.068, 0.058, 0.008, shieldInnerMat, rx, 0.046, deskZ - 0.02, 0, false);

  addDeskBox(props, 0.062, 0.052, 0.034, palette.goldMat, lx, 0, deskZ);
  addDeskCyl(props, 0.005, 0.005, 0.032, palette.steelMat, lx - 0.016, 0.052, deskZ, 8);
  addDeskCyl(props, 0.005, 0.005, 0.032, palette.steelMat, lx + 0.016, 0.052, deskZ, 8);
  addDeskBox(props, 0.042, 0.01, 0.01, palette.steelMat, lx, 0.082, deskZ);
  addDeskBox(props, 0.012, 0.018, 0.005, shieldInnerMat, lx, 0.016, deskZ + 0.018, 0, false);
}

/**
 * Membangun tablet gambar grafis, pena stylus, dan kipas kartu warna untuk meja ui-ux-agent.
 */
function buildUiUxDeskProps(
  props: THREE.Group,
  rx: number,
  lx: number,
  deskZ: number,
  palette: SpecialtySharedPalette,
): void {
  addDeskBox(props, 0.15, 0.012, 0.18, palette.darkSlate, rx, 0, deskZ);
  addDeskBox(props, 0.125, 0.003, 0.14, makeSharedDeskMat(0x334155, 0.35, 0.2), rx - 0.006, 0.012, deskZ, 0, false);
  addDeskCyl(props, 0.005, 0.004, 0.12, palette.steelMat, rx + 0.055, 0.012, deskZ, 8, false).rotation.x = Math.PI / 2;

  const swatches = [0xf43f5e, 0xf59e0b, 0x10b981, 0x38bdf8, 0x8b5cf6];
  swatches.forEach((col, i) => {
    addDeskBox(props, 0.042, 0.005, 0.11, makeSharedDeskMat(col, 0.45, 0), lx, i * 0.005, deskZ, -0.35 + i * 0.18);
  });
}

/**
 * Membangun kamera DSLR mini dan lensa telefoto cadangan untuk meja photographer-agent.
 */
function buildPhotographerDeskProps(
  props: THREE.Group,
  rx: number,
  lx: number,
  deskZ: number,
  palette: SpecialtySharedPalette,
): void {
  addDeskBox(props, 0.11, 0.07, 0.055, palette.darkSlate, rx, 0, deskZ - 0.02);
  addDeskBox(props, 0.045, 0.022, 0.045, palette.darkSlate, rx, 0.07, deskZ - 0.02);
  addDeskCyl(props, 0.012, 0.012, 0.012, palette.steelMat, rx - 0.035, 0.07, deskZ - 0.015, 10);

  const lens = addDeskCyl(props, 0.028, 0.028, 0.055, makeSharedDeskMat(0x0f172a, 0.4, 0.5), rx, 0.018, deskZ + 0.032, 12);
  lens.rotation.x = Math.PI / 2;
  addDeskCyl(props, 0.022, 0.022, 0.006, makeSharedDeskMat(0x38bdf8, 0.12, 0.3), rx, 0.024, deskZ + 0.058, 12, false).rotation.x = Math.PI / 2;
  addDeskCyl(props, 0.032, 0.032, 0.105, makeSharedDeskMat(0x0f172a, 0.42, 0.4), lx, 0, deskZ, 12);
  addDeskCyl(props, 0.034, 0.034, 0.01, makeSharedDeskMat(0xef4444, 0.35, 0.2), lx, 0.072, deskZ, 12, false);
}

/**
 * Membangun papan clapperboard perfilman dan kamera sinema ringkas untuk meja videographer-agent.
 */
function buildVideographerDeskProps(
  props: THREE.Group,
  rx: number,
  _lx: number,
  deskZ: number,
  palette: SpecialtySharedPalette,
): void {
  addDeskBox(props, 0.15, 0.105, 0.014, palette.darkSlate, rx, 0, deskZ - 0.05);
  addDeskBox(props, 0.13, 0.008, 0.016, palette.paperMat, rx, 0.075, deskZ - 0.05, 0, false);
  const clapper = addDeskBox(props, 0.15, 0.02, 0.016, makeSharedDeskMat(0x0f172a, 0.5, 0.1), rx, 0.115, deskZ - 0.05);
  clapper.rotation.z = 0.24;

  addDeskBox(props, 0.065, 0.055, 0.095, palette.darkSlate, rx, 0, deskZ + 0.11);
  addDeskBox(props, 0.02, 0.018, 0.07, palette.steelMat, rx, 0.055, deskZ + 0.11);
  const camLens = addDeskCyl(props, 0.022, 0.018, 0.036, palette.steelMat, rx, 0.016, deskZ + 0.172, 10);
  camLens.rotation.x = Math.PI / 2;
}

/**
 * Membangun lampu ring light kreator, dudukan ponsel, dan mikrofon siaran untuk meja sosmed-agent.
 */
function buildSosmedDeskProps(
  props: THREE.Group,
  rx: number,
  lx: number,
  deskZ: number,
  palette: SpecialtySharedPalette,
): void {
  addDeskCyl(props, 0.05, 0.06, 0.014, palette.darkSlate, rx, 0, deskZ - 0.04, 12);
  addDeskCyl(props, 0.008, 0.008, 0.10, palette.steelMat, rx, 0.014, deskZ - 0.04, 8);
  const ring = new THREE.Mesh(
    getSharedTorusGeometry(0.058, 0.009, 8, 18),
    makeSharedDeskMat(0xf8fafc, 0.2, 0, 0xf8fafc, 0.85),
  );
  ring.position.set(rx, DESK_SURFACE_Y + 0.168, deskZ - 0.04);
  props.add(ring);

  addDeskBox(props, 0.032, 0.062, 0.008, palette.darkSlate, rx, 0.135, deskZ - 0.04);
  addDeskCyl(props, 0.028, 0.034, 0.012, palette.darkSlate, lx, 0, deskZ, 10);
  addDeskCyl(props, 0.016, 0.016, 0.058, makeSharedDeskMat(0x6366f1, 0.4, 0.4), lx, 0.02, deskZ, 10);
}

/**
 * Membangun globe web cyan dan panel tab browser mini untuk meja browser-agent.
 */
function buildBrowserDeskProps(
  props: THREE.Group,
  rx: number,
  lx: number,
  deskZ: number,
  palette: SpecialtySharedPalette,
): void {
  addDeskCyl(props, 0.045, 0.052, 0.014, palette.darkSlate, rx, 0, deskZ - 0.02, 12);
  addDeskCyl(props, 0.008, 0.01, 0.036, palette.steelMat, rx, 0.014, deskZ - 0.02, 8);

  const globe = new THREE.Mesh(
    getSharedSphereGeometry(0.058, 14, 12),
    makeSharedDeskMat(0x0284c7, 0.35, 0.25, 0x06b6d4, 0.3),
  );
  globe.position.set(rx, DESK_SURFACE_Y + 0.105, deskZ - 0.02);
  globe.castShadow = true;
  props.add(globe);

  const orbitRing = new THREE.Mesh(
    getSharedTorusGeometry(0.072, 0.005, 6, 18),
    makeSharedDeskMat(0x22d3ee, 0.25, 0.3, 0x22d3ee, 0.55),
  );
  orbitRing.position.set(rx, DESK_SURFACE_Y + 0.105, deskZ - 0.02);
  orbitRing.rotation.set(Math.PI / 3, 0.4, 0);
  props.add(orbitRing);

  addDeskBox(props, 0.14, 0.012, 0.065, palette.darkSlate, lx, 0, deskZ);
  addDeskBox(props, 0.14, 0.102, 0.01, palette.darkSlate, lx, 0.012, deskZ);
  addDeskBox(props, 0.132, 0.02, 0.004, makeSharedDeskMat(0x0284c7, 0.3, 0.1, 0x0ea5e9, 0.4), lx, 0.09, deskZ + 0.006, 0, false);
  addDeskBox(props, 0.048, 0.012, 0.004, palette.paperMat, lx - 0.035, 0.094, deskZ + 0.008, 0, false);
  addDeskBox(props, 0.048, 0.012, 0.004, makeSharedDeskMat(0x22d3ee, 0.3, 0.1), lx + 0.02, 0.094, deskZ + 0.008, 0, false);
  addDeskBox(props, 0.13, 0.066, 0.004, palette.paperMat, lx, 0.02, deskZ + 0.006, 0, false);
}

/**
 * Membangun rak map gantung berwarna dan kotak arsip berlabel untuk meja file-manager-agent.
 */
function buildFileManagerDeskProps(
  props: THREE.Group,
  rx: number,
  lx: number,
  deskZ: number,
  palette: SpecialtySharedPalette,
): void {
  addDeskBox(props, 0.145, 0.052, 0.16, palette.darkSlate, rx, 0, deskZ);
  const tabColors = [0x38bdf8, 0xf59e0b, 0x22c55e, 0xf43f5e];
  tabColors.forEach((col, i) => {
    addDeskBox(props, 0.125, 0.072, 0.012, makeSharedDeskMat(col, 0.55, 0.05), rx, 0.02, deskZ - 0.052 + i * 0.034);
  });

  addDeskBox(props, 0.13, 0.075, 0.145, makeSharedDeskMat(0xb45309, 0.72, 0.05), lx, 0, deskZ);
  addDeskBox(props, 0.136, 0.018, 0.151, makeSharedDeskMat(0x92400e, 0.72, 0.05), lx, 0.068, deskZ);
  addDeskBox(props, 0.06, 0.025, 0.004, palette.paperMat, lx, 0.028, deskZ + 0.074, 0, false);
}

/**
 * Membangun miniatur grafik batang naik 3D dan map folder dokumen untuk meja business-co-agent.
 */
function buildBusinessCoDeskProps(
  props: THREE.Group,
  rx: number,
  lx: number,
  deskZ: number,
  palette: SpecialtySharedPalette,
): void {
  addDeskBox(props, 0.145, 0.016, 0.075, palette.darkSlate, rx, 0, deskZ - 0.02);
  const barSpecs: readonly (readonly [number, number])[] = [
    [0.038, 0x38bdf8],
    [0.064, 0x22c55e],
    [0.092, 0xf59e0b],
    [0.122, 0xd97706],
  ];
  barSpecs.forEach(([height, color], i) => {
    addDeskBox(props, 0.024, height, 0.028, makeSharedDeskMat(color, 0.35, 0.35), rx - 0.048 + i * 0.032, 0.016, deskZ - 0.02);
  });

  addDeskBox(props, 0.145, 0.014, 0.18, makeSharedDeskMat(0x1e3a8a, 0.55, 0.1), lx, 0, deskZ);
  addDeskBox(props, 0.058, 0.006, 0.028, makeSharedDeskMat(0x3b82f6, 0.5, 0.1), lx - 0.036, 0.014, deskZ - 0.076, 0, false);
  addDeskBox(props, 0.124, 0.008, 0.156, palette.paperMat, lx + 0.006, 0.014, deskZ + 0.006, 0.05, false);
}

/**
 * Membangun papan timeline milestone dan gulungan blueprint mini untuk meja planner-agent.
 */
function buildPlannerDeskProps(
  props: THREE.Group,
  rx: number,
  lx: number,
  deskZ: number,
  palette: SpecialtySharedPalette,
): void {
  addDeskBox(props, 0.155, 0.012, 0.07, palette.darkSlate, rx, 0, deskZ - 0.02);
  const timelineBoard = addDeskBox(props, 0.15, 0.11, 0.012, palette.darkSlate, rx, 0.012, deskZ - 0.03);
  timelineBoard.rotation.x = -0.2;
  addDeskBox(props, 0.138, 0.094, 0.004, palette.paperMat, rx, 0.02, deskZ - 0.022, 0, false);
  addDeskBox(props, 0.052, 0.014, 0.005, makeSharedDeskMat(0x0ea5e9, 0.35, 0.1), rx - 0.03, 0.086, deskZ - 0.019, 0, false);
  addDeskBox(props, 0.068, 0.014, 0.005, makeSharedDeskMat(0xf59e0b, 0.35, 0.1), rx - 0.002, 0.06, deskZ - 0.019, 0, false);
  addDeskBox(props, 0.056, 0.014, 0.005, makeSharedDeskMat(0x22c55e, 0.35, 0.1), rx + 0.028, 0.034, deskZ - 0.019, 0, false);

  const rollSpecs: readonly {
    radius: number;
    length: number;
    material: THREE.MeshStandardMaterial;
    x: number;
    y: number;
    z: number;
  }[] = [
    { radius: 0.016, length: 0.16, material: makeSharedDeskMat(0x1d4ed8, 0.5, 0.1), x: lx - 0.02, y: 0.016, z: deskZ },
    { radius: 0.015, length: 0.15, material: palette.paperMat, x: lx + 0.02, y: 0.015, z: deskZ + 0.005 },
    { radius: 0.015, length: 0.155, material: makeSharedDeskMat(0x38bdf8, 0.45, 0.1), x: lx, y: 0.041, z: deskZ - 0.004 },
  ];
  for (const roll of rollSpecs) {
    const mesh = new THREE.Mesh(
      getSharedCylinderGeometry(roll.radius, roll.radius, roll.length, 12),
      roll.material,
    );
    mesh.rotation.x = Math.PI / 2;
    mesh.position.set(roll.x, DESK_SURFACE_Y + roll.y, roll.z);
    mesh.castShadow = true;
    props.add(mesh);
  }
}

/**
 * Membangun mikroskop mini dan tumpukan buku riset untuk meja riset-agent.
 */
function buildRisetDeskProps(
  props: THREE.Group,
  rx: number,
  lx: number,
  deskZ: number,
  palette: SpecialtySharedPalette,
): void {
  addDeskBox(props, 0.095, 0.016, 0.115, palette.darkSlate, rx, 0, deskZ);
  addDeskBox(props, 0.024, 0.095, 0.024, palette.steelMat, rx, 0.016, deskZ - 0.036);
  addDeskBox(props, 0.068, 0.008, 0.06, palette.darkSlate, rx, 0.05, deskZ + 0.004);
  addDeskBox(
    props,
    0.036,
    0.004,
    0.02,
    makeSharedDeskMat(0x14b8a6, 0.25, 0.1, 0x14b8a6, 0.5),
    rx,
    0.058,
    deskZ + 0.006,
    0,
    false,
  );
  addDeskBox(props, 0.024, 0.018, 0.052, palette.steelMat, rx, 0.104, deskZ - 0.016);
  const eyepiece = addDeskCyl(props, 0.01, 0.012, 0.05, palette.darkSlate, rx, 0.088, deskZ + 0.01, 10);
  eyepiece.rotation.x = 0.22;

  const researchBooks: readonly (readonly [number, number, number])[] = [
    [0.024, 0x0f766e, 0],
    [0.022, 0x1e3a8a, 0.08],
    [0.02, 0x334155, -0.09],
  ];
  let risetY = 0;
  for (const [bh, color, rot] of researchBooks) {
    addDeskBox(props, 0.14, bh, 0.18, makeSharedDeskMat(color, 0.65, 0.05), lx, risetY, deskZ, rot);
    risetY += bh;
  }
}

/**
 * Membangun kubus kristal teal menyala dan kotak arsip kartu memori untuk meja memory-agent.
 */
function buildMemoryDeskProps(
  props: THREE.Group,
  rx: number,
  lx: number,
  deskZ: number,
  palette: SpecialtySharedPalette,
): void {
  addDeskBox(props, 0.14, 0.018, 0.12, palette.darkSlate, rx, 0, deskZ);
  addDeskBox(
    props,
    0.068,
    0.068,
    0.068,
    makeSharedDeskMat(0x14b8a6, 0.2, 0.2, 0x0d9488, 0.75),
    rx - 0.015,
    0.018,
    deskZ,
    0.35,
  );
  addDeskBox(props, 0.01, 0.052, 0.068, makeSharedDeskMat(0x2dd4bf, 0.3, 0.5), rx + 0.042, 0.018, deskZ - 0.01);
  addDeskBox(props, 0.01, 0.046, 0.068, makeSharedDeskMat(0x0d9488, 0.3, 0.5), rx + 0.056, 0.018, deskZ + 0.01);

  addDeskBox(props, 0.132, 0.064, 0.16, palette.darkSlate, lx, 0, deskZ);
  const memCardColors = [0x14b8a6, 0xf8fafc, 0x2dd4bf, 0xe2e8f0];
  memCardColors.forEach((col, i) => {
    addDeskBox(props, 0.112, 0.056, 0.008, makeSharedDeskMat(col, 0.55, 0.05), lx, 0.024, deskZ - 0.05 + i * 0.032);
  });
}

/**
 * Membangun jajaran buku ensiklopedia dan lampu baca meja untuk meja knowledge-agent.
 */
function buildKnowledgeDeskProps(
  props: THREE.Group,
  rx: number,
  lx: number,
  deskZ: number,
  palette: SpecialtySharedPalette,
): void {
  addDeskBox(props, 0.165, 0.012, 0.145, makeSharedDeskMat(0x78350f, 0.6, 0.1), rx, 0, deskZ);
  const encyclopediaSpecs: readonly (readonly [number, number])[] = [
    [0.115, 0x1e3a8a],
    [0.124, 0x047857],
    [0.11, 0x9f1239],
    [0.12, 0xb45309],
    [0.112, 0x4338ca],
  ];
  encyclopediaSpecs.forEach(([bh, color], i) => {
    const bx = rx - 0.06 + i * 0.03;
    addDeskBox(props, 0.024, bh, 0.125, makeSharedDeskMat(color, 0.62, 0.05), bx, 0.012, deskZ);
    addDeskBox(props, 0.025, 0.01, 0.006, palette.goldMat, bx, 0.012 + bh * 0.72, deskZ + 0.062, 0, false);
  });

  addDeskCyl(props, 0.044, 0.052, 0.016, palette.goldMat, lx, 0, deskZ - 0.01, 12);
  addDeskCyl(props, 0.008, 0.01, 0.105, palette.goldMat, lx, 0.016, deskZ - 0.028, 8);
  const lampShade = addDeskCyl(props, 0.024, 0.046, 0.044, makeSharedDeskMat(0x166534, 0.45, 0.2), lx, 0.11, deskZ, 12);
  lampShade.rotation.x = 0.28;
  addDeskCyl(props, 0.013, 0.013, 0.012, makeSharedDeskMat(0xfef3c7, 0.2, 0, 0xfbbf24, 0.9), lx, 0.10, deskZ + 0.005, 8, false);
}

/**
 * Membangun kamus terbuka di atas penyangga buku dan kotak indeks A-Z untuk meja glosarium-agent.
 */
function buildGlosariumDeskProps(
  props: THREE.Group,
  rx: number,
  lx: number,
  deskZ: number,
): void {
  const standWoodMat = makeSharedDeskMat(0x78350f, 0.6, 0.1);
  const coverMat = makeSharedDeskMat(0x7f1d1d, 0.58, 0.1);
  const pageMat = makeSharedDeskMat(0xfef3c7, 0.8, 0);

  addDeskBox(props, 0.145, 0.014, 0.11, standWoodMat, rx, 0, deskZ);
  addDeskBox(props, 0.022, 0.034, 0.11, makeSharedDeskMat(0x451a03, 0.6, 0.1), rx, 0.014, deskZ);

  const leftCover = addDeskBox(props, 0.072, 0.008, 0.135, coverMat, rx - 0.035, 0.036, deskZ);
  leftCover.rotation.z = 0.28;
  const leftPage = addDeskBox(props, 0.066, 0.012, 0.125, pageMat, rx - 0.033, 0.043, deskZ, 0, false);
  leftPage.rotation.z = 0.28;

  const rightCover = addDeskBox(props, 0.072, 0.008, 0.135, coverMat, rx + 0.035, 0.036, deskZ);
  rightCover.rotation.z = -0.28;
  const rightPage = addDeskBox(props, 0.066, 0.012, 0.125, pageMat, rx + 0.033, 0.043, deskZ, 0, false);
  rightPage.rotation.z = -0.28;

  addDeskBox(props, 0.13, 0.064, 0.155, makeSharedDeskMat(0x78350f, 0.65, 0.05), lx, 0, deskZ);
  const tabColors = [0xfef08a, 0xf8fafc, 0xbae6fd, 0xfda4af];
  tabColors.forEach((col, i) => {
    addDeskBox(props, 0.11, 0.058, 0.008, makeSharedDeskMat(col, 0.7, 0), lx, 0.024, deskZ - 0.05 + i * 0.033);
  });
}

/**
 * Membangun properti meja standar berisi mug kopi, wadah pensil, dan catatan tempel.
 */
function buildDefaultDeskProps(props: THREE.Group, rx: number, lx: number, deskZ: number): void {
  addCoffeeMug(props, rx, deskZ - 0.04);
  addPencilCup(props, rx, deskZ + 0.12);
  addStickyNotes(props, lx, deskZ);
}

const SPECIALTY_DESK_BUILDERS: Record<string, SpecialtyDeskBuilder> = {
  "coordinator-agent": buildCoordinatorDeskProps,
  "orkestrator-agent": buildOrkestratorDeskProps,
  "pengawas-agent": buildPengawasDeskProps,
  "frontend-agent": buildFrontendDeskProps,
  "backend-agent": buildBackendDeskProps,
  "devops-agent": buildDevopsDeskProps,
  "qa-agent": buildQaDeskProps,
  "p-security-agent": buildSecurityDeskProps,
  "ui-ux-agent": buildUiUxDeskProps,
  "photographer-agent": buildPhotographerDeskProps,
  "videographer-agent": buildVideographerDeskProps,
  "sosmed-agent": buildSosmedDeskProps,
  "browser-agent": buildBrowserDeskProps,
  "file-manager-agent": buildFileManagerDeskProps,
  "business-co-agent": buildBusinessCoDeskProps,
  "planner-agent": buildPlannerDeskProps,
  "riset-agent": buildRisetDeskProps,
  "memory-agent": buildMemoryDeskProps,
  "knowledge-agent": buildKnowledgeDeskProps,
  "glosarium-agent": buildGlosariumDeskProps,
};

/**
 * Membangun properti meja khusus berkarakter unik untuk setiap spesialisasi agent di zona aman meja kerja.
 */
export function createSpecialtyDeskProps(
  agentId: string,
  deskZ: number,
  deskWidth: number,
): THREE.Group {
  const props = tagBlueprintObject(new THREE.Group(), {
    key: "specialtyDeskProps",
    agentId,
  });

  const rx = Math.max(0.68, deskWidth / 2 - 0.24);
  const lx = -deskWidth / 2 + 0.24;
  const palette: SpecialtySharedPalette = {
    darkSlate: makeSharedDeskMat(0x1e293b, 0.45, 0.35),
    steelMat: makeSharedDeskMat(0x94a3b8, 0.32, 0.72),
    goldMat: makeSharedDeskMat(0xd97706, 0.32, 0.65),
    paperMat: makeSharedDeskMat(0xf8fafc, 0.8, 0),
  };

  const builder = SPECIALTY_DESK_BUILDERS[agentId];
  if (builder) {
    builder(props, rx, lx, deskZ, palette);
  } else {
    buildDefaultDeskProps(props, rx, lx, deskZ);
  }

  return props;
}
