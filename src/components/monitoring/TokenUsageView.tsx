"use client";

import type { ReactNode } from "react";
import { useMemo, useState } from "react";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { useLocale } from "@/components/LocaleProvider";
import { RuntimeMetaBar } from "@/components/monitoring/RuntimeMetaBar";
import { RuntimeStatusGuard } from "@/components/monitoring/RuntimeStatusGuard";
import { TokenUsageChart } from "@/components/monitoring/TokenUsageChart";
import {
  formatLocalTimestamp,
  formatNumberId,
  formatPercentageId,
} from "@/components/monitoring/runtimeViewUtils";
import { formatTemplate } from "@/lib/i18n";
import { DASHBOARD_ICONS } from "@/lib/icons";
import { getDateKeyInTimeZone } from "@/lib/runtime/timezone";
import {
  buildModelTokenBreakdown,
  calculateCacheHitRatio,
  calculateTotalTokens,
} from "@/lib/runtime/tokenMetrics";
import type { TokenUsagePoint } from "@/lib/runtime/types";
import { useRuntimeStream } from "@/lib/runtime/useRuntimeStream";

type TokenScopeFilter = "active" | "today" | "all";

const EMPTY_TOKEN_SERIES: readonly TokenUsagePoint[] = [];

const SCOPE_BUTTON_ACTIVE_CLASS =
  "border-dark_teal-500 bg-dark_teal-500 text-mint_cream-900 dark:border-strong_cyan-500 dark:bg-strong_cyan-500 dark:text-dark_teal-100";
const SCOPE_BUTTON_IDLE_CLASS =
  "border-dark_teal-900 bg-mint_cream-800 text-dark_teal-500 hover:bg-strong_cyan-900 dark:border-dark_teal-400 dark:bg-dark_teal-300 dark:text-dark_teal-800 dark:hover:bg-dark_teal-400";

/**
 * Mengembalikan kelas tombol filter cakupan token sesuai status aktif dengan target sentuh minimal 44px.
 */
function getScopeButtonClass(isActive: boolean): string {
  return `inline-flex min-h-[2.75rem] items-center justify-center rounded-lg border px-3 py-2 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-strong_cyan-500 ${
    isActive ? SCOPE_BUTTON_ACTIVE_CLASS : SCOPE_BUTTON_IDLE_CLASS
  }`;
}

/**
 * Memeriksa apakah sebuah titik data token tercatat pada tanggal hari ini menurut zona waktu aktif.
 */
function isPointInToday(
  point: TokenUsagePoint,
  todayKey: string,
  timeZoneOverride?: string | null,
): boolean {
  if (!todayKey) {
    return false;
  }
  return getDateKeyInTimeZone(point.timestamp, timeZoneOverride) === todayKey;
}

/**
 * Merender tampilan pemantauan Token Usage real-time dengan filter cakupan sesi, rincian metrik konsisten, grafik Apache ECharts, dan tabel sampel.
 */
