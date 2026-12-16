import type { IconDefinition } from "@fortawesome/fontawesome-svg-core";
import {
  DEFAULT_LOCALE,
  getDictionary,
  resolveIntlLocale,
  type Locale,
  type MonitoringDictionary,
} from "@/lib/i18n";
import { DASHBOARD_ICONS } from "@/lib/icons";
import type {
  LogEntry,
  WorkspaceActivityCategory,
  WorkspaceActivityEntry,
  WorkspaceActivitySource,
} from "@/lib/runtime/types";

export type LogsTabId = "runtime" | "workspace";
export type ActivitySourceFilter = "ALL" | WorkspaceActivitySource;
export type ActivityCategoryFilter = "ALL" | WorkspaceActivityCategory;

/**
 * Mendefinisikan state filter dan pagination untuk tab Log Runtime agar tetap terjaga saat berpindah tab.
 */
export interface RuntimeLogsFilterState {
  level: string;
  agent: string;
  searchQuery: string;
  page: number;
}

/**
 * Mendefinisikan state filter dan pagination untuk tab Aktivitas Workspace agar tetap terjaga saat berpindah tab.
 */
export interface WorkspaceActivityFilterState {
  source: ActivitySourceFilter;
  category: ActivityCategoryFilter;
  searchQuery: string;
  page: number;
}

export const ALL_FILTER_KEY = "ALL";
export const LOGS_PAGE_SIZE = 20;

export const INITIAL_RUNTIME_LOGS_FILTER: RuntimeLogsFilterState = {
  level: ALL_FILTER_KEY,
  agent: ALL_FILTER_KEY,
  searchQuery: "",
  page: 1,
};

export const INITIAL_WORKSPACE_ACTIVITY_FILTER: WorkspaceActivityFilterState = {
  source: ALL_FILTER_KEY,
  category: ALL_FILTER_KEY,
  searchQuery: "",
  page: 1,
};

/**
 * Mengembalikan daftar definisi tab pemantauan log sesuai kamus bahasa aktif.
 */
export function getLogsTabs(
  logsDict: MonitoringDictionary["logs"],
): readonly { id: LogsTabId; label: string; icon: IconDefinition }[] {
  return [
    { id: "runtime", label: logsDict.tabs.runtime, icon: DASHBOARD_ICONS.logs },
    { id: "workspace", label: logsDict.tabs.workspace, icon: DASHBOARD_ICONS.folder },
  ];
}

/**
 * Mengembalikan opsi filter sumber aktivitas workspace sesuai kamus bahasa aktif.
 */
export function getSourceFilterOptions(
  workspaceDict: MonitoringDictionary["logs"]["workspace"],
): readonly { value: ActivitySourceFilter; label: string }[] {
  return [
    { value: "ALL", label: workspaceDict.sources.all },
    { value: "agent", label: workspaceDict.sources.agent },
    { value: "manual", label: workspaceDict.sources.manual },
    { value: "system", label: workspaceDict.sources.system },
  ];
}

/**
 * Mengembalikan opsi filter kategori aktivitas workspace sesuai kamus bahasa aktif.
 */
export function getCategoryFilterOptions(
  workspaceDict: MonitoringDictionary["logs"]["workspace"],
): readonly { value: ActivityCategoryFilter; label: string }[] {
  return [
    { value: "ALL", label: workspaceDict.categories.all },
    { value: "git", label: workspaceDict.categories.git },
    { value: "docs", label: workspaceDict.categories.docs },
    { value: "trash", label: workspaceDict.categories.trash },
    { value: "folder", label: workspaceDict.categories.folder },
  ];
}

/**
 * Mengembalikan metadata badge sumber pemicu aktivitas workspace sesuai kamus bahasa aktif.
 */
