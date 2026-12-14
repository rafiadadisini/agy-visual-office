"use client";

import type { ReactNode } from "react";
import { useEffect } from "react";
import "./globals.css";

const THEME_STORAGE_KEY = "newagy-dash-theme";

/**
 * Mendefinisikan properti batas error global Next.js beserta fungsi pemulihan reset.
 */
export interface GlobalErrorProps {
  error: Error & { digest?: string };
  reset: () => void;
}

/**
 * Menyelaraskan class tema gelap pada dokumen root secara mandiri tanpa bergantung pada ThemeProvider.
 */
function syncFallbackDocumentTheme(): void {
  try {
    const stored = window.localStorage.getItem(THEME_STORAGE_KEY);
    const isDark =
      stored === "dark" ||
      (stored !== "light" &&
        typeof window.matchMedia === "function" &&
        window.matchMedia("(prefers-color-scheme: dark)").matches);
    document.documentElement.classList.toggle("dark", isDark);
    document.documentElement.style.colorScheme = isDark ? "dark" : "light";
  } catch {
    // Mengabaikan kegagalan pembacaan penyimpanan lokal saat mode error fatal aktif.
  }
}

/**
 * Merender kerangka HTML mandiri saat terjadi error fatal pada root layout tanpa bergantung pada ThemeProvider.
 */
export default function GlobalError({ error, reset }: Readonly<GlobalErrorProps>): ReactNode {
  // Mencatat kesalahan fatal aplikasi ke konsol browser dan menyelaraskan tema dokumen secara mandiri.
  useEffect(() => {
    syncFallbackDocumentTheme();
    console.error("Terjadi kesalahan fatal pada root aplikasi dashboard:", error);
  }, [error]);

  // Memuat ulang seluruh halaman browser untuk memulihkan aplikasi dari kegagalan root layout.
  const handleFullReload = (): void => {
    window.location.reload();
  };

  return (
    <html lang="id" suppressHydrationWarning>
      <body className="flex min-h-dvh items-center justify-center bg-mint_cream-500 p-6 text-dark_teal-100 antialiased dark:bg-dark_teal-100 dark:text-mint_cream-500">
        <main className="w-full max-w-md">
          <section
            role="alert"
            aria-labelledby="global-error-title"
            className="w-full rounded-2xl border border-grapefruit_pink-500/50 bg-mint_cream-900/95 p-6 shadow-xl dark:border-grapefruit_pink-500/50 dark:bg-dark_teal-200/95"
          >
            <h1
              id="global-error-title"
              className="text-lg font-semibold text-grapefruit_pink-200 dark:text-grapefruit_pink-500"
            >
              Aplikasi Mengalami Gangguan Fatal
            </h1>
            <p className="mt-2 text-sm leading-relaxed text-dark_teal-400 dark:text-dark_teal-800">
              Terjadi kesalahan tak terduga pada kerangka utama aplikasi. Silakan pulihkan
              tampilan atau muat ulang halaman secara penuh.
            </p>
            {error.digest && (
              <p className="mt-3 rounded-lg border border-dark_teal-900 bg-mint_cream-800 px-3 py-1.5 font-mono text-xs text-dark_teal-400 dark:border-dark_teal-400 dark:bg-dark_teal-300 dark:text-dark_teal-800">
                Kode Referensi: {error.digest}
              </p>
            )}
            <div className="mt-5 flex flex-wrap justify-end gap-3">
              <button
                type="button"
                onClick={reset}
                className="inline-flex min-h-[2.75rem] items-center justify-center rounded-xl border border-dark_teal-900 bg-mint_cream-800 px-4 py-2 text-sm font-medium text-dark_teal-100 transition-colors hover:bg-strong_cyan-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-strong_cyan-500 dark:border-dark_teal-400 dark:bg-dark_teal-300 dark:text-mint_cream-500 dark:hover:bg-dark_teal-400"
              >
                Coba Pulihkan
              </button>
              <button
                type="button"
                onClick={handleFullReload}
                className="inline-flex min-h-[2.75rem] items-center justify-center rounded-xl border border-dark_teal-500 bg-dark_teal-500 px-4 py-2 text-sm font-medium text-mint_cream-900 transition-colors hover:bg-dark_teal-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-strong_cyan-500 dark:border-strong_cyan-500 dark:bg-strong_cyan-500 dark:text-dark_teal-100 dark:hover:bg-strong_cyan-400"
              >
                Muat Ulang Penuh
              </button>
            </div>
          </section>
        </main>
      </body>
    </html>
  );
}
