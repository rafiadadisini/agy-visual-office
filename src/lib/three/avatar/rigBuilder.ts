import * as THREE from "three";
import { DEFAULT_LOCALE, formatTemplate, getDictionary, type Locale } from "@/lib/i18n";
import { EN_DICTIONARY } from "@/lib/i18n/en";
import { applyBasePosture } from "@/lib/three/avatar/poses";
import {
  type AvatarActivity,
  type AvatarMaterials,
  type AvatarRig,
  AVATAR_BODY_SCALE,
  CALF_LENGTH,
  ENVELOPE_BASE_Y,
  EPHEMERAL_BASE_OPACITY,
  EPHEMERAL_FADE_OUT_SECONDS,
  FEEDBACK_BADGE_BASE_Y,
  FOREARM_LENGTH,
  HIP_Y,
  LABEL_SCALE_X,
  LABEL_SCALE_Y,
  LABEL_SPRITE_Y,
  SHOE_SOLE_HEIGHT,
  SHOE_UPPER_HEIGHT,
  SHOULDER_Y,
  THIGH_LENGTH,
  UPPER_ARM_LENGTH,
} from "@/lib/three/avatar/types";
import {
  getSharedBoxGeometry,
  getSharedCylinderGeometry,
  getSharedSphereGeometry,
  getSharedStandardMaterial,
  isSharedAsset,
} from "@/lib/three/sharedAssets";
import { tagBlueprintObject } from "@/lib/three/scene/blueprintNames";
import type {
  IdleActivityType,
  OfficeAgentHealthState,
  OfficeAgentInput,
  OfficeAgentStatus,
  OfficeAgentTier,
  SceneSlot,
} from "@/lib/three/types";
import { clearGroup, createLabelTexture, disposeMaterial, hashString } from "@/lib/three/utils";

const AVATAR_SHIRT_PALETTE: readonly number[] = [
  0x2563eb,
  0xea580c,
  0x0d9488,
  0x7c3aed,
  0xe11d48,
  0xd97706,
  0x0284c7,
  0x059669,
  0x4f46e5,
  0xdb2777,
];

const AVATAR_HAIR_PALETTE: readonly number[] = [
  0x18181b,
  0x4a3123,
  0x6b4423,
  0xb93b2d,
  0x0694c6,
  0x6d3fc4,
  0xd4a24c,
  0xd6d3d1,
];

const AVATAR_SKIN_PALETTE: readonly number[] = [0xe0ac69, 0xd19562, 0xb87a4b, 0x8d5524];

const AVATAR_PANTS_PALETTE: readonly number[] = [0x1e3a5f, 0x273449, 0x27272a, 0x3f3f46];

/**
 * Menyediakan label bahasa Inggris default untuk setiap aktivitas santai di lounge area pada badge avatar.
 */
export const IDLE_ACTIVITY_LABELS: Record<IdleActivityType, string> =
  EN_DICTIONARY.scene3d.avatar.idleActivities;

/**
 * Mengambil label aktivitas pantry spesifik sesuai indeks slot lounge dan kode bahasa aktif.
 */
function resolvePantrySlotLabel(loungeSlotKey: string | null, locale: Locale): string | null {
  if (!loungeSlotKey) {
    return null;
  }
  const pantrySlots = getDictionary(locale).scene3d.avatar.pantrySlots;
  if (loungeSlotKey === "using_pantry:0") return pantrySlots.sink;
  if (loungeSlotKey === "using_pantry:1") return pantrySlots.microwave;
  if (loungeSlotKey === "using_pantry:2") return pantrySlots.dispenser;
  return null;
}

/**
 * Memeriksa apakah kondisi kesehatan agent berada pada status error atau killed.
 */
export function isAlertHealthState(healthState?: OfficeAgentHealthState): boolean {
  return healthState === "error" || healthState === "killed";
}

/**
 * Mengekstrak nama folder root tampilan dari string targetFolder.
 */
