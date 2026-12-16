"use client";

import type { ReactNode } from "react";
import { useId, useMemo, useRef } from "react";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { useLocale } from "@/components/LocaleProvider";
import { formatLocaleNumber } from "@/components/localeFormat";
import { useDismissibleLayer } from "@/components/useDismissibleLayer";
import { formatTemplate, type I18nDictionary } from "@/lib/i18n";
import { DASHBOARD_ICONS } from "@/lib/icons";
import type { ConnectionStatus, RuntimeAgent, WorkspaceFolderItem } from "@/lib/runtime/types";
import type { CameraTourMode } from "@/lib/three/types";

export type CameraControlPanel = "follow" | "tour" | "rack" | null;

/**
 * Mendefinisikan properti kontrol kamera sudut kiri bawah untuk mode Follow Agent, Tour 3D, dan inspeksi Rak Server.
 */
export interface CameraControlMenuProps {
  agents: readonly RuntimeAgent[];
  folders?: readonly WorkspaceFolderItem[];
  connectionStatus: ConnectionStatus | null;
  followedAgentId: string | null;
  tourMode: CameraTourMode;
  activeTourAgentId: string | null;
  activePanel: CameraControlPanel;
  onTogglePanel: (panel: Exclude<CameraControlPanel, null>) => void;
  onClosePanel: () => void;
  onFollowAgent: (agentId: string | null) => void;
  onInspectAgent?: (agentId: string) => void;
  onInspectRack?: (folderName: string) => void;
  onSelectTourMode: (mode: CameraTourMode) => void;
  onStopCameraMode: () => void;
}

/**
 * Menemukan nama tampilan agent berdasarkan pengenal unik dari daftar agent runtime.
 */
function findAgentLabel(agents: readonly RuntimeAgent[], agentId: string | null): string | null {
  if (!agentId) {
    return null;
  }
  const matched = agents.find((agent) => agent.id === agentId);
  return matched ? matched.name : null;
}

/**
 * Menyusun label status ringkas untuk badge indikator mode kamera yang sedang aktif.
 */
function buildActiveModeBadge(
  tourMode: CameraTourMode,
  followedAgentName: string | null,
  activeTourAgentName: string | null,
  t: I18nDictionary,
): string | null {
  if (tourMode === "auto_follow") {
    return activeTourAgentName
      ? formatTemplate(t.floating.camera.tourBadgeAutoTemplate, { name: activeTourAgentName })
      : t.floating.camera.tourBadgeAutoWaiting;
  }

  if (tourMode === "active_only") {
    return activeTourAgentName
      ? formatTemplate(t.floating.camera.tourBadgeActiveTemplate, { name: activeTourAgentName })
      : t.floating.camera.tourBadgeActiveWaiting;
  }

  return followedAgentName
    ? formatTemplate(t.floating.camera.followBadgeTemplate, { name: followedAgentName })
    : null;
}

/**
 * Merender kontrol kamera sudut kiri bawah untuk menu Follow Agent, mode Tour 15 detik, dan indikator target aktif.
 */
