import type { NewEvidence } from '../pieces/pieces.store';
import { CONTEXT_SOURCES } from './generator.constants';

/**
 * Piece 12 (12-18): a generated draft's answers to the Opportunity case, as evidence on the
 * accepted idea's case piece, so it locks by the same rule as a manual idea's.
 *
 * Owner decision 12-18 ("sources settle, owner checks the rest"):
 * - the Hub agent's answer is met when the signals its claims cite for that criterion come from
 *   2 different people or sources; with 1, or "No source yet", it is partly met and stays open
 *   for the owner. What the code and docs say is shown but never counts as one of the 2;
 * - an answer the agent's own checklist review marked not met is at most partly met, however many
 *   sources it cites;
 * - each cited signal is a source row beside the answer, with the same grade;
 * - a person's answer to a draft question that names the criterion counts as their answer, as in
 *   the interview.
 * Code only: no model call.
 */
export const HUB_AGENT_CHECK = 'hub_agent';
const QUOTE_MAX = 1000;
const LABEL_MAX = 200;
const REF_MAX = 500;

/** What people read on a source chip, by signal source. */
export const SIGNAL_SOURCE_LABEL: Record<string, string> = {
  notes: 'Hub note',
  pm_agent: 'PM Agent',
  roadmap_ideas: 'Roadmap idea',
  bug_hunter: 'Bug Hunter',
  ux_signals: 'UX signal',
  issue_reports: 'Report an issue',
  web: 'Web',
  strategy_questions: 'Strategy question',
  shipped: 'Shipped',
  draft_answers: 'Answer to a PRD question',
  hub_questions: 'Asked in the Hub',
  quality_judges: 'Quality judges',
  org_usage: 'Usage by organisation',
  ai_costs: 'AI costs',
  unused_code: 'Unused code',
  watch_list: 'Watch list',
  analytics: 'Analytics',
  codebase: 'Code and docs',
  context_library: 'Context Library',
  feedback: "Product owner's feedback",
  opportunity: 'PRD',
};

export interface CaseDraft {
  prd: Record<string, string>;
  claims: { section: string; text: string; signalRefs: string[] }[];
  questions: {
    text: string;
    criterionKey?: string;
    status: string;
    answer: { text: string; userId: number } | null;
  }[];
  reviewer?: { checklist?: { key: string; met: boolean }[] };
}

export interface CaseSignal {
  ref: string;
  source: string;
  sourceRef: string;
  quote: string | null;
  noteAuthorUserId?: number | null;
}

export type CaseEvidence = Pick<
  NewEvidence,
  | 'criterionKey'
  | 'kind'
  | 'grade'
  | 'quote'
  | 'sourceRef'
  | 'sourceLabel'
  | 'linkedIdeaId'
  | 'recordedBy'
  | 'recordedByUserId'
  | 'recordedByCheck'
  | 'counts'
>;

const cut = (s: string | null | undefined, n: number) =>
  s == null ? null : s.length > n ? `${s.slice(0, n - 1)}…` : s;

/** Where a signal comes from, for the "2 people or sources" rule. */
export const signalOrigin = (
  s: Pick<CaseSignal, 'source' | 'noteAuthorUserId'>,
) =>
  s.noteAuthorUserId ? `person:${s.noteAuthorUserId}` : `source:${s.source}`;

export function caseEvidence(
  draft: CaseDraft,
  signals: CaseSignal[],
  criterionKeys: ReadonlySet<string>,
): CaseEvidence[] {
  const byRef = new Map(signals.map((s) => [s.ref, s]));
  const out: CaseEvidence[] = [];
  const failed = new Set(
    (draft.reviewer?.checklist ?? []).filter((c) => !c.met).map((c) => c.key),
  );
  for (const [key, answer] of Object.entries(draft.prd ?? {})) {
    if (!criterionKeys.has(key) || !answer?.trim()) continue;
    const cited = new Map<string, CaseSignal>();
    for (const c of draft.claims ?? [])
      if (c.section === key)
        for (const r of c.signalRefs ?? []) {
          const s = byRef.get(r);
          if (s) cited.set(s.ref, s);
        }
    const origins = new Set(
      [...cited.values()]
        .filter((s) => !CONTEXT_SOURCES.has(s.source))
        .map(signalOrigin),
    );
    const grade = origins.size >= 2 && !failed.has(key) ? 'met' : 'partly_met';
    out.push({
      criterionKey: key,
      kind: 'answer',
      grade,
      quote: cut(answer.trim(), QUOTE_MAX),
      sourceRef: null,
      sourceLabel: "Hub agent's answer",
      linkedIdeaId: null,
      recordedBy: 'code_check',
      recordedByUserId: null,
      recordedByCheck: HUB_AGENT_CHECK,
      counts: true,
    });
    for (const s of cited.values()) {
      const name = SIGNAL_SOURCE_LABEL[s.source] ?? 'Found by the Hub';
      out.push({
        criterionKey: key,
        kind: 'source',
        grade,
        quote: cut(s.quote, QUOTE_MAX),
        sourceRef: cut(s.sourceRef, REF_MAX),
        sourceLabel: cut(
          s.quote ? `${name} · ${s.quote.replace(/\s+/g, ' ')}` : name,
          LABEL_MAX,
        ),
        linkedIdeaId: null,
        recordedBy: 'code_check',
        recordedByUserId: null,
        recordedByCheck: HUB_AGENT_CHECK,
        counts: true,
      });
    }
  }
  for (const q of draft.questions ?? []) {
    if (
      !q.criterionKey ||
      !criterionKeys.has(q.criterionKey) ||
      q.status !== 'answered' ||
      !q.answer?.text?.trim()
    )
      continue;
    out.push({
      criterionKey: q.criterionKey,
      kind: 'answer',
      grade: 'met',
      quote: cut(`${q.text} ${q.answer.text.trim()}`, QUOTE_MAX),
      sourceRef: null,
      sourceLabel: null,
      linkedIdeaId: null,
      recordedBy: 'person',
      recordedByUserId: q.answer.userId,
      recordedByCheck: null,
      counts: true,
    });
  }
  return out;
}
