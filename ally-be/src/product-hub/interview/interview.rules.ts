import { isTechnical, plainSource } from '../prd-document/prd-evidence.rules';
import { normaliseDraftFormat } from 'src/strategy-agent/engine/strategy-formats';
import type { JudgeSource } from '../pieces/piece-grading.judge';
import { fenceScrub } from 'src/strategy-agent/util/strategy-fence.util';
import { refClass, SOURCE_CLASS } from './research-sources';
import {
  HUB_OPEN_FORMAT,
  INTERVIEW_AGENT_SPECS,
  INTERVIEW_LIMITS,
  isInterviewAgent,
  type InterviewAgent,
  type QuestionStatus,
  CONFLICT_WAITING,
  EVIDENCE_PLAN_QUESTION,
  EVIDENCE_PLAN_WHY,
  HUB_EVIDENCE_PLAN_FORMAT,
  type BetDecisionStatus,
} from './interview.constants';
import { EVIDENCE_PLAN_REF } from '../old-roadmap/old-roadmap.rules';
import { hubDayLabel } from '../hub-day';

/**
 * Pure rules of the Opportunity case interview (chunk 06). No I/O: the service and the gateway
 * tools call these, and tests pin them.
 */

export interface ResearchFinding {
  /** `<runId>:<n>`: stable, so a later grading can quote it. */
  id: string;
  criterionKey: string;
  text: string;
  sourceLabel: string;
  sourceRef: string | null;
  /** answered: research settles the check; partly: some of it. */
  outcome: 'answered' | 'partly';
  /**
   * Chunk 10q: how sure the researcher is that this answers the check (0–1). Absent before 10q
   * (read as `ANSWER_FIRST.LEGACY_CONFIDENCE`). Code caps an ungrounded "answered" at partly.
   */
  confidence?: number;
  /** Chunk 09: the idea piece it was researched for (absent on chunk 06 findings). */
  ideaPieceId?: string;
  /** 12-23: when it was found, so a card asked before it can offer it. */
  at?: string;
}

export interface QuestionFacts {
  id: string;
  criterionKeys: string[];
  text: string;
  status: QuestionStatus;
  answer: string | null;
  createdAt: Date;
  answeredAt: Date | null;
  /** Chunk 07: who answered (the owner, or someone the card was passed to). */
  answeredByUserId?: number | null;
  answeredByName?: string | null;
  /** Chunk 07: who holds a `passed` card now. */
  holderUserId?: number | null;
  /** Chunk 09: the piece the card serves (every card has one; optional for older tests). */
  ideaPieceId?: string;
  /** The card's format: an evidence-plan card's answer is recorded as an evidence plan. */
  format?: string;
}

/**
 * What the grading judge may quote, with stable ids. Only Hub content (rule 2): the idea's own
 * words, the Hub ideas linked to it, the owner's answers to its cards, and what research recorded
 * from the allowlisted source tools. The same builder serves the context tool and the grading
 * tool, so the ids the critic quotes are the ids code checks.
 */
/**
 * Chunk 10q (owner, 12-10): every message the person writes is read against every open check,
 * on every piece. Their words are quotable as "Your words, <date>": the capture, each answer
 * (own words, picks, corrections) and what they typed in the composer about this idea.
 */
export const YOUR_WORDS = 'Your words';
export const yourWords = (at: Date | string | null | undefined): string => {
  // 12-11: the same day as the Opportunity's chips (India time), not UTC.
  const day = at ? hubDayLabel(at) : '';
  return day ? `${YOUR_WORDS}, ${day}` : YOUR_WORDS;
};

export function buildSources(input: {
  idea: {
    id: string;
    title: string;
    words: string;
    createdAt?: Date | string | null;
  };
  /** Chunk 10q: what the owner typed to the Hub about this idea, outside a card. */
  composer?: { id: string; words: string; createdAt: Date | string }[];
  linked: { id: string; title: string; words: string }[];
  questions: QuestionFacts[];
  research: ResearchFinding[];
  /** The idea's owner: an answer from anyone else names them and carries who answered (07). */
  ownerUserId?: number;
  /** Chunk 09, Strategy fit only: the Strategy Agent's statements, read-only. */
  strategy?: StrategyStatement[];
  /** Chunk 09: the strategy owner's answers to conflicts this idea raised. */
  conflicts?: ConflictFacts[];
}): JudgeSource[] {
  const out: JudgeSource[] = [
    {
      id: `idea:${input.idea.id}`,
      kind: 'answer',
      label: (input.idea.createdAt
        ? `${yourWords(input.idea.createdAt)}: the idea "${input.idea.title}"`
        : `The idea, in its owner's words: ${input.idea.title}`
      ).slice(0, 200),
      text: input.idea.words,
    },
    ...(input.composer ?? [])
      .filter((t) => t.words.trim())
      .map((t) => ({
        id: `words:${t.id}`,
        kind: 'answer' as const,
        label: `${yourWords(t.createdAt)}: what you wrote to the Hub`,
        text: t.words,
      })),
  ];
  for (const l of input.linked) {
    out.push({
      id: `linked:${l.id}`,
      kind: 'source',
      label: `Linked idea: ${l.title}`.slice(0, 200),
      text: l.words,
      linkedIdeaId: l.id,
    });
  }
  for (const q of input.questions) {
    if (q.status !== 'answered' || !q.answer) continue;
    const other =
      q.answeredByUserId != null &&
      input.ownerUserId != null &&
      q.answeredByUserId !== input.ownerUserId;
    const plan = q.format === HUB_EVIDENCE_PLAN_FORMAT;
    out.push({
      id: `answer:${q.id}`,
      kind: 'answer',
      label: `${plan ? 'Evidence plan: ' : ''}${
        other
          ? `${q.answeredByName || 'A colleague'}'s answer to "${q.text}"`
          : q.answeredAt
            ? `${yourWords(q.answeredAt)}: your answer to "${q.text}"`
            : `Owner's answer to "${q.text}"`
      }`.slice(0, 200),
      text: q.answer,
      ...(plan ? { sourceRef: `${EVIDENCE_PLAN_REF}:${q.id}` } : {}),
      ...(other ? { answeredByUserId: q.answeredByUserId } : {}),
    });
  }
  for (const r of input.research) {
    out.push({
      id: `research:${r.id}`,
      kind: 'source',
      label: r.sourceLabel.slice(0, 200),
      text: r.text,
      sourceRef: r.sourceRef ?? r.sourceLabel,
    });
  }
  for (const st of input.strategy ?? []) {
    out.push({
      id: `strategy:${st.id}`,
      kind: 'source',
      label: strategyLabel(st).slice(0, 200),
      text: st.statement,
      sourceRef: `strategy_element:${st.id}`,
    });
  }
  for (const c of input.conflicts ?? []) {
    if (c.status !== 'answered' || !c.answer) continue;
    out.push({
      id: `strategy_answer:${c.id}`,
      kind: 'source',
      label:
        `The strategy owner's decision on "${c.statement.slice(0, 80)}"`.slice(
          0,
          200,
        ),
      text: c.answer,
      sourceRef: c.answerId ? `strategy_answer:${c.answerId}` : undefined,
    });
  }
  return out;
}

