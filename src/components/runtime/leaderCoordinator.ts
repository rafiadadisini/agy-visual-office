import type { RuntimeSnapshot } from "@/lib/runtime/types";
import {
  INITIAL_ELECTION_DELAY_MS,
  LEADER_HEARTBEAT_INTERVAL_MS,
  LEADER_TIMEOUT_MS,
  LEADER_WATCHDOG_INTERVAL_MS,
} from "@/components/runtime/constants";
import {
  createRuntimeBroadcastChannel,
  createTabId,
  getElectionJitterDelayMs,
  isDocumentHidden,
  postRuntimeBroadcast,
} from "@/components/runtime/helpers";
import type {
  RuntimeBroadcastMessage,
  StreamSyncState,
  TabRole,
} from "@/components/runtime/types";

/**
 * Mendefinisikan callback koordinator kepemimpinan tab untuk mengontrol siklus transport stream.
 */
export interface LeaderCoordinatorOptions {
  isMounted: () => boolean;
  getSyncState: () => StreamSyncState;
  onBecomeLeader: () => void;
  onStepDown: () => void;
  onApplyLeaderSnapshot: (snapshot: RuntimeSnapshot, streamError: string | null) => void;
  onApplyLeaderState: (isLoading: boolean, streamError: string | null) => void;
}

/**
 * Mendefinisikan antarmuka koordinator kepemimpinan antar-tab melalui BroadcastChannel.
 */
export interface LeaderCoordinator {
  start: () => void;
  dispose: () => void;
  isLeader: () => boolean;
  broadcastSnapshot: (snapshot: RuntimeSnapshot, streamError: string | null) => void;
  broadcastState: (isLoading: boolean, streamError: string | null) => void;
}

/**
 * Membuat koordinator pemilihan leader antar-tab lengkap dengan watchdog ber-jitter dan penanganan bfcache pageshow.
 */
