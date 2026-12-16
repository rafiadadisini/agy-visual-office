"use client";

import type { ReactNode } from "react";
import { useId, useMemo, useState } from "react";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { useLocale } from "@/components/LocaleProvider";
import { formatLocaleCompactNumber, formatLocaleNumber, formatLocaleTimestamp } from "@/components/localeFormat";
import type { ConnectionBadgeMeta } from "@/components/monitoring/runtimeViewUtils";
import { formatTemplate, type I18nDictionary } from "@/lib/i18n";
import { DASHBOARD_ICONS } from "@/lib/icons";
import type {
  AgentActivityKind,
  AgentHealthState,
  RuntimeSnapshot,
} from "@/lib/runtime/types";

/**
 * Mendefinisikan satu item pekerjaan aktif dari agent permanen maupun subagent paralel.
 */
interface ActiveAgentJob {
  id: string;
  name: string;
  agentName: string | null;
  activity: string;
  activityLabel: string;
  target: string | null;
  healthState: AgentHealthState;
  isSubagent: boolean;
}

/**
 * Menentukan nama sekunder agent apabila nama resmi berbeda dari nama tampilan utama.
 */
function resolveSecondaryAgentName(displayName: string, officialName: string): string | null {
  const normalizedDisplay = displayName.trim().toLowerCase();
  const normalizedOfficial = officialName.trim();
  if (!normalizedOfficial) return null;
  const officialLower = normalizedOfficial.toLowerCase();
  return normalizedDisplay === officialLower || normalizedDisplay.startsWith(`${officialLower} `)
    ? null
    : normalizedOfficial;
}

/**
 * Menerjemahkan jenis aktivitas agent ke label bahasa aktif yang ringkas dari kamus i18n.
 */
function resolveActivityKindLabel(activityKind: AgentActivityKind, t: I18nDictionary): string {
  return t.floating.telemetry.activityKinds[activityKind] ?? t.floating.telemetry.activityKinds.processing;
}

/**
 * Menggabungkan folder dan file target pekerjaan agar keduanya tetap terbaca jelas tanpa duplikasi.
 */
function formatJobTarget(targetFolder: string | null, targetFile: string | null): string | null {
  const folder = targetFolder?.trim() || null;
  const file = targetFile?.trim() || null;
  if (folder && file) {
    return folder === file ? folder : `${folder} · ${file}`;
  }
  return folder ?? file;
}

/**
 * Mengumpulkan daftar pekerjaan aktif dari agent permanen dan subagent paralel pada snapshot runtime.
 */
function collectActiveAgentJobs(
  snapshot: RuntimeSnapshot | null,
  t: I18nDictionary,
): ActiveAgentJob[] {
  if (snapshot === null || snapshot.connection.status === "disconnected") {
    return [];
  }

  const permanentJobs: ActiveAgentJob[] = snapshot.agents
    .filter(
      (agent) =>
        agent.status === "active" &&
        (Boolean(agent.currentActivity?.trim()) || agent.activityKind !== "idle"),
    )
    .map((agent) => {
      const activityLabel = resolveActivityKindLabel(agent.activityKind, t);
      const displayName = agent.nickname?.trim() || agent.name.trim() || agent.id;
      const officialName = agent.name.trim() || agent.id;
      return {
        id: agent.id,
        name: displayName,
        agentName: resolveSecondaryAgentName(displayName, officialName),
        activity: agent.currentActivity?.trim() || activityLabel,
        activityLabel,
        target: formatJobTarget(agent.targetFolder, agent.targetFile),
        healthState: agent.healthState,
        isSubagent: false,
      };
    });

  const subagentJobs: ActiveAgentJob[] = snapshot.ephemeralSubagents
    .filter(
      (subagent) =>
        subagent.healthState !== "killed" &&
        (Boolean(subagent.currentActivity?.trim()) || subagent.activityKind !== "idle"),
    )
    .map((subagent) => {
      const activityLabel = resolveActivityKindLabel(subagent.activityKind, t);
      const displayName = subagent.label.trim() || subagent.agentType.trim();
      const officialName = subagent.agentType.trim();
      return {
        id: subagent.id,
        name: displayName,
        agentName: resolveSecondaryAgentName(displayName, officialName),
        activity: subagent.currentActivity?.trim() || activityLabel,
        activityLabel,
        target: formatJobTarget(subagent.targetFolder, null),
        healthState: subagent.healthState,
        isSubagent: true,
      };
    });

  return [...permanentJobs, ...subagentJobs];
}

