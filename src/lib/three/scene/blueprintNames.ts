import type * as THREE from "three";
import { DEFAULT_LOCALE, formatTemplate, getDictionary, type Locale } from "@/lib/i18n";
import type { OfficeAgentTier } from "@/lib/three/types";

/**
 * Mendefinisikan kunci objek 3D statis yang dapat diinspeksi pada Mode Blueprint.
 */
export type StaticBlueprintObjectKey =
  | "undeliveredMessageIndicator"
  | "feedbackBadge"
  | "workstationMonitor"
  | "deskKeyboard"
  | "deskMouseSet"
  | "deskNameplate"
  | "indoorPlant"
  | "outdoorTree"
  | "decorativeBush"
  | "gardenLamp"
  | "loungeWallTv"
  | "workingWallLedMonitor"
  | "loungePantry"
  | "loungeSofa"
  | "loungeCoffeeTable"
  | "coffeeMug"
  | "loungeBookshelf"
  | "loungeReadingChair"
  | "gameTvCabinet"
  | "gameConsole"
  | "loungeGameTv"
  | "gameBeanbag"
  | "loungeDiningTable"
  | "loungeDiningChair"
  | "diningPlate";

/**
 * Mendefinisikan metadata terstruktur nama objek 3D untuk pemetaan label multi-bahasa tanpa membangun ulang mesh.
 */
export type BlueprintObjectMeta =
  | { key: StaticBlueprintObjectKey }
  | { key: "avatar"; name: string }
  | { key: "serverRack"; name: string }
  | { key: "workstation"; tier: OfficeAgentTier; agentId: string }
  | { key: "specialtyDeskProps"; agentId: string };

/**
 * Memformat metadata objek 3D menjadi label tampilan sesuai kode bahasa yang aktif.
 */
export function formatBlueprintObjectMeta(
  meta: BlueprintObjectMeta,
  locale: Locale = DEFAULT_LOCALE,
): string {
  const objects = getDictionary(locale).scene3d.objects;
  if (meta.key === "avatar") {
    return formatTemplate(objects.avatarTemplate, { name: meta.name });
  }
  if (meta.key === "serverRack") {
    return formatTemplate(objects.serverRackTemplate, { name: meta.name });
  }
  if (meta.key === "workstation") {
    return formatTemplate(objects.workstationTemplate, {
      tier: objects.tiers[meta.tier],
      agentId: meta.agentId,
    });
  }
  if (meta.key === "specialtyDeskProps") {
    return formatTemplate(objects.specialtyDeskPropsTemplate, { agentId: meta.agentId });
  }
  return objects[meta.key];
}

/**
 * Menyematkan metadata i18n dan nama objek default berbahasa Inggris pada sebuah Object3D Three.js.
 */
export function tagBlueprintObject<T extends THREE.Object3D>(
  object: T,
  meta: BlueprintObjectMeta,
): T {
  object.userData.blueprintObject = meta;
  object.name = formatBlueprintObjectMeta(meta, DEFAULT_LOCALE);
  return object;
}

/**
 * Memeriksa apakah nilai yang tersimpan pada userData merupakan metadata objek Blueprint yang valid.
 */
export function isBlueprintObjectMeta(value: unknown): value is BlueprintObjectMeta {
  return Boolean(value && typeof value === "object" && "key" in value);
}
