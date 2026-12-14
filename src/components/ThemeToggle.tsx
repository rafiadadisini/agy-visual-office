"use client";

import type { ReactNode } from "react";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { useTheme } from "@/components/ThemeProvider";
import { DASHBOARD_ICONS } from "@/lib/icons";

/**
 * Merender tombol pengalih tema Light Mode dan Dark Mode menggunakan ikon Font Awesome.
 */
export function ThemeToggle({
  compact = false,
}: Readonly<{
  compact?: boolean;
}>): ReactNode {
  const { theme, toggleTheme } = useTheme();
  const isDark = theme === "dark";

  return (
    <button
      type="button"
      onClick={toggleTheme}
      suppressHydrationWarning
      aria-label={isDark ? "Aktifkan Light Mode" : "Aktifkan Dark Mode"}
      title={isDark ? "Beralih ke Light Mode" : "Beralih ke Dark Mode"}
      className="inline-flex min-h-[2.75rem] min-w-[2.75rem] items-center justify-center gap-2 rounded-xl border border-dark_teal-900 bg-mint_cream-900/90 px-3 py-2 text-sm font-medium text-dark_teal-100 backdrop-blur-md transition-colors duration-150 hover:bg-strong_cyan-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-strong_cyan-500 dark:border-dark_teal-400 dark:bg-dark_teal-200/90 dark:text-mint_cream-500 dark:hover:bg-dark_teal-300"
    >
      <FontAwesomeIcon
        suppressHydrationWarning
        icon={isDark ? DASHBOARD_ICONS.lightMode : DASHBOARD_ICONS.darkMode}
        className="h-4 w-4 text-strong_cyan-200 dark:text-royal_gold-500"
      />
      {!compact && (
        <span suppressHydrationWarning className="hidden sm:inline">
          {isDark ? "Light" : "Dark"}
        </span>
      )}
    </button>
  );
}