export function resolveFolderDisplayName(rawTargetFolder: string): string {
  const cleaned = rawTargetFolder.trim().replace(/^\.?\//, "");
  return (cleaned.split("/")[0] ?? "").trim();
}

/**
 * Menyusun nama tampilan badge avatar dengan menggabungkan nickname dan nama agent bila keduanya berbeda.
 */
export function resolveAvatarDisplayName(agent: OfficeAgentInput): string {
  const nick = agent.nickname?.trim();
  return nick && nick.toLowerCase() !== agent.name.trim().toLowerCase()
    ? `${nick} (${agent.name})`
    : agent.name;
}

/**
 * Menentukan teks baris kedua badge avatar berdasarkan status operasional, kesehatan, aktivitas terkini, dan kode bahasa.
 */
export function resolveBadgeSubtitle(
  agent: OfficeAgentInput,
  activity: AvatarActivity,
  rackVisitFolder: string | null = null,
  isPendingIdle = false,
  loungeSlotKey: string | null = null,
  locale: Locale = DEFAULT_LOCALE,
): string {
  const avatarDict = getDictionary(locale).scene3d.avatar;
  if (agent.healthState === "killed") {
    return agent.currentActivity?.trim() || avatarDict.subtitles.killed;
  }
  if (agent.healthState === "error") {
    return agent.currentActivity?.trim() || avatarDict.subtitles.error;
  }
  if (activity === "visiting") {
    return agent.activeInteraction?.summary?.trim() || avatarDict.subtitles.visiting;
  }
  if (activity === "visiting_rack" && rackVisitFolder) {
    return formatTemplate(avatarDict.subtitles.visitingRackTemplate, { folder: rackVisitFolder });
  }
  if (agent.status === "active" || isPendingIdle) {
    return agent.currentActivity?.trim() || avatarDict.subtitles.working;
  }
  if (activity === "using_pantry") {
    return resolvePantrySlotLabel(loungeSlotKey, locale) ?? avatarDict.idleActivities.using_pantry;
  }
  return activity in avatarDict.idleActivities
    ? avatarDict.idleActivities[activity as IdleActivityType]
    : avatarDict.idleActivities.sitting_sofa;
}

/**
 * Membuat tekstur badge kepala 2 baris berisi indikator status, nama agent, dan ringkasan aktivitas.
 */
function createAvatarBadgeTexture(
  name: string,
  status: OfficeAgentStatus,
  healthState: OfficeAgentHealthState | undefined,
  subtitle: string,
): THREE.CanvasTexture {
  const isAlert = isAlertHealthState(healthState);
  const style = isAlert
    ? {
        backgroundColor: "rgba(69, 10, 10, 0.94)",
        borderColor: "rgba(239, 68, 68, 0.96)",
        statusColor: "#ef4444",
        textColor: undefined,
      }
    : status === "active"
      ? {
          backgroundColor: "rgba(6, 78, 59, 0.94)",
          borderColor: "rgba(52, 211, 153, 0.96)",
          statusColor: "#4ade80",
          textColor: "#ecfdf5",
        }
      : {
          backgroundColor: "rgba(15, 23, 42, 0.88)",
          borderColor: "rgba(245, 158, 11, 0.72)",
          statusColor: "#f59e0b",
          textColor: undefined,
        };

  return createLabelTexture(name, {
    width: 448,
    height: 120,
    backgroundColor: style.backgroundColor,
    borderColor: style.borderColor,
    textColor: style.textColor,
    fontSize: 30,
    statusColor: style.statusColor,
    subtitle,
  });
}

/**
 * Memperbarui tekstur badge kepala 2 baris secara efisien serta membebaskan memori GPU tekstur lama.
 */
export function syncAvatarBadge(
  rig: AvatarRig,
  agent: OfficeAgentInput,
  activity: AvatarActivity,
  locale: Locale = DEFAULT_LOCALE,
): void {
  const isPendingIdle = rig.pendingIdleSince !== null;
  const effectiveStatus: OfficeAgentStatus = isPendingIdle ? "active" : agent.status;
  const displayName = resolveAvatarDisplayName(agent);
  const subtitle = resolveBadgeSubtitle(
    agent,
    activity,
    rig.rackVisitFolder,
    isPendingIdle,
    rig.loungeSlotKey,
    locale,
  );
  const healthKey = agent.healthState ?? "normal";
  const nextKey = `${locale}|${effectiveStatus}|${healthKey}|${displayName}|${subtitle}`;
  if (rig.labelKey === nextKey) {
    return;
  }

  const nextTexture = createAvatarBadgeTexture(
    displayName,
    effectiveStatus,
    agent.healthState,
    subtitle,
  );
  const previousMap = rig.labelSprite.material.map;
  rig.labelSprite.material.map = nextTexture;
  rig.labelSprite.material.needsUpdate = true;
  if (previousMap) {
    previousMap.dispose();
  }
  rig.labelKey = nextKey;
}

/**
 * Menyimpan status transparansi asli material lalu menyelaraskan properti transparent dan needsUpdate sesuai mode blueprint serta opacity.
 */
function syncMaterialTransparency(mat: THREE.Material): void {
  mat.userData ??= {};
  if (mat.userData.originallyTransparent === undefined) {
    mat.userData.originallyTransparent = mat.transparent;
  }
  const nextTransparent =
    Boolean(mat.userData.originallyTransparent) ||
    Boolean(mat.userData.blueprintLayering) ||
    mat.opacity < 0.999;
  if (mat.transparent !== nextTransparent) {
    mat.transparent = nextTransparent;
    mat.needsUpdate = true;
  }
}

/**
 * Mengatur transparansi seluruh mesh dan sprite label satu avatar sambil melestarikan aset bersama dan transparansi asli.
 */
export function applyRigOpacity(rig: AvatarRig, meshOpacity: number, labelFactor = 1): void {
  const clampedMeshOpacity = THREE.MathUtils.clamp(meshOpacity, 0, 1);
  rig.root.traverse((node) => {
    if (!(node instanceof THREE.Mesh)) {
      return;
    }
    const materials = Array.isArray(node.material) ? node.material : [node.material];
    for (const mat of materials) {
      if (mat instanceof THREE.Material && !isSharedAsset(mat)) {
        mat.userData ??= {};
        if (mat.userData.originallyTransparent === undefined) {
          mat.userData.originallyTransparent = mat.transparent;
        }
        mat.opacity = clampedMeshOpacity;
        syncMaterialTransparency(mat);
      }
    }
  });
  rig.labelSprite.material.opacity = THREE.MathUtils.clamp(0.95 * labelFactor, 0, 1);
}

/**
 * Memeriksa apakah node mesh merupakan bagian dari indikator pesan atau badge pada hierarki rig avatar.
 */
function isBadgeOrIndicatorMesh(node: THREE.Object3D, rigRoot: THREE.Object3D): boolean {
  let cursor: THREE.Object3D | null = node;
  while (cursor && cursor !== rigRoot) {
    if (cursor.userData?.isBadge === true || cursor.name.includes("Badge")) {
      return true;
    }
    cursor = cursor.parent;
  }
  return false;
}

/**
 * Mengatur lapisan renderOrder dan transparansi material rig avatar agar tetap tampil di atas grid Mode Blueprint tanpa memutasi material bersama.
 */
export function applyRigBlueprintLayering(rigRoot: THREE.Object3D, enabled: boolean): void {
  rigRoot.traverse((node) => {
    if (node instanceof THREE.Sprite) {
      node.renderOrder = enabled ? 960 : 0;
      return;
    }
    if (!(node instanceof THREE.Mesh)) {
      return;
    }
    node.renderOrder = enabled ? (isBadgeOrIndicatorMesh(node, rigRoot) ? 955 : 950) : 0;
    const materials = Array.isArray(node.material) ? node.material : [node.material];
    for (const mat of materials) {
      if (!(mat instanceof THREE.Material) || isSharedAsset(mat)) {
        continue;
      }
      mat.userData ??= {};
      if (mat.userData.originallyTransparent === undefined) {
        mat.userData.originallyTransparent = mat.transparent;
      }
      mat.userData.blueprintLayering = enabled;
      mat.depthWrite = true;
      mat.depthTest = true;
      syncMaterialTransparency(mat);
    }
  });
}

/**
 * Membangun ikon amplop 3D kecil melayang di samping kepala avatar untuk menandakan pesan belum terkirim.
 */
function createEnvelopeIndicator(): THREE.Group {
  const envelope = tagBlueprintObject(new THREE.Group(), {
    key: "undeliveredMessageIndicator",
  });
  envelope.userData.isBadge = true;

  const body = new THREE.Mesh(
    getSharedBoxGeometry(0.24, 0.16, 0.04),
    getSharedStandardMaterial({
      color: 0xfef9c3,
      emissive: 0xf59e0b,
      emissiveIntensity: 0.45,
      roughness: 0.3,
    }),
  );
  envelope.add(body);

  const flap = new THREE.Mesh(
    getSharedBoxGeometry(0.22, 0.045, 0.046),
    getSharedStandardMaterial({
      color: 0xf59e0b,
      emissive: 0xd97706,
      emissiveIntensity: 0.65,
      roughness: 0.35,
    }),
  );
  flap.position.set(0, 0.045, 0.004);
  envelope.add(flap);

  envelope.position.set(0.46, ENVELOPE_BASE_Y, 0.06);
  envelope.visible = false;
  return envelope;
}

/**
 * Membuat tekstur kanvas badge menunggu feedback sesuai kode bahasa yang aktif.
 */
function createFeedbackBadgeTexture(locale: Locale): THREE.CanvasTexture {
  return createLabelTexture(getDictionary(locale).scene3d.avatar.feedbackBadge, {
    width: 384,
    height: 88,
    backgroundColor: "rgba(146, 64, 14, 0.94)",
    borderColor: "rgba(251, 191, 36, 0.95)",
    textColor: "#fef3c7",
    fontSize: 28,
    statusColor: "#fbbf24",
  });
}

/**
 * Membangun sprite badge amber berdenyut di atas coordinator-agent saat sistem menunggu feedback pengguna.
 */
function createFeedbackBadgeSprite(locale: Locale = DEFAULT_LOCALE): THREE.Sprite {
  const texture = createFeedbackBadgeTexture(locale);
  const sprite = tagBlueprintObject(
    new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, transparent: true })),
    { key: "feedbackBadge" },
  );
  sprite.userData.isBadge = true;
  sprite.userData.locale = locale;
  sprite.position.set(0, FEEDBACK_BADGE_BASE_Y, 0);
  sprite.scale.set(1.42, 0.34, 1);
  sprite.visible = false;
  return sprite;
}

