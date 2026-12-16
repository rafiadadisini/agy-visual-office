import type { RuntimeSnapshot } from "@/lib/runtime/types";
import {
  FALLBACK_POLL_INTERVAL_MS,
  REQUEST_TIMEOUT_MS,
  RUNTIME_ERROR_TOKENS,
  RUNTIME_STREAM_URL,
  SSE_DISCONNECT_MESSAGE,
  SSE_GRACE_PERIOD_MS,
  SSE_RECONNECT_BASE_MS,
  SSE_RECONNECT_MAX_MS,
} from "@/components/runtime/constants";
import {
  fetchRuntimeSnapshot,
  isDocumentHidden,
  parseGeneratedAtMs,
  parseSseErrorPayload,
  RuntimeSnapshotHttpError,
  RuntimeUnauthorizedError,
} from "@/components/runtime/helpers";
import type { StreamSyncState } from "@/components/runtime/types";

/**
 * Mendefinisikan callback penghubung antara transport stream dan koordinator kepemimpinan tab.
 */
export interface StreamTransportCallbacks {
  isMounted: () => boolean;
  isLeader: () => boolean;
  onSnapshotChange: (snapshot: RuntimeSnapshot) => void;
  onLoadingChange: (isLoading: boolean) => void;
  onStreamErrorChange: (streamError: string | null) => void;
  onBroadcastSnapshot: (snapshot: RuntimeSnapshot, streamError: string | null) => void;
  onBroadcastState: (isLoading: boolean, streamError: string | null) => void;
  onUnauthorized?: () => void;
}

/**
 * Mendefinisikan antarmuka pengendali koneksi SSE, polling cadangan, dan sinkronisasi state snapshot.
 */
export interface RuntimeStreamTransport {
  start: () => void;
  stop: () => void;
  dispose: () => void;
  getSyncState: () => StreamSyncState;
  applyBroadcastSnapshot: (snapshot: RuntimeSnapshot, streamError: string | null) => void;
  applyBroadcastState: (isLoading: boolean, streamError: string | null) => void;
}

/**
 * Membuat pengendali transport stream runtime yang mengelola EventSource SSE dan polling HTTP cadangan.
 */
