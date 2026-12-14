/**
 * Mendefinisikan status koneksi jujur antara backend dashboard dan mount host.
 */
export type ConnectionStatus = "connected" | "partial" | "empty" | "disconnected";

/**
 * Mendefinisikan status operasional agent berdasarkan pembacaan runtime aktual.
 */
export type AgentStatus = "active" | "idle";

/**
 * Mendefinisikan kondisi kesehatan operasional agent berdasarkan status transkrip, subagent, dan ringkasan sesi.
 */
export type AgentHealthState = "normal" | "error" | "killed";

/**
 * Mendefinisikan kategori aktivitas operasional agent berdasarkan pembacaan transkrip aktual.
 */
export type AgentActivityKind =
  | "idle"
  | "coding"
  | "reading"
  | "terminal"
  | "orchestrating"
  | "researching"
  | "thinking";

/**
 * Mendefinisikan jenis interaksi aktif antar-agent dari delegasi subagent atau pengiriman pesan.
 */
export type AgentInteractionKind = "delegation" | "message";

/**
 * Mendefinisikan klasifikasi hirarki agent sesuai Pasal 2 AGENTS.md.
 */
export type AgentHierarchyTier = "utama" | "orkestrator" | "pengawas" | "spesialis" | "otomatis";

/**
 * Mendefinisikan metadata koneksi mount host workspace dan runtime Antigravity.
 */
export interface RuntimeConnection {
  status: ConnectionStatus;
  workspaceMounted: boolean;
  runtimeMounted: boolean;
  message: string;
}

/**
 * Mendefinisikan kategori peran folder kerja pada root workspace.
 */
export type WorkspaceFolderKind =
  | "code"
  | "wiki_memory"
  | "wiki_knowledge"
  | "wiki_glosarium"
  | "trash"
  | "workspace";

/**
 * Mendefinisikan ringkasan status repositori Git pada satu folder workspace secara read-only.
 */
export interface WorkspaceGitSummary {
  isRepo: boolean;
  branch: string | null;
  isDirty: boolean;
  dirtyCount: number;
  lastCommitHash: string | null;
  lastCommitMessage: string | null;
  lastCommitAt: string | null;
  lastCommitAtWib: string | null;
}

/**
 * Mendefinisikan sumber pemicu aktivitas pada folder workspace.
 */
export type WorkspaceActivitySource = "agent" | "manual" | "system";

/**
 * Mendefinisikan kategori aktivitas workspace untuk pemetaan log dan panel pemantauan.
 */
export type WorkspaceActivityCategory = "git" | "wiki" | "trash" | "folder";

/**
 * Mendefinisikan satu entri ringkasan aktivitas pada folder workspace, Git, Wiki, atau Trash.
 */
export interface WorkspaceActivityEntry {
  id: string;
  folderName: string;
  folderKind: WorkspaceFolderKind;
  category: WorkspaceActivityCategory;
  source: WorkspaceActivitySource;
  actorName: string;
  summary: string;
  timestamp: string;
  timestampWib: string;
}

/**
 * Mendefinisikan metadata faktual satu folder kerja pada root workspace.
 */
export interface WorkspaceFolderItem {
  name: string;
  relativePath: string;
  updatedAt: string | null;
  updatedAtWib: string;
  itemCount: number | null;
  kind: WorkspaceFolderKind;
  git: WorkspaceGitSummary;
  manualActivityActive: boolean;
  lastActivitySource: "agent" | "manual" | null;
  lastActivitySummary: string | null;
}

/**
 * Mendefinisikan hasil pembacaan folder kerja root workspace beserta status mount.
 */
export interface WorkspaceFoldersResult {
  mounted: boolean;
  path: string;
  folders: WorkspaceFolderItem[];
}

/**
 * Mendefinisikan interaksi antar-agent terbaru untuk memicu animasi kunjungan pada visualisasi 3D.
 */
export interface AgentInteraction {
  targetAgentId: string;
  kind: AgentInteractionKind;
  summary: string;
  timestamp: string;
  timestampWib: string | null;
}

/**
 * Mendefinisikan data agent asli dari workspace beserta status aktivitas runtime aktual.
 */
export interface RuntimeAgent {
  id: string;
  name: string;
  nickname: string | null;
  role: string;
  tier: AgentHierarchyTier;
  status: AgentStatus;
  healthState: AgentHealthState;
  activityKind: AgentActivityKind;
  lastActiveAt: string | null;
  lastActiveAtWib: string | null;
  currentActivity: string | null;
  fullError: string | null;
  activeInteraction: AgentInteraction | null;
  undeliveredCount: number;
  targetFile: string | null;
  targetFolder: string | null;
  lastCommand: string | null;
  avgLatencyMs: number | null;
  lastThinking: string | null;
}

/**
 * Mendefinisikan satu titik data penggunaan token asli dari transkrip model.
 */
export interface TokenUsagePoint {
  timestamp: string;
  timestampWib: string;
  model: string;
  conversationId: string;
  parentConversationId: string | null;
  agentId: string;
  activeSession: boolean;
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  totalTokens: number;
}

