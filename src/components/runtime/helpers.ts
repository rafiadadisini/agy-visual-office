import { DEFAULT_LOCALE, formatTemplate, getDictionary, type RuntimeDictionary } from "@/lib/i18n";
import type { RuntimeSnapshot } from "@/lib/runtime/types";
import {
  BROADCAST_CHANNEL_NAME,
  RE_ELECTION_JITTER_BASE_MS,
  RE_ELECTION_JITTER_MAX_MS,
  RUNTIME_ERROR_TOKEN_PREFIX,
  RUNTIME_ERROR_TOKENS,
  RUNTIME_SNAPSHOT_URL,
} from "@/components/runtime/constants";
import type { RuntimeBroadcastMessage } from "@/components/runtime/types";

const SNAPSHOT_HTTP_ERROR_KEY = "snapshotHttpError:";

/**
 * Membentuk token error HTTP snapshot terstruktur agar dapat diterjemahkan secara reaktif di sisi klien.
 */
export function createSnapshotHttpErrorToken(status: number): string {
  return `${RUNTIME_ERROR_TOKEN_PREFIX}${SNAPSHOT_HTTP_ERROR_KEY}${status}`;
}

/**
 * Menerjemahkan token error runtime terstruktur menjadi pesan bahasa aktif atau mengembalikan pesan server apa adanya.
 */
export function resolveRuntimeErrorMessage(
  rawError: string | null,
  runtimeDict: RuntimeDictionary,
): string | null {
  if (rawError === null) {
    return null;
  }
  if (!rawError.startsWith(RUNTIME_ERROR_TOKEN_PREFIX)) {
    return rawError;
  }

  const errorCode = rawError.slice(RUNTIME_ERROR_TOKEN_PREFIX.length);
  if (errorCode === "sseDisconnectMessage") return runtimeDict.sseDisconnectMessage;
  if (errorCode === "unauthorizedError") return runtimeDict.unauthorizedError;
  if (errorCode === "sseInvalidPayload") return runtimeDict.sseInvalidPayload;
  if (errorCode === "sseServerErrorFallback") return runtimeDict.sseServerErrorFallback;
  if (errorCode === "requestTimeout") return runtimeDict.requestTimeout;
  if (errorCode === "networkFetchError") return runtimeDict.networkFetchError;
  if (errorCode.startsWith(SNAPSHOT_HTTP_ERROR_KEY)) {
    return formatTemplate(runtimeDict.snapshotHttpErrorTemplate, {
      status: errorCode.slice(SNAPSHOT_HTTP_ERROR_KEY.length),
    });
  }

  return rawError;
}

/**
 * Membuat pengenal unik per tab browser untuk koordinasi kepemimpinan BroadcastChannel.
 */
export function createTabId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `tab-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

/**
 * Membuka saluran BroadcastChannel secara aman dengan fallback null apabila API tidak didukung browser.
 */
export function createRuntimeBroadcastChannel(): BroadcastChannel | null {
  if (typeof BroadcastChannel === "undefined") {
    return null;
  }
  try {
    return new BroadcastChannel(BROADCAST_CHANNEL_NAME);
  } catch {
    return null;
  }
}

/**
 * Mengirim pesan koordinasi runtime ke seluruh tab lain melalui BroadcastChannel secara aman.
 */
export function postRuntimeBroadcast(
  channel: BroadcastChannel | null,
  message: RuntimeBroadcastMessage,
): void {
  if (!channel) {
    return;
  }
  try {
    channel.postMessage(message);
  } catch {
    // Mengabaikan kegagalan pengiriman pesan saat saluran sudah tertutup.
  }
}

/**
 * Merepresentasikan error otorisasi HTTP 401 saat endpoint runtime menolak sesi yang belum terautentikasi.
 */
export class RuntimeUnauthorizedError extends Error {
  /**
   * Menginisialisasi instance RuntimeUnauthorizedError dengan pesan baku autentikasi dari kamus default.
   */
  constructor(message = getDictionary(DEFAULT_LOCALE).runtime.unauthorizedError) {
    super(message);
    this.name = "RuntimeUnauthorizedError";
  }
}

/**
 * Merepresentasikan kegagalan permintaan snapshot HTTP non-401 dengan kode status yang dapat dilokalkan secara reaktif.
 */
export class RuntimeSnapshotHttpError extends Error {
  readonly status: number;

  /**
   * Menginisialisasi instance RuntimeSnapshotHttpError dengan token status HTTP terstruktur.
   */
  constructor(status: number) {
    super(createSnapshotHttpErrorToken(status));
    this.name = "RuntimeSnapshotHttpError";
    this.status = status;
  }
}

/**
 * Mengambil snapshot runtime terbaru dari endpoint HTTP tanpa cache browser.
 */
export async function fetchRuntimeSnapshot(signal?: AbortSignal): Promise<RuntimeSnapshot> {
  const response = await fetch(RUNTIME_SNAPSHOT_URL, {
    cache: "no-store",
    signal,
  });

  if (response.status === 401) {
    throw new RuntimeUnauthorizedError();
  }

  if (!response.ok) {
    throw new RuntimeSnapshotHttpError(response.status);
  }

  return (await response.json()) as RuntimeSnapshot;
}

/**
 * Mengonversi string stempel waktu ISO menjadi nilai milidetik epoch atau NaN bila tidak valid.
 */
export function parseGeneratedAtMs(value: string): number {
  return Date.parse(value);
}

/**
 * Mengekstrak pesan error dari payload custom event SSE atau mengembalikan null bila merupakan event putus koneksi.
 */
export function parseSseErrorPayload(event: Event): string | null {
  if (!("data" in event)) {
    return null;
  }
  const raw = (event as MessageEvent<unknown>).data;
  if (typeof raw !== "string" || raw.trim().length === 0) {
    return null;
  }
  try {
    const parsed = JSON.parse(raw) as { message?: unknown };
    return typeof parsed.message === "string" && parsed.message.trim().length > 0
      ? parsed.message
      : RUNTIME_ERROR_TOKENS.sseServerErrorFallback;
  } catch {
    return raw;
  }
}

/**
 * Memeriksa apakah tab dokumen saat ini sedang tersembunyi di browser.
 */
export function isDocumentHidden(): boolean {
  return typeof document !== "undefined" && document.hidden;
}

/**
 * Menghitung jeda pemilihan ulang acak untuk mencegah tab follower mengambil peran leader secara bersamaan.
 */
export function getElectionJitterDelayMs(): number {
  return Math.floor(Math.random() * RE_ELECTION_JITTER_MAX_MS) + RE_ELECTION_JITTER_BASE_MS;
}
