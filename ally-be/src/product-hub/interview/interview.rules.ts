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
    out.push({
      id: `answer:${q.id}`,
      kind: 'answer',
      label: `Owner's answer to "${q.text}"`.slice(0, 200),
      text: q.answer,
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
  const serving = keys.filter((k) => gaps.includes(k));
  if (!serving.length) {
    return {
      ok: false,
      refused: 'not_a_gap',
      detail: `Open checks: ${gaps.join(', ') || 'none'}.`,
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
    kept.push({
      id: `${runId}:${startAt + kept.length}`,
      criterionKey,
      text,
      sourceLabel,
      sourceRef: str(o.sourceRef, 500) || null,
      outcome: o.outcome === 'answered' ? 'answered' : 'partly',
    });
  }
  return {
    kept,
    dropped:
      dropped + Math.max(0, raw.length - INTERVIEW_LIMITS.FINDINGS_PER_CALL),
  };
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
