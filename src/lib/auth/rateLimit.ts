import { isIP } from "node:net";

const MAX_LOGIN_ATTEMPTS = 5;
export const MAX_IP_LOGIN_ATTEMPTS = 25;
const LOGIN_WINDOW_MS = 60_000;
const MAX_RATE_LIMIT_ENTRIES = 1024;
const MAX_SCRYPT_CONCURRENCY_PER_KEY = 1;
const MAX_SCRYPT_CONCURRENCY_GLOBAL = 4;
const CONCURRENCY_RETRY_AFTER_SECONDS = 1;

interface RateLimitEntry {
  failures: number;
  resetAtMs: number;
  maxAttempts: number;
}

/**
 * Mendefinisikan status hasil evaluasi pembatasan percobaan login.
 */
export interface RateLimitStatus {
  allowed: boolean;
  retryAfterSeconds: number;
}

const attemptStore = new Map<string, RateLimitEntry>();
const inFlightScryptKeys = new Map<string, number>();
let globalInFlightScryptCount = 0;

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
 * Mencari kunci entri non-lockout terlama pada peta pembatasan untuk digusur terlebih dahulu saat kapasitas penuh.
 */
function findOldestNonLockoutKey(): string | null {
  for (const [key, entry] of attemptStore.entries()) {
    if (entry.failures < entry.maxAttempts) return key;
  }
  return null;
}

/**
 * Menggusur entri non-lockout terlama, atau entri lockout terlama apabila seluruh entri berstatus lockout.
 */
function evictOldestEntry(): void {
  const nonLockoutKey = findOldestNonLockoutKey();
  if (nonLockoutKey !== null) {
    attemptStore.delete(nonLockoutKey);
    return;
  }
  const oldestKey = attemptStore.keys().next().value;
  if (oldestKey !== undefined) {
    attemptStore.delete(oldestKey);
  }
}

/**
 * Mengelola kapasitas peta pembatasan dengan eviksi terkendali agar klien sah baru tetap dapat dilayani.
 */
function enforceMaxMapSize(): void {
  while (attemptStore.size >= MAX_RATE_LIMIT_ENTRIES) {
    const sizeBefore = attemptStore.size;
    evictOldestEntry();
    if (attemptStore.size >= sizeBefore) break;
  }
}

/**
 * Menyimpan atau memperbarui urutan entri pembatasan laju pada peta memori.
 */
function writeAttemptEntry(
  clientKey: string,
  failures: number,
  resetAtMs: number,
  maxAttempts: number,
): void {
  attemptStore.delete(clientKey);
  attemptStore.set(clientKey, { failures, resetAtMs, maxAttempts });
}

/**
 * Menghitung sisa waktu tunggu pembatasan laju dalam satuan detik minimal satu detik.
 */
function calculateRetryAfterSeconds(resetAtMs: number, nowMs: number): number {
  return Math.max(1, Math.ceil((resetAtMs - nowMs) / 1000));
}

/**
 * Membentuk kunci bucket pembatasan laju berbasis pengenal IP klien.
 */
export function buildIpRateLimitKey(clientIp: string): string {
  return `ip:${clientIp}`;
}

/**
 * Membentuk kunci bucket pembatasan laju berbasis kombinasi pengenal IP klien dan username ternormalisasi.
 */