export function getActivitySourceMeta(
  workspaceDict: MonitoringDictionary["logs"]["workspace"],
): Record<WorkspaceActivitySource, { label: string; icon: IconDefinition; badgeClass: string }> {
  return {
    manual: {
      label: workspaceDict.sources.manual,
      icon: DASHBOARD_ICONS.user,
      badgeClass:
        "border-royal_gold-300/60 bg-royal_gold-900 text-royal_gold-100 dark:border-royal_gold-500/40 dark:bg-royal_gold-100/60 dark:text-royal_gold-500",
    },
    agent: {
      label: workspaceDict.sources.agent,
      icon: DASHBOARD_ICONS.agent,
      badgeClass:
        "border-strong_cyan-400/50 bg-strong_cyan-900 text-strong_cyan-100 dark:border-strong_cyan-500/40 dark:bg-strong_cyan-100/60 dark:text-strong_cyan-600",
    },
    system: {
      label: workspaceDict.sources.system,
      icon: DASHBOARD_ICONS.runtimeChip,
      badgeClass:
        "border-dark_teal-700/40 bg-dark_teal-900/50 text-dark_teal-400 dark:border-dark_teal-600/50 dark:bg-dark_teal-300 dark:text-dark_teal-900",
    },
  };
}

/**
 * Mengembalikan metadata ikon dan label kategori aktivitas workspace sesuai kamus bahasa aktif.
 */
export function getActivityCategoryMeta(
  workspaceDict: MonitoringDictionary["logs"]["workspace"],
): Record<WorkspaceActivityCategory, { label: string; icon: IconDefinition }> {
  return {
    git: { label: workspaceDict.categories.git, icon: DASHBOARD_ICONS.gitBranch },
    docs: { label: workspaceDict.categories.docs, icon: DASHBOARD_ICONS.book },
    trash: { label: workspaceDict.categories.trash, icon: DASHBOARD_ICONS.trash },
    folder: { label: workspaceDict.categories.folder, icon: DASHBOARD_ICONS.folder },
  };
}

const FILTER_BUTTON_ACTIVE_CLASS =
  "border-dark_teal-500 bg-dark_teal-500 text-mint_cream-900 dark:border-strong_cyan-500 dark:bg-strong_cyan-500 dark:text-dark_teal-100";
const FILTER_BUTTON_IDLE_CLASS =
  "border-dark_teal-900 bg-mint_cream-800 text-dark_teal-500 hover:bg-strong_cyan-900 dark:border-dark_teal-400 dark:bg-dark_teal-300 dark:text-dark_teal-800 dark:hover:bg-dark_teal-400";

/**
 * Mengembalikan kelas tombol filter log yang memenuhi target sentuh minimal 44px sesuai status aktif.
 */
export function getLogsFilterButtonClass(isActive: boolean): string {
  return `inline-flex min-h-[2.75rem] items-center justify-center rounded-lg border px-3 py-2 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-strong_cyan-500 ${
    isActive ? FILTER_BUTTON_ACTIVE_CLASS : FILTER_BUTTON_IDLE_CLASS
  }`;
}

/**
 * Membentuk label identitas agent yang ringkas dan faktual dari agentName dan agentId.
 */
export function formatLogAgentLabel(
  agentName: string,
  agentId: string,
  unknownLabel = getDictionary(DEFAULT_LOCALE).common.states.unknown,
): string {
  const cleanName = agentName.trim();
  const cleanId = agentId.trim();
  if (cleanName && cleanId && cleanName !== cleanId) {
    return `${cleanName} (${cleanId})`;
  }
  return cleanName || cleanId || unknownLabel;
}

/**
 * Mengekstrak daftar level log unik secara terurut dari daftar entri log runtime.
 */
export function extractAvailableLogLevels(entries: readonly LogEntry[]): string[] {
  const levelSet = new Set<string>();
  for (const entry of entries) {
    if (entry.level) {
      levelSet.add(entry.level.toUpperCase());
    }
  }
  return Array.from(levelSet).sort();
}

/**
 * Mengekstrak daftar identitas agent unik secara terurut sesuai lokal bahasa aktif dari daftar entri log runtime.
 */