/**
 * Memperbarui tekstur badge menunggu feedback secara in-place saat bahasa antarmuka berubah.
 */
export function syncFeedbackBadgeLocale(sprite: THREE.Sprite, locale: Locale): void {
  if (sprite.userData.locale === locale) {
    return;
  }
  const previousMap = sprite.material.map;
  sprite.material.map = createFeedbackBadgeTexture(locale);
  sprite.material.needsUpdate = true;
  sprite.userData.locale = locale;
  previousMap?.dispose();
}

/**
 * Membuat satu mesh balok voxel ringan dari pool geometri bersama dan menambahkannya ke grup induk pada koordinat lokal.
 */
function addVoxelBox(
  parent: THREE.Group,
  size: readonly [number, number, number],
  position: readonly [number, number, number],
  material: THREE.Material,
  castShadow = true,
): THREE.Mesh {
  const mesh = new THREE.Mesh(getSharedBoxGeometry(size[0], size[1], size[2]), material);
  mesh.position.set(position[0], position[1], position[2]);
  mesh.castShadow = castShadow;
  parent.add(mesh);
  return mesh;
}

/**
 * Membersihkan seluruh material avatar termasuk material yatim yang tidak terpasang pada mesh.
 */
export function disposeAvatarMaterials(materials: AvatarMaterials): void {
  for (const material of Object.values(materials)) {
    disposeMaterial(material);
  }
}

/**
 * Membuat satu set material matte voxel independen per rig untuk mendukung fade-out, ephemeral, dan layering blueprint.
 */