// ── Chunk 09: pieces after the Opportunity case, and the Strategy Agent's model ───

/** One statement of the Strategy Agent's model, as the Hub reads it (read-only). */
export interface StrategyStatement {
  id: string;
  section: string;
  /** The Strategy Agent's section key (`bets`, `non_goals`, …); absent in older fakes. */
  sectionKey?: string;
  status: 'unknown' | 'hypothesis' | 'decided';
  statement: string;
  /** The owner wrote it themselves, rather than answering a question. */
  ownersOwnEdit?: boolean;
}

export interface ConflictFacts {
  id: string;
  ideaPieceId: string;
  criterionKey: string;
  elementId: string;
  statement: string;
  status: string;
  answer: string | null;
  answerId?: string | null;
}

export const strategyLabel = (s: StrategyStatement): string =>
  `Strategy · ${s.section} (${s.status})`;

/** What a piece-scoped read keeps: this piece's cards and findings (chunk 06's had no piece). */
export function cardsOf<T extends { ideaPieceId?: string }>(
  cards: T[],
  ideaPieceId: string,
): T[] {
  return cards.filter((q) => !q.ideaPieceId || q.ideaPieceId === ideaPieceId);
}

export function findingsOf(
  research: ResearchFinding[],
  ideaPieceId: string,
  criterionKeys: string[],
): ResearchFinding[] {
  return research.filter((r) =>
    r.ideaPieceId
      ? r.ideaPieceId === ideaPieceId
      : criterionKeys.includes(r.criterionKey),
  );
}

/** Criteria a conflict holds: not asked, never met, until the strategy owner answers. */
export function heldByConflict(
  conflicts: ConflictFacts[],
  ideaPieceId: string,
): string[] {
  return [
    ...new Set(
      conflicts
        .filter(
          (c) =>
            c.ideaPieceId === ideaPieceId &&
            (CONFLICT_WAITING as readonly string[]).includes(c.status),
        )
        .map((c) => c.criterionKey),
    ),
  ];
}

/** A pinned piece as the runner reads it (chunk 05's view). */
export interface PieceTurn {
  id: string;
  agent: string;
  needed: boolean | null;
  state: 'open' | 'locked';
  /** Required checks not met. */
  gaps: string[];
  /** Of those, the ones that can't be asked now (asked enough, out with someone, held). */
  blocked: string[];
}

/** Whether a piece's interview may run: open, ours, needed, and what it builds on is locked. */
export function isReady(pieces: PieceTurn[], p: PieceTurn): boolean {
  if (p.state !== 'open' || !isInterviewAgent(p.agent)) return false;
  if (p.agent !== 'idea' && p.needed !== true) return false;
  const locked = (agent: InterviewAgent) =>
    pieces.filter((x) => x.agent === agent).every((x) => x.state === 'locked');
  return INTERVIEW_AGENT_SPECS[p.agent].buildsOn.every(locked);
}

/**
 * Which piece the interview works on next (chunk 09, build 1). Code decides, in Settings' order:
 * the Opportunity case first (the `idea` agent: always, as in chunk 06); then each needed piece
 * whose agent this chunk runs, once every piece it builds on has locked. A piece with something
 * askable wins over one whose every open check waits on someone; if all wait, the first open one
 * runs (to grade new answers). Null when nothing can run.
 */
export function nextPiece(
  pieces: PieceTurn[],
  prefer?: string | null,
): PieceTurn | null {
  const ready = pieces.filter((p) => isReady(pieces, p));
  const preferred = prefer ? ready.find((p) => p.id === prefer) : undefined;
  if (preferred) return preferred;
  const askable = ready.find((p) => p.gaps.some((k) => !p.blocked.includes(k)));
  return askable ?? ready[0] ?? null;
}

const words = (text: string): Set<string> =>
  new Set(
    String(text ?? '')
      .toLowerCase()
      .replace(/[^a-z0-9 ]+/g, ' ')
      .split(/\s+/)
      .filter((w) => w.length > 3),
  );

/** Jaccard similarity of two texts' content words (the port ranker's measure). */
export function similarity(a: string, b: string): number {
  const wa = words(a);
  const wb = words(b);
  if (!wa.size || !wb.size) return 0;
  let shared = 0;
  for (const w of wa) if (wb.has(w)) shared += 1;
  return shared / (wa.size + wb.size - shared);
}

/** Whether `text` is really in what the person wrote: at least half its content words are theirs. */
export function saidBy(text: string, theirWords: string): boolean {
  const mine = words(text);
  if (!mine.size) return false;
  const theirs = words(theirWords);
  return [...mine].filter((w) => theirs.has(w)).length >= mine.size / 2;
}

export interface CleanQuestion {
  criterionKeys: string[];
  confirms?: boolean;
  text: string;
  why: string;
  researchNote: string | null;
  format: string;
  options: { label: string; consequence?: string }[];
}

