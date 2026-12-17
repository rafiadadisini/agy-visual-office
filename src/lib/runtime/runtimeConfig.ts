import os from "node:os";

/**
 * Mendefinisikan profil performa adaptif runtime untuk menyesuaikan interval dan konkurensi sistem.
 */
export type PerformanceProfile = "low" | "balanced" | "high";

/**
 * Mendefinisikan kontrak konfigurasi operasional runtime yang mendukung profil adaptif dan override melalui variabel lingkungan.
 */
export interface RuntimeConfig {
  performanceProfile: PerformanceProfile;
  maxRecentBrains: number;
  maxLogEntries: number;
  maxHistoryEntries: number;
  activeWindowMs: number;
  cacheTtlMs: number;
  maxFileCache: number;
  streamIntervalMs: number;
  gitCacheTtlMs: number;
  watchDebounceMs: number;
  invalidationCooldownMs: number;
  workspaceScanConcurrency: number;
}

type ProfilePreset = Pick<
  RuntimeConfig,
  | "streamIntervalMs"
  | "cacheTtlMs"
  | "maxRecentBrains"
  | "gitCacheTtlMs"
  | "watchDebounceMs"
  | "invalidationCooldownMs"
  | "workspaceScanConcurrency"
>;

const GIB_BYTES = 1024 * 1024 * 1024;
const LOW_PROFILE_MAX_MEM_BYTES = 4 * GIB_BYTES;
const HIGH_PROFILE_MIN_MEM_BYTES = 16 * GIB_BYTES;

const BASE_RUNTIME_DEFAULTS = {
  maxLogEntries: 250,
  maxHistoryEntries: 50,
  activeWindowMs: 300000,
  maxFileCache: 256,
} as const;

const PROFILE_PRESETS: Record<PerformanceProfile, ProfilePreset> = {
  low: {
    streamIntervalMs: 4000,
    cacheTtlMs: 4000,
    maxRecentBrains: 12,
    gitCacheTtlMs: 8000,
    watchDebounceMs: 400,
    invalidationCooldownMs: 300,
    workspaceScanConcurrency: 2,
  },
  balanced: {
    streamIntervalMs: 3000,
    cacheTtlMs: 3000,
    maxRecentBrains: 20,
    gitCacheTtlMs: 6000,
    watchDebounceMs: 250,
    invalidationCooldownMs: 200,
    workspaceScanConcurrency: 3,
  },
  high: {
    streamIntervalMs: 2000,
    cacheTtlMs: 2000,
    maxRecentBrains: 24,
    gitCacheTtlMs: 4000,
    watchDebounceMs: 150,
    invalidationCooldownMs: 100,
    workspaceScanConcurrency: 4,
  },
};

/**
 * Menentukan profil performa runtime secara eksplisit atau otomatis berdasarkan jumlah CPU dan kapasitas memori sistem.
 */
export function resolvePerformanceProfile(
  rawProfile?: string | null,
  cpuCount?: number,
  totalMemBytes?: number,
): PerformanceProfile {
  const normalized = rawProfile?.trim().toLowerCase();
  if (normalized === "low" || normalized === "balanced" || normalized === "high") {
    return normalized;
  }

  const resolvedCpuCount =
    cpuCount ?? (typeof os.availableParallelism === "function" ? os.availableParallelism() : os.cpus().length);
  const resolvedTotalMemBytes = totalMemBytes ?? os.totalmem();

  if (resolvedCpuCount <= 2 || resolvedTotalMemBytes <= LOW_PROFILE_MAX_MEM_BYTES) {
    return "low";
  }
  if (resolvedCpuCount >= 8 && resolvedTotalMemBytes >= HIGH_PROFILE_MIN_MEM_BYTES) {
    return "high";
  }
  return "balanced";
}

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
 * Mengambil konfigurasi operasional runtime aktif berdasarkan profil performa dan override opsional dari variabel lingkungan.
 */
export function getRuntimeConfig(): RuntimeConfig {
  const performanceProfile = resolvePerformanceProfile(process.env.PERFORMANCE_PROFILE ?? "auto");
  const preset = PROFILE_PRESETS[performanceProfile];

  return {
    performanceProfile,
    maxRecentBrains: parsePositiveIntEnv("RUNTIME_MAX_RECENT_BRAINS", preset.maxRecentBrains),
    maxLogEntries: parsePositiveIntEnv("RUNTIME_MAX_LOG_ENTRIES", BASE_RUNTIME_DEFAULTS.maxLogEntries),
    maxHistoryEntries: parsePositiveIntEnv(
      "RUNTIME_MAX_HISTORY_ENTRIES",
      BASE_RUNTIME_DEFAULTS.maxHistoryEntries,
    ),
    activeWindowMs: parsePositiveIntEnv("RUNTIME_ACTIVE_WINDOW_MS", BASE_RUNTIME_DEFAULTS.activeWindowMs),
    cacheTtlMs: parsePositiveIntEnvList(
      ["RUNTIME_CACHE_TTL_MS", "OBSERVATION_CACHE_TTL_MS"],
      preset.cacheTtlMs,
    ),
    maxFileCache: parsePositiveIntEnv("RUNTIME_MAX_FILE_CACHE", BASE_RUNTIME_DEFAULTS.maxFileCache),
    streamIntervalMs: parsePositiveIntEnvList(
      ["RUNTIME_STREAM_INTERVAL_MS", "STREAM_INTERVAL_MS"],
      preset.streamIntervalMs,
    ),
    gitCacheTtlMs: parsePositiveIntEnv("RUNTIME_GIT_CACHE_TTL_MS", preset.gitCacheTtlMs),
    watchDebounceMs: parsePositiveIntEnv("RUNTIME_WATCH_DEBOUNCE_MS", preset.watchDebounceMs),
    invalidationCooldownMs: parsePositiveIntEnv(
      "RUNTIME_INVALIDATION_COOLDOWN_MS",
      preset.invalidationCooldownMs,
    ),
    workspaceScanConcurrency: parsePositiveIntEnv(
      "RUNTIME_WORKSPACE_SCAN_CONCURRENCY",
      preset.workspaceScanConcurrency,
    ),
  };
}