function createAvatarMaterials(hash: number, tier?: OfficeAgentTier): AvatarMaterials {
  const isUtama = tier === "utama";
  const shirtHex = isUtama ? 0x1e293b : AVATAR_SHIRT_PALETTE[hash % AVATAR_SHIRT_PALETTE.length];
  const accentHex = isUtama
    ? 0xd97706
    : AVATAR_SHIRT_PALETTE[(hash + 4) % AVATAR_SHIRT_PALETTE.length];
  const hairHex = AVATAR_HAIR_PALETTE[(hash >>> 3) % AVATAR_HAIR_PALETTE.length];
  const skinHex = AVATAR_SKIN_PALETTE[(hash >>> 5) % AVATAR_SKIN_PALETTE.length];
  const pantsHex = AVATAR_PANTS_PALETTE[(hash >>> 7) % AVATAR_PANTS_PALETTE.length];

  const outfitStyle = (hash >>> 4) % 4;
  const hairStyle = hash % 6;
  const needsAccent = outfitStyle !== 2 || (hairStyle !== 0 && hairStyle !== 3);
  const hasBlush = (hash >>> 6) % 2 === 0;
  const hasGlasses = (hash >>> 8) % 3 === 0;

  return {
    skin: new THREE.MeshStandardMaterial({ color: skinHex, roughness: 0.84 }),
    shirt: new THREE.MeshStandardMaterial({ color: shirtHex, roughness: 0.82 }),
    secondary: new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.84 }),
    ...(needsAccent
      ? { accent: new THREE.MeshStandardMaterial({ color: accentHex, roughness: 0.78 }) }
      : {}),
    pants: new THREE.MeshStandardMaterial({ color: pantsHex, roughness: 0.88 }),
    belt: new THREE.MeshStandardMaterial({ color: 0x18181b, roughness: 0.76 }),
    shoe: new THREE.MeshStandardMaterial({ color: 0x1f2937, roughness: 0.84 }),
    sole: new THREE.MeshStandardMaterial({ color: 0xe5e7eb, roughness: 0.9 }),
    hair: new THREE.MeshStandardMaterial({ color: hairHex, roughness: 0.88 }),
    eye: new THREE.MeshStandardMaterial({ color: 0x18181b, roughness: 0.55 }),
    ...(hasBlush
      ? { blush: new THREE.MeshStandardMaterial({ color: 0xf4a5a5, roughness: 0.9 }) }
      : {}),
    ...(hasGlasses
      ? {
          glassesFrame: new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.65 }),
          glassesLens: new THREE.MeshStandardMaterial({ color: 0xbae6fd, roughness: 0.35 }),
        }
      : {}),
  };
}

/**
 * Membangun satu tungkai kaki voxel berartikulasi 2-segmen (paha, sendi lutut, betis, dan sepatu rata di y = 0).
 */
function buildLegSegment(
  sideX: number,
  mats: AvatarMaterials,
): { leg: THREE.Group; knee: THREE.Group } {
  const leg = new THREE.Group();
  leg.position.set(sideX, HIP_Y, 0);
  leg.rotation.order = "YXZ";

  addVoxelBox(leg, [0.145, THIGH_LENGTH, 0.16], [0, -THIGH_LENGTH / 2, 0], mats.pants);
  addVoxelBox(leg, [0.14, 0.06, 0.15], [0, -THIGH_LENGTH, 0], mats.pants, false);

  const knee = new THREE.Group();
  knee.position.set(0, -THIGH_LENGTH, 0);

  addVoxelBox(knee, [0.135, CALF_LENGTH, 0.145], [0, -CALF_LENGTH / 2, 0], mats.pants);
  addVoxelBox(
    knee,
    [0.145, SHOE_UPPER_HEIGHT, 0.21],
    [0, -(CALF_LENGTH + SHOE_UPPER_HEIGHT / 2), 0.025],
    mats.shoe,
  );
  addVoxelBox(
    knee,
    [0.15, SHOE_SOLE_HEIGHT, 0.22],
    [0, -(CALF_LENGTH + SHOE_UPPER_HEIGHT + SHOE_SOLE_HEIGHT / 2), 0.025],
    mats.sole,
  );

  leg.add(knee);
  return { leg, knee };
}

/**
 * Membangun satu lengan voxel berartikulasi 3-segmen (bahu, lengan atas, sendi siku, lengan bawah, sendi pergelangan tangan, dan wadah properti).
 */
function buildArmSegment(
  sideX: number,
  hash: number,
  mats: AvatarMaterials,
): { arm: THREE.Group; elbow: THREE.Group; hand: THREE.Group; handPropGroup: THREE.Group } {
  const arm = new THREE.Group();
  arm.position.set(sideX, SHOULDER_Y, 0);
  arm.rotation.order = "YXZ";

  const shortSleeve = (hash >>> 2) % 2 === 1;
  const forearmMat = shortSleeve ? mats.skin : mats.shirt;

  addVoxelBox(arm, [0.115, 0.075, 0.125], [0, -0.015, 0], mats.shirt);
  addVoxelBox(arm, [0.11, UPPER_ARM_LENGTH, 0.115], [0, -UPPER_ARM_LENGTH / 2, 0], mats.shirt);
  addVoxelBox(arm, [0.102, 0.055, 0.105], [0, -UPPER_ARM_LENGTH, 0], forearmMat, false);

  const elbow = new THREE.Group();
  elbow.position.set(0, -UPPER_ARM_LENGTH, 0);

  addVoxelBox(elbow, [0.1, FOREARM_LENGTH, 0.105], [0, -FOREARM_LENGTH / 2, 0], forearmMat);
  if (!shortSleeve) {
    addVoxelBox(elbow, [0.108, 0.032, 0.112], [0, -(FOREARM_LENGTH - 0.008), 0], mats.secondary, false);
  }

  const hand = new THREE.Group();
  hand.position.set(0, -FOREARM_LENGTH, 0);
  addVoxelBox(hand, [0.092, 0.072, 0.092], [0, -0.036, 0], mats.skin);
  addVoxelBox(hand, [0.076, 0.034, 0.058], [0, -0.078, 0.016], mats.skin);

  const handPropGroup = new THREE.Group();
  handPropGroup.position.set(0, -0.05, 0.025);
  hand.add(handPropGroup);

  elbow.add(hand);
  arm.add(elbow);
  return { arm, elbow, hand, handPropGroup };
}