export function extractAvailableLogAgents(
  entries: readonly LogEntry[],
  locale: Locale = DEFAULT_LOCALE,
  unknownLabel?: string,
): { id: string; label: string }[] {
  const fallbackUnknown = unknownLabel ?? getDictionary(locale).common.states.unknown;
  const intlLocale = resolveIntlLocale(locale);
  const agentMap = new Map<string, string>();
  for (const entry of entries) {
    const id = entry.agentId?.trim();
    if (!id || agentMap.has(id)) {
      continue;
    }
    agentMap.set(id, formatLogAgentLabel(entry.agentName ?? "", id, fallbackUnknown));
  }
  return Array.from(agentMap.entries())
    .map(([id, label]) => ({ id, label }))
    .sort((a, b) => a.label.localeCompare(b.label, intlLocale));
}

/**
 * Menyaring entri log runtime berdasarkan level, agent, dan kata kunci pencarian teks.
 */
export function filterRuntimeLogs(
  entries: readonly LogEntry[],
  effectiveLevel: string,
  effectiveAgent: string,
  searchQuery: string,
): LogEntry[] {
  const normalizedQuery = searchQuery.trim().toLowerCase();
  return entries.filter((entry) => {
    const matchesLevel =
      effectiveLevel === ALL_FILTER_KEY || entry.level.toUpperCase() === effectiveLevel;
    if (!matchesLevel) {
      return false;
    }
    const matchesAgent =
      effectiveAgent === ALL_FILTER_KEY || (entry.agentId ?? "").trim() === effectiveAgent;
    if (!matchesAgent) {
      return false;
    }
    if (!normalizedQuery) {
      return true;
    }
    return (
      entry.message.toLowerCase().includes(normalizedQuery) ||
      entry.source.toLowerCase().includes(normalizedQuery) ||
      entry.id.toLowerCase().includes(normalizedQuery) ||
      entry.level.toLowerCase().includes(normalizedQuery) ||
      (entry.agentId ?? "").toLowerCase().includes(normalizedQuery) ||
      (entry.agentName ?? "").toLowerCase().includes(normalizedQuery) ||
      (entry.conversationId ?? "").toLowerCase().includes(normalizedQuery) ||
      (entry.sessionLabel ?? "").toLowerCase().includes(normalizedQuery)
    );
  });
}

/**
 * Menghitung jumlah entri aktivitas workspace per sumber pemicu.
 */
export function countActivitySources(
  entries: readonly WorkspaceActivityEntry[],
): Record<ActivitySourceFilter, number> {
  const counts: Record<ActivitySourceFilter, number> = {
    ALL: entries.length,
    agent: 0,
    manual: 0,
    system: 0,
  };
  for (const entry of entries) {
    if (entry.source === "agent" || entry.source === "manual" || entry.source === "system") {
      counts[entry.source] += 1;
    }
  }
  return counts;
}

/**
 * Menyaring entri aktivitas workspace berdasarkan sumber, kategori, dan kata kunci pencarian teks.
 */
export function filterWorkspaceActivities(
  entries: readonly WorkspaceActivityEntry[],
  sourceFilter: ActivitySourceFilter,
  categoryFilter: ActivityCategoryFilter,
  searchQuery: string,
): WorkspaceActivityEntry[] {
  const normalizedQuery = searchQuery.trim().toLowerCase();
  return entries.filter((entry) => {
    if (sourceFilter !== ALL_FILTER_KEY && entry.source !== sourceFilter) {
      return false;
    }
    if (categoryFilter !== ALL_FILTER_KEY && entry.category !== categoryFilter) {
      return false;
    }
    if (!normalizedQuery) {
      return true;
    }
    return (
      entry.folderName.toLowerCase().includes(normalizedQuery) ||
      entry.actorName.toLowerCase().includes(normalizedQuery) ||
      entry.summary.toLowerCase().includes(normalizedQuery) ||
      entry.category.toLowerCase().includes(normalizedQuery) ||
      entry.source.toLowerCase().includes(normalizedQuery)
    );
  });
}
