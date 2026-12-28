import { PRD_ALL_SECTIONS } from '../prd-document/prd-document.constants';
import {
  ASK_KINDS,
  ASK_LIMITS,
  LESSON_FROM,
  STOP_KINDS,
  type AskKind,
  type LessonFrom,
  type StopKind,
  type WaitingFor,
} from './ask.constants';
import {
  CONTEXT_SOURCES,
  GENERATOR_LIMITS as L,
  SOURCE_REF_PREFIX,
} from './generator.constants';
import {
  parseQuestion,
  parseSignals,
  signalProblem,
  titleOverlap,
  type GateContext,
  type GateQuestion,
  type GateSignal,
} from './generator.rules';
import type { NewLesson } from './lessons.port';

/**
 * Ask before dropping, and learn (12-25): the pure side. What a run hands in about ideas it holds,
 * ideas an answer ended and lessons is checked here before anything is saved.
 */

const LINE_MAX = 300;
const line = (v: unknown, max: number): string =>
  typeof v === 'string' ? v.trim().slice(0, max) : '';
const rows = (v: unknown): Record<string, unknown>[] =>
  Array.isArray(v)
    ? v.filter(
        (x): x is Record<string, unknown> => !!x && typeof x === 'object',
      )
    : [];

/** Why an idea ends when people were asked and it still lacks the same thing. */
export const stillMissing = (kind: AskKind): string =>
  kind === 'evidence'
    ? 'below the evidence bar: nobody else could confirm it'
    : `still missing after asking: ${kind}`;

/** How a run's answer signal is named: ally-ai builds the same words. */
export const answerRef = (draftId: string, questionId: string): string =>
  `${SOURCE_REF_PREFIX.draft_answers}:${draftId}:${questionId}`;

/** An idea a run holds to ask a person about. */
export interface HeldIdea {
  draftId: string;
  title: string;
  summary: string;
  prd: Record<string, string>;
  claims: { section: string; text: string; signalRefs: string[] }[];
  signals: GateSignal[];
  questions: GateQuestion[];
  waiting: Omit<WaitingFor, 'since'>;
}

/** Only ideas this run was given, with a question a person can answer. */
export function parseHeld(raw: unknown, ctx: GateContext): HeldIdea[] {
  const out = new Map<string, HeldIdea>();
  const criteria = new Set(ctx.case?.criteria.map((c) => c.key) ?? []);
  const sections = ctx.case ? criteria : new Set<string>(PRD_ALL_SECTIONS);
  const authors = new Set([...ctx.notes.values()].map((n) => n.authorUserId));
  for (const h of rows(raw)) {
    const draftId = String(h.candidateDraftId ?? '');
    const w = (h.waiting ?? {}) as Record<string, unknown>;
    const kind = ASK_KINDS.find((k) => k === w.kind);
    const missing = line(w.missing, LINE_MAX);
    const title = line(h.title, L.TITLE_MAX);
    if (!ctx.candidates?.has(draftId) || out.has(draftId)) continue;
    if (!kind || !missing || title.length < L.TITLE_MIN) continue;
    const questions = rows(h.questions)
      .map((q) => parseQuestion(q, (key) => criteria.has(key)))
      .filter((q): q is GateQuestion => typeof q !== 'string')
      .map((q) => ({
        ...q,
        recipients: q.recipients.filter(
          (r) => ctx.people.has(r.userId) || authors.has(r.userId),
        ),
      }))
      .slice(0, ASK_LIMITS.PER_IDEA);
    if (!questions.length) continue;
    const read = parseSignals(h.signals);
    const signals = (typeof read === 'string' ? [] : read).filter(
      (s) => !ctx.answers?.has(s.sourceRef) && !signalProblem(s, ctx),
    );
    const refs = new Set([
      ...signals.map((s) => s.ref),
      // An answer is sent again with the idea, so a sentence may go on citing it.
      ...(typeof read === 'string' ? [] : read)
        .filter((s) => ctx.answers?.has(s.sourceRef))
        .map((s) => s.ref),
    ]);
    const prd = Object.fromEntries(
      Object.entries((h.prd ?? {}) as Record<string, unknown>)
        .filter(([k]) => sections.has(k))
        .map(([k, v]) => [k, line(v, L.PRD_SECTION_MAX)] as const)
        .filter(([, v]) => v),
    );
    out.set(draftId, {
      draftId,
      title,
      summary: line(h.summary, L.SUMMARY_MAX),
      prd,
      claims: rows(h.claims)
        .slice(0, L.CLAIMS_MAX)
        .map((c) => ({
          section: line(c.section, 40),
          text: line(c.text, L.CLAIM_MAX),
          signalRefs: Array.isArray(c.signalRefs)
            ? c.signalRefs.map(String)
            : [],
        }))
        .filter(
          (c) =>
            c.section &&
            c.text &&
            c.signalRefs.length &&
            c.signalRefs.every((r) => refs.has(r)),
        ),
      signals,
      questions,
      waiting: {
        kind,
        understood: line(w.understood, 600) || null,
        missing,
        unsure: (Array.isArray(w.unsure) ? w.unsure.map(String) : []).filter(
          (k) => criteria.has(k),
        ),
      },
    });
  }
  return [...out.values()];
}