/**
 * Membangun pinggul, sabuk, torso voxel kompak dengan variasi gaya pakaian berlapis, serta leher pendek chibi.
 */
function buildTorsoDetails(bodyPivot: THREE.Group, hash: number, mats: AvatarMaterials): void {
  addVoxelBox(bodyPivot, [0.38, 0.1, 0.24], [0, 0.57, 0], mats.pants);
  addVoxelBox(bodyPivot, [0.4, 0.045, 0.255], [0, 0.635, 0], mats.belt, false);
  addVoxelBox(bodyPivot, [0.07, 0.045, 0.025], [0, 0.635, 0.132], mats.secondary, false);

  addVoxelBox(bodyPivot, [0.42, 0.36, 0.26], [0, 0.81, 0], mats.shirt);

  const outfitStyle = (hash >>> 4) % 4;
  const accentMat = mats.accent ?? mats.secondary;
  if (outfitStyle === 0) {
    // Memasang gaya jaket terbuka dengan kaos dalam kontras dan emblem kotak dada
    addVoxelBox(bodyPivot, [0.17, 0.34, 0.024], [0, 0.81, 0.132], mats.secondary, false);
    addVoxelBox(bodyPivot, [0.09, 0.09, 0.028], [0, 0.84, 0.138], accentMat, false);
  } else if (outfitStyle === 1) {
    // Memasang gaya kemeja berkerah dengan dasi blok dan saku dada
    addVoxelBox(bodyPivot, [0.22, 0.045, 0.275], [0, 0.975, 0], mats.secondary, false);
    addVoxelBox(bodyPivot, [0.055, 0.22, 0.024], [0, 0.84, 0.134], accentMat, false);
    addVoxelBox(bodyPivot, [0.085, 0.075, 0.02], [0.11, 0.86, 0.134], mats.secondary, false);
  } else if (outfitStyle === 2) {
    // Memasang gaya overall bertali dengan bib depan dan kancing kontras
    addVoxelBox(bodyPivot, [0.26, 0.22, 0.026], [0, 0.74, 0.134], mats.pants, false);
    for (const side of [-1, 1]) {
      addVoxelBox(bodyPivot, [0.055, 0.18, 0.275], [side * 0.1, 0.9, 0], mats.pants, false);
      addVoxelBox(bodyPivot, [0.032, 0.032, 0.02], [side * 0.09, 0.82, 0.145], mats.secondary, false);
    }
  } else {
    // Memasang gaya sweater dengan garis dada horizontal dan emblem sisi
    addVoxelBox(bodyPivot, [0.43, 0.08, 0.272], [0, 0.82, 0], mats.secondary, false);
    addVoxelBox(bodyPivot, [0.08, 0.055, 0.024], [-0.11, 0.91, 0.134], accentMat, false);
  }

  addVoxelBox(bodyPivot, [0.18, 0.05, 0.18], [0, 1.0, 0], mats.skin, false);
}

/**
 * Membangun variasi gaya rambut atau topi voxel bertingkat di atas kepala karakter chibi.
 */
function buildVoxelHeadgear(head: THREE.Group, hash: number, mats: AvatarMaterials): void {
  const hairStyle = hash % 6;
  const accentMat = mats.accent ?? mats.secondary;

  // Memasang lapisan dasar rambut belakang dan mahkota yang membungkus kubus kepala
  addVoxelBox(head, [0.6, 0.12, 0.56], [0, 0.54, -0.01], mats.hair);
  addVoxelBox(head, [0.6, 0.44, 0.12], [0, 0.3, -0.25], mats.hair);
  for (const side of [-1, 1]) {
    addVoxelBox(head, [0.07, 0.34, 0.44], [side * 0.295, 0.35, -0.05], mats.hair);
  }

  if (hairStyle === 0) {
    // Memasang rambut spiky voxel bertingkat dengan poni depan tajam
    addVoxelBox(head, [0.52, 0.09, 0.48], [0, 0.62, -0.01], mats.hair);
    addVoxelBox(head, [0.18, 0.08, 0.18], [-0.12, 0.68, 0.06], mats.hair);
    addVoxelBox(head, [0.16, 0.09, 0.16], [0.12, 0.685, -0.06], mats.hair);
    addVoxelBox(head, [0.44, 0.11, 0.08], [0, 0.48, 0.26], mats.hair);
    return;
  }

  if (hairStyle === 1) {
    // Memasang rambut cepol atas kotak dengan poni belah samping
    addVoxelBox(head, [0.24, 0.16, 0.24], [0, 0.66, -0.04], mats.hair);
    addVoxelBox(head, [0.26, 0.04, 0.26], [0, 0.6, -0.04], accentMat, false);
    addVoxelBox(head, [0.36, 0.11, 0.08], [-0.08, 0.47, 0.26], mats.hair);
    addVoxelBox(head, [0.14, 0.14, 0.08], [0.18, 0.45, 0.25], mats.hair);
    return;
  }

  if (hairStyle === 2) {
    // Memasang rambut kuncir kembar kotak di sisi kiri dan kanan kepala
    for (const side of [-1, 1]) {
      addVoxelBox(head, [0.16, 0.22, 0.18], [side * 0.38, 0.44, -0.04], mats.hair);
      addVoxelBox(head, [0.12, 0.18, 0.14], [side * 0.41, 0.28, -0.04], mats.hair);
      addVoxelBox(head, [0.06, 0.06, 0.1], [side * 0.31, 0.49, -0.04], accentMat, false);
    }
    addVoxelBox(head, [0.48, 0.1, 0.08], [0, 0.48, 0.26], mats.hair);
    return;
  }

  if (hairStyle === 3) {
    // Memasang rambut bob voxel berlayer tebal di sisi pipi dan poni depan penuh
    for (const side of [-1, 1]) {
      addVoxelBox(head, [0.09, 0.36, 0.18], [side * 0.28, 0.22, 0.14], mats.hair);
    }
    addVoxelBox(head, [0.5, 0.12, 0.08], [0, 0.46, 0.26], mats.hair);
    return;
  }

  if (hairStyle === 4) {
    // Memasang topi visor voxel berwarna aksen dengan emblem depan
    addVoxelBox(head, [0.62, 0.16, 0.58], [0, 0.58, 0], accentMat);
    addVoxelBox(head, [0.56, 0.06, 0.22], [0, 0.51, 0.35], accentMat);
    addVoxelBox(head, [0.14, 0.08, 0.03], [0, 0.59, 0.295], mats.secondary, false);
    return;
  }

  // Memasang topi beanie voxel dengan strip kontras di dahi
  addVoxelBox(head, [0.62, 0.15, 0.58], [0, 0.58, -0.01], accentMat);
  addVoxelBox(head, [0.5, 0.08, 0.48], [0, 0.68, -0.01], accentMat);
  addVoxelBox(head, [0.63, 0.055, 0.6], [0, 0.52, -0.01], mats.secondary, false);
}