export type QuestionCheck =
  | { ok: true; question: CleanQuestion }
  | { ok: false; refused: string; detail?: string };

const str = (v: unknown, max: number): string =>
  typeof v === 'string' ? v.trim().slice(0, max) : '';

/**
 * Checks a question draft before it reaches a person:
 *  - research answered it → refused (rule 4: never ask what can be looked up). The one exception is
 *    a **confirm** card: research answered a check, but the check's evidence rule needs the owner's
 *    word (the seeded Opportunity case asks for an `answer` on every check), so the card shows what
 *    research found and asks only whether it holds. It must carry the finding (`researchNote`);
 *  - it serves no open gap → refused (asks only what the lock still needs);
 *  - a confirm card on a check research did not answer → asked as a plain open question (no
 *    invented finding, no options);
 *  - a check already asked ASKS_PER_CHECK times is left for a person to pass on (chunk 07), not
 *    asked again in other words → refused when that leaves the card serving nothing;
 *  - more than one question on the card → refused (one thing at a time);
 *  - the same checks were asked in near-identical words before → refused;
 *  - its format must be `open` or valid in the port's format registry.
 */
export function checkQuestion(
  input: Record<string, unknown>,
  gaps: string[],
  earlier: QuestionFacts[],
  researched: string[] = [],
  since: Record<string, Date> = {},
  planKeys: string[] = [],
): QuestionCheck {
  const research = (input.researchCheck ?? {}) as Record<string, unknown>;
  const confirms = input.confirms === true;
  if (research.outcome === 'answered' && !confirms) {
    return { ok: false, refused: 'research_answered' };
  }
  const keys = Array.isArray(input.criterionKeys)
    ? [...new Set(input.criterionKeys.filter((k) => typeof k === 'string'))]
    : [];
  const open = keys.filter((k) => gaps.includes(k));
  if (!open.length) {
    return {
      ok: false,
      refused: 'not_a_gap',
      detail: `Open checks: ${gaps.join(', ') || 'none'}.`,
    };
  }
  // Missing evidence never strands an idea (owner, 12-10): a check with no source whose plan card
  // was never asked gets it, even when the check's own asks are used up.
  const planDue = open.filter(
    (k) => planKeys.includes(k) && !evidencePlanAsked(earlier, k),
  );
  const enough = askedEnough(earlier, open, since).filter(
    (k) => !planDue.includes(k),
  );
  let serving = open.filter((k) => !enough.includes(k));
  if (!serving.length) {
    return {
      ok: false,
      refused: 'asked_enough',
      detail: `Already asked ${INTERVIEW_LIMITS.ASKS_PER_CHECK} times: ${open.join(', ')}.`,
    };
  }
  // No source for a two-sources check: ask once for the evidence plan, in code's own words, never
  // again for sources (owner, 12-09). A card that also serves other checks serves only those.
  const plans = serving.filter((k) => planKeys.includes(k));
  if (plans.length && plans.length < serving.length) {
    serving = serving.filter((k) => !plans.includes(k));
  } else if (plans.length && !confirms) {
    const asked = earlier.find(
      (q) =>
        q.format === HUB_EVIDENCE_PLAN_FORMAT &&
        q.criterionKeys.some((k) => plans.includes(k)),
    );
    if (asked) {
      return { ok: false, refused: 'asked_before', detail: asked.text };
    }
    return {
      ok: true,
      question: {
        criterionKeys: plans,
        text: EVIDENCE_PLAN_QUESTION,
        why: EVIDENCE_PLAN_WHY,
        researchNote: null,
        format: HUB_EVIDENCE_PLAN_FORMAT,
        options: [],
      },
    };
  }
  // A confirm card on a check research did not answer would show an invented finding. It is
  // asked as a plain question instead, in the person's own words, without the finding or the
  // options: refusing it left the check unasked with nothing else to ask (12-11 e2e: non_goals
  // confirmed once, not met, then every re-ask drafted as a confirm and refused).
  const demoted = confirms && !serving.every((k) => researched.includes(k));
  const asConfirm = confirms && !demoted;
  if (!asConfirm && serving.every((k) => researched.includes(k))) {
    return {
      ok: false,
      refused: 'research_answered',
      detail:
        'Research answered these checks: ask the owner only to confirm what it found.',
    };
  }
  const researchNote = demoted
    ? null
    : str(input.researchNote, INTERVIEW_LIMITS.RESEARCH_NOTE_MAX) || null;
  if (asConfirm && !researchNote) {
    return { ok: false, refused: 'confirm_needs_finding' };
  }
  const text = str(input.text, INTERVIEW_LIMITS.TEXT_MAX);
  const why = str(input.why, INTERVIEW_LIMITS.WHY_MAX);
  if (!text || !why) return { ok: false, refused: 'needs_text_and_why' };
  // One card asks one thing: a second question mark is a second question.
  if ((text.match(/\?/g) ?? []).length > 1) {
    return { ok: false, refused: 'two_questions' };
  }
  const repeat = earlier.find(
    (q) =>
      q.criterionKeys.some((k) => serving.includes(k)) &&
      similarity(q.text, text) >= INTERVIEW_LIMITS.DUPLICATE_SIMILARITY,
  );
  if (repeat) {
    return { ok: false, refused: 'asked_before', detail: repeat.text };
  }
  let format = demoted
    ? HUB_OPEN_FORMAT
    : str(input.format, 20) || HUB_OPEN_FORMAT;
  let options: { label: string; consequence?: string }[] = [];
  if (format !== HUB_OPEN_FORMAT) {
    const norm = normaliseDraftFormat({
      format,
      options: input.options,
      formatConfig: input.formatConfig,
    });
    if (norm.ok) {
      format = norm.format;
      options = norm.options
        .slice(0, INTERVIEW_LIMITS.OPTIONS_MAX)
        .map((o) => ({
          label: str(o.label, INTERVIEW_LIMITS.OPTION_MAX),
          ...(o.consequence
            ? { consequence: str(o.consequence, INTERVIEW_LIMITS.OPTION_MAX) }
            : {}),
        }))
        .filter((o) => o.label);
    } else {
      // A half-valid format is shown as an open question, never half-valid (as the port drops it).
      format = HUB_OPEN_FORMAT;
    }
  }
  return {
    ok: true,
    question: {
      criterionKeys: serving,
      ...(asConfirm ? { confirms: true } : {}),
      text,
      why,
      researchNote,
      format,
      options,
    },
  };
}