/**
 * Memetakan kondisi kesehatan agent yang bermasalah ke label terlokalisasi dan kelas warna badge status.
 */
function resolveJobHealthBadge(
  healthState: AgentHealthState,
  t: I18nDictionary,
): { label: string; badgeClass: string } | null {
  if (healthState === "error") {
    return {
      label: t.floating.telemetry.errorBadge,
      badgeClass:
        "border-grapefruit_pink-500/50 bg-grapefruit_pink-900 text-grapefruit_pink-200 dark:border-grapefruit_pink-500/50 dark:bg-grapefruit_pink-100/70 dark:text-grapefruit_pink-500",
    };
  }
  if (healthState === "killed") {
    return {
      label: t.floating.telemetry.killedBadge,
      badgeClass:
        "border-royal_gold-300/60 bg-royal_gold-900 text-royal_gold-100 dark:border-royal_gold-500/40 dark:bg-royal_gold-100/60 dark:text-royal_gold-500",
    };
  }
  return null;
}

/**
 * Menentukan label dan gaya badge status koneksi runtime terlokalisasi dari state stream aktual.
 */
function resolveTelemetryConnectionBadge(
  snapshot: RuntimeSnapshot | null,
  isLoading: boolean,
  streamError: string | null,
  t: I18nDictionary,
): ConnectionBadgeMeta {
  const labels = t.monitoring.connectionBadge;
  if (isLoading && !snapshot) {
    return {
      label: labels.loading,
      shortLabel: labels.loadingShort,
      badgeClass:
        "border-dark_teal-700/40 bg-dark_teal-900/50 text-dark_teal-400 dark:border-dark_teal-600/50 dark:bg-dark_teal-300 dark:text-dark_teal-900",
      dotClass: "text-dark_teal-500 dark:text-dark_teal-800",
    };
  }

  if (streamError && !snapshot) {
    return {
      label: labels.disconnected,
      shortLabel: labels.disconnectedShort,
      badgeClass:
        "border-grapefruit_pink-500/50 bg-grapefruit_pink-900 text-grapefruit_pink-200 dark:border-grapefruit_pink-500/50 dark:bg-grapefruit_pink-100/70 dark:text-grapefruit_pink-500",
      dotClass: "text-grapefruit_pink-300 dark:text-grapefruit_pink-500",
    };
  }

  const status = snapshot?.connection.status;

  if (status === "connected" && !streamError) {
    return {
      label: labels.connected,
      shortLabel: labels.connectedShort,
      badgeClass:
        "border-strong_cyan-400/50 bg-strong_cyan-900 text-strong_cyan-100 dark:border-strong_cyan-500/40 dark:bg-strong_cyan-100/60 dark:text-strong_cyan-600",
      dotClass: "text-strong_cyan-200 dark:text-strong_cyan-500",
    };
  }

  if (status === "partial" || ((status === "connected" || status === "empty") && streamError)) {
    return {
      label: labels.partial,
      shortLabel: labels.partialShort,
      badgeClass:
        "border-royal_gold-300/60 bg-royal_gold-900 text-royal_gold-100 dark:border-royal_gold-500/40 dark:bg-royal_gold-100/60 dark:text-royal_gold-500",
      dotClass: "text-royal_gold-200 dark:text-royal_gold-500",
    };
  }

  if (status === "empty") {
    return {
      label: labels.empty,
      shortLabel: labels.emptyShort,
      badgeClass:
        "border-dark_teal-700/40 bg-dark_teal-900/60 text-dark_teal-400 dark:border-dark_teal-600/50 dark:bg-dark_teal-300 dark:text-dark_teal-900",
      dotClass: "text-dark_teal-500 dark:text-dark_teal-800",
    };
  }

  return {
    label: labels.disconnected,
    shortLabel: labels.disconnectedShort,
    badgeClass:
      "border-grapefruit_pink-500/50 bg-grapefruit_pink-900 text-grapefruit_pink-200 dark:border-grapefruit_pink-500/50 dark:bg-grapefruit_pink-100/70 dark:text-grapefruit_pink-500",
    dotClass: "text-grapefruit_pink-300 dark:text-grapefruit_pink-500",
  };
}

