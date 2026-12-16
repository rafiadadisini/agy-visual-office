"use client";

import type { ReactNode } from "react";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { useLocale } from "@/components/LocaleProvider";
import { LocaleToggle } from "@/components/LocaleToggle";
import { Sidebar } from "@/components/Sidebar";
import { ThemeToggle } from "@/components/ThemeToggle";
import type { I18nDictionary } from "@/lib/i18n";
import { DASHBOARD_ICONS } from "@/lib/icons";

/**
 * Mendefinisikan pengenal halaman untuk resolusi judul dan subjudul reaktif dari kamus i18n.
 */
export type SubPageKey = "history" | "logs" | "progress" | "tokenUsage" | "docs";

/**
 * Mengambil pasangan judul dan subjudul sub-halaman dari kamus i18n dengan fallback properti manual.
 */
function resolveSubPageMeta(
  t: I18nDictionary,
  pageKey?: SubPageKey,
  fallbackTitle = "",
  fallbackSubtitle = "",
): { title: string; subtitle: string } {
  const pageMap: Record<SubPageKey, { title: string; subtitle: string }> = {
    history: t.history.page,
    logs: t.monitoring.pages.logs,
    progress: t.monitoring.pages.progress,
    tokenUsage: t.monitoring.pages.tokenUsage,
    docs: t.docs.page,
  };
  return pageKey ? pageMap[pageKey] : { title: fallbackTitle, subtitle: fallbackSubtitle };
}

/**
 * Merender kerangka tata letak sub-halaman dengan Sidebar penuh, header sticky, tombol kembali ke 3D, pengalih bahasa, dan pengalih tema.
 */
export function SubPageShell({
  pageKey,
  title,
  subtitle,
  children,
}: Readonly<{
  pageKey?: SubPageKey;
  title?: string;
  subtitle?: string;
  children: ReactNode;
}>): ReactNode {
  const { t } = useLocale();
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  const resolvedMeta = resolveSubPageMeta(t, pageKey, title, subtitle);

  /**
   * Membuka drawer navigasi sub-halaman pada tampilan layar kecil.
   */
  const handleOpenDrawer = useCallback((): void => {
    setIsDrawerOpen(true);
  }, []);

  /**
   * Menutup drawer navigasi sub-halaman.
   */
  const handleCloseDrawer = useCallback((): void => {
    setIsDrawerOpen(false);
  }, []);

  // Menutup drawer navigasi secara otomatis saat lebar layar memasuki mode desktop (>= 1024px).
  useEffect(() => {
    const mediaQuery = window.matchMedia("(min-width: 1024px)");
    const handleViewportChange = (): void => {
      if (mediaQuery.matches) {
        setIsDrawerOpen(false);
      }
    };

    handleViewportChange();
    mediaQuery.addEventListener("change", handleViewportChange);
    return () => mediaQuery.removeEventListener("change", handleViewportChange);
  }, []);

  return (
    <div className="flex min-h-dvh w-full bg-mint_cream-500 text-dark_teal-100 dark:bg-dark_teal-100 dark:text-mint_cream-500">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:inline-flex focus:min-h-[2.75rem] focus:items-center focus:rounded-xl focus:border focus:border-dark_teal-500 focus:bg-mint_cream-900 focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-dark_teal-100 focus:shadow-lg focus:outline-none focus:ring-2 focus:ring-strong_cyan-500 dark:focus:border-strong_cyan-500 dark:focus:bg-dark_teal-200 dark:focus:text-mint_cream-500"
      >
        {t.common.actions.skipToMain}
      </a>
      <Sidebar mode="persistent" />
      <Sidebar
        mode="drawer"
        hideOnDesktop
        isOpen={isDrawerOpen}
        onClose={handleCloseDrawer}
      />

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex min-h-[3.75rem] flex-wrap items-center justify-between gap-3 border-b border-dark_teal-900 bg-mint_cream-900/90 px-4 py-3 backdrop-blur-md dark:border-dark_teal-400 dark:bg-dark_teal-200/90 sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={handleOpenDrawer}
              aria-label={t.nav.openMenuAriaLabel}
              aria-expanded={isDrawerOpen}
              aria-controls="main-sidebar"
              className="inline-flex min-h-[2.75rem] min-w-[2.75rem] items-center justify-center rounded-xl border border-dark_teal-900 bg-mint_cream-800 text-dark_teal-100 transition-colors duration-150 hover:bg-strong_cyan-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-strong_cyan-500 dark:border-dark_teal-400 dark:bg-dark_teal-300 dark:text-mint_cream-500 dark:hover:bg-dark_teal-400 lg:hidden"
            >
              <FontAwesomeIcon icon={DASHBOARD_ICONS.menu} className="h-4 w-4" />
            </button>
            <div className="min-w-0">
              <h1 className="truncate text-lg font-semibold text-dark_teal-100 dark:text-mint_cream-500 sm:text-xl">
                {resolvedMeta.title}
              </h1>
              <p className="truncate text-xs text-dark_teal-500 dark:text-dark_teal-800 sm:text-sm">
                {resolvedMeta.subtitle}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <Link
              href="/"
              aria-label={t.common.actions.backToHome3d}
              className="inline-flex min-h-[2.75rem] items-center gap-2 rounded-xl bg-dark_teal-500 px-3.5 py-2 text-xs font-semibold text-mint_cream-900 transition-colors duration-150 hover:bg-dark_teal-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-strong_cyan-500 dark:bg-strong_cyan-500 dark:text-dark_teal-100 dark:hover:bg-strong_cyan-600 sm:text-sm"
            >
              <FontAwesomeIcon icon={DASHBOARD_ICONS.back} className="h-3.5 w-3.5" />
              <FontAwesomeIcon icon={DASHBOARD_ICONS.scene3d} className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">{t.common.actions.backToHome3d}</span>
              <span className="sm:hidden">{t.common.actions.backShort3d}</span>
            </Link>
            <LocaleToggle compact />
            <ThemeToggle compact />
          </div>
        </header>

        <main
          id="main-content"
          tabIndex={-1}
          className="mx-auto flex w-full max-w-[110rem] flex-1 flex-col gap-6 p-4 focus:outline-none sm:p-6 lg:p-8"
        >
          {children}
        </main>
      </div>
    </div>
  );
}
