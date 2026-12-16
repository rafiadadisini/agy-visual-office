"use client";

import type { ReactNode } from "react";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { useLocale } from "@/components/LocaleProvider";
import { DASHBOARD_ICONS } from "@/lib/icons";

/**
 * Mendefinisikan tipe varian status koneksi atau ketersediaan data runtime.
 */
export type RuntimeStateVariant = "waiting" | "empty" | "error";

const VARIANT_CONFIG = {
  waiting: {
    icon: DASHBOARD_ICONS.waitingRuntime,
    containerStyle:
      "border-dark_teal-900 bg-mint_cream-900/90 dark:border-dark_teal-400 dark:bg-dark_teal-200/90",
    badgeStyle:
      "border-dark_teal-700/40 bg-dark_teal-900/50 text-dark_teal-400 dark:border-dark_teal-600/50 dark:bg-dark_teal-300 dark:text-dark_teal-900",
    iconStyle: "text-strong_cyan-200 dark:text-strong_cyan-500",
  },
  empty: {
    icon: DASHBOARD_ICONS.emptyInbox,
    containerStyle:
      "border-dark_teal-900 bg-mint_cream-900/90 dark:border-dark_teal-400 dark:bg-dark_teal-200/90",
    badgeStyle:
      "border-dark_teal-700/40 bg-dark_teal-900/50 text-dark_teal-400 dark:border-dark_teal-600/50 dark:bg-dark_teal-300 dark:text-dark_teal-900",
    iconStyle: "text-dark_teal-500 dark:text-dark_teal-800",
  },
  error: {
    icon: DASHBOARD_ICONS.errorTriangle,
    containerStyle:
      "border-grapefruit_pink-500/50 bg-grapefruit_pink-900/40 dark:border-grapefruit_pink-500/50 dark:bg-grapefruit_pink-100/30",
    badgeStyle:
      "border-grapefruit_pink-500/50 bg-grapefruit_pink-900 text-grapefruit_pink-200 dark:border-grapefruit_pink-500/50 dark:bg-grapefruit_pink-100/70 dark:text-grapefruit_pink-500",
    iconStyle: "text-grapefruit_pink-200 dark:text-grapefruit_pink-500",
  },
} as const;

/**
 * Merender panel status kekosongan jujur tanpa data dummy saat sumber runtime belum tersedia atau terputus.
 */
export function RuntimeStatusState({
  title,
  description,
  variant = "waiting",
}: Readonly<{
  title: string;
  description: string;
  variant?: RuntimeStateVariant;
}>): ReactNode {
  const { t } = useLocale();
  const styles = VARIANT_CONFIG[variant];
  const badgeLabel = t.monitoring.statusBadge[variant];

  return (
    <section
      aria-live="polite"
      className={`flex w-full flex-col items-start gap-4 rounded-xl border p-5 backdrop-blur-md sm:p-6 ${styles.containerStyle}`}
    >
      <div className="flex w-full flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-dark_teal-900 bg-strong_cyan-900 dark:border-dark_teal-400 dark:bg-dark_teal-300">
            <FontAwesomeIcon icon={styles.icon} className={`h-5 w-5 ${styles.iconStyle}`} />
          </div>
          <h2 className="text-base font-semibold text-dark_teal-100 dark:text-mint_cream-500">
            {title}
          </h2>
        </div>
        <span
          className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium ${styles.badgeStyle}`}
        >
          <FontAwesomeIcon icon={DASHBOARD_ICONS.statusDot} className="h-2.5 w-2.5" />
          <span>{badgeLabel}</span>
        </span>
      </div>
      <p className="text-sm leading-relaxed text-dark_teal-500 dark:text-dark_teal-800">
        {description}
      </p>
    </section>
  );
}
