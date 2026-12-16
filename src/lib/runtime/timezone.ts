const MAX_FORMATTER_CACHE = 32;
const formatterCache = new Map<string, Intl.DateTimeFormat>();

/**
 * Mengambil atau membuat instans Intl.DateTimeFormat dengan cache memori terbatas agar pemformatan berulang tetap ringan.
 */
function getCachedFormatter(
  cacheKey: string,
  locale: string,
  options: Intl.DateTimeFormatOptions,
): Intl.DateTimeFormat {
  const existing = formatterCache.get(cacheKey);
  if (existing) return existing;

  const created = new Intl.DateTimeFormat(locale, options);
  if (formatterCache.size >= MAX_FORMATTER_CACHE) {
    const oldestKey = formatterCache.keys().next().value;
    if (oldestKey !== undefined) {
      formatterCache.delete(oldestKey);
    }
  }
  formatterCache.set(cacheKey, created);
  return created;
}

/**
 * Mengonversi nilai tanggal mentah menjadi objek Date valid atau mengembalikan null apabila kosong atau tidak valid.
 */
function parseDateValue(value: Date | string | number | null | undefined): Date | null {
  if (value === null || value === undefined || value === "") return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

/**
 * Memvalidasi pengenal zona waktu IANA menggunakan Intl.DateTimeFormat dan mengembalikan null apabila kosong atau tidak valid.
 */
export function resolveValidTimeZone(raw?: string | null): string | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;

  try {
    new Intl.DateTimeFormat("en-US", { timeZone: trimmed });
    return trimmed;
  } catch {
    return null;
  }
}

/**
 * Membaca dan memvalidasi zona waktu aplikasi dari variabel lingkungan APP_TIMEZONE secara aman untuk browser maupun Node.js.
 */
export function getConfiguredTimeZone(): string | null {
  const raw =
    typeof process !== "undefined" && process.env ? process.env.APP_TIMEZONE : undefined;
  return resolveValidTimeZone(raw);
}

/**
 * Memformat stempel waktu menjadi string YYYY-MM-DD HH:mm:ss pada zona waktu target atau fallback apabila tidak valid.
 */
export function formatTimestampIso(
  value: Date | string | number | null | undefined,
  timeZoneOverride?: string | null,
  fallback = "-",
): string {
  const date = parseDateValue(value);
  if (!date) return fallback;

  const timeZone = resolveValidTimeZone(timeZoneOverride) ?? undefined;
  const cacheKey = `iso::${timeZone ?? "default"}`;
  const formatter = getCachedFormatter(cacheKey, "sv-SE", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  });

  return formatter.format(date).replace(" 24:", " 00:");
}

/**
 * Memformat stempel waktu menjadi teks tanggal dan waktu lokal yang ringkas beserta singkatan zona waktu.
 */
export function formatTimestampDisplay(
  value: Date | string | number | null | undefined,
  timeZoneOverride?: string | null,
  fallback = "-",
  intlLocale = "en-US",
): string {
  const date = parseDateValue(value);
  if (!date) return fallback;

  const timeZone = resolveValidTimeZone(timeZoneOverride) ?? undefined;
  const cacheKey = `display::${intlLocale}::${timeZone ?? "default"}`;
  const formatter = getCachedFormatter(cacheKey, intlLocale, {
    timeZone,
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    timeZoneName: "short",
    hour12: false,
  });

  return formatter.format(date);
}

/**
 * Mengembalikan kunci tanggal berformat YYYY-MM-DD pada zona waktu target atau null apabila nilai tanggal tidak valid.
 */
export function getDateKeyInTimeZone(
  value: Date | string | number,
  timeZoneOverride?: string | null,
): string | null {
  const date = parseDateValue(value);
  if (!date) return null;

  const timeZone = resolveValidTimeZone(timeZoneOverride) ?? undefined;
  const cacheKey = `dateKey::${timeZone ?? "default"}`;
  const formatter = getCachedFormatter(cacheKey, "sv-SE", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });

  return formatter.format(date);
}
