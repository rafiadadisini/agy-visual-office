import * as THREE from "three";

/**
 * Menetapkan durasi perpindahan target tur kamera otomatis per agent dalam detik.
 */
export const TOUR_INTERVAL_SECONDS = 15;

/**
 * Menetapkan batas maksimum rasio piksel renderer demi menjaga efisiensi performa WebGL.
 */
export const MAX_PIXEL_RATIO = 1;

/**
 * Menetapkan batas jarak perpindahan pointer maksimum (piksel) agar klik dianggap bukan drag OrbitControls.
 */
export const MAX_CLICK_DRAG_PX = 5;

/**
 * Menetapkan kecepatan damping eksponensial per detik untuk pelacakan posisi kamera.
 */
export const CAMERA_FOLLOW_DAMPING = 3.8;

/**
 * Menetapkan kecepatan damping eksponensial per detik untuk transisi titik fokus kamera.
 */
export const CAMERA_FOCUS_DAMPING = 5.0;

/**
 * Menetapkan sumbu atas dunia Three.js sebagai acuan perhitungan vektor kanan kamera.
 */
export const WORLD_UP = new THREE.Vector3(0, 1, 0);

/**
 * Menetapkan offset kamera pelacakan avatar pada sudut elevasi 28 derajat dari bidang lantai dengan jarak 9,21 unit.
 */
export const DEFAULT_FOLLOW_OFFSET = new THREE.Vector3(0, 4.323, 8.131);

/**
 * Mendefinisikan tipe tombol keyboard navigasi horizontal kamera pada bidang XZ.
 */
export type MoveKey = "w" | "a" | "s" | "d";

/**
 * Menyediakan daftar nama grup wadah generik yang diabaikan saat menelusuri nama objek blueprint.
 */
export const IGNORED_OBJECT_NAMES = new Set([
  "",
  "Scene",
  "Area",
  "Landscape",
  "Properti",
  "Dekorasi",
  "Avatar",
  "WorkingFurniture",
  "LoungeFurniture",
  "DynamicServerRacks",
  "BlueprintSystem",
  "BlueprintGridPlane",
  "BlueprintHighlight",
  "BlueprintHighlightBorder",
  "BlueprintAgentRoutes",
  "BlueprintRouteStatic",
  "BlueprintRouteDynamic",
]);

/**
 * Memetakan tombol keyboard menjadi arah gerak WASD yang valid atau null apabila bukan tombol navigasi.
 */
export function toMoveKey(key: string): MoveKey | null {
  const lower = key.toLowerCase();
  return lower === "w" || lower === "a" || lower === "s" || lower === "d" ? lower : null;
}

/**
 * Memeriksa apakah target peristiwa keyboard berasal dari elemen input yang dapat disunting pengguna.
 */
export function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) {
    return false;
  }
  const tag = target.tagName;
  return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || target.isContentEditable;
}
