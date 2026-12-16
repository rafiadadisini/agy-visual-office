"use client";

import type { ReactNode } from "react";
import { useMemo, useState } from "react";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { useLocale } from "@/components/LocaleProvider";
import { DocsSectionCard } from "@/components/docs/DocsSectionCard";
import { DocsTocNav } from "@/components/docs/DocsTocNav";
import { LogsEmptyFilterState } from "@/components/monitoring/LogsEmptyFilterState";
import { formatLocaleNumber } from "@/components/localeFormat";
import { formatTemplate, type DocSectionCategory, type DocTopicSection } from "@/lib/i18n";
import { DASHBOARD_ICONS } from "@/lib/icons";

type CategoryFilter = "all" | DocSectionCategory;

const CATEGORY_ORDER: readonly DocSectionCategory[] = [
  "overview",
  "operations",
  "architecture",
  "workflow",
  "reference",
];

const FILTER_BUTTON_ACTIVE_CLASS =
  "border-dark_teal-500 bg-dark_teal-500 text-mint_cream-900 dark:border-strong_cyan-500 dark:bg-strong_cyan-500 dark:text-dark_teal-100";
const FILTER_BUTTON_IDLE_CLASS =
  "border-dark_teal-900 bg-mint_cream-800 text-dark_teal-500 hover:bg-strong_cyan-900 dark:border-dark_teal-400 dark:bg-dark_teal-300 dark:text-dark_teal-800 dark:hover:bg-dark_teal-400";

/**
 * Mengembalikan kelas CSS tombol filter kategori dokumentasi dengan target sentuh minimal 44px.
 */
function getCategoryButtonClass(isActive: boolean): string {
  return `inline-flex min-h-[2.75rem] items-center justify-center rounded-lg border px-3 py-2 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-strong_cyan-500 ${
    isActive ? FILTER_BUTTON_ACTIVE_CLASS : FILTER_BUTTON_IDLE_CLASS
  }`;
}

/**
 * Memeriksa apakah satu topik dokumentasi cocok dengan kata kunci pencarian di seluruh field kontennya.
 */
function matchesTopicQuery(topic: DocTopicSection, normalizedQuery: string, categoryLabel: string): boolean {
  if (
    topic.title.toLowerCase().includes(normalizedQuery) ||
    topic.navLabel.toLowerCase().includes(normalizedQuery) ||
    topic.summary.toLowerCase().includes(normalizedQuery) ||
    categoryLabel.toLowerCase().includes(normalizedQuery) ||
    topic.sourceFiles.some((file) => file.toLowerCase().includes(normalizedQuery))
  ) {
    return true;
  }

  return topic.subsections.some((sub) => {
    if (sub.title.toLowerCase().includes(normalizedQuery)) return true;
    if (sub.note?.toLowerCase().includes(normalizedQuery)) return true;
    if (sub.paragraphs?.some((text) => text.toLowerCase().includes(normalizedQuery))) return true;
    if (
      sub.items?.some(
        (item) =>
          item.label.toLowerCase().includes(normalizedQuery) ||
          item.detail.toLowerCase().includes(normalizedQuery) ||
          (item.badge?.toLowerCase().includes(normalizedQuery) ?? false),
      )
    ) {
      return true;
    }
    if (
      sub.codeBlocks?.some(
        (block) =>
          (block.title?.toLowerCase().includes(normalizedQuery) ?? false) ||
          block.language.toLowerCase().includes(normalizedQuery) ||
          block.code.toLowerCase().includes(normalizedQuery),
      )
    ) {
      return true;
    }
    if (sub.table) {
      if (sub.table.caption.toLowerCase().includes(normalizedQuery)) return true;
      if (sub.table.headers.some((header) => header.toLowerCase().includes(normalizedQuery))) {
        return true;
      }
      if (
        sub.table.rows.some((row) =>
          row.some((cell) => cell.toLowerCase().includes(normalizedQuery)),
        )
      ) {
        return true;
      }
    }
    return false;
  });
}

/**
 * Merender tampilan utama halaman dokumentasi dengan pencarian kata kunci, filter kategori, TOC interaktif, dan dukungan EN/ID.
 */
