"use client";

import type { ReactNode } from "react";
import { useId } from "react";
import type { DocTable } from "@/lib/i18n";

/**
 * Merender tabel referensi dokumentasi secara responsif dengan region gulir aksesibel dan semantik header kolom.
 */
export function DocsTable({
  table,
}: Readonly<{
  table: DocTable;
}>): ReactNode {
  const captionId = useId();

  return (
    <div
      tabIndex={0}
      role="region"
      aria-labelledby={captionId}
      className="overflow-x-auto rounded-xl border border-dark_teal-900 bg-mint_cream-800/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-strong_cyan-500 dark:border-dark_teal-400 dark:bg-dark_teal-300/50"
    >
      <table className="w-full min-w-[34rem] border-collapse text-left text-xs sm:text-sm">
        <caption
          id={captionId}
          className="border-b border-dark_teal-900 bg-mint_cream-900/70 px-3.5 py-2 text-left text-xs font-medium text-dark_teal-400 dark:border-dark_teal-400 dark:bg-dark_teal-200/70 dark:text-dark_teal-800"
        >
          {table.caption}
        </caption>
        <thead>
          <tr className="border-b border-dark_teal-900 bg-mint_cream-900/50 text-xs font-semibold text-dark_teal-200 dark:border-dark_teal-400 dark:bg-dark_teal-200/60 dark:text-mint_cream-600">
            {table.headers.map((header) => (
              <th key={header} scope="col" className="px-3.5 py-2.5">
                {header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-dark_teal-900/70 dark:divide-dark_teal-400/70">
          {table.rows.map((row, rowIndex) => (
            <tr
              key={`${row[0] ?? "row"}-${rowIndex}`}
              className="transition-colors hover:bg-strong_cyan-900/35 dark:hover:bg-dark_teal-300/70"
            >
              {row.map((cell, cellIndex) => (
                <td
                  key={`${rowIndex}-${cellIndex}`}
                  className={
                    cellIndex === 0
                      ? "whitespace-nowrap px-3.5 py-2.5 align-top font-mono text-xs font-semibold text-dark_teal-100 dark:text-strong_cyan-600"
                      : "px-3.5 py-2.5 align-top leading-relaxed text-dark_teal-300 dark:text-dark_teal-900"
                  }
                >
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
