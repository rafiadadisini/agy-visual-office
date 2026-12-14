import { watch, type FSWatcher } from "node:fs";
import { readdir, realpath, stat } from "node:fs/promises";
import path from "node:path";
import { directoryExists, formatWibTimestamp, getWorkspaceMountPath } from "./format";
import { getRuntimeConfig } from "./runtimeConfig";
import { createTtlCache } from "./ttlCache";
import type {
  WorkspaceFolderItem,
  WorkspaceFolderKind,
  WorkspaceFoldersResult,
  WorkspaceGitSummary,
} from "./types";

const EXCLUDED_FOLDERS = new Set<string>([".agents", ".creadentials", ".git"]);
const ALLOWED_ROOT_SYMLINK_FOLDERS = new Set<string>(["storage"]);
const WORKSPACE_WATCH_DEBOUNCE_MS = 120;

interface SharedWorkspaceWatcher {
  watcher: FSWatcher;
  listeners: Set<() => void>;
  debounceTimer: ReturnType<typeof setTimeout> | null;
  closed: boolean;
}

const sharedWorkspaceWatchers = new Map<string, SharedWorkspaceWatcher>();

const WORKSPACE_FOLDER_KIND_MAP: Record<string, WorkspaceFolderKind> = {
  "wiki-memory": "wiki_memory",
  "wiki-knowledge": "wiki_knowledge",
  "wiki-glosarium": "wiki_glosarium",
  trash: "trash",
  "newagy-dash": "code",
  project: "code",
  scripts: "code",
};

/**
 * Memetakan nama folder root workspace menjadi kategori peran WorkspaceFolderKind.
 */
export function resolveWorkspaceFolderKind(name: string): WorkspaceFolderKind {
  return WORKSPACE_FOLDER_KIND_MAP[name] ?? "workspace";
}

/**
 * Mengembalikan objek ringkasan Git kosong sebagai nilai default aman sebelum pengayaan.
 */
export function createEmptyWorkspaceGitSummary(): WorkspaceGitSummary {
  return {
    isRepo: false,
    branch: null,
    isDirty: false,
    dirtyCount: 0,
    lastCommitHash: null,
    lastCommitMessage: null,
    lastCommitAt: null,
    lastCommitAtWib: null,
  };
}

/**
 * Menghitung jumlah item level atas pada sebuah direktori secara aman tanpa menghentikan proses jika akses gagal.
 */
async function countTopLevelItems(folderPath: string): Promise<number | null> {
  try {
    const entries = await readdir(folderPath);
    return entries.length;
  } catch {
    return null;
  }
}

/**
 * Memvalidasi apakah path target hasil resolusi realpath tetap berada di dalam batas direktori root workspace.
 */
function isResolvedPathInsideRoot(resolvedRoot: string, resolvedTarget: string): boolean {
  return resolvedTarget === resolvedRoot || resolvedTarget.startsWith(resolvedRoot + path.sep);
}

/**
 * Membaca direktori kerja non-tersembunyi pada root workspace langsung dari sistem file dengan validasi realpath symlink.
 */
async function loadWorkspaceFolders(workspacePath: string): Promise<WorkspaceFoldersResult> {
  const mounted = await directoryExists(workspacePath);
  if (!mounted) {
    return { mounted: false, path: workspacePath, folders: [] };
  }

  try {
    const resolvedRoot = await realpath(workspacePath).catch(() => path.resolve(workspacePath));
    const entries = await readdir(workspacePath, { withFileTypes: true });
    const candidateEntries = entries
      .filter(
        (entry) =>
          (entry.isDirectory() || entry.isSymbolicLink()) &&
          !entry.name.startsWith(".") &&
          !EXCLUDED_FOLDERS.has(entry.name),
      )
      .sort((a, b) => a.name.localeCompare(b.name));

    const resolvedFolders = await Promise.all(
      candidateEntries.map(async (entry): Promise<WorkspaceFolderItem | null> => {
        const name = entry.name;
        const fullPath = path.join(workspacePath, name);
        const realTarget = await realpath(fullPath).catch(() => null);
        if (!realTarget) return null;

        const insideRoot = isResolvedPathInsideRoot(resolvedRoot, realTarget);
        if (!insideRoot && !(entry.isSymbolicLink() && ALLOWED_ROOT_SYMLINK_FOLDERS.has(name))) {
          return null;
        }

        const info = await stat(realTarget).catch(() => null);
        if (!info?.isDirectory()) return null;

        const itemCount = await countTopLevelItems(realTarget);
        const updatedAt = info.mtime.toISOString();
        return {
          name,
          relativePath: `./${name}`,
          updatedAt,
          updatedAtWib: formatWibTimestamp(info.mtime),
          itemCount,
          kind: resolveWorkspaceFolderKind(name),
          git: createEmptyWorkspaceGitSummary(),
          manualActivityActive: false,
          lastActivitySource: null,
          lastActivitySummary: null,
        };
      }),
    );

    const folders = resolvedFolders.filter(
      (item): item is WorkspaceFolderItem => item !== null,
    );

    return { mounted: true, path: workspacePath, folders };
  } catch {
    return { mounted: true, path: workspacePath, folders: [] };
  }
}

