import { isValidPasswordHashFormat } from "./passwordFormat";

/**
 * Menyimpan nama cookie sesi HTTP-only yang digunakan untuk menyimpan token autentikasi dashboard.
 */
export const AUTH_COOKIE_NAME = "agy_session";

/**
 * Menyimpan masa berlaku default token sesi autentikasi dalam satuan detik (12 jam).
 */
export const AUTH_SESSION_TTL_SECONDS = 43200;

/**
 * Menyimpan panjang minimum karakter AUTH_SECRET yang diperlukan agar konfigurasi autentikasi dinyatakan siap.
 */
const MIN_AUTH_SECRET_LENGTH = 32;

/**
 * Mendefinisikan kontrak konfigurasi autentikasi yang dibaca dari variabel lingkungan server.
 */
export interface AuthConfig {
  enabled: boolean;
  username: string;
  passwordHash: string;
  secret: string;
  ttlSeconds: number;
  isConfigured: boolean;
}

/**
 * Memeriksa apakah mekanisme autentikasi dashboard aktif berdasarkan variabel lingkungan AUTH_ENABLED.
 */
export function isAuthEnabled(): boolean {
  const raw = process.env.AUTH_ENABLED?.trim().toLowerCase();
  return raw !== "false";
}

/**
 * Mengambil durasi TTL sesi yang valid dalam satuan detik dengan fallback ke nilai default 43200 detik.
 */
function resolveSessionTtlSeconds(): number {
  const raw = process.env.AUTH_SESSION_TTL_SECONDS?.trim();
  if (!raw || !/^\d+$/.test(raw)) return AUTH_SESSION_TTL_SECONDS;
  const parsed = Number.parseInt(raw, 10);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : AUTH_SESSION_TTL_SECONDS;
}

/**
 * Membaca seluruh konfigurasi autentikasi server dengan menerapkan status fail-closed ketika kredensial wajib belum lengkap.
 */
export function getAuthConfig(): AuthConfig {
  const enabled = isAuthEnabled();
  const username = process.env.AUTH_USERNAME?.trim() || "admin";
  const passwordHash = process.env.AUTH_PASSWORD_HASH?.trim() ?? "";
  const secret = process.env.AUTH_SECRET?.trim() ?? "";
  const ttlSeconds = resolveSessionTtlSeconds();
  const isConfigured =
    !enabled ||
    (username.length > 0 &&
      isValidPasswordHashFormat(passwordHash) &&
      secret.length >= MIN_AUTH_SECRET_LENGTH);

  return {
    enabled,
    username,
    passwordHash,
    secret,
    ttlSeconds,
    isConfigured,
  };
}
