/**
 * Menyediakan konstanta konfigurasi koneksi SSE, polling cadangan, dan pemilihan leader antar-tab.
 */
export const RUNTIME_SNAPSHOT_URL = "/api/runtime";
export const RUNTIME_STREAM_URL = "/api/runtime/stream";
export const BROADCAST_CHANNEL_NAME = "agy-visual-office-runtime-stream-v1";
export const FALLBACK_POLL_INTERVAL_MS = 2500;
export const REQUEST_TIMEOUT_MS = 8000;
export const SSE_RECONNECT_BASE_MS = 3000;
export const SSE_RECONNECT_MAX_MS = 30000;
export const SSE_GRACE_PERIOD_MS = 5000;
export const LEADER_HEARTBEAT_INTERVAL_MS = 2000;
export const LEADER_TIMEOUT_MS = 5000;
export const LEADER_WATCHDOG_INTERVAL_MS = 1000;
export const INITIAL_ELECTION_DELAY_MS = 250;
export const RE_ELECTION_JITTER_BASE_MS = 50;
export const RE_ELECTION_JITTER_MAX_MS = 100;
export const RUNTIME_ERROR_TOKEN_PREFIX = "__i18n__:runtime.";
export const RUNTIME_ERROR_TOKENS = {
  sseDisconnectMessage: `${RUNTIME_ERROR_TOKEN_PREFIX}sseDisconnectMessage`,
  unauthorizedError: `${RUNTIME_ERROR_TOKEN_PREFIX}unauthorizedError`,
  sseInvalidPayload: `${RUNTIME_ERROR_TOKEN_PREFIX}sseInvalidPayload`,
  sseServerErrorFallback: `${RUNTIME_ERROR_TOKEN_PREFIX}sseServerErrorFallback`,
  requestTimeout: `${RUNTIME_ERROR_TOKEN_PREFIX}requestTimeout`,
  networkFetchError: `${RUNTIME_ERROR_TOKEN_PREFIX}networkFetchError`,
} as const;
export const SSE_DISCONNECT_MESSAGE = RUNTIME_ERROR_TOKENS.sseDisconnectMessage;
