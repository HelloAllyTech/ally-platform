import type { RoleplayLabRoleplay } from "@api";

/**
 * What a Roleplay Lab session sends the tab, and how the tab folds it into state.
 *
 * The tab knows nothing about any roleplay's design. The worker sends three message types on the
 * `roleplay-lab` data topic (ally-ai-learn app/core/roleplay_lab/activity.py) and LiveKit's own
 * captions on `lk.transcription`; the tab sends back control packets on the same topic (pause,
 * resume, hide or show the coach). Everything here is pure so it can be tested without a room.
 */

export const ROLEPLAY_LAB_TOPIC = "roleplay-lab";
export const TRANSCRIPTION_TOPIC = "lk.transcription";
export const SEGMENT_ID_ATTRIBUTE = "lk.segment_id";
/** Activity entries kept on screen, newest last. */
export const MAX_ACTIVITY = 500;

export interface LabActivity {
  seq: number;
  /** Seconds since the session started. */
  t: number;
  agent: string;
  kind: string;
  text: string;
  data: Record<string, unknown>;
}

/** The voice the character speaks in this call: staff's choice for the roleplay, or its own. */
export interface LabVoiceInfo {
  name: string;
  provider: string;
  source: string;
}

/** The live coach, as the worker offers it for this call. */
export interface LabCoachInfo {
  enabled: boolean;
  /** Most notes it gives in one call. */
  maxNotes: number;
}

export type LabPacket =
  | {
      type: "hello";
      roleplay: RoleplayLabRoleplay;
      language: string;
      /** What the counselor knows before the call; missing from an older worker. */
      brief?: string;
      voice?: LabVoiceInfo;
      coach?: LabCoachInfo;
    }
  | ({ type: "activity" } & LabActivity)
  | { type: "report"; data: Record<string, unknown> };

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const text = (value: unknown) => (typeof value === "string" ? value : "");

const voiceInfo = (raw: unknown): LabVoiceInfo | undefined =>
  isRecord(raw) && typeof raw.name === "string" && raw.name
    ? { name: raw.name, provider: text(raw.provider), source: text(raw.source) }
    : undefined;

const coachInfo = (raw: unknown): LabCoachInfo | undefined =>
  isRecord(raw)
    ? {
        enabled: raw.enabled !== false,
        maxNotes: typeof raw.maxNotes === "number" ? raw.maxNotes : 0,
      }
    : undefined;

/** The packet in a data message, or null for anything malformed. Never throws. */
export const parseLabPacket = (payload: Uint8Array): LabPacket | null => {
  let raw: unknown;
  try {
    raw = JSON.parse(new TextDecoder().decode(payload));
  } catch {
    return null;
  }
  if (!isRecord(raw)) return null;
  if (raw.type === "hello" && isRecord(raw.roleplay)) {
    const brief = text(raw.brief) || text(raw.roleplay.brief);
    const voice = voiceInfo(raw.voice);
    const coach = coachInfo(raw.coach);
    return {
      type: "hello",
      roleplay: raw.roleplay as unknown as RoleplayLabRoleplay,
      language: String(raw.language ?? ""),
      ...(brief ? { brief } : {}),
      ...(voice ? { voice } : {}),
      ...(coach ? { coach } : {}),
    };
  }
  if (raw.type === "activity" && typeof raw.seq === "number") {
    return {
      type: "activity",
      seq: raw.seq,
      t: typeof raw.t === "number" ? raw.t : 0,
      agent: String(raw.agent ?? ""),
      kind: String(raw.kind ?? ""),
      text: String(raw.text ?? ""),
      data: isRecord(raw.data) ? raw.data : {},
    };
  }
  if (raw.type === "report" && isRecord(raw.data)) {
    return { type: "report", data: raw.data };
  }
  return null;
};

/** What the tab tells the worker: pause or resume the call, or hide or show the coach. */
export type LabControl =
  | { action: "pause" }
  | { action: "resume" }
  | { action: "coach"; enabled: boolean };

/** A control packet's bytes, for `publishData` on the `roleplay-lab` topic. */
export const encodeControl = (control: LabControl): Uint8Array =>
  new TextEncoder().encode(JSON.stringify({ type: "control", ...control }));