export function buildUserRateLimitKey(clientIp: string, username: string): string {
  return `bucket:${clientIp}:${username.trim().toLowerCase()}`;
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
export function checkLoginRateLimit(
  clientKey: string,
  nowMs: number = Date.now(),
  maxAttempts: number = MAX_LOGIN_ATTEMPTS,
): RateLimitStatus {
  pruneExpiredEntries(nowMs);
  const existing = attemptStore.get(clientKey);
  if (!existing) {
    return { allowed: true, retryAfterSeconds: 0 };
  }

  if (existing.failures >= maxAttempts && nowMs < existing.resetAtMs) {
    return { allowed: false, retryAfterSeconds: calculateRetryAfterSeconds(existing.resetAtMs, nowMs) };
  }

  return { allowed: true, retryAfterSeconds: 0 };
}

/**
 * Memeriksa batas sekaligus mereservasikan satu slot percobaan login secara sinkron sebelum operasi asinkron scrypt.
 */
export function reserveLoginAttempt(
  clientKey: string,
  nowMs: number = Date.now(),
  maxAttempts: number = MAX_LOGIN_ATTEMPTS,
): RateLimitStatus {
  pruneExpiredEntries(nowMs);
  const existing = attemptStore.get(clientKey);

  if (!existing || nowMs >= existing.resetAtMs) {
    enforceMaxMapSize();
    writeAttemptEntry(clientKey, 1, nowMs + LOGIN_WINDOW_MS, maxAttempts);
    return { allowed: true, retryAfterSeconds: 0 };
  }

  if (existing.failures >= maxAttempts) {
    return { allowed: false, retryAfterSeconds: calculateRetryAfterSeconds(existing.resetAtMs, nowMs) };
  }

  writeAttemptEntry(clientKey, existing.failures + 1, existing.resetAtMs, maxAttempts);
  return { allowed: true, retryAfterSeconds: 0 };
}

/**
 * Mencatat satu percobaan login gagal ke penyimpanan memori sementara dengan eviksi terkendali saat kapasitas penuh.
 */
export function recordLoginFailure(
  clientKey: string,
  nowMs: number = Date.now(),
  maxAttempts: number = MAX_LOGIN_ATTEMPTS,
): RateLimitStatus {
  pruneExpiredEntries(nowMs);
  const existing = attemptStore.get(clientKey);

  if (!existing || nowMs >= existing.resetAtMs) {
    enforceMaxMapSize();
    writeAttemptEntry(clientKey, 1, nowMs + LOGIN_WINDOW_MS, maxAttempts);
    return { allowed: true, retryAfterSeconds: 0 };
  }

  const nextFailures = existing.failures + 1;
  writeAttemptEntry(clientKey, nextFailures, existing.resetAtMs, maxAttempts);

  if (nextFailures >= maxAttempts) {
    return { allowed: false, retryAfterSeconds: calculateRetryAfterSeconds(existing.resetAtMs, nowMs) };
  }

  return { allowed: true, retryAfterSeconds: 0 };
}

/**
 * Menghapus catatan kegagalan login milik klien setelah autentikasi berhasil.
 */
export function resetLoginRateLimit(clientKey: string): void {
  attemptStore.delete(clientKey);
}

/**
 * Mencoba mengambil slot konkurensi scrypt per kunci bucket dan secara global sebelum verifikasi kata sandi.
 */
export function tryAcquireScryptSlot(bucketKey: string): RateLimitStatus {
  const keyCount = inFlightScryptKeys.get(bucketKey) ?? 0;
  if (
    keyCount >= MAX_SCRYPT_CONCURRENCY_PER_KEY ||
    globalInFlightScryptCount >= MAX_SCRYPT_CONCURRENCY_GLOBAL
  ) {
    return { allowed: false, retryAfterSeconds: CONCURRENCY_RETRY_AFTER_SECONDS };
  }

  inFlightScryptKeys.set(bucketKey, keyCount + 1);
  globalInFlightScryptCount += 1;
  return { allowed: true, retryAfterSeconds: 0 };
}

/**
 * Melepas slot konkurensi scrypt per kunci bucket dan secara global setelah verifikasi kata sandi selesai.
 */
export function releaseScryptSlot(bucketKey: string): void {
  const keyCount = inFlightScryptKeys.get(bucketKey) ?? 0;
  if (keyCount > 1) {
    inFlightScryptKeys.set(bucketKey, keyCount - 1);
  } else if (keyCount === 1) {
    inFlightScryptKeys.delete(bucketKey);
  }
  if (globalInFlightScryptCount > 0) {
    globalInFlightScryptCount -= 1;
  }
}