/**
 * Membangun kepala kubus chibi voxel menghadap +z lengkap dengan mata kotak, blush, kacamata, dan rambut bertingkat.
 */
function buildHeadGroup(hash: number, mats: AvatarMaterials): THREE.Group {
  const head = new THREE.Group();
  head.position.set(0, 1.02, 0);

  // Membuat kubus kepala utama dominan ala karakter chibi voxel
  addVoxelBox(head, [0.56, 0.52, 0.52], [0, 0.26, 0], mats.skin);

  for (const side of [-1, 1]) {
    addVoxelBox(head, [0.05, 0.11, 0.09], [side * 0.295, 0.23, -0.02], mats.skin, false);
    addVoxelBox(head, [0.068, 0.092, 0.024], [side * 0.135, 0.25, 0.262], mats.eye, false);

    if (mats.blush) {
      addVoxelBox(head, [0.072, 0.036, 0.018], [side * 0.19, 0.175, 0.261], mats.blush, false);
    }

    if (mats.glassesFrame && mats.glassesLens) {
      addVoxelBox(head, [0.155, 0.125, 0.028], [side * 0.135, 0.25, 0.276], mats.glassesFrame, false);
      addVoxelBox(head, [0.11, 0.085, 0.032], [side * 0.135, 0.25, 0.278], mats.glassesLens, false);
    }
  }

  if (mats.glassesFrame) {
    addVoxelBox(head, [0.08, 0.03, 0.028], [0, 0.265, 0.276], mats.glassesFrame, false);
  }

  buildVoxelHeadgear(head, hash, mats);
  return head;
}

/**
 * Mengambil material properti genggam statis bersama untuk avatar permanen atau material independen untuk avatar sementara.
 */
function resolvePropMaterial(
  isEphemeral: boolean,
  params: { color: number; roughness: number; metalness?: number },
): THREE.MeshStandardMaterial {
  if (isEphemeral) {
    return new THREE.MeshStandardMaterial({
      color: params.color,
      roughness: params.roughness,
      metalness: params.metalness ?? 0,
    });
  }
  return getSharedStandardMaterial(params);
}

/**
 * Membuat grup mesh cangkir keramik berisi minuman kopi untuk aktivitas minum kopi dan pantry.
 */
function createCeramicCupProp(isEphemeral: boolean): THREE.Group {
  const cupGroup = new THREE.Group();
  const cupMat = resolvePropMaterial(isEphemeral, { color: 0xf8fafc, roughness: 0.35 });
  const coffeeMat = resolvePropMaterial(isEphemeral, { color: 0x451a03, roughness: 0.5 });

  const cup = new THREE.Mesh(getSharedCylinderGeometry(0.052, 0.042, 0.1, 10), cupMat);
  const liquid = new THREE.Mesh(getSharedCylinderGeometry(0.046, 0.046, 0.012, 10), coffeeMat);
  liquid.position.y = 0.045;
  cupGroup.add(cup, liquid);
  cupGroup.position.set(0, 0.01, 0.04);
  cupGroup.rotation.x = Math.PI / 2;
  return cupGroup;
}

/**
 * Memasang ulang properti genggam pada ujung lengan bawah sesuai aktivitas avatar serta menjaga opacity ephemeral dan layering blueprint.
 */
