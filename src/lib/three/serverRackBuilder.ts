import * as THREE from "three";
import type { WorkspaceFolderKind } from "@/lib/runtime/types";
import { FLOOR_SURFACE_Y } from "@/lib/three/area";
import {
  getSharedBoxGeometry,
  getSharedCylinderGeometry,
  getSharedOctahedronGeometry,
  getSharedStandardMaterial,
} from "@/lib/three/sharedAssets";
import type { OfficeServerFolderInput } from "@/lib/three/types";
import { createLabelTexture } from "@/lib/three/utils";

/**
 * Menyimpan referensi material indikator LED dan strip status satu rak server untuk pembaruan visual reaktif.
 */
export interface ServerRackGlowEntry {
  ledGreen: THREE.MeshStandardMaterial;
  ledSky: THREE.MeshStandardMaterial;
  statusStrip: THREE.MeshStandardMaterial;
}

/**
 * Mendefinisikan empat status pencahayaan indikator LED rak server berdasarkan prioritas aktivitas dan kondisi Git.
 */
export type ServerRackVisualStatus = "manual" | "agent_active" | "dirty" | "clean";

/**
 * Mendefinisikan palet warna kabinet, bezel, aksen, dan batas label untuk tiap kategori folder rak server.
 */
interface RackCategoryStyle {
  cabinetColor: number;
  bezelColor: number;
  accentColor: number;
  borderColor: string;
}

/**
 * Menyediakan konfigurasi palet warna visual rak server berdasarkan kategori folder workspace.
 */
const RACK_CATEGORY_STYLES: Record<WorkspaceFolderKind, RackCategoryStyle> = {
  code: {
    cabinetColor: 0x1e293b,
    bezelColor: 0x0f172a,
    accentColor: 0x22d3ee,
    borderColor: "rgba(34, 211, 238, 0.72)",
  },
  wiki_memory: {
    cabinetColor: 0x1e293b,
    bezelColor: 0x0f172a,
    accentColor: 0x14b8a6,
    borderColor: "rgba(20, 184, 166, 0.78)",
  },
  wiki_knowledge: {
    cabinetColor: 0x1e293b,
    bezelColor: 0x0f172a,
    accentColor: 0x6366f1,
    borderColor: "rgba(99, 102, 241, 0.78)",
  },
  wiki_glosarium: {
    cabinetColor: 0x1e293b,
    bezelColor: 0x0f172a,
    accentColor: 0x10b981,
    borderColor: "rgba(16, 185, 129, 0.78)",
  },
  trash: {
    cabinetColor: 0xf97316,
    bezelColor: 0x334155,
    accentColor: 0xfb923c,
    borderColor: "rgba(249, 115, 22, 0.82)",
  },
  workspace: {
    cabinetColor: 0x334155,
    bezelColor: 0x1e293b,
    accentColor: 0x94a3b8,
    borderColor: "rgba(148, 163, 184, 0.65)",
  },
};

/**
 * Menyusun subtitle ringkas papan label rak server dari ringkasan Git atau jumlah item folder.
 */
function resolveRackSubtitle(folder: OfficeServerFolderInput): string | undefined {
  if (folder.git?.isRepo) {
    const branch = folder.git.branch?.trim() || "HEAD";
    return folder.git.isDirty
      ? `${branch} · dirty (${folder.git.dirtyCount})`
      : `${branch} · bersih`;
  }
  return typeof folder.itemCount === "number" ? `${folder.itemCount} item` : undefined;
}

/**
 * Menambahkan ornamen kristal memori bercahaya teal di atas kabinet rak wiki_memory.
 */
function addMemoryCrystalOrnament(rack: THREE.Group, accentColor: number): void {
  const pedestal = new THREE.Mesh(
    getSharedCylinderGeometry(0.24, 0.28, 0.08, 8),
    getSharedStandardMaterial({ color: 0x0f172a, roughness: 0.4, metalness: 0.6 }),
  );
  pedestal.position.set(0, 2.29, 0);
  rack.add(pedestal);

  const crystal = new THREE.Mesh(
    getSharedOctahedronGeometry(0.21, 0),
    getSharedStandardMaterial({
      color: accentColor,
      emissive: 0x0d9488,
      emissiveIntensity: 0.48,
      roughness: 0.22,
      metalness: 0.25,
    }),
  );
  crystal.scale.set(0.85, 1.35, 0.85);
  crystal.position.set(0, 2.53, 0);
  crystal.rotation.y = Math.PI / 4;
  crystal.castShadow = true;
  rack.add(crystal);
}

