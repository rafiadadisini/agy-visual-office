"use client";

import type { ReactNode } from "react";
import { useMemo } from "react";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { useLocale } from "@/components/LocaleProvider";
import { RuntimeMetaBar } from "@/components/monitoring/RuntimeMetaBar";
import { RuntimeStatusGuard } from "@/components/monitoring/RuntimeStatusGuard";
import {
  formatLatencyMs,
  formatLocalTimestamp,
  formatNumberId,
  formatPercentageId,
  getStatusPillClass,
} from "@/components/monitoring/runtimeViewUtils";
import { formatTemplate } from "@/lib/i18n";
import { DASHBOARD_ICONS } from "@/lib/icons";
import type { DelegationTreeNode, ProgressItem } from "@/lib/runtime/types";
import { useRuntimeStream } from "@/lib/runtime/useRuntimeStream";

const EMPTY_PROGRESS_ITEMS: readonly ProgressItem[] = [];
const EMPTY_DELEGATION_TREE: readonly DelegationTreeNode[] = [];

/**
 * Membatasi nilai persentase agar berada pada rentang 0 sampai 100 untuk lebar batang progres.
 */
function clampPercentage(value: number): number {
  return Math.max(0, Math.min(100, Math.round(value)));
}

/**
 * Memeriksa apakah status satu item checklist menandakan langkah telah selesai dikerjakan.
 */
function isChecklistItemDone(status: string): boolean {
  const normalized = status.trim().toLowerCase();
  return (
    normalized.includes("done") ||
    normalized.includes("complete") ||
    normalized.includes("success")
  );
}

/**
 * Mengembalikan kelas warna dot indikator status checklist dengan kontras mode terang minimal 3:1.
 */
function getChecklistDotClass(status: string): string {
  const normalized = status.trim().toLowerCase();
  if (
    normalized.includes("error") ||
    normalized.includes("fail") ||
    normalized.includes("fatal") ||
    normalized.includes("reject")
  ) {
    return "text-grapefruit_pink-300 dark:text-grapefruit_pink-500";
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
    return "text-royal_gold-200 dark:text-royal_gold-500";
  }
  if (isChecklistItemDone(status) || normalized.includes("ok")) {
    return "text-strong_cyan-200 dark:text-strong_cyan-500";
  }
  return "text-dark_teal-500 dark:text-dark_teal-800";
}

/**
 * Mengembalikan kelas indentasi Tailwind sesuai kedalaman simpul pohon delegasi dengan batas aman pada layar seluler.
 */
function getDepthIndentClass(depth: number): string {
  if (depth <= 0) return "ml-0";
  if (depth === 1) return "ml-4 sm:ml-6";
  if (depth === 2) return "ml-8 sm:ml-12";
  if (depth === 3) return "ml-8 sm:ml-16";
  return "ml-8 sm:ml-20";
}

/**
 * Merender banner tugas aktif saat ini secara terpusat agar tidak terjadi duplikasi markup pada kondisi kosong maupun terisi.
 */
function ActiveTaskBanner({ title }: Readonly<{ title: string | null }>): ReactNode {
  const { t } = useLocale();
  const cleanTitle = title?.trim();
  if (!cleanTitle) {
    return null;
  }

  return (
    <section
      aria-label={t.monitoring.progress.activeTaskAriaLabel}
      className="flex items-start gap-3 rounded-xl border border-strong_cyan-400/50 bg-strong_cyan-900/50 p-4 backdrop-blur-md dark:border-strong_cyan-500/40 dark:bg-strong_cyan-100/20"
    >
      <FontAwesomeIcon
        icon={DASHBOARD_ICONS.activeBolt}
        className="mt-0.5 h-4 w-4 shrink-0 text-strong_cyan-200 dark:text-strong_cyan-500"
      />
      <div className="min-w-0 flex-1">
        <p className="text-[0.7rem] font-semibold uppercase tracking-wide text-strong_cyan-100 dark:text-strong_cyan-500">
          {t.monitoring.progress.activeTaskLabel}
        </p>
        <h2 className="mt-0.5 break-words text-sm font-semibold text-dark_teal-100 dark:text-mint_cream-500 sm:text-base">
          {cleanTitle}
        </h2>
      </div>
    </section>
  );
}