/**
 * The checks the interview asks an evidence plan for instead of sources (owner, 12-09): open
 * `two_sources` checks research found no source for and no source is recorded on.
 */
export function evidencePlanKeys(
  criteria: {
    key: string;
    evidenceRule: string;
    verdict?: string;
    evidence?: { kind?: string; withdrawn?: unknown }[];
  }[],
  research: ResearchFinding[],
): string[] {
  return criteria
    .filter(
      (c) =>
        c.evidenceRule === 'two_sources' &&
        c.verdict !== 'met' &&
        !research.some((r) => r.criterionKey === c.key) &&
        !(c.evidence ?? []).some((e) => e.kind === 'source' && !e.withdrawn),
    )
    .map((c) => c.key);
}

/** Why a finding was not recorded (in the research step's log, so a drop can be diagnosed). */
export type FindingDropReason =
  | 'unknown_check'
  | 'no_text'
  | 'no_source'
  | 'source_not_returned'
  | 'over_limit';

export interface DroppedFinding {
  criterionKey: string;
  sourceLabel: string;
  reason: FindingDropReason;
}

/** How many dropped findings an answer lists one by one (the count is always whole). */
const DROPPED_LISTED = 10;

/**
 * The forms of a lookup's value a finding may cite: as code stored it, and as the model read it.
 * The gateway's data fence (`fenceScrub`) rewrites what the model reads: an analytics ref's window
 * (`2026-09-11..2026-12-10`, 16 digits) reaches the model as `[phone]`. A finding citing the ref
 * as the model was given it must still match the hit code stored.
 */
const seenForms = (v: string | undefined): string[] =>
  v ? [...new Set([v, fenceScrub(v)])] : [];

/** `analytics:<metric>`: an analytics ref's head names its metric, whatever window follows. */
const analyticsHead = (v: string | undefined): string | null => {
  const head = String(v ?? '')
    .trim()
    .split(/\s+/)[0]
    .toLowerCase();
  return head.startsWith(`${SOURCE_CLASS.ANALYTICS}:`) &&
    head.length > SOURCE_CLASS.ANALYTICS.length + 1
    ? head
    : null;
};

/** Whether the evidence-plan card was asked for a check (a withdrawn card doesn't count). */
export function evidencePlanAsked(
  questions: Pick<QuestionFacts, 'criterionKeys' | 'status' | 'format'>[],
  key: string,
): boolean {
  return questions.some(
    (q) =>
      q.format === HUB_EVIDENCE_PLAN_FORMAT &&
      q.status !== 'withdrawn' &&
      q.criterionKeys.includes(key),
  );
}

/** Research findings as recorded: each names an open-or-not criterion of the piece and a source. */
export function cleanFindings(
  runId: string,
  startAt: number,
  input: unknown,
  criterionKeys: string[],
  seen: SeenHit[] = [],
): {
  kept: ResearchFinding[];
  dropped: number;
  droppedReasons: DroppedFinding[];
} {
  const raw = Array.isArray(input) ? input : [];
  const kept: ResearchFinding[] = [];
  const droppedReasons: DroppedFinding[] = [];
  let dropped = 0;
  const drop = (
    criterionKey: string,
    sourceLabel: string,
    reason: FindingDropReason,
  ) => {
    dropped += 1;
    if (droppedReasons.length < DROPPED_LISTED) {
      droppedReasons.push({ criterionKey, sourceLabel, reason });
    }
  };
  for (const f of raw.slice(0, INTERVIEW_LIMITS.FINDINGS_PER_CALL)) {
    const o = (f ?? {}) as Record<string, unknown>;
    // The brief names each check as `[key]`: a key sent back in its brackets is the same key.
    const criterionKey = str(o.criterionKey, 80)
      .replace(/^\[(.*)\]$/, '$1')
      .trim();
    const text = str(o.text, INTERVIEW_LIMITS.FINDING_MAX);
    const sourceLabel = str(o.sourceLabel, 200);
    // Every claim has a source (rule 5).
    if (!criterionKeys.includes(criterionKey)) {
      drop(criterionKey, sourceLabel, 'unknown_check');
      continue;
    }
    if (!text) {
      drop(criterionKey, sourceLabel, 'no_text');
      continue;
    }
    if (!sourceLabel) {
      drop(criterionKey, sourceLabel, 'no_source');
      continue;
    }
    // …and that source is one a lookup in this run returned: no invented sources.
    const modelRef = str(o.sourceRef, 500);
    const cited = [sourceLabel, modelRef]
      .map(normSource)
      .filter((x) => x.length >= 3);
    const citedHeads = [sourceLabel, modelRef]
      .map(analyticsHead)
      .filter((x): x is string => !!x);
    const matches = (source: string | undefined) =>
      seenForms(source).some((form) => {
        const n = normSource(form);
        return (
          n.length >= 3 && cited.some((c) => c.includes(n) || n.includes(c))
        );
      });
    const sameMetric = (ref: string | undefined) => {
      const head = analyticsHead(ref);
      return !!head && citedHeads.includes(head);
    };
    const hits = seen.filter(
      (h) => matches(h.source) || matches(h.ref) || sameMetric(h.ref),
    );
    if (!hits.length) {
      drop(criterionKey, sourceLabel, 'source_not_returned');
      continue;
    }
    // Chunk 10o: a hit with its own class-prefixed ref names the source; the model's ref doesn't.
    // The hit the finding names exactly wins over one a loose match caught.
    const exact = (v: string | undefined) =>
      seenForms(v).some((form) => cited.includes(normSource(form)));
    const ref = (
      hits.find((h) => h.ref && (exact(h.ref) || exact(h.source))) ??
      hits.find((h) => h.ref && sameMetric(h.ref)) ??
      hits.find((h) => h.ref)
    )?.ref;
    // "Answered" only when what the lookup returned says it; otherwise it is context (partly).
    // Chunk 10q: read against everything the cited sources returned together, so a finding that
    // joins two hits of one lookup (a role list and what that role does) can be backed.
    const backed =
      grounded(text, hits.flatMap((h) => seenForms(h.text)).join(' ')) >=
      INTERVIEW_LIMITS.FINDING_GROUNDED;
    const conf = typeof o.confidence === 'number' ? o.confidence : NaN;
    kept.push({
      id: `${runId}:${startAt + kept.length}`,
      criterionKey,
      text,
      sourceLabel,
      sourceRef: ref ?? (modelRef || null),
      outcome: o.outcome === 'answered' && backed ? 'answered' : 'partly',
      // Chunk 10q: the researcher's confidence, 0–1; an ungrounded finding never counts as sure.
      ...(Number.isFinite(conf)
        ? {
            confidence:
              Math.round(Math.max(0, Math.min(backed ? 1 : 0.7, conf)) * 100) /
              100,
          }
        : {}),
    });
  }
  for (const f of raw.slice(INTERVIEW_LIMITS.FINDINGS_PER_CALL)) {
    const o = (f ?? {}) as Record<string, unknown>;
    drop(str(o.criterionKey, 80), str(o.sourceLabel, 200), 'over_limit');
  }
  return { kept, dropped, droppedReasons };
}

