import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { getRuntimeConfig, resolvePerformanceProfile } from "@/lib/runtime/runtimeConfig";
import { MAX_PIXEL_RATIO } from "@/lib/three/scene/constants";
import {
  isSoftwareWebGLRenderer,
  resolveClientRenderProfile,
} from "@/lib/three/scene/performanceProfile";

const GIB_BYTES = 1024 * 1024 * 1024;

const RUNTIME_ENV_KEYS = [
  "PERFORMANCE_PROFILE",
  "RUNTIME_MAX_RECENT_BRAINS",
  "RUNTIME_MAX_LOG_ENTRIES",
  "RUNTIME_MAX_HISTORY_ENTRIES",
  "RUNTIME_ACTIVE_WINDOW_MS",
  "RUNTIME_CACHE_TTL_MS",
  "OBSERVATION_CACHE_TTL_MS",
  "RUNTIME_MAX_FILE_CACHE",
  "RUNTIME_STREAM_INTERVAL_MS",
  "STREAM_INTERVAL_MS",
  "RUNTIME_GIT_CACHE_TTL_MS",
  "RUNTIME_WATCH_DEBOUNCE_MS",
  "RUNTIME_INVALIDATION_COOLDOWN_MS",
  "RUNTIME_WORKSPACE_SCAN_CONCURRENCY",
] as const;

/**
 * Mengosongkan variabel lingkungan runtime dan menerapkan override sementara lalu memulihkan nilai awal secara aman.
 */
function withCleanRuntimeEnv(
  overrides: Record<string, string | undefined>,
  fn: () => void,
): void {
  const previous = new Map<string, string | undefined>();
  const allKeys = new Set<string>([...RUNTIME_ENV_KEYS, ...Object.keys(overrides)]);

  for (const key of allKeys) {
    previous.set(key, process.env[key]);
    if (Object.prototype.hasOwnProperty.call(overrides, key)) {
      const nextValue = overrides[key];
      if (nextValue === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = nextValue;
      }
    } else {
      delete process.env[key];
    }
  }

  try {
    fn();
  } finally {
    for (const [key, value] of previous.entries()) {
      if (value === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = value;
      }
    }
  }
}

/**
 * Menguji resolusi profil performa backend runtime, preset konfigurasi, override env, serta profil render klien WebGL.
 */