/**
 * Menambahkan miniatur susunan buku warna-warni di atas kabinet rak wiki_knowledge.
 */
function addKnowledgeBooksOrnament(rack: THREE.Group): void {
  const tray = new THREE.Mesh(
    getSharedBoxGeometry(0.94, 0.05, 0.46),
    getSharedStandardMaterial({ color: 0x312e81, roughness: 0.6 }),
  );
  tray.position.set(0, 2.275, 0);
  rack.add(tray);

  const bookSpecs: readonly { x: number; h: number; color: number; tilt?: number }[] = [
    { x: -0.34, h: 0.28, color: 0x6366f1 },
    { x: -0.2, h: 0.32, color: 0x818cf8 },
    { x: -0.06, h: 0.26, color: 0x4f46e5 },
    { x: 0.08, h: 0.3, color: 0x38bdf8 },
    { x: 0.24, h: 0.27, color: 0xf59e0b, tilt: -0.22 },
  ];

  for (const spec of bookSpecs) {
    const book = new THREE.Mesh(
      getSharedBoxGeometry(0.11, spec.h, 0.32),
      getSharedStandardMaterial({ color: spec.color, roughness: 0.68 }),
    );
    book.position.set(spec.x, 2.3 + spec.h / 2, 0);
    if (spec.tilt) {
      book.rotation.z = spec.tilt;
    }
    book.castShadow = true;
    rack.add(book);
  }
}

/**
 * Menambahkan blok indeks bersusun beraksen emerald di atas kabinet rak wiki_glosarium.
 */
function addGlosariumBlocksOrnament(rack: THREE.Group): void {
  const blockSpecs: readonly { w: number; d: number; y: number; color: number }[] = [
    { w: 0.72, d: 0.48, y: 2.3, color: 0x059669 },
    { w: 0.56, d: 0.4, y: 2.4, color: 0x10b981 },
    { w: 0.4, d: 0.32, y: 2.5, color: 0x34d399 },
  ];
  const tabMat = getSharedStandardMaterial({ color: 0xfefce8, roughness: 0.5 });

  blockSpecs.forEach((spec, index) => {
    const block = new THREE.Mesh(
      getSharedBoxGeometry(spec.w, 0.09, spec.d),
      getSharedStandardMaterial({ color: spec.color, roughness: 0.55 }),
    );
    block.position.set(0, spec.y, 0);
    block.castShadow = true;
    rack.add(block);

    const tab = new THREE.Mesh(getSharedBoxGeometry(0.12, 0.04, 0.06), tabMat);
    tab.position.set(-spec.w / 2 + 0.14 + index * 0.08, spec.y + 0.055, spec.d / 2 - 0.04);
    rack.add(tab);
  });
}

/**
 * Membangun unit trash oranye bertutup miring beserta strip indikator status pada sisi depan.
 */
function populateTrashRack(
  rack: THREE.Group,
  style: RackCategoryStyle,
  ledGreenMat: THREE.MeshStandardMaterial,
  ledSkyMat: THREE.MeshStandardMaterial,
  statusStripMat: THREE.MeshStandardMaterial,
): void {
  const bodyMat = getSharedStandardMaterial({
    color: style.cabinetColor,
    roughness: 0.48,
    metalness: 0.25,
  });
  const trimMat = getSharedStandardMaterial({
    color: style.bezelColor,
    roughness: 0.52,
    metalness: 0.45,
  });

  const body = new THREE.Mesh(getSharedBoxGeometry(1.08, 1.85, 0.86), bodyMat);
  body.position.y = 0.925;
  body.castShadow = true;
  body.receiveShadow = true;
  rack.add(body);

  const plinth = new THREE.Mesh(getSharedBoxGeometry(1.14, 0.14, 0.9), trimMat);
  plinth.position.y = 0.07;
  rack.add(plinth);

  const ribGeo = getSharedBoxGeometry(0.92, 0.1, 0.04);
  for (const ribY of [0.55, 0.88, 1.21]) {
    const rib = new THREE.Mesh(ribGeo, trimMat);
    rib.position.set(0, ribY, 0.44);
    rack.add(rib);
  }

  const statusStrip = new THREE.Mesh(getSharedBoxGeometry(0.96, 0.06, 0.06), statusStripMat);
  statusStrip.position.set(0, 1.72, 0.43);
  rack.add(statusStrip);

  const ledGeo = getSharedBoxGeometry(0.1, 0.06, 0.05);
  const ledA = new THREE.Mesh(ledGeo, ledGreenMat);
  ledA.position.set(0.32, 1.5, 0.445);
  const ledB = new THREE.Mesh(ledGeo, ledSkyMat);
  ledB.position.set(0.16, 1.5, 0.445);
  rack.add(ledA, ledB);

  const lidPivot = new THREE.Group();
  lidPivot.position.set(0, 1.9, -0.36);
  lidPivot.rotation.x = -0.32;

  const lidPlate = new THREE.Mesh(
    getSharedBoxGeometry(1.16, 0.08, 0.92),
    getSharedStandardMaterial({
      color: style.accentColor,
      roughness: 0.45,
      metalness: 0.28,
    }),
  );
  lidPlate.position.set(0, 0.04, 0.36);
  lidPlate.castShadow = true;
  lidPivot.add(lidPlate);

  const lidHandle = new THREE.Mesh(getSharedBoxGeometry(0.32, 0.06, 0.08), trimMat);
  lidHandle.position.set(0, 0.1, 0.52);
  lidPivot.add(lidHandle);

  rack.add(lidPivot);
}

