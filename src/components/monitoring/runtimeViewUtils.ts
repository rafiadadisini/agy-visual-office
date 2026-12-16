import {
  DEFAULT_LOCALE,
  getDictionary,
  resolveIntlLocale,
  type Locale,
  type MonitoringDictionary,
} from "@/lib/i18n";
import { formatTimestampDisplay, resolveValidTimeZone } from "@/lib/runtime/timezone";
import type { RuntimeSnapshot } from "@/lib/runtime/types";

/**
 * Mendefinisikan metadata tampilan badge status koneksi runtime untuk antarmuka pengguna.
 */
export interface ConnectionBadgeMeta {
  label: string;
  shortLabel: string;
  badgeClass: string;
  dotClass: string;
}

const NUMBER_FORMATTERS: Record<Locale, Intl.NumberFormat> = {
  en: new Intl.NumberFormat("en-US"),
  id: new Intl.NumberFormat("id-ID"),
};
const DECIMAL_FORMATTERS: Record<Locale, Intl.NumberFormat> = {
  en: new Intl.NumberFormat("en-US", { minimumFractionDigits: 0, maximumFractionDigits: 1 }),
  id: new Intl.NumberFormat("id-ID", { minimumFractionDigits: 0, maximumFractionDigits: 1 }),
};
const COMPACT_NUMBER_FORMATTERS: Record<Locale, Intl.NumberFormat> = {
  en: new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 }),
  id: new Intl.NumberFormat("id-ID", { notation: "compact", maximumFractionDigits: 1 }),
};
const COMPACT_TIMESTAMP_FORMATTERS = new Map<string, Intl.DateTimeFormat>();

/**
 * Mengambil atau membuat formatter stempel waktu ringkas berdasarkan lokal dan zona waktu aktif.
 */
