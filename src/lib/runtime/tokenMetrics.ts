import type { ModelTokenBreakdown, TokenUsagePoint } from "./types";

/**
 * Mengonversi nilai angka mentah menjadi angka hingga non-negatif yang aman untuk kalkulasi metrik token.
 */
function toNonNegativeFinite(value: number): number {
  return typeof value === "number" && Number.isFinite(value) ? Math.max(0, value) : 0;
}

/**
 * Menghitung total token keseluruhan dari penjumlahan aman inputTokens, cacheReadTokens, dan outputTokens.
 */
export function calculateTotalTokens(
  inputTokens: number,
  outputTokens: number,
  cacheReadTokens: number,
): number {
  return (
    toNonNegativeFinite(inputTokens) +
    toNonNegativeFinite(cacheReadTokens) +
    toNonNegativeFinite(outputTokens)
  );
}

/**
 * Menghitung persentase rasio cache hit dari denominator inputTokens dan cacheReadTokens dengan pembulatan satu desimal.
 */
export function calculateCacheHitRatio(
  inputTokens: number,
  cacheReadTokens: number,
): number | null {
  const safeInput = toNonNegativeFinite(inputTokens);
  const safeCacheRead = toNonNegativeFinite(cacheReadTokens);
  const denominator = safeInput + safeCacheRead;
  if (denominator <= 0) return null;
  return Math.round((safeCacheRead / denominator) * 1000) / 10;
}

/**
 * Mengelompokkan deret penggunaan token per model LLM lengkap dengan total token, rasio cache hit, dan jumlah pemanggilan.
 */
export function buildModelTokenBreakdown(
  series: readonly TokenUsagePoint[],
): ModelTokenBreakdown[] {
  const bucketMap = new Map<
    string,
    { inputTokens: number; outputTokens: number; cacheReadTokens: number; calls: number }
  >();

  for (const point of series) {
    const input = toNonNegativeFinite(point.inputTokens);
    const output = toNonNegativeFinite(point.outputTokens);
    const cacheRead = toNonNegativeFinite(point.cacheReadTokens);
    const existing = bucketMap.get(point.model);
    if (existing) {
      existing.inputTokens += input;
      existing.outputTokens += output;
      existing.cacheReadTokens += cacheRead;
      existing.calls += 1;
    } else {
      bucketMap.set(point.model, {
        inputTokens: input,
        outputTokens: output,
        cacheReadTokens: cacheRead,
        calls: 1,
      });
    }
  }

  return Array.from(bucketMap.entries())
    .map(([model, stats]): ModelTokenBreakdown => ({
      model,
      inputTokens: stats.inputTokens,
      outputTokens: stats.outputTokens,
      cacheReadTokens: stats.cacheReadTokens,
      totalTokens: calculateTotalTokens(
        stats.inputTokens,
        stats.outputTokens,
        stats.cacheReadTokens,
      ),
      cacheHitRatio: calculateCacheHitRatio(stats.inputTokens, stats.cacheReadTokens),
      calls: stats.calls,
    }))
    .sort((a, b) => b.totalTokens - a.totalTokens || a.model.localeCompare(b.model));
}
