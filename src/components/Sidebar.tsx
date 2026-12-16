"use client";

import type { ReactNode } from "react";
import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { useLocale } from "@/components/LocaleProvider";
import { LocaleToggle } from "@/components/LocaleToggle";
import { useDialogFocusTrap } from "@/components/useDialogFocusTrap";
import { DASHBOARD_ICONS } from "@/lib/icons";
import {
  getDocsNavItem,
  getHistoryNavItem,
  getHomeNavItem,
  getMonitoringNavGroup,
  type NavItem,
} from "@/lib/navigation";

/**
 * Merender satu link navigasi Sidebar dengan penanda rute aktif dan aksesibilitas lengkap.
 */
function SidebarNavLink({
  item,
  isActive,
  isNested = false,
  onNavigate,
}: Readonly<{
  item: NavItem;
  isActive: boolean;
  isNested?: boolean;
  onNavigate?: () => void;
}>): ReactNode {
  const activeStyle =
    "bg-dark_teal-500 text-mint_cream-900 font-semibold dark:bg-strong_cyan-500 dark:text-dark_teal-100";
  const idleStyle =
    "text-dark_teal-500 hover:bg-strong_cyan-900 hover:text-dark_teal-100 dark:text-dark_teal-800 dark:hover:bg-dark_teal-300 dark:hover:text-mint_cream-500";

  return (
    <Link
      href={item.href}
      onClick={onNavigate}
      aria-current={isActive ? "page" : undefined}
      className={`flex min-h-[2.75rem] items-center gap-3 rounded-lg px-3 py-2 text-sm transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-strong_cyan-500 ${
        isNested ? "pl-9" : ""
      } ${isActive ? activeStyle : idleStyle}`}
    >
      <FontAwesomeIcon icon={item.icon} className="h-4 w-4 shrink-0" />
      <span className="truncate">{item.label}</span>
    </Link>
  );
}

/**
 * Merender isi daftar menu navigasi Sidebar lengkap tanpa item Setting dan Footer.
 */
function SidebarContent({
  pathname,
  showCloseButton,
  authEnabled,
  isLoggingOut,
  onLogout,
  onClose,
}: Readonly<{
  pathname: string;
  showCloseButton: boolean;
  authEnabled: boolean;
  isLoggingOut: boolean;
  onLogout: () => void;
  onClose?: () => void;
}>): ReactNode {
  const { t } = useLocale();
  const monitoringGroupId = useId();
  const homeNavItem = useMemo(() => getHomeNavItem(t), [t]);
  const monitoringNavGroup = useMemo(() => getMonitoringNavGroup(t), [t]);
  const historyNavItem = useMemo(() => getHistoryNavItem(t), [t]);
  const docsNavItem = useMemo(() => getDocsNavItem(t), [t]);

  return (
    <div className="flex h-full flex-col overflow-y-auto px-4 py-5 pb-6">
      <div className="mb-6 flex items-center justify-between gap-3 border-b border-dark_teal-900 pb-4 dark:border-dark_teal-400">
        <Link
          href="/"
          onClick={onClose}
          className="flex items-center gap-2.5 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-strong_cyan-500"
        >
          <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-dark_teal-500 text-mint_cream-900 dark:bg-strong_cyan-500 dark:text-dark_teal-100">
            <FontAwesomeIcon icon={DASHBOARD_ICONS.scene3d} className="h-4 w-4" />
          </span>
          <span className="text-base font-semibold tracking-tight text-dark_teal-100 dark:text-mint_cream-500">
            {t.common.appName}
          </span>
        </Link>
        {showCloseButton && onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label={t.nav.closeMenuAriaLabel}
            className="inline-flex min-h-[2.75rem] min-w-[2.75rem] items-center justify-center rounded-lg border border-dark_teal-900 text-dark_teal-500 transition-colors duration-150 hover:bg-strong_cyan-900 hover:text-dark_teal-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-strong_cyan-500 dark:border-dark_teal-400 dark:text-dark_teal-800 dark:hover:bg-dark_teal-300 dark:hover:text-mint_cream-500"
          >
            <FontAwesomeIcon icon={DASHBOARD_ICONS.close} className="h-4 w-4" />
          </button>
        )}
      </div>

      <nav aria-label={t.nav.mainNavAriaLabel} className="flex flex-col gap-1.5">
        <SidebarNavLink
          item={homeNavItem}
          isActive={pathname === homeNavItem.href}
          onNavigate={onClose}
        />

        <div
          role="group"
          aria-labelledby={monitoringGroupId}
          className="mt-3 flex flex-col gap-1"
        >
          <div
            id={monitoringGroupId}
            className="flex items-center gap-2.5 px-3 py-1.5 text-xs font-semibold uppercase tracking-wider text-dark_teal-400 dark:text-dark_teal-700"
          >
            <FontAwesomeIcon icon={monitoringNavGroup.icon} className="h-3.5 w-3.5" />
            <span>{monitoringNavGroup.label}</span>
          </div>
          {monitoringNavGroup.children.map((subItem) => (
            <SidebarNavLink
              key={subItem.href}
              item={subItem}
              isActive={pathname === subItem.href}
              isNested
              onNavigate={onClose}
            />
          ))}
        </div>

        <div className="mt-3 flex flex-col gap-1.5">
          <SidebarNavLink
            item={historyNavItem}
            isActive={pathname === historyNavItem.href}
            onNavigate={onClose}
          />
          <SidebarNavLink
            item={docsNavItem}
            isActive={pathname === docsNavItem.href || pathname.startsWith(`${docsNavItem.href}/`)}
            onNavigate={onClose}
          />
        </div>
      </nav>

      <div className="mt-auto flex flex-col gap-3 border-t border-dark_teal-900 pt-4 dark:border-dark_teal-400">
        <div className="flex items-center justify-between gap-2">
          <LocaleToggle />
        </div>
        {authEnabled && (
          <button
            type="button"
            disabled={isLoggingOut}
            onClick={onLogout}
            className="flex min-h-[2.75rem] w-full items-center gap-3 rounded-lg border border-grapefruit_pink-500/40 bg-grapefruit_pink-900/40 px-3 py-2 text-sm font-semibold text-grapefruit_pink-200 transition-colors duration-150 hover:bg-grapefruit_pink-900/75 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-strong_cyan-500 disabled:cursor-not-allowed disabled:opacity-60 dark:border-grapefruit_pink-500/40 dark:bg-grapefruit_pink-100/30 dark:text-grapefruit_pink-500 dark:hover:bg-grapefruit_pink-100/50"
          >
            <FontAwesomeIcon icon={DASHBOARD_ICONS.logout} className="h-4 w-4 shrink-0" />
            <span>{isLoggingOut ? t.nav.loggingOut : t.nav.logout}</span>
          </button>
        )}
      </div>
    </div>
  );
}

