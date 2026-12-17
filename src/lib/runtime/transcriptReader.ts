import path from "node:path";
import type { ConversationSummaryRecord } from "./conversationSummaryReader";
import { resolveRootConversationId } from "./delegationTreeBuilder";
import { isFiniteNumber, parseJsonLines, readCachedParsedFile } from "./fileCacheReader";
import { isRealPathInsideRoot, toIsoTimestamp } from "./format";
import type { RuntimeConfig } from "./runtimeConfig";
import type {
  AskQuestionCandidate,
  BrainDirEntry,
  BrainTranscriptSummary,
  ChecklistCandidate,
} from "./runtimeReaderTypes";
import {
  buildStructuredLogMessage,
  computeAvgStepLatencyMs,
  extractLatestChecklist,
  extractPendingAskQuestion,
  extractWorkspaceToolEvents,
  normalizeModelName,
  redactSensitiveText,
  resolveLogLevel,
  toEpochMs,
  toOptionalString,
  type RawTranscriptLine,
  type WorkspaceToolEvent,
} from "./runtimeTranscriptHelpers";
import { calculateTotalTokens } from "./tokenMetrics";
import type { HistoryEntry, LogEntry, ProgressItem, TokenUsagePoint } from "./types";

interface RawHistoryLine {
  display?: string;
  timestamp?: number;
  workspace?: string;
  conversationId?: string;
  type?: string;
}

/**
 * Menyimpan hasil agregasi pembacaan seluruh transkrip brain/.
 */
export interface TranscriptAggregationResult {
  tokenSeries: TokenUsagePoint[];
  progressItems: ProgressItem[];
  logEntries: LogEntry[];
  workspaceToolEvents: WorkspaceToolEvent[];
  transcriptSummaryMap: Map<string, BrainTranscriptSummary>;
  brainLastValidModel: Map<string, string>;
  checklistCandidates: ChecklistCandidate[];
  askQuestionCandidates: AskQuestionCandidate[];
}

/**
 * Mengumpulkan metrik langkah dan pemakaian token dari baris transkrip satu brain.
 */
function collectTranscriptLineMetrics(
  lines: RawTranscriptLine[],
  brainId: string,
  brainMtimeMs: number,
  parentConversationId: string | null,
  agentId: string,
  tokenSeries: TokenUsagePoint[],
): {
  completedSteps: number;
  lastTimestampIso: string;
  lastStatus: string;
  lastValidModelInTranscript: string | null;
} {
  let completedSteps = 0;
  let lastTimestampIso = new Date(brainMtimeMs).toISOString();
  let lastStatus = "UNKNOWN";
  let lastValidModelInTranscript: string | null = null;

  for (let lineIdx = 0; lineIdx < lines.length; lineIdx += 1) {
    const line = lines[lineIdx];
    const createdAt = toOptionalString(line.created_at);
    const iso = (createdAt ? toIsoTimestamp(createdAt) : null) ?? lastTimestampIso;
    lastTimestampIso = iso;
    const status = toOptionalString(line.status);
    if (status) lastStatus = status;
    if (status === "DONE") completedSteps += 1;

    const lineModel = normalizeModelName(line.model);
    if (lineModel && lineModel !== "unknown-model") {
      lastValidModelInTranscript = lineModel;
    }

    if (
      toOptionalString(line.type) === "PLANNER_RESPONSE" &&
      (isFiniteNumber(line.input_tokens) ||
        isFiniteNumber(line.output_tokens) ||
        isFiniteNumber(line.cache_read_tokens))
    ) {
      const inputTokens = isFiniteNumber(line.input_tokens) ? Math.max(0, line.input_tokens) : 0;
      const outputTokens = isFiniteNumber(line.output_tokens) ? Math.max(0, line.output_tokens) : 0;
      const cacheReadTokens = isFiniteNumber(line.cache_read_tokens)
        ? Math.max(0, line.cache_read_tokens)
        : 0;
      tokenSeries.push({
        timestamp: iso,
        model: lineModel ?? lastValidModelInTranscript ?? "",
        conversationId: brainId,
        parentConversationId,
        agentId,
        activeSession: false,
        inputTokens,
        outputTokens,
        cacheReadTokens,
        totalTokens: calculateTotalTokens(inputTokens, outputTokens, cacheReadTokens),
      });
    }
  }

  return { completedSteps, lastTimestampIso, lastStatus, lastValidModelInTranscript };
}

/**
 * Menambahkan entri log terstruktur terbaru dari transkrip satu brain ke daftar log global.
 */