const normSource = (v: string): string =>
  v
    .toLowerCase()
    .replace(/[^a-z0-9/._-]+/g, ' ')
    .trim();

const SOURCE_KEYS = [
  'path',
  'file',
  'title',
  'name',
  'slug',
  'url',
  'route',
  'table',
];
const TEXT_KEYS = [
  'text',
  'detail',
  'snippet',
  'summary',
  'content',
  'description',
  'line',
  'lines',
  'excerpt',
];

export interface SeenHit {
  source: string;
  text: string;
  /**
   * Chunk 10o: the hit's own class-prefixed `sourceRef` (`analytics:…`, `web:https://…`), when
   * the lookup gave one. A finding that cites the hit carries this ref, set by code.
   */
  ref?: string;
}

const flatText = (v: unknown): string =>
  typeof v === 'string'
    ? v
    : Array.isArray(v)
      ? v.map(flatText).join(' ')
      : v && typeof v === 'object'
        ? Object.values(v as Record<string, unknown>)
            .map(flatText)
            .join(' ')
        : '';

/** What a lookup returned (each hit's path or title, and its text), to check findings against. */
export function sourceHits(
  value: unknown,
  out: SeenHit[] = [],
  depth = 0,
): SeenHit[] {
  if (depth > 5 || out.length >= 100 || value == null) return out;
  if (Array.isArray(value)) {
    for (const v of value.slice(0, 100)) sourceHits(v, out, depth + 1);
  } else if (typeof value === 'object') {
    const o = value as Record<string, unknown>;
    const key = SOURCE_KEYS.find(
      (k) => typeof o[k] === 'string' && (o[k] as string).trim(),
    );
    if (key) {
      const ref =
        typeof o.sourceRef === 'string' && refClass(o.sourceRef)
          ? o.sourceRef.trim().slice(0, 500)
          : undefined;
      // Chunk 10q: a hit whose words sit under other keys (a role's `people`, a catalog row) is
      // read from its own string fields, not left blank: a blank hit can back no finding.
      const keyed = TEXT_KEYS.map((k) => flatText(o[k]))
        .join(' ')
        .trim();
      const own = Object.entries(o)
        .filter(
          ([k, v]) => k !== key && k !== 'sourceRef' && typeof v === 'string',
        )
        .map(([, v]) => v as string)
        .join(' ')
        .trim();
      out.push({
        source: (o[key] as string).trim().slice(0, 300),
        text: (keyed || own).slice(0, 2000),
        ...(ref ? { ref } : {}),
      });
    }
    for (const [k, v] of Object.entries(o)) {
      if (v && typeof v === 'object' && !TEXT_KEYS.includes(k)) {
        sourceHits(v, out, depth + 1);
      }
    }
  }
  return out;
}

/** Share of a finding's words that the cited hit's text contains. */
function grounded(finding: string, hit: string): number {
  // Plurals count as the word ("admins" is "admin"): a finding names groups, a list names roles.
  const stem = (w: string) =>
    w.length > 4 && w.endsWith('s') ? w.slice(0, -1) : w;
  const words = (t: string) =>
    new Set(
      t
        .toLowerCase()
        .replace(/[^a-z0-9 ]+/g, ' ')
        .split(' ')
        .filter((w) => w.length > 3)
        .map(stem),
    );
  const f = words(finding);
  if (!f.size) return 0;
  const h = words(hit);
  return [...f].filter((w) => h.has(w)).length / f.size;
}

/**
 * Chunk 10q: open checks a person answered after the last grade of their piece. They wait for a
 * grade before anything asks them again: an answer no grade has read is not a gap yet (the 12-10
 * e2e re-asked four answered checks while grading was down). `gradedAt` null: never graded;
 * undefined: unknown (a store that keeps no marks), so nothing waits.
 */
export function awaitingGrade(
  questions: QuestionFacts[],
  gaps: string[],
  gradedAt: Date | null | undefined,
  pieceId?: string,
): string[] {
  if (gradedAt === undefined) return [];
  return gaps.filter((k) =>
    questions.some(
      (q) =>
        q.status === 'answered' &&
        q.criterionKeys.includes(k) &&
        (!pieceId || !q.ideaPieceId || q.ideaPieceId === pieceId) &&
        !!q.answeredAt &&
        (!gradedAt || new Date(q.answeredAt) > gradedAt),
    ),
  );
}