/**
 * Merender panel Sidebar penuh dalam mode drawer overlay atau panel samping tetap di desktop.
 */
export function Sidebar({
  mode,
  isOpen = false,
  onClose,
  hideOnDesktop = false,
  zIndexClass = "z-40",
}: Readonly<{
  mode: "drawer" | "persistent";
  isOpen?: boolean;
  onClose?: () => void;
  hideOnDesktop?: boolean;
  zIndexClass?: string;
}>): ReactNode {
  const { t } = useLocale();
  const pathname = usePathname();
  const router = useRouter();
  const dialogRef = useRef<HTMLElement | null>(null);
  const [authEnabled, setAuthEnabled] = useState(false);
  const [isLoggingOut, setIsLoggingOut] = useState(false);

  useDialogFocusTrap(mode === "drawer" && isOpen, dialogRef, onClose);

  // Memeriksa status autentikasi aktif dari server agar tombol Logout hanya tampil saat authEnabled bernilai true.
  useEffect(() => {
    if (mode === "drawer" && !isOpen) {
      return;
    }

    const controller = new AbortController();
    let isActive = true;

    const loadSessionStatus = async (): Promise<void> => {
      try {
        const response = await fetch("/api/auth/session", {
          cache: "no-store",
          signal: controller.signal,
        });
        if (!response.ok || !isActive) {
          return;
        }
        const payload = (await response.json()) as { authEnabled?: boolean };
        if (isActive) {
          setAuthEnabled(payload.authEnabled === true);
        }
      } catch {
        // Mengabaikan kegagalan jaringan atau pembatalan permintaan pemeriksaan sesi.
      }
    };

    void loadSessionStatus();

    return () => {
      isActive = false;
      controller.abort();
    };
  }, [mode, isOpen]);

  /**
   * Mengakhiri sesi autentikasi pengguna, menutup drawer bila terbuka, dan mengarahkan ke halaman login.
   */
  const handleLogout = useCallback(async (): Promise<void> => {
    if (isLoggingOut) {
      return;
    }
    setIsLoggingOut(true);
    try {
      await fetch("/api/auth/logout", {
        method: "POST",
        cache: "no-store",
      });
    } catch {
      // Tetap mengarahkan pengguna ke halaman login meskipun koneksi logout terputus.
    } finally {
      onClose?.();
      router.replace("/login");
      router.refresh();
      setIsLoggingOut(false);
    }
  }, [isLoggingOut, onClose, router]);

  if (mode === "persistent") {
    return (
      <aside
        aria-label={t.nav.sidebarAriaLabel}
        className="hidden min-h-dvh w-[17.5rem] shrink-0 border-r border-dark_teal-900 bg-mint_cream-900/90 backdrop-blur-md dark:border-dark_teal-400 dark:bg-dark_teal-200/90 lg:block xl:w-[19rem]"
      >
        <SidebarContent
          pathname={pathname}
          showCloseButton={false}
          authEnabled={authEnabled}
          isLoggingOut={isLoggingOut}
          onLogout={() => void handleLogout()}
        />
      </aside>
    );
  }

  if (!isOpen) {
    return null;
  }

  return (
    <div className={`fixed inset-0 ${zIndexClass} flex ${hideOnDesktop ? "lg:hidden" : ""}`}>
      <button
        type="button"
        tabIndex={-1}
        aria-label={t.nav.closeBackdropAriaLabel}
        onClick={onClose}
        className="fixed inset-0 bg-dark_teal-100/40 backdrop-blur-[0.125rem] transition-opacity"
      />
      <aside
        ref={dialogRef}
        id="main-sidebar"
        role="dialog"
        aria-modal="true"
        aria-label={t.nav.sidebarAriaLabel}
        tabIndex={-1}
        className="relative z-10 h-dvh w-[min(19.5rem,85vw)] border-r border-dark_teal-900 bg-mint_cream-900 shadow-lg focus:outline-none dark:border-dark_teal-400 dark:bg-dark_teal-200"
      >
        <SidebarContent
          pathname={pathname}
          showCloseButton
          authEnabled={authEnabled}
          isLoggingOut={isLoggingOut}
          onLogout={() => void handleLogout()}
          onClose={onClose}
        />
      </aside>
    </div>
  );
}
