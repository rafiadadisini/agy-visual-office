import type { ConversationSummaryRecord } from "./conversationSummaryReader";
import type { WorkspaceToolEvent } from "./runtimeTranscriptHelpers";
import type {
  ActiveChecklist,
  AgentActivityKind,
  AgentHealthState,
  AgentInteraction,
  DelegationTreeNode,
  HistoryEntry,
  LogEntry,
  PendingFeedbackState,
  ProgressItem,
  RuntimeEphemeralSubagent,
  TokenUsagePoint,
} from "./types";

export const SUBAGENT_MID_TASK_WINDOW_MS = 180_000;
export const STAT_CONCURRENCY_LIMIT = 8;
export const MAX_TRAVERSAL_DEPTH = 12;
export const MAX_TRAVERSED_CONVERSATIONS = 256;

/**
 * Mendefinisikan status aktivitas runtime lengkap yang terdeteksi untuk satu agent tertentu.
 */
export interface ObservedAgentActivity {
  isActive: boolean;
  isStrictlyRunning?: boolean;
  discoveredRole?: string | null;
  healthState: AgentHealthState;
  activityKind: AgentActivityKind;
  lastActiveAt: string | null;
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
 * Mendefinisikan hasil agregasi data operasional asli dari direktori runtime Antigravity.
 */
export interface RuntimeObservation {
  mounted: boolean;
  agentActivities: Map<string, ObservedAgentActivity>;
  ephemeralSubagents: RuntimeEphemeralSubagent[];
  tokenSeries: TokenUsagePoint[];
  activeSessionId: string | null;
  activeSessionTitle: string | null;
  activeConversationCount: number;
  progressItems: ProgressItem[];
  logEntries: LogEntry[];
  historyEntries: HistoryEntry[];
  workspaceToolEvents: WorkspaceToolEvent[];
  activeChecklist: ActiveChecklist | null;
  activeTaskTitle: string | null;
  delegationTree: DelegationTreeNode[];
  pendingFeedback: PendingFeedbackState;
}

/**
 * Menyimpan identitas direktori brain beserta waktu modifikasi terakhir.
 */
export interface BrainDirEntry {
  id: string;
  mtimeMs: number;
}

/**
 * Menyimpan metadata mentah subagent yang ditemukan dari file deskriptor JSON.
 */
export interface SubagentRecord {
  subagentId: string;
  parentBrainId: string;
  agentId: string;
  state: string | undefined;
  role: string | undefined;
  mtimeMs: number;
}

/**
 * Menyimpan hasil evaluasi status dan aktivitas satu subagent.
 */
export interface EvaluatedSubagent {
  record: SubagentRecord;
  agentId: string;
  subagentId: string;
  isStrictlyRunning: boolean;
  activity: ObservedAgentActivity;
}

/**
 * Menyimpan ringkasan metrik transkrip per direktori percakapan brain.
 */
export interface BrainTranscriptSummary {
  avgStepLatencyMs: number | null;
  stepCount: number;
  lastStatus: string;
  lastTimestampIso: string;
}

/**
 * Menyimpan kandidat checklist beserta stempel waktu penemuannya.
 */
export interface ChecklistCandidate {
  checklist: ActiveChecklist;
  timestampMs: number;
}

/**
 * Menyimpan kandidat pertanyaan ask_user yang berpotensi menunggu respons pengguna.
 */
export interface AskQuestionCandidate {
  brainId: string;
  reason: string;
  timestampIso: string;
}

/**
 * Menyimpan hasil penelusuran hierarki percakapan dan peta relasi parent-child.
 */
export interface ConversationHierarchyContext {
  subagentRecords: SubagentRecord[];
  subagentConversationIds: Set<string>;
  parentBrainIdsWithSubagents: Set<string>;
  conversationToAgentId: Map<string, string>;
  parentByConversationId: Map<string, string>;
  brainDirMap: Map<string, BrainDirEntry>;
  allBrains: BrainDirEntry[];
  allConversationIds: string[];
  summaryMap: Map<string, ConversationSummaryRecord>;
}
