"use client";

import type { ReactNode } from "react";
import { createContext, useContext, useEffect, useMemo, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import type { RuntimeSnapshot } from "@/lib/runtime/types";
import { useLocale } from "@/components/LocaleProvider";
import { resolveRuntimeErrorMessage } from "@/components/runtime/helpers";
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
  const { t } = useLocale();
  const pathname = usePathname();
  const router = useRouter();
  const isLoginRoute = pathname === "/login" || pathname.startsWith("/login/");

  const [snapshot, setSnapshot] = useState<RuntimeSnapshot | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [streamError, setStreamError] = useState<string | null>(null);
  const [prevIsLoginRoute, setPrevIsLoginRoute] = useState<boolean>(isLoginRoute);

  // Menyelaraskan dan mereset state snapshot serta error stream ketika berpindah ke rute login.
  if (isLoginRoute !== prevIsLoginRoute) {
    setPrevIsLoginRoute(isLoginRoute);
    if (isLoginRoute) {
      setSnapshot(null);
      setStreamError(null);
    }
  }

  // Menginisialisasi koordinator kepemimpinan tab dan transport stream SSE atau polling cadangan di luar rute login.
  useEffect(() => {
    if (isLoginRoute) {
      return;
    }

    let isMounted = true;
    let hasRedirected = false;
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
      onUnauthorized: () => {
        if (!isMounted || hasRedirected) {
          return;
        }
        hasRedirected = true;
        coordinator?.dispose();
        streamTransport.dispose();
        // Mereset state snapshot dan error stream sebelum mengarahkan ulang ke halaman login.
        setSnapshot(null);
        setStreamError(null);
        const currentPath =
          typeof window !== "undefined"
            ? `${window.location.pathname}${window.location.search}`
            : "/";
        const target =
          currentPath && currentPath !== "/" && !currentPath.startsWith("/login")
            ? `/login?next=${encodeURIComponent(currentPath)}`
            : "/login";
        router.replace(target);
      },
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
  }, [isLoginRoute, router]);

  // Menerjemahkan token error runtime secara reaktif mengikuti bahasa antarmuka aktif.
  const localizedStreamError = useMemo(
    () => resolveRuntimeErrorMessage(streamError, t.runtime),
    [streamError, t.runtime],
  );

  // Mememoisasi nilai konteks runtime agar komponen konsumen tidak mengalami render ulang yang tidak perlu.
  const contextValue = useMemo<UseRuntimeStreamResult>(
    () =>
      isLoginRoute
        ? { snapshot: null, isLoading: false, streamError: null }
        : { snapshot, isLoading, streamError: localizedStreamError },
    [isLoginRoute, snapshot, isLoading, localizedStreamError],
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
