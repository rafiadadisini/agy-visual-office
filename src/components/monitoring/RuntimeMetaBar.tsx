"use client";

import type { ReactNode } from "react";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { useLocale } from "@/components/LocaleProvider";
import { formatLocalTimestamp, resolveConnectionBadge } from "@/components/monitoring/runtimeViewUtils";
import { formatTemplate } from "@/lib/i18n";
import { DASHBOARD_ICONS } from "@/lib/icons";
import type { RuntimeSnapshot } from "@/lib/runtime/types";

/**
 * Mendefinisikan properti untuk bilah ringkasan status koneksi dan pembaruan waktu runtime.
 */
interface RuntimeMetaBarProps {
  snapshot: RuntimeSnapshot | null;
  isLoading: boolean;
  streamError: string | null;
  contextNote?: string;
}

/**
 * Merender bilah metadata koneksi runtime aktual beserta stempel waktu pada sub-halaman pemantauan.
 */
export function RuntimeMetaBar({
  snapshot,
  isLoading,
  streamError,
  contextNote,
}: Readonly<RuntimeMetaBarProps>): ReactNode {
  const { locale, t } = useLocale();
  const metaText = t.monitoring.metaBar;
  const badge = resolveConnectionBadge(
    snapshot,
    isLoading,
    streamError,
    locale,
    t.monitoring.connectionBadge,
  );
  const disconnectedMessage =
    snapshot?.connection.status === "disconnected" && snapshot.connection.message.trim()
      ? snapshot.connection.message.trim()
      : null;
  const noteText =
    disconnectedMessage ||
    streamError?.trim() ||
    contextNote?.trim() ||
    snapshot?.connection.message?.trim() ||
    (isLoading ? metaText.loadingNote : metaText.unavailableNote);
  const updatedAtFallback = isLoading ? metaText.loadingTime : metaText.notAvailableTime;
  const updatedAtLabel = formatLocalTimestamp(
    snapshot?.generatedAt,
    snapshot?.timezone,
    updatedAtFallback,
    locale,
  );

  return (
    <section
      aria-label={metaText.ariaLabel}
      className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-dark_teal-900 bg-mint_cream-900/90 px-4 py-3 backdrop-blur-md dark:border-dark_teal-400 dark:bg-dark_teal-200/90"
    >
      <div className="flex min-w-0 flex-wrap items-center gap-2.5">
        <span
          role="status"
          aria-live="polite"
          className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium ${badge.badgeClass}`}
        >
          <FontAwesomeIcon
            icon={DASHBOARD_ICONS.statusDot}
            className={`h-2.5 w-2.5 ${badge.dotClass}`}
          />
          <span>{badge.label}</span>
        </span>
        <p className="min-w-0 text-xs text-dark_teal-500 dark:text-dark_teal-800 sm:text-sm">
          {noteText}
        </p>
      </div>

      <div className="flex shrink-0 items-center gap-2 text-xs text-dark_teal-400 dark:text-dark_teal-900">
        <FontAwesomeIcon icon={DASHBOARD_ICONS.runtimeChip} className="h-3.5 w-3.5" />
        <span>{formatTemplate(metaText.updatedTemplate, { time: updatedAtLabel })}</span>
      </div>
    </section>
  );
}
