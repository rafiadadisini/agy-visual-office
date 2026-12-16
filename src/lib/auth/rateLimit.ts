import { isIP } from "node:net";

const MAX_LOGIN_ATTEMPTS = 5;
const LOGIN_WINDOW_MS = 60_000;
const MAX_RATE_LIMIT_ENTRIES = 1024;

interface RateLimitEntry {
  failures: number;
  resetAtMs: number;
}

/**
 * Mendefinisikan status hasil evaluasi pembatasan percobaan login.
 */
export interface RateLimitStatus {
  allowed: boolean;
  retryAfterSeconds: number;
}

const attemptStore = new Map<string, RateLimitEntry>();

/**
 * Menghapus entri pembatasan yang sudah melewati jendela waktu untuk menjaga penggunaan memori tetap terkendali.
 */
function pruneExpiredEntries(nowMs: number): void {
  for (const [key, entry] of attemptStore.entries()) {
    if (nowMs >= entry.resetAtMs) {
      attemptStore.delete(key);
    }
  }
}

/**
 * Memvalidasi apakah string alamat IP memiliki format IPv4 atau IPv6 yang sah.
 */
function isValidIpAddress(value: string): boolean {
  return value.length > 0 && isIP(value) !== 0;
}

/**
 * Mencari kunci entri non-lockout terlama pada peta pembatasan untuk digusur saat kapasitas penuh.
 */
function findOldestNonLockoutKey(): string | null {
  for (const [key, entry] of attemptStore.entries()) {
    if (entry.failures < MAX_LOGIN_ATTEMPTS) return key;
  }
  return null;
}

/**
 * Mengembalikan durasi tunggu aman dalam detik apabila seluruh entri peta pembatasan sedang berstatus lockout.
 */
function getLockoutFallbackRetrySeconds(nowMs: number): number {
  const oldestEntry = attemptStore.values().next().value;
  return oldestEntry
    ? Math.max(1, Math.ceil((oldestEntry.resetAtMs - nowMs) / 1000))
    : Math.ceil(LOGIN_WINDOW_MS / 1000);
}

/**
 * Mengelola kapasitas peta pembatasan dengan menggusur entri non-lockout terlama dan menolak penambahan jika seluruh entri berstatus lockout.
 */
function enforceMaxMapSize(): boolean {
  while (attemptStore.size >= MAX_RATE_LIMIT_ENTRIES) {
    const evictableKey = findOldestNonLockoutKey();
    if (evictableKey === null) return false;
    attemptStore.delete(evictableKey);
  }
  return true;
}

/**
 * Mengambil pengenal alamat klien yang tervalidasi untuk kunci pembatasan laju login dengan dukungan mode TRUST_PROXY.
 */
export function getClientIdentifier(request: Request): string {
  if (process.env.TRUST_PROXY !== "true") {
    return "direct";
  }

  const forwardedFor = request.headers.get("x-forwarded-for");
  if (forwardedFor) {
    const validIps = forwardedFor
      .split(",")
      .map((ip) => ip.trim())
      .filter(isValidIpAddress);
    const rightmostIp = validIps[validIps.length - 1];
    if (rightmostIp) return rightmostIp;
  }

  const realIp = request.headers.get("x-real-ip")?.trim() ?? "";
  return isValidIpAddress(realIp) ? realIp : "unknown";
}

/**
 * Memeriksa apakah klien saat ini masih diizinkan mencoba login atau sedang dalam masa tunggu rate limit.
 */
export function checkLoginRateLimit(clientKey: string, nowMs: number = Date.now()): RateLimitStatus {
  pruneExpiredEntries(nowMs);
  const existing = attemptStore.get(clientKey);
  if (!existing) {
    return { allowed: true, retryAfterSeconds: 0 };
  }

  if (existing.failures >= MAX_LOGIN_ATTEMPTS && nowMs < existing.resetAtMs) {
    const retryAfterSeconds = Math.max(1, Math.ceil((existing.resetAtMs - nowMs) / 1000));
    return { allowed: false, retryAfterSeconds };
  }

  return { allowed: true, retryAfterSeconds: 0 };
}

/**
 * Mencatat satu percobaan login gagal ke penyimpanan memori sementara dan menolak entri baru ketika peta dipenuhi lockout aktif.
 */
export function recordLoginFailure(clientKey: string, nowMs: number = Date.now()): RateLimitStatus {
  pruneExpiredEntries(nowMs);
  const existing = attemptStore.get(clientKey);

  if (!existing || nowMs >= existing.resetAtMs) {
    if (!enforceMaxMapSize()) {
      return { allowed: false, retryAfterSeconds: getLockoutFallbackRetrySeconds(nowMs) };
    }
    attemptStore.set(clientKey, {
      failures: 1,
      resetAtMs: nowMs + LOGIN_WINDOW_MS,
    });
    return { allowed: true, retryAfterSeconds: 0 };
  }

  const nextFailures = existing.failures + 1;
  attemptStore.delete(clientKey);
  attemptStore.set(clientKey, {
    failures: nextFailures,
    resetAtMs: existing.resetAtMs,
  });

  if (nextFailures >= MAX_LOGIN_ATTEMPTS) {
    const retryAfterSeconds = Math.max(1, Math.ceil((existing.resetAtMs - nowMs) / 1000));
    return { allowed: false, retryAfterSeconds };
  }

  return { allowed: true, retryAfterSeconds: 0 };
}

/**
 * Menghapus catatan kegagalan login milik klien setelah autentikasi berhasil.
 */
export function resetLoginRateLimit(clientKey: string): void {
  attemptStore.delete(clientKey);
}
