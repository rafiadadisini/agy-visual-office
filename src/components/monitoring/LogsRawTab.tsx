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
  ALL_FILTER_KEY,
  extractAvailableLogAgents,
  extractAvailableLogLevels,
  filterRuntimeLogs,
  formatLogAgentLabel,
  getLogsFilterButtonClass,
  LOGS_PAGE_SIZE,
  type RuntimeLogsFilterState,
} from "@/components/monitoring/logsFilterUtils";
import {
  formatLocalTimestamp,
  formatNumberId,
  getStatusPillClass,
} from "@/components/monitoring/runtimeViewUtils";
import { formatTemplate } from "@/lib/i18n";
import { DASHBOARD_ICONS } from "@/lib/icons";
import type { LogEntry, RuntimeSnapshot } from "@/lib/runtime/types";

const EMPTY_LOG_ENTRIES: readonly LogEntry[] = [];

/**
 * Mendefinisikan properti untuk tab Log Runtime dengan state filter yang dikelola oleh komponen induk.
 */
export interface LogsRawTabProps {
  snapshot: RuntimeSnapshot | null;
  isLoading: boolean;
  streamError: string | null;
  filterState: RuntimeLogsFilterState;
  onLevelChange: (level: string) => void;
  onAgentChange: (agentId: string) => void;
  onSearchChange: (searchQuery: string) => void;
  onPageChange: (page: number) => void;
  onResetFilters: () => void;
}

/**
 * Merender konten tab Log Runtime lengkap dengan filter level, filter agent, pencarian teks, dan pagination.
 */