/** One entry in, in order, never twice (a reconnect can resend). */
export const addActivity = (entries: LabActivity[], entry: LabActivity): LabActivity[] => {
  if (entries.some(existing => existing.seq === entry.seq)) return entries;
  const next = [...entries, entry].sort((a, b) => a.seq - b.seq);
  return next.length > MAX_ACTIVITY ? next.slice(next.length - MAX_ACTIVITY) : next;
};

export type Speaker = "you" | "character";

export interface CaptionLine {
  id: string;
  speaker: Speaker;
  text: string;
}

/**
 * Put a caption segment's text in place: a new segment goes to the end, a known one is updated
 * where it is. The character's captions arrive as pieces to append; the player's own arrive whole,
 * each one replacing the last guess.
 */
export const upsertCaption = (
  lines: CaptionLine[],
  update: { id: string; speaker: Speaker; text: string; mode: "append" | "replace" },
): CaptionLine[] => {
  const index = lines.findIndex(line => line.id === update.id);
  if (index === -1) {
    if (!update.text) return lines;
    return [...lines, { id: update.id, speaker: update.speaker, text: update.text }];
  }
  const current = lines[index];
  const text = update.mode === "append" ? current.text + update.text : update.text;
  if (text === current.text) return lines;
  const next = [...lines];
  next[index] = { ...current, text };
  return next;
};

/** An unhelpful moment in a focus skill: what the counselor did, their words, the roleplay's note. */
export interface ReportUnhelpful {
  behaviour: string;
  quote: string;
  note: string;
}

/** One focus skill in a skills report (ally-ai-learn app/ingredients/report.py). */
export interface ReportFocusSkill {
  /** `MS-02`. */
  skill: string;
  name: string;
  /** 1 to 4; null when the report sent none we can read. */
  level: number | null;
  /** The report's own name for the level; "" when it sent none. */
  levelName: string;
  /** Helpful behaviours shown. */
  shown: string[];
  /** Basic behaviours not shown yet. */
  missing: string[];
  unhelpful: ReportUnhelpful[];
}

export interface ReportView {
  /** Per focus skill. Empty for a run saved before reports had them. */
  focus: ReportFocusSkill[];
  /** Whether anyone asked about safety, once it is worth saying. */
  safety: string | null;
  facts: { key: string; label: string; value: string }[];
  /** A run saved before focus skills: its strengths and things to watch. */
  strengths: string[];
  watch: string[];
}

/** Keys the report panel shows in their own sections, not as facts. */
const SECTION_KEYS = new Set(["focus", "safety", "strengths", "watch"]);

/** `learnerTurns` / `first_audio` → "Learner turns" / "First audio". */
export const humanize = (key: string): string => {
  const words = key
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/[_-]+/g, " ")
    .trim()
    .toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
};

const formatValue = (value: unknown, none: string): string => {
  if (value === null || value === undefined) return none;
  if (typeof value === "number") {
    return Number.isInteger(value) ? String(value) : value.toFixed(2);
  }
  if (typeof value === "boolean") return value ? "Yes" : "No";
  if (Array.isArray(value)) {
    return value.length ? value.map(item => formatValue(item, none)).join(" · ") : none;
  }
  if (isRecord(value)) {
    const entries = Object.entries(value);
    return entries.length
      ? entries.map(([k, v]) => `${humanize(k).toLowerCase()} ${formatValue(v, none)}`).join(" · ")
      : none;
  }
  return String(value);
};

const list = (value: unknown) =>
  Array.isArray(value) ? value.map(item => String(item)).filter(Boolean) : [];

const focusSkill = (raw: unknown): ReportFocusSkill | null => {
  if (!isRecord(raw) || typeof raw.skill !== "string") return null;
  const level =
    typeof raw.level === "number" && Number.isInteger(raw.level) && raw.level >= 1 && raw.level <= 4
      ? raw.level
      : null;
  return {
    skill: raw.skill,
    name: text(raw.name),
    level,
    levelName: text(raw.levelName),
    shown: list(raw.shown),
    missing: list(raw.missing),
    unhelpful: (Array.isArray(raw.unhelpful) ? raw.unhelpful : [])
      .filter(isRecord)
      .map(item => ({
        behaviour: text(item.behaviour),
        quote: text(item.quote),
        note: text(item.note),
      }))
      .filter(item => item.behaviour),
  };
};

