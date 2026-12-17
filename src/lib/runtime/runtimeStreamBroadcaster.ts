import { statSync, watch, type FSWatcher } from "node:fs";
import path from "node:path";
import { subscribeAgentDefinitionChanges } from "./agentDefinitions";
import { getRuntimeMountPath } from "./format";
import { getRuntimeConfig } from "./runtimeConfig";
import { invalidateRuntimeObservationCache } from "./runtimeReaders";
import { getRuntimeSnapshot } from "./runtimeService";
import { subscribeWorkspaceFolderChanges } from "./workspaceFolders";

export const MAX_CONCURRENT_SSE_CONNECTIONS = 20;

const HEARTBEAT_INTERVAL_MS = 15_000;
const MAX_CONSECUTIVE_BACKPRESSURE = 3;

const sseEncoder = new TextEncoder();
const RETRY_DIRECTIVE_BYTES = sseEncoder.encode("retry: 3000\n\n");
const KEEPALIVE_BYTES = sseEncoder.encode(": keepalive\n\n");

interface SseSubscriber {
  id: number;
  controller: ReadableStreamDefaultController<Uint8Array>;
  closed: boolean;
  slowDrops: number;
  onCleanup: () => void;
  validateSession?: () => Promise<boolean>;
}

const subscribers = new Map<number, SseSubscriber>();

let nextSubscriberId = 0;
let broadcastTimer: ReturnType<typeof setInterval> | null = null;
let heartbeatTimer: ReturnType<typeof setInterval> | null = null;
let runtimeWatchDebounceTimer: ReturnType<typeof setTimeout> | null = null;
let unsubscribeWorkspaceWatcher: (() => void) | null = null;
let unsubscribeAgentWatcher: (() => void) | null = null;
let runtimeWatchers: FSWatcher[] = [];

let inFlight = false;
let pendingPush = false;
let lastInvalidationMs = 0;
let latestSnapshotBytes: Uint8Array | null = null;

/**
 * Mengenkode satu event Server-Sent Events beserta payload JSON menjadi potongan byte UTF-8.
 */
function encodeSseEvent(eventName: string, payload: unknown): Uint8Array {
  return sseEncoder.encode(`event: ${eventName}\ndata: ${JSON.stringify(payload)}\n\n`);
}

/**
 * Menginvalidasi cache observasi runtime sekali per jendela cooldown untuk mencegah cache thrashing saat burst perubahan file.
 */
function invalidateObservationOncePerBurst(): void {
  const nowMs = Date.now();
  const { invalidationCooldownMs } = getRuntimeConfig();
  if (nowMs - lastInvalidationMs < invalidationCooldownMs) return;
  lastInvalidationMs = nowMs;
  invalidateRuntimeObservationCache();
}

/**
 * Menghapus satu subscriber dari broadcaster dan menutup controllernya secara aman tanpa melempar error.
 */
function removeSubscriber(subscriber: SseSubscriber, closeController: boolean): void {
  if (!subscriber.closed) {
    subscriber.closed = true;
    subscribers.delete(subscriber.id);
    try {
      subscriber.onCleanup();
    } catch {
      // Mengisolasi error pembersihan listener agar tidak mengganggu siklus broadcaster.
    }
    if (closeController) {
      try {
        subscriber.controller.close();
      } catch {
        // Mengabaikan error penutupan stream yang sudah berakhir.
      }
    }
  }
  if (subscribers.size === 0) {
    stopBroadcasterResources();
  }
}

/**
 * Mengirim potongan byte terenkode ke satu subscriber dengan pengecekan desiredSize untuk mendeteksi klien lambat atau tertutup.
 */
function enqueueToSubscriber(subscriber: SseSubscriber, bytes: Uint8Array): void {
  if (subscriber.closed) return;
  const desiredSize = subscriber.controller.desiredSize;
  if (desiredSize === null) {
    removeSubscriber(subscriber, false);
    return;
  }
  if (desiredSize <= 0) {
    subscriber.slowDrops += 1;
    if (subscriber.slowDrops >= MAX_CONSECUTIVE_BACKPRESSURE) {
      removeSubscriber(subscriber, true);
    }
    return;
  }
  try {
    subscriber.controller.enqueue(bytes);
    subscriber.slowDrops = 0;
  } catch {
    removeSubscriber(subscriber, false);
  }
}

