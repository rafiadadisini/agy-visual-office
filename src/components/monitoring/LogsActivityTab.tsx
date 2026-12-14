"use client";

import type { ReactNode } from "react";
import { useMemo } from "react";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { LogsEmptyFilterState } from "@/components/monitoring/LogsEmptyFilterState";
import {
  MonitoringPagination,
  paginateMonitoringItems,
} from "@/components/monitoring/MonitoringPagination";
import { RuntimeStatusGuard } from "@/components/monitoring/RuntimeStatusGuard";
import {
  ACTIVITY_CATEGORY_META,
  ACTIVITY_SOURCE_META,
  type ActivityCategoryFilter,
  type ActivitySourceFilter,
  CATEGORY_FILTER_OPTIONS,
  countActivitySources,
  filterWorkspaceActivities,
  getLogsFilterButtonClass,
  LOGS_PAGE_SIZE,
  SOURCE_FILTER_OPTIONS,
  type WorkspaceActivityFilterState,
} from "@/components/monitoring/logsFilterUtils";
import { formatNumberId, formatTimestampWib } from "@/components/monitoring/runtimeViewUtils";
import { DASHBOARD_ICONS } from "@/lib/icons";
import type { RuntimeSnapshot, WorkspaceActivityEntry } from "@/lib/runtime/types";

const EMPTY_ACTIVITY_ENTRIES: readonly WorkspaceActivityEntry[] = [];

/**
 * Mendefinisikan properti untuk tab Aktivitas Workspace dengan state filter yang dikelola oleh komponen induk.
 */
export interface LogsActivityTabProps {
  snapshot: RuntimeSnapshot | null;
  isLoading: boolean;
  streamError: string | null;
  filterState: WorkspaceActivityFilterState;
  onSourceChange: (source: ActivitySourceFilter) => void;
  onCategoryChange: (category: ActivityCategoryFilter) => void;
  onSearchChange: (searchQuery: string) => void;
  onPageChange: (page: number) => void;
  onResetFilters: () => void;
}

/**
 * Merender konten tab Aktivitas Workspace lengkap dengan filter sumber, kategori, pencarian teks, dan pagination.
 */