describe("profil performa runtime dan klien WebGL", () => {
  it("menentukan profil performa eksplisit secara case-insensitive dan mengabaikan spasi tepi", () => {
    assert.equal(resolvePerformanceProfile("low", 16, 64 * GIB_BYTES), "low");
    assert.equal(resolvePerformanceProfile("  BALANCED  ", 1, 2 * GIB_BYTES), "balanced");
    assert.equal(resolvePerformanceProfile("High", 2, 2 * GIB_BYTES), "high");
  });

  it("mendeteksi profil performa otomatis untuk kondisi low, balanced, dan high", () => {
    assert.equal(resolvePerformanceProfile("auto", 2, 16 * GIB_BYTES), "low");
    assert.equal(resolvePerformanceProfile("auto", 8, 4 * GIB_BYTES), "low");
    assert.equal(resolvePerformanceProfile("", 4, 8 * GIB_BYTES), "balanced");
    assert.equal(resolvePerformanceProfile("unknown", 8, 12 * GIB_BYTES), "balanced");
    assert.equal(resolvePerformanceProfile(null, 8, 16 * GIB_BYTES), "high");
    assert.equal(resolvePerformanceProfile(undefined, 12, 32 * GIB_BYTES), "high");
  });

  it("mengembalikan preset getRuntimeConfig sesuai profil performa aktif", () => {
    withCleanRuntimeEnv({ PERFORMANCE_PROFILE: "low" }, () => {
      assert.deepEqual(getRuntimeConfig(), {
        performanceProfile: "low",
        maxRecentBrains: 12,
        maxLogEntries: 250,
        maxHistoryEntries: 50,
        activeWindowMs: 300000,
        cacheTtlMs: 4000,
        maxFileCache: 256,
        streamIntervalMs: 4000,
        gitCacheTtlMs: 8000,
        watchDebounceMs: 400,
        invalidationCooldownMs: 300,
        workspaceScanConcurrency: 2,
      });
    });

    withCleanRuntimeEnv({ PERFORMANCE_PROFILE: "balanced" }, () => {
      assert.deepEqual(getRuntimeConfig(), {
        performanceProfile: "balanced",
        maxRecentBrains: 20,
        maxLogEntries: 250,
        maxHistoryEntries: 50,
        activeWindowMs: 300000,
        cacheTtlMs: 3000,
        maxFileCache: 256,
        streamIntervalMs: 3000,
        gitCacheTtlMs: 6000,
        watchDebounceMs: 250,
        invalidationCooldownMs: 200,
        workspaceScanConcurrency: 3,
      });
    });

    withCleanRuntimeEnv({ PERFORMANCE_PROFILE: "high" }, () => {
      assert.deepEqual(getRuntimeConfig(), {
        performanceProfile: "high",
        maxRecentBrains: 24,
        maxLogEntries: 250,
        maxHistoryEntries: 50,
        activeWindowMs: 300000,
        cacheTtlMs: 2000,
        maxFileCache: 256,
        streamIntervalMs: 2000,
        gitCacheTtlMs: 4000,
        watchDebounceMs: 150,
        invalidationCooldownMs: 100,
        workspaceScanConcurrency: 4,
      });
    });
  });

  it("menerapkan override variabel lingkungan individual serta mengabaikan nilai tidak valid", () => {
    withCleanRuntimeEnv(
      {
        PERFORMANCE_PROFILE: "low",
        RUNTIME_STREAM_INTERVAL_MS: "1500",
        STREAM_INTERVAL_MS: "9999",
        RUNTIME_CACHE_TTL_MS: "0",
        OBSERVATION_CACHE_TTL_MS: "2750",
        RUNTIME_MAX_RECENT_BRAINS: "30",
        RUNTIME_GIT_CACHE_TTL_MS: "5500",
        RUNTIME_WATCH_DEBOUNCE_MS: "320",
        RUNTIME_INVALIDATION_COOLDOWN_MS: "180",
        RUNTIME_WORKSPACE_SCAN_CONCURRENCY: "5",
        RUNTIME_MAX_LOG_ENTRIES: "500",
        RUNTIME_MAX_HISTORY_ENTRIES: "80",
        RUNTIME_ACTIVE_WINDOW_MS: "600000",
        RUNTIME_MAX_FILE_CACHE: "512",
      },
      () => {
        const config = getRuntimeConfig();
        assert.equal(config.performanceProfile, "low");
        assert.equal(config.streamIntervalMs, 1500);
        assert.equal(config.cacheTtlMs, 2750);
        assert.equal(config.maxRecentBrains, 30);
        assert.equal(config.gitCacheTtlMs, 5500);
        assert.equal(config.watchDebounceMs, 320);
        assert.equal(config.invalidationCooldownMs, 180);
        assert.equal(config.workspaceScanConcurrency, 5);
        assert.equal(config.maxLogEntries, 500);
        assert.equal(config.maxHistoryEntries, 80);
        assert.equal(config.activeWindowMs, 600000);
        assert.equal(config.maxFileCache, 512);
      },
    );

    withCleanRuntimeEnv(
      {
        PERFORMANCE_PROFILE: "balanced",
        RUNTIME_WATCH_DEBOUNCE_MS: "-10",
        RUNTIME_GIT_CACHE_TTL_MS: "abc",
      },
      () => {
        const config = getRuntimeConfig();
        assert.equal(config.watchDebounceMs, 250);
        assert.equal(config.gitCacheTtlMs, 6000);
      },
    );
  });

  it("mendeteksi software WebGL renderer secara akurat melalui isSoftwareWebGLRenderer", () => {
    assert.equal(isSoftwareWebGLRenderer("Google SwiftShader"), true);
    assert.equal(isSoftwareWebGLRenderer("llvmpipe (LLVM 15.0.7, 256 bits)"), true);
    assert.equal(isSoftwareWebGLRenderer("Microsoft Basic Render Driver"), true);
    assert.equal(isSoftwareWebGLRenderer("ANGLE (NVIDIA GeForce RTX 4070)"), false);
    assert.equal(isSoftwareWebGLRenderer(null), false);
    assert.equal(isSoftwareWebGLRenderer(undefined), false);
  });

  it("menentukan profil render klien WebGL untuk tier low, balanced, dan high", () => {
    assert.deepEqual(
      resolveClientRenderProfile({
        hardwareConcurrency: 16,
        deviceMemory: 16,
        isSoftwareRenderer: true,
      }),
      {
        tier: "low",
        maxPixelRatio: 1,
        targetFps: 30,
        antialias: false,
        isSoftwareRenderer: true,
      },
    );

    assert.deepEqual(
      resolveClientRenderProfile({
        hardwareConcurrency: 4,
        deviceMemory: 8,
        isSoftwareRenderer: false,
      }),
      {
        tier: "low",
        maxPixelRatio: 1,
        targetFps: 30,
        antialias: true,
        isSoftwareRenderer: false,
      },
    );

    assert.deepEqual(
      resolveClientRenderProfile({
        hardwareConcurrency: 8,
        deviceMemory: 4,
        isSoftwareRenderer: false,
      }),
      {
        tier: "low",
        maxPixelRatio: 1,
        targetFps: 30,
        antialias: true,
        isSoftwareRenderer: false,
      },
    );

    assert.deepEqual(
      resolveClientRenderProfile({
        hardwareConcurrency: 6,
        deviceMemory: 8,
        isSoftwareRenderer: false,
      }),
      {
        tier: "balanced",
        maxPixelRatio: 1.5,
        targetFps: 45,
        antialias: true,
        isSoftwareRenderer: false,
      },
    );

    assert.deepEqual(
      resolveClientRenderProfile({
        hardwareConcurrency: 12,
        deviceMemory: 16,
        isSoftwareRenderer: false,
      }),
      {
        tier: "high",
        maxPixelRatio: MAX_PIXEL_RATIO,
        targetFps: 60,
        antialias: true,
        isSoftwareRenderer: false,
      },
    );
  });
});
