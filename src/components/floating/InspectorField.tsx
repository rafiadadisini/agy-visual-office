"use client";

import type { ReactNode } from "react";

/**
 * Mendefinisikan properti untuk satu kartu metadata faktual di dalam panel inspeksi.
 */
export interface InspectorFieldProps {
  label: string;
  value: string;
  mono?: boolean;
}

/**
 * Merender satu baris metadata faktual yang seragam di dalam panel inspeksi.
 */
export function InspectorField({
  label,
  value,
  mono = false,
}: Readonly<InspectorFieldProps>): ReactNode {
  return (
    <div className="flex flex-col gap-1 rounded-lg border border-dark_teal-900 bg-mint_cream-800 px-3 py-2 dark:border-dark_teal-400 dark:bg-dark_teal-300">
      <span className="text-[0.7rem] font-semibold uppercase tracking-wide text-dark_teal-500 dark:text-dark_teal-800">
        {label}
      </span>
      <p
        className={`break-words text-xs leading-relaxed text-dark_teal-100 dark:text-mint_cream-500 ${
          mono ? "font-mono" : ""
        }`}
      >
        {value}
      </p>
    </div>
  );
}
