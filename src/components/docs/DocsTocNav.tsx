"use client";

import type { ReactNode } from "react";
import { useEffect, useState } from "react";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { useLocale } from "@/components/LocaleProvider";
import type { DocTopicSection } from "@/lib/i18n";
import { DASHBOARD_ICONS } from "@/lib/icons";

/**
 * Merender daftar link Table of Contents dengan penanda seksi aktif secara interaktif.
 */
function TocLinkList({
  topics,
  activeId,
  onSelect,
}: Readonly<{
  topics: readonly DocTopicSection[];
  activeId: string;
  onSelect: (id: string) => void;
}>): ReactNode {
  return (
    <ul className="flex flex-col gap-1">
      {topics.map((topic) => {
        const isTopicActive = activeId === topic.id;
        return (
          <li key={topic.id} className="flex flex-col gap-0.5">
            <a
              href={`#${topic.id}`}
              onClick={() => onSelect(topic.id)}
              aria-current={isTopicActive ? "true" : undefined}
              className={`flex min-h-[2.75rem] items-center gap-2 rounded-lg border-l-2 px-3 py-1.5 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-strong_cyan-500 ${
                isTopicActive
                  ? "border-dark_teal-500 bg-strong_cyan-900/75 text-dark_teal-100 dark:border-strong_cyan-500 dark:bg-dark_teal-300 dark:text-strong_cyan-600"
                  : "border-transparent text-dark_teal-400 hover:bg-strong_cyan-900/40 hover:text-dark_teal-100 dark:text-dark_teal-800 dark:hover:bg-dark_teal-300/60 dark:hover:text-mint_cream-500"
              }`}
            >
              <FontAwesomeIcon
                icon={DASHBOARD_ICONS.statusDot}
                className={`h-1.5 w-1.5 shrink-0 ${
                  isTopicActive ? "opacity-100" : "opacity-35"
                }`}
              />
              <span className="truncate">{topic.navLabel}</span>
            </a>

            <ul className="ml-4 flex flex-col gap-0.5 border-l border-dark_teal-900/80 pl-2 dark:border-dark_teal-400/80">
              {topic.subsections.map((sub) => {
                const isSubActive = activeId === sub.id;
                return (
                  <li key={sub.id}>
                    <a
                      href={`#${sub.id}`}
                      onClick={() => onSelect(sub.id)}
                      aria-current={isSubActive ? "true" : undefined}
                      className={`block rounded-md px-2 py-1 text-[0.75rem] leading-snug transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-strong_cyan-500 ${
                        isSubActive
                          ? "bg-strong_cyan-900/60 font-semibold text-dark_teal-100 dark:bg-dark_teal-300/80 dark:text-strong_cyan-600"
                          : "text-dark_teal-500 hover:text-dark_teal-100 dark:text-dark_teal-700 dark:hover:text-mint_cream-500"
                      }`}
                    >
                      {sub.title}
                    </a>
                  </li>
                );
              })}
            </ul>
          </li>
        );
      })}
    </ul>
  );
}

/**
 * Merender navigasi Table of Contents responsif dengan pelacakan scrollspy seksi yang sedang terlihat.
 */
export function DocsTocNav({
  topics,
}: Readonly<{
  topics: readonly DocTopicSection[];
}>): ReactNode {
  const { t } = useLocale();
  const [selectedId, setSelectedId] = useState<string>(topics[0]?.id ?? "");

  // Memantau elemen seksi dan sub-bagian pada viewport untuk menyorot item TOC aktif secara otomatis.
  useEffect(() => {
    const ids = topics.flatMap((topic) => [
      topic.id,
      ...topic.subsections.map((sub) => sub.id),
    ]);
    const elements = ids
      .map((id) => document.getElementById(id))
      .filter((el): el is HTMLElement => el !== null);

    if (elements.length === 0 || typeof IntersectionObserver === "undefined") {
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        const visibleEntry = entries.find((entry) => entry.isIntersecting);
        if (visibleEntry?.target.id) {
          setSelectedId(visibleEntry.target.id);
        }
      },
      {
        rootMargin: "-18% 0px -65% 0px",
        threshold: 0,
      },
    );

    for (const element of elements) {
      observer.observe(element);
    }

    return () => observer.disconnect();
  }, [topics]);

  const validIds = topics.flatMap((topic) => [
    topic.id,
    ...topic.subsections.map((sub) => sub.id),
  ]);
  const activeId = validIds.includes(selectedId) ? selectedId : (topics[0]?.id ?? "");

  if (topics.length === 0) {
    return null;
  }

  return (
    <>
      <details className="rounded-xl border border-dark_teal-900 bg-mint_cream-900/90 p-3.5 backdrop-blur-md dark:border-dark_teal-400 dark:bg-dark_teal-200/90 lg:hidden">
        <summary className="flex min-h-[2.75rem] cursor-pointer list-none items-center justify-between gap-2 text-xs font-semibold text-dark_teal-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-strong_cyan-500 dark:text-mint_cream-500">
          <span className="inline-flex items-center gap-2">
            <FontAwesomeIcon
              icon={DASHBOARD_ICONS.book}
              className="h-3.5 w-3.5 text-strong_cyan-200 dark:text-strong_cyan-500"
            />
            <span>{t.docs.mobileTocLabel}</span>
          </span>
          <FontAwesomeIcon icon={DASHBOARD_ICONS.chevronDown} className="h-3.5 w-3.5" />
        </summary>
        <nav aria-label={t.docs.tocTitle} className="mt-3 border-t border-dark_teal-900 pt-3 dark:border-dark_teal-400">
          <TocLinkList topics={topics} activeId={activeId} onSelect={setSelectedId} />
        </nav>
      </details>

      <aside className="hidden w-72 shrink-0 lg:sticky lg:top-24 lg:block">
        <nav
          aria-label={t.docs.tocTitle}
          className="max-h-[calc(100dvh-7.5rem)] overflow-y-auto rounded-xl border border-dark_teal-900 bg-mint_cream-900/90 p-4 backdrop-blur-md dark:border-dark_teal-400 dark:bg-dark_teal-200/90"
        >
          <div className="mb-3 flex items-center gap-2 border-b border-dark_teal-900 pb-2.5 dark:border-dark_teal-400">
            <FontAwesomeIcon
              icon={DASHBOARD_ICONS.book}
              className="h-3.5 w-3.5 text-strong_cyan-200 dark:text-strong_cyan-500"
            />
            <h2 className="text-xs font-semibold uppercase tracking-wider text-dark_teal-300 dark:text-dark_teal-800">
              {t.docs.tocTitle}
            </h2>
          </div>
          <TocLinkList topics={topics} activeId={activeId} onSelect={setSelectedId} />
        </nav>
      </aside>
    </>
  );
}
