"use client";

import type { ReactNode } from "react";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { useLocale } from "@/components/LocaleProvider";
import { DASHBOARD_ICONS } from "@/lib/icons";

/**
 * Merender tombol floating sudut kiri atas untuk membuka atau menutup Sidebar navigasi utama.
 */
export function SidebarTrigger({
  isOpen,
  onToggle,
}: Readonly<{
  isOpen: boolean;
  onToggle: () => void;
}>): ReactNode {
  const { t } = useLocale();

  return (
    <button
      type="button"
      onClick={onToggle}
      aria-label={isOpen ? t.nav.closeMenuAriaLabel : t.nav.openMenuAriaLabel}
      aria-expanded={isOpen}
      aria-controls="main-sidebar"
      className="inline-flex min-h-[2.75rem] min-w-[2.75rem] items-center justify-center rounded-xl border border-dark_teal-900 bg-mint_cream-900/90 p-2.5 text-dark_teal-100 shadow-sm backdrop-blur-md transition-colors duration-150 hover:bg-strong_cyan-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-strong_cyan-500 dark:border-dark_teal-400 dark:bg-dark_teal-200/90 dark:text-mint_cream-500 dark:hover:bg-dark_teal-300"
    >
      <FontAwesomeIcon
        icon={isOpen ? DASHBOARD_ICONS.close : DASHBOARD_ICONS.menu}
        className="h-4 w-4"
      />
    </button>
  );
}
