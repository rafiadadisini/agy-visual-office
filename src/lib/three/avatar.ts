import * as THREE from "three";
import { DEFAULT_LOCALE, type Locale } from "@/lib/i18n";
import {
  advanceTransitionWalk,
  allocateIdleLoungeDestination,
  assignTransitionWaypoints,
  buildAgentsSignature,
  buildEphemeralSignature,
  buildSlotMapSignature,
  buildTransitionWaypoints,
  claimFreeLoungeSlot,
  collectOccupiedStrollIndices,
  completeTransitionArrival,
  initCreatedRackVisitWaypoints,
  isIdleLoungeActivity,
  LOUNGE_SLOT_ACTIVITIES,
  preCountOngoingRackVisitors,
  resolveActivePlacement,
  resolveEphemeralHomeSlot,
  resolveRackVisitAssignment,
  resolveVisitSlot,
  scheduleNextLoungeSwitch,
  startLoungeStrollToPoint,
  subagentToAgentInput,
  tickVisitingRackState,
} from "@/lib/three/avatar/navigation";
import {
  animateLoungeActivityPose,
  animateLoungeStrollPausePose,
  animateVisitingPose,
  animateWorkingPose,
  animateWorkingStandingPose,
} from "@/lib/three/avatar/poses";
import {
  applyRigBlueprintLayering,
  applyRigOpacity,
  buildAvatarRig,
  disposeAvatarMaterials,
  isAlertHealthState,
  setHandPropsVisible,
  syncActivityProp,
  syncAvatarBadge,
  syncFeedbackBadgeLocale,
} from "@/lib/three/avatar/rigBuilder";
import {
  ALERT_COLOR,
  type AvatarActivity,
  type AvatarRig,
  type AvatarSystem,
  ENVELOPE_BASE_Y,
  EPHEMERAL_BASE_OPACITY,
  EPHEMERAL_FADE_OUT_SECONDS,
  FEEDBACK_BADGE_BASE_Y,
  IDLE_LEAVE_DESK_GRACE_SECONDS,
  NORMAL_TINT_COLOR,
} from "@/lib/three/avatar/types";
import { OfficeNavigationGrid } from "@/lib/three/navigation";
import { normalizeFolderKey } from "@/lib/three/properti";
import type {
  BlueprintAgentRoute,
  DeskMouseMotionState,
  ObstacleRect,
  OfficeAgentInput,
  OfficeEphemeralSubagentInput,
  SceneSlot,
} from "@/lib/three/types";
import { clearGroup, disposeObject3D, hashString } from "@/lib/three/utils";

export type { AvatarSystem };

/**
 * Membangun sistem manajemen avatar 3D prosedural dengan rig persisten untuk seluruh agent aktif, idle, dan subagent sementara.
 */
