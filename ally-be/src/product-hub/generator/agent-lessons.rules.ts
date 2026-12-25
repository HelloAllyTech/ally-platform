import { contentWords } from '../capture/capture.rules';
import {
  ASK_LIMITS,
  LESSON_CARE,
  LESSON_FROM,
  type LessonChanged,
  type LessonChangeView,
  type LessonFrom,
  type LessonResults,
  type LessonView,
  type ProposalResults,
} from './ask.constants';
import type { LessonCareChange, NewLesson } from './lessons.port';

/** 12-25: what the Hub agent keeps of what it learned. Pure. */

const EMAIL = /\S+@\S+\.\S+/;
const LINK =
  /https?:|www\.|\b[a-z0-9-]+\.(?:com|org|net|in|ai|io|co|dev|app)\b/i;
const PHONE = /\d(?:[\s().-]*\d){6,}/;
/** Where the first sentence ends: not at "e.g." or "i.e.". */
const SENTENCE_END = /(?<=[.!?])(?<!\b(?:e\.g|i\.e)\.)\s+(?=\p{Lu})/u;

/** A lesson as it is kept, one short sentence; null when it can't be. */
export function cleanLesson(text: string): string | null {
  const words = text.replace(/\s+/g, ' ').trim();
  if (EMAIL.test(words) || LINK.test(words) || PHONE.test(words)) return null;
  const first = words.split(SENTENCE_END)[0];
  return first && first.length <= ASK_LIMITS.LESSON_MAX ? first : null;
}

