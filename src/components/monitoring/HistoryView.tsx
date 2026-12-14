"use client";

import type { ReactNode } from "react";
import { useMemo, useState } from "react";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import {
  MonitoringPagination,
  paginateMonitoringItems,
} from "@/components/monitoring/MonitoringPagination";
import { RuntimeMetaBar } from "@/components/monitoring/RuntimeMetaBar";
import { RuntimeStatusGuard } from "@/components/monitoring/RuntimeStatusGuard";
import {
  formatNumberId,
  formatTimestampWib,
  getStatusPillClass,
} from "@/components/monitoring/runtimeViewUtils";
import { DASHBOARD_ICONS } from "@/lib/icons";
import type { HistoryEntry } from "@/lib/runtime/types";
import { useRuntimeStream } from "@/lib/runtime/useRuntimeStream";

const ALL_STATUS_KEY = "ALL";
const HISTORY_PAGE_SIZE = 20;
const EMPTY_HISTORY_ENTRIES: readonly HistoryEntry[] = [];

const STATUS_BUTTON_ACTIVE_CLASS =
  "border-dark_teal-500 bg-dark_teal-500 text-mint_cream-900 dark:border-strong_cyan-500 dark:bg-strong_cyan-500 dark:text-dark_teal-100";
const STATUS_BUTTON_IDLE_CLASS =
  "border-dark_teal-900 bg-mint_cream-800 text-dark_teal-500 hover:bg-strong_cyan-900 dark:border-dark_teal-400 dark:bg-dark_teal-300 dark:text-dark_teal-800 dark:hover:bg-dark_teal-400";

/**
 * Mengembalikan kelas tombol filter status riwayat dengan target sentuh minimal 44px.
 */
function getStatusButtonClass(isActive: boolean): string {
  return `inline-flex min-h-[2.75rem] items-center justify-center rounded-lg border px-3 py-2 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-strong_cyan-500 ${
    isActive ? STATUS_BUTTON_ACTIVE_CLASS : STATUS_BUTTON_IDLE_CLASS
  }`;
}

/**
 * Merender tampilan daftar riwayat aktivitas workspace real-time dengan filter status, pencarian, dan pagination.
 */