function appendBrainLogEntries(
  lines: RawTranscriptLine[],
  brainId: string,
  brainMtimeMs: number,
  maxLogEntries: number,
  agentId: string,
  agentName: string,
  sessionLabel: string,
  logEntries: LogEntry[],
): void {
  const recentLogLines = maxLogEntries > 0 ? lines.slice(-maxLogEntries) : [];
  const logBaseIndex = Math.max(0, lines.length - recentLogLines.length);
  let logLastIso = new Date(brainMtimeMs).toISOString();
  for (let idx = 0; idx < recentLogLines.length; idx += 1) {
    const line = recentLogLines[idx];
    const createdAt = toOptionalString(line.created_at);
    logLastIso = (createdAt ? toIsoTimestamp(createdAt) : null) ?? logLastIso;
    logEntries.push({
      id: `${brainId}-${line.step_index ?? "na"}-${logBaseIndex + idx}`,
      timestamp: logLastIso,
      level: resolveLogLevel(line),
      source: toOptionalString(line.source) ?? "RUNTIME",
      agentId,
      agentName,
      conversationId: brainId,
      sessionLabel,
      message: buildStructuredLogMessage(line),
    });
  }
}

/**
 * Membaca transkrip langkah pada satu direktori brain untuk mengumpulkan token usage, progres, log, tool event, checklist, dan latensi.
 */
export async function readBrainTranscript(
  brainId: string,
  brainPath: string,
  brainMtimeMs: number,
  maxFileCache: number,
  maxLogEntries: number,
  summary: ConversationSummaryRecord | undefined,
  parentConversationId: string | null,
  agentId: string,
  agentName: string,
  workspaceFolderSet: Set<string>,
  tokenSeries: TokenUsagePoint[],
  progressItems: ProgressItem[],
  logEntries: LogEntry[],
  workspaceToolEvents: WorkspaceToolEvent[],
  transcriptSummaryMap: Map<string, BrainTranscriptSummary>,
  brainLastValidModel: Map<string, string>,
  checklistCandidates: ChecklistCandidate[],
  askQuestionCandidates: AskQuestionCandidate[],
): Promise<void> {
  const transcriptPath = path.join(brainPath, ".system_generated", "logs", "transcript.jsonl");
  if (!(await isRealPathInsideRoot(brainPath, transcriptPath))) return;
  const cached = await readCachedParsedFile(
    transcriptPath,
    (raw) => parseJsonLines<RawTranscriptLine>(raw),
    maxFileCache,
  );
  if (!cached || cached.value.length === 0) return;

  const lines = cached.value;
  const { completedSteps, lastTimestampIso, lastStatus, lastValidModelInTranscript } =
    collectTranscriptLineMetrics(
      lines,
      brainId,
      brainMtimeMs,
      parentConversationId,
      agentId,
      tokenSeries,
    );

  if (lastValidModelInTranscript) {
    brainLastValidModel.set(brainId, lastValidModelInTranscript);
  }

  const rawTitle = summary?.title
    ? redactSensitiveText(summary.title.replace(/\s+/g, " ").trim())
    : null;
  const humanTitle = rawTitle && rawTitle.length > 0 ? rawTitle.slice(0, 120) : null;
  const sessionLabel =
    rawTitle && rawTitle.length > 0 ? rawTitle.slice(0, 80) : `Sesi ${brainId.slice(0, 8)}`;

  appendBrainLogEntries(
    lines,
    brainId,
    brainMtimeMs,
    maxLogEntries,
    agentId,
    agentName,
    sessionLabel,
    logEntries,
  );

  const toolEvents = extractWorkspaceToolEvents(
    lines,
    brainId,
    agentId,
    agentName,
    new Date(brainMtimeMs).toISOString(),
    workspaceFolderSet,
  );
  for (const event of toolEvents) {
    workspaceToolEvents.push(event);
  }

  const totalSteps = lines.length;
  const percentage = Math.round((completedSteps / totalSteps) * 100);
  const avgStepLatencyMs = computeAvgStepLatencyMs(lines);

  transcriptSummaryMap.set(brainId, {
    avgStepLatencyMs,
    stepCount: totalSteps,
    lastStatus,
    lastTimestampIso,
  });

  progressItems.push({
    id: brainId,
    label: humanTitle || `Sesi ${brainId.slice(0, 8)}`,
    status: lastStatus,
    completedSteps,
    totalSteps,
    percentage,
    updatedAt: lastTimestampIso,
    source: `brain/${brainId.slice(0, 8)}`,
  });

  const checklist = extractLatestChecklist(lines, humanTitle || `Checklist ${brainId.slice(0, 8)}`);
  if (checklist) {
    checklistCandidates.push({
      checklist: checklist.checklist,
      timestampMs: checklist.timestampMs || brainMtimeMs,
    });
  }

  const lastLine = lines[lines.length - 1];
  const canAskFeedback =
    !summary?.killed && lastLine?.status !== "ERROR" && lastLine?.status !== "INVALID";
  const pendingAsk = canAskFeedback ? extractPendingAskQuestion(lines, lastTimestampIso) : null;
  if (pendingAsk) {
    askQuestionCandidates.push({
      brainId,
      reason: pendingAsk.reason,
      timestampIso: pendingAsk.timestampIso,
    });
  }
}

/**
 * Mengagregasi seluruh file transcript.jsonl dari daftar direktori brain secara paralel.
 */
