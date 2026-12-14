/**
 * Mendefinisikan kontrak konfigurasi operasional runtime yang mendukung override melalui variabel lingkungan.
 */
export interface RuntimeConfig {
  maxRecentBrains: number;
  maxLogEntries: number;
  maxHistoryEntries: number;
  activeWindowMs: number;
  cacheTtlMs: number;
  maxFileCache: number;
  streamIntervalMs: number;
}

const DEFAULT_RUNTIME_CONFIG: RuntimeConfig = {
  maxRecentBrains: 24,
  maxLogEntries: 250,
  maxHistoryEntries: 50,
  activeWindowMs: 300000,
  cacheTtlMs: 2000,
  maxFileCache: 256,
  streamIntervalMs: 2000,
};

/**
 * Memparsing variabel lingkungan menjadi bilangan bulat positif atau mengembalikan nilai default apabila kosong atau tidak valid.
 */
export function parsePositiveIntEnv(envKey: string, fallback: number): number {
  const raw = process.env[envKey]?.trim();
  if (!raw || !/^\d+$/.test(raw)) return fallback;
  const parsed = Number.parseInt(raw, 10);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : fallback;
}

/**
 * Memparsing daftar variabel lingkungan secara berurutan menjadi bilangan bulat positif dengan fallback nilai default.
 */
function parsePositiveIntEnvList(envKeys: string[], fallback: number): number {
  for (const envKey of envKeys) {
    const raw = process.env[envKey]?.trim();
    if (!raw || !/^\d+$/.test(raw)) continue;
    const parsed = Number.parseInt(raw, 10);
    if (Number.isSafeInteger(parsed) && parsed > 0) return parsed;
  }
  return fallback;
}

/**
 * Mengambil konfigurasi operasional runtime aktif dengan dukungan override opsional dari variabel lingkungan.
 */
export function getRuntimeConfig(): RuntimeConfig {
  return {
    maxRecentBrains: parsePositiveIntEnv(
      "RUNTIME_MAX_RECENT_BRAINS",
      DEFAULT_RUNTIME_CONFIG.maxRecentBrains,
    ),
    maxLogEntries: parsePositiveIntEnv(
      "RUNTIME_MAX_LOG_ENTRIES",
      DEFAULT_RUNTIME_CONFIG.maxLogEntries,
    ),
    maxHistoryEntries: parsePositiveIntEnv(
      "RUNTIME_MAX_HISTORY_ENTRIES",
      DEFAULT_RUNTIME_CONFIG.maxHistoryEntries,
    ),
    activeWindowMs: parsePositiveIntEnv(
      "RUNTIME_ACTIVE_WINDOW_MS",
      DEFAULT_RUNTIME_CONFIG.activeWindowMs,
    ),
    cacheTtlMs: parsePositiveIntEnvList(
      ["RUNTIME_CACHE_TTL_MS", "OBSERVATION_CACHE_TTL_MS"],
      DEFAULT_RUNTIME_CONFIG.cacheTtlMs,
    ),
    maxFileCache: parsePositiveIntEnv(
      "RUNTIME_MAX_FILE_CACHE",
      DEFAULT_RUNTIME_CONFIG.maxFileCache,
    ),
    streamIntervalMs: parsePositiveIntEnvList(
      ["RUNTIME_STREAM_INTERVAL_MS", "STREAM_INTERVAL_MS"],
      DEFAULT_RUNTIME_CONFIG.streamIntervalMs,
    ),
  };
}
