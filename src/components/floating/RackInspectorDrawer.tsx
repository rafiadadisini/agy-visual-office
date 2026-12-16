"use client";

import type { ReactNode } from "react";
import { useId, useRef } from "react";
import type { IconDefinition } from "@fortawesome/fontawesome-svg-core";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { useLocale } from "@/components/LocaleProvider";
import { InspectorField } from "@/components/floating/InspectorField";
import { formatLocaleNumber, formatLocaleTimestamp } from "@/components/localeFormat";
import { useDialogFocusTrap } from "@/components/useDialogFocusTrap";
import { formatTemplate, type I18nDictionary, type Locale } from "@/lib/i18n";
import { DASHBOARD_ICONS } from "@/lib/icons";
import type {
  WorkspaceFolderItem,
  WorkspaceFolderKind,
  WorkspaceGitSummary,
} from "@/lib/runtime/types";

/**
 * Mendefinisikan properti untuk drawer inspeksi metadata faktual rak folder workspace terpilih.
 */
export interface RackInspectorDrawerProps {
  folder: WorkspaceFolderItem | null;
  timezone?: string | null;
  isTopLayer?: boolean;
  onClose: () => void;
}

interface BadgeMeta {
  label: string;
  icon: IconDefinition;
  badgeClass: string;
}

const FOLDER_KIND_ICONS: Record<WorkspaceFolderKind, IconDefinition> = {
  code: DASHBOARD_ICONS.gitBranch,
  docs: DASHBOARD_ICONS.book,
  trash: DASHBOARD_ICONS.trash,
  workspace: DASHBOARD_ICONS.folder,
};

const NEUTRAL_BADGE_CLASS =
  "border-dark_teal-700/40 bg-dark_teal-900/50 text-dark_teal-400 dark:border-dark_teal-500/50 dark:bg-dark_teal-200 dark:text-dark_teal-800";
const CYAN_BADGE_CLASS =
  "border-strong_cyan-400/50 bg-strong_cyan-900 text-strong_cyan-100 dark:border-strong_cyan-500/40 dark:bg-strong_cyan-100/60 dark:text-strong_cyan-600";
const GOLD_BADGE_CLASS =
  "border-royal_gold-300/60 bg-royal_gold-900 text-royal_gold-100 dark:border-royal_gold-500/50 dark:bg-royal_gold-100/60 dark:text-royal_gold-500";

/**
 * Menentukan label terlokalisasi dan gaya badge status repositori Git pada rak folder terpilih.
 */
function resolveGitStatusMeta(
  git: WorkspaceGitSummary,
  locale: Locale,
  t: I18nDictionary,
): { label: string; badgeClass: string } {
  if (!git.isRepo) {
    return { label: t.inspector.rack.gitNotRepo, badgeClass: NEUTRAL_BADGE_CLASS };
  }
  return git.isDirty
    ? {
        label: formatTemplate(t.inspector.rack.gitDirtyTemplate, {
          count: formatLocaleNumber(git.dirtyCount, locale),
        }),
        badgeClass: GOLD_BADGE_CLASS,
      }
    : { label: t.inspector.rack.gitClean, badgeClass: CYAN_BADGE_CLASS };
}

/**
 * Menentukan penanda sumber aktivitas terakhir terlokalisasi pada rak folder terpilih.
 */
function resolveActivitySourceMeta(folder: WorkspaceFolderItem, t: I18nDictionary): BadgeMeta {
  if (folder.lastActivitySource === "manual" || folder.manualActivityActive) {
    return {
      label: t.inspector.rack.activitySources.manual,
      icon: DASHBOARD_ICONS.user,
      badgeClass: GOLD_BADGE_CLASS,
    };
  }
  if (folder.lastActivitySource === "agent") {
    return {
      label: t.inspector.rack.activitySources.agent,
      icon: DASHBOARD_ICONS.agent,
      badgeClass: CYAN_BADGE_CLASS,
    };
  }
  return {
    label: t.inspector.rack.activitySources.none,
    icon: DASHBOARD_ICONS.statusDot,
    badgeClass: NEUTRAL_BADGE_CLASS,
  };
}