const cachedReadWorkspaceFolders = createTtlCache(
  loadWorkspaceFolders,
  () => getRuntimeConfig().cacheTtlMs,
);

/**
 * Memetakan seluruh direktori kerja non-tersembunyi pada root workspace dengan TTL cache dan in-flight coalescing.
 */
export async function readWorkspaceFolders(
  workspacePath: string = getWorkspaceMountPath(),
): Promise<WorkspaceFoldersResult> {
  return cachedReadWorkspaceFolders(workspacePath);
}

/**
 * Menghapus cache daftar folder root workspace untuk path tertentu atau seluruh cache jika path tidak diberikan.
 */
export function invalidateWorkspaceFoldersCache(workspacePath?: string): void {
  cachedReadWorkspaceFolders.invalidate(workspacePath);
}

/**
 * Menutup dan membersihkan instans FSWatcher bersama serta membatalkan timer debounce terkait.
 */
function closeSharedWorkspaceWatcher(watchKey: string, entry: SharedWorkspaceWatcher): void {
  if (entry.closed) return;
  entry.closed = true;
  if (entry.debounceTimer) {
    clearTimeout(entry.debounceTimer);
    entry.debounceTimer = null;
  }
  entry.listeners.clear();
  if (sharedWorkspaceWatchers.get(watchKey) === entry) {
    sharedWorkspaceWatchers.delete(watchKey);
  }
  try {
    entry.watcher.close();
  } catch {
    // Mengabaikan kegagalan penutupan FSWatcher yang sudah berhenti.
  }
}

/**
 * Memantau perubahan folder pada root workspace menggunakan satu FSWatcher bersama berbasis reference count dan debounce.
 */
export function subscribeWorkspaceFolderChanges(
  onChange: () => void,
  workspacePath: string = getWorkspaceMountPath(),
): () => void {
  const watchKey = path.resolve(workspacePath);
  let entry = sharedWorkspaceWatchers.get(watchKey);

  if (!entry || entry.closed) {
    let watcher: FSWatcher;
    try {
      watcher = watch(watchKey, () => {
        if (!entry || entry.closed) return;
        if (entry.debounceTimer) clearTimeout(entry.debounceTimer);
        entry.debounceTimer = setTimeout(() => {
          if (!entry || entry.closed) return;
          entry.debounceTimer = null;
          invalidateWorkspaceFoldersCache(workspacePath);
          if (watchKey !== workspacePath) {
            invalidateWorkspaceFoldersCache(watchKey);
          }
          for (const listener of Array.from(entry.listeners)) {
            try {
              listener();
            } catch {
              // Mengisolasi error listener agar tidak memutus notifikasi pelanggan lain.
            }
          }
        }, WORKSPACE_WATCH_DEBOUNCE_MS);
      });
    } catch {
      return () => {};
    }

    const createdEntry: SharedWorkspaceWatcher = {
      watcher,
      listeners: new Set<() => void>(),
      debounceTimer: null,
      closed: false,
    };
    entry = createdEntry;
    sharedWorkspaceWatchers.set(watchKey, createdEntry);

    watcher.on("error", () => {
      closeSharedWorkspaceWatcher(watchKey, createdEntry);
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
      closeSharedWorkspaceWatcher(watchKey, activeEntry);
    }
  };
}