export function LogsRawTab({
  snapshot,
  isLoading,
  streamError,
  filterState,
  onLevelChange,
  onAgentChange,
  onSearchChange,
  onPageChange,
  onResetFilters,
}: Readonly<LogsRawTabProps>): ReactNode {
  const { locale, t } = useLocale();
  const rawText = t.monitoring.logs.runtime;
  const entries = snapshot?.logs.entries ?? EMPTY_LOG_ENTRIES;

  const availableLevels = useMemo(() => extractAvailableLogLevels(entries), [entries]);
  const availableAgents = useMemo(
    () => extractAvailableLogAgents(entries, locale, t.common.states.unknown),
    [entries, locale, t.common.states.unknown],
  );

  const effectiveLevel = availableLevels.includes(filterState.level)
    ? filterState.level
    : ALL_FILTER_KEY;
  const effectiveAgent = availableAgents.some((agent) => agent.id === filterState.agent)
    ? filterState.agent
    : ALL_FILTER_KEY;

  const filteredEntries = useMemo(
    () => filterRuntimeLogs(entries, effectiveLevel, effectiveAgent, filterState.searchQuery),
    [entries, effectiveLevel, effectiveAgent, filterState.searchQuery],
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
      isEmpty={!snapshot?.logs.available || entries.length === 0}
      waitingTitle={rawText.waitingTitle}
      waitingDescription={rawText.waitingDescription}
      errorTitle={rawText.errorTitle}
      errorFallbackDescription={rawText.errorFallbackDescription}
      emptyTitle={rawText.emptyTitle}
      emptyDescription={snapshot?.logs.note ?? rawText.emptyDescriptionFallback}
    >
      <section
        aria-label={rawText.filterAriaLabel}
        className="flex flex-col gap-3 rounded-xl border border-dark_teal-900 bg-mint_cream-900/90 p-4 backdrop-blur-md dark:border-dark_teal-400 dark:bg-dark_teal-200/90"
      >
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-col gap-2.5">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="mr-1 inline-flex items-center gap-1.5 text-xs font-medium text-dark_teal-500 dark:text-dark_teal-800">
                <FontAwesomeIcon icon={DASHBOARD_ICONS.filter} className="h-3 w-3" />
                <span>{rawText.levelLabel}</span>
              </span>
              <button
                type="button"
                aria-pressed={effectiveLevel === ALL_FILTER_KEY}
                onClick={() => onLevelChange(ALL_FILTER_KEY)}
                className={getLogsFilterButtonClass(effectiveLevel === ALL_FILTER_KEY)}
              >
                {formatTemplate(rawText.allCountTemplate, {
                  count: formatNumberId(entries.length, locale),
                })}
              </button>
              {availableLevels.map((level) => (
                <button
                  key={level}
                  type="button"
                  aria-pressed={effectiveLevel === level}
                  onClick={() => onLevelChange(level)}
                  className={getLogsFilterButtonClass(effectiveLevel === level)}
                >
                  {level}
                </button>
              ))}
            </div>

            {availableAgents.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="mr-1 inline-flex items-center gap-1.5 text-xs font-medium text-dark_teal-500 dark:text-dark_teal-800">
                  <FontAwesomeIcon icon={DASHBOARD_ICONS.agent} className="h-3 w-3" />
                  <span>{rawText.agentLabel}</span>
                </span>
                <button
                  type="button"
                  aria-pressed={effectiveAgent === ALL_FILTER_KEY}
                  onClick={() => onAgentChange(ALL_FILTER_KEY)}
                  className={getLogsFilterButtonClass(effectiveAgent === ALL_FILTER_KEY)}
                >
                  {rawText.allAgents}
                </button>
                {availableAgents.map((agent) => (
                  <button
                    key={agent.id}
                    type="button"
                    aria-pressed={effectiveAgent === agent.id}
                    onClick={() => onAgentChange(agent.id)}
                    className={getLogsFilterButtonClass(effectiveAgent === agent.id)}
                  >
                    {agent.label}
                  </button>
                ))}
              </div>
            )}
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
              placeholder={rawText.searchPlaceholder}
              aria-label={rawText.searchAriaLabel}
              className="min-h-[2.75rem] w-full rounded-lg border border-dark_teal-900 bg-mint_cream-800 py-2 pl-9 pr-3 text-xs text-dark_teal-100 placeholder:text-dark_teal-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-strong_cyan-500 dark:border-dark_teal-400 dark:bg-dark_teal-300 dark:text-mint_cream-500 dark:placeholder:text-dark_teal-700 sm:text-sm"
            />
          </label>
        </div>
      </section>

      {filteredEntries.length === 0 ? (
        <LogsEmptyFilterState message={rawText.emptyFilterMessage} onReset={onResetFilters} />
      ) : (
        <section aria-label={rawText.listAriaLabel} className="flex w-full flex-col gap-2.5">
          <p className="text-xs text-dark_teal-500 dark:text-dark_teal-800">
            {formatTemplate(rawText.showingTemplate, {
              start: formatNumberId(pagination.startIndex, locale),
              end: formatNumberId(pagination.endIndex, locale),
              filtered: formatNumberId(filteredEntries.length, locale),
              total: formatNumberId(entries.length, locale),
            })}
          </p>
          {pagination.pageItems.map((entry) => {
            const agentLabel = formatLogAgentLabel(
              entry.agentName ?? "",
              entry.agentId ?? "",
              t.common.states.unknown,
            );
            const sessionBadgeText = entry.sessionLabel?.trim() || entry.conversationId?.trim();
            const timestampText = formatLocalTimestamp(
              entry.timestamp,
              snapshot?.timezone,
              rawText.timeUnavailable,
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
                      className={`inline-flex items-center rounded-md border px-2 py-0.5 font-semibold uppercase ${getStatusPillClass(entry.level)}`}
                    >
                      {entry.level}
                    </span>
                    <span
                      title={entry.agentId || undefined}
                      className="inline-flex items-center gap-1.5 rounded-md border border-strong_cyan-400/50 bg-strong_cyan-900 px-2 py-0.5 font-semibold text-strong_cyan-100 dark:border-strong_cyan-500/40 dark:bg-strong_cyan-100/60 dark:text-strong_cyan-600"
                    >
                      <FontAwesomeIcon icon={DASHBOARD_ICONS.agent} className="h-2.5 w-2.5" />
                      <span>{agentLabel}</span>
                    </span>
                    {sessionBadgeText && (
                      <span
                        title={entry.conversationId || undefined}
                        className="inline-flex items-center gap-1 rounded-md border border-dark_teal-700/40 bg-mint_cream-800 px-2 py-0.5 font-medium text-dark_teal-400 dark:border-dark_teal-500/50 dark:bg-dark_teal-300 dark:text-dark_teal-900"
                      >
                        <FontAwesomeIcon icon={DASHBOARD_ICONS.runtimeChip} className="h-2.5 w-2.5" />
                        <span className="max-w-[16rem] truncate">{sessionBadgeText}</span>
                      </span>
                    )}
                    <span className="font-medium text-dark_teal-500 dark:text-dark_teal-800">
                      {entry.source}
                    </span>
                    <span className="font-mono text-[0.7rem] text-dark_teal-400 dark:text-dark_teal-700">
                      #{entry.id}
                    </span>
                  </div>
                  <time
                    dateTime={entry.timestamp?.trim() || undefined}
                    className="whitespace-nowrap font-mono text-[0.75rem] text-dark_teal-400 dark:text-dark_teal-800"
                  >
                    {timestampText}
                  </time>
                </div>
                <p className="break-words font-mono text-xs leading-relaxed text-dark_teal-100 dark:text-mint_cream-500 sm:text-sm">
                  {entry.message}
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
            itemLabel={rawText.itemLabel}
            onPageChange={onPageChange}
          />
        </section>
      )}
    </RuntimeStatusGuard>
  );
}