export function syncActivityProp(
  rig: AvatarRig,
  activity: AvatarActivity,
  blueprintModeEnabled = false,
): void {
  if (rig.propActivity === activity) {
    return;
  }

  clearGroup(rig.leftHandPropGroup);
  clearGroup(rig.rightHandPropGroup);
  rig.propActivity = activity;

  if (activity === "working_standing" || activity === "visiting_rack") {
    const tabletGroup = new THREE.Group();
    const tabletBody = new THREE.Mesh(
      getSharedBoxGeometry(0.24, 0.022, 0.18),
      resolvePropMaterial(rig.isEphemeral, { color: 0x0f172a, roughness: 0.4 }),
    );
    const tabletScreen = new THREE.Mesh(
      getSharedBoxGeometry(0.21, 0.008, 0.15),
      resolvePropMaterial(rig.isEphemeral, { color: 0x38bdf8, roughness: 0.3 }),
    );
    tabletScreen.position.y = 0.012;
    tabletGroup.add(tabletBody, tabletScreen);
    tabletGroup.position.set(0.14, 0.02, 0.06);
    tabletGroup.rotation.x = 0.28;
    rig.leftHandPropGroup.add(tabletGroup);
  } else if (activity === "drinking_coffee" || activity === "using_pantry") {
    rig.rightHandPropGroup.add(createCeramicCupProp(rig.isEphemeral));
  } else if (activity === "eating") {
    const utensilMat = resolvePropMaterial(rig.isEphemeral, {
      color: 0xcbd5e1,
      metalness: 0.7,
      roughness: 0.25,
    });

    const fork = new THREE.Mesh(getSharedBoxGeometry(0.018, 0.012, 0.16), utensilMat);
    fork.position.set(0, 0, 0.06);
    rig.leftHandPropGroup.add(fork);

    const spoonGroup = new THREE.Group();
    const spoonHandle = new THREE.Mesh(getSharedBoxGeometry(0.016, 0.01, 0.13), utensilMat);
    const spoonBowl = new THREE.Mesh(getSharedSphereGeometry(0.024, 8, 6), utensilMat);
    spoonBowl.scale.set(0.9, 0.4, 1.3);
    spoonBowl.position.z = 0.075;
    spoonGroup.add(spoonHandle, spoonBowl);
    spoonGroup.position.set(0, 0, 0.05);
    rig.rightHandPropGroup.add(spoonGroup);
  } else if (activity === "reading_book") {
    const bookGroup = new THREE.Group();
    const coverMat = resolvePropMaterial(rig.isEphemeral, { color: 0x1d4ed8, roughness: 0.7 });
    const pageMat = resolvePropMaterial(rig.isEphemeral, { color: 0xfefce8, roughness: 0.9 });
    const pageGeom = getSharedBoxGeometry(0.16, 0.024, 0.22);

    const leftPage = new THREE.Mesh(pageGeom, pageMat);
    leftPage.position.set(-0.08, 0.008, 0);
    leftPage.rotation.z = 0.24;

    const rightPage = new THREE.Mesh(pageGeom, pageMat);
    rightPage.position.set(0.08, 0.008, 0);
    rightPage.rotation.z = -0.24;

    const spine = new THREE.Mesh(getSharedBoxGeometry(0.34, 0.018, 0.23), coverMat);
    spine.position.y = -0.012;

    bookGroup.add(leftPage, rightPage, spine);
    bookGroup.position.set(0.24, 0.02, 0.06);
    bookGroup.rotation.x = 0.35;
    rig.leftHandPropGroup.add(bookGroup);
  } else if (activity === "playing_game") {
    const padGroup = new THREE.Group();
    const bodyMat = resolvePropMaterial(rig.isEphemeral, { color: 0x0f172a, roughness: 0.42 });
    const accentMat = resolvePropMaterial(rig.isEphemeral, { color: 0x38bdf8, roughness: 0.4 });
    const gripGeom = getSharedBoxGeometry(0.06, 0.045, 0.08);

    const padBody = new THREE.Mesh(getSharedBoxGeometry(0.24, 0.048, 0.11), bodyMat);
    const leftGrip = new THREE.Mesh(gripGeom, bodyMat);
    leftGrip.position.set(-0.095, -0.01, -0.045);
    const rightGrip = new THREE.Mesh(gripGeom, bodyMat);
    rightGrip.position.set(0.095, -0.01, -0.045);
    const btn = new THREE.Mesh(getSharedBoxGeometry(0.04, 0.012, 0.04), accentMat);
    btn.position.set(0.06, 0.026, 0.01);

    padGroup.add(padBody, leftGrip, rightGrip, btn);
    padGroup.position.set(-0.24, 0.01, 0.05);
    padGroup.rotation.x = 0.2;
    rig.rightHandPropGroup.add(padGroup);
  }

  // Menjaga transparansi subagent sementara pada seluruh cabang aktivitas sebelum layering Mode Blueprint diterapkan
  if (rig.isEphemeral) {
    const ratio = rig.isFadingOut ? Math.max(0, rig.fadeRemaining / EPHEMERAL_FADE_OUT_SECONDS) : 1;
    applyRigOpacity(rig, EPHEMERAL_BASE_OPACITY * ratio, ratio);
  }
  applyRigBlueprintLayering(rig.root, blueprintModeEnabled);
}

/**
 * Mengatur visibilitas wadah properti pada kedua tangan avatar saat transisi berjalan maupun saat tiba di tujuan.
 */
export function setHandPropsVisible(rig: AvatarRig, visible: boolean): void {
  rig.leftHandPropGroup.visible = visible;
  rig.rightHandPropGroup.visible = visible;
}

/**
 * Membangun satu avatar 3D prosedural berartikulasi lengkap beserta badge kepala 2 baris dan indikator status.
 */