export function LogsActivityTab({
  snapshot,
  isLoading,
  streamError,
  filterState,
  onSourceChange,
  onCategoryChange,
  onSearchChange,
  onPageChange,
  onResetFilters,
}: Readonly<LogsActivityTabProps>): ReactNode {
  const entries = snapshot?.workspaceActivities.entries ?? EMPTY_ACTIVITY_ENTRIES;

  const sourceCounts = useMemo(() => countActivitySources(entries), [entries]);

  const filteredEntries = useMemo(
    () =>
      filterWorkspaceActivities(
        entries,
        filterState.source,
        filterState.category,
        filterState.searchQuery,
      ),
    [entries, filterState.source, filterState.category, filterState.searchQuery],
  );

  const pagination = useMemo(
    () => paginateMonitoringItems(filteredEntries, filterState.page, LOGS_PAGE_SIZE),
    [filteredEntries, filterState.page],
  );

  return (
    <RuntimeStatusGuard
      snapshot={snapshot}
      isLoading={isLoading}
      streamError={streamError}
      isEmpty={!snapshot?.workspaceActivities.available || entries.length === 0}
      waitingTitle="Memuat Aktivitas Workspace"
      waitingDescription="Sistem sedang membaca ringkasan aktivitas folder kerja, Git, Wiki, dan Trash dari workspace."
      errorTitle="Aliran Aktivitas Workspace Terputus"
      errorFallbackDescription="Backend tidak dapat mengakses data aktivitas workspace saat ini."
      emptyTitle="Belum Ada Aktivitas Workspace"
      emptyDescription={
        snapshot?.workspaceActivities.note ??
        "Belum ditemukan catatan aktivitas folder kerja, Git, Wiki, atau Trash pada workspace."
      }
    >
      <section
        aria-label="Filter dan pencarian aktivitas workspace"
        className="flex flex-col gap-3 rounded-xl border border-dark_teal-900 bg-mint_cream-900/90 p-4 backdrop-blur-md dark:border-dark_teal-400 dark:bg-dark_teal-200/90"
      >
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-col gap-2.5 sm:flex-row sm:flex-wrap sm:items-center sm:gap-4">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="mr-1 inline-flex items-center gap-1.5 text-xs font-medium text-dark_teal-500 dark:text-dark_teal-800">
                <FontAwesomeIcon icon={DASHBOARD_ICONS.user} className="h-3 w-3" />
                <span>Sumber:</span>
              </span>
              {SOURCE_FILTER_OPTIONS.map((option) => (
                <button
                  key={option.value}
                  type="button"
                  aria-pressed={filterState.source === option.value}
                  onClick={() => onSourceChange(option.value)}
                  className={getLogsFilterButtonClass(filterState.source === option.value)}
                >
                  {option.label} ({formatNumberId(sourceCounts[option.value])})
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <span className="mr-1 inline-flex items-center gap-1.5 text-xs font-medium text-dark_teal-500 dark:text-dark_teal-800">
                <FontAwesomeIcon icon={DASHBOARD_ICONS.filter} className="h-3 w-3" />
                <span>Kategori:</span>
              </span>
              {CATEGORY_FILTER_OPTIONS.map((option) => (
                <button
                  key={option.value}
                  type="button"
                  aria-pressed={filterState.category === option.value}
                  onClick={() => onCategoryChange(option.value)}
                  className={getLogsFilterButtonClass(filterState.category === option.value)}
                >
                  {option.label}
                </button>
              ))}
            </div>
          </div>

          <label className="relative flex w-full items-center lg:max-w-xs">
            <FontAwesomeIcon
              icon={DASHBOARD_ICONS.search}
              className="pointer-events-none absolute left-3 h-3.5 w-3.5 text-dark_teal-400 dark:text-dark_teal-700"
            />
            <input
              type="search"
              value={filterState.searchQuery}
              onChange={(event) => onSearchChange(event.target.value)}
              placeholder="Cari folder, aktor, atau ringkasan..."
              aria-label="Cari aktivitas workspace"
              className="min-h-[2.75rem] w-full rounded-lg border border-dark_teal-900 bg-mint_cream-800 py-2 pl-9 pr-3 text-xs text-dark_teal-100 placeholder:text-dark_teal-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-strong_cyan-500 dark:border-dark_teal-400 dark:bg-dark_teal-300 dark:text-mint_cream-500 dark:placeholder:text-dark_teal-700 sm:text-sm"
            />
          </label>
        </div>
      </section>

      {filteredEntries.length === 0 ? (
        <LogsEmptyFilterState
          message="Tidak ditemukan aktivitas workspace yang sesuai dengan filter atau kata kunci aktif."
          onReset={onResetFilters}
        />
      ) : (
        <section
          aria-label="Daftar aktivitas workspace ringkas"
          className="flex w-full flex-col gap-2.5"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-dark_teal-500 dark:text-dark_teal-800">
            <p>
              Menampilkan {formatNumberId(pagination.startIndex)}-
              {formatNumberId(pagination.endIndex)} dari {formatNumberId(filteredEntries.length)}{" "}
              aktivitas terfilter (total {formatNumberId(entries.length)})
            </p>
            <p className="font-mono text-[0.75rem]">
              Atribusi: Agent {formatNumberId(sourceCounts.agent)} | Manual User{" "}
              {formatNumberId(sourceCounts.manual)} | Sistem {formatNumberId(sourceCounts.system)}
            </p>
          </div>
          {pagination.pageItems.map((entry) => {
            const sourceMeta = ACTIVITY_SOURCE_META[entry.source] ?? ACTIVITY_SOURCE_META.system;
            const categoryMeta =
              ACTIVITY_CATEGORY_META[entry.category] ?? ACTIVITY_CATEGORY_META.folder;
            const timestampText =
              entry.timestampWib?.trim() ||
              formatTimestampWib(entry.timestamp, "Waktu tidak tersedia");

            return (
              <article
                key={entry.id}
                className="flex w-full flex-col gap-2 rounded-xl border border-dark_teal-900 bg-mint_cream-900/90 p-3.5 backdrop-blur-md dark:border-dark_teal-400 dark:bg-dark_teal-200/90 sm:p-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 font-semibold ${sourceMeta.badgeClass}`}
                    >
                      <FontAwesomeIcon icon={sourceMeta.icon} className="h-2.5 w-2.5" />
                      <span>{sourceMeta.label}</span>
                    </span>
                    <span className="inline-flex items-center gap-1 rounded-md border border-dark_teal-700/40 bg-mint_cream-800 px-2 py-0.5 font-medium text-dark_teal-400 dark:border-dark_teal-500/50 dark:bg-dark_teal-300 dark:text-dark_teal-900">
                      <FontAwesomeIcon icon={categoryMeta.icon} className="h-2.5 w-2.5" />
                      <span>{categoryMeta.label}</span>
                    </span>
                    <span className="rounded bg-mint_cream-800 px-1.5 py-0.5 font-mono text-[0.7rem] font-semibold text-dark_teal-200 dark:bg-dark_teal-300 dark:text-mint_cream-500">
                      {entry.folderName}
                    </span>
                    <span className="font-medium text-dark_teal-500 dark:text-dark_teal-800">
                      {entry.actorName}
                    </span>
                  </div>
                  <time
                    dateTime={entry.timestamp?.trim() || undefined}
                    className="whitespace-nowrap font-mono text-[0.75rem] text-dark_teal-400 dark:text-dark_teal-800"
                  >
                    {timestampText}
                  </time>
                </div>
                <p className="break-words text-xs leading-relaxed text-dark_teal-100 dark:text-mint_cream-500 sm:text-sm">
                  {entry.summary}
                </p>
              </article>
            );
          })}
          <MonitoringPagination
            currentPage={pagination.currentPage}
            totalPages={pagination.totalPages}
            totalItems={filteredEntries.length}
            startIndex={pagination.startIndex}
            endIndex={pagination.endIndex}
            itemLabel="aktivitas workspace"
            onPageChange={onPageChange}
          />
        </section>
      )}
    </RuntimeStatusGuard>
  );
}
