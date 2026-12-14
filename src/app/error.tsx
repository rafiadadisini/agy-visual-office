"use client";

import type { ReactNode } from "react";
import { useEffect } from "react";

/**
 * Mendefinisikan properti batas error halaman Next.js beserta fungsi pemulihan reset.
 */
export interface RouteErrorProps {
  error: Error & { digest?: string };
  reset: () => void;
}

/**
 * Merender tampilan fallback error yang aman untuk segmen halaman aktif beserta tombol pemulihan ulang.
 */
export default function ErrorPage({ error, reset }: Readonly<RouteErrorProps>): ReactNode {
  // Mencatat detail kesalahan segmen halaman dashboard ke konsol browser setiap kali error berubah.
  useEffect(() => {
    console.error("Terjadi kesalahan pada segmen halaman dashboard:", error);
  }, [error]);

  return (
    <main className="flex min-h-dvh items-center justify-center bg-mint_cream-500 p-6 text-dark_teal-100 dark:bg-dark_teal-100 dark:text-mint_cream-500">
      <section
        role="alert"
        aria-labelledby="route-error-title"
        className="w-full max-w-md rounded-2xl border border-dark_teal-900 bg-mint_cream-900/95 p-6 shadow-lg dark:border-dark_teal-400 dark:bg-dark_teal-200/95"
      >
        <h1
          id="route-error-title"
          className="text-lg font-semibold text-dark_teal-100 dark:text-mint_cream-500"
        >
          Terjadi Gangguan Tampilan
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-dark_teal-400 dark:text-dark_teal-800">
          Sistem mengalami kesalahan tak terduga saat memuat halaman ini. Silakan muat ulang segmen
          tampilan untuk melanjutkan pemantauan.
        </p>
        {error.digest && (
          <p className="mt-3 rounded-lg border border-dark_teal-900 bg-mint_cream-800 px-3 py-1.5 font-mono text-xs text-dark_teal-400 dark:border-dark_teal-400 dark:bg-dark_teal-300 dark:text-dark_teal-800">
            Kode Referensi: {error.digest}
          </p>
        )}
        <div className="mt-5 flex justify-end">
          <button
            type="button"
            onClick={reset}
            className="inline-flex min-h-[2.75rem] items-center justify-center rounded-xl border border-dark_teal-500 bg-dark_teal-500 px-4 py-2 text-sm font-medium text-mint_cream-900 transition-colors hover:bg-dark_teal-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-strong_cyan-500 dark:border-strong_cyan-500 dark:bg-strong_cyan-500 dark:text-dark_teal-100 dark:hover:bg-strong_cyan-400"
          >
            Coba Lagi
          </button>
        </div>
      </section>
    </main>
  );
}
