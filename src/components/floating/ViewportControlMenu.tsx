"use client";

import type { ReactNode } from "react";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { useLocale } from "@/components/LocaleProvider";
import { LocaleToggle } from "@/components/LocaleToggle";
import { ThemeToggle } from "@/components/ThemeToggle";
import { useDismissibleLayer } from "@/components/useDismissibleLayer";
import { DASHBOARD_ICONS } from "@/lib/icons";
import { getOfficeAreas, type FocusableOfficeAreaId } from "@/lib/navigation";

/**
 * Mendefinisikan properti kontrol navigasi viewport 3D di sudut kanan bawah.
 */
export interface ViewportControlMenuProps {
  isAreaMenuOpen: boolean;
  onToggleAreaMenu: () => void;
  onCloseAreaMenu: () => void;
  onResetView: () => void;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onFocusArea: (area: FocusableOfficeAreaId) => void;
}

/**
 * Merender grup kontrol navigasi Visualisasi 3D (Reset, Zoom, Fokus Area, Layar Penuh) dan tombol pengalih tema di sudut kanan bawah.
 */
export function ViewportControlMenu({
  isAreaMenuOpen,
  onToggleAreaMenu,
  onCloseAreaMenu,
  onResetView,
  onZoomIn,
  onZoomOut,
  onFocusArea,
}: Readonly<ViewportControlMenuProps>): ReactNode {
  const { t } = useLocale();
  const areaMenuId = useId();
  const [isFullscreen, setIsFullscreen] = useState(false);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const areaTriggerRef = useRef<HTMLButtonElement | null>(null);
  const dismissOptions = useMemo(() => ({ triggerRef: areaTriggerRef }), []);
  const officeAreas = useMemo(() => getOfficeAreas(t), [t]);

  useDismissibleLayer(isAreaMenuOpen, menuRef, onCloseAreaMenu, dismissOptions);

  // Menyinkronkan status layar penuh saat pengguna masuk atau keluar dari mode fullscreen browser.
  useEffect(() => {
    const syncFullscreen = (): void => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };

    syncFullscreen();
    document.addEventListener("fullscreenchange", syncFullscreen);
    return () => document.removeEventListener("fullscreenchange", syncFullscreen);
  }, []);

  /**
   * Memicu pemindahan fokus kamera ke area kantor 3D terpilih lalu menutup pop-over pilihan area.
   */
  const handleSelectArea = (areaId: FocusableOfficeAreaId): void => {
    onFocusArea(areaId);
    onCloseAreaMenu();
  };

  /**
   * Mengaktifkan atau keluar dari mode layar penuh browser menggunakan Fullscreen API secara aman.
   */
  const handleToggleFullscreen = async (): Promise<void> => {
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
      } else {
        await document.documentElement.requestFullscreen();
      }
    } catch {
      setIsFullscreen(Boolean(document.fullscreenElement));
    }
  };

  return (
    <div ref={menuRef} className="relative flex flex-wrap items-center justify-end gap-2">
      {isAreaMenuOpen && (
        <section
          id={areaMenuId}
          aria-label={t.floating.viewport.areaMenuAriaLabel}
          className="absolute bottom-full right-0 z-20 mb-2 w-[min(16rem,calc(100vw-5.5rem))] rounded-xl border border-dark_teal-900 bg-mint_cream-900/95 p-3 shadow-lg backdrop-blur-md dark:border-dark_teal-400 dark:bg-dark_teal-200/95"
        >
          <div className="mb-2 flex items-center justify-between gap-2 border-b border-dark_teal-900 pb-1.5 dark:border-dark_teal-400">
            <span className="text-xs font-semibold text-dark_teal-100 dark:text-mint_cream-500">
              {t.floating.viewport.areaMenuTitle}
            </span>
            <button
              type="button"
              onClick={onCloseAreaMenu}
              aria-label={t.floating.viewport.closeAreaMenuAriaLabel}
              className="inline-flex min-h-[2.75rem] min-w-[2.75rem] items-center justify-center rounded-lg text-dark_teal-500 transition-colors hover:bg-strong_cyan-900 hover:text-dark_teal-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-strong_cyan-500 dark:text-dark_teal-800 dark:hover:bg-dark_teal-300 dark:hover:text-mint_cream-500"
            >
              <FontAwesomeIcon icon={DASHBOARD_ICONS.close} className="h-3 w-3" />
            </button>
          </div>
          <div className="flex flex-col gap-1">
            {officeAreas.map((option) => (
              <button
                key={option.areaId}
                type="button"
                onClick={() => handleSelectArea(option.areaId)}
                className="flex min-h-[2.75rem] items-center justify-between rounded-lg px-2.5 py-2 text-left text-xs text-dark_teal-500 transition-colors hover:bg-strong_cyan-900 hover:text-dark_teal-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-strong_cyan-500 dark:text-dark_teal-800 dark:hover:bg-dark_teal-300 dark:hover:text-mint_cream-500"
              >
                <span>{option.label}</span>
                <FontAwesomeIcon icon={DASHBOARD_ICONS.chevronRight} className="h-3 w-3" />
              </button>
            ))}
          </div>
        </section>
      )}

      <div
        role="group"
        aria-label={t.floating.viewport.controlsAriaLabel}
        className="flex items-center gap-1 rounded-xl border border-dark_teal-900 bg-mint_cream-900/90 p-1 shadow-sm backdrop-blur-md dark:border-dark_teal-400 dark:bg-dark_teal-200/90"
      >
        <button
          type="button"
          onClick={() => {
            onCloseAreaMenu();
            onResetView();
          }}
          aria-label={t.floating.viewport.resetViewAriaLabel}
          title={t.floating.viewport.resetViewTitle}
          className="inline-flex min-h-[2.75rem] min-w-[2.75rem] items-center justify-center rounded-lg text-dark_teal-500 transition-colors hover:bg-strong_cyan-900 hover:text-dark_teal-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-strong_cyan-500 dark:text-dark_teal-800 dark:hover:bg-dark_teal-300 dark:hover:text-mint_cream-500"
        >
          <FontAwesomeIcon icon={DASHBOARD_ICONS.resetCamera} className="h-4 w-4" />
        </button>

        <button
          type="button"
          onClick={onZoomIn}
          aria-label={t.floating.viewport.zoomInAriaLabel}
          title={t.floating.viewport.zoomInTitle}
          className="inline-flex min-h-[2.75rem] min-w-[2.75rem] items-center justify-center rounded-lg text-dark_teal-500 transition-colors hover:bg-strong_cyan-900 hover:text-dark_teal-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-strong_cyan-500 dark:text-dark_teal-800 dark:hover:bg-dark_teal-300 dark:hover:text-mint_cream-500"
        >
          <FontAwesomeIcon icon={DASHBOARD_ICONS.zoomIn} className="h-4 w-4" />
        </button>

        <button
          type="button"
          onClick={onZoomOut}
          aria-label={t.floating.viewport.zoomOutAriaLabel}
          title={t.floating.viewport.zoomOutTitle}
          className="inline-flex min-h-[2.75rem] min-w-[2.75rem] items-center justify-center rounded-lg text-dark_teal-500 transition-colors hover:bg-strong_cyan-900 hover:text-dark_teal-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-strong_cyan-500 dark:text-dark_teal-800 dark:hover:bg-dark_teal-300 dark:hover:text-mint_cream-500"
        >
          <FontAwesomeIcon icon={DASHBOARD_ICONS.zoomOut} className="h-4 w-4" />
        </button>

        <button
          ref={areaTriggerRef}
          type="button"
          onClick={onToggleAreaMenu}
          aria-expanded={isAreaMenuOpen}
          aria-controls={areaMenuId}
          aria-label={t.floating.viewport.focusAreaAriaLabel}
          title={t.floating.viewport.focusAreaTitle}
          className={`inline-flex min-h-[2.75rem] min-w-[2.75rem] items-center justify-center rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-strong_cyan-500 ${
            isAreaMenuOpen
              ? "bg-dark_teal-500 text-mint_cream-900 dark:bg-strong_cyan-500 dark:text-dark_teal-100"
              : "text-dark_teal-500 hover:bg-strong_cyan-900 hover:text-dark_teal-100 dark:text-dark_teal-800 dark:hover:bg-dark_teal-300 dark:hover:text-mint_cream-500"
          }`}
        >
          <FontAwesomeIcon icon={DASHBOARD_ICONS.focusArea} className="h-4 w-4" />
        </button>

        <button
          type="button"
          onClick={() => void handleToggleFullscreen()}
          aria-pressed={isFullscreen}
          aria-label={
            isFullscreen ? t.floating.viewport.fullscreenExit : t.floating.viewport.fullscreenEnter
          }
          title={
            isFullscreen ? t.floating.viewport.fullscreenExit : t.floating.viewport.fullscreenEnter
          }
          className={`inline-flex min-h-[2.75rem] min-w-[2.75rem] items-center justify-center rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-strong_cyan-500 ${
            isFullscreen
              ? "bg-dark_teal-500 text-mint_cream-900 dark:bg-strong_cyan-500 dark:text-dark_teal-100"
              : "text-dark_teal-500 hover:bg-strong_cyan-900 hover:text-dark_teal-100 dark:text-dark_teal-800 dark:hover:bg-dark_teal-300 dark:hover:text-mint_cream-500"
          }`}
        >
          <FontAwesomeIcon
            icon={isFullscreen ? DASHBOARD_ICONS.fullscreenExit : DASHBOARD_ICONS.fullscreenEnter}
            className="h-4 w-4"
          />
        </button>
      </div>

      <LocaleToggle compact />
      <ThemeToggle compact />
    </div>
  );
}
