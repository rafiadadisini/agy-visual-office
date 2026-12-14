import type { RuntimeSnapshot } from "@/lib/runtime/types";
import {
  BROADCAST_CHANNEL_NAME,
  RE_ELECTION_JITTER_BASE_MS,
  RE_ELECTION_JITTER_MAX_MS,
  RUNTIME_SNAPSHOT_URL,
} from "@/components/runtime/constants";
import type { RuntimeBroadcastMessage } from "@/components/runtime/types";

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
 * Mengambil snapshot runtime terbaru dari endpoint HTTP tanpa cache browser.
 */
export async function fetchRuntimeSnapshot(signal?: AbortSignal): Promise<RuntimeSnapshot> {
  const response = await fetch(RUNTIME_SNAPSHOT_URL, {
    cache: "no-store",
    signal,
  });

  if (!response.ok) {
    throw new Error(`Permintaan snapshot runtime gagal dengan status HTTP ${response.status}.`);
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
      : "Server mengembalikan error saat membaca snapshot runtime.";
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