export function createAvatarSystem(initialLocale: Locale = DEFAULT_LOCALE): AvatarSystem {
  const group = new THREE.Group();
  group.name = "Avatar";
  let currentLocale: Locale = initialLocale;

  const rigs = new Map<string, AvatarRig>();
  const ephemeralRigs = new Map<string, AvatarRig>();
  const deskMouseStates = new Map<string, DeskMouseMotionState>();
  const workingAtDeskAgentIds = new Set<string>();
  const cachedRoutes: BlueprintAgentRoute[] = [];
  const navGrid = new OfficeNavigationGrid();
  let lastAgentsSignature: string | null = null;
  let lastAgentsRackSig: string | null = null;
  let lastEphemeralSignature: string | null = null;
  let lastEphemeralRackSig: string | null = null;
  let lastElapsedSeconds: number | null = null;
  let pendingFeedbackActive = false;
  let blueprintModeEnabled = false;
  let workingDeskVersion = 0;

  /**
   * Memeriksa perubahan status duduk bekerja pada meja kerja lalu menaikkan nomor versi saat terjadi transisi atau perubahan aktivitas.
   */
  const syncWorkingDeskVersionState = (forceBump = false): void => {
    let changed = forceBump;
    for (const rig of rigs.values()) {
      const isWorkingNow =
        (rig.agent.status === "active" || rig.pendingIdleSince !== null) &&
        !rig.isTransitioning &&
        rig.activity === "working";
      const nextKind = rig.agent.activityKind;
      const nextStatus = rig.agent.status;
      const nextHealth = rig.agent.healthState;

      if (
        isWorkingNow !== rig.wasWorkingAtDesk ||
        (isWorkingNow &&
          (nextKind !== rig.lastWorkingDeskKind ||
            nextStatus !== rig.lastWorkingDeskStatus ||
            nextHealth !== rig.lastWorkingDeskHealth))
      ) {
        rig.wasWorkingAtDesk = isWorkingNow;
        rig.lastWorkingDeskKind = nextKind;
        rig.lastWorkingDeskStatus = nextStatus;
        rig.lastWorkingDeskHealth = nextHealth;
        changed = true;
      }
    }
    if (changed) {
      workingDeskVersion += 1;
    }
  };

  /**
   * Mengatur visibilitas badge menunggu feedback di atas coordinator-agent secara real-time.
   */
  const setPendingFeedback = (active: boolean): void => {
    pendingFeedbackActive = active;
    const coordinatorRig = rigs.get("coordinator-agent");
    if (coordinatorRig?.feedbackBadgeSprite) {
      coordinatorRig.feedbackBadgeSprite.visible = active;
    }
  };

  /**
   * Mengaktifkan atau menonaktifkan layering render Mode Blueprint untuk seluruh rig avatar permanen dan sementara.
   */
  const setBlueprintMode = (enabled: boolean): void => {
    blueprintModeEnabled = enabled;
    for (const rig of rigs.values()) {
      applyRigBlueprintLayering(rig.root, enabled);
    }
    for (const rig of ephemeralRigs.values()) {
      applyRigBlueprintLayering(rig.root, enabled);
    }
  };

  /**
   * Memperbarui seluruh badge kepala avatar dan badge feedback secara in-place saat kode bahasa berubah.
   */
  const setLocale = (locale: Locale): void => {
    if (currentLocale === locale) {
      return;
    }
    currentLocale = locale;
    for (const rig of rigs.values()) {
      syncAvatarBadge(rig, rig.agent, rig.activity, locale);
      if (rig.feedbackBadgeSprite) {
        syncFeedbackBadgeLocale(rig.feedbackBadgeSprite, locale);
      }
    }
    for (const rig of ephemeralRigs.values()) {
      syncAvatarBadge(rig, rig.agent, rig.activity, locale);
    }
  };

  /**
   * Menyinkronkan daftar avatar permanen beserta kunjungan ke agent lain atau rak server workspace.
   */
  const syncPermanentAvatars = (
    agents: readonly OfficeAgentInput[],
    workstationSlots: ReadonlyMap<string, SceneSlot> | undefined,
    serverRackSlots: ReadonlyMap<string, SceneSlot> | undefined,
    rackSlotsSig: string,
    rackVisitorCounts: Map<string, number>,
  ): void => {
    const nextSignature = buildAgentsSignature(agents, workstationSlots);
    const rackLayoutChanged = lastAgentsRackSig !== null && rackSlotsSig !== lastAgentsRackSig;
    if (nextSignature === lastAgentsSignature && rackSlotsSig === lastAgentsRackSig) {
      for (const rig of rigs.values()) {
        if (rig.activity === "visiting_rack" && rig.rackVisitFolder) {
          const key = normalizeFolderKey(rig.rackVisitFolder);
          if (key) {
            rackVisitorCounts.set(key, (rackVisitorCounts.get(key) ?? 0) + 1);
          }
        }
      }
      return;
    }
    lastAgentsSignature = nextSignature;
    lastAgentsRackSig = rackSlotsSig;

    let removedWorkingDeskRig = false;
    const incomingIds = new Set(agents.map((agent) => agent.id));
    for (const [agentId, rig] of rigs.entries()) {
      if (!incomingIds.has(agentId)) {
        if (rig.wasWorkingAtDesk) {
          removedWorkingDeskRig = true;
        }
        deskMouseStates.delete(agentId);
        disposeObject3D(rig.root);
        disposeAvatarMaterials(rig.materials);
        group.remove(rig.root);
        rigs.delete(agentId);
      }
    }

    if (agents.length === 0) {
      syncWorkingDeskVersionState(removedWorkingDeskRig);
      return;
    }

    let fallbackIndex = 0;
    let walkingCount = 0;
    const occupiedSlotKeys = new Set<string>();
    const occupiedStrollIndices = new Set<number>();
    const currentElapsed = lastElapsedSeconds ?? 0;

    // Mengunci slot dan titik jelajah lounge aktif milik agent idle untuk menjaga konsistensi selama sinkronisasi
    for (const agent of agents) {
      if (agent.status === "active") {
        continue;
      }
      const existingRig = rigs.get(agent.id);
      if (
        existingRig &&
        existingRig.agent.tier === agent.tier &&
        isIdleLoungeActivity(existingRig.activity)
      ) {
        if (existingRig.loungeSlotKey) {
          occupiedSlotKeys.add(existingRig.loungeSlotKey);
        }
        if (existingRig.activity === "walking_lounge" && existingRig.strollPointIndex >= 0) {
          occupiedStrollIndices.add(existingRig.strollPointIndex);
        }
      }
    }

    // Menentukan slot rumah (meja kerja atau lounge) untuk seluruh agent pada fase pertama
    const homePlacements = new Map<
      string,
      {
        activity: AvatarActivity;
        slot: SceneSlot;
        strollPointIndex: number;
        loungeSlotKey: string | null;
        preservedIdle: boolean;
      }
    >();

    for (const agent of agents) {
      const existingRig = rigs.get(agent.id);
      if (agent.status === "active") {
        if (existingRig) {
          existingRig.pendingIdleSince = null;
        }
        const placement = resolveActivePlacement(agent.id, fallbackIndex, workstationSlots);
        if (placement.usedFallback) {
          fallbackIndex += 1;
        }
        homePlacements.set(agent.id, {
          activity: placement.activity,
          slot: placement.slot,
          strollPointIndex: -1,
          loungeSlotKey: null,
          preservedIdle: false,
        });
        continue;
      }

      // Menahan avatar yang baru idle di meja kerja selama masa jeda 4 detik sebelum berpindah ke lounge
      const canHoldAtDesk =
        existingRig !== undefined &&
        (existingRig.activity === "working" || existingRig.activity === "working_standing") &&
        !isAlertHealthState(agent.healthState) &&
        !agent.activeInteraction;
      if (canHoldAtDesk) {
        if (existingRig.pendingIdleSince === null) {
          existingRig.pendingIdleSince = currentElapsed;
        }
        if (currentElapsed - existingRig.pendingIdleSince < IDLE_LEAVE_DESK_GRACE_SECONDS) {
          const placement = resolveActivePlacement(agent.id, fallbackIndex, workstationSlots);
          if (placement.usedFallback) {
            fallbackIndex += 1;
          }
          homePlacements.set(agent.id, {
            activity: placement.activity,
            slot: placement.slot,
            strollPointIndex: -1,
            loungeSlotKey: null,
            preservedIdle: false,
          });
          continue;
        }
        existingRig.pendingIdleSince = null;
      } else if (existingRig) {
        existingRig.pendingIdleSince = null;
      }

      if (
        existingRig &&
        existingRig.agent.tier === agent.tier &&
        isIdleLoungeActivity(existingRig.activity)
      ) {
        homePlacements.set(agent.id, {
          activity: existingRig.activity,
          slot: existingRig.targetSlot,
          strollPointIndex: existingRig.strollPointIndex,
          loungeSlotKey: existingRig.loungeSlotKey,
          preservedIdle: true,
        });
        continue;
      }

      const dest = allocateIdleLoungeDestination(
        agent.id,
        occupiedSlotKeys,
        occupiedStrollIndices,
        walkingCount,
        navGrid,
      );
      if (dest.activity === "walking_lounge") {
        walkingCount += 1;
      }
      homePlacements.set(agent.id, {
        activity: dest.activity,
        slot: dest.slot,
        strollPointIndex: dest.strollPointIndex,
        loungeSlotKey: dest.loungeSlotKey,
        preservedIdle: false,
      });
    }

    // Menghitung lebih awal pengunjung rak yang sedang berjalan agar pengunjung baru tidak menumpuk
    const preCountedRackAgentIds = preCountOngoingRackVisitors(
      agents,
      rigs,
      serverRackSlots,
      rackLayoutChanged,
      rackVisitorCounts,
      (agent) => {
        const targetId = agent.activeInteraction?.targetAgentId ?? null;
        const hasValidVisitTarget = Boolean(
          targetId && targetId !== agent.id && homePlacements.has(targetId),
        );
        if (agent.status !== "active" || hasValidVisitTarget || !agent.targetFolder) {
          return null;
        }
        return { id: agent.id, targetFolder: agent.targetFolder };
      },
    );

    // Menerapkan penempatan akhir termasuk kunjungan ke agent penerima maupun kunjungan singkat ke rak server
    for (const agent of agents) {
      const home = homePlacements.get(agent.id);
      if (!home) {
        continue;
      }

      let nextActivity: AvatarActivity = home.activity;
      let nextSlot: SceneSlot = home.slot;
      const nextStrollPointIndex = home.strollPointIndex;
      let nextVisitingTargetId: string | null = null;
      let nextRackVisitFolder: string | null = null;
      let preserveRackVisit = false;

      const existingRig = rigs.get(agent.id);
      const targetId = agent.activeInteraction?.targetAgentId ?? null;
      if (targetId && targetId !== agent.id && homePlacements.has(targetId)) {
        const targetHome = homePlacements.get(targetId)!;
        const targetPos = { x: targetHome.slot.x, z: targetHome.slot.z };
        const senderPos = existingRig
          ? { x: existingRig.root.position.x, z: existingRig.root.position.z }
          : { x: home.slot.x, z: home.slot.z };

        nextActivity = "visiting";
        nextSlot = resolveVisitSlot(senderPos, targetPos, hashString(agent.id), navGrid);
        nextVisitingTargetId = targetId;
        if (existingRig) {
          existingRig.rackVisitArrived = false;
          existingRig.rackVisitUntil = 0;
        }
      } else {
        const rackPlan = resolveRackVisitAssignment(
          existingRig,
          agent.status === "active",
          agent.targetFolder,
          home.activity,
          home.slot,
          serverRackSlots,
          currentElapsed,
          rackVisitorCounts,
          navGrid,
          rackLayoutChanged,
          preCountedRackAgentIds.has(agent.id),
        );
        nextActivity = rackPlan.activity;
        nextSlot = rackPlan.slot;
        nextRackVisitFolder = rackPlan.rackVisitFolder;
        preserveRackVisit = rackPlan.preserveVisit;
      }

      const tierChanged = existingRig ? existingRig.agent.tier !== agent.tier : false;
      let preservedCooldownMap: Map<string, number> | undefined;
      if (existingRig && tierChanged) {
        if (existingRig.wasWorkingAtDesk) {
          removedWorkingDeskRig = true;
        }
        deskMouseStates.delete(agent.id);
        preservedCooldownMap = new Map(existingRig.rackVisitCooldownMap);
        disposeObject3D(existingRig.root);
        disposeAvatarMaterials(existingRig.materials);
        group.remove(existingRig.root);
        rigs.delete(agent.id);
      }

      if (!existingRig || tierChanged) {
        const initialSwitchAt = scheduleNextLoungeSwitch(
          currentElapsed,
          hashString(agent.id),
          0,
        );
        const startSlot = nextActivity === "visiting_rack" ? home.slot : nextSlot;
        const createdRig = buildAvatarRig(
          agent,
          nextActivity,
          startSlot,
          nextActivity === "walking_lounge" ? nextStrollPointIndex : -1,
          nextVisitingTargetId,
          pendingFeedbackActive,
          nextActivity === "visiting" || nextActivity === "visiting_rack"
            ? null
            : home.loungeSlotKey,
          initialSwitchAt,
          {
            homeActivity: home.activity,
            homeSlot: home.slot,
            rackVisitFolder: nextRackVisitFolder,
            cooldownMap: preservedCooldownMap,
            locale: currentLocale,
          },
        );
        createdRig.targetSlot = { ...nextSlot };
        if (nextActivity === "visiting_rack") {
          initCreatedRackVisitWaypoints(createdRig, startSlot, nextSlot, navGrid);
        }
        applyRigBlueprintLayering(createdRig.root, blueprintModeEnabled);
        rigs.set(agent.id, createdRig);
        group.add(createdRig.root);
        continue;
      }

      const previousActivity = existingRig.activity;
      existingRig.agent = agent;
      existingRig.homeActivity = home.activity;
      existingRig.homeSlot = { ...home.slot };
      existingRig.activity = nextActivity;
      existingRig.visitingTargetId = nextVisitingTargetId;
      existingRig.rackVisitFolder = nextRackVisitFolder;
      existingRig.loungeSlotKey =
        nextActivity === "visiting" || nextActivity === "visiting_rack"
          ? null
          : home.loungeSlotKey;
      existingRig.envelopeGroup.visible = (agent.undeliveredCount ?? 0) > 0;
      if (existingRig.feedbackBadgeSprite) {
        existingRig.feedbackBadgeSprite.visible = pendingFeedbackActive;
      }
      syncActivityProp(existingRig, nextActivity, blueprintModeEnabled);
      syncAvatarBadge(existingRig, agent, nextActivity, currentLocale);

      // Mempertahankan aktivitas dan transisi lounge maupun kunjungan rak yang sedang berlangsung pada target sama
      if ((home.preservedIdle && nextActivity !== "visiting") || preserveRackVisit) {
        continue;
      }

      existingRig.strollPointIndex = nextActivity === "walking_lounge" ? nextStrollPointIndex : -1;
      existingRig.strollPauseUntil = 0;

      const targetChanged =
        Math.hypot(
          nextSlot.x - existingRig.targetSlot.x,
          nextSlot.z - existingRig.targetSlot.z,
        ) > 0.05 || previousActivity !== nextActivity;

      existingRig.targetSlot = { ...nextSlot };

      if (targetChanged) {
        const waypoints = buildTransitionWaypoints(
          existingRig.root.position.x,
          existingRig.root.position.z,
          nextSlot.x,
          nextSlot.z,
          navGrid,
        );
        if (waypoints.length > 0) {
          assignTransitionWaypoints(existingRig, waypoints);
        } else {
          assignTransitionWaypoints(existingRig, []);
          existingRig.root.position.set(nextSlot.x, nextSlot.y, nextSlot.z);
          completeTransitionArrival(existingRig, currentElapsed);
        }
      } else if (
        !existingRig.isTransitioning &&
        (nextActivity === "working" || nextActivity === "working_standing")
      ) {
        // Menyelaraskan posisi dan arah hadap avatar kerja ketika koordinat meja bergeser tipis di bawah ambang transisi
        existingRig.root.position.set(nextSlot.x, nextSlot.y, nextSlot.z);
        existingRig.root.rotation.y = nextSlot.rotationY;
      }
    }

    syncWorkingDeskVersionState(removedWorkingDeskRig);
  };

  /**
   * Menyinkronkan subagent sementara semi-transparan di samping meja induk atau overflow beserta kunjungan ke rak server.
   */
  const syncEphemeralSubagents = (
    subagents: readonly OfficeEphemeralSubagentInput[] | undefined,
    workstationSlots: ReadonlyMap<string, SceneSlot> | undefined,
    serverRackSlots: ReadonlyMap<string, SceneSlot> | undefined,
    rackSlotsSig: string,
    rackVisitorCounts: Map<string, number>,
  ): void => {
    const list = subagents ?? [];
    const nextSignature = buildEphemeralSignature(list, workstationSlots, serverRackSlots);
    const rackLayoutChanged = lastEphemeralRackSig !== null && rackSlotsSig !== lastEphemeralRackSig;
    if (nextSignature === lastEphemeralSignature && !rackLayoutChanged) {
      return;
    }
    lastEphemeralSignature = nextSignature;
    lastEphemeralRackSig = rackSlotsSig;

    const incomingIds = new Set(list.map((sub) => sub.id));
    for (const rig of ephemeralRigs.values()) {
      if (!incomingIds.has(rig.agent.id) && !rig.isFadingOut) {
        rig.isFadingOut = true;
        rig.fadeRemaining = EPHEMERAL_FADE_OUT_SECONDS;
        assignTransitionWaypoints(rig, []);
      }
    }

    if (list.length === 0) {
      return;
    }

    const preCountedEphemeralIds = preCountOngoingRackVisitors(
      list,
      ephemeralRigs,
      serverRackSlots,
      rackLayoutChanged,
      rackVisitorCounts,
      (sub) => (sub.targetFolder ? { id: sub.id, targetFolder: sub.targetFolder } : null),
    );

    const currentElapsed = lastElapsedSeconds ?? 0;
    const usedPositions: { x: number; z: number }[] = workstationSlots
      ? Array.from(workstationSlots.values()).map((slot) => ({ x: slot.x, z: slot.z }))
      : [];
    let overflowIndex = 0;

    for (const sub of list) {
      const existingRig = ephemeralRigs.get(sub.id);
      if (existingRig) {
        existingRig.isFadingOut = false;
        existingRig.fadeRemaining = EPHEMERAL_FADE_OUT_SECONDS;
      }

      const placement = resolveEphemeralHomeSlot(
        sub,
        overflowIndex,
        workstationSlots,
        usedPositions,
        navGrid,
      );
      if (placement.usedOverflow) {
        overflowIndex += 1;
      }

      const rackPlan = resolveRackVisitAssignment(
        existingRig,
        true,
        sub.targetFolder,
        "working_standing",
        placement.slot,
        serverRackSlots,
        currentElapsed,
        rackVisitorCounts,
        navGrid,
        rackLayoutChanged,
        preCountedEphemeralIds.has(sub.id),
      );

      const agentView = subagentToAgentInput(sub);

      if (!existingRig) {
        const createdRig = buildAvatarRig(
          agentView,
          rackPlan.activity,
          placement.slot,
          -1,
          null,
          false,
          null,
          0,
          {
            isEphemeral: true,
            homeActivity: "working_standing",
            homeSlot: placement.slot,
            rackVisitFolder: rackPlan.rackVisitFolder,
            locale: currentLocale,
          },
        );
        createdRig.targetSlot = { ...rackPlan.slot };
        if (rackPlan.activity === "visiting_rack") {
          initCreatedRackVisitWaypoints(createdRig, placement.slot, rackPlan.slot, navGrid);
        }
        applyRigOpacity(createdRig, EPHEMERAL_BASE_OPACITY);
        applyRigBlueprintLayering(createdRig.root, blueprintModeEnabled);
        ephemeralRigs.set(sub.id, createdRig);
        group.add(createdRig.root);
        continue;
      }

      const previousActivity = existingRig.activity;
      existingRig.agent = agentView;
      existingRig.homeActivity = "working_standing";
      existingRig.homeSlot = { ...placement.slot };
      existingRig.activity = rackPlan.activity;
      existingRig.rackVisitFolder = rackPlan.rackVisitFolder;
      syncActivityProp(existingRig, rackPlan.activity, blueprintModeEnabled);
      syncAvatarBadge(existingRig, agentView, rackPlan.activity, currentLocale);
      applyRigOpacity(existingRig, EPHEMERAL_BASE_OPACITY);
      applyRigBlueprintLayering(existingRig.root, blueprintModeEnabled);

      if (rackPlan.preserveVisit) {
        continue;
      }

      const targetChanged =
        Math.hypot(
          rackPlan.slot.x - existingRig.targetSlot.x,
          rackPlan.slot.z - existingRig.targetSlot.z,
        ) > 0.05 || previousActivity !== rackPlan.activity;
      existingRig.targetSlot = { ...rackPlan.slot };

      if (targetChanged) {
        const waypoints = buildTransitionWaypoints(
          existingRig.root.position.x,
          existingRig.root.position.z,
          rackPlan.slot.x,
          rackPlan.slot.z,
          navGrid,
        );
        if (waypoints.length > 0) {
          assignTransitionWaypoints(existingRig, waypoints);
        } else {
          assignTransitionWaypoints(existingRig, []);
          existingRig.root.position.set(rackPlan.slot.x, rackPlan.slot.y, rackPlan.slot.z);
          existingRig.root.rotation.y = rackPlan.slot.rotationY;
          setHandPropsVisible(existingRig, true);
          animateWorkingStandingPose(existingRig, currentElapsed);
        }
      }
    }
  };

  /**
   * Menyinkronkan daftar avatar permanen dan subagent sementara 3D secara persisten tanpa menghapus rig aktif.
   */
  const syncAvatars = (
    agents: readonly OfficeAgentInput[],
    workstationSlots?: ReadonlyMap<string, SceneSlot>,
    obstacles?: readonly ObstacleRect[],
    serverRackSlots?: ReadonlyMap<string, SceneSlot>,
    ephemeralSubagents?: readonly OfficeEphemeralSubagentInput[],
  ): void => {
    if (obstacles) {
      navGrid.rebuildObstacles(obstacles);
    }
    const rackSlotsSig = buildSlotMapSignature(serverRackSlots);
    const rackVisitorCounts = new Map<string, number>();
    syncPermanentAvatars(agents, workstationSlots, serverRackSlots, rackSlotsSig, rackVisitorCounts);
    syncEphemeralSubagents(
      ephemeralSubagents,
      workstationSlots,
      serverRackSlots,
      rackSlotsSig,
      rackVisitorCounts,
    );
  };

  /**
   * Memperbarui animasi transisi lintas koridor, kunjungan koordinasi, kunjungan rak server, indikator alert, amplop 3D, dan subagent sementara.
   */
  const updateAvatars = (elapsedSeconds: number): void => {
    const rawDelta = lastElapsedSeconds === null ? 0 : elapsedSeconds - lastElapsedSeconds;
    lastElapsedSeconds = elapsedSeconds;
    const delta = Math.max(0, Math.min(rawDelta, 0.1));
    const alertPulse = 0.5 + 0.5 * Math.sin(elapsedSeconds * 6.0);
    const allRigGroups: readonly ReadonlyMap<string, AvatarRig>[] = [rigs, ephemeralRigs];

    for (const rig of rigs.values()) {
      const t = elapsedSeconds + rig.phaseOffset;

      // Memperbarui kedipan merah halus pada badge kepala saat healthState adalah error atau killed
      if (isAlertHealthState(rig.agent.healthState)) {
        rig.labelSprite.material.color.lerpColors(NORMAL_TINT_COLOR, ALERT_COLOR, alertPulse);
        rig.labelSprite.material.opacity = 0.78 + alertPulse * 0.22;
      } else {
        rig.labelSprite.material.color.copy(NORMAL_TINT_COLOR);
        rig.labelSprite.material.opacity = 1;
      }

      // Memperbarui animasi amplop 3D melayang saat ada pesan belum terkirim
      if (rig.envelopeGroup.visible) {
        rig.envelopeGroup.position.y = ENVELOPE_BASE_Y + Math.sin(t * 3.6) * 0.06;
        rig.envelopeGroup.rotation.y = t * 1.4;
      }

      // Memperbarui denyut halus badge menunggu feedback di atas coordinator-agent
      if (rig.feedbackBadgeSprite?.visible) {
        const feedbackPulse = 0.5 + 0.5 * Math.sin(elapsedSeconds * 4.5);
        rig.feedbackBadgeSprite.position.y = FEEDBACK_BADGE_BASE_Y + Math.sin(elapsedSeconds * 3.2) * 0.04;
        rig.feedbackBadgeSprite.material.opacity = 0.78 + feedbackPulse * 0.22;
      }

      if (rig.isTransitioning) {
        deskMouseStates.delete(rig.agent.id);
        advanceTransitionWalk(rig, elapsedSeconds, delta, allRigGroups, navGrid);
        continue;
      }

      if (rig.activity !== "working") {
        deskMouseStates.delete(rig.agent.id);
      }

      // Memicu perpindahan ke lounge area setelah masa jeda idle 4 detik di meja kerja terpenuhi
      if (rig.pendingIdleSince !== null) {
        if (
          rig.agent.status === "active" ||
          isAlertHealthState(rig.agent.healthState) ||
          Boolean(rig.agent.activeInteraction)
        ) {
          rig.pendingIdleSince = null;
        } else if (elapsedSeconds - rig.pendingIdleSince >= IDLE_LEAVE_DESK_GRACE_SECONDS) {
          rig.pendingIdleSince = null;
          deskMouseStates.delete(rig.agent.id);
          const occupiedSlotKeys = new Set<string>();
          for (const otherRig of rigs.values()) {
            if (otherRig !== rig && otherRig.loungeSlotKey) {
              occupiedSlotKeys.add(otherRig.loungeSlotKey);
            }
          }
          const occupiedStrollIndices = collectOccupiedStrollIndices(rigs, rig);
          const dest = allocateIdleLoungeDestination(
            rig.agent.id,
            occupiedSlotKeys,
            occupiedStrollIndices,
            rig.loungeRotationStep,
            navGrid,
          );
          rig.activity = dest.activity;
          rig.homeActivity = dest.activity;
          rig.homeSlot = { ...dest.slot };
          rig.loungeSlotKey = dest.loungeSlotKey;
          rig.strollPointIndex = dest.strollPointIndex;
          rig.strollPauseUntil = 0;
          rig.targetSlot = { ...dest.slot };
          rig.nextLoungeSwitchAt = scheduleNextLoungeSwitch(
            elapsedSeconds,
            hashString(rig.agent.id),
            rig.loungeRotationStep,
          );
          syncActivityProp(rig, dest.activity, blueprintModeEnabled);
          syncAvatarBadge(rig, rig.agent, dest.activity, currentLocale);

          const waypoints = buildTransitionWaypoints(
            rig.root.position.x,
            rig.root.position.z,
            dest.slot.x,
            dest.slot.z,
            navGrid,
          );
          if (waypoints.length > 0) {
            assignTransitionWaypoints(rig, waypoints);
            setHandPropsVisible(rig, false);
            continue;
          }
          assignTransitionWaypoints(rig, []);
          rig.root.position.set(dest.slot.x, dest.slot.y, dest.slot.z);
          completeTransitionArrival(rig, elapsedSeconds);
        }
      }

      // Menjalankan rotasi berkala aktivitas santai untuk avatar idle di lounge area
      if (
        rig.agent.status !== "active" &&
        isIdleLoungeActivity(rig.activity) &&
        elapsedSeconds >= rig.nextLoungeSwitchAt
      ) {
        const hash = hashString(rig.agent.id);
        rig.loungeRotationStep += 1;
        rig.nextLoungeSwitchAt = scheduleNextLoungeSwitch(
          elapsedSeconds,
          hash,
          rig.loungeRotationStep,
        );

        const occupiedSlotKeys = new Set<string>();
        for (const otherRig of rigs.values()) {
          if (otherRig !== rig && otherRig.loungeSlotKey) {
            occupiedSlotKeys.add(otherRig.loungeSlotKey);
          }
        }

        const shouldTryWalk =
          rig.activity !== "walking_lounge" && (hash + rig.loungeRotationStep) % 6 === 0;
        const currentSlotIndex =
          rig.activity === "walking_lounge"
            ? (hash + rig.loungeRotationStep) % LOUNGE_SLOT_ACTIVITIES.length
            : LOUNGE_SLOT_ACTIVITIES.indexOf(rig.activity);
        const preferredNext =
          LOUNGE_SLOT_ACTIVITIES[(currentSlotIndex + 1) % LOUNGE_SLOT_ACTIVITIES.length];

        const claimed = shouldTryWalk
          ? null
          : claimFreeLoungeSlot(preferredNext, occupiedSlotKeys, rig.loungeSlotKey);

        if (claimed) {
          rig.activity = claimed.activity;
          rig.loungeSlotKey = claimed.slotKey;
          rig.strollPointIndex = -1;
          rig.strollPauseUntil = 0;
          rig.targetSlot = { ...claimed.slot };
          syncActivityProp(rig, claimed.activity, blueprintModeEnabled);
          syncAvatarBadge(rig, rig.agent, claimed.activity, currentLocale);

          const waypoints = buildTransitionWaypoints(
            rig.root.position.x,
            rig.root.position.z,
            claimed.slot.x,
            claimed.slot.z,
            navGrid,
          );
          if (waypoints.length > 0) {
            assignTransitionWaypoints(rig, waypoints);
            setHandPropsVisible(rig, false);
            continue;
          }
          assignTransitionWaypoints(rig, []);
          rig.root.position.set(claimed.slot.x, claimed.slot.y, claimed.slot.z);
          completeTransitionArrival(rig, elapsedSeconds);
        } else {
          rig.activity = "walking_lounge";
          rig.loungeSlotKey = null;
          syncActivityProp(rig, "walking_lounge", blueprintModeEnabled);
          syncAvatarBadge(rig, rig.agent, "walking_lounge", currentLocale);
          startLoungeStrollToPoint(rig, rigs, navGrid, elapsedSeconds);
          continue;
        }
      }

      if (tickVisitingRackState(rig, elapsedSeconds, t, navGrid, blueprintModeEnabled, currentLocale)) {
        continue;
      }

      if (rig.activity === "visiting") {
        if (rig.visitingTargetId) {
          const targetRig = rigs.get(rig.visitingTargetId);
          if (targetRig) {
            const lookAngle = Math.atan2(
              targetRig.root.position.x - rig.root.position.x,
              targetRig.root.position.z - rig.root.position.z,
            );
            rig.root.rotation.y = lookAngle;
          }
        }
        animateVisitingPose(rig, t);
        continue;
      }

      if (rig.activity === "working") {
        animateWorkingPose(rig, t, deskMouseStates);
        continue;
      }

      if (rig.activity === "working_standing") {
        animateWorkingStandingPose(rig, t);
        continue;
      }

      if (rig.activity !== "walking_lounge") {
        animateLoungeActivityPose(rig, t);
        continue;
      }

      // Menjalankan jeda berdiri santai di titik jelajah lounge atau mulai berjalan ke titik A* berikutnya
      if (elapsedSeconds < rig.strollPauseUntil) {
        animateLoungeStrollPausePose(rig, t);
        continue;
      }

      startLoungeStrollToPoint(rig, rigs, navGrid, elapsedSeconds);
    }

    // Memperbarui animasi dan siklus fade-out avatar subagent sementara semi-transparan
    for (const [ephemId, rig] of ephemeralRigs.entries()) {
      if (rig.isFadingOut) {
        rig.fadeRemaining -= delta;
        if (rig.fadeRemaining <= 0) {
          disposeObject3D(rig.root);
          disposeAvatarMaterials(rig.materials);
          group.remove(rig.root);
          ephemeralRigs.delete(ephemId);
          continue;
        }
        const ratio = Math.max(0, rig.fadeRemaining / EPHEMERAL_FADE_OUT_SECONDS);
        applyRigOpacity(rig, EPHEMERAL_BASE_OPACITY * ratio, ratio);
        continue;
      }

      const t = elapsedSeconds + rig.phaseOffset;
      if (isAlertHealthState(rig.agent.healthState)) {
        rig.labelSprite.material.color.lerpColors(NORMAL_TINT_COLOR, ALERT_COLOR, alertPulse);
        rig.labelSprite.material.opacity = 0.72 + alertPulse * 0.24;
      } else {
        rig.labelSprite.material.color.copy(NORMAL_TINT_COLOR);
        rig.labelSprite.material.opacity = 0.95;
      }

      if (rig.isTransitioning) {
        advanceTransitionWalk(rig, elapsedSeconds, delta, allRigGroups, navGrid);
        continue;
      }

      if (tickVisitingRackState(rig, elapsedSeconds, t, navGrid, blueprintModeEnabled, currentLocale)) {
        continue;
      }

      animateWorkingStandingPose(rig, t);
    }

    syncWorkingDeskVersionState();
  };

  /**
   * Mengembalikan posisi dunia terkini dari avatar berdasarkan id agent menggunakan scratch vector bila tersedia.
   */
  const getAvatarPosition = (agentId: string, target?: THREE.Vector3): THREE.Vector3 | null => {
    const rig = rigs.get(agentId);
    if (!rig) {
      return null;
    }
    return target ? target.copy(rig.root.position) : rig.root.position.clone();
  };

  /**
   * Mengumpulkan daftar rute transisi dan kunjungan aktif seluruh avatar permanen dan sementara tanpa alokasi objek per frame.
   */
  const getAgentRoutes = (): readonly BlueprintAgentRoute[] => {
    cachedRoutes.length = 0;
    for (const rigGroup of [rigs, ephemeralRigs]) {
      for (const rig of rigGroup.values()) {
        if (rig.isFadingOut || !rig.isTransitioning || rig.waypoints.length === 0) {
          continue;
        }
        const totalPoints = 1 + rig.waypoints.length;
        if (totalPoints < 2) {
          continue;
        }

        const { points, route } = rig.routeCache;
        while (points.length < totalPoints) {
          points.push({ x: 0, z: 0 });
        }
        points.length = totalPoints;

        points[0].x = rig.root.position.x;
        points[0].z = rig.root.position.z;
        for (let i = 0; i < rig.waypoints.length; i += 1) {
          points[i + 1].x = rig.waypoints[i].x;
          points[i + 1].z = rig.waypoints[i].z;
        }

        route.agentName = rig.agent.nickname ?? rig.agent.name;
        route.kind =
          rig.visitingTargetId || rig.rackVisitFolder
            ? "visit"
            : rig.activity === "walking_lounge"
              ? "lounge_walk"
              : "transition";
        cachedRoutes.push(route);
      }
    }
    return cachedRoutes;
  };

  /**
   * Mengembalikan nomor versi perubahan status duduk bekerja di meja untuk menghindari sinkronisasi monitor berulang.
   */
  const getWorkingDeskVersion = (): number => workingDeskVersion;

  /**
   * Mengembalikan himpunan id agent aktif yang sedang duduk bekerja tepat pada meja kerjanya.
   */
  const getWorkingAtDeskAgentIds = (): ReadonlySet<string> => {
    workingAtDeskAgentIds.clear();
    for (const [agentId, rig] of rigs.entries()) {
      if (
        (rig.agent.status === "active" || rig.pendingIdleSince !== null) &&
        !rig.isTransitioning &&
        rig.activity === "working"
      ) {
        workingAtDeskAgentIds.add(agentId);
      }
    }
    return workingAtDeskAgentIds;
  };

  /**
   * Memeriksa apakah terdapat minimal satu avatar yang sedang bermain game di area lounge.
   */
  const hasPlayingGameAvatar = (): boolean => {
    for (const rig of rigs.values()) {
      if (!rig.isTransitioning && rig.activity === "playing_game") {
        return true;
      }
    }
    return false;
  };

  /**
   * Mengembalikan peta pergeseran dan kedalaman klik mouse aktif seluruh agent yang sedang bekerja di meja.
   */
  const getDeskMouseStates = (): ReadonlyMap<string, DeskMouseMotionState> => deskMouseStates;

  /**
   * Membersihkan seluruh sumber daya GPU milik modul Avatar.
   */
  const dispose = (): void => {
    lastAgentsSignature = null;
    lastAgentsRackSig = null;
    lastEphemeralSignature = null;
    lastEphemeralRackSig = null;
    lastElapsedSeconds = null;
    pendingFeedbackActive = false;
    blueprintModeEnabled = false;
    workingDeskVersion = 0;
    cachedRoutes.length = 0;
    workingAtDeskAgentIds.clear();
    for (const rig of rigs.values()) {
      disposeAvatarMaterials(rig.materials);
    }
    for (const rig of ephemeralRigs.values()) {
      disposeAvatarMaterials(rig.materials);
    }
    clearGroup(group);
    rigs.clear();
    ephemeralRigs.clear();
    deskMouseStates.clear();
  };

  return {
    group,
    syncAvatars,
    setPendingFeedback,
    setBlueprintMode,
    setLocale,
    updateAvatars,
    getAvatarPosition,
    getAgentRoutes,
    getWorkingDeskVersion,
    getWorkingAtDeskAgentIds,
    hasPlayingGameAvatar,
    getDeskMouseStates,
    dispose,
  };
}
