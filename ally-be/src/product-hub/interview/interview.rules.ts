import { normaliseDraftFormat } from 'src/strategy-agent/engine/strategy-formats';
import type { JudgeSource } from '../pieces/piece-grading.judge';
import {
  HUB_OPEN_FORMAT,
  INTERVIEW_LIMITS,
  type QuestionStatus,
} from './interview.constants';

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
}

/**
 * What the grading judge may quote, with stable ids. Only Hub content (rule 2): the idea's own
 * words, the Hub ideas linked to it, the owner's answers to its cards, and what research recorded
 * from the allowlisted source tools. The same builder serves the context tool and the grading
 * tool, so the ids the critic quotes are the ids code checks.
 */
export function buildSources(input: {
  idea: { id: string; title: string; words: string };
  linked: { id: string; title: string; words: string }[];
  questions: QuestionFacts[];
  research: ResearchFinding[];
  /** The idea's owner: an answer from anyone else names them and carries who answered (07). */
  ownerUserId?: number;
}): JudgeSource[] {
  const out: JudgeSource[] = [
    {
      id: `idea:${input.idea.id}`,
      kind: 'answer',
      label: `The idea, in its owner's words: ${input.idea.title}`.slice(
        0,
        200,
      ),
      text: input.idea.words,
    },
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
    out.push({
      id: `answer:${q.id}`,
      kind: 'answer',
      label: other
        ? `${q.answeredByName || 'A colleague'}'s answer to "${q.text}"`.slice(
            0,
            200,
          )
        : `Owner's answer to "${q.text}"`.slice(0, 200),
      text: q.answer,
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
  return out;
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
 *  - a confirm card on a check research did not answer → refused (no invented findings);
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
  const enough = askedEnough(earlier, open);
  const serving = open.filter((k) => !enough.includes(k));
  if (!serving.length) {
    return {
      ok: false,
      refused: 'asked_enough',
      detail: `Already asked ${INTERVIEW_LIMITS.ASKS_PER_CHECK} times: ${open.join(', ')}.`,
    };
  }
  if (confirms && !serving.every((k) => researched.includes(k))) {
    return {
      ok: false,
      refused: 'confirm_not_researched',
      detail: `Research answered only: ${researched.join(', ') || 'none'}.`,
    };
  }
  if (!confirms && serving.every((k) => researched.includes(k))) {
    return {
      ok: false,
      refused: 'research_answered',
      detail:
        'Research answered these checks: ask the owner only to confirm what it found.',
    };
  }
  const researchNote =
    str(input.researchNote, INTERVIEW_LIMITS.RESEARCH_NOTE_MAX) || null;
  if (confirms && !researchNote) {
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
  let format = str(input.format, 20) || HUB_OPEN_FORMAT;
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
      ...(confirms ? { confirms: true } : {}),
      text,
      why,
      researchNote,
      format,
      options,
    },
  };
}

/** Research findings as recorded: each names an open-or-not criterion of the piece and a source. */
export function cleanFindings(
  runId: string,
  startAt: number,
  input: unknown,
  criterionKeys: string[],
  seen: SeenHit[] = [],
): { kept: ResearchFinding[]; dropped: number } {
  const raw = Array.isArray(input) ? input : [];
  const kept: ResearchFinding[] = [];
  let dropped = 0;
  for (const f of raw.slice(0, INTERVIEW_LIMITS.FINDINGS_PER_CALL)) {
    const o = (f ?? {}) as Record<string, unknown>;
    const criterionKey = str(o.criterionKey, 80);
    const text = str(o.text, INTERVIEW_LIMITS.FINDING_MAX);
    const sourceLabel = str(o.sourceLabel, 200);
    // Every claim has a source (rule 5).
    if (!criterionKeys.includes(criterionKey) || !text || !sourceLabel) {
      dropped += 1;
      continue;
    }
    // …and that source is one a lookup in this run returned: no invented sources.
    const cited = [sourceLabel, str(o.sourceRef, 500)]
      .map(normSource)
      .filter((x) => x.length >= 3);
    const hits = seen.filter((h) => {
      const n = normSource(h.source);
      return n.length >= 3 && cited.some((c) => c.includes(n) || n.includes(c));
    });
    if (!hits.length) {
      dropped += 1;
      continue;
    }
    // "Answered" only when what the lookup returned says it; otherwise it is context (partly).
    const backed = hits.some(
      (h) => grounded(text, h.text) >= INTERVIEW_LIMITS.FINDING_GROUNDED,
    );
    kept.push({
      id: `${runId}:${startAt + kept.length}`,
      criterionKey,
      text,
      sourceLabel,
      sourceRef: str(o.sourceRef, 500) || null,
      outcome: o.outcome === 'answered' && backed ? 'answered' : 'partly',
    });
  }
  return {
    kept,
    dropped:
      dropped + Math.max(0, raw.length - INTERVIEW_LIMITS.FINDINGS_PER_CALL),
  };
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
      out.push({
        source: (o[key] as string).trim().slice(0, 300),
        text: TEXT_KEYS.map((k) => flatText(o[k]))
          .join(' ')
          .slice(0, 2000),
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
  const words = (t: string) =>
    new Set(
      t
        .toLowerCase()
        .replace(/[^a-z0-9 ]+/g, ' ')
        .split(' ')
        .filter((w) => w.length > 3),
    );
  const f = words(finding);
  if (!f.size) return 0;
  const h = words(hit);
  return [...f].filter((w) => h.has(w)).length / f.size;
}

/** Open checks already asked ASKS_PER_CHECK times (withdrawn cards don't count). */
export function askedEnough(
  questions: QuestionFacts[],
  gaps: string[],
): string[] {
  return gaps.filter(
    (k) =>
      questions.filter(
        (q) => q.status !== 'withdrawn' && q.criterionKeys.includes(k),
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