export async function readAllBrainTranscripts(
  brainRoot: string,
  allBrains: BrainDirEntry[],
  summaryMap: Map<string, ConversationSummaryRecord>,
  parentByConversationId: Map<string, string>,
  conversationToAgentId: Map<string, string>,
  agentNameMap: ReadonlyMap<string, string>,
  workspaceFolderSet: Set<string>,
  config: RuntimeConfig,
): Promise<TranscriptAggregationResult> {
  const tokenSeries: TokenUsagePoint[] = [];
  const progressItems: ProgressItem[] = [];
  const logEntries: LogEntry[] = [];
  const workspaceToolEvents: WorkspaceToolEvent[] = [];
  const transcriptSummaryMap = new Map<string, BrainTranscriptSummary>();
  const brainLastValidModel = new Map<string, string>();
  const checklistCandidates: ChecklistCandidate[] = [];
  const askQuestionCandidates: AskQuestionCandidate[] = [];

  await Promise.all(
    allBrains.map((brain) => {
      const summary = summaryMap.get(brain.id);
      const parentId =
        summary?.parentConversationId ?? parentByConversationId.get(brain.id) ?? null;
      const agentId =
        conversationToAgentId.get(brain.id) ??
        summary?.agentName ??
        (parentId ? "subagent" : "coordinator-agent");
      const agentName = agentNameMap.get(agentId) ?? summary?.agentName ?? agentId;
      return readBrainTranscript(
        brain.id,
        path.join(brainRoot, brain.id),
        brain.mtimeMs,
        config.maxFileCache,
        config.maxLogEntries,
        summary,
        parentId,
        agentId,
        agentName,
        workspaceFolderSet,
        tokenSeries,
        progressItems,
        logEntries,
        workspaceToolEvents,
        transcriptSummaryMap,
        brainLastValidModel,
        checklistCandidates,
        askQuestionCandidates,
      );
    }),
  );

  return {
    tokenSeries,
    progressItems,
    logEntries,
    workspaceToolEvents,
    transcriptSummaryMap,
    brainLastValidModel,
    checklistCandidates,
    askQuestionCandidates,
  };
}

/**
 * Mewarisi label model valid terakhir dari transkrip yang sama atau sibling dalam pohon sesi sebelum fallback ke unknown-model.
 */
export function assignFallbackTokenModels(
  tokenSeries: TokenUsagePoint[],
  brainLastValidModel: Map<string, string>,
  summaryMap: Map<string, ConversationSummaryRecord>,
  parentByConversationId: Map<string, string>,
  brainDirMap: Map<string, BrainDirEntry>,
  transcriptSummaryMap: Map<string, BrainTranscriptSummary>,
): void {
  const rootLastValidModel = new Map<string, { model: string; timestampMs: number }>();
  for (const [convId, model] of brainLastValidModel.entries()) {
    const rootId = resolveRootConversationId(convId, summaryMap, parentByConversationId);
    const tsMs = Math.max(
      brainDirMap.get(convId)?.mtimeMs ?? 0,
      toEpochMs(transcriptSummaryMap.get(convId)?.lastTimestampIso),
    );
    const existing = rootLastValidModel.get(rootId);
    if (!existing || tsMs >= existing.timestampMs) {
      rootLastValidModel.set(rootId, { model, timestampMs: tsMs });
    }
  }
  for (const point of tokenSeries) {
    if (point.model.length > 0) continue;
    const rootId = resolveRootConversationId(
      point.conversationId,
      summaryMap,
      parentByConversationId,
    );
    point.model =
      brainLastValidModel.get(point.conversationId) ??
      rootLastValidModel.get(rootId)?.model ??
      "unknown-model";
  }
}

/**
 * Membaca file history.jsonl pada mount runtime untuk mendapatkan riwayat interaksi terbaru.
 */
export async function readHistoryEntries(
  runtimePath: string,
  config: RuntimeConfig,
): Promise<HistoryEntry[]> {
  const historyPath = path.join(runtimePath, "history.jsonl");
  if (!(await isRealPathInsideRoot(runtimePath, historyPath))) return [];
  const cached = await readCachedParsedFile(
    historyPath,
    (raw) => parseJsonLines<RawHistoryLine>(raw),
    config.maxFileCache,
  );
  if (!cached) return [];

  return cached.value
    .slice(-config.maxHistoryEntries)
    .reverse()
    .map((item, index): HistoryEntry => {
      const iso =
        isFiniteNumber(item.timestamp) && item.timestamp > 0
          ? toIsoTimestamp(item.timestamp)
          : null;
      const workspace = toOptionalString(item.workspace);
      const workspaceName = workspace ? path.basename(workspace) : "unknown";
      const conversationId = toOptionalString(item.conversationId);
      const displayTitle = toOptionalString(item.display) ?? "(tanpa judul)";
      const itemType = toOptionalString(item.type);
      return {
        id: conversationId ? `${conversationId}-${index}` : `history-${index}`,
        title: redactSensitiveText(displayTitle).slice(0, 140),
        status: itemType === "slash_command" ? "command" : "recorded",
        updatedAt: iso,
        source: workspaceName,
      };
    });
}