/**
 * Memetakan kondisi kesehatan operasional agent ke kelas warna dot status yang konsisten dengan tema widget.
 */
function resolveJobDotClass(healthState: AgentHealthState): string {
  if (healthState === "error") {
    return "text-grapefruit_pink-300 dark:text-grapefruit_pink-500";
  }
  if (healthState === "killed") {
    return "text-royal_gold-200 dark:text-royal_gold-500";
  }
  return "text-strong_cyan-300 dark:text-strong_cyan-500";
}

/**
 * Mendefinisikan kontrak props untuk widget Telemetri real-time pada Homepage 3D.
 */
interface TelemetryWidgetProps {
  snapshot: RuntimeSnapshot | null;
  isLoading: boolean;
  streamError: string | null;
}

/**
 * Merender widget Telemetri sudut kanan atas secara ringkas, super-clean, dan berbasis data runtime aktual.
 */
export function TelemetryWidget({
  snapshot,
  isLoading,
  streamError,
}: Readonly<TelemetryWidgetProps>): ReactNode {
  const { locale, t } = useLocale();
  const detailsId = useId();
  const [isExpanded, setIsExpanded] = useState(false);

  const badge = resolveTelemetryConnectionBadge(snapshot, isLoading, streamError, t);
  const telemetry = snapshot?.telemetry ?? null;
  const isDisconnected = !snapshot || snapshot.connection.status === "disconnected";
  const activeJobs = useMemo(
    () => (isExpanded ? collectActiveAgentJobs(snapshot, t) : []),
    [isExpanded, snapshot, t],
  );

  const agentValue =
    isDisconnected || !telemetry
      ? "-"
      : `${formatLocaleNumber(telemetry.activeAgents, locale)} / ${formatLocaleNumber(telemetry.totalAgents, locale)}`;
  const agentNote =
    isDisconnected || !telemetry
      ? isLoading
        ? t.floating.telemetry.notes.loading
        : t.floating.telemetry.notes.unavailable
      : formatTemplate(t.floating.telemetry.notes.idleTemplate, {
          count: formatLocaleNumber(telemetry.idleAgents, locale),
        });

  const hasTokenData =
    !isDisconnected &&
    telemetry !== null &&
    telemetry.tokenUsage.available &&
    telemetry.tokenUsage.totalTokens !== null;
  const tokenValue = hasTokenData
    ? formatLocaleCompactNumber(telemetry.tokenUsage.totalTokens!, locale)
    : "-";
  const tokenTitle = hasTokenData
    ? formatTemplate(t.floating.telemetry.tokenTitleTemplate, {
        count: formatLocaleNumber(telemetry.tokenUsage.totalTokens!, locale),
      })
    : (telemetry?.tokenUsage.note ?? t.floating.telemetry.notes.notAvailableYet);
  const tokenNote = hasTokenData
    ? t.floating.telemetry.notes.totalTokens
    : isLoading && !snapshot
      ? t.floating.telemetry.notes.loading
      : t.floating.telemetry.notes.notAvailableYet;

  const hasProgressData =
    !isDisconnected &&
    telemetry !== null &&
    telemetry.progress.available &&
    telemetry.progress.percentage !== null;
  const progressValue = hasProgressData ? `${telemetry.progress.percentage}%` : "-";
  const progressNote = hasProgressData
    ? telemetry.progress.summary
    : isLoading && !snapshot
      ? t.floating.telemetry.notes.loading
      : t.floating.telemetry.notes.notAvailableYet;

  const serverValue =
    isDisconnected || !telemetry ? "-" : formatLocaleNumber(telemetry.serverFolderCount, locale);
  const serverNote =
    isDisconnected || !telemetry
      ? isLoading
        ? t.floating.telemetry.notes.loading
        : t.floating.telemetry.notes.unavailable
      : t.floating.telemetry.notes.workspaceFolders;

  const logsCount = !isDisconnected && snapshot ? snapshot.logs.entries.length : null;
  const historyCount = !isDisconnected && snapshot ? snapshot.history.entries.length : null;
  const pendingFeedback =
    !isDisconnected && snapshot?.pendingFeedback.active ? snapshot.pendingFeedback : null;
  const pendingFeedbackTimeLabel = pendingFeedback
    ? formatLocaleTimestamp(pendingFeedback.updatedAt, locale, snapshot?.timezone, "")
    : "";
  const generatedAtLabel = formatLocaleTimestamp(
    snapshot?.generatedAt,
    locale,
    snapshot?.timezone,
    t.floating.telemetry.updatedAtUnavailable,
  );
  const runtimeStatusText =
    streamError ??
    telemetry?.runtimeSummary ??
    snapshot?.connection.message ??
    (isLoading
      ? t.floating.telemetry.connectingSummary
      : t.floating.telemetry.unavailableSummary);

  const metricSlots = [
    {
      key: "agent",
      label: t.floating.telemetry.metrics.agent,
      icon: DASHBOARD_ICONS.users,
      value: agentValue,
      note: agentNote,
      title: `${agentValue} (${agentNote})`,
    },
    {
      key: "token",
      label: t.floating.telemetry.metrics.tokenUsage,
      icon: DASHBOARD_ICONS.coins,
      value: tokenValue,
      note: tokenNote,
      title: tokenTitle,
    },
    {
      key: "progress",
      label: t.floating.telemetry.metrics.progress,
      icon: DASHBOARD_ICONS.progressBar,
      value: progressValue,
      note: progressNote,
      title: progressNote,
    },
    {
      key: "server",
      label: t.floating.telemetry.metrics.serverArea,
      icon: DASHBOARD_ICONS.server,
      value: serverValue,
      note: serverNote,
      title: `${serverValue} ${serverNote}`,
    },
  ] as const;

  return (
    <aside
      aria-label={t.floating.telemetry.ariaLabel}
      className="w-auto min-w-0 max-w-[min(28rem,calc(100vw-6.5rem))] overflow-hidden rounded-xl border border-dark_teal-900 bg-mint_cream-900/90 p-3 shadow-sm backdrop-blur-md dark:border-dark_teal-400 dark:bg-dark_teal-200/90"
    >
      <div className="flex min-w-0 items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2">
          <FontAwesomeIcon
            icon={DASHBOARD_ICONS.telemetry}
            className="h-4 w-4 shrink-0 text-strong_cyan-200 dark:text-strong_cyan-500"
          />
          <span className="truncate text-xs font-semibold text-dark_teal-100 dark:text-mint_cream-500 sm:text-sm">
            {t.floating.telemetry.title}
          </span>
        </div>

        <div className="flex min-w-0 shrink-0 items-center gap-1.5">
          <span
            role="status"
            aria-live="polite"
            className={`inline-flex min-w-0 max-w-full items-center gap-1 rounded-lg border px-2 py-0.5 text-[0.7rem] font-medium ${badge.badgeClass}`}
          >
            <FontAwesomeIcon
              icon={DASHBOARD_ICONS.statusDot}
              className={`h-2 w-2 shrink-0 ${badge.dotClass}`}
            />
            <span className="hidden truncate sm:inline">{badge.label}</span>
            <span className="truncate sm:hidden">{badge.shortLabel}</span>
          </span>
          <button
            type="button"
            onClick={() => setIsExpanded((current) => !current)}
            aria-expanded={isExpanded}
            aria-controls={detailsId}
            aria-label={
              isExpanded
                ? t.floating.telemetry.collapseAriaLabel
                : t.floating.telemetry.expandAriaLabel
            }
            className="inline-flex min-h-[2.75rem] min-w-[2.75rem] shrink-0 items-center justify-center rounded-lg text-dark_teal-500 transition-colors hover:bg-strong_cyan-900 hover:text-dark_teal-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-strong_cyan-500 dark:text-dark_teal-800 dark:hover:bg-dark_teal-300 dark:hover:text-mint_cream-500"
          >
            <FontAwesomeIcon
              icon={isExpanded ? DASHBOARD_ICONS.chevronUp : DASHBOARD_ICONS.chevronDown}
              className="h-3.5 w-3.5"
            />
          </button>
        </div>
      </div>

      {pendingFeedback && (
        <div
          role="status"
          aria-live="polite"
          className="mt-2.5 flex min-w-0 items-start gap-2 overflow-hidden rounded-lg border border-royal_gold-300/70 bg-royal_gold-900/90 px-2.5 py-2 text-xs text-royal_gold-100 dark:border-royal_gold-500/50 dark:bg-royal_gold-100/50 dark:text-royal_gold-500"
        >
          <FontAwesomeIcon
            icon={DASHBOARD_ICONS.errorTriangle}
            className="mt-0.5 h-3.5 w-3.5 shrink-0 text-royal_gold-200 dark:text-royal_gold-500"
          />
          <div className="min-w-0 flex-1 overflow-hidden">
            <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-2 gap-y-0.5">
              <span className="min-w-0 break-words font-semibold">
                {t.floating.telemetry.pendingFeedbackTitle}
              </span>
              {pendingFeedbackTimeLabel && (
                <span className="min-w-0 max-w-full truncate text-[0.65rem] opacity-90">
                  {pendingFeedbackTimeLabel}
                </span>
              )}
            </div>
            {pendingFeedback.reason && (
              <p className="mt-0.5 break-words [overflow-wrap:anywhere] text-[0.7rem] leading-snug opacity-95">
                {pendingFeedback.reason}
              </p>
            )}
          </div>
        </div>
      )}

      {isExpanded && (
        <div
          id={detailsId}
          className="mt-2.5 grid max-h-[calc(100dvh-8.5rem)] min-w-0 grid-cols-1 gap-2 overflow-y-auto pr-0.5 sm:grid-cols-2"
        >
          {metricSlots.map((slot) => (
            <div
              key={slot.key}
              title={slot.title}
              className="flex min-w-0 flex-col gap-0.5 overflow-hidden rounded-lg border border-dark_teal-900 bg-mint_cream-800 px-2.5 py-2 dark:border-dark_teal-400 dark:bg-dark_teal-300"
            >
              <div className="flex min-w-0 items-center gap-1.5 text-xs text-dark_teal-500 dark:text-dark_teal-800">
                <FontAwesomeIcon icon={slot.icon} className="h-3 w-3 shrink-0" />
                <span className="min-w-0 truncate font-medium">{slot.label}</span>
              </div>
              <div className="flex min-w-0 items-baseline justify-between gap-2 overflow-hidden">
                <span className="min-w-0 max-w-[60%] shrink-0 truncate text-sm font-semibold text-dark_teal-100 dark:text-mint_cream-500">
                  {slot.value}
                </span>
                <span className="min-w-0 truncate text-[0.7rem] text-dark_teal-400 dark:text-dark_teal-800">
                  {slot.note}
                </span>
              </div>
            </div>
          ))}

          <div className="col-span-full flex min-w-0 flex-wrap items-center justify-between gap-x-3 gap-y-1 overflow-hidden rounded-lg border border-dark_teal-900 bg-mint_cream-800 px-2.5 py-1.5 text-[0.7rem] text-dark_teal-500 dark:border-dark_teal-400 dark:bg-dark_teal-300 dark:text-dark_teal-800">
            <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-0.5">
              <span className="inline-flex min-w-0 items-center gap-1">
                <FontAwesomeIcon icon={DASHBOARD_ICONS.logs} className="h-2.5 w-2.5 shrink-0" />
                <span className="truncate">
                  {t.floating.telemetry.logsLabel}:{" "}
                  {logsCount !== null ? formatLocaleNumber(logsCount, locale) : "-"}
                </span>
              </span>
              <span className="inline-flex min-w-0 items-center gap-1">
                <FontAwesomeIcon icon={DASHBOARD_ICONS.history} className="h-2.5 w-2.5 shrink-0" />
                <span className="truncate">
                  {t.floating.telemetry.historyLabel}:{" "}
                  {historyCount !== null ? formatLocaleNumber(historyCount, locale) : "-"}
                </span>
              </span>
            </div>
            <span className="min-w-0 max-w-full truncate font-medium text-dark_teal-400 dark:text-dark_teal-900">
              {generatedAtLabel}
            </span>
          </div>

          <div
            title={runtimeStatusText}
            className="col-span-full flex min-w-0 items-center gap-2 overflow-hidden rounded-lg border border-dark_teal-900 bg-strong_cyan-900/60 px-2.5 py-1.5 text-xs text-dark_teal-400 dark:border-dark_teal-400 dark:bg-dark_teal-300 dark:text-dark_teal-900"
          >
            <FontAwesomeIcon
              icon={DASHBOARD_ICONS.runtimeChip}
              className="h-3.5 w-3.5 shrink-0 text-strong_cyan-200 dark:text-strong_cyan-500"
            />
            <span className="min-w-0 flex-1 truncate">{runtimeStatusText}</span>
          </div>

          <section
            aria-label={t.floating.telemetry.activeJobsAriaLabel}
            className="col-span-full flex min-w-0 flex-col gap-1.5 overflow-hidden rounded-lg border border-dark_teal-900 bg-mint_cream-800 p-2.5 dark:border-dark_teal-400 dark:bg-dark_teal-300"
          >
            <div className="flex min-w-0 items-center justify-between gap-2">
              <div className="flex min-w-0 items-center gap-1.5">
                <FontAwesomeIcon
                  icon={DASHBOARD_ICONS.activeBolt}
                  className="h-3 w-3 shrink-0 text-strong_cyan-200 dark:text-strong_cyan-500"
                />
                <h2 className="truncate text-xs font-semibold text-dark_teal-100 dark:text-mint_cream-500">
                  {t.floating.telemetry.activeJobsTitle}
                </h2>
              </div>
              <span className="inline-flex shrink-0 items-center rounded-md border border-strong_cyan-400/50 bg-strong_cyan-900 px-1.5 py-0.5 text-[0.65rem] font-semibold text-strong_cyan-100 dark:border-strong_cyan-500/40 dark:bg-strong_cyan-100/60 dark:text-strong_cyan-600">
                {formatLocaleNumber(activeJobs.length, locale)}
              </span>
            </div>

            {activeJobs.length > 0 && (
              <ul className="flex max-h-56 min-w-0 flex-col gap-1.5 overflow-y-auto pr-0.5">
                {activeJobs.map((job) => {
                  const healthBadge = resolveJobHealthBadge(job.healthState, t);
                  return (
                    <li
                      key={job.id}
                      className="flex min-w-0 items-start gap-2 overflow-hidden rounded-md border border-dark_teal-900/80 bg-mint_cream-900/80 px-2 py-1.5 dark:border-dark_teal-400/80 dark:bg-dark_teal-200/80"
                    >
                      <FontAwesomeIcon
                        icon={DASHBOARD_ICONS.statusDot}
                        className={`mt-1 h-2 w-2 shrink-0 ${resolveJobDotClass(job.healthState)}`}
                      />
                      <div className="min-w-0 flex-1 overflow-hidden">
                        <div className="flex min-w-0 items-baseline justify-between gap-2 overflow-hidden">
                          <span
                            title={job.name}
                            className="min-w-0 flex-1 truncate text-xs font-semibold text-dark_teal-100 dark:text-mint_cream-500"
                          >
                            {job.name}
                          </span>
                          {job.agentName && (
                            <span
                              title={job.agentName}
                              className="min-w-0 max-w-[45%] truncate text-[0.65rem] font-medium text-dark_teal-400 dark:text-dark_teal-800"
                            >
                              {job.agentName}
                            </span>
                          )}
                        </div>
                        <div className="mt-1 flex min-w-0 max-w-full flex-wrap items-center gap-1">
                          <span className="inline-block max-w-full truncate rounded border border-strong_cyan-400/40 bg-strong_cyan-900/70 px-1.5 py-0.5 text-[0.6rem] font-medium text-strong_cyan-100 dark:border-strong_cyan-500/40 dark:bg-strong_cyan-100/50 dark:text-strong_cyan-600">
                            {job.activityLabel}
                          </span>
                          {job.isSubagent && (
                            <span className="inline-block max-w-full truncate rounded border border-dark_teal-700/40 bg-dark_teal-900/60 px-1.5 py-0.5 text-[0.6rem] font-medium text-dark_teal-300 dark:border-dark_teal-500/40 dark:bg-dark_teal-300 dark:text-dark_teal-900">
                              {t.floating.telemetry.subagentBadge}
                            </span>
                          )}
                          {healthBadge && (
                            <span
                              className={`inline-block max-w-full truncate rounded border px-1.5 py-0.5 text-[0.6rem] font-semibold ${healthBadge.badgeClass}`}
                            >
                              {healthBadge.label}
                            </span>
                          )}
                        </div>
                        <p className="mt-1 line-clamp-2 break-words [overflow-wrap:anywhere] text-[0.7rem] leading-snug text-dark_teal-300 dark:text-mint_cream-700">
                          {job.activity}
                        </p>
                        {job.target && (
                          <p
                            title={job.target}
                            className="mt-0.5 block max-w-full truncate text-[0.65rem] text-strong_cyan-200 dark:text-strong_cyan-600"
                          >
                            {job.target}
                          </p>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        </div>
      )}
    </aside>
  );
}