/**
 * Mendefinisikan ringkasan penggunaan token dan rasio cache hit untuk satu model LLM.
 */
export interface ModelTokenBreakdown {
  model: string;
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  totalTokens: number;
  cacheHitRatio: number | null;
  calls: number;
}

/**
 * Mendefinisikan satu item langkah pada checklist milestone aktif.
 */
export interface ChecklistItem {
  title: string;
  status: string;
}

/**
 * Mendefinisikan checklist milestone aktif terbaru dari pemanggilan tool update_steps.
 */
export interface ActiveChecklist {
  title: string;
  items: ChecklistItem[];
}

/**
 * Mendefinisikan satu simpul pada pohon delegasi percakapan beserta metrik latensi langkah.
 */
export interface DelegationTreeNode {
  conversationId: string;
  parentConversationId: string | null;
  agentId: string;
  title: string;
  depth: number;
  status: string;
  avgStepLatencyMs: number | null;
  stepCount: number;
}

/**
 * Mendefinisikan status notifikasi saat agent menunggu persetujuan atau jawaban pengguna.
 */
export interface PendingFeedbackState {
  active: boolean;
  reason: string | null;
  updatedAtWib: string | null;
}

/**
 * Mendefinisikan ringkasan progres satu sesi percakapan dari transkrip runtime.
 */
export interface ProgressItem {
  id: string;
  label: string;
  status: string;
  completedSteps: number;
  totalSteps: number;
  percentage: number;
  updatedAt: string;
  updatedAtWib: string;
  source: string;
}

/**
 * Mendefinisikan satu entri log terstruktur dari aktivitas runtime.
 */
export interface LogEntry {
  id: string;
  timestamp: string;
  timestampWib: string;
  level: string;
  source: string;
  agentId: string;
  agentName: string;
  conversationId: string;
  sessionLabel: string;
  message: string;
}

/**
 * Mendefinisikan satu entri riwayat aktivitas workspace dari history.jsonl.
 */
export interface HistoryEntry {
  id: string;
  title: string;
  status: string;
  updatedAt: string | null;
  updatedAtWib: string;
  source: string;
}

/**
 * Mendefinisikan ringkasan metrik telemetri untuk widget utama dan halaman pemantauan.
 */
export interface TelemetrySummary {
  totalAgents: number;
  activeAgents: number;
  idleAgents: number;
  serverFolderCount: number;
  tokenUsage: {
    available: boolean;
    totalTokens: number | null;
    note: string;
  };
  progress: {
    available: boolean;
    percentage: number | null;
    summary: string;
  };
  runtimeSummary: string;
}

/**
 * Mendefinisikan subagent efemeral atau instans aktif tambahan yang sedang berjalan secara paralel.
 */
export interface RuntimeEphemeralSubagent {
  id: string;
  agentType: string;
  label: string;
  parentAgentId: string | null;
  role: string | null;
  activityKind: AgentActivityKind;
  currentActivity: string | null;
  targetFolder: string | null;
  healthState: AgentHealthState;
}

/**
 * Mendefinisikan pengenal tahap siklus alur kerja agent sesuai Pasal 1 AGENTS.md.
 */
export type WorkflowStageId =
  | "idle"
  | "prompt"
  | "delegation"
  | "orchestration"
  | "execution"
  | "reporting"
  | "delivery"
  | "memory";

/**
 * Mendefinisikan status siklus alur kerja aktif yang terdeteksi dari aktivitas runtime seluruh agent.
 */
export interface WorkflowCycleState {
  active: boolean;
  currentStage: WorkflowStageId;
  stageNumber: number;
  stageLabel: string;
  completedStages: WorkflowStageId[];
}

/**
 * Mendefinisikan kontrak snapshot penuh yang dikembalikan oleh API runtime dan SSE stream.
 */
export interface RuntimeSnapshot {
  generatedAt: string;
  generatedAtWib: string;
  connection: RuntimeConnection;
  workspaceFolders: WorkspaceFolderItem[];
  agents: RuntimeAgent[];
  ephemeralSubagents: RuntimeEphemeralSubagent[];
  telemetry: TelemetrySummary;
  tokenUsage: {
    available: boolean;
    series: TokenUsagePoint[];
    cacheHitRatio: number | null;
    modelBreakdown: ModelTokenBreakdown[];
    activeSessionId: string | null;
    activeSessionTitle: string | null;
    activeConversationCount: number;
    note: string;
  };
  progress: {
    available: boolean;
    items: ProgressItem[];
    note: string;
  };
  logs: {
    available: boolean;
    entries: LogEntry[];
    note: string;
  };
  history: {
    available: boolean;
    entries: HistoryEntry[];
    note: string;
  };
  workspaceActivities: {
    available: boolean;
    entries: WorkspaceActivityEntry[];
    note: string;
  };
  workflowCycle: WorkflowCycleState;
  activeChecklist: ActiveChecklist | null;
  activeTaskTitle: string | null;
  delegationTree: DelegationTreeNode[];
  pendingFeedback: PendingFeedbackState;
}