export function TokenUsageView(): ReactNode {
  const { locale, t } = useLocale();
  const tu = t.monitoring.tokenUsage;
  const { snapshot, isLoading, streamError } = useRuntimeStream();
  const [manualScope, setManualScope] = useState<TokenScopeFilter | null>(null);

  const scopeOptions = useMemo<{ value: TokenScopeFilter; label: string }[]>(
    () => [
      { value: "active", label: tu.scopes.active },
      { value: "today", label: tu.scopes.today },
      { value: "all", label: tu.scopes.all },
    ],
    [tu.scopes],
  );

  const timeZone = snapshot?.timezone ?? null;
  const series = snapshot?.tokenUsage.series ?? EMPTY_TOKEN_SERIES;
  const activeSessionId = snapshot?.tokenUsage.activeSessionId ?? null;
  const activeSessionTitle = snapshot?.tokenUsage.activeSessionTitle ?? null;
  const activeConversationCount = snapshot?.tokenUsage.activeConversationCount ?? 0;
  const todayKey = getDateKeyInTimeZone(new Date(), timeZone) ?? "";

  const scopedSeriesMap = useMemo(() => {
    const active = series.filter((point) => point.activeSession === true);
    const today = series.filter((point) => isPointInToday(point, todayKey, timeZone));
    return { active, today, all: series };
  }, [series, todayKey, timeZone]);

  const effectiveScope: TokenScopeFilter = useMemo(() => {
    if (manualScope !== null) {
      return manualScope;
    }
    if (scopedSeriesMap.active.length > 0) {
      return "active";
    }
    if (scopedSeriesMap.today.length > 0) {
      return "today";
    }
    return "all";
  }, [manualScope, scopedSeriesMap]);

  const isAutoFallback =
    manualScope === null && scopedSeriesMap.active.length === 0 && series.length > 0;
  const filteredSeries = scopedSeriesMap[effectiveScope];
  const filteredModelBreakdown = useMemo(
    () => buildModelTokenBreakdown(filteredSeries),
    [filteredSeries],
  );

  const totals = useMemo(() => {
    let inputTokens = 0;
    let outputTokens = 0;
    let cacheReadTokens = 0;
    const modelSet = new Set<string>();

    for (const point of filteredSeries) {
      inputTokens += point.inputTokens;
      outputTokens += point.outputTokens;
      cacheReadTokens += point.cacheReadTokens;
      if (point.model) {
        modelSet.add(point.model);
      }
    }

    const totalTokens = calculateTotalTokens(inputTokens, outputTokens, cacheReadTokens);
    const cacheHitRatio = calculateCacheHitRatio(inputTokens, cacheReadTokens);

    return {
      totalTokens,
      inputTokens,
      outputTokens,
      cacheReadTokens,
      cacheHitRatio,
      models: Array.from(modelSet),
    };
  }, [filteredSeries]);

  const recentPoints = useMemo(() => [...filteredSeries].reverse().slice(0, 12), [filteredSeries]);

  /**
   * Merender panel bilah filter cakupan waktu atau sesi dan keterangan fallback faktual Zero Dummy Policy.
   */
  const renderScopeFilterBar = (): ReactNode => {
    const scopeCounts: Record<TokenScopeFilter, number> = {
      active: scopedSeriesMap.active.length,
      today: scopedSeriesMap.today.length,
      all: scopedSeriesMap.all.length,
    };
    const activeLabel =
      activeSessionTitle ??
      (activeSessionId
        ? formatTemplate(tu.sessionIdTemplate, { id: activeSessionId })
        : tu.noActiveSession);
    const fallbackScopeLabel = effectiveScope === "today" ? tu.scopes.today : tu.scopes.all;

    return (
      <section
        aria-label={tu.filterAriaLabel}
        className="flex flex-col gap-3 rounded-xl border border-dark_teal-900 bg-mint_cream-900/90 p-4 backdrop-blur-md dark:border-dark_teal-400 dark:bg-dark_teal-200/90"
      >
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="mr-1 inline-flex items-center gap-1.5 text-xs font-medium text-dark_teal-500 dark:text-dark_teal-800">
              <FontAwesomeIcon icon={DASHBOARD_ICONS.filter} className="h-3 w-3" />
              <span>{tu.scopeLabel}</span>
            </span>
            {scopeOptions.map((option) => {
              const isSelected = effectiveScope === option.value;
              return (
                <button
                  key={option.value}
                  type="button"
                  aria-pressed={isSelected}
                  onClick={() => setManualScope(option.value)}
                  className={getScopeButtonClass(isSelected)}
                >
                  {option.label} ({formatNumberId(scopeCounts[option.value], locale)})
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs text-dark_teal-500 dark:text-dark_teal-800">
            <span
              title={activeSessionId ?? undefined}
              className="inline-flex items-center gap-1.5 rounded-md border border-dark_teal-900 bg-mint_cream-800 px-2.5 py-1 font-medium text-dark_teal-200 dark:border-dark_teal-400 dark:bg-dark_teal-300 dark:text-mint_cream-500"
            >
              <FontAwesomeIcon
                icon={DASHBOARD_ICONS.activeBolt}
                className="h-3 w-3 text-strong_cyan-300 dark:text-strong_cyan-500"
              />
              <span className="max-w-[16rem] truncate">{activeLabel}</span>
            </span>
            <span className="rounded-md border border-dark_teal-900 bg-mint_cream-800 px-2 py-1 font-mono text-[0.7rem] dark:border-dark_teal-400 dark:bg-dark_teal-300">
              {formatTemplate(tu.activeConversationsTemplate, {
                count: formatNumberId(activeConversationCount, locale),
              })}
            </span>
          </div>
        </div>

        {isAutoFallback && (
          <p
            role="status"
            aria-live="polite"
            className="rounded-lg border border-royal_gold-300/60 bg-royal_gold-900/70 px-3 py-2 text-xs text-royal_gold-100 dark:border-royal_gold-500/40 dark:bg-royal_gold-100/40 dark:text-royal_gold-500"
          >
            {formatTemplate(tu.autoFallbackNoticeTemplate, { scope: fallbackScopeLabel })}
          </p>
        )}
      </section>
    );
  };

  /**
   * Merender konten analitik token saat data tersedia atau state kosong ketika filter aktif tidak menghasilkan entri.
   */
  const renderTokenContent = (): ReactNode => {
    if (filteredSeries.length === 0) {
      const emptyTitle =
        effectiveScope === "active" ? tu.emptyScopeActiveTitle : tu.emptyScopeTodayTitle;
      const emptyDescription =
        effectiveScope === "active"
          ? tu.emptyScopeActiveDescription
          : tu.emptyScopeTodayDescription;

      return (
        <>
          {renderScopeFilterBar()}
          <section
            role="status"
            aria-live="polite"
            className="flex flex-col items-start gap-3 rounded-xl border border-dark_teal-900 bg-mint_cream-900/90 p-5 dark:border-dark_teal-400 dark:bg-dark_teal-200/90"
          >
            <h2 className="text-sm font-semibold text-dark_teal-100 dark:text-mint_cream-500">
              {emptyTitle}
            </h2>
            <p className="text-xs leading-relaxed text-dark_teal-500 dark:text-dark_teal-800 sm:text-sm">
              {emptyDescription}
            </p>
            <div className="flex flex-wrap gap-2">
              {scopedSeriesMap.today.length > 0 && effectiveScope !== "today" && (
                <button
                  type="button"
                  onClick={() => setManualScope("today")}
                  className={getScopeButtonClass(false)}
                >
                  {tu.viewTodayButton}
                </button>
              )}
              <button
                type="button"
                onClick={() => setManualScope("all")}
                className={getScopeButtonClass(false)}
              >
                {tu.viewAllSessionsButton}
              </button>
            </div>
          </section>
        </>
      );
    }

    const detectedModels =
      filteredModelBreakdown.length > 0
        ? filteredModelBreakdown.map((item) => item.model).filter((name) => name.trim().length > 0)
        : totals.models;

    const summaryCards = [
      {
        label: tu.cards.totalTokens,
        value: formatNumberId(totals.totalTokens, locale),
        note: formatTemplate(tu.cards.totalNoteTemplate, {
          count: formatNumberId(filteredSeries.length, locale),
        }),
        icon: DASHBOARD_ICONS.coins,
      },
      {
        label: tu.cards.input,
        value: formatNumberId(totals.inputTokens, locale),
        note: tu.cards.inputNote,
        icon: DASHBOARD_ICONS.chart,
      },
      {
        label: tu.cards.cacheRead,
        value: formatNumberId(totals.cacheReadTokens, locale),
        note: tu.cards.cacheReadNote,
        icon: DASHBOARD_ICONS.runtimeChip,
      },
      {
        label: tu.cards.output,
        value: formatNumberId(totals.outputTokens, locale),
        note: tu.cards.outputNote,
        icon: DASHBOARD_ICONS.telemetryWave,
      },
      {
        label: tu.cards.cacheHitRatio,
        value: formatPercentageId(totals.cacheHitRatio, locale),
        note: tu.cards.cacheHitRatioNote,
        icon: DASHBOARD_ICONS.activeBolt,
      },
      {
        label: tu.cards.detectedModels,
        value: formatNumberId(detectedModels.length, locale),
        note: detectedModels.length > 0 ? detectedModels.join(", ") : tu.cards.noModelsRecorded,
        icon: DASHBOARD_ICONS.agent,
      },
    ] as const;

    return (
      <>
        {renderScopeFilterBar()}

        <section
          aria-label={tu.summaryAriaLabel}
          className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6"
        >
          {summaryCards.map((card) => (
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
              <p
                title={card.note}
                className="truncate text-xs text-dark_teal-400 dark:text-dark_teal-800"
              >
                {card.note}
              </p>
            </article>
          ))}
        </section>

        <TokenUsageChart series={filteredSeries} timeZone={timeZone} />

        {filteredModelBreakdown.length > 0 && (
          <section
            aria-label={tu.modelBreakdown.sectionAriaLabel}
            className="flex w-full flex-col gap-3 rounded-xl border border-dark_teal-900 bg-mint_cream-900/90 p-4 backdrop-blur-md dark:border-dark_teal-400 dark:bg-dark_teal-200/90 sm:p-5"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-dark_teal-100 dark:text-mint_cream-500 sm:text-base">
                {tu.modelBreakdown.title}
              </h2>
              <span className="text-xs text-dark_teal-500 dark:text-dark_teal-800">
                {formatTemplate(tu.modelBreakdown.countTemplate, {
                  count: formatNumberId(filteredModelBreakdown.length, locale),
                })}
              </span>
            </div>

            <div
              tabIndex={0}
              role="region"
              aria-label={tu.modelBreakdown.tableAriaLabel}
              className="overflow-x-auto rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-strong_cyan-500"
            >
              <table className="w-full min-w-[44rem] border-collapse text-left text-xs sm:text-sm">
                <thead>
                  <tr className="border-b border-dark_teal-900 text-dark_teal-500 dark:border-dark_teal-400 dark:text-dark_teal-800">
                    <th scope="col" className="py-2 pr-4 font-semibold">
                      {tu.modelBreakdown.colModel}
                    </th>
                    <th scope="col" className="py-2 pr-4 text-right font-semibold">
                      {tu.modelBreakdown.colCalls}
                    </th>
                    <th scope="col" className="py-2 pr-4 text-right font-semibold">
                      {tu.modelBreakdown.colInput}
                    </th>
                    <th scope="col" className="py-2 pr-4 text-right font-semibold">
                      {tu.modelBreakdown.colCacheRead}
                    </th>
                    <th scope="col" className="py-2 pr-4 text-right font-semibold">
                      {tu.modelBreakdown.colOutput}
                    </th>
                    <th scope="col" className="py-2 pr-4 text-right font-semibold">
                      {tu.modelBreakdown.colTotalTokens}
                    </th>
                    <th scope="col" className="py-2 text-right font-semibold">
                      {tu.modelBreakdown.colCacheHitRatio}
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-dark_teal-900/70 dark:divide-dark_teal-400/70">
                  {filteredModelBreakdown.map((item) => (
                    <tr key={item.model} className="text-dark_teal-100 dark:text-mint_cream-500">
                      <td className="max-w-[16rem] truncate py-2.5 pr-4 font-medium">
                        {item.model}
                      </td>
                      <td className="whitespace-nowrap py-2.5 pr-4 text-right tabular-nums">
                        {formatNumberId(item.calls, locale)}
                      </td>
                      <td className="whitespace-nowrap py-2.5 pr-4 text-right tabular-nums">
                        {formatNumberId(item.inputTokens, locale)}
                      </td>
                      <td className="whitespace-nowrap py-2.5 pr-4 text-right tabular-nums">
                        {formatNumberId(item.cacheReadTokens, locale)}
                      </td>
                      <td className="whitespace-nowrap py-2.5 pr-4 text-right tabular-nums">
                        {formatNumberId(item.outputTokens, locale)}
                      </td>
                      <td className="whitespace-nowrap py-2.5 pr-4 text-right font-semibold tabular-nums">
                        {formatNumberId(item.totalTokens, locale)}
                      </td>
                      <td className="whitespace-nowrap py-2.5 text-right tabular-nums">
                        <span
                          className={`inline-flex items-center rounded-md border px-2 py-0.5 text-xs font-semibold ${
                            (item.cacheHitRatio as number | null) === null
                              ? "border-dark_teal-700/40 bg-dark_teal-900/50 text-dark_teal-400 dark:border-dark_teal-600/50 dark:bg-dark_teal-300 dark:text-dark_teal-900"
                              : "border-strong_cyan-400/50 bg-strong_cyan-900 text-strong_cyan-100 dark:border-strong_cyan-500/40 dark:bg-strong_cyan-100/60 dark:text-strong_cyan-600"
                          }`}
                        >
                          {formatPercentageId(item.cacheHitRatio, locale)}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}

        <section
          aria-label={tu.recentSamples.sectionAriaLabel}
          className="flex w-full flex-col gap-3 rounded-xl border border-dark_teal-900 bg-mint_cream-900/90 p-4 backdrop-blur-md dark:border-dark_teal-400 dark:bg-dark_teal-200/90 sm:p-5"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-dark_teal-100 dark:text-mint_cream-500 sm:text-base">
              {tu.recentSamples.title}
            </h2>
            <span className="text-xs text-dark_teal-500 dark:text-dark_teal-800">
              {formatTemplate(tu.recentSamples.countTemplate, {
                shown: formatNumberId(recentPoints.length, locale),
                total: formatNumberId(filteredSeries.length, locale),
              })}
            </span>
          </div>

          <div
            tabIndex={0}
            role="region"
            aria-label={tu.recentSamples.tableAriaLabel}
            className="overflow-x-auto rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-strong_cyan-500"
          >
            <table className="w-full min-w-[48rem] border-collapse text-left text-xs sm:text-sm">
              <thead>
                <tr className="border-b border-dark_teal-900 text-dark_teal-500 dark:border-dark_teal-400 dark:text-dark_teal-800">
                  <th scope="col" className="py-2 pr-4 font-semibold">
                    {tu.recentSamples.colTime}
                  </th>
                  <th scope="col" className="py-2 pr-4 font-semibold">
                    {tu.recentSamples.colAgent}
                  </th>
                  <th scope="col" className="py-2 pr-4 font-semibold">
                    {tu.recentSamples.colModel}
                  </th>
                  <th scope="col" className="py-2 pr-4 text-right font-semibold">
                    {tu.recentSamples.colInput}
                  </th>
                  <th scope="col" className="py-2 pr-4 text-right font-semibold">
                    {tu.recentSamples.colCacheRead}
                  </th>
                  <th scope="col" className="py-2 pr-4 text-right font-semibold">
                    {tu.recentSamples.colOutput}
                  </th>
                  <th scope="col" className="py-2 pr-4 text-right font-semibold">
                    {tu.recentSamples.colTotalTokens}
                  </th>
                  <th scope="col" className="py-2 text-right font-semibold">
                    {tu.recentSamples.colCacheHitRatio}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-dark_teal-900/70 dark:divide-dark_teal-400/70">
                {recentPoints.map((point, index) => {
                  const rowTotalTokens = calculateTotalTokens(
                    point.inputTokens,
                    point.outputTokens,
                    point.cacheReadTokens,
                  );
                  const rowCacheHitRatio = calculateCacheHitRatio(
                    point.inputTokens,
                    point.cacheReadTokens,
                  );
                  const timestampText = formatLocalTimestamp(
                    point.timestamp,
                    timeZone,
                    tu.recentSamples.timeUnavailable,
                    locale,
                  );

                  return (
                    <tr
                      key={`${point.conversationId}-${point.timestamp}-${index}`}
                      className="text-dark_teal-100 dark:text-mint_cream-500"
                    >
                      <td className="whitespace-nowrap py-2.5 pr-4 text-dark_teal-500 dark:text-dark_teal-800">
                        <time dateTime={point.timestamp || undefined}>{timestampText}</time>
                      </td>
                      <td className="max-w-[10rem] truncate py-2.5 pr-4 font-mono text-xs text-dark_teal-300 dark:text-strong_cyan-500">
                        {point.agentId || "-"}
                      </td>
                      <td className="max-w-[14rem] truncate py-2.5 pr-4 font-medium">
                        {point.model}
                      </td>
                      <td className="whitespace-nowrap py-2.5 pr-4 text-right tabular-nums">
                        {formatNumberId(point.inputTokens, locale)}
                      </td>
                      <td className="whitespace-nowrap py-2.5 pr-4 text-right tabular-nums">
                        {formatNumberId(point.cacheReadTokens, locale)}
                      </td>
                      <td className="whitespace-nowrap py-2.5 pr-4 text-right tabular-nums">
                        {formatNumberId(point.outputTokens, locale)}
                      </td>
                      <td className="whitespace-nowrap py-2.5 pr-4 text-right font-semibold tabular-nums">
                        {formatNumberId(rowTotalTokens, locale)}
                      </td>
                      <td className="whitespace-nowrap py-2.5 text-right tabular-nums">
                        <span
                          className={`inline-flex items-center rounded-md border px-2 py-0.5 text-xs font-semibold ${
                            rowCacheHitRatio === null
                              ? "border-dark_teal-700/40 bg-dark_teal-900/50 text-dark_teal-400 dark:border-dark_teal-600/50 dark:bg-dark_teal-300 dark:text-dark_teal-900"
                              : "border-strong_cyan-400/50 bg-strong_cyan-900 text-strong_cyan-100 dark:border-strong_cyan-500/40 dark:bg-strong_cyan-100/60 dark:text-strong_cyan-600"
                          }`}
                        >
                          {formatPercentageId(rowCacheHitRatio, locale)}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      </>
    );
  };

  return (
    <div className="flex w-full flex-col gap-5">
      <RuntimeMetaBar
        snapshot={snapshot}
        isLoading={isLoading}
        streamError={streamError}
        contextNote={snapshot?.tokenUsage.note}
      />
      <RuntimeStatusGuard
        snapshot={snapshot}
        isLoading={isLoading}
        streamError={streamError}
        isEmpty={!snapshot?.tokenUsage.available || series.length === 0}
        waitingTitle={tu.waitingTitle}
        waitingDescription={tu.waitingDescription}
        errorTitle={tu.errorTitle}
        errorFallbackDescription={tu.errorFallbackDescription}
        emptyTitle={tu.emptyTitle}
        emptyDescription={snapshot?.tokenUsage.note ?? tu.emptyDescriptionFallback}
      >
        {renderTokenContent()}
      </RuntimeStatusGuard>
    </div>
  );
}