/**
 * Open checks already asked ASKS_PER_CHECK times (withdrawn cards don't count). `since` restarts
 * the count for a check: cards asked before it don't count (the product owner declined an
 * "outside the bets" answer, so the owner is asked afresh to name a bet).
 */
export function askedEnough(
  questions: QuestionFacts[],
  gaps: string[],
  since: Record<string, Date> = {},
): string[] {
  return gaps.filter(
    (k) =>
      questions.filter(
        (q) =>
          q.status !== 'withdrawn' &&
          q.criterionKeys.includes(k) &&
          !(since[k] && new Date(q.createdAt) < since[k]),
      ).length >= INTERVIEW_LIMITS.ASKS_PER_CHECK,
  );
}

/** Checks the owner said Not sure or Skip to, with days since: the ranker asks them last. */
export function setAside(
  questions: QuestionFacts[],
  now: Date,
): Record<string, number> {
  const out: Record<string, number> = {};
  for (const q of questions) {
    if (q.status !== 'not_sure' && q.status !== 'skipped') continue;
    const at = q.answeredAt ?? q.createdAt;
    const days = (now.getTime() - new Date(at).getTime()) / 86_400_000;
    for (const k of q.criterionKeys) {
      out[k] = Math.min(out[k] ?? Infinity, Math.max(0, days));
    }
  }
  return out;
}

/** Checks research answered by itself (a finding with outcome `answered`). */
export function researchedKeys(research: ResearchFinding[]): string[] {
  return [
    ...new Set(
      research
        .filter((r) => r.outcome === 'answered')
        .map((r) => r.criterionKey),
    ),
  ];
}

/**
 * Checks with a card out with someone (chunk 07, status `passed`): the interview doesn't ask the
 * owner about them again while that person has the card.
 */
export function passedOut(questions: QuestionFacts[]): string[] {
  return [
    ...new Set(
      questions
        .filter((q) => q.status === 'passed')
        .flatMap((q) => q.criterionKeys),
    ),
  ];
}

/**
 * A run step's `log`, as kept on `product_hub_interview_runs.steps`: enough to tell from prod data
 * which filter emptied a bench (raw and kept candidate counts, a redraft, ranked bench size, ask
 * refusals) without storing research activity or model call lists in full. Scalars are kept
 * (strings cut to 200 characters); a list of small objects keeps its first five, scalars only; any
 * other list or object becomes its length.
 */
export function compactStepLog(log: unknown): Record<string, unknown>[] {
  const scalar = (v: unknown): unknown =>
    typeof v === 'string'
      ? v.slice(0, 200)
      : typeof v === 'number' || typeof v === 'boolean' || v === null
        ? v
        : undefined;
  const flat = (o: unknown): Record<string, unknown> => {
    const out: Record<string, unknown> = {};
    if (!o || typeof o !== 'object' || Array.isArray(o)) return out;
    for (const [k, v] of Object.entries(o as Record<string, unknown>)) {
      const s = scalar(v);
      if (s !== undefined) out[k] = s;
    }
    return out;
  };
  return (Array.isArray(log) ? log : []).slice(0, 4).map((entry) => {
    const out: Record<string, unknown> = {};
    if (!entry || typeof entry !== 'object') return out;
    for (const [k, v] of Object.entries(entry as Record<string, unknown>)) {
      const s = scalar(v);
      if (s !== undefined) out[k] = s;
      else if (Array.isArray(v)) {
        out[k] =
          k === 'refusals' || k === 'calls'
            ? v.slice(0, 5).map(flat)
            : v.length;
      }
    }
    return out;
  });
}

// ── "Outside the strategy bets": the product owner decides ─────────────────────

/** A decision on an "outside the bets" answer, as the rules read it. */
export interface BetDecisionFacts {
  id: string;
  ideaPieceId: string;
  criterionKey: string;
  status: BetDecisionStatus;
  decidedAt: Date | null;
}

/** Checks waiting on the product owner's decision: not asked again meanwhile. */
export function heldByBetDecision(
  decisions: BetDecisionFacts[],
  ideaPieceId: string,
): string[] {
  return [
    ...new Set(
      decisions
        .filter((d) => d.ideaPieceId === ideaPieceId && d.status === 'open')
        .map((d) => d.criterionKey),
    ),
  ];
}

/** Per check of this piece, the last decline: asks before it no longer count (askedEnough). */
export function declinedSince(
  decisions: BetDecisionFacts[],
  ideaPieceId: string,
): Record<string, Date> {
  const out: Record<string, Date> = {};
  for (const d of decisions) {
    if (d.ideaPieceId !== ideaPieceId || d.status !== 'declined') continue;
    if (!d.decidedAt) continue;
    const at = new Date(d.decidedAt);
    if (!out[d.criterionKey] || out[d.criterionKey] < at)
      out[d.criterionKey] = at;
  }
  return out;
}

/**
 * Chunk 10m: a check asked enough that the idea's owner took back ("Answer it myself") to answer
 * themselves, when nobody else could take it. Recorded as a `take_back` move on its last card.
 */
export interface TakeBackFacts {
  ideaPieceId: string;
  criterionKey: string;
  at: Date | string;
}

/** Per check of this piece, the last time its owner took it back: asks before it don't count. */
export function takenBackSince(
  takeBacks: TakeBackFacts[],
  ideaPieceId: string,
): Record<string, Date> {
  const out: Record<string, Date> = {};
  for (const t of takeBacks) {
    if (t.ideaPieceId !== ideaPieceId || !t.criterionKey) continue;
    const at = new Date(t.at);
    if (Number.isNaN(at.getTime())) continue;
    if (!out[t.criterionKey] || out[t.criterionKey] < at)
      out[t.criterionKey] = at;
  }
  return out;
}

/**
 * Per check of this piece, from when its asks count again (askedEnough): the later of the last
 * "outside the bets" decline and the last time the owner took it back.
 */
