import type { RuntimeSnapshot } from "@/lib/runtime/types";

/**
 * Mendefinisikan nilai kembalian konteks pemantauan snapshot runtime real-time di sisi klien.
 */
export interface UseRuntimeStreamResult {
  snapshot: RuntimeSnapshot | null;
  isLoading: boolean;
  streamError: string | null;
}

/**
 * Mendefinisikan peran koordinasi tab browser dalam sinkronisasi aliran runtime.
 */
export type TabRole = "leader" | "follower";

/**
 * Mendefinisikan struktur pesan koordinasi dan sinkronisasi state melalui BroadcastChannel.
 */
export type RuntimeBroadcastMessage =
  | { type: "leader-heartbeat"; leaderId: string; sentAt: number }
  | {
      type: "leader-snapshot";
      leaderId: string;
      snapshot: RuntimeSnapshot;
      streamError: string | null;
      sentAt: number;
    }
  | {
      type: "leader-state";
      leaderId: string;
      isLoading: boolean;
      streamError: string | null;
      sentAt: number;
    }
  | { type: "leader-release"; leaderId: string; sentAt: number }
  | { type: "follower-hello"; tabId: string; sentAt: number };

/**
 * Mendefinisikan ringkasan state transport stream untuk membalas permintaan sinkronisasi tab follower.
 */
export interface StreamSyncState {
  latestSnapshot: RuntimeSnapshot | null;
  isLoading: boolean;
  streamError: string | null;
}