export function CameraControlMenu({
  agents,
  folders = [],
  connectionStatus,
  followedAgentId,
  tourMode,
  activeTourAgentId,
  activePanel,
  onTogglePanel,
  onClosePanel,
  onFollowAgent,
  onInspectAgent,
  onInspectRack,
  onSelectTourMode,
  onStopCameraMode,
}: Readonly<CameraControlMenuProps>): ReactNode {
  const { locale, t } = useLocale();
  const followPanelId = useId();
  const tourPanelId = useId();
  const rackPanelId = useId();
  const menuRef = useRef<HTMLDivElement | null>(null);
  const followTriggerRef = useRef<HTMLButtonElement | null>(null);
  const tourTriggerRef = useRef<HTMLButtonElement | null>(null);
  const rackTriggerRef = useRef<HTMLButtonElement | null>(null);

  const dismissOptions = useMemo(
    () => ({
      triggerRef:
        activePanel === "follow"
          ? followTriggerRef
          : activePanel === "tour"
            ? tourTriggerRef
            : rackTriggerRef,
    }),
    [activePanel],
  );

  useDismissibleLayer(activePanel !== null, menuRef, onClosePanel, dismissOptions);

  const isDisconnected = connectionStatus === "disconnected";
  const isWaitingConnection = connectionStatus === null;
  const followedAgentName = findAgentLabel(agents, followedAgentId);
  const activeTourAgentName = findAgentLabel(agents, activeTourAgentId);
  const isFollowingValidAgent = tourMode === "none" && followedAgentName !== null && !isDisconnected;
  const activeModeBadge = isDisconnected
    ? null
    : buildActiveModeBadge(tourMode, followedAgentName, activeTourAgentName, t);
  const activeAgentsCount = agents.filter((agent) => agent.status === "active").length;

  return (
    <div ref={menuRef} className="flex flex-col items-start gap-2">
      {activePanel === "follow" && (
        <section
          id={followPanelId}
          aria-label={t.floating.camera.followPanelAriaLabel}
          className="absolute bottom-full left-0 z-20 mb-2 w-[min(21rem,calc(100vw-2rem))] rounded-xl border border-dark_teal-900 bg-mint_cream-900/95 p-3.5 shadow-lg backdrop-blur-md dark:border-dark_teal-400 dark:bg-dark_teal-200/95"
        >
          <div className="mb-2.5 flex items-center justify-between gap-2 border-b border-dark_teal-900 pb-2 dark:border-dark_teal-400">
            <div className="flex items-center gap-2 text-sm font-semibold text-dark_teal-100 dark:text-mint_cream-500">
              <FontAwesomeIcon
                icon={DASHBOARD_ICONS.followAgent}
                className="h-3.5 w-3.5 text-strong_cyan-200 dark:text-strong_cyan-500"
              />
              <span>{t.floating.camera.followPanelTitle}</span>
              <span className="rounded-md bg-strong_cyan-900 px-1.5 py-0.5 text-[0.7rem] font-medium text-dark_teal-300 dark:bg-dark_teal-300 dark:text-dark_teal-900">
                {formatLocaleNumber(agents.length, locale)}
              </span>
            </div>
            <button
              type="button"
              onClick={onClosePanel}
              aria-label={t.floating.camera.closeFollowPanelAriaLabel}
              className="inline-flex min-h-[2.75rem] min-w-[2.75rem] items-center justify-center rounded-lg text-dark_teal-500 hover:bg-strong_cyan-900 hover:text-dark_teal-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-strong_cyan-500 dark:text-dark_teal-800 dark:hover:bg-dark_teal-300 dark:hover:text-mint_cream-500"
            >
              <FontAwesomeIcon icon={DASHBOARD_ICONS.close} className="h-3.5 w-3.5" />
            </button>
          </div>

          {isDisconnected || isWaitingConnection || agents.length === 0 ? (
            <div className="flex items-start gap-2.5 rounded-lg border border-dark_teal-700/40 bg-dark_teal-900/40 p-3 text-xs leading-relaxed text-dark_teal-400 dark:border-dark_teal-600/50 dark:bg-dark_teal-300 dark:text-dark_teal-900">
              <FontAwesomeIcon
                icon={isDisconnected ? DASHBOARD_ICONS.errorTriangle : DASHBOARD_ICONS.waitingRuntime}
                className="mt-0.5 h-4 w-4 shrink-0 text-strong_cyan-200 dark:text-strong_cyan-500"
              />
              <p>
                {isDisconnected
                  ? t.floating.camera.followDisconnected
                  : isWaitingConnection
                    ? t.floating.camera.followWaiting
                    : t.floating.camera.followEmpty}
              </p>
            </div>
          ) : (
            <div className="flex flex-col gap-2">
              <div className="flex max-h-60 flex-col gap-1.5 overflow-y-auto pr-1">
                {agents.map((agent) => {
                  const isSelected = tourMode === "none" && followedAgentId === agent.id;
                  const isActive = agent.status === "active";

                  return (
                    <div key={agent.id} className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => onFollowAgent(agent.id)}
                        className={`flex min-h-[2.75rem] min-w-0 flex-1 items-center justify-between gap-2 rounded-lg border px-2.5 py-2 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-strong_cyan-500 ${
                          isSelected
                            ? "border-dark_teal-500 bg-strong_cyan-900 text-dark_teal-100 dark:border-strong_cyan-400 dark:bg-dark_teal-300 dark:text-mint_cream-500"
                            : "border-dark_teal-900 bg-mint_cream-800 text-dark_teal-200 hover:bg-strong_cyan-900/60 dark:border-dark_teal-400 dark:bg-dark_teal-200 dark:text-mint_cream-500 dark:hover:bg-dark_teal-300"
                        }`}
                      >
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-xs font-semibold">{agent.name}</p>
                          <p className="truncate text-[0.7rem] text-dark_teal-500 dark:text-dark_teal-800">
                            {agent.role}
                          </p>
                        </div>
                        <span
                          className={`inline-flex shrink-0 items-center gap-1 rounded-md border px-2 py-0.5 text-[0.7rem] font-medium ${
                            isActive
                              ? "border-strong_cyan-400/60 bg-strong_cyan-900 text-strong_cyan-200 dark:border-strong_cyan-500/50 dark:bg-strong_cyan-100/40 dark:text-strong_cyan-500"
                              : "border-dark_teal-700/40 bg-dark_teal-900/40 text-dark_teal-500 dark:border-dark_teal-500/50 dark:bg-dark_teal-300 dark:text-dark_teal-800"
                          }`}
                        >
                          <FontAwesomeIcon icon={DASHBOARD_ICONS.statusDot} className="h-2 w-2" />
                          <span>{isActive ? t.common.states.active : t.common.states.idle}</span>
                        </span>
                      </button>

                      {onInspectAgent && (
                        <button
                          type="button"
                          onClick={() => onInspectAgent(agent.id)}
                          aria-label={formatTemplate(t.floating.camera.inspectAgentAriaTemplate, {
                            name: agent.name,
                          })}
                          title={formatTemplate(t.floating.camera.inspectAgentTitleTemplate, {
                            name: agent.name,
                          })}
                          className="inline-flex min-h-[2.75rem] min-w-[2.75rem] shrink-0 items-center justify-center rounded-lg border border-dark_teal-900 bg-mint_cream-800 text-dark_teal-400 transition-colors hover:bg-strong_cyan-900 hover:text-dark_teal-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-strong_cyan-500 dark:border-dark_teal-400 dark:bg-dark_teal-200 dark:text-dark_teal-800 dark:hover:bg-dark_teal-300 dark:hover:text-mint_cream-500"
                        >
                          <FontAwesomeIcon icon={DASHBOARD_ICONS.info} className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>

              {isFollowingValidAgent && (
                <button
                  type="button"
                  onClick={() => onFollowAgent(null)}
                  className="inline-flex min-h-[2.75rem] w-full items-center justify-center gap-2 rounded-lg border border-grapefruit_pink-500/50 bg-grapefruit_pink-900/40 px-3 py-1.5 text-xs font-medium text-grapefruit_pink-200 transition-colors hover:bg-grapefruit_pink-900/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-strong_cyan-500 dark:border-grapefruit_pink-500/50 dark:bg-grapefruit_pink-100/30 dark:text-grapefruit_pink-500 dark:hover:bg-grapefruit_pink-100/50"
                >
                  <FontAwesomeIcon icon={DASHBOARD_ICONS.close} className="h-3 w-3" />
                  <span>{t.floating.camera.unfollowAgent}</span>
                </button>
              )}
            </div>
          )}
        </section>
      )}

      {activePanel === "tour" && (
        <section
          id={tourPanelId}
          aria-label={t.floating.camera.tourPanelAriaLabel}
          className="absolute bottom-full left-0 z-20 mb-2 w-[min(22rem,calc(100vw-2rem))] rounded-xl border border-dark_teal-900 bg-mint_cream-900/95 p-3.5 shadow-lg backdrop-blur-md dark:border-dark_teal-400 dark:bg-dark_teal-200/95"
        >
          <div className="mb-2.5 flex items-center justify-between gap-2 border-b border-dark_teal-900 pb-2 dark:border-dark_teal-400">
            <div className="flex items-center gap-2 text-sm font-semibold text-dark_teal-100 dark:text-mint_cream-500">
              <FontAwesomeIcon
                icon={DASHBOARD_ICONS.tour}
                className="h-3.5 w-3.5 text-strong_cyan-200 dark:text-strong_cyan-500"
              />
              <span>{t.floating.camera.tourPanelTitle}</span>
            </div>
            <button
              type="button"
              onClick={onClosePanel}
              aria-label={t.floating.camera.closeTourPanelAriaLabel}
              className="inline-flex min-h-[2.75rem] min-w-[2.75rem] items-center justify-center rounded-lg text-dark_teal-500 hover:bg-strong_cyan-900 hover:text-dark_teal-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-strong_cyan-500 dark:text-dark_teal-800 dark:hover:bg-dark_teal-300 dark:hover:text-mint_cream-500"
            >
              <FontAwesomeIcon icon={DASHBOARD_ICONS.close} className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="flex flex-col gap-2">
            <button
              type="button"
              disabled={isDisconnected}
              onClick={() => onSelectTourMode("auto_follow")}
              className={`flex min-h-[2.75rem] flex-col items-start gap-1 rounded-lg border p-2.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-strong_cyan-500 disabled:cursor-not-allowed disabled:opacity-50 ${
                tourMode === "auto_follow"
                  ? "border-dark_teal-500 bg-strong_cyan-900 dark:border-strong_cyan-400 dark:bg-dark_teal-300"
                  : "border-dark_teal-900 bg-mint_cream-800 hover:bg-strong_cyan-900/60 dark:border-dark_teal-400 dark:bg-dark_teal-200 dark:hover:bg-dark_teal-300"
              }`}
            >
              <span className="flex items-center gap-2 text-xs font-semibold text-dark_teal-100 dark:text-mint_cream-500">
                <FontAwesomeIcon icon={DASHBOARD_ICONS.users} className="h-3.5 w-3.5" />
                <span>{t.floating.camera.tourAutoTitle}</span>
              </span>
              <span className="text-xs text-dark_teal-500 dark:text-dark_teal-800">
                {t.floating.camera.tourAutoDescription}
              </span>
            </button>

            <button
              type="button"
              disabled={isDisconnected}
              onClick={() => onSelectTourMode("active_only")}
              className={`flex min-h-[2.75rem] flex-col items-start gap-1 rounded-lg border p-2.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-strong_cyan-500 disabled:cursor-not-allowed disabled:opacity-50 ${
                tourMode === "active_only"
                  ? "border-dark_teal-500 bg-strong_cyan-900 dark:border-strong_cyan-400 dark:bg-dark_teal-300"
                  : "border-dark_teal-900 bg-mint_cream-800 hover:bg-strong_cyan-900/60 dark:border-dark_teal-400 dark:bg-dark_teal-200 dark:hover:bg-dark_teal-300"
              }`}
            >
              <span className="flex items-center gap-2 text-xs font-semibold text-dark_teal-100 dark:text-mint_cream-500">
                <FontAwesomeIcon icon={DASHBOARD_ICONS.activeBolt} className="h-3.5 w-3.5" />
                <span>{t.floating.camera.tourActiveOnlyTitle}</span>
              </span>
              <span className="text-xs text-dark_teal-500 dark:text-dark_teal-800">
                {t.floating.camera.tourActiveOnlyDescription}
              </span>
            </button>

            <div className="flex items-center justify-between gap-2 rounded-lg border border-dark_teal-700/40 bg-dark_teal-900/40 px-2.5 py-2 text-xs text-dark_teal-400 dark:border-dark_teal-600/50 dark:bg-dark_teal-300 dark:text-dark_teal-900">
              <span>
                {tourMode === "active_only" && activeAgentsCount === 0
                  ? t.floating.camera.tourNoActiveAgents
                  : activeTourAgentName && tourMode !== "none"
                    ? formatTemplate(t.floating.camera.tourCurrentTargetTemplate, {
                        name: activeTourAgentName,
                      })
                    : formatTemplate(t.floating.camera.tourAvailableSummaryTemplate, {
                        total: formatLocaleNumber(agents.length, locale),
                        active: formatLocaleNumber(activeAgentsCount, locale),
                      })}
              </span>
            </div>

            {tourMode !== "none" && (
              <button
                type="button"
                onClick={onStopCameraMode}
                className="inline-flex min-h-[2.75rem] w-full items-center justify-center gap-2 rounded-lg border border-grapefruit_pink-500/50 bg-grapefruit_pink-900/40 px-3 py-1.5 text-xs font-medium text-grapefruit_pink-200 transition-colors hover:bg-grapefruit_pink-900/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-strong_cyan-500 dark:border-grapefruit_pink-500/50 dark:bg-grapefruit_pink-100/30 dark:text-grapefruit_pink-500 dark:hover:bg-grapefruit_pink-100/50"
              >
                <FontAwesomeIcon icon={DASHBOARD_ICONS.close} className="h-3 w-3" />
                <span>{t.floating.camera.stopTourButton}</span>
              </button>
            )}
          </div>
        </section>
      )}

      {activePanel === "rack" && (
        <section
          id={rackPanelId}
          aria-label={t.floating.camera.rackPanelAriaLabel}
          className="absolute bottom-full left-0 z-20 mb-2 w-[min(21rem,calc(100vw-2rem))] rounded-xl border border-dark_teal-900 bg-mint_cream-900/95 p-3.5 shadow-lg backdrop-blur-md dark:border-dark_teal-400 dark:bg-dark_teal-200/95"
        >
          <div className="mb-2.5 flex items-center justify-between gap-2 border-b border-dark_teal-900 pb-2 dark:border-dark_teal-400">
            <div className="flex items-center gap-2 text-sm font-semibold text-dark_teal-100 dark:text-mint_cream-500">
              <FontAwesomeIcon
                icon={DASHBOARD_ICONS.server}
                className="h-3.5 w-3.5 text-strong_cyan-200 dark:text-strong_cyan-500"
              />
              <span>{t.floating.camera.rackPanelTitle}</span>
              <span className="rounded-md bg-strong_cyan-900 px-1.5 py-0.5 text-[0.7rem] font-medium text-dark_teal-300 dark:bg-dark_teal-300 dark:text-dark_teal-900">
                {formatLocaleNumber(folders.length, locale)}
              </span>
            </div>
            <button
              type="button"
              onClick={onClosePanel}
              aria-label={t.floating.camera.closeRackPanelAriaLabel}
              className="inline-flex min-h-[2.75rem] min-w-[2.75rem] items-center justify-center rounded-lg text-dark_teal-500 hover:bg-strong_cyan-900 hover:text-dark_teal-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-strong_cyan-500 dark:text-dark_teal-800 dark:hover:bg-dark_teal-300 dark:hover:text-mint_cream-500"
            >
              <FontAwesomeIcon icon={DASHBOARD_ICONS.close} className="h-3.5 w-3.5" />
            </button>
          </div>

          {isDisconnected || isWaitingConnection || folders.length === 0 ? (
            <div className="flex items-start gap-2.5 rounded-lg border border-dark_teal-700/40 bg-dark_teal-900/40 p-3 text-xs leading-relaxed text-dark_teal-400 dark:border-dark_teal-600/50 dark:bg-dark_teal-300 dark:text-dark_teal-900">
              <FontAwesomeIcon
                icon={isDisconnected ? DASHBOARD_ICONS.errorTriangle : DASHBOARD_ICONS.waitingRuntime}
                className="mt-0.5 h-4 w-4 shrink-0 text-strong_cyan-200 dark:text-strong_cyan-500"
              />
              <p>
                {isDisconnected
                  ? t.floating.camera.rackDisconnected
                  : isWaitingConnection
                    ? t.floating.camera.rackWaiting
                    : t.floating.camera.rackEmpty}
              </p>
            </div>
          ) : (
            <div className="flex max-h-60 flex-col gap-1.5 overflow-y-auto pr-1">
              {folders.map((folder) => (
                <button
                  key={folder.name}
                  type="button"
                  onClick={() => onInspectRack?.(folder.name)}
                  className="flex min-h-[2.75rem] w-full items-center justify-between gap-2 rounded-lg border border-dark_teal-900 bg-mint_cream-800 px-2.5 py-2 text-left text-dark_teal-200 transition-colors hover:bg-strong_cyan-900/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-strong_cyan-500 dark:border-dark_teal-400 dark:bg-dark_teal-200 dark:text-mint_cream-500 dark:hover:bg-dark_teal-300"
                >
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-semibold">{folder.name}</p>
                    <p className="truncate font-mono text-[0.7rem] text-dark_teal-500 dark:text-dark_teal-800">
                      {folder.relativePath}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    {folder.manualActivityActive && (
                      <span className="rounded-md border border-royal_gold-300/60 bg-royal_gold-900 px-1.5 py-0.5 text-[0.65rem] font-semibold text-royal_gold-100 dark:border-royal_gold-500/50 dark:bg-royal_gold-100/60 dark:text-royal_gold-500">
                        {t.common.states.manual}
                      </span>
                    )}
                    <FontAwesomeIcon
                      icon={DASHBOARD_ICONS.chevronRight}
                      className="h-3 w-3 text-dark_teal-500 dark:text-dark_teal-800"
                    />
                  </div>
                </button>
              ))}
            </div>
          )}
        </section>
      )}

      {activeModeBadge && (
        <div
          role="status"
          aria-live="polite"
          className="inline-flex max-w-[min(22rem,calc(100vw-2rem))] items-center gap-2 rounded-xl border border-strong_cyan-400/60 bg-mint_cream-900/95 py-0.5 pl-3 pr-1 text-xs font-medium text-dark_teal-100 shadow-sm backdrop-blur-md dark:border-strong_cyan-500/60 dark:bg-dark_teal-200/95 dark:text-mint_cream-500"
        >
          <FontAwesomeIcon
            icon={DASHBOARD_ICONS.statusDot}
            className="h-2.5 w-2.5 shrink-0 text-strong_cyan-200 dark:text-strong_cyan-500"
          />
          <span className="truncate">{activeModeBadge}</span>
          <button
            type="button"
            onClick={onStopCameraMode}
            aria-label={t.floating.camera.stopCameraModeAriaLabel}
            title={t.floating.camera.stopCameraModeTitle}
            className="inline-flex min-h-[2.75rem] min-w-[2.75rem] shrink-0 items-center justify-center rounded-lg text-dark_teal-500 hover:bg-strong_cyan-900 hover:text-dark_teal-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-strong_cyan-500 dark:text-dark_teal-800 dark:hover:bg-dark_teal-300 dark:hover:text-mint_cream-500"
          >
            <FontAwesomeIcon icon={DASHBOARD_ICONS.close} className="h-3 w-3" />
          </button>
        </div>
      )}

      <div className="flex flex-wrap items-end gap-2">
        <button
          ref={followTriggerRef}
          type="button"
          onClick={() => onTogglePanel("follow")}
          aria-expanded={activePanel === "follow"}
          aria-controls={followPanelId}
          className={`inline-flex min-h-[2.75rem] items-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-medium shadow-sm backdrop-blur-md transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-strong_cyan-500 sm:text-sm ${
            activePanel === "follow" || isFollowingValidAgent
              ? "border-dark_teal-500 bg-dark_teal-500 text-mint_cream-900 dark:border-strong_cyan-500 dark:bg-strong_cyan-500 dark:text-dark_teal-100"
              : "border-dark_teal-900 bg-mint_cream-900/90 text-dark_teal-100 hover:bg-strong_cyan-900 dark:border-dark_teal-400 dark:bg-dark_teal-200/90 dark:text-mint_cream-500 dark:hover:bg-dark_teal-300"
          }`}
        >
          <FontAwesomeIcon icon={DASHBOARD_ICONS.followAgent} className="h-4 w-4 shrink-0" />
          <span>{t.floating.camera.followButton}</span>
        </button>

        <button
          ref={tourTriggerRef}
          type="button"
          disabled={isDisconnected}
          onClick={() => onTogglePanel("tour")}
          aria-expanded={activePanel === "tour"}
          aria-controls={tourPanelId}
          className={`inline-flex min-h-[2.75rem] items-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-medium shadow-sm backdrop-blur-md transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-strong_cyan-500 disabled:cursor-not-allowed disabled:opacity-50 sm:text-sm ${
            activePanel === "tour" || (tourMode !== "none" && !isDisconnected)
              ? "border-dark_teal-500 bg-dark_teal-500 text-mint_cream-900 dark:border-strong_cyan-500 dark:bg-strong_cyan-500 dark:text-dark_teal-100"
              : "border-dark_teal-900 bg-mint_cream-900/90 text-dark_teal-100 hover:bg-strong_cyan-900 dark:border-dark_teal-400 dark:bg-dark_teal-200/90 dark:text-mint_cream-500 dark:hover:bg-dark_teal-300"
          }`}
        >
          <FontAwesomeIcon icon={DASHBOARD_ICONS.tour} className="h-4 w-4 shrink-0" />
          <span>{t.floating.camera.tourButton}</span>
        </button>

        <button
          ref={rackTriggerRef}
          type="button"
          onClick={() => onTogglePanel("rack")}
          aria-expanded={activePanel === "rack"}
          aria-controls={rackPanelId}
          className={`inline-flex min-h-[2.75rem] items-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-medium shadow-sm backdrop-blur-md transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-strong_cyan-500 sm:text-sm ${
            activePanel === "rack"
              ? "border-dark_teal-500 bg-dark_teal-500 text-mint_cream-900 dark:border-strong_cyan-500 dark:bg-strong_cyan-500 dark:text-dark_teal-100"
              : "border-dark_teal-900 bg-mint_cream-900/90 text-dark_teal-100 hover:bg-strong_cyan-900 dark:border-dark_teal-400 dark:bg-dark_teal-200/90 dark:text-mint_cream-500 dark:hover:bg-dark_teal-300"
          }`}
        >
          <FontAwesomeIcon icon={DASHBOARD_ICONS.server} className="h-4 w-4 shrink-0" />
          <span>{t.floating.camera.rackButton}</span>
        </button>
      </div>
    </div>
  );
}