export function HistoryView(): ReactNode {
  const { snapshot, isLoading, streamError } = useRuntimeStream();
  const [selectedStatus, setSelectedStatus] = useState<string>(ALL_STATUS_KEY);
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [currentPage, setCurrentPage] = useState<number>(1);

  const entries = snapshot?.history.entries ?? EMPTY_HISTORY_ENTRIES;

  const availableStatuses = useMemo(() => {
    const statusSet = new Set<string>();
    for (const entry of entries) {
      if (entry.status) {
        statusSet.add(entry.status);
      }
    }
    return Array.from(statusSet).sort();
  }, [entries]);

  const effectiveStatus = availableStatuses.includes(selectedStatus)
    ? selectedStatus
    : ALL_STATUS_KEY;

  const filteredEntries = useMemo(() => {
    const normalizedQuery = searchQuery.trim().toLowerCase();
    return entries.filter((entry) => {
      const matchesStatus =
        effectiveStatus === ALL_STATUS_KEY || entry.status === effectiveStatus;
      if (!matchesStatus) {
        return false;
      }
      if (!normalizedQuery) {
        return true;
      }
      return (
        entry.title.toLowerCase().includes(normalizedQuery) ||
        entry.source.toLowerCase().includes(normalizedQuery) ||
        entry.id.toLowerCase().includes(normalizedQuery) ||
        entry.status.toLowerCase().includes(normalizedQuery)
      );
    });
  }, [entries, effectiveStatus, searchQuery]);

  const pagination = useMemo(
    () => paginateMonitoringItems(filteredEntries, currentPage, HISTORY_PAGE_SIZE),
    [filteredEntries, currentPage],
  );

  /**
   * Mengubah filter status riwayat aktif dan mengembalikan pagination ke halaman pertama.
   */
  const handleStatusChange = (status: string): void => {
    setSelectedStatus(status);
    setCurrentPage(1);
  };

  /**
   * Memperbarui kata kunci pencarian riwayat dan mengembalikan pagination ke halaman pertama.
   */
  const handleSearchChange = (value: string): void => {
    setSearchQuery(value);
    setCurrentPage(1);
  };

  /**
   * Mengembalikan seluruh filter status, pencarian teks, dan pagination riwayat ke kondisi awal.
   */
  const handleResetFilters = (): void => {
    setSelectedStatus(ALL_STATUS_KEY);
    setSearchQuery("");
    setCurrentPage(1);
  };

  return (
    <div className="flex w-full flex-col gap-5">
      <RuntimeMetaBar
        snapshot={snapshot}
        isLoading={isLoading}
        streamError={streamError}
        contextNote={snapshot?.history.note}
      />
      <RuntimeStatusGuard
        snapshot={snapshot}
        isLoading={isLoading}
        streamError={streamError}
        isEmpty={!snapshot?.history.available || entries.length === 0}
        waitingTitle="Memuat Riwayat Aktivitas Workspace"
        waitingDescription="Sistem sedang membaca daftar riwayat aktivitas aktual dari runtime workspace."
        errorTitle="Koneksi Riwayat Aktivitas Terputus"
        errorFallbackDescription="Backend tidak dapat mengakses data riwayat aktivitas saat ini."
        emptyTitle="Belum Ada Riwayat Aktivitas"
        emptyDescription={
          snapshot?.history.note ??
          "Belum ditemukan catatan riwayat aktivitas pada sumber runtime workspace."
        }
      >
        <section
          aria-label="Filter dan pencarian riwayat aktivitas"
          className="flex flex-col gap-3 rounded-xl border border-dark_teal-900 bg-mint_cream-900/90 p-4 backdrop-blur-md dark:border-dark_teal-400 dark:bg-dark_teal-200/90 sm:flex-row sm:items-center sm:justify-between"
        >
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="mr-1 inline-flex items-center gap-1.5 text-xs font-medium text-dark_teal-500 dark:text-dark_teal-800">
              <FontAwesomeIcon icon={DASHBOARD_ICONS.filter} className="h-3 w-3" />
              <span>Status:</span>
            </span>
            <button
              type="button"
              aria-pressed={effectiveStatus === ALL_STATUS_KEY}
              onClick={() => handleStatusChange(ALL_STATUS_KEY)}
              className={getStatusButtonClass(effectiveStatus === ALL_STATUS_KEY)}
            >
              Semua ({formatNumberId(entries.length)})
            </button>
            {availableStatuses.map((status) => (
              <button
                key={status}
                type="button"
                aria-pressed={effectiveStatus === status}
                onClick={() => handleStatusChange(status)}
                className={getStatusButtonClass(effectiveStatus === status)}
              >
                {status}
              </button>
            ))}
          </div>

          <label className="relative flex w-full items-center sm:max-w-xs">
            <FontAwesomeIcon
              icon={DASHBOARD_ICONS.search}
              className="pointer-events-none absolute left-3 h-3.5 w-3.5 text-dark_teal-400 dark:text-dark_teal-700"
            />
            <input
              type="search"
              value={searchQuery}
              onChange={(event) => handleSearchChange(event.target.value)}
              placeholder="Cari judul, sumber, atau ID..."
              aria-label="Cari riwayat aktivitas"
              className="min-h-[2.75rem] w-full rounded-lg border border-dark_teal-900 bg-mint_cream-800 py-2 pl-9 pr-3 text-xs text-dark_teal-100 placeholder:text-dark_teal-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-strong_cyan-500 dark:border-dark_teal-400 dark:bg-dark_teal-300 dark:text-mint_cream-500 dark:placeholder:text-dark_teal-700 sm:text-sm"
            />
          </label>
        </section>

        {filteredEntries.length === 0 ? (
          <section
            role="status"
            aria-live="polite"
            className="flex flex-col items-start gap-3 rounded-xl border border-dark_teal-900 bg-mint_cream-900/90 p-5 dark:border-dark_teal-400 dark:bg-dark_teal-200/90"
          >
            <p className="text-sm text-dark_teal-500 dark:text-dark_teal-800">
              Tidak ditemukan riwayat aktivitas yang sesuai dengan filter atau kata kunci aktif.
            </p>
            <button
              type="button"
              onClick={handleResetFilters}
              className="inline-flex min-h-[2.75rem] items-center justify-center rounded-lg border border-dark_teal-500 bg-dark_teal-500 px-3.5 py-2 text-xs font-semibold text-mint_cream-900 transition-colors hover:bg-dark_teal-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-strong_cyan-500 dark:border-strong_cyan-500 dark:bg-strong_cyan-500 dark:text-dark_teal-100"
            >
              Reset Filter
            </button>
          </section>
        ) : (
          <section
            aria-label="Daftar riwayat aktivitas workspace"
            className="flex w-full flex-col gap-3"
          >
            <p className="text-xs text-dark_teal-500 dark:text-dark_teal-800">
              Menampilkan {formatNumberId(pagination.startIndex)}-{formatNumberId(pagination.endIndex)}{" "}
              dari {formatNumberId(filteredEntries.length)} riwayat terfilter (total{" "}
              {formatNumberId(entries.length)})
            </p>
            {pagination.pageItems.map((entry) => {
              const updatedAtText =
                entry.updatedAtWib?.trim() ||
                formatTimestampWib(entry.updatedAt, "Waktu tidak tersedia");

              return (
                <article
                  key={entry.id}
                  className="flex w-full flex-col gap-2 rounded-xl border border-dark_teal-900 bg-mint_cream-900/90 p-4 backdrop-blur-md dark:border-dark_teal-400 dark:bg-dark_teal-200/90 sm:p-5"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <h2 className="min-w-0 flex-1 break-words text-sm font-semibold text-dark_teal-100 dark:text-mint_cream-500 sm:text-base">
                      {entry.title}
                    </h2>
                    <span
                      className={`inline-flex shrink-0 items-center rounded-lg border px-2.5 py-0.5 text-xs font-medium ${getStatusPillClass(entry.status)}`}
                    >
                      {entry.status}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-dark_teal-500 dark:text-dark_teal-800">
                    <div className="flex flex-wrap items-center gap-3">
                      <span>Sumber: {entry.source}</span>
                      <span className="font-mono text-[0.7rem] text-dark_teal-400 dark:text-dark_teal-700">
                        ID: {entry.id}
                      </span>
                    </div>
                    <time
                      dateTime={entry.updatedAt?.trim() || undefined}
                      className="whitespace-nowrap font-medium text-dark_teal-400 dark:text-dark_teal-900"
                    >
                      {updatedAtText}
                    </time>
                  </div>
                </article>
              );
            })}
            <MonitoringPagination
              currentPage={pagination.currentPage}
              totalPages={pagination.totalPages}
              totalItems={filteredEntries.length}
              startIndex={pagination.startIndex}
              endIndex={pagination.endIndex}
              itemLabel="riwayat aktivitas"
              onPageChange={setCurrentPage}
            />
          </section>
        )}
      </RuntimeStatusGuard>
    </div>
  );
}