/**
 * A roleplay's skills report, shown without knowing its design. `focus` (each focus skill's level,
 * what was shown, what is still missing and each unhelpful moment) and `safety` are the shared
 * keys; a run saved before them has `strengths` and `watch` (lists of sentences) instead. Every
 * other key, such as how far the character got, is shown as a labelled fact, in order.
 */
export const reportView = (data: Record<string, unknown> | null, none = "None"): ReportView => {
  if (!data) return { focus: [], safety: null, facts: [], strengths: [], watch: [] };
  const focus = (Array.isArray(data.focus) ? data.focus : [])
    .map(focusSkill)
    .filter((skill): skill is ReportFocusSkill => skill !== null);
  const facts = Object.entries(data)
    .filter(([key]) => !SECTION_KEYS.has(key))
    .map(([key, value]) => ({ key, label: humanize(key), value: formatValue(value, none) }));
  return {
    focus,
    safety: text(data.safety) || null,
    facts,
    strengths: list(data.strengths),
    watch: list(data.watch),
  };
};

/** A note from the live coach: an activity entry with agent "coach", kind "note". */
export interface CoachNote {
  seq: number;
  /** Seconds since the session started. */
  t: number;
  /** Given after the counselor's n-th turn; null when the worker didn't say. */
  turn: number | null;
  text: string;
}

const isCoachNote = (entry: LabActivity) =>
  entry.agent === "coach" && entry.kind === "note" && entry.text.trim() !== "";

/** The coach's notes in a session's activity, oldest first. */
export const coachNotes = (entries: LabActivity[]): CoachNote[] =>
  entries.filter(isCoachNote).map(entry => {
    const turn = entry.data.turn;
    return {
      seq: entry.seq,
      t: entry.t,
      turn: typeof turn === "number" && Number.isInteger(turn) && turn > 0 ? turn : null,
      text: entry.text,
    };
  });

/** Activity kinds that would be a level or a score. None is sent today; none may show mid-call. */
const SCORE_KIND = /level|score|report/i;

/**
 * What staff may watch during a call ("Behind the scenes"): what each agent did, with the
 * coach's notes left to their own panel, and never a level or score.
 */
export const behindTheScenes = (entries: LabActivity[]): LabActivity[] =>
  entries.filter(entry => !isCoachNote(entry) && !SCORE_KIND.test(entry.kind));

const PLAYER_SPEAKERS = new Set(["player", "you"]);

/** Where the coach's notes go in a conversation: after a line (by index), or at the end. */
export interface PlacedCoachNotes {
  after: Map<number, CoachNote[]>;
  end: CoachNote[];
}

/**
 * Each coach note after the counselor's line it followed: the `turn`-th line the counselor said
 * (saved lines are "player", live captions "you"). A note without a turn, or past the last one,
 * goes after the last line said before it, when the lines have times; else at the end.
 */
export const placeCoachNotes = (
  lines: { speaker: string; t?: number }[],
  notes: CoachNote[],
): PlacedCoachNotes => {
  const counselorLines = lines.flatMap((line, index) =>
    PLAYER_SPEAKERS.has(line.speaker) ? [index] : [],
  );
  const after = new Map<number, CoachNote[]>();
  const end: CoachNote[] = [];
  for (const note of notes) {
    let at = note.turn !== null ? (counselorLines[note.turn - 1] ?? -1) : -1;
    if (at === -1) {
      lines.forEach((line, index) => {
        if (typeof line.t === "number" && line.t <= note.t) at = index;
      });
    }
    if (at === -1) end.push(note);
    else after.set(at, [...(after.get(at) ?? []), note]);
  }
  return { after, end };
};

/**
 * The counselor's own words the skill observer quoted for each behaviour shown (its activity
 * reads `Asks open questions: "What happened then?"`), by the behaviour's text, first time only.
 */
export const quotesForBehaviours = (
  entries: LabActivity[],
  behaviours: string[],
): Record<string, string> => {
  const quotes: Record<string, string> = {};
  for (const behaviour of behaviours) {
    const prefix = `${behaviour}: "`;
    const hit = entries.find(
      entry =>
        entry.kind === "skill" &&
        entry.text.startsWith(prefix) &&
        entry.text.endsWith('"') &&
        entry.text.length > prefix.length + 1,
    );
    if (hit) quotes[behaviour] = hit.text.slice(prefix.length, -1);
  }
  return quotes;
};
