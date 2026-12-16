import { resolveIntlLocale, type I18nDictionary, type Locale } from "@/lib/i18n";
import { resolveValidTimeZone } from "@/lib/runtime/timezone";

const MAX_FORMATTER_CACHE = 32;
const numberFormatterCache = new Map<string, Intl.NumberFormat>();
const dateFormatterCache = new Map<string, Intl.DateTimeFormat>();

/**
 * Mengambil atau membuat instans Intl.NumberFormat dengan cache terbatas sesuai tag lokal aplikasi.
 */
function getCachedNumberFormatter(
  cacheKey: string,
  intlLocale: "en-US" | "id-ID",
  options?: Intl.NumberFormatOptions,
): Intl.NumberFormat {
  const existing = numberFormatterCache.get(cacheKey);
  if (existing) {
    return existing;
  }

  const created = new Intl.NumberFormat(intlLocale, options);
  if (numberFormatterCache.size >= MAX_FORMATTER_CACHE) {
    const oldestKey = numberFormatterCache.keys().next().value;
    if (oldestKey !== undefined) {
      numberFormatterCache.delete(oldestKey);
    }
  }
  numberFormatterCache.set(cacheKey, created);
  return created;
}

/**
 * Mengambil atau membuat instans Intl.DateTimeFormat dengan cache terbatas sesuai lokal dan zona waktu aktif.
 */
function getCachedDateFormatter(
  intlLocale: "en-US" | "id-ID",
  timeZone: string | undefined,
): Intl.DateTimeFormat {
  const cacheKey = `${intlLocale}::${timeZone ?? "default"}`;
  const existing = dateFormatterCache.get(cacheKey);
  if (existing) {
    return existing;
  }

  const created = new Intl.DateTimeFormat(intlLocale, {
    ...(timeZone ? { timeZone } : {}),
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    timeZoneName: "short",
    hour12: false,
  });
  if (dateFormatterCache.size >= MAX_FORMATTER_CACHE) {
    const oldestKey = dateFormatterCache.keys().next().value;
    if (oldestKey !== undefined) {
      dateFormatterCache.delete(oldestKey);
    }
  }
  dateFormatterCache.set(cacheKey, created);
  return created;
}

/**
 * Mengonversi nilai tanggal mentah menjadi objek Date yang valid atau null saat kosong dan tidak valid.
 */
function parseDateValue(value: Date | string | number | null | undefined): Date | null {
  if (value === null || value === undefined || value === "") {
    return null;
  }
  if (typeof value === "number" && !Number.isFinite(value)) {
    return null;
  }
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

/**
 * Memformat bilangan bulat dengan pemisah ribuan sesuai lokal bahasa antarmuka yang sedang aktif.
 */
export function formatLocaleNumber(value: number, locale: Locale): string {
  if (!Number.isFinite(value)) {
    return "-";
  }
  const intlLocale = resolveIntlLocale(locale);
  return getCachedNumberFormatter(`int::${intlLocale}`, intlLocale).format(value);
}

/**
 * Memformat bilangan besar ke bentuk ringkas sesuai lokal aktif agar tetap muat di area metrik kecil.
 */
export function formatLocaleCompactNumber(value: number, locale: Locale): string {
  if (!Number.isFinite(value)) {
    return "-";
  }
  if (value < 10_000) {
    return formatLocaleNumber(value, locale);
  }
  const intlLocale = resolveIntlLocale(locale);
  return getCachedNumberFormatter(`compact::${intlLocale}`, intlLocale, {
    notation: "compact",
    maximumFractionDigits: 1,
  }).format(value);
}

/**
 * Memformat durasi latensi milidetik ke satuan ms atau detik terlokalisasi beserta label unit dari kamus aktif.
 */
export function formatLocaleLatencyMs(
  value: number | null,
  locale: Locale,
  t: I18nDictionary,
): string {
  if (value === null || !Number.isFinite(value)) {
    return "-";
  }
  const intlLocale = resolveIntlLocale(locale);
  if (value >= 1000) {
    const decimalFormatter = getCachedNumberFormatter(`dec::${intlLocale}`, intlLocale, {
      minimumFractionDigits: 0,
      maximumFractionDigits: 1,
    });
    return `${decimalFormatter.format(value / 1000)} ${t.common.units.secondsShort}`;
  }
  return `${formatLocaleNumber(Math.round(value), locale)} ${t.common.units.millisecondsShort}`;
}

/**
 * Memformat stempel waktu menjadi teks tanggal, jam lokal, dan zona waktu sesuai lokal bahasa aktif.
 */
export function formatLocaleTimestamp(
  value: Date | string | number | null | undefined,
  locale: Locale,
  timeZoneOverride?: string | null,
  fallback = "-",
): string {
  const date = parseDateValue(value);
  if (!date) {
    return fallback;
  }
  const validTimeZone = resolveValidTimeZone(timeZoneOverride) ?? undefined;
  const intlLocale = resolveIntlLocale(locale);
  return getCachedDateFormatter(intlLocale, validTimeZone)
    .format(date)
    .replace(/\b24:/, "00:");
}
