"use client";

import type { ReactNode } from "react";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { useLocale } from "@/components/LocaleProvider";
import { useDismissibleLayer } from "@/components/useDismissibleLayer";
import { formatTemplate } from "@/lib/i18n";
import { DASHBOARD_ICONS } from "@/lib/icons";
import type { BlueprintInspectionData } from "@/lib/three/types";

const COPY_FEEDBACK_MS = 1800;

/**
 * Mendefinisikan properti komponen tombol toggle dan HUD inspeksi Mode Blueprint pada sudut kiri bawah.
 */
export interface BlueprintControlMenuProps {
  isActive: boolean;
  isHudOpen: boolean;
  inspection: BlueprintInspectionData | null;
  onToggle: () => void;
  onOpenHud: () => void;
  onCloseHud: () => void;
  onClearPin: () => void;
}

/**
 * Memformat angka koordinat dunia menjadi string dua angka desimal yang konsisten.
 */
function formatCoord(value: number): string {
  return value.toFixed(2);
}

/**
 * Menyusun teks ringkas data inspeksi blueprint untuk disalin ke clipboard pengguna.
 */
function buildClipboardSummary(data: BlueprintInspectionData): string {
  const coords = `${formatCoord(data.x)}, ${formatCoord(data.y)}, ${formatCoord(data.z)}`;
  return `${data.cellCode} | ${coords} | ${data.areaName} | ${data.objectName}`;
}

/**
 * Memeriksa apakah target klik berasal dari elemen kanvas 3D agar HUD inspeksi tetap terbuka saat berinteraksi dengan scene.
 */
function isCanvas3DTarget(target: Node): boolean {
  if (typeof HTMLCanvasElement !== "undefined" && target instanceof HTMLCanvasElement) {
    return true;
  }
  return target instanceof Element && target.closest('[data-office-canvas="true"]') !== null;
}

const BLUEPRINT_DISMISS_OPTIONS = {
  ignoreTarget: isCanvas3DTarget,
};

/**
 * Merender tombol toggle Mode Blueprint beserta HUD inspeksi koordinat, area, objek, dan kontrol kunci sel.
 */
