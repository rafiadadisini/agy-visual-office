"use client";

import type { ReactNode } from "react";
import { useLocale } from "@/components/LocaleProvider";
import { formatNumberId } from "@/components/monitoring/runtimeViewUtils";
import { formatTemplate } from "@/lib/i18n";

/**
 * Mendefinisikan hasil pemotongan daftar item untuk satu halaman pagination yang aman.
 */
export interface PaginatedSlice<T> {
  pageItems: readonly T[];
  currentPage: number;
  totalPages: number;
  startIndex: number;
  endIndex: number;
}

/**
 * Mendefinisikan properti untuk komponen navigasi halaman daftar pemantauan.
 */
export interface MonitoringPaginationProps {
  currentPage: number;
  totalPages: number;
  totalItems: number;
  startIndex: number;
  endIndex: number;
  itemLabel: string;
  onPageChange: (nextPage: number) => void;
}

const PAGINATION_BUTTON_CLASS =
  "inline-flex min-h-[2.75rem] min-w-[2.75rem] items-center justify-center rounded-lg border border-dark_teal-900 bg-mint_cream-800 px-3.5 py-2 text-xs font-semibold text-dark_teal-200 transition-colors hover:bg-strong_cyan-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-strong_cyan-500 disabled:cursor-not-allowed disabled:opacity-50 dark:border-dark_teal-400 dark:bg-dark_teal-300 dark:text-mint_cream-500 dark:hover:bg-dark_teal-400";

/**
 * Memotong array item sesuai indeks halaman aktif dan menjamin batas halaman selalu valid.
 */
export function paginateMonitoringItems<T>(
  items: readonly T[],
  requestedPage: number,
  pageSize: number,
): PaginatedSlice<T> {
  const safePageSize = Math.max(1, pageSize);
  const totalPages = Math.max(1, Math.ceil(items.length / safePageSize));
  const currentPage = Math.max(1, Math.min(requestedPage, totalPages));
  const startIndex = (currentPage - 1) * safePageSize;
  const pageItems = items.slice(startIndex, startIndex + safePageSize);

  return {
    pageItems,
    currentPage,
    totalPages,
    startIndex: items.length === 0 ? 0 : startIndex + 1,
    endIndex: startIndex + pageItems.length,
  };
}

/**
 * Merender kontrol navigasi halaman sebelumnya dan berikutnya dengan target sentuh aksesibel minimal 44px.
 */
export function MonitoringPagination({
  currentPage,
  totalPages,
  totalItems,
  startIndex,
  endIndex,
  itemLabel,
  onPageChange,
}: Readonly<MonitoringPaginationProps>): ReactNode {
  const { locale, t } = useLocale();
  const paginationText = t.monitoring.pagination;

  if (totalPages <= 1) {
    return null;
  }

  return (
    <nav
      aria-label={formatTemplate(paginationText.navAriaTemplate, { itemLabel })}
      className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-dark_teal-900 bg-mint_cream-900/90 px-4 py-3 backdrop-blur-md dark:border-dark_teal-400 dark:bg-dark_teal-200/90"
    >
      <p className="text-xs text-dark_teal-500 dark:text-dark_teal-800">
        {formatTemplate(paginationText.summaryTemplate, {
          current: formatNumberId(currentPage, locale),
          total: formatNumberId(totalPages, locale),
          start: formatNumberId(startIndex, locale),
          end: formatNumberId(endIndex, locale),
          count: formatNumberId(totalItems, locale),
          itemLabel,
        })}
      </p>
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => onPageChange(currentPage - 1)}
          disabled={currentPage <= 1}
          aria-label={formatTemplate(paginationText.prevAriaTemplate, { itemLabel })}
          className={PAGINATION_BUTTON_CLASS}
        >
          {paginationText.prevLabel}
        </button>
        <button
          type="button"
          onClick={() => onPageChange(currentPage + 1)}
          disabled={currentPage >= totalPages}
          aria-label={formatTemplate(paginationText.nextAriaTemplate, { itemLabel })}
          className={PAGINATION_BUTTON_CLASS}
        >
          {paginationText.nextLabel}
        </button>
      </div>
    </nav>
  );
}