export function askAgainSince(
  decisions: BetDecisionFacts[],
  takeBacks: TakeBackFacts[],
  ideaPieceId: string,
): Record<string, Date> {
  const out = declinedSince(decisions, ideaPieceId);
  for (const [k, at] of Object.entries(
    takenBackSince(takeBacks, ideaPieceId),
  )) {
    if (!out[k] || out[k] < at) out[k] = at;
  }
  return out;
}

/**
 * A piece's checks asked enough that wait for someone who knows (chunk 07's "Asked twice, still
 * open"): open, asked ASKS_PER_CHECK times since `since`, not out with someone on a passed card,
 * not held by a conflict or a bet decision, and not on a card being asked right now (prod 12-11:
 * a re-asked check showed as a card and as stuck at once). The owner may pass each, or take it
 * back.
 */
export function stuckChecks(input: {
  cards: QuestionFacts[];
  gaps: string[];
  since: Record<string, Date>;
  held: string[];
}): string[] {
  const out = passedOut(input.cards);
  const live = new Set(
    input.cards
      .filter((q) => q.status === 'asked')
      .flatMap((q) => q.criterionKeys),
  );
  return askedEnough(input.cards, input.gaps, input.since).filter(
    (k) => !out.includes(k) && !input.held.includes(k) && !live.has(k),
  );
}

/**
 * "Not quite" (chunk 10q) as a restart of a check's asks, like a take-back: the owner asked to be
 * asked again, so the asks before it don't count towards "asked twice" (prod 12-11).
 */
export function reopensAsTakeBacks(
  reopens: {
    ideaPieceId: string;
    criterionKey: string;
    createdAt: Date | string;
  }[],
): TakeBackFacts[] {
  return reopens.map((r) => ({
    ideaPieceId: r.ideaPieceId,
    criterionKey: r.criterionKey,
    at: r.createdAt,
  }));
}

/** A piece as the "outside the bets" rule reads it (chunk 05's view). */
export interface BetPieceFacts {
  id: string;
  agent: string;
  state: 'open' | 'locked';
  criteria: {
    key: string;
    required: boolean;
    evidenceRule: string;
    verdict: 'met' | 'partly_met' | 'missing';
    evidence?: {
      id?: string;
      kind?: string;
      grade: string;
      counts: boolean;
      quote: string | null;
      withdrawn: unknown;
      createdAt?: Date | string;
    }[];
  }[];
}

export interface BetCandidate {
  criterionKey: string;
  /** The owner's reason: their latest met answer's quote. */
  reason: string;
  /** The met answer evidence a decline withdraws. */
  answerEvidenceIds: string[];
  /** Every met answer's quote, newest first: what `betNamedIn` reads. */
  answers?: string[];
}

/** The Strategy Agent's section whose statements are the strategy's bets. */
export const STRATEGY_BETS_SECTION = 'bets';
/** Share of a bet's words an answer must carry to name it, and the fewest such words. */
export const BET_NAMED_SHARE = 0.6;
export const BET_NAMED_MIN_WORDS = 4;

const betWords = (t: string): string[] => [
  ...new Set(
    t
      .toLowerCase()
      .replace(/[^a-z0-9 ]+/g, ' ')
      .split(' ')
      .filter((w) => w.length > 3)
      .map((w) => (w.endsWith('s') ? w.slice(0, -1) : w)),
  ),
];

/**
 * The bet an owner's answer names, if any (code, not the judge): a statement in the strategy's
 * Bets section, decided or a hypothesis, whose words the answer carries (BET_NAMED_SHARE of them,
 * at least BET_NAMED_MIN_WORDS). Prod 12-09: the owner wrote "it serves the decided bet that NGOs
 * bear the ongoing running costs of the software after pilot funding", the judge quoted only the
 * answer, and the Hub asked the product owner to accept it as outside the bets. When an answer
 * names a bet, that statement is the check's source, and nobody needs to decide.
 */
export function betNamedIn(
  answers: string[],
  statements: StrategyStatement[],
): StrategyStatement | null {
  let best: { st: StrategyStatement; share: number } | null = null;
  const said = new Set(answers.flatMap(betWords));
  if (!said.size) return null;
  for (const st of statements) {
    if (st.sectionKey !== STRATEGY_BETS_SECTION) continue;
    if (st.status !== 'decided' && st.status !== 'hypothesis') continue;
    const bet = betWords(st.statement);
    const hit = bet.filter((w) => said.has(w)).length;
    if (hit < BET_NAMED_MIN_WORDS) continue;
    const share = hit / bet.length;
    if (share < BET_NAMED_SHARE) continue;
    if (!best || share > best.share) best = { st, share };
  }
  return best?.st ?? null;
}

/**
 * The checks the product owner must decide, in code (rule 3): on a Strategy fit piece that is
 * open, a required check whose rule is `answer_and_source` and which is partly met because a
 * counting, met answer exists but no counting, met source does. Not one already waiting on the
 * product owner or accepted, not one a strategy conflict holds, and after a decline only once the
 * owner has answered a card on it again.
 */
/** The card option's label (answer-first.rules' OUTSIDE_BETS_OPTION; no import cycle). */
const OUTSIDE_BETS_ANSWER = 'Outside the current bets';

