"use client";

import type { ReactNode } from "react";
import { useMemo } from "react";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { useLocale } from "@/components/LocaleProvider";
import { LogsEmptyFilterState } from "@/components/monitoring/LogsEmptyFilterState";
import {
  MonitoringPagination,
  paginateMonitoringItems,
} from "@/components/monitoring/MonitoringPagination";
import { RuntimeStatusGuard } from "@/components/monitoring/RuntimeStatusGuard";
import {
  type ActivityCategoryFilter,
  type ActivitySourceFilter,
  countActivitySources,
  filterWorkspaceActivities,
  getActivityCategoryMeta,
  getActivitySourceMeta,
  getCategoryFilterOptions,
  getLogsFilterButtonClass,
  getSourceFilterOptions,
  LOGS_PAGE_SIZE,
  type WorkspaceActivityFilterState,
} from "@/components/monitoring/logsFilterUtils";
import { formatLocalTimestamp, formatNumberId } from "@/components/monitoring/runtimeViewUtils";
import { formatTemplate } from "@/lib/i18n";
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
  const { locale, t } = useLocale();
  const wsText = t.monitoring.logs.workspace;
  const entries = snapshot?.workspaceActivities.entries ?? EMPTY_ACTIVITY_ENTRIES;

  const sourceOptions = useMemo(() => getSourceFilterOptions(wsText), [wsText]);
  const categoryOptions = useMemo(() => getCategoryFilterOptions(wsText), [wsText]);
  const sourceMetaMap = useMemo(() => getActivitySourceMeta(wsText), [wsText]);
  const categoryMetaMap = useMemo(() => getActivityCategoryMeta(wsText), [wsText]);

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
      waitingTitle={wsText.waitingTitle}
      waitingDescription={wsText.waitingDescription}
      errorTitle={wsText.errorTitle}
      errorFallbackDescription={wsText.errorFallbackDescription}
      emptyTitle={wsText.emptyTitle}
      emptyDescription={snapshot?.workspaceActivities.note ?? wsText.emptyDescriptionFallback}
    >
      <section
        aria-label={wsText.filterAriaLabel}
        className="flex flex-col gap-3 rounded-xl border border-dark_teal-900 bg-mint_cream-900/90 p-4 backdrop-blur-md dark:border-dark_teal-400 dark:bg-dark_teal-200/90"
      >
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-col gap-2.5 sm:flex-row sm:flex-wrap sm:items-center sm:gap-4">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="mr-1 inline-flex items-center gap-1.5 text-xs font-medium text-dark_teal-500 dark:text-dark_teal-800">
                <FontAwesomeIcon icon={DASHBOARD_ICONS.user} className="h-3 w-3" />
                <span>{wsText.sourceLabel}</span>
              </span>
              {sourceOptions.map((option) => (
                <button
                  key={option.value}
                  type="button"
                  aria-pressed={filterState.source === option.value}
                  onClick={() => onSourceChange(option.value)}
                  className={getLogsFilterButtonClass(filterState.source === option.value)}
                >
                  {option.label} ({formatNumberId(sourceCounts[option.value], locale)})
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <span className="mr-1 inline-flex items-center gap-1.5 text-xs font-medium text-dark_teal-500 dark:text-dark_teal-800">
                <FontAwesomeIcon icon={DASHBOARD_ICONS.filter} className="h-3 w-3" />
                <span>{wsText.categoryLabel}</span>
              </span>
              {categoryOptions.map((option) => (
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
              placeholder={wsText.searchPlaceholder}
              aria-label={wsText.searchAriaLabel}
              className="min-h-[2.75rem] w-full rounded-lg border border-dark_teal-900 bg-mint_cream-800 py-2 pl-9 pr-3 text-xs text-dark_teal-100 placeholder:text-dark_teal-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-strong_cyan-500 dark:border-dark_teal-400 dark:bg-dark_teal-300 dark:text-mint_cream-500 dark:placeholder:text-dark_teal-700 sm:text-sm"
            />
          </label>
        </div>
      </section>

      {filteredEntries.length === 0 ? (
        <LogsEmptyFilterState message={wsText.emptyFilterMessage} onReset={onResetFilters} />
      ) : (
        <section aria-label={wsText.listAriaLabel} className="flex w-full flex-col gap-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-dark_teal-500 dark:text-dark_teal-800">
            <p>
              {formatTemplate(wsText.showingTemplate, {
                start: formatNumberId(pagination.startIndex, locale),
                end: formatNumberId(pagination.endIndex, locale),
                filtered: formatNumberId(filteredEntries.length, locale),
                total: formatNumberId(entries.length, locale),
              })}
            </p>
            <p className="font-mono text-[0.75rem]">
              {formatTemplate(wsText.attributionTemplate, {
                agent: formatNumberId(sourceCounts.agent, locale),
                manual: formatNumberId(sourceCounts.manual, locale),
                system: formatNumberId(sourceCounts.system, locale),
              })}
            </p>
          </div>
          {pagination.pageItems.map((entry) => {
            const sourceMeta = sourceMetaMap[entry.source] ?? sourceMetaMap.system;
            const categoryMeta = categoryMetaMap[entry.category] ?? categoryMetaMap.folder;
            const timestampText = formatLocalTimestamp(
              entry.timestamp,
              snapshot?.timezone,
              wsText.timeUnavailable,
              locale,
            );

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
            itemLabel={wsText.itemLabel}
            onPageChange={onPageChange}
          />
        </section>
      )}
    </RuntimeStatusGuard>
  );
}