export function BlueprintControlMenu({
  isActive,
  isHudOpen,
  inspection,
  onToggle,
  onOpenHud,
  onCloseHud,
  onClearPin,
}: Readonly<BlueprintControlMenuProps>): ReactNode {
  const { t } = useLocale();
  const hudId = useId();
  const [isCopied, setIsCopied] = useState(false);
  const copyTimerRef = useRef<number | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const isMountedRef = useRef(true);

  const dismissOptions = useMemo(
    () => ({
      ...BLUEPRINT_DISMISS_OPTIONS,
      triggerRef,
    }),
    [],
  );

  useDismissibleLayer(isActive && isHudOpen, menuRef, onCloseHud, dismissOptions);

  // Membersihkan timer feedback salin saat komponen dibongkar agar tidak memperbarui state setelah unmount.
  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
        copyTimerRef.current = null;
      }
    };
  }, []);

  /**
   * Menyalin ringkasan kode kotak, koordinat dunia, area, dan nama objek ke clipboard browser dengan pengecekan status mounted.
   */
  const handleCopy = async (): Promise<void> => {
    if (!inspection || typeof navigator === "undefined" || !navigator.clipboard) {
      return;
    }
    try {
      await navigator.clipboard.writeText(buildClipboardSummary(inspection));
      if (!isMountedRef.current) {
        return;
      }
      setIsCopied(true);
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
      copyTimerRef.current = window.setTimeout(() => {
        if (!isMountedRef.current) {
          return;
        }
        setIsCopied(false);
        copyTimerRef.current = null;
      }, COPY_FEEDBACK_MS);
    } catch {
      if (isMountedRef.current) {
        setIsCopied(false);
      }
    }
  };

  return (
    <div ref={menuRef} className="flex flex-col items-start gap-2">
      {isActive && isHudOpen && (
        <section
          id={hudId}
          aria-label={t.floating.blueprint.hudAriaLabel}
          className="absolute bottom-full left-0 z-20 mb-2 w-[min(21rem,calc(100vw-2rem))] rounded-xl border border-dark_teal-900 bg-mint_cream-900/95 p-3.5 shadow-lg backdrop-blur-md dark:border-dark_teal-400 dark:bg-dark_teal-200/95"
        >
          <div aria-live="polite" className="sr-only">
            {inspection?.isPinned
              ? formatTemplate(t.floating.blueprint.pinnedAnnouncementTemplate, {
                  code: inspection.cellCode,
                  area: inspection.areaName,
                  object: inspection.objectName,
                })
              : ""}
          </div>

          <div className="mb-2.5 flex items-center justify-between gap-2 border-b border-dark_teal-900 pb-2 dark:border-dark_teal-400">
            <div className="flex items-center gap-2 text-sm font-semibold text-dark_teal-100 dark:text-mint_cream-500">
              <FontAwesomeIcon
                icon={DASHBOARD_ICONS.blueprint}
                className="h-3.5 w-3.5 text-strong_cyan-200 dark:text-strong_cyan-500"
              />
              <span>{t.floating.blueprint.hudTitle}</span>
            </div>
            <div className="flex items-center gap-1.5">
              {inspection && (
                <span
                  className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[0.7rem] font-medium ${
                    inspection.isPinned
                      ? "border-grapefruit_pink-500/60 bg-grapefruit_pink-900/60 text-grapefruit_pink-200 dark:border-grapefruit_pink-500/50 dark:bg-grapefruit_pink-100/30 dark:text-grapefruit_pink-500"
                      : "border-strong_cyan-400/60 bg-strong_cyan-900 text-strong_cyan-200 dark:border-strong_cyan-500/50 dark:bg-strong_cyan-100/40 dark:text-strong_cyan-500"
                  }`}
                >
                  <FontAwesomeIcon
                    icon={inspection.isPinned ? DASHBOARD_ICONS.pin : DASHBOARD_ICONS.statusDot}
                    className="h-2.5 w-2.5"
                  />
                  <span>
                    {inspection.isPinned
                      ? t.floating.blueprint.pinnedBadge
                      : t.floating.blueprint.hoverBadge}
                  </span>
                </span>
              )}
              <button
                type="button"
                onClick={onCloseHud}
                aria-label={t.floating.blueprint.closeHudAriaLabel}
                className="inline-flex min-h-[2.75rem] min-w-[2.75rem] items-center justify-center rounded-lg text-dark_teal-500 hover:bg-strong_cyan-900 hover:text-dark_teal-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-strong_cyan-500 dark:text-dark_teal-800 dark:hover:bg-dark_teal-300 dark:hover:text-mint_cream-500"
              >
                <FontAwesomeIcon icon={DASHBOARD_ICONS.close} className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          {!inspection ? (
            <p className="rounded-lg border border-dark_teal-700/40 bg-dark_teal-900/40 p-2.5 text-xs leading-relaxed text-dark_teal-400 dark:border-dark_teal-600/50 dark:bg-dark_teal-300 dark:text-dark_teal-900">
              {t.floating.blueprint.emptyHint}
            </p>
          ) : (
            <div className="flex flex-col gap-2.5 text-xs">
              <div className="flex items-center justify-between gap-2 rounded-lg border border-dark_teal-900 bg-mint_cream-800 px-2.5 py-2 dark:border-dark_teal-400 dark:bg-dark_teal-300">
                <span className="text-dark_teal-500 dark:text-dark_teal-800">
                  {t.floating.blueprint.cellCodeLabel}
                </span>
                <span className="font-mono text-sm font-bold tracking-wide text-dark_teal-100 dark:text-mint_cream-500">
                  {inspection.cellCode}
                </span>
              </div>

              <div className="grid grid-cols-3 gap-1.5">
                <div className="rounded-lg border border-dark_teal-900 bg-mint_cream-800 px-2 py-1.5 dark:border-dark_teal-400 dark:bg-dark_teal-300">
                  <p className="text-[0.65rem] font-medium text-dark_teal-500 dark:text-dark_teal-800">
                    {t.floating.blueprint.axisX}
                  </p>
                  <p className="font-mono font-semibold text-dark_teal-100 dark:text-mint_cream-500">
                    {formatCoord(inspection.x)}
                  </p>
                </div>
                <div className="rounded-lg border border-dark_teal-900 bg-mint_cream-800 px-2 py-1.5 dark:border-dark_teal-400 dark:bg-dark_teal-300">
                  <p className="text-[0.65rem] font-medium text-dark_teal-500 dark:text-dark_teal-800">
                    {t.floating.blueprint.axisY}
                  </p>
                  <p className="font-mono font-semibold text-dark_teal-100 dark:text-mint_cream-500">
                    {formatCoord(inspection.y)}
                  </p>
                </div>
                <div className="rounded-lg border border-dark_teal-900 bg-mint_cream-800 px-2 py-1.5 dark:border-dark_teal-400 dark:bg-dark_teal-300">
                  <p className="text-[0.65rem] font-medium text-dark_teal-500 dark:text-dark_teal-800">
                    {t.floating.blueprint.axisZ}
                  </p>
                  <p className="font-mono font-semibold text-dark_teal-100 dark:text-mint_cream-500">
                    {formatCoord(inspection.z)}
                  </p>
                </div>
              </div>

              <div className="flex flex-col gap-1 rounded-lg border border-dark_teal-900 bg-mint_cream-800 px-2.5 py-2 dark:border-dark_teal-400 dark:bg-dark_teal-300">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-dark_teal-500 dark:text-dark_teal-800">
                    {t.floating.blueprint.areaLabel}
                  </span>
                  <span className="truncate font-semibold text-dark_teal-100 dark:text-mint_cream-500">
                    {inspection.areaName}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-dark_teal-500 dark:text-dark_teal-800">
                    {t.floating.blueprint.objectLabel}
                  </span>
                  <span
                    title={inspection.objectName}
                    className="truncate font-semibold text-dark_teal-100 dark:text-mint_cream-500"
                  >
                    {inspection.objectName}
                  </span>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void handleCopy()}
                  className="inline-flex min-h-[2.75rem] flex-1 items-center justify-center gap-1.5 rounded-lg border border-dark_teal-900 bg-mint_cream-800 px-2.5 py-1.5 text-xs font-medium text-dark_teal-100 transition-colors hover:bg-strong_cyan-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-strong_cyan-500 dark:border-dark_teal-400 dark:bg-dark_teal-300 dark:text-mint_cream-500 dark:hover:bg-dark_teal-400"
                >
                  <FontAwesomeIcon
                    icon={isCopied ? DASHBOARD_ICONS.check : DASHBOARD_ICONS.copy}
                    className="h-3 w-3 shrink-0"
                  />
                  <span aria-live="polite">
                    {isCopied ? t.common.actions.copied : t.common.actions.copy}
                  </span>
                </button>

                {inspection.isPinned && (
                  <button
                    type="button"
                    onClick={onClearPin}
                    className="inline-flex min-h-[2.75rem] flex-1 items-center justify-center gap-1.5 rounded-lg border border-grapefruit_pink-500/50 bg-grapefruit_pink-900/40 px-2.5 py-1.5 text-xs font-medium text-grapefruit_pink-200 transition-colors hover:bg-grapefruit_pink-900/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-strong_cyan-500 dark:border-grapefruit_pink-500/50 dark:bg-grapefruit_pink-100/30 dark:text-grapefruit_pink-500 dark:hover:bg-grapefruit_pink-100/50"
                  >
                    <FontAwesomeIcon icon={DASHBOARD_ICONS.unlock} className="h-3 w-3 shrink-0" />
                    <span>{t.floating.blueprint.unpinButton}</span>
                  </button>
                )}
              </div>
            </div>
          )}
        </section>
      )}

      {isActive && !isHudOpen && (
        <button
          type="button"
          onClick={onOpenHud}
          aria-controls={hudId}
          aria-expanded={false}
          className="inline-flex min-h-[2.75rem] items-center gap-1.5 rounded-lg border border-strong_cyan-400/60 bg-mint_cream-900/95 px-3 py-2 text-xs font-medium text-dark_teal-100 shadow-sm backdrop-blur-md transition-colors hover:bg-strong_cyan-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-strong_cyan-500 dark:border-strong_cyan-500/60 dark:bg-dark_teal-200/95 dark:text-mint_cream-500 dark:hover:bg-dark_teal-300"
        >
          <FontAwesomeIcon
            icon={DASHBOARD_ICONS.statusDot}
            className="h-2 w-2 text-strong_cyan-200 dark:text-strong_cyan-500"
          />
          <span>
            {inspection
              ? formatTemplate(t.floating.blueprint.hudCodeTemplate, { code: inspection.cellCode })
              : t.floating.blueprint.openHudButton}
          </span>
        </button>
      )}

      <button
        ref={triggerRef}
        type="button"
        onClick={onToggle}
        aria-pressed={isActive}
        aria-controls={isActive && isHudOpen ? hudId : undefined}
        className={`inline-flex min-h-[2.75rem] items-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-medium shadow-sm backdrop-blur-md transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-strong_cyan-500 sm:text-sm ${
          isActive
            ? "border-dark_teal-500 bg-dark_teal-500 text-mint_cream-900 dark:border-strong_cyan-500 dark:bg-strong_cyan-500 dark:text-dark_teal-100"
            : "border-dark_teal-900 bg-mint_cream-900/90 text-dark_teal-100 hover:bg-strong_cyan-900 dark:border-dark_teal-400 dark:bg-dark_teal-200/90 dark:text-mint_cream-500 dark:hover:bg-dark_teal-300"
        }`}
      >
        <FontAwesomeIcon icon={DASHBOARD_ICONS.blueprint} className="h-4 w-4 shrink-0" />
        <span>{t.floating.blueprint.toggleButton}</span>
      </button>
    </div>
  );
}
