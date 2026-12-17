import { execFile } from "node:child_process";
import { readdir, stat } from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import { mapWithConcurrency } from "./asyncHelpers";
import { isRealPathInsideRoot, toIsoTimestamp } from "./format";
import { getRuntimeConfig } from "./runtimeConfig";
import { redactSensitiveText, toEpochMs, type WorkspaceToolEvent } from "./runtimeTranscriptHelpers";
import { createTtlCache } from "./ttlCache";
import type {
  RuntimeAgent,
  RuntimeEphemeralSubagent,
  WorkspaceActivityCategory,
  WorkspaceActivityEntry,
  WorkspaceFolderItem,
  WorkspaceFolderKind,
  WorkspaceFoldersResult,
  WorkspaceGitSummary,
} from "./types";
import {
  createEmptyWorkspaceGitSummary,
  resolveWorkspaceFolderKind,
} from "./workspaceFolders";

const execFileAsync = promisify(execFile);

const GIT_TIMEOUT_MS = 1500;
const GIT_MAX_BUFFER_BYTES = 512 * 1024;
const MANUAL_ACTIVITY_WINDOW_MS = 90_000;
const ACTIVE_AGENT_TOOL_WINDOW_MS = 300_000;
const MAX_ACTIVITY_ENTRIES = 40;
const MAX_SUMMARY_CHARS = 140;
const MAX_FOLDER_SIGNATURES = 128;

const FOLDER_CATEGORY_MAP: Record<WorkspaceFolderKind, WorkspaceActivityCategory> = {
  docs: "docs",
  trash: "trash",
  code: "folder",
  workspace: "folder",
};

interface FolderSignatureState {
  mtimeMs: number;
  dirtyCount: number;
  lastCommitHash: string | null;
  itemCount: number | null;
  changedAtMs: number;
}

interface ProjectChildRepo {
  subName: string;
  git: WorkspaceGitSummary;
}

interface MatchedFolderAgent {
  actorName: string;
  summary: string;
  timestampIso: string;
  isActive: boolean;
  lastActiveMs: number;
}

/**
 * Mendefinisikan hasil pengayaan folder kerja beserta daftar ringkas aktivitas workspace dan Git.
 */
export interface WorkspaceEnrichmentResult {
  folders: WorkspaceFolderItem[];
  activities: {
    available: boolean;
    entries: WorkspaceActivityEntry[];
    note: string;
  };
}

const folderSignatureMap = new Map<string, FolderSignatureState>();
const manualEventHistory: WorkspaceActivityEntry[] = [];

/**
 * Memetakan jenis folder workspace menjadi kategori aktivitas standar.
 */
function resolveFolderActivityCategory(kind: WorkspaceFolderKind): WorkspaceActivityCategory {
  return FOLDER_CATEGORY_MAP[kind];
}

/**
 * Memeriksa apakah sebuah waktu epoch berada dalam jendela deteksi aktivitas 90 detik terakhir.
 */
function isWithinManualWindow(timestampMs: number, nowMs: number): boolean {
  return timestampMs > 0 && Math.max(0, nowMs - timestampMs) <= MANUAL_ACTIVITY_WINDOW_MS;
}

/**
 * Menjalankan perintah Git secara read-only tanpa penguncian indeks, tanpa eksekusi fsmonitor/hooks/file-protocol, cakupan safe.directory spesifik, dan env minimal.
 */
async function runGitCommand(repoPath: string, args: string[]): Promise<string | null> {
  const resolvedRepoPath = path.resolve(repoPath);
  try {
    const { stdout } = await execFileAsync(
      "git",
      [
        "--no-optional-locks",
        "-c",
        "core.fsmonitor=false",
        "-c",
        "core.hooksPath=/dev/null",
        "-c",
        "protocol.file.allow=never",
        "-c",
        `safe.directory=${resolvedRepoPath}`,
        "-C",
        resolvedRepoPath,
        ...args,
      ],
      {
        encoding: "utf8",
        timeout: GIT_TIMEOUT_MS,
        maxBuffer: GIT_MAX_BUFFER_BYTES,
        env: {
          PATH: process.env.PATH ?? "/usr/local/bin:/usr/bin:/bin",
          HOME: "/tmp",
          LC_ALL: "C",
          GIT_OPTIONAL_LOCKS: "0",
          GIT_TERMINAL_PROMPT: "0",
          GIT_CONFIG_NOSYSTEM: "1",
          GIT_CONFIG_GLOBAL: "/dev/null",
        } as unknown as NodeJS.ProcessEnv,
      },
    );
    return typeof stdout === "string" ? stdout : null;
  } catch {
    return null;
  }
}

