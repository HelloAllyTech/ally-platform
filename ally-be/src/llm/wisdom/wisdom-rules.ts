import { ROUTER_TABLE } from '../router/router-table.constants';
import type { RouterJob } from '../router/router.types';

/**
 * MESH5 §2e: shared model wisdom's rules, pure. Wisdom only proposes: nothing here changes a bot
 * or a default. Safety models and crisis jobs are outside it, and so are the graders that score
 * other calls.
 */

/** Graders: they score other calls, so their own model is never a wisdom question. */
const GRADERS = new Set([
  'checkup-judge',
  'model-call-judge',
  'copilot-eval-judge',
]);

/** The jobs wisdom may score and propose for: completions, never crisis, safety or a grader. */
export const isWisdomJob = (
  job: Pick<RouterJob, 'id' | 'kind'> & Partial<RouterJob>,
) =>
  job.kind === 'completion' &&
  !job.crisis &&
  !job.safety &&
  !GRADERS.has(job.id);

export const wisdomJobs = (
  table: readonly RouterJob[] = ROUTER_TABLE,
): string[] => table.filter(isWisdomJob).map((j) => j.id);

/**
 * The evidence rule (Stop 4): a number from real use is shown, even to staff, only with at least
 * 500 scored replies for that job and model, from at least 5 accounts.
 */
export const EVIDENCE_RULE = { minReplies: 500, minAccounts: 5 } as const;

/** A bench row counts toward a proposal only with this many scored cases (Ally's own sets). */
export const BENCH_MIN_CASES = 20;

export type WisdomSource = 'live' | 'bench' | 'public';

/** One scores row as the nightly job writes it (scores only: never text, never an account). */
export interface WisdomScore {
  id?: string;
  day: string;
  job: string;
  model: string;
  privacyLevel: string | null;
  language: string | null;
  source: WisdomSource;
  /** Scored replies (live: judged; bench: cases run). */
  replies: number;
  /** How many accounts the replies came from (a count, never who). */
  accounts: number;
  quality: number | null;
  costPerReplyMicros: number | null;
  latencyP50Ms: number | null;
  latencyP95Ms: number | null;
  askedAgainRate: number | null;
  handedOverRate: number | null;
  thumbsUp: number;
  thumbsDown: number;
}

export const meetsEvidence = (s: Pick<WisdomScore, 'replies' | 'accounts'>) =>
  s.replies >= EVIDENCE_RULE.minReplies &&
  s.accounts >= EVIDENCE_RULE.minAccounts;

/**
 * A score as staff may see it: a live row below the rule keeps its counts and loses every number
 * ("Not enough evidence yet"); bench and public rows show their scores, labelled by source.
 */
export function shownScore(s: WisdomScore): WisdomScore & { enough: boolean } {
  if (s.source !== 'live') return { ...s, enough: true };
  if (meetsEvidence(s)) return { ...s, enough: true };
  return {
    ...s,
    enough: false,
    quality: null,
    costPerReplyMicros: null,
    latencyP50Ms: null,
    latencyP95Ms: null,
    askedAgainRate: null,
    handedOverRate: null,
    thumbsUp: 0,
    thumbsDown: 0,
  };
}

/** How much better or cheaper a candidate must be before it is proposed. */
export const PROPOSAL_MARGIN = {
  /** Same quality (within this) and at least this much cheaper per reply. */
  qualitySlack: 0.02,
  cheaperBy: 0.1,
  /** Or better by at least this, at no more than the same cost. */
  betterBy: 0.05,
} as const;

export interface ProposalDraft {
  job: string;
  fromModel: string;
  toModel: string;
  /** The rows it rests on (ids and days), never a public benchmark alone. */
  evidence: Array<{
    id: string | null;
    day: string;
    source: WisdomSource;
    model: string;
  }>;
  expected: {
    quality: number | null;
    costPerReplyMicros: number | null;
    latencyP50Ms: number | null;
  };
  why: 'cheaper' | 'better';
}

/** The newest row per model for one source, for a job. */
function newestBy(scores: WisdomScore[], source: WisdomSource) {
  const out = new Map<string, WisdomScore>();
  for (const s of scores) {
    if (s.source !== source) continue;
    const had = out.get(s.model);
    if (!had || had.day < s.day) out.set(s.model, s);
  }
  return out;
}

/**
 * A proposal for one job, or null. It needs Ally's own evidence on both models (the bench, or
 * live use meeting the rule): a public benchmark is shown beside it but is never enough alone.
 * The candidate must keep quality and be clearly cheaper, or be clearly better at no more cost.
 */
export function proposalFor(
  job: string,
  currentModel: string | null,
  scores: WisdomScore[],
): ProposalDraft | null {
  if (
    !currentModel ||
    !isWisdomJob({ id: job, kind: 'completion', ...jobRow(job) })
  )
    return null;
  const own = scores.filter(
    (s) =>
      s.job === job &&
      ((s.source === 'bench' && s.replies >= BENCH_MIN_CASES) ||
        (s.source === 'live' && meetsEvidence(s))),
  );
  for (const source of ['live', 'bench'] as const) {
    const byModel = newestBy(own, source);
    const now = byModel.get(currentModel);
    if (!now || now.quality === null) continue;
    let best: ProposalDraft | null = null;
    for (const [model, s] of byModel) {
      if (model === currentModel || s.quality === null) continue;
      const nowCost = now.costPerReplyMicros;
      const cost = s.costPerReplyMicros;
      const cheaper =
        nowCost !== null &&
        cost !== null &&
        s.quality >= now.quality - PROPOSAL_MARGIN.qualitySlack &&
        cost <= nowCost * (1 - PROPOSAL_MARGIN.cheaperBy);
      const better =
        s.quality >= now.quality + PROPOSAL_MARGIN.betterBy &&
        (nowCost === null || cost === null || cost <= nowCost);
      if (!cheaper && !better) continue;
      const draft: ProposalDraft = {
        job,
        fromModel: currentModel,
        toModel: model,
        evidence: [now, s].map((r) => ({
          id: r.id ?? null,
          day: r.day,
          source: r.source,
          model: r.model,
        })),
        expected: {
          quality: round(s.quality - now.quality),
          costPerReplyMicros:
            cost !== null && nowCost !== null ? cost - nowCost : null,
          latencyP50Ms:
            s.latencyP50Ms !== null && now.latencyP50Ms !== null
              ? s.latencyP50Ms - now.latencyP50Ms
              : null,
        },
        why: better ? 'better' : 'cheaper',
      };
      // The best quality wins; on a tie, the cheaper.
      if (
        !best ||
        (best.expected.quality ?? 0) < (draft.expected.quality ?? 0) ||
        ((best.expected.quality ?? 0) === (draft.expected.quality ?? 0) &&
          (draft.expected.costPerReplyMicros ?? 0) <
            (best.expected.costPerReplyMicros ?? 0))
      ) {
        best = draft;
      }
    }
    if (best) return best;
  }
  return null;
}

const round = (n: number) => Math.round(n * 1000) / 1000;

const jobRow = (id: string): Partial<RouterJob> =>
  ROUTER_TABLE.find((j) => j.id === id) ?? { kind: 'embedding' as never };