/**
 * Menerapkan warna dan intensitas emissive indikator LED satu rak server sesuai prioritas statusnya.
 */
export function applyServerRackGlowStatus(
  glow: ServerRackGlowEntry,
  status: ServerRackVisualStatus,
  pulse = 0.5,
): void {
  if (status === "manual") {
    glow.ledGreen.color.setHex(0xfde047);
    glow.ledGreen.emissive.setHex(0xfde047);
    glow.ledGreen.emissiveIntensity = 1.35 + pulse * 1.35;
    glow.ledSky.color.setHex(0xf59e0b);
    glow.ledSky.emissive.setHex(0xf59e0b);
    glow.ledSky.emissiveIntensity = 1.35 + (1 - pulse) * 1.35;
    glow.statusStrip.color.setHex(0xfde047);
    glow.statusStrip.emissive.setHex(0xf59e0b);
    glow.statusStrip.emissiveIntensity = 1.2 + pulse * 1.4;
    return;
  }

  if (status === "agent_active") {
    glow.ledGreen.color.setHex(0x22d3ee);
    glow.ledGreen.emissive.setHex(0x22d3ee);
    glow.ledGreen.emissiveIntensity = 1.4 + pulse * 1.4;
    glow.ledSky.color.setHex(0x38bdf8);
    glow.ledSky.emissive.setHex(0x38bdf8);
    glow.ledSky.emissiveIntensity = 1.4 + (1 - pulse) * 1.4;
    glow.statusStrip.color.setHex(0x22d3ee);
    glow.statusStrip.emissive.setHex(0x22d3ee);
    glow.statusStrip.emissiveIntensity = 1.1 + pulse * 1.5;
    return;
  }

  if (status === "dirty") {
    glow.ledGreen.color.setHex(0xf59e0b);
    glow.ledGreen.emissive.setHex(0xf59e0b);
    glow.ledGreen.emissiveIntensity = 0.92;
    glow.ledSky.color.setHex(0xfbbf24);
    glow.ledSky.emissive.setHex(0xf59e0b);
    glow.ledSky.emissiveIntensity = 0.72;
    glow.statusStrip.color.setHex(0xf59e0b);
    glow.statusStrip.emissive.setHex(0xf59e0b);
    glow.statusStrip.emissiveIntensity = 0.45;
    return;
  }

  glow.ledGreen.color.setHex(0x22c55e);
  glow.ledGreen.emissive.setHex(0x22c55e);
  glow.ledGreen.emissiveIntensity = 0.9;
  glow.ledSky.color.setHex(0x4ade80);
  glow.ledSky.emissive.setHex(0x22c55e);
  glow.ledSky.emissiveIntensity = 0.7;
  glow.statusStrip.color.setHex(0x22c55e);
  glow.statusStrip.emissive.setHex(0x16a34a);
  glow.statusStrip.emissiveIntensity = 0.28;
}

/**
 * Membangun satu unit rak server 3D berdiferensiasi kategori beserta label status dan referensi material LED reaktif.
 */