function getCompactTimestampFormatter(
  timeZone: string | null,
  intlLocale: "en-US" | "id-ID",
): Intl.DateTimeFormat {
  const key = `${intlLocale}::${timeZone ?? "__local__"}`;
  const cached = COMPACT_TIMESTAMP_FORMATTERS.get(key);
  if (cached) {
    return cached;
  }
  const formatter = new Intl.DateTimeFormat(intlLocale, {
    ...(timeZone ? { timeZone } : {}),
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
  COMPACT_TIMESTAMP_FORMATTERS.set(key, formatter);
  return formatter;
}

/**
 * Mengonversi nilai tanggal, string ISO, atau epoch milidetik menjadi objek Date yang valid atau null.
 */
function parseTimestampValue(value: Date | string | number | null | undefined): Date | null {
  if (value === null || value === undefined) {
    return null;
  }
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : value;
  }
  if (typeof value === "number") {
    const parsed = new Date(value);
    return Number.isFinite(value) && !Number.isNaN(parsed.getTime()) ? parsed : null;
  }
  const trimmed = value.trim();
  if (!trimmed) {
    return null;
  }
  const parsed = new Date(trimmed);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

/**
 * Memformat bilangan bulat dengan pemisah ribuan sesuai konvensi bahasa antarmuka aktif.
 */
export function formatNumberId(value: number, locale: Locale = DEFAULT_LOCALE): string {
  return Number.isFinite(value) ? NUMBER_FORMATTERS[locale].format(value) : "-";
}

/**
 * Memformat nilai persentase dengan satu angka desimal sesuai konvensi bahasa antarmuka aktif.
 */
export function formatPercentageId(
  value: number | null,
  locale: Locale = DEFAULT_LOCALE,
): string {
  return value === null || !Number.isFinite(value)
    ? "-"
    : `${DECIMAL_FORMATTERS[locale].format(value)}%`;
}

/**
 * Memformat durasi latensi milidetik ke satuan ms atau detik sesuai bahasa antarmuka agar mudah dibaca pengguna.
 */
export function formatLatencyMs(value: number | null, locale: Locale = DEFAULT_LOCALE): string {
  if (value === null || !Number.isFinite(value)) {
    return "-";
  }
  const units = getDictionary(locale).common.units;
  return value >= 1000
    ? `${DECIMAL_FORMATTERS[locale].format(value / 1000)} ${units.secondsShort}`
    : `${NUMBER_FORMATTERS[locale].format(Math.round(value))} ${units.millisecondsShort}`;
}

/**
 * Memformat bilangan besar ke bentuk ringkas agar muat rapi pada widget telemetri.
 */
export function formatCompactNumber(value: number, locale: Locale = DEFAULT_LOCALE): string {
  if (!Number.isFinite(value)) {
    return "-";
  }
  return value >= 10_000
    ? COMPACT_NUMBER_FORMATTERS[locale].format(value)
    : NUMBER_FORMATTERS[locale].format(value);
}

/**
 * Memformat stempel waktu menjadi tampilan lokal atau zona waktu override server secara aman.
 */
export function formatLocalTimestamp(
  value: Date | string | number | null | undefined,
  timeZoneOverride?: string | null,
  fallback = "-",
  locale: Locale = DEFAULT_LOCALE,
): string {
  return formatTimestampDisplay(value, timeZoneOverride, fallback, resolveIntlLocale(locale));
}

/**
 * Memformat stempel waktu ringkas untuk sumbu grafik dan badge menggunakan lokal dan zona waktu aktif.
 */
export function formatCompactTimestamp(
  value: Date | string | number | null | undefined,
  timeZoneOverride?: string | null,
  fallback = "-",
  locale: Locale = DEFAULT_LOCALE,
): string {
  const parsed = parseTimestampValue(value);
  if (!parsed) {
    return fallback;
  }
  const validTimeZone = resolveValidTimeZone(timeZoneOverride);
  return getCompactTimestampFormatter(validTimeZone, resolveIntlLocale(locale)).format(parsed);
}

/**
 * Menentukan label dan gaya badge status koneksi runtime secara jujur dari state stream dan kamus bahasa aktif.
 */
export function resolveConnectionBadge(
  snapshot: RuntimeSnapshot | null,
  isLoading: boolean,
  streamError: string | null,
  locale: Locale = DEFAULT_LOCALE,
  connectionDict?: MonitoringDictionary["connectionBadge"],
): ConnectionBadgeMeta {
  const labels = connectionDict ?? getDictionary(locale).monitoring.connectionBadge;

  if (isLoading && !snapshot) {
    return {
      label: labels.loading,
      shortLabel: labels.loadingShort,
      badgeClass:
        "border-dark_teal-700/40 bg-dark_teal-900/50 text-dark_teal-400 dark:border-dark_teal-600/50 dark:bg-dark_teal-300 dark:text-dark_teal-900",
      dotClass: "text-dark_teal-500 dark:text-dark_teal-800",
    };
  }

  if (streamError && !snapshot) {
    return {
      label: labels.disconnected,
      shortLabel: labels.disconnectedShort,
      badgeClass:
        "border-grapefruit_pink-500/50 bg-grapefruit_pink-900 text-grapefruit_pink-200 dark:border-grapefruit_pink-500/50 dark:bg-grapefruit_pink-100/70 dark:text-grapefruit_pink-500",
      dotClass: "text-grapefruit_pink-300 dark:text-grapefruit_pink-500",
    };
  }

  const status = snapshot?.connection.status;

  if (status === "connected" && !streamError) {
    return {
      label: labels.connected,
      shortLabel: labels.connectedShort,
      badgeClass:
        "border-strong_cyan-400/50 bg-strong_cyan-900 text-strong_cyan-100 dark:border-strong_cyan-500/40 dark:bg-strong_cyan-100/60 dark:text-strong_cyan-600",
      dotClass: "text-strong_cyan-200 dark:text-strong_cyan-500",
    };
  }

  if (status === "partial" || ((status === "connected" || status === "empty") && streamError)) {
    return {
      label: labels.partial,
      shortLabel: labels.partialShort,
      badgeClass:
        "border-royal_gold-300/60 bg-royal_gold-900 text-royal_gold-100 dark:border-royal_gold-500/40 dark:bg-royal_gold-100/60 dark:text-royal_gold-500",
      dotClass: "text-royal_gold-200 dark:text-royal_gold-500",
    };
  }

  if (status === "empty") {
    return {
      label: labels.empty,
      shortLabel: labels.emptyShort,
      badgeClass:
        "border-dark_teal-700/40 bg-dark_teal-900/60 text-dark_teal-400 dark:border-dark_teal-600/50 dark:bg-dark_teal-300 dark:text-dark_teal-900",
      dotClass: "text-dark_teal-500 dark:text-dark_teal-800",
    };
  }

  return {
    label: labels.disconnected,
    shortLabel: labels.disconnectedShort,
    badgeClass:
      "border-grapefruit_pink-500/50 bg-grapefruit_pink-900 text-grapefruit_pink-200 dark:border-grapefruit_pink-500/50 dark:bg-grapefruit_pink-100/70 dark:text-grapefruit_pink-500",
    dotClass: "text-grapefruit_pink-300 dark:text-grapefruit_pink-500",
  };
}

/**
 * Mengembalikan kelas badge Tailwind sesuai tingkat keparahan atau status item pemantauan.
 */
export function getStatusPillClass(rawStatus: string): string {
  const normalized = rawStatus.trim().toLowerCase();

  if (
    normalized.includes("error") ||
    normalized.includes("fail") ||
    normalized.includes("fatal") ||
    normalized.includes("reject")
  ) {
    return "border-grapefruit_pink-500/50 bg-grapefruit_pink-900 text-grapefruit_pink-200 dark:border-grapefruit_pink-500/50 dark:bg-grapefruit_pink-100/70 dark:text-grapefruit_pink-500";
  }

  if (
    normalized.includes("warn") ||
    normalized.includes("pending") ||
    normalized.includes("partial") ||
    normalized.includes("progress") ||
    normalized.includes("running") ||
    normalized.includes("active") ||
    normalized.includes("waiting")
  ) {
    return "border-royal_gold-300/60 bg-royal_gold-900 text-royal_gold-100 dark:border-royal_gold-500/40 dark:bg-royal_gold-100/60 dark:text-royal_gold-500";
  }

  if (
    normalized.includes("done") ||
    normalized.includes("complete") ||
    normalized.includes("success") ||
    normalized.includes("ok")
  ) {
    return "border-strong_cyan-400/50 bg-strong_cyan-900 text-strong_cyan-100 dark:border-strong_cyan-500/40 dark:bg-strong_cyan-100/60 dark:text-strong_cyan-600";
  }

  return "border-dark_teal-700/40 bg-dark_teal-900/50 text-dark_teal-400 dark:border-dark_teal-600/50 dark:bg-dark_teal-300 dark:text-dark_teal-900";
}
