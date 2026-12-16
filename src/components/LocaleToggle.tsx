"use client";

import type { ReactNode } from "react";
import { useLocale } from "@/components/LocaleProvider";

const ACTIVE_PILL_CLASS =
  "bg-dark_teal-500 text-mint_cream-900 font-semibold dark:bg-strong_cyan-500 dark:text-dark_teal-100";
const IDLE_PILL_CLASS = "text-dark_teal-400 font-medium dark:text-dark_teal-800";

/**
 * Merender tombol switch bahasa EN / ID yang aksesibel, responsif Light/Dark Mode, dan aman terhadap hidrasi SSR.
 */
export function LocaleToggle({
  compact = false,
}: Readonly<{
  compact?: boolean;
}>): ReactNode {
  const { locale, toggleLocale, t } = useLocale();
  const isIndonesian = locale === "id";
  const ariaLabel = isIndonesian ? t.common.locale.switchToEnAria : t.common.locale.switchToIdAria;
  const titleLabel = isIndonesian
    ? t.common.locale.switchToEnTitle
    : t.common.locale.switchToIdTitle;

  return (
    <button
      type="button"
      onClick={toggleLocale}
      suppressHydrationWarning
      aria-pressed={isIndonesian}
      aria-label={ariaLabel}
      title={titleLabel}
      className={`inline-flex min-h-[2.75rem] min-w-[2.75rem] items-center justify-center gap-1 rounded-xl border border-dark_teal-900 bg-mint_cream-900/90 py-1.5 text-xs backdrop-blur-md transition-colors duration-150 hover:bg-strong_cyan-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-strong_cyan-500 dark:border-dark_teal-400 dark:bg-dark_teal-200/90 dark:hover:bg-dark_teal-300 ${
        compact ? "px-2" : "px-2.5"
      }`}
    >
      <span
        suppressHydrationWarning
        className={`rounded-md px-1.5 py-0.5 leading-none transition-colors ${
          !isIndonesian ? ACTIVE_PILL_CLASS : IDLE_PILL_CLASS
        }`}
      >
        {t.common.locale.englishCode}
      </span>
      <span
        aria-hidden="true"
        className="text-[0.65rem] font-semibold text-dark_teal-600 dark:text-dark_teal-700"
      >
        /
      </span>
      <span
        suppressHydrationWarning
        className={`rounded-md px-1.5 py-0.5 leading-none transition-colors ${
          isIndonesian ? ACTIVE_PILL_CLASS : IDLE_PILL_CLASS
        }`}
      >
        {t.common.locale.indonesianCode}
      </span>
    </button>
  );
}
