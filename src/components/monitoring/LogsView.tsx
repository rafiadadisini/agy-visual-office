"use client";

import type { KeyboardEvent, ReactNode } from "react";
import { useId, useMemo, useRef, useState } from "react";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { useLocale } from "@/components/LocaleProvider";
import { LogsActivityTab } from "@/components/monitoring/LogsActivityTab";
import { LogsRawTab } from "@/components/monitoring/LogsRawTab";
import { RuntimeMetaBar } from "@/components/monitoring/RuntimeMetaBar";
import {
  getLogsTabs,
  INITIAL_RUNTIME_LOGS_FILTER,
  INITIAL_WORKSPACE_ACTIVITY_FILTER,
  type LogsTabId,
  type RuntimeLogsFilterState,
  type WorkspaceActivityFilterState,
} from "@/components/monitoring/logsFilterUtils";
import { formatNumberId } from "@/components/monitoring/runtimeViewUtils";
import { useRuntimeStream } from "@/lib/runtime/useRuntimeStream";

/**
 * Merender tampilan pemantauan Log Runtime dan Aktivitas Workspace dengan navigasi tab aksesibel serta state filter persisten.
 */
export function LogsView(): ReactNode {
  const { locale, t } = useLocale();
  const { snapshot, isLoading, streamError } = useRuntimeStream();
  const [activeTab, setActiveTab] = useState<LogsTabId>("runtime");
  const [runtimeFilter, setRuntimeFilter] = useState<RuntimeLogsFilterState>(
    INITIAL_RUNTIME_LOGS_FILTER,
  );
  const [activityFilter, setActivityFilter] = useState<WorkspaceActivityFilterState>(
    INITIAL_WORKSPACE_ACTIVITY_FILTER,
  );

  const tabBaseId = useId();
  const tabRefs = useRef<Record<LogsTabId, HTMLButtonElement | null>>({
    runtime: null,
    workspace: null,
  });

  const logsTabs = useMemo(() => getLogsTabs(t.monitoring.logs), [t.monitoring.logs]);
  const isWorkspaceTab = activeTab === "workspace";

  /**
   * Memindahkan fokus dan seleksi tab menggunakan tombol arah keyboard sesuai pola tablist ARIA.
   */
  const handleTabKeyDown = (event: KeyboardEvent<HTMLButtonElement>, currentIndex: number): void => {
    const tabCount = logsTabs.length;
    let nextIndex: number | null = null;

    if (event.key === "ArrowRight") {
      nextIndex = (currentIndex + 1) % tabCount;
    } else if (event.key === "ArrowLeft") {
      nextIndex = (currentIndex - 1 + tabCount) % tabCount;
    } else if (event.key === "Home") {
      nextIndex = 0;
    } else if (event.key === "End") {
      nextIndex = tabCount - 1;
    }

    if (nextIndex === null) {
      return;
    }

    event.preventDefault();
    const targetTab = logsTabs[nextIndex];
    setActiveTab(targetTab.id);
    tabRefs.current[targetTab.id]?.focus();
  };

  return (
    <div className="flex w-full flex-col gap-5">
      <div
        role="tablist"
        aria-label={t.monitoring.logs.tablistAriaLabel}
        className="flex flex-nowrap items-center gap-1 overflow-x-auto border-b border-dark_teal-900 dark:border-dark_teal-400"
      >
        {logsTabs.map((tab, index) => {
          const isSelected = activeTab === tab.id;
          const tabId = `${tabBaseId}-tab-${tab.id}`;
          const panelId = `${tabBaseId}-panel-${tab.id}`;
          const itemCount =
            tab.id === "runtime"
              ? snapshot?.logs.entries.length
              : snapshot?.workspaceActivities.entries.length;

          return (
            <button
              key={tab.id}
              ref={(element) => {
                tabRefs.current[tab.id] = element;
              }}
              id={tabId}
              type="button"
              role="tab"
              aria-selected={isSelected}
              aria-controls={panelId}
              tabIndex={isSelected ? 0 : -1}
              onClick={() => setActiveTab(tab.id)}
              onKeyDown={(event) => handleTabKeyDown(event, index)}
              className={`relative inline-flex min-h-[2.75rem] shrink-0 items-center gap-2 border-b-2 px-4 py-2.5 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-strong_cyan-500 sm:text-sm ${
                isSelected
                  ? "border-dark_teal-500 bg-mint_cream-900/70 text-dark_teal-100 dark:border-strong_cyan-500 dark:bg-dark_teal-200/70 dark:text-mint_cream-500"
                  : "border-transparent text-dark_teal-500 hover:text-dark_teal-100 dark:text-dark_teal-800 dark:hover:text-mint_cream-500"
              }`}
            >
              <FontAwesomeIcon icon={tab.icon} className="h-3.5 w-3.5" />
              <span>{tab.label}</span>
              {typeof itemCount === "number" && (
                <span className="rounded-md border border-dark_teal-700/30 bg-mint_cream-800 px-1.5 py-0.5 text-[0.7rem] font-medium text-dark_teal-500 dark:border-dark_teal-500/40 dark:bg-dark_teal-300 dark:text-dark_teal-800">
                  {formatNumberId(itemCount, locale)}
                </span>
              )}
            </button>
          );
        })}
      </div>

      <div
        id={`${tabBaseId}-panel-runtime`}
        role="tabpanel"
        aria-labelledby={`${tabBaseId}-tab-runtime`}
        hidden={isWorkspaceTab}
        className={isWorkspaceTab ? "hidden" : "flex w-full flex-col gap-5"}
      >
        {!isWorkspaceTab && (
          <>
            <RuntimeMetaBar
              snapshot={snapshot}
              isLoading={isLoading}
              streamError={streamError}
              contextNote={snapshot?.logs.note}
            />
            <LogsRawTab
              snapshot={snapshot}
              isLoading={isLoading}
              streamError={streamError}
              filterState={runtimeFilter}
              onLevelChange={(level) =>
                setRuntimeFilter((prev) => ({ ...prev, level, page: 1 }))
              }
              onAgentChange={(agent) =>
                setRuntimeFilter((prev) => ({ ...prev, agent, page: 1 }))
              }
              onSearchChange={(searchQuery) =>
                setRuntimeFilter((prev) => ({ ...prev, searchQuery, page: 1 }))
              }
              onPageChange={(page) => setRuntimeFilter((prev) => ({ ...prev, page }))}
              onResetFilters={() => setRuntimeFilter(INITIAL_RUNTIME_LOGS_FILTER)}
            />
          </>
        )}
      </div>

      <div
        id={`${tabBaseId}-panel-workspace`}
        role="tabpanel"
        aria-labelledby={`${tabBaseId}-tab-workspace`}
        hidden={!isWorkspaceTab}
        className={!isWorkspaceTab ? "hidden" : "flex w-full flex-col gap-5"}
      >
        {isWorkspaceTab && (
          <>
            <RuntimeMetaBar
              snapshot={snapshot}
              isLoading={isLoading}
              streamError={streamError}
              contextNote={snapshot?.workspaceActivities.note}
            />
            <LogsActivityTab
              snapshot={snapshot}
              isLoading={isLoading}
              streamError={streamError}
              filterState={activityFilter}
              onSourceChange={(source) =>
                setActivityFilter((prev) => ({ ...prev, source, page: 1 }))
              }
              onCategoryChange={(category) =>
                setActivityFilter((prev) => ({ ...prev, category, page: 1 }))
              }
              onSearchChange={(searchQuery) =>
                setActivityFilter((prev) => ({ ...prev, searchQuery, page: 1 }))
              }
              onPageChange={(page) => setActivityFilter((prev) => ({ ...prev, page }))}
              onResetFilters={() => setActivityFilter(INITIAL_WORKSPACE_ACTIVITY_FILTER)}
            />
          </>
        )}
      </div>
    </div>
  );
}