export function buildAvatarRig(
  agent: OfficeAgentInput,
  activity: AvatarActivity,
  slot: SceneSlot,
  strollPointIndex: number,
  visitingTargetId: string | null,
  pendingFeedbackActive: boolean,
  loungeSlotKey: string | null,
  nextLoungeSwitchAt: number,
  options: {
    isEphemeral?: boolean;
    homeActivity?: AvatarActivity;
    homeSlot?: SceneSlot;
    rackVisitFolder?: string | null;
    cooldownMap?: Map<string, number>;
    locale?: Locale;
  } = {},
): AvatarRig {
  const isEphemeral = options.isEphemeral ?? false;
  const locale = options.locale ?? DEFAULT_LOCALE;
  const hash = hashString(agent.id);
  const mats = createAvatarMaterials(hash, agent.tier);
  const displayName = resolveAvatarDisplayName(agent);

  const root = tagBlueprintObject(new THREE.Group(), { key: "avatar", name: displayName });
  if (isEphemeral) {
    root.userData.ephemeralId = agent.id;
  } else {
    root.userData.agentId = agent.id;
  }
  root.position.set(slot.x, slot.y, slot.z);
  root.rotation.y = slot.rotationY;

  const bodyPivot = new THREE.Group();
  bodyPivot.scale.setScalar(AVATAR_BODY_SCALE);
  root.add(bodyPivot);

  const leftLegBuilt = buildLegSegment(-0.105, mats);
  const rightLegBuilt = buildLegSegment(0.105, mats);
  bodyPivot.add(leftLegBuilt.leg, rightLegBuilt.leg);

  buildTorsoDetails(bodyPivot, hash, mats);

  const leftArmBuilt = buildArmSegment(-0.265, hash, mats);
  const rightArmBuilt = buildArmSegment(0.265, hash, mats);
  bodyPivot.add(leftArmBuilt.arm, rightArmBuilt.arm);

  const head = buildHeadGroup(hash, mats);
  bodyPivot.add(head);

  // Membuat badge kepala 2 baris dengan skala proporsional 0.75x
  const rackVisitFolder = options.rackVisitFolder ?? null;
  const initialSubtitle = resolveBadgeSubtitle(
    agent,
    activity,
    rackVisitFolder,
    false,
    loungeSlotKey,
    locale,
  );
  const healthKey = agent.healthState ?? "normal";
  const labelTexture = createAvatarBadgeTexture(
    displayName,
    agent.status,
    agent.healthState,
    initialSubtitle,
  );
  const labelSprite = new THREE.Sprite(
    new THREE.SpriteMaterial({ map: labelTexture, transparent: true }),
  );
  labelSprite.position.set(0, LABEL_SPRITE_Y, 0);
  labelSprite.scale.set(LABEL_SCALE_X, LABEL_SCALE_Y, 1);
  root.add(labelSprite);

  // Membuat ikon amplop 3D kecil melayang di samping kepala saat ada pesan belum terkirim
  const envelopeGroup = createEnvelopeIndicator();
  envelopeGroup.visible = !isEphemeral && (agent.undeliveredCount ?? 0) > 0;
  root.add(envelopeGroup);

  // Membuat badge menunggu feedback khusus di atas coordinator-agent
  let feedbackBadgeSprite: THREE.Sprite | null = null;
  if (!isEphemeral && agent.id === "coordinator-agent") {
    feedbackBadgeSprite = createFeedbackBadgeSprite(locale);
    feedbackBadgeSprite.visible = pendingFeedbackActive;
    root.add(feedbackBadgeSprite);
  }

  const cachedPoints: { x: number; z: number }[] = [];
  const rig: AvatarRig = {
    agent,
    materials: mats,
    root,
    bodyPivot,
    head,
    leftArm: leftArmBuilt.arm,
    rightArm: rightArmBuilt.arm,
    leftElbow: leftArmBuilt.elbow,
    rightElbow: rightArmBuilt.elbow,
    leftHand: leftArmBuilt.hand,
    rightHand: rightArmBuilt.hand,
    leftLeg: leftLegBuilt.leg,
    rightLeg: rightLegBuilt.leg,
    leftKnee: leftLegBuilt.knee,
    rightKnee: rightLegBuilt.knee,
    leftHandPropGroup: leftArmBuilt.handPropGroup,
    rightHandPropGroup: rightArmBuilt.handPropGroup,
    propActivity: null,
    labelSprite,
    labelKey: `${locale}|${agent.status}|${healthKey}|${displayName}|${initialSubtitle}`,
    envelopeGroup,
    feedbackBadgeSprite,
    visitingTargetId,
    pendingIdleSince: null,
    rackVisitFolder,
    rackVisitArrived: false,
    rackVisitUntil: 0,
    rackVisitCooldownMap: options.cooldownMap ?? new Map<string, number>(),
    homeActivity: options.homeActivity ?? activity,
    homeSlot: options.homeSlot ? { ...options.homeSlot } : { ...slot },
    isEphemeral,
    isFadingOut: false,
    fadeRemaining: EPHEMERAL_FADE_OUT_SECONDS,
    activity,
    loungeSlotKey,
    nextLoungeSwitchAt,
    loungeRotationStep: 0,
    targetSlot: { ...slot },
    waypoints: [],
    stuckTimer: 0,
    lastWaypointDist: Number.POSITIVE_INFINITY,
    isTransitioning: false,
    phaseOffset: (hash % 100) * 0.1,
    strollPointIndex,
    strollPauseUntil: 0,
    deskMouseState: { offsetX: 0, offsetZ: 0, clickDepth: 0 },
    routeCache: {
      points: cachedPoints,
      route: {
        agentId: agent.id,
        agentName: agent.nickname ?? agent.name,
        kind: "transition",
        points: cachedPoints,
      },
    },
    wasWorkingAtDesk: false,
    lastWorkingDeskKind: undefined,
    lastWorkingDeskStatus: undefined,
    lastWorkingDeskHealth: undefined,
  };

  syncActivityProp(rig, activity);
  applyBasePosture(rig);
  if (isEphemeral) {
    applyRigOpacity(rig, EPHEMERAL_BASE_OPACITY);
  }
  return rig;
}