export function createServerRack(
  folder: OfficeServerFolderInput,
  x: number,
  z: number,
): { rack: THREE.Group; glow: ServerRackGlowEntry } {
  const kind: WorkspaceFolderKind = folder.kind ?? "workspace";
  const style = RACK_CATEGORY_STYLES[kind];

  const rack = new THREE.Group();
  rack.name = `Rak Server (${folder.name})`;
  rack.userData.serverFolderName = folder.name;
  rack.position.set(x, FLOOR_SURFACE_Y, z);

  const ledGreenMat = new THREE.MeshStandardMaterial({
    color: 0x22c55e,
    emissive: 0x22c55e,
    emissiveIntensity: 0.9,
  });
  const ledSkyMat = new THREE.MeshStandardMaterial({
    color: 0x4ade80,
    emissive: 0x22c55e,
    emissiveIntensity: 0.7,
  });
  const statusStripMat = new THREE.MeshStandardMaterial({
    color: 0x22c55e,
    emissive: 0x16a34a,
    emissiveIntensity: 0.28,
    roughness: 0.3,
  });

  if (kind === "trash") {
    populateTrashRack(rack, style, ledGreenMat, ledSkyMat, statusStripMat);
  } else {
    const cabinetMat = getSharedStandardMaterial({
      color: style.cabinetColor,
      roughness: 0.42,
      metalness: 0.62,
    });
    const bezelMat = getSharedStandardMaterial({
      color: style.bezelColor,
      roughness: 0.5,
      metalness: 0.5,
    });
    const accentMat = getSharedStandardMaterial({
      color: style.accentColor,
      roughness: 0.35,
      metalness: 0.48,
    });

    const body = new THREE.Mesh(getSharedBoxGeometry(1.15, 2.25, 0.9), cabinetMat);
    body.position.y = 1.125;
    body.castShadow = true;
    body.receiveShadow = true;
    rack.add(body);

    const sideTrimGeo = getSharedBoxGeometry(0.05, 2.12, 0.06);
    for (const sideX of [-0.55, 0.55]) {
      const sideTrim = new THREE.Mesh(sideTrimGeo, accentMat);
      sideTrim.position.set(sideX, 1.125, 0.43);
      rack.add(sideTrim);
    }

    const statusStrip = new THREE.Mesh(getSharedBoxGeometry(1.02, 0.06, 0.06), statusStripMat);
    statusStrip.position.set(0, 2.16, 0.44);
    rack.add(statusStrip);

    const bladeGeo = getSharedBoxGeometry(0.96, 0.24, 0.04);
    const badgeGeo = getSharedBoxGeometry(0.22, 0.045, 0.045);
    const ledGeo = getSharedBoxGeometry(0.08, 0.06, 0.05);
    const bladeCount = kind === "code" ? 5 : 4;
    const bladeStep = kind === "code" ? 0.36 : 0.42;
    for (let i = 0; i < bladeCount; i += 1) {
      const bladeY = 0.42 + i * bladeStep;
      const blade = new THREE.Mesh(bladeGeo, bezelMat);
      blade.position.set(0, bladeY, 0.45);
      rack.add(blade);

      const accentBadge = new THREE.Mesh(badgeGeo, accentMat);
      accentBadge.position.set(-0.28, bladeY, 0.458);
      rack.add(accentBadge);

      const led = new THREE.Mesh(ledGeo, i % 2 === 0 ? ledGreenMat : ledSkyMat);
      led.position.set(0.35, bladeY, 0.46);
      rack.add(led);
    }

    if (kind === "wiki_memory") {
      addMemoryCrystalOrnament(rack, style.accentColor);
    } else if (kind === "wiki_knowledge") {
      addKnowledgeBooksOrnament(rack);
    } else if (kind === "wiki_glosarium") {
      addGlosariumBlocksOrnament(rack);
    }
  }

  const labelTexture = createLabelTexture(folder.name, {
    width: 384,
    height: 112,
    backgroundColor: "rgba(15, 23, 42, 0.92)",
    borderColor: folder.manualActivityActive ? "rgba(250, 204, 21, 0.92)" : style.borderColor,
    fontSize: 30,
    subtitle: resolveRackSubtitle(folder),
  });
  const labelSprite = new THREE.Sprite(
    new THREE.SpriteMaterial({ map: labelTexture, transparent: true }),
  );
  labelSprite.position.set(0, 2.92, 0);
  labelSprite.scale.set(2.2, 0.64, 1);
  rack.add(labelSprite);

  const glow: ServerRackGlowEntry = {
    ledGreen: ledGreenMat,
    ledSky: ledSkyMat,
    statusStrip: statusStripMat,
  };
  const initialStatus: ServerRackVisualStatus = folder.manualActivityActive
    ? "manual"
    : folder.git?.isDirty
      ? "dirty"
      : "clean";
  applyServerRackGlowStatus(glow, initialStatus, 0.5);

  return { rack, glow };
}
