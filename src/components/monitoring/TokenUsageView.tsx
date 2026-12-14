"use client";

import type { ReactNode } from "react";
import { useMemo, useState } from "react";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { RuntimeMetaBar } from "@/components/monitoring/RuntimeMetaBar";
import { RuntimeStatusGuard } from "@/components/monitoring/RuntimeStatusGuard";
import { TokenUsageChart } from "@/components/monitoring/TokenUsageChart";
import {
  formatNumberId,
  formatPercentageId,
  formatTimestampWib,
} from "@/components/monitoring/runtimeViewUtils";
import { DASHBOARD_ICONS } from "@/lib/icons";
import {
  buildModelTokenBreakdown,
  calculateCacheHitRatio,
  calculateTotalTokens,
} from "@/lib/runtime/tokenMetrics";
import type { TokenUsagePoint } from "@/lib/runtime/types";
import { useRuntimeStream } from "@/lib/runtime/useRuntimeStream";

type TokenScopeFilter = "active" | "today" | "all";

const EMPTY_TOKEN_SERIES: readonly TokenUsagePoint[] = [];

const WIB_DATE_ONLY_FORMATTER = new Intl.DateTimeFormat("sv-SE", {
  timeZone: "Asia/Jakarta",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

const SCOPE_OPTIONS: readonly { value: TokenScopeFilter; label: string }[] = [
  { value: "active", label: "Sesi Aktif" },
  { value: "today", label: "Hari Ini (WIB)" },
  { value: "all", label: "Semua Sesi Terbaca" },
];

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
 * Mengekstrak kunci tanggal YYYY-MM-DD pada zona waktu Asia/Jakarta dari nilai tanggal atau string ISO.
 */
function getWibDateKey(value: Date | string): string | null {
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : WIB_DATE_ONLY_FORMATTER.format(date);
}

/**
 * Memeriksa apakah sebuah titik data token tercatat pada tanggal hari ini menurut zona waktu WIB.
 */
function isPointInWibToday(point: TokenUsagePoint, todayWibKey: string): boolean {
  const pointDateKey = getWibDateKey(point.timestamp);
  if (pointDateKey !== null) {
    return pointDateKey === todayWibKey;
  }
  return point.timestampWib.startsWith(todayWibKey);
}

/**
 * Merender tampilan pemantauan Token Usage real-time dengan filter cakupan sesi, rincian metrik konsisten, grafik Apache ECharts, dan tabel sampel.
 */
export function TokenUsageView(): ReactNode {
  const { snapshot, isLoading, streamError } = useRuntimeStream();
  const [manualScope, setManualScope] = useState<TokenScopeFilter | null>(null);

  const series = snapshot?.tokenUsage.series ?? EMPTY_TOKEN_SERIES;
  const activeSessionId = snapshot?.tokenUsage.activeSessionId ?? null;
  const activeSessionTitle = snapshot?.tokenUsage.activeSessionTitle ?? null;
  const activeConversationCount = snapshot?.tokenUsage.activeConversationCount ?? 0;
  const todayWibKey = getWibDateKey(new Date()) ?? "";

  const scopedSeriesMap = useMemo(() => {
    const active = series.filter((point) => point.activeSession === true);
    const today = series.filter((point) => isPointInWibToday(point, todayWibKey));
    return { active, today, all: series };
  }, [series, todayWibKey]);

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
      activeSessionTitle ?? (activeSessionId ? `Sesi ${activeSessionId}` : "Tidak ada sesi aktif");
    const fallbackScopeLabel = effectiveScope === "today" ? "Hari Ini (WIB)" : "Semua Sesi Terbaca";

    return (
      <section
        aria-label="Filter cakupan penggunaan token"
        className="flex flex-col gap-3 rounded-xl border border-dark_teal-900 bg-mint_cream-900/90 p-4 backdrop-blur-md dark:border-dark_teal-400 dark:bg-dark_teal-200/90"
      >
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="mr-1 inline-flex items-center gap-1.5 text-xs font-medium text-dark_teal-500 dark:text-dark_teal-800">
              <FontAwesomeIcon icon={DASHBOARD_ICONS.filter} className="h-3 w-3" />
              <span>Cakupan:</span>
            </span>
            {SCOPE_OPTIONS.map((option) => {
              const isSelected = effectiveScope === option.value;
              return (
                <button
                  key={option.value}
                  type="button"
                  aria-pressed={isSelected}
                  onClick={() => setManualScope(option.value)}
                  className={getScopeButtonClass(isSelected)}
                >
                  {option.label} ({formatNumberId(scopeCounts[option.value])})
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
              {formatNumberId(activeConversationCount)} percakapan aktif
            </span>
          </div>
        </div>

        {isAutoFallback && (
          <p
            role="status"
            aria-live="polite"
            className="rounded-lg border border-royal_gold-300/60 bg-royal_gold-900/70 px-3 py-2 text-xs text-royal_gold-100 dark:border-royal_gold-500/40 dark:bg-royal_gold-100/40 dark:text-royal_gold-500"
          >
            Tidak ada sesi aktif saat ini. Sesuai Zero Dummy Policy, tampilan otomatis beralih ke
            cakupan &quot;{fallbackScopeLabel}&quot; berdasarkan data aktual yang terekam.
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
        effectiveScope === "active"
          ? "Tidak Ada Data pada Sesi Aktif"
          : "Tidak Ada Data Token Hari Ini (WIB)";
      const emptyDescription =
        effectiveScope === "active"
          ? "Tidak ada sesi aktif saat ini pada runtime workspace (Zero Dummy Policy). Pilih cakupan Hari Ini (WIB) atau Semua Sesi Terbaca untuk meninjau data terekam."
          : "Belum ada pemakaian token yang tercatat pada tanggal hari ini menurut zona waktu WIB.";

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
                  Lihat Hari Ini (WIB)
                </button>
              )}
              <button
                type="button"
                onClick={() => setManualScope("all")}
                className={getScopeButtonClass(false)}
              >
                Lihat Semua Sesi Terbaca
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
        label: "Total Token",
        value: formatNumberId(totals.totalTokens),
        note: `${formatNumberId(filteredSeries.length)} sampel terfilter`,
        icon: DASHBOARD_ICONS.coins,
      },
      {
        label: "Input",
        value: formatNumberId(totals.inputTokens),
        note: "Token masukan prompt",
        icon: DASHBOARD_ICONS.chart,
      },
      {
        label: "Cache Read",
        value: formatNumberId(totals.cacheReadTokens),
        note: "Token pembacaan cache",
        icon: DASHBOARD_ICONS.runtimeChip,
      },
      {
        label: "Output",
        value: formatNumberId(totals.outputTokens),
        note: "Token keluaran model",
        icon: DASHBOARD_ICONS.telemetryWave,
      },
      {
        label: "Cache Hit Ratio",
        value: formatPercentageId(totals.cacheHitRatio),
        note: "Rasio pembacaan cache",
        icon: DASHBOARD_ICONS.activeBolt,
      },
      {
        label: "Model Terdeteksi",
        value: formatNumberId(detectedModels.length),
        note: detectedModels.length > 0 ? detectedModels.join(", ") : "Tidak tercatat",
        icon: DASHBOARD_ICONS.agent,
      },
    ] as const;

    return (
      <>
        {renderScopeFilterBar()}

        <section
          aria-label="Ringkasan metrik penggunaan token"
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

        <TokenUsageChart series={filteredSeries} />

        {filteredModelBreakdown.length > 0 && (
          <section
            aria-label="Perbandingan penggunaan token per model"
            className="flex w-full flex-col gap-3 rounded-xl border border-dark_teal-900 bg-mint_cream-900/90 p-4 backdrop-blur-md dark:border-dark_teal-400 dark:bg-dark_teal-200/90 sm:p-5"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-dark_teal-100 dark:text-mint_cream-500 sm:text-base">
                Perbandingan Penggunaan per Model
              </h2>
              <span className="text-xs text-dark_teal-500 dark:text-dark_teal-800">
                {formatNumberId(filteredModelBreakdown.length)} model aktual
              </span>
            </div>

            <div
              tabIndex={0}
              role="region"
              aria-label="Tabel perbandingan penggunaan token per model"
              className="overflow-x-auto rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-strong_cyan-500"
            >
              <table className="w-full min-w-[44rem] border-collapse text-left text-xs sm:text-sm">
                <thead>
                  <tr className="border-b border-dark_teal-900 text-dark_teal-500 dark:border-dark_teal-400 dark:text-dark_teal-800">
                    <th scope="col" className="py-2 pr-4 font-semibold">
                      Model
                    </th>
                    <th scope="col" className="py-2 pr-4 text-right font-semibold">
                      Panggilan
                    </th>
                    <th scope="col" className="py-2 pr-4 text-right font-semibold">
                      Input
                    </th>
                    <th scope="col" className="py-2 pr-4 text-right font-semibold">
                      Cache Read
                    </th>
                    <th scope="col" className="py-2 pr-4 text-right font-semibold">
                      Output
                    </th>
                    <th scope="col" className="py-2 pr-4 text-right font-semibold">
                      Total Token
                    </th>
                    <th scope="col" className="py-2 text-right font-semibold">
                      Cache Hit Ratio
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
                        {formatNumberId(item.calls)}
                      </td>
                      <td className="whitespace-nowrap py-2.5 pr-4 text-right tabular-nums">
                        {formatNumberId(item.inputTokens)}
                      </td>
                      <td className="whitespace-nowrap py-2.5 pr-4 text-right tabular-nums">
                        {formatNumberId(item.cacheReadTokens)}
                      </td>
                      <td className="whitespace-nowrap py-2.5 pr-4 text-right tabular-nums">
                        {formatNumberId(item.outputTokens)}
                      </td>
                      <td className="whitespace-nowrap py-2.5 pr-4 text-right font-semibold tabular-nums">
                        {formatNumberId(item.totalTokens)}
                      </td>
                      <td className="whitespace-nowrap py-2.5 text-right tabular-nums">
                        <span
                          className={`inline-flex items-center rounded-md border px-2 py-0.5 text-xs font-semibold ${
                            (item.cacheHitRatio as number | null) === null
                              ? "border-dark_teal-700/40 bg-dark_teal-900/50 text-dark_teal-400 dark:border-dark_teal-600/50 dark:bg-dark_teal-300 dark:text-dark_teal-900"
                              : "border-strong_cyan-400/50 bg-strong_cyan-900 text-strong_cyan-100 dark:border-strong_cyan-500/40 dark:bg-strong_cyan-100/60 dark:text-strong_cyan-600"
                          }`}
                        >
                          {formatPercentageId(item.cacheHitRatio)}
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
          aria-label="Daftar sampel penggunaan token terbaru"
          className="flex w-full flex-col gap-3 rounded-xl border border-dark_teal-900 bg-mint_cream-900/90 p-4 backdrop-blur-md dark:border-dark_teal-400 dark:bg-dark_teal-200/90 sm:p-5"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-dark_teal-100 dark:text-mint_cream-500 sm:text-base">
              Sampel Penggunaan Token Terbaru
            </h2>
            <span className="text-xs text-dark_teal-500 dark:text-dark_teal-800">
              Menampilkan {formatNumberId(recentPoints.length)} dari{" "}
              {formatNumberId(filteredSeries.length)} entri
            </span>
          </div>

          <div
            tabIndex={0}
            role="region"
            aria-label="Tabel sampel penggunaan token terbaru"
            className="overflow-x-auto rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-strong_cyan-500"
          >
            <table className="w-full min-w-[48rem] border-collapse text-left text-xs sm:text-sm">
              <thead>
                <tr className="border-b border-dark_teal-900 text-dark_teal-500 dark:border-dark_teal-400 dark:text-dark_teal-800">
                  <th scope="col" className="py-2 pr-4 font-semibold">
                    Waktu (WIB)
                  </th>
                  <th scope="col" className="py-2 pr-4 font-semibold">
                    Agent
                  </th>
                  <th scope="col" className="py-2 pr-4 font-semibold">
                    Model
                  </th>
                  <th scope="col" className="py-2 pr-4 text-right font-semibold">
                    Input
                  </th>
                  <th scope="col" className="py-2 pr-4 text-right font-semibold">
                    Cache Read
                  </th>
                  <th scope="col" className="py-2 pr-4 text-right font-semibold">
                    Output
                  </th>
                  <th scope="col" className="py-2 pr-4 text-right font-semibold">
                    Total Token
                  </th>
                  <th scope="col" className="py-2 text-right font-semibold">
                    Cache Hit Ratio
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
                  const timestampText =
                    point.timestampWib?.trim() ||
                    formatTimestampWib(point.timestamp, "Waktu tidak tersedia");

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
                        {formatNumberId(point.inputTokens)}
                      </td>
                      <td className="whitespace-nowrap py-2.5 pr-4 text-right tabular-nums">
                        {formatNumberId(point.cacheReadTokens)}
                      </td>
                      <td className="whitespace-nowrap py-2.5 pr-4 text-right tabular-nums">
                        {formatNumberId(point.outputTokens)}
                      </td>
                      <td className="whitespace-nowrap py-2.5 pr-4 text-right font-semibold tabular-nums">
                        {formatNumberId(rowTotalTokens)}
                      </td>
                      <td className="whitespace-nowrap py-2.5 text-right tabular-nums">
                        <span
                          className={`inline-flex items-center rounded-md border px-2 py-0.5 text-xs font-semibold ${
                            rowCacheHitRatio === null
                              ? "border-dark_teal-700/40 bg-dark_teal-900/50 text-dark_teal-400 dark:border-dark_teal-600/50 dark:bg-dark_teal-300 dark:text-dark_teal-900"
                              : "border-strong_cyan-400/50 bg-strong_cyan-900 text-strong_cyan-100 dark:border-strong_cyan-500/40 dark:bg-strong_cyan-100/60 dark:text-strong_cyan-600"
                          }`}
                        >
                          {formatPercentageId(rowCacheHitRatio)}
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
        waitingTitle="Memuat Data Token Usage"
        waitingDescription="Sistem sedang membaca seri data penggunaan token aktual dari transkrip runtime workspace."
        errorTitle="Koneksi Runtime Token Usage Terputus"
        errorFallbackDescription="Backend tidak dapat mengakses data runtime saat ini."
        emptyTitle="Belum Ada Data Token Usage"
        emptyDescription={
          snapshot?.tokenUsage.note ??
          "Belum ditemukan rekaman penggunaan token pada transkrip runtime workspace."
        }
      >
        {renderTokenContent()}
      </RuntimeStatusGuard>
    </div>
  );
}