/** An idea a person's answer ended. */
export interface StoppedIdea {
  draftId: string;
  kind: StopKind;
  questionId: string;
  opportunityCode: string | null;
}

export function parseStopped(raw: unknown, ctx: GateContext): StoppedIdea[] {
  const out: StoppedIdea[] = [];
  for (const s of rows(raw)) {
    const draftId = String(s.candidateDraftId ?? '');
    const questionId = String(s.questionId ?? '');
    const kind = STOP_KINDS.find((k) => k === s.kind);
    const code = line(s.opportunityCode, 40) || null;
    if (!kind || (kind === 'same_as' && !code)) continue;
    // Only an answer that was given: the run was sent it.
    if (!ctx.answers?.has(answerRef(draftId, questionId))) continue;
    out.push({ draftId, kind, questionId, opportunityCode: code });
  }
  return out;
}

/** How a stopped idea keeps why, in `dropReason`: it is set aside, not dropped or rejected. */
export const stopReason = (s: Omit<StoppedIdea, 'draftId'>): string =>
  ['stopped', s.kind, s.questionId, s.opportunityCode ?? ''].join(':');

export function readStop(
  reason: string | null | undefined,
): Omit<StoppedIdea, 'draftId'> | null {
  const [head, kind, questionId, code] = (reason ?? '').split(':');
  const known = STOP_KINDS.find((k) => k === kind);
  return head === 'stopped' && known && questionId
    ? { kind: known, questionId, opportunityCode: code || null }
    : null;
}

export function parseLessons(
  raw: unknown,
  candidates?: GateContext['candidates'],
): NewLesson[] {
  return rows(raw)
    .slice(0, ASK_LIMITS.LESSONS_MAX)
    .flatMap((x) => {
      const text = typeof x.text === 'string' ? x.text.trim() : '';
      const from = LESSON_FROM.find((f) => f === x.from) as
        | LessonFrom
        | undefined;
      if (!from || !text || text.length > ASK_LIMITS.LESSON_MAX) return [];
      const id = String(x.candidateDraftId ?? '');
      return [
        {
          text,
          from,
          draftId: candidates?.has(id) ? id : null,
          replaces: Array.isArray(x.replaces) ? x.replaces.map(String) : [],
        },
      ];
    });
}

/** Whether an answer is about the person's own note: it says more, but is no second source. */
export const noteAuthorsOf = (
  signals: {
    source: string;
    authorUserId?: number | null;
    noteAuthorUserId?: number | null;
  }[],
): Set<number> =>
  new Set(
    signals
      .filter(
        (s) => s.source !== 'draft_answers' && !CONTEXT_SOURCES.has(s.source),
      )
      .map((s) => s.authorUserId ?? s.noteAuthorUserId)
      .filter((id): id is number => !!id),
  );

/** An accepted proposal, as the drafter reads it. */
export interface AcceptedExample {
  title: string;
  summary: string;
  prd: Record<string, string>;
  edited: { section: string; before: string; after: string }[];
}

const EXAMPLE_TEXT_MAX = 1200;

/** At most three that differ, those people left as they were first; none when there are too few. */
export function pickExamples(accepted: AcceptedExample[]): AcceptedExample[] {
  if (accepted.length < ASK_LIMITS.EXAMPLES_MIN) return [];
  const out: AcceptedExample[] = [];
  for (const e of [
    ...accepted.filter((x) => !x.edited.length),
    ...accepted.filter((x) => x.edited.length),
  ])
    if (
      out.length < ASK_LIMITS.EXAMPLES_MAX &&
      !out.some(
        (o) => titleOverlap(o.title, e.title) >= L.NEAR_DUPLICATE_OVERLAP,
      )
    )
      out.push({
        title: e.title,
        summary: e.summary,
        prd: Object.fromEntries(
          Object.entries(e.prd).map(([k, v]) => [
            k,
            v.slice(0, EXAMPLE_TEXT_MAX),
          ]),
        ),
        edited: e.edited.slice(0, 3).map((x) => ({
          section: x.section,
          before: x.before.slice(0, EXAMPLE_TEXT_MAX),
          after: x.after.slice(0, EXAMPLE_TEXT_MAX),
        })),
      });
  return out;
}
