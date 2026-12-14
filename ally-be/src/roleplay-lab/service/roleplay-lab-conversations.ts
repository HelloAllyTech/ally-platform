import {
  RoleplayLabActivityEntry,
  RoleplayLabRun,
  RoleplayLabTranscriptLine,
} from '../entity/roleplay-lab-run.entity';
import { runRef } from '../constants/roleplay-lab.constants';

/**
 * Whole conversations for Claude Code (the Lab's MCP, `read_lab_conversations`):
 * every line both sides spoke, the staff comments on the lines they are about,
 * the run's feedback and, when asked, what each agent did after each line.
 *
 * An MCP answer that is too big is cut by the client, silently (Claude Code
 * keeps about 25,000 tokens of a tool's answer). So answers are paged to fit a
 * character budget, and a page never ends mid-line: a conversation too long
 * for one answer continues on the next, from the line where this one stopped.
 */

/** What one comment on a line says. Never who wrote it. */
export interface ConversationComment {
  quote: string;
  comment: string;
  /** The line the selection ends on, when it is not this one. */
  toSeq?: number;
}

/** What an agent did, between this line and the next. */
export interface ConversationAgentNote {
  t: number;
  agent: string;
  kind: string;
  text: string;
  ingredient?: string;
}

export interface ConversationLine {
  seq: number;
  t: number;
  speaker: 'player' | 'character';
  text: string;
  interrupted?: true;
  comments?: ConversationComment[];
  then?: ConversationAgentNote[];
}

export interface Conversation {
  ref: string;
  roleplay: string | null;
  version: string;
  /** Set when a practice player (an AI counselor) played the counselor's side. */
  practicePlayer?: string;
  playedAt: string;
  durationS: number | null;
  endReason: string | null;
  /** False when the worker had to drop lines to send the log (it says how many). */
  complete: boolean;
  linesDropped?: number;
  /** Lines in the whole conversation. */
  linesTotal: number;
  /** Set when this answer holds only part of the conversation. */
  part?: { fromSeq: number; toSeq: number };
  /** What the agents did before the first line (with activity). */
  before?: ConversationAgentNote[];
  lines: ConversationLine[];
  /** The run's feedback; on the part that starts at the first line. */
  feedback?: Array<{
    rating: number | null;
    whatWorked: string;
    whatToChange: string;
  }>;
}

/** Where the next page starts: a run, and the line in it. */
export interface ConversationCursor {
  runNumber: number;
  seq: number;
}

const CURSOR_PATTERN = /^R(\d+)@(\d+)$/;

export function cursorOf(c: ConversationCursor): string {
  return `R${c.runNumber}@${c.seq}`;
}

/** `R12@40` to a cursor; null for anything else. */
export function parseCursor(input?: string | null): ConversationCursor | null {
  const match = CURSOR_PATTERN.exec((input ?? '').trim());
  if (!match) return null;
  const runNumber = Number(match[1]);
  const seq = Number(match[2]);
  if (!Number.isSafeInteger(runNumber) || runNumber < 1) return null;
  if (!Number.isSafeInteger(seq) || seq < 1) return null;
  return { runNumber, seq };
}

export type ConversationRun = Pick<
  RoleplayLabRun,
  | 'runNumber'
  | 'roleplayCode'
  | 'roleplayVersion'
  | 'startedAt'
  | 'durationS'
  | 'endReason'
  | 'transcript'
  | 'activity'
  | 'trimmed'
> &
  Partial<Pick<RoleplayLabRun, 'practicePlayer'>>;

export interface ConversationNotes {
  comments: Array<{
    startSeq: number;
    endSeq: number;
    quote: string;
    body: string;
  }>;
  feedback: Array<{
    rating: number | null;
    whatWorked: string | null;
    whatToChange: string | null;
  }>;
}

const note = (entry: RoleplayLabActivityEntry): ConversationAgentNote => ({
  t: entry.t,
  agent: entry.agent,
  kind: entry.kind,
  text: entry.text,
  ...(entry.ingredient ? { ingredient: entry.ingredient } : {}),
});

