import { realpath, stat } from "node:fs/promises";
import path from "node:path";

const DEFAULT_WORKSPACE_PATH = "/host/workspace";
const DEFAULT_RUNTIME_PATH = "/host/antigravity-cli";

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
