"use client";

import type { ReactNode } from "react";
import { useId, useRef } from "react";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { useLocale } from "@/components/LocaleProvider";
import { InspectorField } from "@/components/floating/InspectorField";
import {
  formatLocaleLatencyMs,
  formatLocaleNumber,
  formatLocaleTimestamp,
} from "@/components/localeFormat";
import { useDialogFocusTrap } from "@/components/useDialogFocusTrap";
import { formatTemplate, type I18nDictionary, type Locale } from "@/lib/i18n";
import { DASHBOARD_ICONS } from "@/lib/icons";
import type {
  AgentHealthState,
  RuntimeAgent,
} from "@/lib/runtime/types";

/**
 * Mendefinisikan properti untuk drawer inspeksi langsung data operasional agent terpilih.
 */
export interface AgentInspectorDrawerProps {
  agent: RuntimeAgent | null;
  agents: readonly RuntimeAgent[];
  timezone?: string | null;
  isFollowed: boolean;
  isTopLayer?: boolean;
  onFollowAgent: (agentId: string) => void;
  onStopFollow: () => void;
  onClose: () => void;
}

/**
 * Mengembalikan label terlokalisasi dan kelas badge Tailwind sesuai kondisi kesehatan operasional agent.
 */
function resolveHealthMeta(
  healthState: AgentHealthState,
  t: I18nDictionary,
): { label: string; badgeClass: string } {
  if (healthState === "error") {
    return {
      label: t.inspector.agent.health.error,
      badgeClass:
        "border-grapefruit_pink-500/60 bg-grapefruit_pink-900 text-grapefruit_pink-200 dark:border-grapefruit_pink-500/60 dark:bg-grapefruit_pink-100/70 dark:text-grapefruit_pink-500",
    };
  }
  if (healthState === "killed") {
    return {
      label: t.inspector.agent.health.killed,
      badgeClass:
        "border-grapefruit_pink-500/60 bg-grapefruit_pink-900 text-grapefruit_pink-200 dark:border-grapefruit_pink-500/60 dark:bg-grapefruit_pink-100/70 dark:text-grapefruit_pink-500",
    };
  }
  return {
    label: t.inspector.agent.health.normal,
    badgeClass:
      "border-strong_cyan-400/50 bg-strong_cyan-900 text-strong_cyan-100 dark:border-strong_cyan-500/40 dark:bg-strong_cyan-100/60 dark:text-strong_cyan-600",
  };
}

/**
 * Menyusun label waktu aktivitas terakhir agent dengan fallback terlokalisasi jika belum terisi.
 */
function resolveLastActiveLabel(
  agent: RuntimeAgent,
  locale: Locale,
  timezone: string | null,
  t: I18nDictionary,
): string {
  return formatLocaleTimestamp(agent.lastActiveAt, locale, timezone, t.inspector.agent.notRecorded);
}

/**
 * Menyusun label waktu interaksi aktif antar-agent sesuai lokal aktif bila tersedia.
 */
function resolveInteractionTimeLabel(
  timestamp: string,
  locale: Locale,
  timezone: string | null,
): string | null {
  const formatted = formatLocaleTimestamp(timestamp, locale, timezone, "");
  return formatted || null;
}

/**
 * Menemukan nama tampilan target agent dari daftar agent runtime berdasarkan pengenal unik.
 */
function resolveAgentDisplayName(agents: readonly RuntimeAgent[], agentId: string): string {
  const matched = agents.find((item) => item.id === agentId);
  return matched ? (matched.nickname ? `${matched.name} (${matched.nickname})` : matched.name) : agentId;
}

/**
 * Merender drawer sisi kanan berisi informasi runtime faktual agent yang dipilih dari kanvas 3D.
 */