export function DocsView(): ReactNode {
  const { locale, t } = useLocale();
  const docsText = t.docs;
  const [selectedCategory, setSelectedCategory] = useState<CategoryFilter>("all");
  const [searchQuery, setSearchQuery] = useState<string>("");

  const availableCategories = useMemo(
    () =>
      CATEGORY_ORDER.filter((category) =>
        docsText.topics.some((topic) => topic.category === category),
      ),
    [docsText.topics],
  );

  const filteredTopics = useMemo(() => {
    const normalizedQuery = searchQuery.trim().toLowerCase();
    return docsText.topics.filter((topic) => {
      if (selectedCategory !== "all" && topic.category !== selectedCategory) {
        return false;
      }
      if (!normalizedQuery) {
        return true;
      }
      return matchesTopicQuery(topic, normalizedQuery, docsText.sections[topic.category]);
    });
  }, [docsText.sections, docsText.topics, searchQuery, selectedCategory]);

  /**
   * Mengembalikan kata kunci pencarian dan filter kategori dokumentasi ke kondisi awal.
   */
  const handleResetFilters = (): void => {
    setSelectedCategory("all");
    setSearchQuery("");
  };

  return (
    <div className="flex w-full flex-col gap-5">
      <section
        aria-label={docsText.filterAriaLabel}
        className="flex flex-col gap-3 rounded-xl border border-dark_teal-900 bg-mint_cream-900/90 p-4 backdrop-blur-md dark:border-dark_teal-400 dark:bg-dark_teal-200/90"
      >
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="mr-1 inline-flex items-center gap-1.5 text-xs font-medium text-dark_teal-500 dark:text-dark_teal-800">
              <FontAwesomeIcon icon={DASHBOARD_ICONS.filter} className="h-3 w-3" />
              <span>{docsText.navTitle}:</span>
            </span>
            <button
              type="button"
              aria-pressed={selectedCategory === "all"}
              onClick={() => setSelectedCategory("all")}
              className={getCategoryButtonClass(selectedCategory === "all")}
            >
              {docsText.allCategoriesLabel}
            </button>
            {availableCategories.map((category) => (
              <button
                key={category}
                type="button"
                aria-pressed={selectedCategory === category}
                onClick={() => setSelectedCategory(category)}
                className={getCategoryButtonClass(selectedCategory === category)}
              >
                {docsText.sections[category]}
              </button>
            ))}
          </div>

          <div className="relative flex w-full items-center sm:max-w-xs">
            <FontAwesomeIcon
              icon={DASHBOARD_ICONS.search}
              className="pointer-events-none absolute left-3 h-3.5 w-3.5 text-dark_teal-400 dark:text-dark_teal-700"
            />
            <input
              type="search"
              value={searchQuery}
              onChange={(event) => setSearchQuery(event.target.value)}
              placeholder={docsText.searchPlaceholder}
              aria-label={docsText.searchAriaLabel}
              className="min-h-[2.75rem] w-full rounded-lg border border-dark_teal-900 bg-mint_cream-800 py-2 pl-9 pr-10 text-xs text-dark_teal-100 placeholder:text-dark_teal-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-strong_cyan-500 dark:border-dark_teal-400 dark:bg-dark_teal-300 dark:text-mint_cream-500 dark:placeholder:text-dark_teal-700 sm:text-sm"
            />
            {searchQuery.length > 0 && (
              <button
                type="button"
                onClick={() => setSearchQuery("")}
                aria-label={docsText.clearSearch}
                className="absolute right-1 inline-flex min-h-[2.5rem] min-w-[2.5rem] items-center justify-center rounded-md text-dark_teal-500 transition-colors hover:bg-strong_cyan-900 hover:text-dark_teal-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-strong_cyan-500 dark:text-dark_teal-800 dark:hover:bg-dark_teal-400 dark:hover:text-mint_cream-500"
              >
                <FontAwesomeIcon icon={DASHBOARD_ICONS.close} className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>

        <p className="text-xs text-dark_teal-500 dark:text-dark_teal-800">
          {formatTemplate(docsText.topicsCountTemplate, {
            shown: formatLocaleNumber(filteredTopics.length, locale),
            total: formatLocaleNumber(docsText.topics.length, locale),
          })}
        </p>
      </section>

      {filteredTopics.length === 0 ? (
        <LogsEmptyFilterState message={docsText.emptySearch} onReset={handleResetFilters} />
      ) : (
        <div className="flex flex-col gap-6 lg:flex-row lg:items-start">
          <DocsTocNav topics={filteredTopics} />
          <div className="flex min-w-0 flex-1 flex-col gap-6">
            {filteredTopics.map((topic) => (
              <DocsSectionCard key={topic.id} topic={topic} />
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