const plain = (text: string) =>
  (
    text
      .toLowerCase()
      .replace(/['’]/g, '')
      .match(/[\p{L}\p{N}]+/gu) ?? []
  ).join(' ');
/** "Do" and "don't" share their words and say the opposite. */
const forbids = (words: string) =>
  /\b(?:no|not|never|dont|doesnt|cant|cannot|avoid|without|stop)\b/.test(words);
const NEAR = 0.7;
const NEAR_MIN_WORDS = 3;

/** The same words, or nearly. */
export function sameLesson(a: string, b: string): boolean {
  const [x, y] = [plain(a), plain(b)];
  if (x === y) return true;
  if (forbids(x) !== forbids(y)) return false;
  const [p, q] = [contentWords(x), contentWords(y)];
  if (Math.min(p.size, q.size) < NEAR_MIN_WORDS) return false;
  const shared = [...p].filter((w) => q.has(w)).length;
  return shared / (p.size + q.size - shared) >= NEAR;
}

export interface KeptLesson {
  /** Null until it is saved. */
  id: string | null;
  text: string;
  from: LessonFrom;
  draftId?: string | null;
  /** A person put it back: it gives way to nothing. */
  pinned?: boolean;
  /** The ones it stands in for since this run. */
  replaces?: string[];
}

const byPerson = (l: { from: LessonFrom }) => l.from !== 'check';

/**
 * The active list after a run, oldest first. A person's lesson gives way only to another
 * person's; a check's that would stand in for one is left out. One a person put back always stays.
 */
export function withLessons(
  active: KeptLesson[],
  removed: string[],
  learned: NewLesson[],
): KeptLesson[] {
  let kept = [...active];
  for (const l of learned) {
    const text = cleanLesson(l.text);
    if (!text || !LESSON_FROM.includes(l.from)) continue;
    if (removed.some((r) => sameLesson(r, text))) continue;
    const named = kept.filter(
      (k) => k.id && !k.pinned && l.replaces?.includes(k.id),
    );
    const alike = kept.filter((k) => sameLesson(k.text, text));
    if (!byPerson(l) && [...named, ...alike].some(byPerson)) continue;
    // One like it stays as it is, unless this one replaces it or is a person's and it isn't.
    const stays = alike.find(
      (k) => !named.includes(k) && (k.pinned || byPerson(k) || !byPerson(l)),
    );
    const gone = stays ? named : [...named, ...alike];
    kept = kept.filter((k) => !gone.includes(k));
    const replaces = gone.flatMap((k) => k.id ?? []);
    if (stays) {
      if (replaces.length)
        kept = kept.map((k) => (k === stays ? { ...k, replaces } : k));
      continue;
    }
    if (kept.length >= ASK_LIMITS.LESSONS_MAX) {
      const free = kept.filter((k) => !k.pinned);
      const out = free.find((k) => !byPerson(k)) ?? (byPerson(l) && free[0]);
      if (!out) continue;
      kept = kept.filter((k) => k !== out);
    }
    kept.push({
      id: null,
      text,
      from: l.from,
      draftId: l.draftId ?? null,
      ...(replaces.length ? { replaces } : {}),
    });
  }
  return kept;
}

/** What a product owner made of one proposal, and the lessons it was written with. */
export interface LessonOutcome {
  lessonIds: string[];
  decidedAt: Date;
  /** The reason for a rejection; empty when it was accepted. */
  feedback: string;
  edited: { section: string; before: string; after: string }[];
}

const OUTCOME_TEXT_MAX = 600;

/** The list as a run reads it: how a lesson did goes along once enough was decided since last time. */
export function lessonsToRead(active: LessonView[], decided: LessonOutcome[]) {
  return active.slice(0, ASK_LIMITS.LESSONS_MAX).map((l) => {
    const since = Date.parse(l.lookedAt ?? l.createdAt);
    const its = l.pinned
      ? []
      : decided.filter((d) => d.lessonIds.includes(l.id));
    const due =
      its.filter((d) => d.decidedAt.getTime() > since).length >=
      ASK_LIMITS.LESSON_DECIDED_MIN;
    return {
      id: l.id,
      text: l.text,
      from: l.from,
      ...(l.pinned ? { pinned: true } : {}),
      ...(l.lookedAt ? {} : { unchecked: true }),
      ...(due
        ? {
            outcomes: its.slice(0, ASK_LIMITS.LESSON_OUTCOMES_MAX).map((d) => ({
              feedback: d.feedback.slice(0, OUTCOME_TEXT_MAX),
              edited: d.edited.slice(0, 3).map((e) => ({
                section: e.section,
                before: e.before.slice(0, OUTCOME_TEXT_MAX),
                after: e.after.slice(0, OUTCOME_TEXT_MAX),
              })),
            })),
          }
        : {}),
    };
  });
}

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
export const lessonIdsOf = (raw: unknown): string[] =>
  Array.isArray(raw)
    ? [...new Set(raw.map(String).filter((x) => UUID.test(x)))].slice(
        0,
        ASK_LIMITS.LESSONS_MAX,
      )
    : [];

const whole = (x: unknown) => Math.max(0, Math.trunc(Number(x)) || 0);

/** The changes a run asks for; one that can't be read, or names a lesson twice, is left out. */
export function parseLessonCare(raw: unknown): LessonCareChange[] {
  const used = new Set<string>();
  return (Array.isArray(raw) ? raw : [])
    .slice(0, ASK_LIMITS.LESSONS_MAX)
    .flatMap((x: Record<string, unknown> | null) => {
      const kind = LESSON_CARE.find((k) => k === x?.kind);
      const ids = lessonIdsOf(x?.ids);
      if (!kind || !ids.length || ids.some((id) => used.has(id))) return [];
      const text =
        typeof x?.text === 'string' && x.text ? cleanLesson(x.text) : null;
      // Words that can't be kept are no reason to lose the lesson.
      if (x?.text && !text) return [];
      ids.forEach((id) => used.add(id));
      return [{ ids, kind, text, count: whole(x?.count), of: whole(x?.of) }];
    });
}

export interface ChangedLessonRow {
  id: string;
  text: string;
  change: LessonChanged;
  replacedById: string | null;
  at: Date;
  now: string | null;
  nowStatus: string | null;
}

/** Lessons that became one are one change. Rows come newest first. */
export function lessonChanges(rows: ChangedLessonRow[]): LessonChangeView[] {
  const out = new Map<string, LessonChangeView>();
  for (const r of rows) {
    const key = r.replacedById ?? r.id;
    const seen = out.get(key);
    if (seen) seen.was.push(r.text);
    else
      out.set(key, {
        ...r.change,
        id: r.id,
        was: [r.text],
        now: r.now,
        at: new Date(r.at).toISOString(),
        canUndo: !r.replacedById || r.nowStatus === 'active',
      });
  }
  return [...out.values()];
}

/** One proposal product owners were sent, and what came of it. */
export interface ProposalResult {
  lessonIds: string[];
  sentAt: Date;
  result: 'accepted' | 'edited' | 'rejected' | 'waiting';
  /** Null while it waits. */
  decidedAt: Date | null;
}

export function lessonResults(id: string, all: ProposalResult[]) {
  const out: LessonResults = {
    accepted: 0,
    edited: 0,
    rejected: 0,
    waiting: 0,
  };
  for (const p of all) if (p.lessonIds.includes(id)) out[p.result] += 1;
  return out;
}

const IST_MS = 5.5 * 60 * 60_000;
/** Months since year 0, in India. */
const monthNo = (d: Date) => {
  const ist = new Date(d.getTime() + IST_MS);
  return ist.getUTCFullYear() * 12 + ist.getUTCMonth();
};

/** Every month from the first decision to now, the empty ones too; at most the last `most`. */
export function resultsByMonth(
  all: ProposalResult[],
  now: Date,
  most: number,
): ProposalResults {
  const decided = all.flatMap((p) =>
    p.decidedAt && p.result !== 'waiting'
      ? [{ at: monthNo(p.decidedAt), result: p.result }]
      : [],
  );
  const used = all.filter((p) => p.lessonIds.length).map((p) => +p.sentAt);
  const lessonsSince = used.length
    ? new Date(Math.min(...used)).toISOString()
    : null;
  if (!decided.length) return { months: [], lessonsSince };
  const last = monthNo(now);
  const first = Math.max(
    Math.min(...decided.map((d) => d.at)),
    last - most + 1,
  );
  const months = Array.from(
    { length: Math.max(0, last - first + 1) },
    (_, i) => {
      const at = first + i;
      const of = (result: string) =>
        decided.filter((d) => d.at === at && d.result === result).length;
      return {
        month: `${Math.floor(at / 12)}-${String((at % 12) + 1).padStart(2, '0')}`,
        accepted: of('accepted'),
        edited: of('edited'),
        rejected: of('rejected'),
      };
    },
  );
  return { months, lessonsSince };
}