export function AgentInspectorDrawer({
  agent,
  agents,
  timezone = null,
  isFollowed,
  isTopLayer = true,
  onFollowAgent,
  onStopFollow,
  onClose,
}: Readonly<AgentInspectorDrawerProps>): ReactNode {
  const { locale, t } = useLocale();
  const headingId = useId();
  const dialogRef = useRef<HTMLElement | null>(null);

  useDialogFocusTrap(agent !== null, dialogRef, onClose, isTopLayer);

  if (!agent) {
    return null;
  }

  const healthMeta = resolveHealthMeta(agent.healthState, t);
  const isUnhealthy = agent.healthState === "error" || agent.healthState === "killed";
  const isActive = agent.status === "active";
  const hasInteractionOrQueue = agent.activeInteraction !== null || agent.undeliveredCount > 0;
  const interactionTimeLabel = agent.activeInteraction
    ? resolveInteractionTimeLabel(agent.activeInteraction.timestamp, locale, timezone)
    : null;
  const undeliveredLabel = formatTemplate(t.inspector.agent.undeliveredTemplate, {
    count: formatLocaleNumber(agent.undeliveredCount, locale),
  });

  return (
    <div className="fixed inset-0 z-30 flex justify-end">
      <button
        type="button"
        tabIndex={-1}
        aria-label={t.inspector.agent.closeBackdropAriaLabel}
        onClick={onClose}
        className="fixed inset-0 bg-dark_teal-100/35 backdrop-blur-[0.125rem] transition-opacity"
      />

      <aside
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={headingId}
        tabIndex={-1}
        className="relative z-10 flex h-dvh w-[min(25rem,92vw)] flex-col border-l border-dark_teal-900 bg-mint_cream-900 shadow-xl focus:outline-none dark:border-dark_teal-400 dark:bg-dark_teal-200"
      >
        <header
          className={`flex items-start justify-between gap-3 border-b px-4 py-4 ${
            isUnhealthy
              ? "border-grapefruit_pink-500/50 bg-grapefruit_pink-900/40 dark:border-grapefruit_pink-500/40 dark:bg-grapefruit_pink-100/30"
              : "border-dark_teal-900 dark:border-dark_teal-400"
          }`}
        >
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <FontAwesomeIcon
                icon={DASHBOARD_ICONS.agent}
                className={`h-4 w-4 shrink-0 ${
                  isUnhealthy
                    ? "text-grapefruit_pink-300 dark:text-grapefruit_pink-500"
                    : "text-strong_cyan-200 dark:text-strong_cyan-500"
                }`}
              />
              <h2
                id={headingId}
                className="truncate text-base font-semibold text-dark_teal-100 dark:text-mint_cream-500"
              >
                {agent.name}
              </h2>
            </div>
            <p className="mt-0.5 truncate text-xs text-dark_teal-500 dark:text-dark_teal-800">
              {agent.nickname ? `${agent.nickname} | ${agent.role}` : agent.role}
            </p>
            <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
              <span className="inline-flex items-center rounded-md border border-dark_teal-700/40 bg-mint_cream-800 px-2 py-0.5 text-[0.7rem] font-medium text-dark_teal-400 dark:border-dark_teal-500/50 dark:bg-dark_teal-300 dark:text-dark_teal-900">
                {t.inspector.agent.tiers[agent.tier]}
              </span>
              <span
                className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[0.7rem] font-medium ${
                  isActive
                    ? "border-strong_cyan-400/50 bg-strong_cyan-900 text-strong_cyan-100 dark:border-strong_cyan-500/40 dark:bg-strong_cyan-100/60 dark:text-strong_cyan-600"
                    : "border-dark_teal-700/40 bg-dark_teal-900/50 text-dark_teal-500 dark:border-dark_teal-500/50 dark:bg-dark_teal-300 dark:text-dark_teal-800"
                }`}
              >
                <FontAwesomeIcon icon={DASHBOARD_ICONS.statusDot} className="h-2 w-2" />
                <span>{isActive ? t.common.states.active : t.common.states.idle}</span>
              </span>
              <span
                className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[0.7rem] font-semibold ${healthMeta.badgeClass}`}
              >
                {isUnhealthy && (
                  <FontAwesomeIcon icon={DASHBOARD_ICONS.errorTriangle} className="h-2.5 w-2.5" />
                )}
                <span>{healthMeta.label}</span>
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label={t.inspector.agent.closePanelAriaLabel}
            className="inline-flex min-h-[2.75rem] min-w-[2.75rem] shrink-0 items-center justify-center rounded-lg border border-dark_teal-900 text-dark_teal-500 transition-colors hover:bg-strong_cyan-900 hover:text-dark_teal-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-strong_cyan-500 dark:border-dark_teal-400 dark:text-dark_teal-800 dark:hover:bg-dark_teal-300 dark:hover:text-mint_cream-500"
          >
            <FontAwesomeIcon icon={DASHBOARD_ICONS.close} className="h-4 w-4" />
          </button>
        </header>

        <div className="flex flex-1 flex-col gap-3 overflow-y-auto px-4 py-4">
          <InspectorField
            label={t.inspector.agent.currentActivityLabel}
            value={agent.currentActivity ?? t.inspector.agent.noCurrentActivity}
          />

          <div className="grid grid-cols-2 gap-2">
            <InspectorField
              label={t.inspector.agent.avgLatencyLabel}
              value={formatLocaleLatencyMs(agent.avgLatencyMs, locale, t)}
            />
            <InspectorField
              label={t.inspector.agent.messageQueueLabel}
              value={agent.undeliveredCount > 0 ? undeliveredLabel : t.inspector.agent.zeroPending}
            />
          </div>

          <InspectorField
            label={t.inspector.agent.lastActiveLabel}
            value={resolveLastActiveLabel(agent, locale, timezone, t)}
          />

          <InspectorField
            label={t.inspector.agent.targetFileLabel}
            value={agent.targetFile ?? "-"}
            mono={Boolean(agent.targetFile)}
          />

          <InspectorField
            label={t.inspector.agent.targetFolderLabel}
            value={agent.targetFolder ?? "-"}
            mono={Boolean(agent.targetFolder)}
          />

          <InspectorField
            label={t.inspector.agent.lastCommandLabel}
            value={agent.lastCommand ?? "-"}
            mono={Boolean(agent.lastCommand)}
          />

          {hasInteractionOrQueue && (
            <section
              aria-label={t.inspector.agent.interactionSectionAriaLabel}
              className="flex flex-col gap-2 rounded-lg border border-strong_cyan-400/50 bg-strong_cyan-900/50 p-3 dark:border-strong_cyan-500/40 dark:bg-strong_cyan-100/20"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-[0.7rem] font-semibold uppercase tracking-wide text-strong_cyan-100 dark:text-strong_cyan-500">
                  {t.inspector.agent.interactionTitle}
                </span>
                {agent.undeliveredCount > 0 && (
                  <span className="rounded-md border border-royal_gold-300/60 bg-royal_gold-900 px-2 py-0.5 text-[0.7rem] font-semibold text-royal_gold-100 dark:border-royal_gold-500/50 dark:bg-royal_gold-100/60 dark:text-royal_gold-500">
                    {undeliveredLabel}
                  </span>
                )}
              </div>

              {agent.activeInteraction ? (
                <div className="flex flex-col gap-1 text-xs text-dark_teal-100 dark:text-mint_cream-500">
                  <p className="font-medium">
                    {agent.activeInteraction.kind === "delegation"
                      ? t.inspector.agent.delegationTo
                      : t.inspector.agent.messageTo}{" "}
                    <span className="font-semibold">
                      {resolveAgentDisplayName(agents, agent.activeInteraction.targetAgentId)}
                    </span>
                  </p>
                  <p className="break-words text-dark_teal-400 dark:text-dark_teal-900">
                    {agent.activeInteraction.summary}
                  </p>
                  {interactionTimeLabel && (
                    <p className="text-[0.7rem] text-dark_teal-500 dark:text-dark_teal-800">
                      {formatTemplate(t.inspector.agent.timeLabelTemplate, {
                        time: interactionTimeLabel,
                      })}
                    </p>
                  )}
                </div>
              ) : (
                <p className="text-xs text-dark_teal-400 dark:text-dark_teal-900">
                  {t.inspector.agent.queuedMessageFallback}
                </p>
              )}
            </section>
          )}

          {agent.fullError && (
            <section
              aria-label={t.inspector.agent.errorSectionAriaLabel}
              className="flex flex-col gap-1.5 rounded-lg border border-grapefruit_pink-500/60 bg-grapefruit_pink-900/70 p-3 dark:border-grapefruit_pink-500/50 dark:bg-grapefruit_pink-100/40"
            >
              <div className="flex items-center gap-1.5 text-[0.7rem] font-semibold uppercase tracking-wide text-grapefruit_pink-200 dark:text-grapefruit_pink-500">
                <FontAwesomeIcon icon={DASHBOARD_ICONS.errorTriangle} className="h-3 w-3" />
                <span>{t.inspector.agent.errorTitle}</span>
              </div>
              <pre className="max-h-44 overflow-y-auto whitespace-pre-wrap break-words font-mono text-xs leading-relaxed text-grapefruit_pink-100 dark:text-mint_cream-500">
                {agent.fullError}
              </pre>
            </section>
          )}

          {agent.lastThinking && (
            <section
              aria-label={t.inspector.agent.thinkingSectionAriaLabel}
              className="flex flex-col gap-1.5 rounded-lg border border-dark_teal-900 bg-mint_cream-800 p-3 dark:border-dark_teal-400 dark:bg-dark_teal-300"
            >
              <span className="text-[0.7rem] font-semibold uppercase tracking-wide text-dark_teal-500 dark:text-dark_teal-800">
                {t.inspector.agent.thinkingTitle}
              </span>
              <p className="max-h-40 overflow-y-auto whitespace-pre-wrap break-words text-xs leading-relaxed text-dark_teal-200 dark:text-dark_teal-900">
                {agent.lastThinking}
              </p>
            </section>
          )}
        </div>

        <footer className="flex items-center gap-2 border-t border-dark_teal-900 bg-mint_cream-900 px-4 py-3 dark:border-dark_teal-400 dark:bg-dark_teal-200">
          <button
            type="button"
            onClick={() => (isFollowed ? onStopFollow() : onFollowAgent(agent.id))}
            className={`inline-flex min-h-[2.75rem] flex-1 items-center justify-center gap-2 rounded-lg border px-3 py-2 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-strong_cyan-500 ${
              isFollowed
                ? "border-grapefruit_pink-500/50 bg-grapefruit_pink-900/50 text-grapefruit_pink-200 hover:bg-grapefruit_pink-900/80 dark:border-grapefruit_pink-500/50 dark:bg-grapefruit_pink-100/40 dark:text-grapefruit_pink-500"
                : "border-dark_teal-500 bg-dark_teal-500 text-mint_cream-900 hover:bg-dark_teal-400 dark:border-strong_cyan-500 dark:bg-strong_cyan-500 dark:text-dark_teal-100 dark:hover:bg-strong_cyan-400"
            }`}
          >
            <FontAwesomeIcon icon={DASHBOARD_ICONS.followAgent} className="h-3.5 w-3.5" />
            <span>
              {isFollowed ? t.inspector.agent.unfollowAgent : t.inspector.agent.followAgent}
            </span>
          </button>

          <button
            type="button"
            onClick={onClose}
            className="inline-flex min-h-[2.75rem] items-center justify-center gap-1.5 rounded-lg border border-dark_teal-900 bg-mint_cream-800 px-3.5 py-2 text-xs font-semibold text-dark_teal-200 transition-colors hover:bg-strong_cyan-900 hover:text-dark_teal-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-strong_cyan-500 dark:border-dark_teal-400 dark:bg-dark_teal-300 dark:text-mint_cream-500 dark:hover:bg-dark_teal-400"
          >
            <span>{t.common.actions.close}</span>
          </button>
        </footer>
      </aside>
    </div>
  );
}