/**
 * One run's whole conversation, from line `fromSeq` on. Comments sit on the
 * line their selection starts on; agent notes (with `withActivity`) on the
 * last line spoken before them.
 */
export function conversationOf(
  run: ConversationRun,
  notes: ConversationNotes,
  opts: { withActivity?: boolean; fromSeq?: number } = {},
): Conversation {
  const fromSeq = Math.max(1, opts.fromSeq ?? 1);
  const transcript: RoleplayLabTranscriptLine[] = run.transcript ?? [];
  const lines: ConversationLine[] = transcript.map((l) => ({
    seq: l.seq,
    t: l.t,
    speaker: l.speaker,
    text: l.text,
    ...(l.interrupted ? { interrupted: true as const } : {}),
  }));
  const bySeq = new Map(lines.map((l) => [l.seq, l]));
  for (const c of notes.comments) {
    const line = bySeq.get(c.startSeq);
    if (!line) continue;
    (line.comments ??= []).push({
      quote: c.quote,
      comment: c.body,
      ...(c.endSeq !== c.startSeq ? { toSeq: c.endSeq } : {}),
    });
  }
  let before: ConversationAgentNote[] | undefined;
  if (opts.withActivity) {
    const ordered = [...(run.activity ?? [])].sort(
      (a, b) => a.t - b.t || a.seq - b.seq,
    );
    let i = 0;
    for (const entry of ordered) {
      while (i + 1 < lines.length && lines[i + 1].t <= entry.t) i += 1;
      if (!lines.length || entry.t < lines[0].t) {
        (before ??= []).push(note(entry));
      } else {
        (lines[i].then ??= []).push(note(entry));
      }
    }
  }
  const dropped = Number(run.trimmed?.transcriptLines ?? 0) || 0;
  const shown = lines.filter((l) => l.seq >= fromSeq);
  const whole = fromSeq <= (lines[0]?.seq ?? 1);
  const conversation: Conversation = {
    ref: runRef(run.roleplayCode, run.runNumber),
    roleplay: run.roleplayCode,
    version: run.roleplayVersion,
    ...(run.practicePlayer ? { practicePlayer: run.practicePlayer } : {}),
    playedAt: new Date(run.startedAt).toISOString(),
    durationS: run.durationS ?? null,
    endReason: run.endReason ?? null,
    complete: dropped === 0,
    ...(dropped ? { linesDropped: dropped } : {}),
    linesTotal: lines.length,
    ...(whole && before ? { before } : {}),
    lines: shown,
  };
  if (!whole) {
    conversation.part = {
      fromSeq,
      toSeq: shown[shown.length - 1]?.seq ?? fromSeq,
    };
  }
  if (whole) {
    conversation.feedback = notes.feedback.map((f) => ({
      rating: f.rating ?? null,
      whatWorked: f.whatWorked ?? '',
      whatToChange: f.whatToChange ?? '',
    }));
  }
  return conversation;
}

export const sizeOf = (value: unknown) => JSON.stringify(value).length;

/**
 * The longest start of `conversation` that fits in `room` characters, at least
 * one line; and the line the rest starts at, or null when it all fit.
 */
export function cutToFit(
  conversation: Conversation,
  room: number,
): { part: Conversation; nextSeq: number | null } {
  if (sizeOf(conversation) <= room)
    return { part: conversation, nextSeq: null };
  const lines = conversation.lines;
  let lo = 1;
  let hi = Math.max(1, lines.length - 1);
  const withLines = (n: number): Conversation => ({
    ...conversation,
    lines: lines.slice(0, n),
    part: {
      fromSeq: conversation.part?.fromSeq ?? lines[0]?.seq ?? 1,
      toSeq: lines[n - 1]?.seq ?? 1,
    },
  });
  // The most lines that fit (binary search: sizes only grow with lines).
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    if (sizeOf(withLines(mid)) <= room) lo = mid;
    else hi = mid - 1;
  }
  const part = withLines(lo);
  return { part, nextSeq: lines[lo]?.seq ?? null };
}
