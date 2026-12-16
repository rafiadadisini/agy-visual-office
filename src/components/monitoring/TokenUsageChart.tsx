"use client";

import type { ReactNode } from "react";
import { useEffect, useRef, useState } from "react";
import * as echarts from "echarts/core";
import { LineChart, type LineSeriesOption } from "echarts/charts";
import {
  GridComponent,
  LegendComponent,
  TooltipComponent,
  type GridComponentOption,
  type LegendComponentOption,
  type TooltipComponentOption,
} from "echarts/components";
import { CanvasRenderer } from "echarts/renderers";
import { useLocale } from "@/components/LocaleProvider";
import { useTheme, type ThemeMode } from "@/components/ThemeProvider";
import {
  formatCompactTimestamp,
  formatLocalTimestamp,
  formatNumberId,
} from "@/components/monitoring/runtimeViewUtils";
import { formatTemplate, type Locale, type MonitoringDictionary } from "@/lib/i18n";
import { CHART_SERIES_COLORS, PRD_THEME_COLORS } from "@/lib/themeColors";
import type { TokenUsagePoint } from "@/lib/runtime/types";

echarts.use([LineChart, GridComponent, LegendComponent, TooltipComponent, CanvasRenderer]);

/**
 * Mendefinisikan tipe opsi komposisi modular Apache ECharts untuk grafik garis token.
 */
type TokenChartOption = echarts.ComposeOption<
  LineSeriesOption | GridComponentOption | LegendComponentOption | TooltipComponentOption
>;

/**
 * Mendefinisikan properti untuk komponen grafik penggunaan token berbasis Apache ECharts.
 */
interface TokenUsageChartProps {
  series: readonly TokenUsagePoint[];
  timeZone?: string | null;
}

/**
 * Mendefinisikan palet warna heksadesimal grafik sesuai lima palet resmi PRD pada modul themeColors.
 */
interface ChartColorTokens {
  textPrimary: string;
  textMuted: string;
  axisLine: string;
  splitLine: string;
  tooltipBg: string;
  tooltipBorder: string;
  totalColor: string;
  inputColor: string;
  outputColor: string;
  cacheColor: string;
}

/**
 * Mengembalikan token warna heksadesimal ECharts dari modul themeColors berdasarkan mode tema terang atau gelap aktif.
 */
function getChartColors(isDark: boolean): ChartColorTokens {
  const { dark_teal, strong_cyan, mint_cream } = PRD_THEME_COLORS;
  const seriesColors = isDark ? CHART_SERIES_COLORS.dark : CHART_SERIES_COLORS.light;

  return isDark
    ? {
        textPrimary: mint_cream[500],
        textMuted: dark_teal[800],
        axisLine: dark_teal[400],
        splitLine: dark_teal[300],
        tooltipBg: dark_teal[200],
        tooltipBorder: dark_teal[400],
        totalColor: seriesColors.total,
        inputColor: seriesColors.input,
        outputColor: seriesColors.output,
        cacheColor: seriesColors.cache,
      }
    : {
        textPrimary: dark_teal[100],
        textMuted: dark_teal[500],
        axisLine: dark_teal[900],
        splitLine: strong_cyan[900],
        tooltipBg: mint_cream[900],
        tooltipBorder: dark_teal[900],
        totalColor: seriesColors.total,
        inputColor: seriesColors.input,
        outputColor: seriesColors.output,
        cacheColor: seriesColors.cache,
      };
}

/**
 * Menjaga nilai metrik grafik agar hanya angka terbatas yang dirender dan mengembalikan null bila tidak valid.
 */
function sanitizeMetricValue(value: number): number | null {
  return Number.isFinite(value) ? value : null;
}

/**
 * Menyandikan karakter khusus HTML guna mencegah injeksi skrip XSS pada konten tooltip grafik.
 */