/**
 * Mengekstrak nama branch aktif dari baris header keluaran git status --branch.
 */
function parseBranchFromHeader(headerLine: string): string | null {
  const raw = headerLine.replace(/^##\s*/, "").trim();
  if (!raw) return null;
  if (raw.startsWith("No commits yet on ")) {
    return raw.slice("No commits yet on ".length).trim() || null;
  }
  if (raw.startsWith("Initial commit on ")) {
    return raw.slice("Initial commit on ".length).trim() || null;
  }
  if (raw.startsWith("HEAD (no branch)")) return "detached";
  const branchOnly = raw.split("...")[0]?.replace(/\s+\[.*\]$/, "").trim();
  return branchOnly || null;
}

/**
 * Memparsing keluaran git status --porcelain=v1 --branch menjadi nama branch dan jumlah perubahan kotor, atau null apabila eksekusi status gagal.
 */
function parseGitStatusOutput(rawStatus: string | null): {
  branch: string | null;
  isDirty: boolean;
  dirtyCount: number;
} | null {
  if (rawStatus === null) return null;
  const lines = rawStatus.split(/\r?\n/).filter((line) => line.length > 0);
  const headerLine = lines.find((line) => line.startsWith("## "));
  const dirtyCount = lines.filter((line) => !line.startsWith("## ")).length;
  return {
    branch: headerLine ? parseBranchFromHeader(headerLine) : null,
    isDirty: dirtyCount > 0,
    dirtyCount,
  };
}

/**
 * Memparsing keluaran satu baris git log terakhir menjadi hash, pesan tersensor, dan timestamp ISO.
 */
function parseGitLastCommit(rawLog: string | null): {
  lastCommitHash: string | null;
  lastCommitMessage: string | null;
  lastCommitAt: string | null;
} {
  if (!rawLog) {
    return {
      lastCommitHash: null,
      lastCommitMessage: null,
      lastCommitAt: null,
    };
  }
  const [rawHash, rawCommitAt, ...messageParts] = rawLog.trim().split("\x1f");
  const lastCommitHash = rawHash?.trim() || null;
  const lastCommitAt = rawCommitAt ? toIsoTimestamp(rawCommitAt.trim()) : null;
  const rawMessage = messageParts.join(" ").replace(/\s+/g, " ").trim();
  return {
    lastCommitHash,
    lastCommitMessage: rawMessage ? redactSensitiveText(rawMessage).slice(0, MAX_SUMMARY_CHARS) : null,
    lastCommitAt,
  };
}

/**
 * Membaca ringkasan status Git pada satu path repositori apabila file atau direktori .git valid berada di dalam repositori serta menolak pelaporan bersih saat git status gagal.
 */
async function loadRepoGitSummary(repoPath: string): Promise<WorkspaceGitSummary> {
  const gitPath = path.join(repoPath, ".git");
  if (!(await isRealPathInsideRoot(repoPath, gitPath))) {
    return createEmptyWorkspaceGitSummary();
  }

  const hasGit = await stat(gitPath)
    .then((info) => info.isDirectory() || info.isFile())
    .catch(() => false);
  if (!hasGit) return createEmptyWorkspaceGitSummary();

  const [rawStatus, rawLog] = await Promise.all([
    runGitCommand(repoPath, ["status", "--porcelain=v1", "--branch"]),
    runGitCommand(repoPath, ["log", "-1", "--format=%h%x1f%cI%x1f%s"]),
  ]);
  const statusInfo = parseGitStatusOutput(rawStatus);
  if (statusInfo === null) return createEmptyWorkspaceGitSummary();

  const commitInfo = parseGitLastCommit(rawLog);
  return {
    isRepo: true,
    branch: statusInfo.branch,
    isDirty: statusInfo.isDirty,
    dirtyCount: statusInfo.dirtyCount,
    lastCommitHash: commitInfo.lastCommitHash,
    lastCommitMessage: commitInfo.lastCommitMessage,
    lastCommitAt: commitInfo.lastCommitAt,
  };
}

const cachedReadRepoGitSummary = createTtlCache(
  loadRepoGitSummary,
  () => getRuntimeConfig().gitCacheTtlMs,
);

/**
 * Memindai subdirektori langsung di dalam project/ yang memiliki repositori Git dengan validasi realpath agar symlink tidak keluar batas direktori.
 */
async function loadProjectChildRepos(projectPath: string): Promise<ProjectChildRepo[]> {
  try {
    const entries = await readdir(projectPath, { withFileTypes: true });
    const subDirs = entries
      .filter((entry) => entry.isDirectory() && !entry.name.startsWith("."))
      .map((entry) => entry.name)
      .sort((a, b) => a.localeCompare(b));

    const results = await mapWithConcurrency(
      subDirs,
      getRuntimeConfig().workspaceScanConcurrency,
      async (subName): Promise<ProjectChildRepo | null> => {
        const subPath = path.join(projectPath, subName);
        if (!(await isRealPathInsideRoot(projectPath, subPath))) return null;
        const git = await cachedReadRepoGitSummary(subPath);
        return git.isRepo ? { subName, git } : null;
      },
    );

    return results.filter((item): item is ProjectChildRepo => item !== null);
  } catch {
    return [];
  }
}

const cachedReadProjectChildRepos = createTtlCache(
  loadProjectChildRepos,
  () => getRuntimeConfig().gitCacheTtlMs,
);

/**
 * Mengagregasi status repositori Git dari seluruh subdirektori project/* menjadi satu ringkasan folder project.
 */
function aggregateProjectGitSummary(
  ownGit: WorkspaceGitSummary,
  childRepos: ProjectChildRepo[],
): WorkspaceGitSummary {
  if (childRepos.length === 0) return ownGit;

  const sorted = [...childRepos].sort(
    (a, b) =>
      toEpochMs(b.git.lastCommitAt) - toEpochMs(a.git.lastCommitAt) ||
      b.git.dirtyCount - a.git.dirtyCount ||
      a.subName.localeCompare(b.subName),
  );
  const latest = sorted[0];
  const totalDirty = childRepos.reduce((sum, item) => sum + item.git.dirtyCount, 0) + ownGit.dirtyCount;
  const branchLabel =
    childRepos.length === 1
      ? latest.git.branch
      : `${latest.git.branch ?? "multi"} (+${childRepos.length - 1})`;
  const message = latest.git.lastCommitMessage
    ? childRepos.length > 1
      ? redactSensitiveText(`[${latest.subName}] ${latest.git.lastCommitMessage}`).slice(0, MAX_SUMMARY_CHARS)
      : latest.git.lastCommitMessage
    : ownGit.lastCommitMessage;

  return {
    isRepo: true,
    branch: branchLabel,
    isDirty: totalDirty > 0,
    dirtyCount: totalDirty,
    lastCommitHash: latest.git.lastCommitHash ?? ownGit.lastCommitHash,
    lastCommitMessage: message,
    lastCommitAt: latest.git.lastCommitAt ?? ownGit.lastCommitAt,
  };
}

/**
 * Memetakan aktivitas tulis atau eksekusi terminal terverifikasi dari transkrip tool call terhadap folder workspace.
 */
function collectMatchingFolderAgents(
  agents: RuntimeAgent[],
  ephemeralSubagents: RuntimeEphemeralSubagent[],
  workspaceToolEvents: WorkspaceToolEvent[],
  nowMs: number,
): {
  matchedByFolder: Map<string, MatchedFolderAgent>;
  agentEntries: WorkspaceActivityEntry[];
} {
  const matchedByFolder = new Map<string, MatchedFolderAgent>();
  const agentEntriesByKey = new Map<string, { entry: WorkspaceActivityEntry; isActive: boolean; timestampMs: number }>();

  const agentById = new Map(agents.map((agent) => [agent.id, agent]));
  const ephemeralByConvId = new Map(ephemeralSubagents.map((sub) => [sub.id, sub]));

  const registerMatch = (folderName: string, candidate: MatchedFolderAgent): void => {
    const existing = matchedByFolder.get(folderName);
    if (
      !existing ||
      (candidate.isActive && !existing.isActive) ||
      (candidate.isActive === existing.isActive && candidate.lastActiveMs > existing.lastActiveMs)
    ) {
      matchedByFolder.set(folderName, candidate);
    }
  };

  for (const event of workspaceToolEvents) {
    const agent = agentById.get(event.agentId);
    const ephemeral = ephemeralByConvId.get(event.conversationId);
    const isActorActive = Boolean(
      (agent && agent.status === "active" && (agent.activityKind === "coding" || agent.activityKind === "terminal")) ||
        (ephemeral && (ephemeral.activityKind === "coding" || ephemeral.activityKind === "terminal")),
    );
    const ageMs = Math.max(0, nowMs - event.timestampMs);
    const withinWriteWindow = isWithinManualWindow(event.timestampMs, nowMs);
    const withinActiveExecWindow = isActorActive && ageMs <= ACTIVE_AGENT_TOOL_WINDOW_MS;
    if (!withinWriteWindow && !withinActiveExecWindow) continue;

    const actorName = agent
      ? agent.nickname
        ? `${agent.name} (${agent.nickname})`
        : agent.name
      : ephemeral?.label ?? event.agentName;
    const rawActivity =
      event.kind === "write"
        ? event.targetFile
          ? `Menulis ${event.targetFile}`
          : `Memodifikasi file (${event.toolName})`
        : event.command
          ? `Menjalankan: ${event.command}`
          : "Menjalankan perintah terminal";
    const summary = redactSensitiveText(`${actorName}: ${rawActivity}`).slice(0, MAX_SUMMARY_CHARS);
    const timestampIso = toIsoTimestamp(event.timestampIso) ?? new Date(event.timestampMs || nowMs).toISOString();
    const kind = resolveWorkspaceFolderKind(event.folderName);

    registerMatch(event.folderName, {
      actorName,
      summary,
      timestampIso,
      isActive: isActorActive,
      lastActiveMs: event.timestampMs || nowMs,
    });

    const entryKey = `${event.agentId}::${event.folderName}`;
    const existingEntry = agentEntriesByKey.get(entryKey);
    if (
      !existingEntry ||
      (isActorActive && !existingEntry.isActive) ||
      (isActorActive === existingEntry.isActive && event.timestampMs >= existingEntry.timestampMs)
    ) {
      agentEntriesByKey.set(entryKey, {
        isActive: isActorActive,
        timestampMs: event.timestampMs,
        entry: {
          id: `agent-${event.agentId}-${event.folderName}`,
          folderName: event.folderName,
          folderKind: kind,
          category: resolveFolderActivityCategory(kind),
          source: "agent",
          actorName: redactSensitiveText(actorName),
          summary: redactSensitiveText(rawActivity).slice(0, MAX_SUMMARY_CHARS),
          timestamp: timestampIso,
        },
      });
    }
  }

  const agentEntries = Array.from(agentEntriesByKey.values()).map((item) => item.entry);
  return { matchedByFolder, agentEntries };
}

/**
 * Menyusun ringkasan deskriptif untuk aktivitas manual pengguna pada satu folder workspace.
 */
function buildManualSummary(
  folderName: string,
  git: WorkspaceGitSummary,
  itemCount: number | null,
  prev: FolderSignatureState | undefined,
): string {
  if (git.isRepo && prev && git.lastCommitHash && git.lastCommitHash !== prev.lastCommitHash) {
    const msg = git.lastCommitMessage ?? "commit baru";
    return redactSensitiveText(`Commit manual ${git.lastCommitHash}: ${msg}`).slice(0, MAX_SUMMARY_CHARS);
  }
  if (git.isRepo && git.isDirty) {
    return redactSensitiveText(
      `Perubahan manual pada ${folderName} (${git.dirtyCount} perubahan belum di-commit)`,
    ).slice(0, MAX_SUMMARY_CHARS);
  }
  return redactSensitiveText(
    `Pembaruan manual pada ${folderName}${itemCount !== null ? ` (${itemCount} item)` : ""}`,
  ).slice(0, MAX_SUMMARY_CHARS);
}

/**
 * Menyimpan entri aktivitas manual pengguna ke buffer riwayat terbatas tanpa duplikasi ID.
 */
function recordManualHistoryEntry(entry: WorkspaceActivityEntry): void {
  if (manualEventHistory.some((item) => item.id === entry.id)) return;
  manualEventHistory.unshift(entry);
  if (manualEventHistory.length > MAX_ACTIVITY_ENTRIES) {
    manualEventHistory.length = MAX_ACTIVITY_ENTRIES;
  }
}

/**
 * Mengevaluasi deteksi aktivitas manual pengguna berdasarkan perubahan signature folder dan ketiadaan agent target.
 */
function evaluateFolderManualActivity(
  folder: WorkspaceFolderItem,
  git: WorkspaceGitSummary,
  matchedAgent: MatchedFolderAgent | undefined,
  nowMs: number,
): { manualActivityActive: boolean; manualSummary: string | null } {
  const mtimeMs = toEpochMs(folder.updatedAt);
  const lastCommitMs = toEpochMs(git.lastCommitAt);
  const prev = folderSignatureMap.get(folder.name);
  const signatureChanged = prev
    ? prev.mtimeMs !== mtimeMs ||
      prev.dirtyCount !== git.dirtyCount ||
      prev.lastCommitHash !== git.lastCommitHash ||
      prev.itemCount !== folder.itemCount
    : false;

  const latestDiskChangeMs = Math.max(mtimeMs, lastCommitMs);
  const initialChangedAtMs =
    !matchedAgent && isWithinManualWindow(latestDiskChangeMs, nowMs) ? latestDiskChangeMs : 0;
  const changedAtMs = prev
    ? signatureChanged
      ? matchedAgent
        ? 0
        : nowMs
      : prev.changedAtMs
    : initialChangedAtMs;

  if (folderSignatureMap.has(folder.name)) {
    folderSignatureMap.delete(folder.name);
  }
  while (folderSignatureMap.size >= MAX_FOLDER_SIGNATURES) {
    const oldestKey = folderSignatureMap.keys().next().value;
    if (oldestKey === undefined) break;
    folderSignatureMap.delete(oldestKey);
  }
  folderSignatureMap.set(folder.name, {
    mtimeMs,
    dirtyCount: git.dirtyCount,
    lastCommitHash: git.lastCommitHash,
    itemCount: folder.itemCount,
    changedAtMs,
  });

  const hasRecentChange = isWithinManualWindow(changedAtMs, nowMs);
  const manualActivityActive = hasRecentChange && !matchedAgent;
  const shouldRecordEvent =
    manualActivityActive && (signatureChanged || (!prev && initialChangedAtMs > 0));
  const manualSummary = hasRecentChange
    ? buildManualSummary(folder.name, git, folder.itemCount, prev)
    : null;

  if (shouldRecordEvent && manualSummary) {
    const eventIso = new Date(changedAtMs).toISOString();
    recordManualHistoryEntry({
      id: `manual-${folder.name}-${changedAtMs}`,
      folderName: folder.name,
      folderKind: folder.kind,
      category: resolveFolderActivityCategory(folder.kind),
      source: "manual",
      actorName: "Pengguna (Manual)",
      summary: manualSummary,
      timestamp: eventIso,
    });
  }

  return { manualActivityActive, manualSummary };
}

/**
 * Membangun daftar aktivitas workspace terpadu dari Git, dokumentasi, Trash, folder, aktivitas manual, dan agent.
 */
function buildWorkspaceActivityEntries(
  folders: WorkspaceFolderItem[],
  childReposByFolder: Map<string, ProjectChildRepo[]>,
  matchedByFolder: Map<string, MatchedFolderAgent>,
  agentEntries: WorkspaceActivityEntry[],
  nowIso: string,
): WorkspaceActivityEntry[] {
  const entryMap = new Map<string, WorkspaceActivityEntry>();
  const addEntry = (entry: WorkspaceActivityEntry): void => {
    if (!entryMap.has(entry.id)) entryMap.set(entry.id, entry);
  };

  for (const entry of agentEntries) addEntry(entry);
  for (const entry of manualEventHistory) addEntry(entry);

  const registerGitEntries = (
    repoKey: string,
    folderName: string,
    folderKind: WorkspaceFolderKind,
    prefix: string,
    git: WorkspaceGitSummary,
    fallbackIso: string,
    matchedAgent: MatchedFolderAgent | undefined,
    isManual: boolean,
  ): void => {
    if (!git.isRepo) return;
    if (git.lastCommitAt && git.lastCommitHash) {
      addEntry({
        id: `git-commit-${repoKey}-${git.lastCommitHash}`,
        folderName,
        folderKind,
        category: "git",
        source: "system",
        actorName: "Git",
        summary: redactSensitiveText(
          `${prefix}Commit ${git.lastCommitHash} (${git.branch ?? "HEAD"}): ${git.lastCommitMessage ?? "(tanpa pesan)"}`,
        ).slice(0, MAX_SUMMARY_CHARS),
        timestamp: git.lastCommitAt,
      });
    }
    if (git.isDirty && git.dirtyCount > 0) {
      const dirtySource = matchedAgent ? "agent" : isManual ? "manual" : "system";
      const dirtyActor = matchedAgent
        ? matchedAgent.actorName
        : isManual
          ? "Pengguna (Manual)"
          : "Git Working Tree";
      const dirtyMs = Math.max(
        toEpochMs(fallbackIso),
        toEpochMs(git.lastCommitAt),
        matchedAgent ? toEpochMs(matchedAgent.timestampIso) : 0,
        isManual ? (folderSignatureMap.get(folderName)?.changedAtMs ?? 0) : 0,
      );
      const dirtyIso = dirtyMs > 0 ? new Date(dirtyMs).toISOString() : fallbackIso;
      addEntry({
        id: `git-dirty-${repoKey}`,
        folderName,
        folderKind,
        category: "git",
        source: dirtySource,
        actorName: redactSensitiveText(dirtyActor),
        summary: redactSensitiveText(
          `${prefix}${git.dirtyCount} perubahan belum di-commit pada branch ${git.branch ?? "HEAD"}`,
        ).slice(0, MAX_SUMMARY_CHARS),
        timestamp: dirtyIso,
      });
    }
  };

  for (const folder of folders) {
    const matchedAgent = matchedByFolder.get(folder.name);
    const folderIso = folder.updatedAt ?? folder.git.lastCommitAt ?? nowIso;
    const childRepos = childReposByFolder.get(folder.name) ?? [];

    if (childRepos.length > 0) {
      for (const child of childRepos) {
        registerGitEntries(
          `${folder.name}-${child.subName}`,
          folder.name,
          folder.kind,
          `[${child.subName}] `,
          child.git,
          folderIso,
          matchedAgent,
          folder.manualActivityActive,
        );
      }
    } else if (folder.git.isRepo) {
      registerGitEntries(
        folder.name,
        folder.name,
        folder.kind,
        "",
        folder.git,
        folderIso,
        matchedAgent,
        folder.manualActivityActive,
      );
    }

    if (folder.updatedAt) {
      const category = resolveFolderActivityCategory(folder.kind);
      const source = matchedAgent ? "agent" : folder.manualActivityActive ? "manual" : "system";
      const actorName = matchedAgent
        ? matchedAgent.actorName
        : folder.manualActivityActive
          ? "Pengguna (Manual)"
          : "Workspace";
      const summaryText =
        folder.kind === "trash"
          ? `Folder trash menyimpan ${folder.itemCount ?? 0} item`
          : category === "docs"
            ? `Pembaruan dokumentasi ${folder.name} (${folder.itemCount ?? 0} item)`
            : `Pembaruan folder ${folder.name} (${folder.itemCount ?? 0} item)`;

      addEntry({
        id: `folder-${folder.name}`,
        folderName: folder.name,
        folderKind: folder.kind,
        category,
        source,
        actorName: redactSensitiveText(actorName),
        summary: redactSensitiveText(summaryText).slice(0, MAX_SUMMARY_CHARS),
        timestamp: folder.updatedAt,
      });
    }
  }

  return Array.from(entryMap.values())
    .sort(
      (a, b) =>
        toEpochMs(b.timestamp) - toEpochMs(a.timestamp) || b.id.localeCompare(a.id),
    )
    .slice(0, MAX_ACTIVITY_ENTRIES);
}

/**
 * Memperkaya seluruh folder workspace dengan status Git, deteksi aktivitas manual pengguna, dan daftar aktivitas ringkas.
 */
export async function readWorkspaceActivities(
  workspacePath: string,
  folderResult: WorkspaceFoldersResult,
  agents: RuntimeAgent[],
  ephemeralSubagents: RuntimeEphemeralSubagent[],
  now: Date = new Date(),
  workspaceToolEvents: WorkspaceToolEvent[] = [],
): Promise<WorkspaceEnrichmentResult> {
  if (!folderResult.mounted) {
    return {
      folders: [],
      activities: {
        available: false,
        entries: [],
        note: "Mount workspace tidak terhubung sehingga aktivitas folder tidak tersedia.",
      },
    };
  }

  const nowMs = now.getTime();
  const nowIso = now.toISOString();
  const { matchedByFolder, agentEntries } = collectMatchingFolderAgents(
    agents,
    ephemeralSubagents,
    workspaceToolEvents,
    nowMs,
  );

  const childReposByFolder = new Map<string, ProjectChildRepo[]>();

  const enrichedFolders = await mapWithConcurrency(
    folderResult.folders,
    getRuntimeConfig().workspaceScanConcurrency,
    async (folder): Promise<WorkspaceFolderItem> => {
      const folderPath = path.join(workspacePath, folder.name);

      let gitSummary = createEmptyWorkspaceGitSummary();
      let hasChildGitRepo = false;
      if (folder.kind !== "trash" && (await isRealPathInsideRoot(workspacePath, folderPath))) {
        const ownGit = await cachedReadRepoGitSummary(folderPath);
        if (ownGit.isRepo) {
          gitSummary = ownGit;
        } else {
          const childRepos = await cachedReadProjectChildRepos(folderPath);
          if (childRepos.length > 0) {
            hasChildGitRepo = true;
            childReposByFolder.set(folder.name, childRepos);
            gitSummary = aggregateProjectGitSummary(ownGit, childRepos);
          }
        }
      }

      const resolvedKind = resolveWorkspaceFolderKind(folder.name, {
        hasDirectGit: folder.kind === "code" || gitSummary.isRepo,
        hasChildGitRepo,
      });
      const resolvedFolder: WorkspaceFolderItem =
        resolvedKind === folder.kind ? folder : { ...folder, kind: resolvedKind };

      const matchedAgent = matchedByFolder.get(resolvedFolder.name);
      const { manualActivityActive, manualSummary } = evaluateFolderManualActivity(
        resolvedFolder,
        gitSummary,
        matchedAgent,
        nowMs,
      );

      const lastActivitySource = matchedAgent
        ? "agent"
        : manualActivityActive
          ? "manual"
          : null;
      const fallbackGitSummary = gitSummary.isDirty
        ? `${gitSummary.dirtyCount} perubahan belum di-commit`
        : gitSummary.lastCommitMessage;
      const lastActivitySummary = matchedAgent
        ? matchedAgent.summary
        : manualActivityActive
          ? manualSummary
          : fallbackGitSummary;

      return {
        ...resolvedFolder,
        git: gitSummary,
        manualActivityActive,
        lastActivitySource,
        lastActivitySummary: lastActivitySummary
          ? redactSensitiveText(lastActivitySummary).slice(0, MAX_SUMMARY_CHARS)
          : null,
      };
    },
  );

  const entries = buildWorkspaceActivityEntries(
    enrichedFolders,
    childReposByFolder,
    matchedByFolder,
    agentEntries,
    nowIso,
  );

  return {
    folders: enrichedFolders,
    activities: {
      available: entries.length > 0,
      entries,
      note:
        entries.length > 0
          ? `Menampilkan ${entries.length} aktivitas folder kerja, Git, dokumentasi, dan Trash terbaru.`
          : "Belum ada aktivitas folder kerja atau repositori Git yang tercatat.",
    },
  };
}