export function outsideBetsCandidates(input: {
  piece: BetPieceFacts;
  decisions: BetDecisionFacts[];
  conflictHeld: string[];
  questions: QuestionFacts[];
}): BetCandidate[] {
  const { piece } = input;
  if (piece.agent !== 'strategy' || piece.state !== 'open') return [];
  const out: BetCandidate[] = [];
  for (const c of piece.criteria) {
    if (!c.required || c.evidenceRule !== 'answer_and_source') continue;
    if (c.verdict !== 'partly_met') continue;
    if (input.conflictHeld.includes(c.key)) continue;
    // Chunk 10q: "Outside the current bets" picked from a card is the owner saying so, even when
    // the grader finds it short of a reason (12-10 e2e: graded partly, so the piece stranded).
    // Whether it is worth doing anyway is the product owner's call.
    const live = (c.evidence ?? []).filter(
      (e) =>
        !e.withdrawn &&
        e.counts &&
        (e.grade === 'met' ||
          (e.kind === 'answer' &&
            e.grade === 'partly_met' &&
            String(e.quote ?? '')
              .trim()
              .startsWith(OUTSIDE_BETS_ANSWER))),
    );
    const answers = live.filter((e) => e.kind === 'answer' && e.id);
    if (!answers.length || live.some((e) => e.kind === 'source')) continue;
    const mine = input.decisions.filter(
      (d) => d.ideaPieceId === piece.id && d.criterionKey === c.key,
    );
    if (mine.some((d) => d.status === 'open' || d.status === 'accepted'))
      continue;
    const declined = declinedSince(input.decisions, piece.id)[c.key];
    if (declined) {
      const answeredSince = input.questions.some(
        (q) =>
          (!q.ideaPieceId || q.ideaPieceId === piece.id) &&
          q.status === 'answered' &&
          q.criterionKeys.includes(c.key) &&
          !!q.answeredAt &&
          new Date(q.answeredAt) > declined,
      );
      if (!answeredSince) continue;
    }
    const newest = [...answers].sort(
      (a, b) =>
        new Date(b.createdAt ?? 0).getTime() -
        new Date(a.createdAt ?? 0).getTime(),
    );
    out.push({
      criterionKey: c.key,
      reason: (newest[0].quote ?? '').trim(),
      answerEvidenceIds: answers.map((e) => e.id!),
      answers: newest.map((e) => (e.quote ?? '').trim()).filter(Boolean),
    });
  }
  return out.filter((x) => x.reason);
}

const answerWords = (t: string) =>
  t
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();

/**
 * 12-10: whether a piece of evidence was taken from an answer: the quote is the answer, or a part
 * of it at least a few words long (the judge quotes the part that meets a check). A correction
 * carries these over to the corrected words, so the PRD stops repeating what was corrected.
 */
export function quotesAnswer(quote: string | null, answer: string): boolean {
  if (!quote) return false;
  const q = answerWords(quote);
  const a = answerWords(answer);
  if (!q || !a) return false;
  if (q === a) return true;
  return q.split(' ').length >= 3 && (a.includes(q) || q.includes(a));
}

/**
 * 12-11: the checks a finished run's settle plan meant to ask, when the run asked nothing and
 * locked nothing (its question drafter failed, or every draft was refused). Code then writes the
 * card itself. Empty when the run asked, locked, or never planned an ask.
 */
export function silentAsks(
  res: {
    outcome?: Record<string, unknown> | null;
    steps?: Record<string, unknown>[];
  } | null,
): string[] {
  if (!res) return [];
  if (res.outcome?.asked || res.outcome?.locked) return [];
  const settle = (res.steps ?? []).find((s) => s.name === 'settle');
  const log: unknown[] = Array.isArray(settle?.log) ? settle.log : [];
  return [
    ...new Set(
      log.flatMap((e) => {
        const o = (e ?? {}) as Record<string, unknown>;
        return o.decision === 'ask' && typeof o.key === 'string' ? [o.key] : [];
      }),
    ),
  ];
}

/** The card code writes when a run asked nothing (12-11), in plain words. */
export const silentQuestion = (label: string): string =>
  `What's your answer for "${label}"?`;

/**
 * 12-23: what people wrote about the idea since its previous run started: the first run reads the
 * idea's own words too. A request in them ("search the web for…") is acted on once.
 */
export async function wordsSinceLastRun(
  store: {
    runs(
      ideaId: string,
      limit: number,
    ): Promise<{ id: string; createdAt: Date }[]>;
    questions(ideaId: string): Promise<QuestionFacts[]>;
    composerWords?(
      ideaId: string,
      ownerUserId?: number,
    ): Promise<{ words: string; createdAt: Date }[]>;
  },
  idea: { id: string; title: string; words: string; ownerUserId?: number },
  /** The run asking; absent before it is claimed. */
  run?: { id: string; createdAt: Date },
): Promise<string[]> {
  const [runs, questions, chat] = await Promise.all([
    store.runs(idea.id, 10),
    store.questions(idea.id),
    store.composerWords?.(idea.id, idea.ownerUserId).catch(() => []) ?? [],
  ]);
  const before = runs.find(
    (r) =>
      r.id !== run?.id &&
      (!run || new Date(r.createdAt) <= new Date(run.createdAt)),
  );
  const since = before ? new Date(before.createdAt) : null;
  const fresh = (at: Date | null) => !since || (!!at && new Date(at) > since);
  return [
    ...(since ? [] : [idea.title, idea.words]),
    ...questions
      .filter((q) => !!q.answer && fresh(q.answeredAt))
      .map((q) => q.answer!),
    ...chat.filter((c) => fresh(c.createdAt)).map((c) => c.words),
  ];
}

/**
 * 12-23: what research found for a card after it was asked, to offer beside it: the surest finding
 * on one of its checks, a likely one included, since the person decides. Never a web page: that says nothing about people using Ally.
 */
export function foundSince(
  card: { criterionKeys: string[]; ideaPieceId: string; createdAt: Date },
  research: ResearchFinding[],
): { text: string; sourceLabel: string } | null {
  const [best] = research
    .filter(
      (r) =>
        !!r.at &&
        new Date(r.at) > new Date(card.createdAt) &&
        r.ideaPieceId === card.ideaPieceId &&
        card.criterionKeys.includes(r.criterionKey) &&
        (r.confidence ?? 0) >= FOUND_CONFIDENCE &&
        !(r.sourceRef ?? '').startsWith('web:') &&
        !isTechnical(r.text),
    )
    .sort((a, b) => (b.confidence ?? 0) - (a.confidence ?? 0));
  return best
    ? { text: best.text, sourceLabel: plainSource(best.sourceLabel).label }
    : null;
}
/** "A likely answer the owner should confirm", as the researcher's own scale puts it. */
const FOUND_CONFIDENCE = 0.55;