/**
 * Merender drawer sisi kanan berisi metadata faktual, status Git, dan aktivitas terakhir rak folder workspace.
 */
export function RackInspectorDrawer({
  folder,
  timezone = null,
  isTopLayer = true,
  onClose,
}: Readonly<RackInspectorDrawerProps>): ReactNode {
  const { locale, t } = useLocale();
  const headingId = useId();
  const dialogRef = useRef<HTMLElement | null>(null);

  useDialogFocusTrap(folder !== null, dialogRef, onClose, isTopLayer);

  if (!folder) {
    return null;
  }

  const categoryIcon = FOLDER_KIND_ICONS[folder.kind];
  const categoryLabel = t.inspector.rack.kinds[folder.kind];
  const gitStatusMeta = resolveGitStatusMeta(folder.git, locale, t);
  const activitySourceMeta = resolveActivitySourceMeta(folder, t);
  const hasCommitInfo = Boolean(
    folder.git.lastCommitHash || folder.git.lastCommitMessage || folder.git.lastCommitAt,
  );

  return (
    <div className="fixed inset-0 z-30 flex justify-end">
      <button
        type="button"
        tabIndex={-1}
        aria-label={t.inspector.rack.closeBackdropAriaLabel}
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
            folder.manualActivityActive
              ? "border-royal_gold-300/60 bg-royal_gold-900/40 dark:border-royal_gold-500/40 dark:bg-royal_gold-100/20"
              : "border-dark_teal-900 dark:border-dark_teal-400"
          }`}
        >
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <FontAwesomeIcon
                icon={DASHBOARD_ICONS.folder}
                className={`h-4 w-4 shrink-0 ${
                  folder.manualActivityActive
                    ? "text-royal_gold-200 dark:text-royal_gold-500"
                    : "text-strong_cyan-200 dark:text-strong_cyan-500"
                }`}
              />
              <h2
                id={headingId}
                className="truncate text-base font-semibold text-dark_teal-100 dark:text-mint_cream-500"
              >
                {folder.name}
              </h2>
            </div>

            <p className="mt-0.5 truncate font-mono text-xs text-dark_teal-500 dark:text-dark_teal-800">
              {folder.relativePath}
            </p>

            <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
              <span className="inline-flex items-center gap-1.5 rounded-md border border-dark_teal-700/40 bg-mint_cream-800 px-2 py-0.5 text-[0.7rem] font-medium text-dark_teal-400 dark:border-dark_teal-500/50 dark:bg-dark_teal-300 dark:text-dark_teal-900">
                <FontAwesomeIcon icon={categoryIcon} className="h-3 w-3" />
                <span>{categoryLabel}</span>
              </span>

              {folder.manualActivityActive && (
                <span
                  className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[0.7rem] font-semibold ${GOLD_BADGE_CLASS}`}
                >
                  <FontAwesomeIcon icon={DASHBOARD_ICONS.user} className="h-2.5 w-2.5" />
                  <span>{t.inspector.rack.manualActivityBadge}</span>
                </span>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label={t.inspector.rack.closePanelAriaLabel}
            className="inline-flex min-h-[2.75rem] min-w-[2.75rem] shrink-0 items-center justify-center rounded-lg border border-dark_teal-900 text-dark_teal-500 transition-colors hover:bg-strong_cyan-900 hover:text-dark_teal-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-strong_cyan-500 dark:border-dark_teal-400 dark:text-dark_teal-800 dark:hover:bg-dark_teal-300 dark:hover:text-mint_cream-500"
          >
            <FontAwesomeIcon icon={DASHBOARD_ICONS.close} className="h-4 w-4" />
          </button>
        </header>

        <div className="flex flex-1 flex-col gap-3 overflow-y-auto px-4 py-4">
          <div className="grid grid-cols-2 gap-2">
            <InspectorField
              label={t.inspector.rack.itemCountLabel}
              value={folder.itemCount !== null ? formatLocaleNumber(folder.itemCount, locale) : "-"}
            />
            <InspectorField
              label={t.inspector.rack.lastUpdatedLabel}
              value={formatLocaleTimestamp(folder.updatedAt, locale, timezone)}
            />
          </div>

          <section
            aria-label={t.inspector.rack.gitSectionAriaLabel}
            className="flex flex-col gap-2.5 rounded-lg border border-dark_teal-900 bg-mint_cream-800 p-3 dark:border-dark_teal-400 dark:bg-dark_teal-300"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-[0.7rem] font-semibold uppercase tracking-wide text-dark_teal-500 dark:text-dark_teal-800">
                {t.inspector.rack.gitStatusTitle}
              </span>
              <span
                className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[0.7rem] font-semibold ${gitStatusMeta.badgeClass}`}
              >
                {gitStatusMeta.label}
              </span>
            </div>

            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="inline-flex items-center gap-1.5 text-dark_teal-500 dark:text-dark_teal-800">
                <FontAwesomeIcon icon={DASHBOARD_ICONS.gitBranch} className="h-3 w-3" />
                <span>{t.inspector.rack.gitBranchLabel}</span>
              </span>
              <span
                className={`truncate text-dark_teal-100 dark:text-mint_cream-500 ${
                  folder.git.branch ? "font-mono" : ""
                }`}
              >
                {folder.git.branch ?? "-"}
              </span>
            </div>

            <div className="flex flex-col gap-1 border-t border-dark_teal-900/70 pt-2 dark:border-dark_teal-400/70">
              <span className="text-[0.7rem] font-semibold uppercase tracking-wide text-dark_teal-500 dark:text-dark_teal-800">
                {t.inspector.rack.lastCommitLabel}
              </span>
              {hasCommitInfo ? (
                <div className="flex flex-col gap-1 text-xs">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="rounded border border-dark_teal-700/40 bg-mint_cream-900 px-1.5 py-0.5 font-mono text-[0.7rem] font-semibold text-dark_teal-200 dark:border-dark_teal-500/50 dark:bg-dark_teal-200 dark:text-mint_cream-500">
                      {folder.git.lastCommitHash ?? "-"}
                    </span>
                    <span className="text-[0.7rem] text-dark_teal-500 dark:text-dark_teal-800">
                      {formatLocaleTimestamp(folder.git.lastCommitAt, locale, timezone)}
                    </span>
                  </div>
                  <p className="break-words leading-relaxed text-dark_teal-100 dark:text-mint_cream-500">
                    {folder.git.lastCommitMessage ?? "-"}
                  </p>
                </div>
              ) : (
                <p className="text-xs text-dark_teal-500 dark:text-dark_teal-800">-</p>
              )}
            </div>
          </section>

          <section
            aria-label={t.inspector.rack.lastActivitySectionAriaLabel}
            className="flex flex-col gap-2 rounded-lg border border-dark_teal-900 bg-mint_cream-800 p-3 dark:border-dark_teal-400 dark:bg-dark_teal-300"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[0.7rem] font-semibold uppercase tracking-wide text-dark_teal-500 dark:text-dark_teal-800">
                {t.inspector.rack.lastActivityTitle}
              </span>
              <span
                className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-[0.7rem] font-semibold ${activitySourceMeta.badgeClass}`}
              >
                <FontAwesomeIcon icon={activitySourceMeta.icon} className="h-2.5 w-2.5" />
                <span>{activitySourceMeta.label}</span>
              </span>
            </div>
            <p className="break-words text-xs leading-relaxed text-dark_teal-100 dark:text-mint_cream-500">
              {folder.lastActivitySummary ?? "-"}
            </p>
          </section>
        </div>

        <footer className="flex items-center justify-end gap-2 border-t border-dark_teal-900 bg-mint_cream-900 px-4 py-3 dark:border-dark_teal-400 dark:bg-dark_teal-200">
          <button
            type="button"
            onClick={onClose}
            className="inline-flex min-h-[2.75rem] items-center justify-center gap-1.5 rounded-lg border border-dark_teal-900 bg-mint_cream-800 px-4 py-2 text-xs font-semibold text-dark_teal-200 transition-colors hover:bg-strong_cyan-900 hover:text-dark_teal-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-strong_cyan-500 dark:border-dark_teal-400 dark:bg-dark_teal-300 dark:text-mint_cream-500 dark:hover:bg-dark_teal-400"
          >
            <span>{t.common.actions.close}</span>
          </button>
        </footer>
      </aside>
    </div>
  );
}