/**
 * Memeriksa ulang keabsahan sesi seluruh subscriber aktif secara paralel dan menutup koneksi subscriber yang sesinya tidak lagi sah.
 */
async function pruneInvalidSessionSubscribers(): Promise<void> {
  const activeSubscribers = Array.from(subscribers.values());
  await Promise.all(
    activeSubscribers.map(async (subscriber) => {
      if (subscriber.closed || !subscriber.validateSession) return;
      let isValid = false;
      try {
        isValid = await subscriber.validateSession();
      } catch {
        isValid = false;
      }
      if (!isValid && !subscriber.closed) {
        removeSubscriber(subscriber, true);
      }
    }),
  );
}

/**
 * Menyiarkan potongan byte UTF-8 yang sama ke seluruh subscriber aktif saat ini.
 */
function broadcastBytes(bytes: Uint8Array): void {
  for (const subscriber of Array.from(subscribers.values())) {
    enqueueToSubscriber(subscriber, bytes);
  }
}

/**
 * Memicu satu siklus pengambilan snapshot dan penyiaran terpusat dengan validasi ulang sesi sebelum mengirim payload.
 */
async function triggerBroadcast(): Promise<void> {
  if (subscribers.size === 0) return;
  if (inFlight) {
    pendingPush = true;
    return;
  }

  inFlight = true;
  try {
    await pruneInvalidSessionSubscribers();
    if (subscribers.size === 0) return;
    const snapshot = await getRuntimeSnapshot();
    await pruneInvalidSessionSubscribers();
    if (subscribers.size === 0) return;
    const encoded = encodeSseEvent("snapshot", snapshot);
    latestSnapshotBytes = encoded;
    broadcastBytes(encoded);
  } catch {
    await pruneInvalidSessionSubscribers();
    if (subscribers.size > 0) {
      broadcastBytes(encodeSseEvent("error", { message: "Gagal membaca snapshot runtime." }));
    }
  } finally {
    inFlight = false;
    if (pendingPush && subscribers.size > 0) {
      pendingPush = false;
      void triggerBroadcast();
    }
  }
}

/**
 * Memvalidasi ulang sesi seluruh subscriber aktif sebelum mengirim sinyal keepalive heartbeat berkala.
 */
async function sendHeartbeat(): Promise<void> {
  if (subscribers.size === 0) return;
  await pruneInvalidSessionSubscribers();
  if (subscribers.size > 0) {
    broadcastBytes(KEEPALIVE_BYTES);
  }
}

/**
 * Menjadwalkan invalidasi cache dan penyiaran ulang dengan debounce ringan saat file runtime berubah.
 */
function scheduleRuntimeChangeBroadcast(): void {
  if (subscribers.size === 0) return;
  if (runtimeWatchDebounceTimer) clearTimeout(runtimeWatchDebounceTimer);
  const { watchDebounceMs } = getRuntimeConfig();
  runtimeWatchDebounceTimer = setTimeout(() => {
    runtimeWatchDebounceTimer = null;
    if (subscribers.size === 0) return;
    invalidateObservationOncePerBurst();
    void triggerBroadcast();
  }, watchDebounceMs);
}

/**
 * Menangani sinyal perubahan sumber workspace atau definisi agent untuk memicu invalidasi dan siaran terbaru.
 */
function handleWorkspaceOrAgentChange(): void {
  if (subscribers.size === 0) return;
  invalidateObservationOncePerBurst();
  void triggerBroadcast();
}

/**
 * Memasang satu FSWatcher read-only secara aman pada direktori target tanpa menghentikan layanan apabila tidak tersedia.
 */
function attachSafeWatcher(targetPath: string, recursive: boolean): FSWatcher | null {
  try {
    if (!statSync(targetPath).isDirectory()) return null;
    const watcher = watch(targetPath, { recursive }, () => {
      scheduleRuntimeChangeBroadcast();
    });
    watcher.on("error", () => {
      try {
        watcher.close();
      } catch {
        // Mengabaikan kegagalan penutupan watcher yang sudah berhenti.
      }
      runtimeWatchers = runtimeWatchers.filter((item) => item !== watcher);
    });
    return watcher;
  } catch {
    return null;
  }
}

