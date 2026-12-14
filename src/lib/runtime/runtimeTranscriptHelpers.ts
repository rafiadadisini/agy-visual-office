import path from "node:path";
import { formatWibTimestamp, toIsoTimestamp } from "./format";
import type {
  ActiveChecklist,
  AgentActivityKind,
  AgentInteraction,
  ChecklistItem,
} from "./types";

export const INTERACTION_ACTIVE_WINDOW_MS = 25_000;
const MAX_STEP_LATENCY_MS = 600_000;
const MAX_THINKING_CHARS = 320;
const MAX_COMMAND_CHARS = 200;
const MAX_INTERACTION_SUMMARY_CHARS = 120;
const MAX_LOG_TOOL_CALLS = 3;
const MAX_LOG_TOOL_TARGET_CHARS = 64;
const MAX_LOG_ERROR_CHARS = 200;

const WORKSPACE_WRITE_TOOL_NAMES = new Set<string>([
  "write_file",
  "edit_file",
  "replace_file_content",
  "write_to_file",
  "generate_image",
]);

const WORKSPACE_EXEC_TOOL_NAMES = new Set<string>(["run_command"]);

const SENSITIVE_TEXT_PATTERNS: Array<[RegExp, string]> = [
  [/-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z0-9 ]*PRIVATE KEY-----/g, "[REDACTED_PRIVATE_KEY]"],
  [/-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----[^\r\n]*/g, "[REDACTED_PRIVATE_KEY]"],
  [/\bBearer\s+[A-Za-z0-9\-._~+/]+=*/gi, "Bearer [REDACTED]"],
  [/\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b/g, "[REDACTED_JWT]"],
  [/\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/g, "[REDACTED_AWS_KEY]"],
  [/\bsk-[A-Za-z0-9_-]{12,}/g, "[REDACTED]"],
  [/\bAIza[0-9A-Za-z_-]{16,}/g, "[REDACTED]"],
  [/\bgh[pousr]_[A-Za-z0-9]{16,}/g, "[REDACTED]"],
  [
    /\b((?:https?|postgres(?:ql)?|mongodb(?:\+srv)?|mysql|redis(?:s)?|amqp(?:s)?):\/\/)([^:\s/@]+):([^@\s]+)@/gi,
    "$1[REDACTED]@",
  ],
  [
    /\b(["']?(?:authorization|x-api-key|cookie|set-cookie)["']?\s*[:=]\s*)(["'])((?:\\.|(?!\2)[^\r\n])*)\2/gi,
    "$1$2[REDACTED]$2",
  ],
  [
    /\b((?:authorization|x-api-key|cookie|set-cookie)\s*:\s*)(?!["'])([^\r\n]+)/gi,
    "$1[REDACTED]",
  ],
  [
    /\b(["']?[A-Za-z0-9_-]{0,64}(?:api[_-]?key|access[_-]?token|auth[_-]?token|refresh[_-]?token|client[_-]?secret|private[_-]?key|secret[_-]?key|connection[_-]?string|password|passwd|secret|token)["']?\s*[:=]\s*)(["'])((?:\\.|(?!\2)[^\r\n])*)\2/gi,
    "$1$2[REDACTED]$2",
  ],
  [
    /\b(["']?[A-Za-z0-9_-]{0,64}(?:api[_-]?key|access[_-]?token|auth[_-]?token|refresh[_-]?token|client[_-]?secret|private[_-]?key|secret[_-]?key|connection[_-]?string|password|passwd|secret|token)["']?\s*[:=]\s*)(?!["'])([^\s"',;]+)/gi,
    "$1[REDACTED]",
  ],
];

/**
 * Mendefinisikan struktur satu pemanggilan tool pada baris transkrip JSONL.
 */
export interface RawTranscriptToolCall {
  name?: string;
  args?: Record<string, unknown> | string;
}

/**
 * Mendefinisikan struktur satu baris langkah pada file transcript.jsonl.
 */
export interface RawTranscriptLine {
  step_index?: number;
  source?: string;
  type?: string;
  status?: string;
  error?: string;
  created_at?: string;
  model?: string;
  thinking?: string;
  content?: string;
  input_tokens?: number;
  output_tokens?: number;
  cache_read_tokens?: number;
  tool_calls?: RawTranscriptToolCall[];
}

/**
 * Mendefinisikan hasil ekstraksi aktivitas, target file, folder, dan perintah terakhir dari transkrip.
 */
export interface TranscriptActivityDetail {
  activityKind: AgentActivityKind;
  currentActivity: string;
  targetFile: string | null;
  targetFolder: string | null;
  lastCommand: string | null;
}

/**
 * Mendefinisikan satu kejadian pemanggilan tool penulisan atau eksekusi terminal yang menargetkan folder workspace.
 */
export interface WorkspaceToolEvent {
  conversationId: string;
  agentId: string;
  agentName: string;
  toolName: string;
  kind: "write" | "exec";
  folderName: string;
  targetFile: string | null;
  command: string | null;
  timestampIso: string;
  timestampMs: number;
}

/**
 * Menyensor pola kredensial dan rahasia sensitif dari teks log, perintah, atau pemikiran agent.
 */
export function redactSensitiveText(text: string): string {
  return SENSITIVE_TEXT_PATTERNS.reduce(
    (sanitized, [pattern, replacement]) => sanitized.replace(pattern, replacement),
    text,
  );
}

/**
 * Merapikan label nama model LLM dari transkrip dan mengembalikan null apabila nilai kosong atau bukan string.
 */
export function normalizeModelName(rawModel: unknown): string | null {
  if (typeof rawModel !== "string") return null;
  const cleaned = rawModel.replace(/\s+/g, " ").trim();
  return cleaned.length > 0 ? cleaned : null;
}

/**
 * Menentukan tingkat level log berdasarkan status dan keberadaan pesan galat pada langkah transkrip.
 */
export function resolveLogLevel(line: RawTranscriptLine): string {
  if (toOptionalString(line.error)) return "ERROR";
  const status = toOptionalString(line.status);
  if (status === "DONE") return "INFO";
  return status ? status.toUpperCase() : "INFO";
}

/**
 * Mengekstrak target ringkas yang sudah disensor untuk satu pemanggilan tool pada pesan log terstruktur.
 */
function summarizeToolCallForLog(call: RawTranscriptToolCall): string | null {
  const toolName = toOptionalString(call?.name);
  if (!toolName) return null;

  const args = parseToolArgs(call.args);
  const filePath = pickArgString(args, [
    "Path",
    "TargetFile",
    "AbsolutePath",
    "OutputPath",
    "DirectoryPath",
    "SearchDirectory",
    "path",
    "target_file",
    "absolute_path",
    "output_path",
  ]);
  const cmd = pickArgString(args, ["CommandLine", "command_line", "command"]);
  const recipient = pickArgString(args, [
    "Recipient",
    "recipient",
    "Type",
    "SubagentType",
    "AgentName",
    "Name",
    "type",
  ]);
  const query = pickArgString(args, ["Query", "query", "Url", "url"]);

  const rawTarget = filePath
    ? extractTargetFileName(filePath) ?? filePath
    : cmd ?? recipient ?? query;

  if (!rawTarget) return toolName;
  const sanitized = redactSensitiveText(rawTarget.replace(/\s+/g, " ").trim());
  const compact =
    sanitized.length > MAX_LOG_TOOL_TARGET_CHARS
      ? `${sanitized.slice(0, MAX_LOG_TOOL_TARGET_CHARS - 3)}...`
      : sanitized;
  return `${toolName}(${compact})`;
}

/**
 * Membentuk ringkasan pesan log terstruktur mencakup daftar tool_calls dan pesan galat yang disensor aman.
 */
export function buildStructuredLogMessage(line: RawTranscriptLine): string {
  const stepLabel = typeof line.step_index === "number" ? `Step #${line.step_index}` : "Step";
  const typeLabel = toOptionalString(line.type) ?? "EVENT";
  const statusLabel = toOptionalString(line.status) ?? "UNKNOWN";
  const model = normalizeModelName(line.model);
  const modelPart = model ? ` [${model}]` : "";

  const toolCalls = Array.isArray(line.tool_calls) ? line.tool_calls : [];
  const toolSummaries: string[] = [];
  for (const call of toolCalls) {
    const summary = summarizeToolCallForLog(call);
    if (summary) toolSummaries.push(summary);
  }
  const visibleTools = toolSummaries.slice(0, MAX_LOG_TOOL_CALLS);
  const extraCount = toolSummaries.length - visibleTools.length;
  const toolsPart =
    visibleTools.length > 0
      ? ` | Tools: ${visibleTools.join(", ")}${extraCount > 0 ? ` (+${extraCount})` : ""}`
      : "";

  const rawError = toOptionalString(line.error);
  const cleanError = rawError
    ? redactSensitiveText(rawError.replace(/\s+/g, " ").trim()).slice(0, MAX_LOG_ERROR_CHARS)
    : "";
  const errorPart = cleanError ? ` | Error: ${cleanError}` : "";

  return `${stepLabel} ${typeLabel} (${statusLabel})${modelPart}${toolsPart}${errorPart}`;
}

/**
 * Mengekstrak daftar kejadian tool penulisan atau eksekusi terminal yang menargetkan folder workspace dari transkrip.
 */
export function extractWorkspaceToolEvents(
  lines: RawTranscriptLine[],
  conversationId: string,
  agentId: string,
  agentName: string,
  fallbackIso: string,
  workspaceFolderSet: Set<string>,
): WorkspaceToolEvent[] {
  if (lines.length === 0 || workspaceFolderSet.size === 0) return [];
  const events: WorkspaceToolEvent[] = [];
  let lastIso = fallbackIso;

  for (const line of lines) {
    const createdAt = toOptionalString(line.created_at);
    const lineIso = (createdAt ? toIsoTimestamp(createdAt) : null) ?? lastIso;
    lastIso = lineIso;
    const calls = line.tool_calls;
    if (!Array.isArray(calls) || calls.length === 0) continue;

    const timestampMs = toEpochMs(lineIso);
    for (const call of calls) {
      const toolName = toOptionalString(call?.name);
      if (!toolName) continue;

      const isWrite = WORKSPACE_WRITE_TOOL_NAMES.has(toolName);
      const isExec = WORKSPACE_EXEC_TOOL_NAMES.has(toolName);
      if (!isWrite && !isExec) continue;

      const args = parseToolArgs(call.args);
      if (!args) continue;

      const filePath = pickArgString(args, [
        "Path",
        "TargetFile",
        "AbsolutePath",
        "OutputPath",
        "path",
        "target_file",
        "absolute_path",
        "output_path",
      ]);
      const cwd = pickArgString(args, ["Cwd", "cwd"]);
      const cmd = pickArgString(args, ["CommandLine", "command_line", "command"]);

      const folderName = isWrite
        ? matchWorkspaceFolder(filePath, workspaceFolderSet)
        : matchWorkspaceFolder(cwd, workspaceFolderSet) ??
          matchWorkspaceFolder(cmd, workspaceFolderSet) ??
          matchWorkspaceFolder(filePath, workspaceFolderSet);
      if (!folderName) continue;

      events.push({
        conversationId,
        agentId,
        agentName,
        toolName,
        kind: isWrite ? "write" : "exec",
        folderName,
        targetFile: extractTargetFileName(filePath),
        command: cmd
          ? redactSensitiveText(cmd.replace(/\s+/g, " ").trim()).slice(0, MAX_COMMAND_CHARS)
          : null,
        timestampIso: lineIso,
        timestampMs,
      });
    }
  }

  return events;
}

/**
 * Mengonversi nilai mentah menjadi teks non-kosong yang terpotong rapi atau null apabila bukan string valid.
 */
export function toOptionalString(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

/**
 * Mengonversi string timestamp ISO menjadi angka milidetik epoch untuk perbandingan waktu yang akurat.
 */
export function toEpochMs(iso: string | null | undefined): number {
  const validIso = toOptionalString(iso);
  if (!validIso) return 0;
  const parsed = Date.parse(validIso);
  return Number.isFinite(parsed) ? parsed : 0;
}

/**
 * Memparsing argumen pemanggilan tool dari objek atau string JSON menjadi record aman.
 */
export function parseToolArgs(rawArgs: Record<string, unknown> | string | undefined): Record<string, unknown> | null {
  if (!rawArgs) return null;
  if (typeof rawArgs === "object" && !Array.isArray(rawArgs)) return rawArgs;
  if (typeof rawArgs === "string") {
    try {
      let parsed: unknown = JSON.parse(rawArgs);
      if (typeof parsed === "string") {
        parsed = JSON.parse(parsed);
      }
      return parsed && typeof parsed === "object" && !Array.isArray(parsed)
        ? (parsed as Record<string, unknown>)
        : null;
    } catch {
      return null;
    }
  }
  return null;
}

/**
 * Mengupas pembungkus string JSON yang terenkode ganda agar tidak membocorkan tanda kutip tambahan.
 */
function unwrapJsonString(rawValue: string): string {
  let current = rawValue.trim();
  for (let depth = 0; depth < 2; depth += 1) {
    if (!(current.startsWith('"') && current.endsWith('"') && current.length >= 2)) {
      break;
    }
    try {
      const parsed = JSON.parse(current) as unknown;
      if (typeof parsed !== "string") break;
      current = parsed.trim();
    } catch {
      current = current.slice(1, -1).replace(/\\"/g, '"').trim();
    }
  }
  return current;
}

/**
 * Membaca nilai string pertama yang tidak kosong dari beberapa kandidat kunci argumen tool.
 */
function pickArgString(args: Record<string, unknown> | null, keys: string[]): string | null {
  if (!args) return null;
  for (const key of keys) {
    const val = args[key];
    if (typeof val !== "string") continue;
    const cleaned = unwrapJsonString(val);
    if (cleaned.length > 0) return cleaned;
  }
  return null;
}

/**
 * Memetakan nama tool dari transkrip menjadi kategori dan deskripsi aktivitas aktual.
 */
export function mapToolNameToActivity(
  toolName: string,
  isCoordinator = false,
): { activityKind: AgentActivityKind; currentActivity: string } | null {
  switch (toolName) {
    case "edit_file":
    case "write_file":
    case "replace_file_content":
    case "write_to_file":
      return { activityKind: "coding", currentActivity: "Mengedit kode" };
    case "generate_image":
      return { activityKind: "coding", currentActivity: "Membuat aset visual" };
    case "read_file":
    case "view_file":
    case "list_dir":
    case "find_by_name":
    case "grep_search":
      return { activityKind: "reading", currentActivity: "Membaca file" };
    case "run_command":
    case "manage_task":
      return { activityKind: "terminal", currentActivity: "Menjalankan terminal" };
    case "invoke_subagent":
    case "send_message":
    case "manage_subagents":
    case "update_steps":
    case "schedule":
    case "define_subagent":
    case "exit_plan_mode":
      return {
        activityKind: "orchestrating",
        currentActivity: isCoordinator ? "Mengkoordinasikan agent" : "Mengorkestrasi agent",
      };
    case "search_web":
      return { activityKind: "researching", currentActivity: "Melakukan riset" };
    case "ask_question":
      return { activityKind: "thinking", currentActivity: "Menunggu jawaban pengguna" };
    default:
      return null;
  }
}

/**
 * Mencocokkan path atau teks perintah dengan daftar folder root workspace untuk menentukan targetFolder.
 */
function matchWorkspaceFolder(rawText: string | null, workspaceFolderSet: Set<string>): string | null {
  if (!rawText || workspaceFolderSet.size === 0) return null;
  const segments = rawText.replace(/\\/g, "/").split(/[\s/"'`,;:()]+/);
  for (const segment of segments) {
    if (workspaceFolderSet.has(segment)) return segment;
  }
  return null;
}

/**
 * Mengekstrak nama file singkat dari path target apabila merujuk pada sebuah file.
 */
function extractTargetFileName(rawPath: string | null): string | null {
  if (!rawPath) return null;
  const cleaned = rawPath.replace(/\\/g, "/").replace(/\/+$/, "");
  if (!cleaned) return null;
  const base = path.posix.basename(cleaned);
  return base && base !== "." && base !== "/" ? base : null;
}

/**
 * Menyusun label aktivitas dengan menyertakan nama file target singkat apabila relevan.
 */
function formatActivityWithFile(
  activityKind: AgentActivityKind,
  baseActivity: string,
  targetFile: string | null,
): string {
  if (!targetFile) return baseActivity;
  if (activityKind === "coding" && baseActivity === "Mengedit kode") {
    return `Mengedit ${targetFile}`;
  }
  if (activityKind === "reading" && baseActivity === "Membaca file") {
    return `Membaca ${targetFile}`;
  }
  return baseActivity;
}

/**
 * Mengambil pemanggilan tool terakhir yang valid pada satu baris transkrip.
 */
function extractLastToolCall(line: RawTranscriptLine): RawTranscriptToolCall | null {
  if (!Array.isArray(line.tool_calls) || line.tool_calls.length === 0) return null;
  for (let i = line.tool_calls.length - 1; i >= 0; i -= 1) {
    const call = line.tool_calls[i];
    if (call && typeof call === "object" && toOptionalString(call.name)) return call;
  }
  return null;
}

/**
 * Mengekstrak target file, target folder workspace, dan perintah terminal terakhir dari daftar transkrip.
 */
export function extractToolTargetInfo(
  lines: RawTranscriptLine[],
  workspaceFolderSet: Set<string>,
): { targetFile: string | null; targetFolder: string | null; lastCommand: string | null } {
  let targetFile: string | null = null;
  let targetFolder: string | null = null;
  let lastCommand: string | null = null;

  for (let i = lines.length - 1; i >= 0; i -= 1) {
    const calls = lines[i].tool_calls;
    if (!Array.isArray(calls)) continue;

    for (let j = calls.length - 1; j >= 0; j -= 1) {
      const args = parseToolArgs(calls[j]?.args);
      if (!args) continue;

      const filePath = pickArgString(args, [
        "Path",
        "TargetFile",
        "AbsolutePath",
        "path",
        "target_file",
        "absolute_path",
      ]);
      const cwd = pickArgString(args, ["Cwd", "cwd"]);
      const cmd = pickArgString(args, ["CommandLine", "command_line", "command"]);

      if (!targetFile && filePath) targetFile = extractTargetFileName(filePath);
      if (!targetFolder) {
        targetFolder =
          matchWorkspaceFolder(filePath, workspaceFolderSet) ??
          matchWorkspaceFolder(cwd, workspaceFolderSet) ??
          matchWorkspaceFolder(cmd, workspaceFolderSet);
      }
      if (!lastCommand && cmd) {
        lastCommand = redactSensitiveText(cmd.replace(/\s+/g, " ").trim()).slice(0, MAX_COMMAND_CHARS);
      }

      if (targetFile && targetFolder && lastCommand) {
        return { targetFile, targetFolder, lastCommand };
      }
    }
  }

  return { targetFile, targetFolder, lastCommand };
}

/**
 * Menentukan kategori, deskripsi aktivitas, dan informasi target aktual berdasarkan baris terakhir transkrip.
 */
export function resolveTranscriptActivity(
  lines: RawTranscriptLine[],
  workspaceFolderSet: Set<string>,
  fallbackRole?: string,
  isCoordinator = false,
): TranscriptActivityDetail {
  const thinkingLabel = isCoordinator ? "Menganalisis perintah" : "Menganalisis tugas";
  const targets = extractToolTargetInfo(lines, workspaceFolderSet);
  const cleanFallbackRole = toOptionalString(fallbackRole);
  const fallback: TranscriptActivityDetail = {
    activityKind: "thinking",
    currentActivity: cleanFallbackRole
      ? redactSensitiveText(cleanFallbackRole)
      : isCoordinator
        ? "Memproses perintah"
        : "Menjalankan tugas",
    ...targets,
  };
  if (lines.length === 0) return fallback;

  for (let i = lines.length - 1; i >= 0; i -= 1) {
    const line = lines[i];
    const toolCall = extractLastToolCall(line);
    const toolName = toOptionalString(toolCall?.name);
    if (toolCall && toolName) {
      const mapped = mapToolNameToActivity(toolName, isCoordinator);
      if (mapped) {
        const callArgs = parseToolArgs(toolCall.args);
        const callPath = pickArgString(callArgs, ["Path", "TargetFile", "AbsolutePath", "path"]);
        const callFile = extractTargetFileName(callPath) ?? targets.targetFile;
        return {
          activityKind: mapped.activityKind,
          currentActivity: formatActivityWithFile(mapped.activityKind, mapped.currentActivity, callFile),
          targetFile: callFile,
          targetFolder: matchWorkspaceFolder(callPath, workspaceFolderSet) ?? targets.targetFolder,
          lastCommand: targets.lastCommand,
        };
      }
    }
    if (line.type === "PLANNER_RESPONSE") {
      return { activityKind: "thinking", currentActivity: thinkingLabel, ...targets };
    }
  }

  return fallback;
}

/**
 * Mengekstrak pesan error penuh terbaru dari transkrip tanpa pemotongan 140 karakter sambil menyensor rahasia.
 */
export function extractFullError(lines: RawTranscriptLine[]): string | null {
  for (let i = lines.length - 1; i >= 0; i -= 1) {
    const rawError = toOptionalString(lines[i].error);
    if (rawError) return redactSensitiveText(rawError);
  }
  return null;
}

/**
 * Mengekstrak ringkasan field thinking terbaru dari transkrip dengan penyensoran dan batas panjang aman.
 */
export function extractLastThinking(lines: RawTranscriptLine[]): string | null {
  for (let i = lines.length - 1; i >= 0; i -= 1) {
    const rawThinking = toOptionalString(lines[i].thinking);
    if (!rawThinking) continue;
    const cleaned = redactSensitiveText(rawThinking.replace(/\s+/g, " ").trim());
    return cleaned.length > MAX_THINKING_CHARS
      ? `${cleaned.slice(0, MAX_THINKING_CHARS - 3)}...`
      : cleaned;
  }
  return null;
}

/**
 * Menghitung rata-rata durasi latensi antar-langkah dalam milidetik berdasarkan selisih created_at transkrip.
 */
export function computeAvgStepLatencyMs(lines: RawTranscriptLine[]): number | null {
  let prevMs = 0;
  let totalDelta = 0;
  let count = 0;

  for (const line of lines) {
    const currentMs = toEpochMs(line.created_at);
    if (currentMs <= 0) continue;
    if (prevMs > 0) {
      const delta = currentMs - prevMs;
      if (delta > 0 && delta <= MAX_STEP_LATENCY_MS) {
        totalDelta += delta;
        count += 1;
      }
    }
    prevMs = currentMs;
  }

  return count > 0 ? Math.round(totalDelta / count) : null;
}

/**
 * Mengekstrak checklist milestone terbaru dari pemanggilan tool update_steps pada transkrip.
 */
export function extractLatestChecklist(
  lines: RawTranscriptLine[],
  fallbackTitle: string,
): { checklist: ActiveChecklist; timestampMs: number } | null {
  for (let i = lines.length - 1; i >= 0; i -= 1) {
    const line = lines[i];
    const calls = line.tool_calls;
    if (!Array.isArray(calls)) continue;

    for (let j = calls.length - 1; j >= 0; j -= 1) {
      const call = calls[j];
      if (toOptionalString(call?.name) !== "update_steps") continue;
      const args = parseToolArgs(call.args);
      if (!args) continue;

      let rawSteps: unknown = args.steps ?? args.Steps;
      if (typeof rawSteps === "string") {
        try {
          rawSteps = JSON.parse(rawSteps);
        } catch {
          rawSteps = null;
        }
      }
      if (!Array.isArray(rawSteps) || rawSteps.length === 0) continue;

      const items: ChecklistItem[] = [];
      for (const entry of rawSteps) {
        if (!entry || typeof entry !== "object") continue;
        const record = entry as Record<string, unknown>;
        const title = toOptionalString(record.title);
        const status = toOptionalString(record.status) ?? "pending";
        if (title) {
          items.push({ title: redactSensitiveText(title), status });
        }
      }

      if (items.length === 0) continue;
      const explicitTitle = pickArgString(args, ["title", "Title", "taskTitle"]);
      return {
        checklist: {
          title: redactSensitiveText(explicitTitle || fallbackTitle),
          items,
        },
        timestampMs: toEpochMs(line.created_at),
      };
    }
  }
  return null;
}

/**
 * Mengekstrak interaksi antar-agent terbaru dari invoke_subagent atau send_message dalam jendela waktu aktif.
 */
export function extractLatestInteraction(
  lines: RawTranscriptLine[],
  nowMs: number,
  fallbackIso: string,
  conversationToAgentId: Map<string, string>,
  parentConversationId: string | null,
): AgentInteraction | null {
  for (let i = lines.length - 1; i >= 0; i -= 1) {
    const line = lines[i];
    const calls = line.tool_calls;
    if (!Array.isArray(calls)) continue;

    const isLastLine = i === lines.length - 1;
    const createdAt = toOptionalString(line.created_at);
    const parsedLineIso = createdAt ? toIsoTimestamp(createdAt) : null;
    if (!parsedLineIso && !isLastLine) continue;

    const lineIso = parsedLineIso ?? fallbackIso;
    const formattedWib = formatWibTimestamp(lineIso);
    const timestampWib = formattedWib === "-" ? null : formattedWib;
    const ageMs = Math.max(0, nowMs - toEpochMs(lineIso));
    if (ageMs > INTERACTION_ACTIVE_WINDOW_MS) return null;

    for (let j = calls.length - 1; j >= 0; j -= 1) {
      const call = calls[j];
      const toolName = toOptionalString(call?.name);
      if (toolName !== "invoke_subagent" && toolName !== "send_message") continue;

      const args = parseToolArgs(call.args);
      if (toolName === "invoke_subagent") {
        const rawTarget = pickArgString(args, [
          "Type",
          "SubagentType",
          "SubagentName",
          "AgentName",
          "Name",
          "type",
          "agent",
          "subagent_type",
        ]);
        const targetAgentId = rawTarget
          ? (conversationToAgentId.get(rawTarget) ?? rawTarget)
          : null;
        if (!targetAgentId) continue;

        const rawSummary =
          pickArgString(args, ["Task", "Prompt", "Description", "Message", "task", "prompt"]) ??
          `Mendelegasikan tugas ke ${targetAgentId}`;
        return {
          targetAgentId,
          kind: "delegation",
          summary: redactSensitiveText(rawSummary.replace(/\s+/g, " ").trim()).slice(
            0,
            MAX_INTERACTION_SUMMARY_CHARS,
          ),
          timestamp: lineIso,
          timestampWib,
        };
      }

      const recipient = pickArgString(args, ["Recipient", "recipient", "To", "to"]);
      if (!recipient) continue;
      const knownAgentIds = new Set(conversationToAgentId.values());
      const mappedRecipient =
        conversationToAgentId.get(recipient) ??
        (parentConversationId && (recipient === parentConversationId || recipient === "parent")
          ? (conversationToAgentId.get(parentConversationId) ?? "coordinator-agent")
          : knownAgentIds.has(recipient) || recipient === "coordinator-agent"
            ? recipient
            : null);
      if (!mappedRecipient) continue;

      const rawMessage =
        pickArgString(args, ["Message", "message", "Content", "content"]) ??
        `Mengirim pesan ke ${mappedRecipient}`;
      return {
        targetAgentId: mappedRecipient,
        kind: "message",
        summary: redactSensitiveText(rawMessage.replace(/\s+/g, " ").trim()).slice(
          0,
          MAX_INTERACTION_SUMMARY_CHARS,
        ),
        timestamp: lineIso,
        timestampWib,
      };
    }
  }
  return null;
}

/**
 * Mendeteksi apakah transkrip sesi aktif sedang menunggu jawaban pengguna melalui pemanggilan tool ask_question.
 */
export function extractPendingAskQuestion(
  lines: RawTranscriptLine[],
  fallbackIso: string,
): { reason: string; timestampIso: string } | null {
  if (lines.length === 0) return null;
  const lastLine = lines[lines.length - 1];
  const lastCall = extractLastToolCall(lastLine);
  if (toOptionalString(lastCall?.name) !== "ask_question") return null;

  const args = parseToolArgs(lastCall?.args);
  const question =
    pickArgString(args, ["Question", "question", "Prompt", "prompt", "Message", "message"]) ??
    "Agent menunggu jawaban pertanyaan dari pengguna";
  const createdAt = toOptionalString(lastLine.created_at);
  const timestampIso = (createdAt ? toIsoTimestamp(createdAt) : null) ?? fallbackIso;
  return {
    reason: redactSensitiveText(question.replace(/\s+/g, " ").trim()).slice(0, 180),
    timestampIso,
  };
}
