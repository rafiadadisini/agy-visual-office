import { readdir } from "node:fs/promises";
import path from "node:path";
import type { ConversationSummaryRecord } from "./conversationSummaryReader";
import { parseJsonObject, readCachedParsedFile } from "./fileCacheReader";
import { isRealPathInsideRoot } from "./format";
import type {
  AskQuestionCandidate,
  BrainDirEntry,
  BrainTranscriptSummary,
} from "./runtimeReaderTypes";
import { redactSensitiveText, toEpochMs, toOptionalString } from "./runtimeTranscriptHelpers";
import type { PendingFeedbackState } from "./types";

const MAX_FEEDBACK_SCAN_BRAINS = 6;

interface RawArtifactMetadata {
  requestFeedback?: boolean;
  summary?: string;
  Summary?: string;
  RequestFeedback?: boolean;
}

/**
 * Memeriksa apakah permintaan feedback pada suatu sesi brain masih aktif dalam activeWindowMs dan belum terselesaikan.
 */
export function isBrainFeedbackEligible(
  brainId: string,
  feedbackMs: number,
  nowMs: number,
  activeWindowMs: number,
  primaryBrainId: string | null,
  summaryMap: Map<string, ConversationSummaryRecord>,
  transcriptSummaryMap: Map<string, BrainTranscriptSummary>,
): boolean {
  if (feedbackMs <= 0 || Math.max(0, nowMs - feedbackMs) > activeWindowMs) {
    return false;
  }

  const summary = summaryMap.get(brainId);
  if (summary?.killed) return false;
  const normalizedSummaryStatus = summary?.status?.toUpperCase() ?? "";
  if (
    normalizedSummaryStatus.includes("ERROR") ||
    normalizedSummaryStatus.includes("INVALID") ||
    normalizedSummaryStatus.includes("KILLED")
  ) {
    return false;
  }

  const transcript = transcriptSummaryMap.get(brainId);
  const isSummaryRunning =
    summary?.status === "CASCADE_RUN_STATUS_RUNNING" || Boolean(summary?.notFullyIdle);

  if (transcript) {
    if (transcript.lastStatus === "ERROR" || transcript.lastStatus === "INVALID") {
      return false;
    }
    if (transcript.lastStatus === "DONE" && !isSummaryRunning) {
      return false;
    }
    const transcriptMs = toEpochMs(transcript.lastTimestampIso);
    if (transcriptMs > feedbackMs + 2_000) {
      return false;
    }
    if (transcriptMs > 0 && Math.max(0, nowMs - transcriptMs) > activeWindowMs) {
      return false;
    }
  }

  if (primaryBrainId && brainId !== primaryBrainId && !isSummaryRunning) {
    return false;
  }

  return true;
}

/**
 * Memindai file *.metadata.json pada beberapa direktori brain terbaru untuk mendeteksi permintaan feedback pengguna yang masih aktif.
 */
export async function detectArtifactPendingFeedback(
  brainRoot: string,
  recentBrains: BrainDirEntry[],
  maxFileCache: number,
  nowMs: number,
  activeWindowMs: number,
  primaryBrainId: string | null,
  summaryMap: Map<string, ConversationSummaryRecord>,
  transcriptSummaryMap: Map<string, BrainTranscriptSummary>,
): Promise<{ reason: string; timestampIso: string } | null> {
  const candidates = recentBrains.slice(0, MAX_FEEDBACK_SCAN_BRAINS);
  const matches: Array<{ reason: string; timestampIso: string; mtimeMs: number }> = [];

  await Promise.all(
    candidates.map(async (brain) => {
      const brainDir = path.join(brainRoot, brain.id);
      if (!(await isRealPathInsideRoot(brainRoot, brainDir))) return;
      const entries = await readdir(brainDir).catch(() => []);
      const metaFiles = entries.filter((name) => name.endsWith(".metadata.json"));

      await Promise.all(
        metaFiles.map(async (file) => {
          const fullPath = path.join(brainDir, file);
          if (!(await isRealPathInsideRoot(brainDir, fullPath))) return;
          const parsed = await readCachedParsedFile(
            fullPath,
            (raw) => parseJsonObject<RawArtifactMetadata>(raw),
            maxFileCache,
          );
          if (!parsed) return;

          const requiresFeedback =
            parsed.value.requestFeedback === true || parsed.value.RequestFeedback === true;
          if (!requiresFeedback) return;

          if (
            !isBrainFeedbackEligible(
              brain.id,
              parsed.mtimeMs,
              nowMs,
              activeWindowMs,
              primaryBrainId,
              summaryMap,
              transcriptSummaryMap,
            )
          ) {
            return;
          }

          const rawSummary =
            toOptionalString(parsed.value.summary) ?? toOptionalString(parsed.value.Summary) ?? "";
          const reason = rawSummary
            ? redactSensitiveText(rawSummary.replace(/\s+/g, " ")).slice(0, 180)
            : `Artifact ${file.replace(/\.metadata\.json$/i, "")} menunggu persetujuan pengguna`;

          matches.push({
            reason,
            timestampIso: new Date(parsed.mtimeMs).toISOString(),
            mtimeMs: parsed.mtimeMs,
          });
        }),
      );
    }),
  );

  if (matches.length === 0) return null;
  matches.sort((a, b) => b.mtimeMs - a.mtimeMs);
  return { reason: matches[0].reason, timestampIso: matches[0].timestampIso };
}

/**
 * Menggabungkan deteksi feedback artifact terbaru dengan kandidat ask_user yang memenuhi syarat menjadi status pendingFeedback.
 */
export async function resolvePendingFeedback(
  brainRoot: string,
  allBrains: BrainDirEntry[],
  askQuestionCandidates: AskQuestionCandidate[],
  maxFileCache: number,
  nowMs: number,
  activeWindowMs: number,
  primaryBrainId: string | null,
  summaryMap: Map<string, ConversationSummaryRecord>,
  transcriptSummaryMap: Map<string, BrainTranscriptSummary>,
): Promise<PendingFeedbackState> {
  const artifactFeedback = await detectArtifactPendingFeedback(
    brainRoot,
    allBrains,
    maxFileCache,
    nowMs,
    activeWindowMs,
    primaryBrainId,
    summaryMap,
    transcriptSummaryMap,
  );

  const eligibleAskCandidates = askQuestionCandidates
    .filter((candidate) =>
      isBrainFeedbackEligible(
        candidate.brainId,
        toEpochMs(candidate.timestampIso),
        nowMs,
        activeWindowMs,
        primaryBrainId,
        summaryMap,
        transcriptSummaryMap,
      ),
    )
    .sort((a, b) => toEpochMs(b.timestampIso) - toEpochMs(a.timestampIso));

  const latestAsk = eligibleAskCandidates[0] ?? null;
  const feedbackWinner =
    latestAsk &&
    (!artifactFeedback || toEpochMs(latestAsk.timestampIso) >= toEpochMs(artifactFeedback.timestampIso))
      ? latestAsk
      : artifactFeedback;

  return feedbackWinner
    ? {
        active: true,
        reason: feedbackWinner.reason,
        updatedAt: feedbackWinner.timestampIso,
      }
    : { active: false, reason: null, updatedAt: null };
}