export function createLeaderCoordinator(options: LeaderCoordinatorOptions): LeaderCoordinator {
  const tabId = createTabId();
  const channel = createRuntimeBroadcastChannel();

  let role: TabRole = "follower";
  let activeLeaderId: string | null = null;
  let lastLeaderSeenAt = 0;
  let heartbeatIntervalId: ReturnType<typeof setInterval> | null = null;
  let watchdogIntervalId: ReturnType<typeof setInterval> | null = null;
  let electionTimerId: ReturnType<typeof setTimeout> | null = null;

  /**
   * Membatalkan timer pemilihan leader yang sedang tertunda.
   */
  const clearElectionTimer = (): void => {
    if (electionTimerId !== null) {
      clearTimeout(electionTimerId);
      electionTimerId = null;
    }
  };

  /**
   * Menghentikan pengiriman heartbeat leader saat tab melepaskan kepemimpinan atau dijeda.
   */
  const clearHeartbeatInterval = (): void => {
    if (heartbeatIntervalId !== null) {
      clearInterval(heartbeatIntervalId);
      heartbeatIntervalId = null;
    }
  };

  /**
   * Memulai pengiriman heartbeat berkala selama tab aktif memegang peran leader.
   */
  const startHeartbeat = (): void => {
    clearHeartbeatInterval();
    if (!channel || role !== "leader" || isDocumentHidden()) {
      return;
    }
    postRuntimeBroadcast(channel, { type: "leader-heartbeat", leaderId: tabId, sentAt: Date.now() });
    heartbeatIntervalId = setInterval(() => {
      if (!options.isMounted() || role !== "leader" || isDocumentHidden()) {
        return;
      }
      postRuntimeBroadcast(channel, {
        type: "leader-heartbeat",
        leaderId: tabId,
        sentAt: Date.now(),
      });
    }, LEADER_HEARTBEAT_INTERVAL_MS);
  };

  /**
   * Mengambil alih peran leader untuk mengaktifkan satu koneksi stream utama pada tab terlihat.
   */
  const becomeLeader = (): void => {
    if (!options.isMounted() || isDocumentHidden()) {
      return;
    }
    clearElectionTimer();
    if (role === "leader") {
      return;
    }
    role = "leader";
    activeLeaderId = tabId;
    lastLeaderSeenAt = Date.now();
    startHeartbeat();
    options.onBecomeLeader();
  };

  /**
   * Menurunkan peran tab menjadi follower, mereset penghitung reconnect melalui callback, dan menyiarkan pelepasan leader.
   */
  const stepDownToFollower = (broadcastRelease: boolean): void => {
    const wasLeader = role === "leader";
    role = "follower";
    clearElectionTimer();
    clearHeartbeatInterval();
    options.onStepDown();

    if (wasLeader) {
      activeLeaderId = null;
      lastLeaderSeenAt = 0;
      if (broadcastRelease) {
        postRuntimeBroadcast(channel, {
          type: "leader-release",
          leaderId: tabId,
          sentAt: Date.now(),
        });
      }
    }
  };

  /**
   * Menjadwalkan pemilihan leader setelah jeda singkat agar tidak terjadi pembukaan SSE ganda antar-tab.
   */
  const scheduleElection = (delayMs: number): void => {
    if (!options.isMounted() || isDocumentHidden() || role === "leader" || electionTimerId !== null) {
      return;
    }
    electionTimerId = setTimeout(() => {
      electionTimerId = null;
      if (!options.isMounted() || isDocumentHidden() || role === "leader") {
        return;
      }
      const leaderRecentlyAlive =
        activeLeaderId !== null && Date.now() - lastLeaderSeenAt <= LEADER_TIMEOUT_MS;
      if (!leaderRecentlyAlive) {
        becomeLeader();
      }
    }, delayMs);
  };

  /**
   * Memulai ulang koordinasi kepemimpinan ketika tab menjadi terlihat atau dipulihkan dari cache browser.
   */
  const rejoinCoordination = (): void => {
    if (!options.isMounted() || isDocumentHidden()) {
      return;
    }
    if (channel) {
      postRuntimeBroadcast(channel, { type: "follower-hello", tabId, sentAt: Date.now() });
      scheduleElection(INITIAL_ELECTION_DELAY_MS);
    } else {
      becomeLeader();
    }
  };

  /**
   * Membalas pesan sapaan follower dengan heartbeat dan snapshot atau state stream terkini dari leader.
   */
  const handleFollowerHello = (): void => {
    if (role !== "leader" || isDocumentHidden()) {
      return;
    }
    postRuntimeBroadcast(channel, { type: "leader-heartbeat", leaderId: tabId, sentAt: Date.now() });
    const syncState = options.getSyncState();
    if (syncState.latestSnapshot) {
      postRuntimeBroadcast(channel, {
        type: "leader-snapshot",
        leaderId: tabId,
        snapshot: syncState.latestSnapshot,
        streamError: syncState.streamError,
        sentAt: Date.now(),
      });
      return;
    }
    postRuntimeBroadcast(channel, {
      type: "leader-state",
      leaderId: tabId,
      isLoading: syncState.isLoading,
      streamError: syncState.streamError,
      sentAt: Date.now(),
    });
  };

  /**
   * Menangani pesan koordinasi antar-tab dari BroadcastChannel untuk sinkronisasi snapshot dan failover leader.
   */
  const handleBroadcastMessage = (event: MessageEvent<RuntimeBroadcastMessage>): void => {
    if (!options.isMounted()) {
      return;
    }
    const message = event.data;
    if (!message || typeof message.type !== "string") {
      return;
    }

    if (message.type === "follower-hello") {
      handleFollowerHello();
      return;
    }

    if (message.type === "leader-heartbeat") {
      if (message.leaderId === tabId) {
        return;
      }
      if (role === "leader" && message.leaderId < tabId) {
        stepDownToFollower(false);
      }
      if (role === "follower") {
        activeLeaderId = message.leaderId;
        lastLeaderSeenAt = Date.now();
        clearElectionTimer();
      }
      return;
    }

    if (message.type === "leader-snapshot") {
      if (message.leaderId === tabId) {
        return;
      }
      if (role === "leader" && message.leaderId < tabId) {
        stepDownToFollower(false);
      }
      if (role === "follower") {
        activeLeaderId = message.leaderId;
        lastLeaderSeenAt = Date.now();
        clearElectionTimer();
        options.onApplyLeaderSnapshot(message.snapshot, message.streamError);
      }
      return;
    }

    if (message.type === "leader-state") {
      if (message.leaderId === tabId || role === "leader") {
        return;
      }
      activeLeaderId = message.leaderId;
      lastLeaderSeenAt = Date.now();
      clearElectionTimer();
      options.onApplyLeaderState(message.isLoading, message.streamError);
      return;
    }

    if (message.type === "leader-release") {
      if (role === "follower" && message.leaderId === activeLeaderId) {
        activeLeaderId = null;
        lastLeaderSeenAt = 0;
        if (!isDocumentHidden()) {
          scheduleElection(getElectionJitterDelayMs());
        }
      }
    }
  };

  /**
   * Menjeda koneksi stream saat tab disembunyikan lalu menyambungkan ulang koordinasi saat tab kembali terlihat.
   */
  const handleVisibilityChange = (): void => {
    if (!options.isMounted()) {
      return;
    }
    if (isDocumentHidden()) {
      stepDownToFollower(true);
      return;
    }
    rejoinCoordination();
  };

  /**
   * Melepaskan peran leader seketika saat halaman ditutup atau dinavigasikan keluar oleh browser.
   */
  const handlePageHide = (): void => {
    stepDownToFollower(true);
  };

  /**
   * Mengaktifkan ulang koordinasi leader saat halaman dipulihkan dari bfcache browser.
   */
  const handlePageShow = (event: PageTransitionEvent): void => {
    if (!options.isMounted() || !event.persisted) {
      return;
    }
    if (role === "follower") {
      activeLeaderId = null;
      lastLeaderSeenAt = 0;
    }
    rejoinCoordination();
  };

  /**
   * Mendaftarkan seluruh pendengar siklus halaman, saluran BroadcastChannel, dan watchdog timeout leader.
   */
  const start = (): void => {
    if (channel) {
      channel.addEventListener("message", handleBroadcastMessage);
      watchdogIntervalId = setInterval(() => {
        if (!options.isMounted() || isDocumentHidden() || role === "leader") {
          return;
        }
        const isLeaderTimedOut =
          activeLeaderId !== null && Date.now() - lastLeaderSeenAt > LEADER_TIMEOUT_MS;
        if (isLeaderTimedOut) {
          activeLeaderId = null;
          lastLeaderSeenAt = 0;
          scheduleElection(getElectionJitterDelayMs());
        } else if (activeLeaderId === null && electionTimerId === null) {
          scheduleElection(INITIAL_ELECTION_DELAY_MS);
        }
      }, LEADER_WATCHDOG_INTERVAL_MS);
    }

    if (typeof document !== "undefined") {
      document.addEventListener("visibilitychange", handleVisibilityChange);
    }
    if (typeof window !== "undefined") {
      window.addEventListener("pagehide", handlePageHide);
      window.addEventListener("pageshow", handlePageShow);
    }

    rejoinCoordination();
  };

  /**
   * Membersihkan seluruh interval, pendengar DOM, peran kepemimpinan, dan saluran BroadcastChannel.
   */
  const dispose = (): void => {
    if (watchdogIntervalId !== null) {
      clearInterval(watchdogIntervalId);
      watchdogIntervalId = null;
    }
    if (typeof document !== "undefined") {
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    }
    if (typeof window !== "undefined") {
      window.removeEventListener("pagehide", handlePageHide);
      window.removeEventListener("pageshow", handlePageShow);
    }
    stepDownToFollower(true);
    if (channel) {
      channel.removeEventListener("message", handleBroadcastMessage);
      channel.close();
    }
  };

  /**
   * Mengembalikan status apakah tab ini sedang memegang peran leader aktif.
   */
  const isLeader = (): boolean => role === "leader";

  /**
   * Menyiarkan snapshot terbaru beserta status error gabungan dari leader ke seluruh tab follower.
   */
  const broadcastSnapshot = (snapshot: RuntimeSnapshot, streamError: string | null): void => {
    postRuntimeBroadcast(channel, {
      type: "leader-snapshot",
      leaderId: tabId,
      snapshot,
      streamError,
      sentAt: Date.now(),
    });
  };

  /**
   * Menyiarkan perubahan status pemuatan dan error dari leader ke seluruh tab follower.
   */
  const broadcastState = (isLoading: boolean, streamError: string | null): void => {
    postRuntimeBroadcast(channel, {
      type: "leader-state",
      leaderId: tabId,
      isLoading,
      streamError,
      sentAt: Date.now(),
    });
  };

  return {
    start,
    dispose,
    isLeader,
    broadcastSnapshot,
    broadcastState,
  };
}
