import { statSync, watch, type FSWatcher } from "node:fs";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { directoryExists, getWorkspaceMountPath, isRealPathInsideRoot } from "./format";
import { getRuntimeConfig } from "./runtimeConfig";
import type { RuntimeObservation } from "./runtimeReaders";
import { redactSensitiveText } from "./runtimeTranscriptHelpers";
import { createTtlCache } from "./ttlCache";
import type { AgentHierarchyTier } from "./types";

/**
 * Mendefinisikan metadata statis agent yang dibaca langsung dari file agent.md pada workspace atau observasi runtime.
 */
export interface AgentDefinition {
  id: string;
  name: string;
  nickname: string | null;
  role: string;
  tier: AgentHierarchyTier;
}

/**
 * Mendefinisikan hasil pembacaan definisi agent beserta penanda apakah direktori .agents/agents tersedia dan terisi.
 */
export interface AgentDefinitionsResult {
  hasDirectoryDefinitions: boolean;
  definitions: AgentDefinition[];
}

/**
 * Menyimpan bobot prioritas hirarki agent untuk mengurutkan daftar definisi agent.
 */
const TIER_PRIORITY: Record<AgentHierarchyTier, number> = {
  utama: 0,
  orkestrator: 1,
  pengawas: 2,
  spesialis: 3,
  otomatis: 4,
};

/**
 * Memetakan nilai teks klasifikasi eksplisit dari frontmatter ke tipe AgentHierarchyTier.
 */
function normalizeTierValue(raw: string): AgentHierarchyTier | null {
  const value = raw.toLowerCase();
  if (value.includes("utama") || value.includes("coordinator")) return "utama";
  if (value.includes("orkestrator") || value.includes("orchestrator")) return "orkestrator";
  if (value.includes("pengawas")) return "pengawas";
  if (value.includes("otomatis")) return "otomatis";
  if (value.includes("spesialis")) return "spesialis";
  return null;
}

/**
 * Menentukan klasifikasi hirarki agent berdasarkan metadata frontmatter eksplisit dan pola id agent.
 */
export function resolveAgentTier(id: string, content: string): AgentHierarchyTier {
  const explicitMeta =
    parseFrontmatterField(content, "tier") ??
    parseFrontmatterField(content, "category") ??
    parseFrontmatterField(content, "kategori");
  const metaTier = explicitMeta ? normalizeTierValue(explicitMeta) : null;
  if (metaTier) return metaTier;

  const normalizedId = id.toLowerCase();
  if (normalizedId.includes("coordinator")) return "utama";
  if (normalizedId.includes("orkestrator") || normalizedId.includes("orchestrator")) return "orkestrator";
  if (normalizedId.includes("pengawas")) return "pengawas";
  if (
    normalizedId.includes("memory") ||
    normalizedId.includes("knowledge") ||
    normalizedId.includes("glosarium")
  ) {
    return "otomatis";
  }
  return "spesialis";
}

/**
 * Mengekstrak nilai field sederhana dari blok frontmatter YAML pada konten agent.md.
 */