function escapeHtml(raw: string): string {
  return raw
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

/**
 * Membentuk konfigurasi opsi Apache ECharts untuk seri data token real-time sesuai bahasa dan tema aktif.
 */
function buildTokenChartOption(
  series: readonly TokenUsagePoint[],
  isDark: boolean,
  locale: Locale,
  chartDict: MonitoringDictionary["tokenUsage"]["chart"],
  timeZone?: string | null,
): TokenChartOption {
  const colors = getChartColors(isDark);
  const labels = series.map((point) =>
    formatCompactTimestamp(point.timestamp, timeZone, "-", locale),
  );

  return {
    animationDuration: 300,
    backgroundColor: "transparent",
    color: [colors.totalColor, colors.inputColor, colors.outputColor, colors.cacheColor],
    tooltip: {
      trigger: "axis",
      confine: true,
      backgroundColor: colors.tooltipBg,
      borderColor: colors.tooltipBorder,
      borderWidth: 1,
      textStyle: {
        color: colors.textPrimary,
        fontSize: 12,
      },
      formatter: (params: unknown) => {
        const items = Array.isArray(params) ? params : [];
        if (items.length === 0) {
          return "";
        }
        const firstIndex = (items[0] as { dataIndex?: number }).dataIndex ?? 0;
        const point = series[firstIndex];
        const agentLabel = point?.agentId?.trim() ? point.agentId : "-";
        const timeLabel = point
          ? formatLocalTimestamp(point.timestamp, timeZone, "-", locale)
          : "-";
        const header = point
          ? `<div style="font-weight:600;margin-bottom:0.25rem;">${escapeHtml(timeLabel)}</div><div style="font-size:0.6875rem;opacity:0.85;">${escapeHtml(chartDict.tooltipAgentPrefix)} ${escapeHtml(agentLabel)}</div><div style="font-size:0.6875rem;opacity:0.8;margin-bottom:0.375rem;">${escapeHtml(chartDict.tooltipModelPrefix)} ${escapeHtml(point.model)}</div>`
          : "";
        const rows = items
          .map((item) => {
            const entry = item as { marker?: string; seriesName?: string; value?: number };
            const formattedVal =
              typeof entry.value === "number" && Number.isFinite(entry.value)
                ? formatNumberId(entry.value, locale)
                : "-";
            const safeSeriesName = escapeHtml(entry.seriesName ?? "");
            return `<div style="display:flex;justify-content:space-between;gap:0.75rem;"><span>${entry.marker ?? ""}${safeSeriesName}</span><strong>${formattedVal}</strong></div>`;
          })
          .join("");
        return `${header}${rows}`;
      },
    },
    legend: {
      type: "scroll",
      top: 0,
      left: 0,
      textStyle: {
        color: colors.textMuted,
        fontSize: 12,
      },
      pageTextStyle: {
        color: colors.textMuted,
      },
      itemWidth: 12,
      itemHeight: 8,
    },
    grid: {
      top: 42,
      right: 16,
      bottom: 28,
      left: 16,
      containLabel: true,
    },
    xAxis: {
      type: "category",
      boundaryGap: false,
      data: labels,
      axisLine: { lineStyle: { color: colors.axisLine } },
      axisLabel: {
        color: colors.textMuted,
        fontSize: 11,
        hideOverlap: true,
      },
    },
    yAxis: {
      type: "value",
      axisLine: { show: false },
      splitLine: { lineStyle: { color: colors.splitLine } },
      axisLabel: {
        color: colors.textMuted,
        fontSize: 11,
        formatter: (value: number) => formatNumberId(value, locale),
      },
    },
    series: [
      {
        id: "total-tokens",
        name: chartDict.seriesTotal,
        type: "line",
        smooth: true,
        showSymbol: series.length <= 24,
        symbolSize: 6,
        lineStyle: { width: 2.5 },
        data: series.map((point) => sanitizeMetricValue(point.totalTokens)),
      },
      {
        id: "input-tokens",
        name: chartDict.seriesInput,
        type: "line",
        smooth: true,
        showSymbol: false,
        lineStyle: { width: 2 },
        areaStyle: { opacity: 0.12 },
        data: series.map((point) => sanitizeMetricValue(point.inputTokens)),
      },
      {
        id: "output-tokens",
        name: chartDict.seriesOutput,
        type: "line",
        smooth: true,
        showSymbol: false,
        lineStyle: { width: 2 },
        areaStyle: { opacity: 0.1 },
        data: series.map((point) => sanitizeMetricValue(point.outputTokens)),
      },
      {
        id: "cache-read-tokens",
        name: chartDict.seriesCacheRead,
        type: "line",
        smooth: true,
        showSymbol: false,
        lineStyle: { width: 2, type: "dashed" },
        data: series.map((point) => sanitizeMetricValue(point.cacheReadTokens)),
      },
    ],
  };
}

/**
 * Merender grafik garis real-time Apache ECharts yang responsif dan menyinkronkan mode tema serta bahasa aktif.
 */
export function TokenUsageChart({
  series,
  timeZone = null,
}: Readonly<TokenUsageChartProps>): ReactNode {
  const { locale, t } = useLocale();
  const chartDict = t.monitoring.tokenUsage.chart;
  const { theme } = useTheme();
  const [chartError, setChartError] = useState<{ message: string | null } | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const chartRef = useRef<echarts.ECharts | null>(null);
  const latestSeriesRef = useRef(series);
  const latestTimeZoneRef = useRef(timeZone);
  const latestLocaleRef = useRef(locale);
  const latestChartDictRef = useRef(chartDict);
  const appliedThemeRef = useRef<ThemeMode | null>(null);
  const lastSyncedSeriesRef = useRef<readonly TokenUsagePoint[] | null>(null);
  const lastSyncedTimeZoneRef = useRef<string | null | undefined>(undefined);
  const lastSyncedLocaleRef = useRef<Locale | null>(null);
  const lastSyncedChartDictRef = useRef<MonitoringDictionary["tokenUsage"]["chart"] | null>(null);

  /** Menyimpan referensi seri data, zona waktu, dan kamus bahasa terbaru agar efek mount selalu membaca nilai mutakhir. */
  useEffect(() => {
    latestSeriesRef.current = series;
    latestTimeZoneRef.current = timeZone;
    latestLocaleRef.current = locale;
    latestChartDictRef.current = chartDict;
  }, [series, timeZone, locale, chartDict]);

  /** Menginisialisasi instance Apache ECharts dengan pembacaan kelas dark pada root HTML serta listener ukuran responsif. */
  useEffect(() => {
    const container = containerRef.current;
    if (!container) {
      return;
    }

    const initialTheme: ThemeMode = document.documentElement.classList.contains("dark")
      ? "dark"
      : "light";

    let chart: echarts.ECharts;
    try {
      chart = echarts.init(container, undefined, { renderer: "canvas" });
    } catch (error) {
      const message = error instanceof Error ? error.message : null;
      queueMicrotask(() => {
        setChartError({ message });
      });
      return;
    }

    chartRef.current = chart;
    appliedThemeRef.current = initialTheme;
    lastSyncedSeriesRef.current = latestSeriesRef.current;
    lastSyncedTimeZoneRef.current = latestTimeZoneRef.current;
    lastSyncedLocaleRef.current = latestLocaleRef.current;
    lastSyncedChartDictRef.current = latestChartDictRef.current;
    chart.setOption(
      buildTokenChartOption(
        latestSeriesRef.current,
        initialTheme === "dark",
        latestLocaleRef.current,
        latestChartDictRef.current,
        latestTimeZoneRef.current,
      ),
      {
        notMerge: false,
        replaceMerge: ["series"],
      },
    );

    /** Menyesuaikan ukuran kanvas grafik saat dimensi kontainer berubah. */
    const handleResize = (): void => {
      if (!chart.isDisposed()) {
        chart.resize();
      }
    };

    const resizeObserver =
      typeof ResizeObserver !== "undefined" ? new ResizeObserver(handleResize) : null;
    if (resizeObserver) {
      resizeObserver.observe(container);
    } else {
      window.addEventListener("resize", handleResize);
    }

    return () => {
      if (resizeObserver) {
        resizeObserver.disconnect();
      } else {
        window.removeEventListener("resize", handleResize);
      }
      chart.dispose();
      chartRef.current = null;
      appliedThemeRef.current = null;
      lastSyncedSeriesRef.current = null;
      lastSyncedTimeZoneRef.current = undefined;
      lastSyncedLocaleRef.current = null;
      lastSyncedChartDictRef.current = null;
    };
  }, []);

  /** Menyinkronkan perubahan data seri, zona waktu, tema, maupun bahasa ke instance grafik Apache ECharts yang aktif. */
  useEffect(() => {
    const chart = chartRef.current;
    if (!chart || chart.isDisposed()) {
      return;
    }
    if (
      appliedThemeRef.current === theme &&
      lastSyncedSeriesRef.current === series &&
      lastSyncedTimeZoneRef.current === timeZone &&
      lastSyncedLocaleRef.current === locale &&
      lastSyncedChartDictRef.current === chartDict
    ) {
      return;
    }
    appliedThemeRef.current = theme;
    lastSyncedSeriesRef.current = series;
    lastSyncedTimeZoneRef.current = timeZone;
    lastSyncedLocaleRef.current = locale;
    lastSyncedChartDictRef.current = chartDict;
    chart.setOption(
      buildTokenChartOption(series, theme === "dark", locale, chartDict, timeZone),
      {
        notMerge: false,
        replaceMerge: ["series"],
      },
    );
  }, [series, theme, timeZone, locale, chartDict]);

  return (
    <section
      aria-label={chartDict.sectionAriaLabel}
      className="flex w-full flex-col gap-3 rounded-xl border border-dark_teal-900 bg-mint_cream-900/90 p-4 backdrop-blur-md dark:border-dark_teal-400 dark:bg-dark_teal-200/90 sm:p-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-sm font-semibold text-dark_teal-100 dark:text-mint_cream-500 sm:text-base">
          {chartDict.title}
        </h2>
        <span className="text-xs text-dark_teal-500 dark:text-dark_teal-800">
          {formatTemplate(chartDict.samplesCountTemplate, {
            count: formatNumberId(series.length, locale),
          })}
        </span>
      </div>
      {chartError ? (
        <div
          role="status"
          aria-live="polite"
          className="flex min-h-[12rem] flex-col items-start justify-center gap-2 rounded-lg border border-grapefruit_pink-500/40 bg-grapefruit_pink-900/40 p-4 text-xs text-grapefruit_pink-200 dark:border-grapefruit_pink-500/40 dark:bg-grapefruit_pink-100/30 dark:text-grapefruit_pink-500 sm:text-sm"
        >
          <p className="font-semibold">{chartDict.initErrorTitle}</p>
          <p className="opacity-90">{chartError.message ?? chartDict.initErrorFallback}</p>
        </div>
      ) : (
        <div
          ref={containerRef}
          role="img"
          aria-label={chartDict.canvasAriaLabel}
          className="h-[clamp(18rem,44dvh,28rem)] w-full"
        />
      )}
    </section>
  );
}
