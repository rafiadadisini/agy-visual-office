import { realpath, stat } from "node:fs/promises";
import path from "node:path";

const DEFAULT_WORKSPACE_PATH = "/host/newagy-studio";
const DEFAULT_RUNTIME_PATH = "/host/antigravity-cli";

const wibDateFormatter = new Intl.DateTimeFormat("sv-SE", {
  timeZone: "Asia/Jakarta",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hour12: false,
});

/**
 * Mengembalikan path mount root workspace dari variabel lingkungan atau nilai default kontainer.
 */
export function getWorkspaceMountPath(): string {
  return process.env.WORKSPACE_MOUNT_PATH?.trim() || DEFAULT_WORKSPACE_PATH;
}

/**
 * Mengembalikan path mount runtime Antigravity dari variabel lingkungan atau nilai default kontainer.
 */
export function getRuntimeMountPath(): string {
  return process.env.RUNTIME_MOUNT_PATH?.trim() || DEFAULT_RUNTIME_PATH;
}

/**
 * Memformat objek tanggal, string ISO, atau epoch milidetik menjadi string Waktu Indonesia Barat (WIB).
 */
export function formatWibTimestamp(value: Date | string | number): string {
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? "-" : `${wibDateFormatter.format(date)} WIB`;
}

/**
 * Mengonversi nilai tanggal menjadi string ISO-8601 UTC yang valid atau null jika tidak valid.
 */
export function toIsoTimestamp(value: Date | string | number): string | null {
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

/**
 * Memeriksa apakah path yang diberikan tersedia dan merupakan sebuah direktori yang dapat diakses.
 */
export async function directoryExists(targetPath: string): Promise<boolean> {
  try {
    const info = await stat(targetPath);
    return info.isDirectory();
  } catch {
    return false;
  }
}

/**
 * Memvalidasi bahwa path target hasil resolusi realpath tetap berada di dalam batas direktori root.
 */
export async function isRealPathInsideRoot(rootPath: string, targetPath: string): Promise<boolean> {
  const [realRoot, realTarget] = await Promise.all([
    realpath(rootPath).catch(() => null),
    realpath(targetPath).catch(() => null),
  ]);
  if (!realRoot || !realTarget) return false;
  return realTarget === realRoot || realTarget.startsWith(realRoot + path.sep);
}