export function createRuntimeStreamTransport(
  callbacks: StreamTransportCallbacks,
): RuntimeStreamTransport {
  const unmountController = new AbortController();

  let inFlight = false;
  let isFallbackActive = false;
  let isUnauthorized = false;
  let updateSeq = 0;
  let latestAppliedSeq = 0;
  let latestGeneratedAtMs = Number.NEGATIVE_INFINITY;
  let latestSnapshot: RuntimeSnapshot | null = null;
  let currentIsLoading = true;
  let reconnectAttempt = 0;
  let sseError: string | null = null;
  let fallbackError: string | null = null;
  let pollIntervalId: ReturnType<typeof setInterval> | null = null;
  let reconnectTimerId: ReturnType<typeof setTimeout> | null = null;
  let sseGraceTimerId: ReturnType<typeof setTimeout> | null = null;
  let eventSource: EventSource | null = null;
  let activeRequestController: AbortController | null = null;

  /**
   * Mengembalikan error stream gabungan dengan memprioritaskan fallbackError atas pesan putus SSE sementara.
   */
  const getCombinedStreamError = (): string | null =>
    fallbackError !== null && sseError === SSE_DISCONNECT_MESSAGE
      ? fallbackError
      : (sseError ?? fallbackError);

  /**
   * Menyelaraskan pesan error stream gabungan ke state React dan menyiarkannya bila tab bertindak sebagai leader.
   */
  const syncStreamError = (broadcastState = true): void => {
    if (!callbacks.isMounted()) {
      return;
    }
    const nextError = getCombinedStreamError();
    callbacks.onStreamErrorChange(nextError);
    if (broadcastState && callbacks.isLeader()) {
      callbacks.onBroadcastState(currentIsLoading, nextError);
    }
  };

  /**
   * Menerapkan snapshot runtime baru hanya bila stempel waktu generatedAt tidak lebih lama dari snapshot terakhir.
   */
  const applySnapshotIfFresh = (
    nextSnapshot: RuntimeSnapshot,
    seq: number,
    fromLeaderBroadcast = false,
  ): boolean => {
    const nextTimeMs = parseGeneratedAtMs(nextSnapshot.generatedAt);
    if (Number.isFinite(nextTimeMs) && nextTimeMs < latestGeneratedAtMs) {
      return false;
    }
    if (Number.isFinite(nextTimeMs)) {
      latestGeneratedAtMs = nextTimeMs;
    }
    latestAppliedSeq = seq;
    latestSnapshot = nextSnapshot;
    currentIsLoading = false;
    callbacks.onSnapshotChange(nextSnapshot);
    callbacks.onLoadingChange(false);

    if (!fromLeaderBroadcast && callbacks.isLeader()) {
      callbacks.onBroadcastSnapshot(nextSnapshot, getCombinedStreamError());
    }
    return true;
  };

  /**
   * Menghentikan timer jadwal penyambungan ulang SSE ketika koneksi pulih atau dijeda.
   */
  const clearReconnectTimer = (): void => {
    if (reconnectTimerId !== null) {
      clearTimeout(reconnectTimerId);
      reconnectTimerId = null;
    }
  };

  /**
   * Membatalkan timer grace period error SSE ketika aliran pulih atau polling mengambil alih status error.
   */
  const clearSseGraceTimer = (): void => {
    if (sseGraceTimerId !== null) {
      clearTimeout(sseGraceTimerId);
      sseGraceTimerId = null;
    }
  };

  /**
   * Membatalkan permintaan fallback HTTP yang sedang berjalan apabila ada.
   */
  const abortActiveRequest = (): void => {
    if (activeRequestController) {
      activeRequestController.abort();
      activeRequestController = null;
    }
  };

  /**
   * Menghentikan interval polling cadangan dan membatalkan permintaan HTTP aktif.
   */
  const stopFallbackPolling = (preserveFallbackIntent = false): void => {
    if (!preserveFallbackIntent) {
      isFallbackActive = false;
    }
    if (pollIntervalId) {
      clearInterval(pollIntervalId);
      pollIntervalId = null;
    }
    abortActiveRequest();
  };

  /**
   * Menutup koneksi EventSource aktif dan membersihkan timer terkait SSE.
   */
  const closeEventSource = (): void => {
    clearReconnectTimer();
    clearSseGraceTimer();
    if (eventSource) {
      eventSource.close();
      eventSource = null;
    }
  };

  /**
   * Menghentikan seluruh transport dan memicu pengalihan autentikasi satu kali saat server mengembalikan status 401.
   */
  const handleUnauthorized = (): void => {
    if (isUnauthorized) {
      return;
    }
    isUnauthorized = true;
    reconnectAttempt = 0;
    closeEventSource();
    stopFallbackPolling();
    currentIsLoading = false;
    sseError = null;
    fallbackError = null;
    if (callbacks.isMounted()) {
      callbacks.onLoadingChange(false);
      callbacks.onStreamErrorChange(null);
    }
    callbacks.onUnauthorized?.();
  };

  /**
   * Memuat ulang snapshot runtime melalui HTTP dengan timeout per request, abort aman, dan sinkronisasi error.
   */
  const loadSnapshot = async (): Promise<void> => {
    if (
      isUnauthorized ||
      inFlight ||
      !callbacks.isMounted() ||
      isDocumentHidden() ||
      !callbacks.isLeader()
    ) {
      return;
    }
    inFlight = true;
    const reqSeq = ++updateSeq;
    const reqController = new AbortController();
    activeRequestController = reqController;
    let isTimedOut = false;

    const onUnmountAbort = (): void => reqController.abort();
    unmountController.signal.addEventListener("abort", onUnmountAbort, { once: true });
    const timeoutId = setTimeout(() => {
      isTimedOut = true;
      reqController.abort();
    }, REQUEST_TIMEOUT_MS);

    try {
      const nextSnapshot = await fetchRuntimeSnapshot(reqController.signal);
      if (isUnauthorized || !callbacks.isMounted() || reqSeq < latestAppliedSeq || !callbacks.isLeader()) {
        return;
      }
      clearSseGraceTimer();
      fallbackError = null;
      if (isFallbackActive || sseError === SSE_DISCONNECT_MESSAGE) {
        sseError = null;
      }
      syncStreamError(false);
      if (!applySnapshotIfFresh(nextSnapshot, reqSeq)) {
        syncStreamError(true);
      }
    } catch (error) {
      if (error instanceof RuntimeUnauthorizedError) {
        handleUnauthorized();
        return;
      }
      if (
        isUnauthorized ||
        !callbacks.isMounted() ||
        unmountController.signal.aborted ||
        reqSeq < latestAppliedSeq
      ) {
        return;
      }
      if (reqController.signal.aborted && !isTimedOut) {
        return;
      }
      clearSseGraceTimer();
      fallbackError = isTimedOut
        ? RUNTIME_ERROR_TOKENS.requestTimeout
        : error instanceof RuntimeSnapshotHttpError
          ? error.message
          : error instanceof TypeError || !(error instanceof Error) || !error.message.trim()
            ? RUNTIME_ERROR_TOKENS.networkFetchError
            : error.message;
      currentIsLoading = false;
      callbacks.onLoadingChange(false);
      syncStreamError(true);
    } finally {
      clearTimeout(timeoutId);
      unmountController.signal.removeEventListener("abort", onUnmountAbort);
      if (activeRequestController === reqController) {
        activeRequestController = null;
      }
      inFlight = false;
    }
  };

  /**
   * Menjalankan polling HTTP berkala dengan guard inFlight dan jeda otomatis saat dokumen tersembunyi.
   */
  const startFallbackPolling = (): void => {
    if (isUnauthorized) {
      return;
    }
    isFallbackActive = true;
    if (pollIntervalId || !callbacks.isMounted() || isDocumentHidden() || !callbacks.isLeader()) {
      return;
    }
    pollIntervalId = setInterval(() => {
      if (!isUnauthorized && !inFlight && !isDocumentHidden() && callbacks.isLeader()) {
        void loadSnapshot();
      }
    }, FALLBACK_POLL_INTERVAL_MS);
  };

  /**
   * Menjadwalkan timer grace period sebelum menampilkan pesan putus koneksi SSE sementara.
   */
  const scheduleSseGraceError = (): void => {
    if (isUnauthorized || sseGraceTimerId !== null || sseError === SSE_DISCONNECT_MESSAGE) {
      return;
    }
    sseGraceTimerId = setTimeout(() => {
      sseGraceTimerId = null;
      if (isUnauthorized || !callbacks.isMounted() || isDocumentHidden() || !callbacks.isLeader()) {
        return;
      }
      sseError = SSE_DISCONNECT_MESSAGE;
      syncStreamError(true);
    }, SSE_GRACE_PERIOD_MS);
  };

  /**
   * Menjadwalkan pembukaan ulang koneksi SSE dengan jeda backoff eksponensial saat EventSource tertutup.
   */
  const scheduleSseReconnect = (): void => {
    if (isUnauthorized || !callbacks.isMounted() || reconnectTimerId !== null || !callbacks.isLeader()) {
      return;
    }
    const delayMs = Math.min(SSE_RECONNECT_BASE_MS * 2 ** reconnectAttempt, SSE_RECONNECT_MAX_MS);
    reconnectAttempt += 1;
    reconnectTimerId = setTimeout(() => {
      reconnectTimerId = null;
      if (isUnauthorized || isDocumentHidden() || !callbacks.isLeader()) {
        return;
      }
      connectEventSource();
    }, delayMs);
  };

  /**
   * Membuka koneksi EventSource baru dan mendaftarkan pendengar pembaruan snapshot serta pemulihan koneksi tertutup.
   */
  const connectEventSource = (): void => {
    if (
      isUnauthorized ||
      !callbacks.isMounted() ||
      isDocumentHidden() ||
      !callbacks.isLeader() ||
      typeof EventSource === "undefined"
    ) {
      return;
    }
    clearReconnectTimer();
    if (eventSource) {
      eventSource.close();
      eventSource = null;
    }

    const source = new EventSource(RUNTIME_STREAM_URL);
    eventSource = source;

    source.addEventListener("open", () => {
      if (!callbacks.isMounted() || eventSource !== source || !callbacks.isLeader()) {
        return;
      }
      clearSseGraceTimer();
      reconnectAttempt = 0;
      stopFallbackPolling();
      sseError = null;
      fallbackError = null;
      syncStreamError(true);
    });

    source.addEventListener("snapshot", (event: MessageEvent<string>) => {
      if (!callbacks.isMounted() || eventSource !== source || !callbacks.isLeader()) {
        return;
      }
      try {
        const parsed = JSON.parse(event.data) as RuntimeSnapshot;
        const seq = ++updateSeq;
        clearSseGraceTimer();
        stopFallbackPolling();
        reconnectAttempt = 0;
        sseError = null;
        fallbackError = null;
        syncStreamError(false);
        if (!applySnapshotIfFresh(parsed, seq)) {
          syncStreamError(true);
        }
      } catch {
        sseError = RUNTIME_ERROR_TOKENS.sseInvalidPayload;
        syncStreamError(true);
      }
    });

    source.addEventListener("error", (event: Event) => {
      if (isUnauthorized || !callbacks.isMounted() || eventSource !== source || !callbacks.isLeader()) {
        return;
      }
      const payloadMessage = parseSseErrorPayload(event);
      if (payloadMessage !== null) {
        clearSseGraceTimer();
        sseError = payloadMessage;
        currentIsLoading = false;
        callbacks.onLoadingChange(false);
        syncStreamError(true);
        return;
      }

      if (source.readyState === EventSource.CLOSED) {
        source.close();
        eventSource = null;
      }

      scheduleSseGraceError();
      void loadSnapshot().then(() => {
        if (isUnauthorized || !callbacks.isMounted() || !callbacks.isLeader()) {
          return;
        }
        startFallbackPolling();
        if (!eventSource) {
          scheduleSseReconnect();
        }
      });
    });
  };

  /**
   * Memulai koneksi SSE utama atau beralih ke polling HTTP cadangan apabila EventSource tidak tersedia.
   */
  const start = (): void => {
    if (isUnauthorized) {
      return;
    }
    if (typeof EventSource !== "undefined") {
      connectEventSource();
    } else {
      void loadSnapshot();
      startFallbackPolling();
    }
  };

  /**
   * Menghentikan seluruh koneksi stream, polling cadangan, timer aktif, dan mereset penghitung percobaan ulang.
   */
  const stop = (): void => {
    reconnectAttempt = 0;
    closeEventSource();
    stopFallbackPolling();
  };

  /**
   * Membatalkan permintaan jaringan yang tersisa dan menghentikan seluruh timer saat provider dilepas.
   */
  const dispose = (): void => {
    unmountController.abort();
    stop();
  };

  /**
   * Mengembalikan ringkasan state snapshot dan error terbaru untuk dibagikan ke tab follower baru.
   */
  const getSyncState = (): StreamSyncState => ({
    latestSnapshot,
    isLoading: currentIsLoading,
    streamError: getCombinedStreamError(),
  });

  /**
   * Menerapkan snapshot dan status error siaran leader pada tab follower.
   */
  const applyBroadcastSnapshot = (
    nextSnapshot: RuntimeSnapshot,
    nextStreamError: string | null,
  ): void => {
    sseError = nextStreamError;
    fallbackError = null;
    callbacks.onStreamErrorChange(nextStreamError);
    applySnapshotIfFresh(nextSnapshot, ++updateSeq, true);
  };

  /**
   * Menerapkan status pemuatan dan error siaran leader pada tab follower.
   */
  const applyBroadcastState = (nextIsLoading: boolean, nextStreamError: string | null): void => {
    currentIsLoading = nextIsLoading;
    sseError = nextStreamError;
    fallbackError = null;
    callbacks.onLoadingChange(nextIsLoading);
    callbacks.onStreamErrorChange(nextStreamError);
  };

  return {
    start,
    stop,
    dispose,
    getSyncState,
    applyBroadcastSnapshot,
    applyBroadcastState,
  };
}
