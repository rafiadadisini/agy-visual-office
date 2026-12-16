"use client";

import type { ReactNode } from "react";
import { useEffect, useId, useRef, useState } from "react";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { useLocale } from "@/components/LocaleProvider";
import { formatTemplate, type DocCodeBlock } from "@/lib/i18n";
import { DASHBOARD_ICONS } from "@/lib/icons";

const COPY_FEEDBACK_MS = 1800;

type CopyStatus = "idle" | "copied" | "failed";

/**
 * Merender blok contoh perintah atau kode dokumentasi lengkap dengan tombol salin dan status aksesibel.
 */
export function DocsCodeBlock({
  block,
}: Readonly<{
  block: DocCodeBlock;
}>): ReactNode {
  const { t } = useLocale();
  const codeId = useId();
  const [copyStatus, setCopyStatus] = useState<CopyStatus>("idle");
  const timerRef = useRef<number | null>(null);
  const isMountedRef = useRef(true);

  // Membersihkan timer umpan balik salin saat komponen dibongkar.
  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    };
  }, []);

  /**
   * Menyalin isi blok kode ke clipboard pengguna dan menampilkan status keberhasilan atau kegagalan sementara.
   */
  const handleCopy = async (): Promise<void> => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }

    try {
      if (typeof navigator === "undefined" || !navigator.clipboard) {
        throw new Error("Clipboard unavailable");
      }
      await navigator.clipboard.writeText(block.code);
      if (isMountedRef.current) {
        setCopyStatus("copied");
      }
    } catch {
      if (isMountedRef.current) {
        setCopyStatus("failed");
      }
    }

    timerRef.current = window.setTimeout(() => {
      if (isMountedRef.current) {
        setCopyStatus("idle");
        timerRef.current = null;
      }
    }, COPY_FEEDBACK_MS);
  };

  const statusText =
    copyStatus === "copied"
      ? t.common.actions.copied
      : copyStatus === "failed"
        ? t.docs.copyFailed
        : "";
  const copyAriaLabel = formatTemplate(t.docs.copyCodeAriaTemplate, {
    title: block.title ?? block.language,
  });

  return (
    <div className="overflow-hidden rounded-xl border border-dark_teal-900 bg-mint_cream-800/80 dark:border-dark_teal-400 dark:bg-dark_teal-300/70">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-dark_teal-900 bg-mint_cream-900/80 px-3.5 py-2 dark:border-dark_teal-400 dark:bg-dark_teal-200/80">
        <div className="flex min-w-0 items-center gap-2">
          <span className="inline-flex shrink-0 items-center rounded-md border border-strong_cyan-400/50 bg-strong_cyan-900 px-2 py-0.5 font-mono text-[0.7rem] font-semibold uppercase text-dark_teal-200 dark:border-strong_cyan-500/40 dark:bg-strong_cyan-100/30 dark:text-strong_cyan-500">
            {block.language}
          </span>
          {block.title && (
            <span className="truncate text-xs font-medium text-dark_teal-300 dark:text-dark_teal-900">
              {block.title}
            </span>
          )}
        </div>

        <div className="flex items-center gap-2">
          <span
            role="status"
            aria-live="polite"
            className={`text-xs font-medium transition-opacity duration-150 ${
              copyStatus === "idle"
                ? "opacity-0"
                : copyStatus === "copied"
                  ? "opacity-100 text-strong_cyan-200 dark:text-strong_cyan-500"
                  : "opacity-100 text-grapefruit_pink-200 dark:text-grapefruit_pink-500"
            }`}
          >
            {statusText}
          </span>
          <button
            type="button"
            onClick={() => void handleCopy()}
            aria-label={copyAriaLabel}
            className="inline-flex min-h-[2.75rem] min-w-[2.75rem] items-center justify-center gap-1.5 rounded-lg border border-dark_teal-900 bg-mint_cream-900 px-3 py-1.5 text-xs font-medium text-dark_teal-100 transition-colors hover:bg-strong_cyan-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-strong_cyan-500 dark:border-dark_teal-400 dark:bg-dark_teal-300 dark:text-mint_cream-500 dark:hover:bg-dark_teal-400"
          >
            <FontAwesomeIcon
              icon={copyStatus === "copied" ? DASHBOARD_ICONS.check : DASHBOARD_ICONS.copy}
              className="h-3.5 w-3.5 shrink-0"
            />
            <span>{copyStatus === "copied" ? t.common.actions.copied : t.common.actions.copy}</span>
          </button>
        </div>
      </div>

      <pre
        id={codeId}
        tabIndex={0}
        className="overflow-x-auto p-3.5 font-mono text-xs leading-relaxed text-dark_teal-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-strong_cyan-500 dark:text-mint_cream-600 sm:text-[0.8125rem]"
      >
        <code>{block.code}</code>
      </pre>
    </div>
  );
}