/**
 * Memasang pemantauan perubahan direktori runtime Antigravity termasuk fallback non-rekursif untuk direktori brain.
 */
function startRuntimeWatchers(): void {
  if (runtimeWatchers.length > 0) return;
  const runtimePath = getRuntimeMountPath();
  const brainPath = path.join(runtimePath, "brain");

  const rootWatcher = attachSafeWatcher(runtimePath, false);
  if (rootWatcher) runtimeWatchers.push(rootWatcher);

  const recursiveBrainWatcher = attachSafeWatcher(brainPath, true);
  if (recursiveBrainWatcher) {
    runtimeWatchers.push(recursiveBrainWatcher);
  } else {
    const fallbackBrainWatcher = attachSafeWatcher(brainPath, false);
    if (fallbackBrainWatcher) runtimeWatchers.push(fallbackBrainWatcher);
  }
}

/**
 * Mengaktifkan loop siaran berkala, heartbeat keepalive, dan seluruh pemantau file saat subscriber pertama terhubung.
 */
function startBroadcasterResources(): void {
  if (broadcastTimer) return;
  const { streamIntervalMs } = getRuntimeConfig();

  unsubscribeWorkspaceWatcher = subscribeWorkspaceFolderChanges(handleWorkspaceOrAgentChange);
  unsubscribeAgentWatcher = subscribeAgentDefinitionChanges(handleWorkspaceOrAgentChange);
  startRuntimeWatchers();

  broadcastTimer = setInterval(() => {
    void triggerBroadcast();
  }, streamIntervalMs);

  heartbeatTimer = setInterval(() => {
    void sendHeartbeat();
  }, HEARTBEAT_INTERVAL_MS);
}

/**
 * Menghentikan seluruh interval, timer debounce, dan FSWatcher ketika tidak ada lagi subscriber SSE aktif.
 */
function stopBroadcasterResources(): void {
  pendingPush = false;
  latestSnapshotBytes = null;

  if (broadcastTimer) {
    clearInterval(broadcastTimer);
    broadcastTimer = null;
  }
  if (heartbeatTimer) {
    clearInterval(heartbeatTimer);
    heartbeatTimer = null;
  }
  if (runtimeWatchDebounceTimer) {
    clearTimeout(runtimeWatchDebounceTimer);
    runtimeWatchDebounceTimer = null;
  }
  if (unsubscribeWorkspaceWatcher) {
    unsubscribeWorkspaceWatcher();
    unsubscribeWorkspaceWatcher = null;
  }
  if (unsubscribeAgentWatcher) {
    unsubscribeAgentWatcher();
    unsubscribeAgentWatcher = null;
  }
  for (const watcher of runtimeWatchers) {
    try {
      watcher.close();
    } catch {
      // Mengabaikan kegagalan penutupan FSWatcher saat menghentikan broadcaster.
    }
  }
  runtimeWatchers = [];
}

/**
 * Memeriksa apakah broadcaster masih memiliki kapasitas untuk menerima koneksi SSE baru.
 */
export function hasRuntimeStreamCapacity(): boolean {
  return subscribers.size < MAX_CONCURRENT_SSE_CONNECTIONS;
}

/**
 * Mendaftarkan klien SSE baru ke broadcaster terpusat serta mengembalikan fungsi pembersihan idempoten, atau null jika penuh.
 */
export function subscribeRuntimeStream(
  controller: ReadableStreamDefaultController<Uint8Array>,
  onCleanup: () => void = () => {},
  validateSession?: () => Promise<boolean>,
): (() => void) | null {
  if (subscribers.size >= MAX_CONCURRENT_SSE_CONNECTIONS) {
    return null;
  }

  const subscriber: SseSubscriber = {
    id: ++nextSubscriberId,
    controller,
    closed: false,
    slowDrops: 0,
    onCleanup,
    validateSession,
  };

  subscribers.set(subscriber.id, subscriber);
  startBroadcasterResources();

  enqueueToSubscriber(subscriber, RETRY_DIRECTIVE_BYTES);
  if (!subscriber.closed) {
    if (latestSnapshotBytes) {
      enqueueToSubscriber(subscriber, latestSnapshotBytes);
    } else {
      void triggerBroadcast();
    }
  }

  return (): void => {
    removeSubscriber(subscriber, false);
  };
}