/**
 * Merender tampilan pemantauan Progress real-time berisi ringkasan rata-rata, checklist aktif, pohon delegasi, dan daftar sesi.
 */
export function ProgressView(): ReactNode {
  const { locale, t } = useLocale();
  const progressText = t.monitoring.progress;
  const { snapshot, isLoading, streamError } = useRuntimeStream();
  const items = snapshot?.progress.items ?? EMPTY_PROGRESS_ITEMS;
  const activeChecklist = snapshot?.activeChecklist ?? null;
  const activeTaskTitle = snapshot?.activeTaskTitle ?? null;
  const delegationTree = snapshot?.delegationTree ?? EMPTY_DELEGATION_TREE;

  const summary = useMemo(() => {
    let completedItems = 0;
    let totalCompletedSteps = 0;
    let totalSteps = 0;
    let percentageSum = 0;
    let percentageCount = 0;

    for (const item of items) {
      if (item.percentage >= 100) {
        completedItems += 1;
      }
      totalCompletedSteps += item.completedSteps;
      totalSteps += item.totalSteps;
      if (item.totalSteps > 0 && Number.isFinite(item.percentage)) {
        percentageSum += item.percentage;
        percentageCount += 1;
      }
    }

    const telemetryPercentage = snapshot?.telemetry.progress.percentage;
    const rawAverage =
      items.length === 0
        ? null
        : typeof telemetryPercentage === "number" && Number.isFinite(telemetryPercentage)
          ? telemetryPercentage
          : percentageCount > 0
            ? percentageSum / percentageCount
            : null;

    return {
      averagePercentage:
        rawAverage !== null && Number.isFinite(rawAverage) ? clampPercentage(rawAverage) : null,
      completedItems,
      totalCompletedSteps,
      totalSteps,
    };
  }, [items, snapshot?.telemetry.progress.percentage]);

  const hasProgressItems = Boolean(snapshot?.progress.available && items.length > 0);
  const hasAnyProgressData =
    hasProgressItems || activeChecklist !== null || delegationTree.length > 0;

  /**
   * Merender rincian metrik progres, checklist milestone aktif, pohon delegasi agent, dan daftar progres sesi.
   */
  const renderProgressBody = (): ReactNode => {
    const completedChecklistCount = activeChecklist
      ? activeChecklist.items.filter((item) => isChecklistItemDone(item.status)).length
      : 0;

    const metricCards = [
      {
        label: progressText.cards.avgProgress,
        value:
          summary.averagePercentage !== null
            ? formatPercentageId(summary.averagePercentage, locale)
            : "-",
        note:
          snapshot?.telemetry.progress.summary ||
          (summary.averagePercentage !== null
            ? progressText.cards.avgNoteAllSessions
            : progressText.cards.avgNoteUnavailable),
        icon: DASHBOARD_ICONS.progressBar,
      },
      {
        label: progressText.cards.totalSessions,
        value: formatNumberId(items.length, locale),
        note:
          items.length > 0
            ? formatTemplate(progressText.cards.totalSessionsNoteTemplate, {
                count: formatNumberId(summary.completedItems, locale),
              })
            : progressText.cards.totalSessionsEmptyNote,
        icon: DASHBOARD_ICONS.progress,
      },
      {
        label: progressText.cards.stepRatio,
        value:
          summary.totalSteps > 0
            ? `${formatNumberId(summary.totalCompletedSteps, locale)} / ${formatNumberId(summary.totalSteps, locale)}`
            : "-",
        note:
          summary.totalSteps > 0
            ? progressText.cards.stepRatioNote
            : progressText.cards.stepRatioEmptyNote,
        icon: DASHBOARD_ICONS.activeBolt,
      },
    ] as const;

    return (
      <>
        <ActiveTaskBanner title={activeTaskTitle} />

        <section
          aria-label={progressText.summaryAriaLabel}
          className="grid grid-cols-1 gap-3 sm:grid-cols-3"
        >
          {metricCards.map((card) => (
            <article
              key={card.label}
              className="flex min-w-0 flex-col gap-1.5 rounded-xl border border-dark_teal-900 bg-mint_cream-900/90 p-4 backdrop-blur-md dark:border-dark_teal-400 dark:bg-dark_teal-200/90"
            >
              <div className="flex items-center justify-between gap-2 text-xs font-medium text-dark_teal-500 dark:text-dark_teal-800">
                <span className="truncate">{card.label}</span>
                <FontAwesomeIcon
                  icon={card.icon}
                  className="h-3.5 w-3.5 shrink-0 text-strong_cyan-200 dark:text-strong_cyan-500"
                />
              </div>
              <p className="truncate text-xl font-semibold text-dark_teal-100 dark:text-mint_cream-500">
                {card.value}
              </p>
              <p className="truncate text-xs text-dark_teal-400 dark:text-dark_teal-800">
                {card.note}
              </p>
            </article>
          ))}
        </section>

        {activeChecklist && (
          <section
            aria-label={progressText.checklist.sectionAriaLabel}
            className="flex w-full flex-col gap-3 rounded-xl border border-dark_teal-900 bg-mint_cream-900/90 p-4 backdrop-blur-md dark:border-dark_teal-400 dark:bg-dark_teal-200/90 sm:p-5"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-dark_teal-900 pb-3 dark:border-dark_teal-400">
              <div className="flex min-w-0 items-center gap-2">
                <FontAwesomeIcon
                  icon={DASHBOARD_ICONS.progress}
                  className="h-4 w-4 shrink-0 text-strong_cyan-200 dark:text-strong_cyan-500"
                />
                <div className="min-w-0">
                  <p className="text-[0.7rem] font-semibold uppercase tracking-wide text-dark_teal-500 dark:text-dark_teal-800">
                    {progressText.checklist.kicker}
                  </p>
                  <h2 className="break-words text-sm font-semibold text-dark_teal-100 dark:text-mint_cream-500 sm:text-base">
                    {activeChecklist.title}
                  </h2>
                </div>
              </div>
              <span className="shrink-0 rounded-lg border border-strong_cyan-400/50 bg-strong_cyan-900 px-2.5 py-0.5 text-xs font-semibold text-strong_cyan-100 dark:border-strong_cyan-500/40 dark:bg-strong_cyan-100/60 dark:text-strong_cyan-600">
                {formatTemplate(progressText.checklist.completedTemplate, {
                  done: formatNumberId(completedChecklistCount, locale),
                  total: formatNumberId(activeChecklist.items.length, locale),
                })}
              </span>
            </div>

            {activeChecklist.items.length === 0 ? (
              <p className="text-xs text-dark_teal-500 dark:text-dark_teal-800">
                {progressText.checklist.emptyItems}
              </p>
            ) : (
              <ul className="flex flex-col gap-2">
                {activeChecklist.items.map((step, index) => {
                  const isDone = isChecklistItemDone(step.status);
                  return (
                    <li
                      key={`${step.title}-${index}`}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-dark_teal-900 bg-mint_cream-800 px-3 py-2 dark:border-dark_teal-400 dark:bg-dark_teal-300"
                    >
                      <div className="flex min-w-0 flex-1 items-center gap-2.5">
                        <span
                          className={`inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full border text-[0.65rem] ${
                            isDone
                              ? "border-strong_cyan-200 bg-strong_cyan-200 text-mint_cream-900 dark:border-strong_cyan-500 dark:bg-strong_cyan-500 dark:text-dark_teal-100"
                              : `border-dark_teal-700/50 bg-mint_cream-900 dark:border-dark_teal-500 dark:bg-dark_teal-200 ${getChecklistDotClass(step.status)}`
                          }`}
                        >
                          <FontAwesomeIcon
                            icon={isDone ? DASHBOARD_ICONS.check : DASHBOARD_ICONS.statusDot}
                            className="h-2.5 w-2.5"
                          />
                        </span>
                        <span
                          className={`break-words text-xs font-medium sm:text-sm ${
                            isDone
                              ? "text-dark_teal-400 line-through dark:text-dark_teal-800"
                              : "text-dark_teal-100 dark:text-mint_cream-500"
                          }`}
                        >
                          {step.title}
                        </span>
                      </div>
                      <span
                        className={`inline-flex shrink-0 items-center rounded-lg border px-2 py-0.5 text-[0.7rem] font-medium ${getStatusPillClass(step.status)}`}
                      >
                        {step.status}
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        )}

        {delegationTree.length > 0 && (
          <section
            aria-label={progressText.delegation.sectionAriaLabel}
            className="flex w-full flex-col gap-3 rounded-xl border border-dark_teal-900 bg-mint_cream-900/90 p-4 backdrop-blur-md dark:border-dark_teal-400 dark:bg-dark_teal-200/90 sm:p-5"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-dark_teal-900 pb-3 dark:border-dark_teal-400">
              <div className="flex items-center gap-2">
                <FontAwesomeIcon
                  icon={DASHBOARD_ICONS.focusLayers}
                  className="h-4 w-4 shrink-0 text-strong_cyan-200 dark:text-strong_cyan-500"
                />
                <h2 className="text-sm font-semibold text-dark_teal-100 dark:text-mint_cream-500 sm:text-base">
                  {progressText.delegation.title}
                </h2>
              </div>
              <span className="text-xs text-dark_teal-500 dark:text-dark_teal-800">
                {formatTemplate(progressText.delegation.nodesCountTemplate, {
                  count: formatNumberId(delegationTree.length, locale),
                })}
              </span>
            </div>

            <div className="flex flex-col gap-2">
              {delegationTree.map((node) => (
                <article
                  key={node.conversationId}
                  className={`flex flex-wrap items-center justify-between gap-3 rounded-lg border border-dark_teal-900 bg-mint_cream-800 px-3 py-2.5 dark:border-dark_teal-400 dark:bg-dark_teal-300 ${getDepthIndentClass(node.depth)}`}
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {node.depth > 0 && (
                        <FontAwesomeIcon
                          icon={DASHBOARD_ICONS.chevronRight}
                          className="h-2.5 w-2.5 shrink-0 text-dark_teal-500 dark:text-dark_teal-800"
                        />
                      )}
                      <span className="inline-flex items-center gap-1 rounded-md border border-strong_cyan-400/50 bg-strong_cyan-900/70 px-2 py-0.5 text-[0.7rem] font-semibold text-strong_cyan-100 dark:border-strong_cyan-500/40 dark:bg-strong_cyan-100/40 dark:text-strong_cyan-500">
                        <FontAwesomeIcon icon={DASHBOARD_ICONS.agent} className="h-2.5 w-2.5" />
                        <span>{node.agentId}</span>
                      </span>
                      <span className="text-[0.7rem] text-dark_teal-500 dark:text-dark_teal-800">
                        {formatTemplate(progressText.delegation.depthTemplate, {
                          depth: formatNumberId(node.depth, locale),
                        })}
                      </span>
                    </div>
                    <p className="mt-1 break-words text-xs font-semibold text-dark_teal-100 dark:text-mint_cream-500 sm:text-sm">
                      {node.title}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="rounded-md border border-dark_teal-700/40 bg-mint_cream-900 px-2 py-0.5 font-medium tabular-nums text-dark_teal-400 dark:border-dark_teal-500/50 dark:bg-dark_teal-200 dark:text-dark_teal-900">
                      {formatTemplate(progressText.delegation.stepsTemplate, {
                        count: formatNumberId(node.stepCount, locale),
                      })}
                    </span>
                    <span className="rounded-md border border-dark_teal-700/40 bg-mint_cream-900 px-2 py-0.5 font-medium tabular-nums text-dark_teal-400 dark:border-dark_teal-500/50 dark:bg-dark_teal-200 dark:text-dark_teal-900">
                      {formatTemplate(progressText.delegation.latencyTemplate, {
                        latency: formatLatencyMs(node.avgStepLatencyMs, locale),
                      })}
                    </span>
                    <span
                      className={`inline-flex shrink-0 items-center rounded-lg border px-2 py-0.5 text-[0.7rem] font-medium ${getStatusPillClass(node.status)}`}
                    >
                      {node.status}
                    </span>
                  </div>
                </article>
              ))}
            </div>
          </section>
        )}

        {items.length > 0 && (
          <section
            aria-label={progressText.sessions.sectionAriaLabel}
            className="flex w-full flex-col gap-3"
          >
            {items.map((item) => {
              const hasValidProgress = item.totalSteps > 0 && Number.isFinite(item.percentage);
              const pct = hasValidProgress ? clampPercentage(item.percentage) : null;
              const barColor =
                pct !== null && pct >= 100
                  ? "bg-strong_cyan-200 dark:bg-strong_cyan-500"
                  : "bg-dark_teal-500 dark:bg-royal_gold-500";
              const updatedAtText = formatLocalTimestamp(
                item.updatedAt,
                snapshot?.timezone,
                progressText.sessions.timeUnavailable,
                locale,
              );

              return (
                <article
                  key={item.id}
                  className="flex w-full flex-col gap-3 rounded-xl border border-dark_teal-900 bg-mint_cream-900/90 p-4 backdrop-blur-md dark:border-dark_teal-400 dark:bg-dark_teal-200/90 sm:p-5"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <h2 className="break-words text-sm font-semibold text-dark_teal-100 dark:text-mint_cream-500 sm:text-base">
                        {item.label}
                      </h2>
                      <p className="mt-0.5 text-xs text-dark_teal-500 dark:text-dark_teal-800">
                        {formatTemplate(progressText.sessions.metaTemplate, {
                          source: item.source,
                          updatedAt: updatedAtText,
                        })}
                      </p>
                    </div>
                    <span
                      className={`inline-flex shrink-0 items-center rounded-lg border px-2.5 py-0.5 text-xs font-medium ${getStatusPillClass(item.status)}`}
                    >
                      {item.status}
                    </span>
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <div className="flex items-center justify-between gap-2 text-xs font-medium text-dark_teal-500 dark:text-dark_teal-800">
                      <span>
                        {item.totalSteps > 0
                          ? formatTemplate(progressText.sessions.stepsCompletedTemplate, {
                              done: formatNumberId(item.completedSteps, locale),
                              total: formatNumberId(item.totalSteps, locale),
                            })
                          : progressText.sessions.stepsUnavailable}
                      </span>
                      <span className="font-semibold text-dark_teal-100 dark:text-mint_cream-500">
                        {pct !== null ? formatPercentageId(pct, locale) : "-"}
                      </span>
                    </div>
                    <div
                      role="progressbar"
                      aria-label={formatTemplate(progressText.sessions.progressBarAriaTemplate, {
                        label: item.label,
                      })}
                      aria-valuenow={pct ?? undefined}
                      aria-valuemin={0}
                      aria-valuemax={100}
                      className="h-2.5 w-full overflow-hidden rounded-full bg-dark_teal-900 dark:bg-dark_teal-300"
                    >
                      <div
                        className={`h-full rounded-full transition-all duration-300 ${barColor}`}
                        style={{ width: `${pct ?? 0}%` }}
                      />
                    </div>
                  </div>
                </article>
              );
            })}
          </section>
        )}
      </>
    );
  };

  return (
    <div className="flex w-full flex-col gap-5">
      <RuntimeMetaBar
        snapshot={snapshot}
        isLoading={isLoading}
        streamError={streamError}
        contextNote={snapshot?.progress.note}
      />
      <RuntimeStatusGuard
        snapshot={snapshot}
        isLoading={isLoading}
        streamError={streamError}
        isEmpty={!hasAnyProgressData}
        waitingTitle={progressText.waitingTitle}
        waitingDescription={progressText.waitingDescription}
        errorTitle={progressText.errorTitle}
        errorFallbackDescription={progressText.errorFallbackDescription}
        emptyTitle={progressText.emptyTitle}
        emptyDescription={snapshot?.progress.note ?? progressText.emptyDescriptionFallback}
        emptyHeader={<ActiveTaskBanner title={activeTaskTitle} />}
      >
        {renderProgressBody()}
      </RuntimeStatusGuard>
    </div>
  );
}
