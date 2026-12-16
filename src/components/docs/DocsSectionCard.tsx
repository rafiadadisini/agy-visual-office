"use client";

import type { ReactNode } from "react";
import { useId } from "react";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { useLocale } from "@/components/LocaleProvider";
import { DocsCodeBlock } from "@/components/docs/DocsCodeBlock";
import { DocsTable } from "@/components/docs/DocsTable";
import type { DocSectionCategory, DocTopicSection } from "@/lib/i18n";
import { DASHBOARD_ICONS } from "@/lib/icons";

const CATEGORY_PILL_CLASSES: Record<DocSectionCategory, string> = {
  overview:
    "border-strong_cyan-400/60 bg-strong_cyan-900 text-strong_cyan-200 dark:border-strong_cyan-500/40 dark:bg-strong_cyan-100/30 dark:text-strong_cyan-500",
  architecture:
    "border-dark_teal-600/50 bg-dark_teal-900/50 text-dark_teal-200 dark:border-dark_teal-500/50 dark:bg-dark_teal-300 dark:text-mint_cream-600",
  workflow:
    "border-grapefruit_pink-500/50 bg-grapefruit_pink-900/50 text-grapefruit_pink-200 dark:border-grapefruit_pink-500/40 dark:bg-grapefruit_pink-100/30 dark:text-grapefruit_pink-500",
  operations:
    "border-strong_cyan-500/50 bg-strong_cyan-900/70 text-dark_teal-100 dark:border-strong_cyan-500/40 dark:bg-dark_teal-300 dark:text-strong_cyan-600",
  reference:
    "border-dark_teal-700/50 bg-mint_cream-800 text-dark_teal-300 dark:border-dark_teal-400 dark:bg-dark_teal-300 dark:text-dark_teal-900",
};

/**
 * Merender satu kartu topik dokumentasi lengkap beserta daftar sub-bagian, tabel referensi, dan blok perintah.
 */
export function DocsSectionCard({
  topic,
}: Readonly<{
  topic: DocTopicSection;
}>): ReactNode {
  const { t } = useLocale();
  const headingId = useId();

  return (
    <section
      id={topic.id}
      tabIndex={-1}
      aria-labelledby={headingId}
      className="scroll-mt-24 flex flex-col gap-5 rounded-xl border border-dark_teal-900 bg-mint_cream-900/90 p-5 backdrop-blur-md focus:outline-none dark:border-dark_teal-400 dark:bg-dark_teal-200/90 sm:p-6"
    >
      <header className="flex flex-col gap-3 border-b border-dark_teal-900 pb-4 dark:border-dark_teal-400">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2
            id={headingId}
            className="text-lg font-semibold tracking-tight text-dark_teal-100 dark:text-mint_cream-500 sm:text-xl"
          >
            {topic.title}
          </h2>
          <span
            className={`inline-flex shrink-0 items-center rounded-lg border px-2.5 py-0.5 text-xs font-semibold ${CATEGORY_PILL_CLASSES[topic.category]}`}
          >
            {t.docs.sections[topic.category]}
          </span>
        </div>

        <p className="text-sm leading-relaxed text-dark_teal-300 dark:text-dark_teal-900">
          {topic.summary}
        </p>

        {topic.sourceFiles.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
            <span className="mr-1 inline-flex items-center gap-1.5 text-xs font-medium text-dark_teal-500 dark:text-dark_teal-800">
              <FontAwesomeIcon icon={DASHBOARD_ICONS.folder} className="h-3 w-3" />
              <span>{t.docs.sourceFilesLabel}:</span>
            </span>
            {topic.sourceFiles.map((filePath) => (
              <code
                key={filePath}
                className="rounded-md border border-dark_teal-900 bg-mint_cream-800 px-2 py-0.5 font-mono text-[0.7rem] text-dark_teal-200 dark:border-dark_teal-400 dark:bg-dark_teal-300 dark:text-mint_cream-600"
              >
                {filePath}
              </code>
            ))}
          </div>
        )}
      </header>

      <div className="flex flex-col gap-6">
        {topic.subsections.map((sub) => (
          <div
            key={sub.id}
            id={sub.id}
            tabIndex={-1}
            className="scroll-mt-24 flex flex-col gap-3 focus:outline-none"
          >
            <h3 className="text-base font-semibold text-dark_teal-100 dark:text-mint_cream-500">
              {sub.title}
            </h3>

            {sub.paragraphs?.map((paragraph, index) => (
              <p
                key={`${sub.id}-p-${index}`}
                className="text-sm leading-relaxed text-dark_teal-300 dark:text-dark_teal-900"
              >
                {paragraph}
              </p>
            ))}

            {sub.items && sub.items.length > 0 && (
              <ul className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
                {sub.items.map((item) => (
                  <li
                    key={item.label}
                    className="flex flex-col gap-1 rounded-xl border border-dark_teal-900 bg-mint_cream-800/70 p-3.5 dark:border-dark_teal-400 dark:bg-dark_teal-300/60"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-dark_teal-100 dark:text-mint_cream-500 sm:text-sm">
                        {item.label}
                      </span>
                      {item.badge && (
                        <span className="rounded-md border border-strong_cyan-400/50 bg-strong_cyan-900 px-2 py-0.5 font-mono text-[0.7rem] font-medium text-dark_teal-200 dark:border-strong_cyan-500/40 dark:bg-strong_cyan-100/30 dark:text-strong_cyan-500">
                          {item.badge}
                        </span>
                      )}
                    </div>
                    <p className="text-xs leading-relaxed text-dark_teal-400 dark:text-dark_teal-800 sm:text-sm">
                      {item.detail}
                    </p>
                  </li>
                ))}
              </ul>
            )}

            {sub.table && <DocsTable table={sub.table} />}

            {sub.codeBlocks && sub.codeBlocks.length > 0 && (
              <div className="flex flex-col gap-3">
                {sub.codeBlocks.map((block) => (
                  <DocsCodeBlock key={block.id} block={block} />
                ))}
              </div>
            )}

            {sub.note && (
              <div className="flex items-start gap-2.5 rounded-xl border border-strong_cyan-400/60 bg-strong_cyan-900/50 px-3.5 py-2.5 text-xs leading-relaxed text-dark_teal-200 dark:border-strong_cyan-500/40 dark:bg-strong_cyan-100/20 dark:text-mint_cream-600">
                <FontAwesomeIcon
                  icon={DASHBOARD_ICONS.info}
                  className="mt-0.5 h-3.5 w-3.5 shrink-0 text-strong_cyan-200 dark:text-strong_cyan-500"
                />
                <span>{sub.note}</span>
              </div>
            )}
          </div>
        ))}
      </div>
    </section>
  );
}
