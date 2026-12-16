"use client";

import type { ReactNode } from "react";
import { useLocale } from "@/components/LocaleProvider";

/**
 * Merender panel hasil filter log kosong dengan live region serta tombol reset filter aksesibel.
 */
export function LogsEmptyFilterState({
  message,
  onReset,
}: Readonly<{
  message: string;
  onReset: () => void;
}>): ReactNode {
  const { t } = useLocale();

  return (
    <section
      role="status"
      aria-live="polite"
      className="flex flex-col items-start gap-3 rounded-xl border border-dark_teal-900 bg-mint_cream-900/90 p-5 dark:border-dark_teal-400 dark:bg-dark_teal-200/90"
    >
      <p className="text-sm text-dark_teal-500 dark:text-dark_teal-800">{message}</p>
      <button
        type="button"
        onClick={onReset}
        className="inline-flex min-h-[2.75rem] items-center justify-center rounded-lg border border-dark_teal-500 bg-dark_teal-500 px-3.5 py-2 text-xs font-semibold text-mint_cream-900 transition-colors hover:bg-dark_teal-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-strong_cyan-500 dark:border-strong_cyan-500 dark:bg-strong_cyan-500 dark:text-dark_teal-100"
      >
        {t.common.actions.resetFilter}
      </button>
    </section>
  );
}
