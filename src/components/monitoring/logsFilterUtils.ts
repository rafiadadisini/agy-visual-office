import type { IconDefinition } from "@fortawesome/fontawesome-svg-core";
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

export const LOGS_TABS: readonly { id: LogsTabId; label: string; icon: IconDefinition }[] = [
  { id: "runtime", label: "Log Runtime", icon: DASHBOARD_ICONS.logs },
  { id: "workspace", label: "Aktivitas Workspace", icon: DASHBOARD_ICONS.folder },
];

export const SOURCE_FILTER_OPTIONS: readonly { value: ActivitySourceFilter; label: string }[] = [
  { value: "ALL", label: "Semua" },
  { value: "agent", label: "Agent" },
  { value: "manual", label: "Manual User" },
  { value: "system", label: "Sistem" },
];

export const CATEGORY_FILTER_OPTIONS: readonly {
  value: ActivityCategoryFilter;
  label: string;
}[] = [
  { value: "ALL", label: "Semua" },
  { value: "git", label: "Git" },
  { value: "wiki", label: "Wiki" },
  { value: "trash", label: "Trash" },
  { value: "folder", label: "Folder" },
];

export const ACTIVITY_SOURCE_META: Record<
  WorkspaceActivitySource,
  { label: string; icon: IconDefinition; badgeClass: string }
> = {
  manual: {
    label: "Manual User",
    icon: DASHBOARD_ICONS.user,
    badgeClass:
      "border-royal_gold-300/60 bg-royal_gold-900 text-royal_gold-100 dark:border-royal_gold-500/40 dark:bg-royal_gold-100/60 dark:text-royal_gold-500",
  },
  agent: {
    label: "Agent",
    icon: DASHBOARD_ICONS.agent,
    badgeClass:
      "border-strong_cyan-400/50 bg-strong_cyan-900 text-strong_cyan-100 dark:border-strong_cyan-500/40 dark:bg-strong_cyan-100/60 dark:text-strong_cyan-600",
  },
  system: {
    label: "Sistem",
    icon: DASHBOARD_ICONS.runtimeChip,
    badgeClass:
      "border-dark_teal-700/40 bg-dark_teal-900/50 text-dark_teal-400 dark:border-dark_teal-600/50 dark:bg-dark_teal-300 dark:text-dark_teal-900",
  },
};

export const ACTIVITY_CATEGORY_META: Record<
  WorkspaceActivityCategory,
  { label: string; icon: IconDefinition }
> = {
  git: { label: "Git", icon: DASHBOARD_ICONS.gitBranch },
  wiki: { label: "Wiki", icon: DASHBOARD_ICONS.book },
  trash: { label: "Trash", icon: DASHBOARD_ICONS.trash },
  folder: { label: "Folder", icon: DASHBOARD_ICONS.folder },
};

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
export function formatLogAgentLabel(agentName: string, agentId: string): string {
  const cleanName = agentName.trim();
  const cleanId = agentId.trim();
  if (cleanName && cleanId && cleanName !== cleanId) {
    return `${cleanName} (${cleanId})`;
  }
  return cleanName || cleanId || "Tidak diketahui";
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
 * Mengekstrak daftar identitas agent unik secara terurut dari daftar entri log runtime.
 */
export function extractAvailableLogAgents(
  entries: readonly LogEntry[],
): { id: string; label: string }[] {
  const agentMap = new Map<string, string>();
  for (const entry of entries) {
    const id = entry.agentId?.trim();
    if (!id || agentMap.has(id)) {
      continue;
    }
    agentMap.set(id, formatLogAgentLabel(entry.agentName ?? "", id));
  }
  return Array.from(agentMap.entries())
    .map(([id, label]) => ({ id, label }))
    .sort((a, b) => a.label.localeCompare(b.label, "id-ID"));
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
