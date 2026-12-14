"use client";

import type { ReactNode } from "react";
import { useId, useRef } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { useDialogFocusTrap } from "@/components/useDialogFocusTrap";
import { DASHBOARD_ICONS } from "@/lib/icons";
import {
  HISTORY_NAV_ITEM,
  HOME_NAV_ITEM,
  MONITORING_NAV_GROUP,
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
  onClose,
}: Readonly<{
  pathname: string;
  showCloseButton: boolean;
  onClose?: () => void;
}>): ReactNode {
  const monitoringGroupId = useId();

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
            Newagy Dash
          </span>
        </Link>
        {showCloseButton && onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup menu navigasi"
            className="inline-flex min-h-[2.75rem] min-w-[2.75rem] items-center justify-center rounded-lg border border-dark_teal-900 text-dark_teal-500 transition-colors duration-150 hover:bg-strong_cyan-900 hover:text-dark_teal-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-strong_cyan-500 dark:border-dark_teal-400 dark:text-dark_teal-800 dark:hover:bg-dark_teal-300 dark:hover:text-mint_cream-500"
          >
            <FontAwesomeIcon icon={DASHBOARD_ICONS.close} className="h-4 w-4" />
          </button>
        )}
      </div>

      <nav aria-label="Navigasi utama dashboard" className="flex flex-col gap-1.5">
        <SidebarNavLink
          item={HOME_NAV_ITEM}
          isActive={pathname === HOME_NAV_ITEM.href}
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
            <FontAwesomeIcon icon={MONITORING_NAV_GROUP.icon} className="h-3.5 w-3.5" />
            <span>{MONITORING_NAV_GROUP.label}</span>
          </div>
          {MONITORING_NAV_GROUP.children.map((subItem) => (
            <SidebarNavLink
              key={subItem.href}
              item={subItem}
              isActive={pathname === subItem.href}
              isNested
              onNavigate={onClose}
            />
          ))}
        </div>

        <div className="mt-3">
          <SidebarNavLink
            item={HISTORY_NAV_ITEM}
            isActive={pathname === HISTORY_NAV_ITEM.href}
            onNavigate={onClose}
          />
        </div>
      </nav>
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
  const pathname = usePathname();
  const dialogRef = useRef<HTMLElement | null>(null);

  useDialogFocusTrap(mode === "drawer" && isOpen, dialogRef, onClose);

  if (mode === "persistent") {
    return (
      <aside
        aria-label="Sidebar navigasi"
        className="hidden min-h-dvh w-[17.5rem] shrink-0 border-r border-dark_teal-900 bg-mint_cream-900/90 backdrop-blur-md dark:border-dark_teal-400 dark:bg-dark_teal-200/90 lg:block xl:w-[19rem]"
      >
        <SidebarContent pathname={pathname} showCloseButton={false} />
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
        aria-label="Tutup latar belakang navigasi"
        onClick={onClose}
        className="fixed inset-0 bg-dark_teal-100/40 backdrop-blur-[0.125rem] transition-opacity"
      />
      <aside
        ref={dialogRef}
        id="main-sidebar"
        role="dialog"
        aria-modal="true"
        aria-label="Sidebar navigasi"
        tabIndex={-1}
        className="relative z-10 h-dvh w-[min(19.5rem,85vw)] border-r border-dark_teal-900 bg-mint_cream-900 shadow-lg focus:outline-none dark:border-dark_teal-400 dark:bg-dark_teal-200"
      >
        <SidebarContent pathname={pathname} showCloseButton onClose={onClose} />
      </aside>
    </div>
  );
}