function parseFrontmatterField(content: string, key: string): string | null {
  const match = content.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  if (!match) return null;

  const lineRegex = new RegExp(`^${key}\\s*:\\s*(.+)$`, "m");
  const fieldMatch = match[1].match(lineRegex);
  if (!fieldMatch) return null;

  return fieldMatch[1].trim().replace(/^["']|["']$/g, "");
}

/**
 * Mengekstrak nama panggilan (nickname) dari konten Markdown agent.md atau IDENTITY.md jika tersedia.
 */
function parseNickname(content: string): string | null {
  const patterns = [
    /\*\*Nickname:?\*\*\s*:?\s*`?([^`\r\n]+)`?/i,
    /-\s*nickname\s*:\s*`?([^`\r\n]+)`?/i,
  ];
  for (const pattern of patterns) {
    const match = content.match(pattern);
    if (match?.[1]) return match[1].trim();
  }
  return null;
}

/**
 * Mengekstrak nilai field Markdown berformat bold (misalnya **Name:** nilai) dari dokumen identitas.
 */
function parseMarkdownBoldField(content: string, label: string): string | null {
  const pattern = new RegExp(`\\*\\*${label}:?\\*\\*\\s*:?\\s*\`?([^\`\\r\\n]+)\`?`, "i");
  const match = content.match(pattern);
  return match?.[1] ? match[1].trim() : null;
}

/**
 * Menentukan deskripsi peran resmi coordinator-agent berdasarkan AGENTS.md atau IDENTITY.md.
 */
function resolveCoordinatorRole(agentsContent: string | null, identityContent: string | null): string {
  const defaultRole =
    "Agent utama yang berkomunikasi dengan pengguna dan melakukan koordinasi dengan orkestrator-agent";

  if (agentsContent) {
    const match = agentsContent.match(/`coordinator-agent`\s+yang bertugas\s+([^.\r\n]+)/i);
    if (match?.[1]) {
      const cleaned = match[1].replace(/`/g, "").replace(/\bPENGGUNA\b/g, "pengguna").trim();
      if (cleaned) return `Agent utama yang bertugas ${cleaned}`;
    }
  }

  if (identityContent) {
    const mission = parseMarkdownBoldField(identityContent, "Misi Utama");
    if (mission) {
      const cleaned = mission.replace(/^-\s*/, "").replace(/\bPENGGUNA\b/g, "pengguna").trim();
      if (cleaned) return `Agent utama: ${cleaned}`;
    }
  }

  return defaultRole;
}

/**
 * Membaca file teks di dalam workspace setelah memvalidasi bahwa realpath target berada di dalam batas root workspace.
 */
async function readWorkspaceFileSafely(workspacePath: string, targetPath: string): Promise<string | null> {
  if (!(await isRealPathInsideRoot(workspacePath, targetPath))) return null;
  return readFile(targetPath, "utf8").catch(() => null);
}

/**
 * Membaca definisi coordinator-agent secara faktual dari IDENTITY.md dan AGENTS.md pada root workspace.
 */
async function readCoordinatorDefinition(workspacePath: string): Promise<AgentDefinition | null> {
  const [identityContent, agentsContent] = await Promise.all([
    readWorkspaceFileSafely(workspacePath, path.join(workspacePath, "IDENTITY.md")),
    readWorkspaceFileSafely(workspacePath, path.join(workspacePath, "AGENTS.md")),
  ]);

  if (!identityContent && !agentsContent) return null;

  const parsedName = identityContent ? parseMarkdownBoldField(identityContent, "Name") : null;
  const nickname = identityContent ? parseNickname(identityContent) : null;

  return {
    id: "coordinator-agent",
    name: redactSensitiveText(parsedName || "coordinator-agent"),
    nickname: nickname ? redactSensitiveText(nickname) : null,
    role: redactSensitiveText(resolveCoordinatorRole(agentsContent, identityContent)),
    tier: "utama",
  };
}

/**
 * Membaca seluruh definisi agent resmi langsung dari direktori .agents/agents/ serta IDENTITY.md pada workspace.
 */
async function loadAgentDefinitions(workspacePath: string): Promise<AgentDefinitionsResult> {
  const agentsDir = path.join(workspacePath, ".agents", "agents");
  const coordinatorPromise = readCoordinatorDefinition(workspacePath);
  const definitions: AgentDefinition[] = [];
  let hasDirectoryDefinitions = false;

  if ((await isRealPathInsideRoot(workspacePath, agentsDir)) && (await directoryExists(agentsDir))) {
    try {
      const entries = await readdir(agentsDir, { withFileTypes: true });
      const agentIds = entries
        .filter((entry) => entry.isDirectory() && !entry.name.startsWith("."))
        .map((entry) => entry.name)
        .sort((a, b) => a.localeCompare(b));

      const loaded = await Promise.all(
        agentIds.map(async (id): Promise<AgentDefinition | null> => {
          const filePath = path.join(agentsDir, id, "agent.md");
          const content = await readWorkspaceFileSafely(workspacePath, filePath);
          if (content === null) return null;
          const name = redactSensitiveText(parseFrontmatterField(content, "name") || id);
          const description = redactSensitiveText(
            parseFrontmatterField(content, "description") || "Agen spesialis workspace",
          );
          const rawNickname = parseNickname(content);
          const nickname = rawNickname ? redactSensitiveText(rawNickname) : null;
          const tier = resolveAgentTier(id, content);
          return { id, name, nickname, role: description, tier };
        }),
      );

      for (const item of loaded) {
        if (item) definitions.push(item);
      }
      hasDirectoryDefinitions = definitions.length > 0;
    } catch {
      // Tetap lanjutkan agar definisi coordinator-agent tetap dapat dimuat apabila tersedia.
    }
  }

  const hasCoordinator = definitions.some((item) => item.id === "coordinator-agent");
  if (!hasCoordinator) {
    const coordinator = await coordinatorPromise;
    if (coordinator) definitions.push(coordinator);
  }

  definitions.sort(
    (a, b) => TIER_PRIORITY[a.tier] - TIER_PRIORITY[b.tier] || a.id.localeCompare(b.id),
  );

  return { hasDirectoryDefinitions, definitions };
}

/**
 * Mengubah pengenal slug agent observasi menjadi label nama yang rapi untuk tampilan workspace generik.
 */
function formatObservedAgentName(agentId: string): string {
  if (agentId === "coordinator-agent") return "Main Agent";
  const parts = agentId.split(/[-_]+/).filter(Boolean);
  if (parts.length === 0) return agentId;
  return parts.map((part) => part.charAt(0).toUpperCase() + part.slice(1)).join(" ");
}

/**
 * Membentuk daftar AgentDefinition secara faktual dari observasi runtime ketika direktori .agents/agents tidak ditemukan atau kosong.
 */
export function buildObservedAgentDefinitions(
  observation: RuntimeObservation,
  existingDefinitions: readonly AgentDefinition[] = [],
): AgentDefinition[] {
  const byId = new Map<string, AgentDefinition>();

  for (const existing of existingDefinitions) {
    byId.set(existing.id, existing);
  }

  for (const [agentId, activity] of observation.agentActivities.entries()) {
    if (byId.has(agentId)) continue;
    if (agentId === "coordinator-agent") {
      byId.set(agentId, {
        id: agentId,
        name: "Main Agent",
        nickname: null,
        role: "Primary Antigravity workspace agent",
        tier: "utama",
      });
      continue;
    }

    const rawRole = activity.discoveredRole?.trim() || "Observed Antigravity runtime agent";
    const role = redactSensitiveText(rawRole);
    byId.set(agentId, {
      id: agentId,
      name: formatObservedAgentName(agentId),
      nickname: null,
      role,
      tier: resolveAgentTier(agentId, role),
    });
  }

  for (const subagent of observation.ephemeralSubagents) {
    const agentId = subagent.agentType.trim();
    if (!agentId) continue;
    const rawRole = subagent.role?.trim() || "Observed Antigravity subagent";
    const role = redactSensitiveText(rawRole);
    const existing = byId.get(agentId);
    if (existing) {
      if (existing.role === "Observed Antigravity runtime agent" && subagent.role?.trim()) {
        byId.set(agentId, { ...existing, role, tier: resolveAgentTier(agentId, role) });
      }
      continue;
    }
    byId.set(agentId, {
      id: agentId,
      name: formatObservedAgentName(agentId),
      nickname: null,
      role,
      tier: resolveAgentTier(agentId, role),
    });
  }

  for (const node of observation.delegationTree) {
    const agentId = node.agentId.trim();
    if (!agentId || agentId === "subagent" || byId.has(agentId)) continue;
    if (agentId === "coordinator-agent") {
      byId.set(agentId, {
        id: agentId,
        name: "Main Agent",
        nickname: null,
        role: "Primary Antigravity workspace agent",
        tier: "utama",
      });
      continue;
    }
    byId.set(agentId, {
      id: agentId,
      name: formatObservedAgentName(agentId),
      nickname: null,
      role: "Observed Antigravity session agent",
      tier: resolveAgentTier(agentId, ""),
    });
  }

  return Array.from(byId.values()).sort(
    (a, b) => TIER_PRIORITY[a.tier] - TIER_PRIORITY[b.tier] || a.id.localeCompare(b.id),
  );
}

const cachedReadAgentDefinitions = createTtlCache(
  loadAgentDefinitions,
  () => getRuntimeConfig().cacheTtlMs,
);

const AGENT_WATCH_DEBOUNCE_MS = 120;

interface SharedAgentWatcher {
  watcher: FSWatcher;
  listeners: Set<() => void>;
  debounceTimer: ReturnType<typeof setTimeout> | null;
  closed: boolean;
}

const sharedAgentWatchers = new Map<string, SharedAgentWatcher>();

/**
 * Mengambil daftar definisi agent resmi beserta metadata direktori .agents/agents dengan TTL cache.
 */
export async function readAgentDefinitionsWithMeta(
  workspacePath: string,
): Promise<AgentDefinitionsResult> {
  return cachedReadAgentDefinitions(workspacePath);
}

/**
 * Mengambil daftar definisi agent resmi dengan TTL cache dan in-flight coalescing untuk efisiensi pembacaan disk.
 */
export async function readAgentDefinitions(workspacePath: string): Promise<AgentDefinition[]> {
  const result = await cachedReadAgentDefinitions(workspacePath);
  return result.definitions;
}

/**
 * Menghapus cache definisi agent resmi untuk path workspace tertentu atau seluruh cache jika path tidak diberikan.
 */
export function invalidateAgentDefinitionsCache(workspacePath?: string): void {
  cachedReadAgentDefinitions.invalidate(workspacePath);
}

/**
 * Menutup dan membersihkan instans FSWatcher definisi agent bersama serta membatalkan timer debounce terkait.
 */
function closeSharedAgentWatcher(watchKey: string, entry: SharedAgentWatcher): void {
  if (entry.closed) return;
  entry.closed = true;
  if (entry.debounceTimer) {
    clearTimeout(entry.debounceTimer);
    entry.debounceTimer = null;
  }
  entry.listeners.clear();
  if (sharedAgentWatchers.get(watchKey) === entry) {
    sharedAgentWatchers.delete(watchKey);
  }
  try {
    entry.watcher.close();
  } catch {
    // Mengabaikan kegagalan penutupan FSWatcher yang sudah berhenti.
  }
}

/**
 * Memantau perubahan direktori .agents/agents menggunakan satu FSWatcher bersama berbasis reference count dan debounce.
 */
export function subscribeAgentDefinitionChanges(
  onChange: () => void,
  workspacePath: string = getWorkspaceMountPath(),
): () => void {
  const resolvedWorkspacePath = path.resolve(workspacePath);
  const watchKey = path.join(resolvedWorkspacePath, ".agents", "agents");
  let entry = sharedAgentWatchers.get(watchKey);

  if (!entry || entry.closed) {
    let watcher: FSWatcher;
    try {
      if (!statSync(watchKey).isDirectory()) return () => {};
      watcher = watch(watchKey, { recursive: true }, () => {
        if (!entry || entry.closed) return;
        if (entry.debounceTimer) clearTimeout(entry.debounceTimer);
        entry.debounceTimer = setTimeout(() => {
          if (!entry || entry.closed) return;
          entry.debounceTimer = null;
          invalidateAgentDefinitionsCache(workspacePath);
          if (resolvedWorkspacePath !== workspacePath) {
            invalidateAgentDefinitionsCache(resolvedWorkspacePath);
          }
          for (const listener of Array.from(entry.listeners)) {
            try {
              listener();
            } catch {
              // Mengisolasi error listener agar tidak memutus notifikasi pelanggan lain.
            }
          }
        }, AGENT_WATCH_DEBOUNCE_MS);
      });
    } catch {
      return () => {};
    }

    const createdEntry: SharedAgentWatcher = {
      watcher,
      listeners: new Set<() => void>(),
      debounceTimer: null,
      closed: false,
    };
    entry = createdEntry;
    sharedAgentWatchers.set(watchKey, createdEntry);

    watcher.on("error", () => {
      closeSharedAgentWatcher(watchKey, createdEntry);
    });
  }

  const activeEntry = entry;
  activeEntry.listeners.add(onChange);
  let unsubscribed = false;

  return (): void => {
    if (unsubscribed) return;
    unsubscribed = true;
    activeEntry.listeners.delete(onChange);
    if (activeEntry.listeners.size === 0) {
      closeSharedAgentWatcher(watchKey, activeEntry);
    }
  };
}
