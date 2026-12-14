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

const NUMBER_FORMATTER = new Intl.NumberFormat("id-ID");
const DECIMAL_FORMATTER = new Intl.NumberFormat("id-ID", {
  minimumFractionDigits: 0,
  maximumFractionDigits: 1,
});
const COMPACT_NUMBER_FORMATTER = new Intl.NumberFormat("id-ID", {
  notation: "compact",
  maximumFractionDigits: 1,
});
const WIB_TIMESTAMP_FORMATTER = new Intl.DateTimeFormat("id-ID", {
  timeZone: "Asia/Jakarta",
  dateStyle: "medium",
  timeStyle: "medium",
});

/**
 * Memformat bilangan bulat dengan pemisah ribuan sesuai konvensi lokal Indonesia.
 */
export function formatNumberId(value: number): string {
  return Number.isFinite(value) ? NUMBER_FORMATTER.format(value) : "-";
}

/**
 * Memformat nilai persentase dengan satu angka desimal sesuai konvensi lokal Indonesia.
 */
export function formatPercentageId(value: number | null): string {
  return value === null || !Number.isFinite(value) ? "-" : `${DECIMAL_FORMATTER.format(value)}%`;
}

/**
 * Memformat durasi latensi milidetik ke satuan ms atau detik agar mudah dibaca pengguna.
 */
export function formatLatencyMs(value: number | null): string {
  if (value === null || !Number.isFinite(value)) {
    return "-";
  }
  return value >= 1000
    ? `${DECIMAL_FORMATTER.format(value / 1000)} dtk`
    : `${NUMBER_FORMATTER.format(Math.round(value))} ms`;
}

/**
 * Memformat bilangan besar ke bentuk ringkas agar muat rapi pada widget telemetri.
 */
export function formatCompactNumber(value: number): string {
  if (!Number.isFinite(value)) {
    return "-";
  }
  return value >= 10_000 ? COMPACT_NUMBER_FORMATTER.format(value) : NUMBER_FORMATTER.format(value);
}

/**
 * Memformat stempel waktu ISO menjadi string Waktu Indonesia Barat (WIB) secara terpusat dengan fallback aman.
 */
export function formatTimestampWib(value: string | null | undefined, fallback = "-"): string {
  const trimmed = value?.trim();
  if (!trimmed) {
    return fallback;
  }
  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) {
    return trimmed.endsWith("WIB") ? trimmed : fallback;
  }
  return `${WIB_TIMESTAMP_FORMATTER.format(parsed)} WIB`;
}

/**
 * Menentukan label dan gaya badge status koneksi runtime secara jujur dari state stream aktual.
 */
export function resolveConnectionBadge(
  snapshot: RuntimeSnapshot | null,
  isLoading: boolean,
  streamError: string | null,
): ConnectionBadgeMeta {
  if (isLoading && !snapshot) {
    return {
      label: "Memuat",
      shortLabel: "Muat",
      badgeClass:
        "border-dark_teal-700/40 bg-dark_teal-900/50 text-dark_teal-400 dark:border-dark_teal-600/50 dark:bg-dark_teal-300 dark:text-dark_teal-900",
      dotClass: "text-dark_teal-500 dark:text-dark_teal-800",
    };
  }

  if (streamError && !snapshot) {
    return {
      label: "Terputus",
      shortLabel: "Putus",
      badgeClass:
        "border-grapefruit_pink-500/50 bg-grapefruit_pink-900 text-grapefruit_pink-200 dark:border-grapefruit_pink-500/50 dark:bg-grapefruit_pink-100/70 dark:text-grapefruit_pink-500",
      dotClass: "text-grapefruit_pink-300 dark:text-grapefruit_pink-500",
    };
  }

  const status = snapshot?.connection.status;

  if (status === "connected" && !streamError) {
    return {
      label: "Terhubung",
      shortLabel: "Aktif",
      badgeClass:
        "border-strong_cyan-400/50 bg-strong_cyan-900 text-strong_cyan-100 dark:border-strong_cyan-500/40 dark:bg-strong_cyan-100/60 dark:text-strong_cyan-600",
      dotClass: "text-strong_cyan-200 dark:text-strong_cyan-500",
    };
  }

  if (status === "partial" || ((status === "connected" || status === "empty") && streamError)) {
    return {
      label: "Parsial",
      shortLabel: "Parsial",
      badgeClass:
        "border-royal_gold-300/60 bg-royal_gold-900 text-royal_gold-100 dark:border-royal_gold-500/40 dark:bg-royal_gold-100/60 dark:text-royal_gold-500",
      dotClass: "text-royal_gold-200 dark:text-royal_gold-500",
    };
  }

  if (status === "empty") {
    return {
      label: "Kosong",
      shortLabel: "Kosong",
      badgeClass:
        "border-dark_teal-700/40 bg-dark_teal-900/60 text-dark_teal-400 dark:border-dark_teal-600/50 dark:bg-dark_teal-300 dark:text-dark_teal-900",
      dotClass: "text-dark_teal-500 dark:text-dark_teal-800",
    };
  }

  return {
    label: "Terputus",
    shortLabel: "Putus",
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
