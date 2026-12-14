"use client";

import type { ReactNode } from "react";
import { createContext, useContext, useEffect, useMemo, useState } from "react";
import type { RuntimeSnapshot } from "@/lib/runtime/types";
import {
  createLeaderCoordinator,
  type LeaderCoordinator,
} from "@/components/runtime/leaderCoordinator";
import { createRuntimeStreamTransport } from "@/components/runtime/streamTransport";
import type { UseRuntimeStreamResult } from "@/components/runtime/types";

export type { UseRuntimeStreamResult };

const RuntimeContext = createContext<UseRuntimeStreamResult | null>(null);

/**
 * Menyediakan satu koneksi SSE persisten di level root beserta jeda visibilitas dan sinkronisasi antar-tab.
 */
export function RuntimeProvider({
  children,
}: Readonly<{
  children: ReactNode;
}>): ReactNode {
  const [snapshot, setSnapshot] = useState<RuntimeSnapshot | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [streamError, setStreamError] = useState<string | null>(null);

  // Menginisialisasi koordinator kepemimpinan tab dan transport stream SSE atau polling cadangan saat komponen terpasang.
  useEffect(() => {
    let isMounted = true;
    let coordinator: LeaderCoordinator | null = null;

    const streamTransport = createRuntimeStreamTransport({
      isMounted: () => isMounted,
      isLeader: () => coordinator?.isLeader() ?? false,
      onSnapshotChange: (nextSnapshot) => setSnapshot(nextSnapshot),
      onLoadingChange: (nextLoading) => setIsLoading(nextLoading),
      onStreamErrorChange: (nextError) => setStreamError(nextError),
      onBroadcastSnapshot: (nextSnapshot, nextError) =>
        coordinator?.broadcastSnapshot(nextSnapshot, nextError),
      onBroadcastState: (nextLoading, nextError) =>
        coordinator?.broadcastState(nextLoading, nextError),
    });

    coordinator = createLeaderCoordinator({
      isMounted: () => isMounted,
      getSyncState: () => streamTransport.getSyncState(),
      onBecomeLeader: () => streamTransport.start(),
      onStepDown: () => streamTransport.stop(),
      onApplyLeaderSnapshot: (nextSnapshot, nextError) =>
        streamTransport.applyBroadcastSnapshot(nextSnapshot, nextError),
      onApplyLeaderState: (nextLoading, nextError) =>
        streamTransport.applyBroadcastState(nextLoading, nextError),
    });

    coordinator.start();

    return () => {
      isMounted = false;
      coordinator?.dispose();
      streamTransport.dispose();
    };
  }, []);

  // Mememoisasi nilai konteks runtime agar komponen konsumen tidak mengalami render ulang yang tidak perlu.
  const contextValue = useMemo<UseRuntimeStreamResult>(
    () => ({ snapshot, isLoading, streamError }),
    [snapshot, isLoading, streamError],
  );

  return <RuntimeContext.Provider value={contextValue}>{children}</RuntimeContext.Provider>;
}

/**
 * Mengambil state snapshot runtime real-time dari RuntimeProvider pada tingkat akar aplikasi.
 */
export function useRuntimeContext(): UseRuntimeStreamResult {
  const context = useContext(RuntimeContext);
  if (!context) {
    throw new Error("useRuntimeContext harus dipanggil di dalam RuntimeProvider.");
  }
  return context;
}
