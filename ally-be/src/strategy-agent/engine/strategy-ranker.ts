import { STRATEGY_FEED } from '../constants/strategy-agent.constants';
import type {
  StrategyQuestionDraft,
  StrategyScoreBreakdown,
} from '../type/strategy-agent.type';

const clamp01 = (value: unknown) => {
  const n = Number(value);
  return Number.isFinite(n) ? Math.min(1, Math.max(0, n)) : 0;
};

export interface RankContext {
  /** Topic → days since the owner last skipped a question on it. */
  skippedTopics?: Map<string, number>;
  /** scope:value → ranker weight from active lessons (0.5–1.5). */
  lessonWeights?: Map<string, number>;
  /** Normalised texts already live or answered, to drop near-duplicates. */
  existingTexts?: string[];
}

/**
 * The base score (spec §7.4): impact × owner-only × readiness, minus a share of the effort to
 * answer. Each factor is 0–1 from the selector model; the combination is deterministic code, as
 * in the PM agent's ranker, so the order can be tested and explained.
 */
export function baseScore(
  draft: StrategyQuestionDraft,
): StrategyScoreBreakdown {
  const impact = clamp01(draft.impact);
  const ownerOnly = clamp01(draft.ownerOnly);
  const readiness = clamp01(draft.readiness);
  const effort = clamp01(draft.effort);
  const total = impact * ownerOnly * readiness - 0.15 * effort;
  return { impact, ownerOnly, readiness, effort, total: round(total) };
}

const round = (n: number) => Math.round(n * 10_000) / 10_000;

export const normaliseText = (text: string) =>
  text
    .toLowerCase()
    .replace(/[^a-z0-9 ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

const words = (text: string) =>
  new Set(
    normaliseText(text)
      .split(' ')
      .filter((w) => w.length > 3),
  );

/** Jaccard similarity of two texts' content words. */
export function similarity(a: string, b: string): number {
  const wa = words(a);
  const wb = words(b);
  if (!wa.size || !wb.size) return 0;
  let shared = 0;
  for (const w of wa) if (wb.has(w)) shared += 1;
  return shared / (wa.size + wb.size - shared);
}

function lessonMultiplier(
  draft: StrategyQuestionDraft,
  ctx: RankContext,
): number {
  if (!ctx.lessonWeights?.size) return 1;
  let m = 1;
  for (const key of [
    `format:${draft.format}`,
    `topic:${draft.topic}`,
    `origin:${draft.origin.kind}`,
  ]) {
    const w = ctx.lessonWeights.get(key);
    if (w) m *= w;
  }
  return m;
}

/**
 * Rank candidates: base score, lesson weights and skip cool-downs, then a diversity pass
 * (maximal marginal relevance) so the top of the list covers different topics. Near-duplicates
 * of each other or of questions already live or answered are dropped.
 */
export function rankCandidates(
  drafts: StrategyQuestionDraft[],
  ctx: RankContext = {},
  limit: number = drafts.length,
): Array<{ draft: StrategyQuestionDraft; breakdown: StrategyScoreBreakdown }> {
  const existing = ctx.existingTexts ?? [];
  const scored = drafts
    .filter((d) => !existing.some((t) => similarity(t, d.text) >= 0.7))
    .map((draft) => {
      const breakdown = baseScore(draft);
      const multiplier = lessonMultiplier(draft, ctx);
      const skippedDaysAgo = ctx.skippedTopics?.get(draft.topic);
      const skipFactor =
        skippedDaysAgo !== undefined &&
        skippedDaysAgo < STRATEGY_FEED.SKIP_COOLDOWN_DAYS
          ? 0.5
          : 1;
      const adjusted = breakdown.total * multiplier * skipFactor;
      return {
        draft,
        breakdown: {
          ...breakdown,
          lessonAdjustment: round(multiplier * skipFactor),
          total: round(adjusted),
        },
      };
    });

  const picked: typeof scored = [];
  const pool = [...scored];
  while (pool.length && picked.length < limit) {
    let bestIndex = 0;
    let bestValue = Number.NEGATIVE_INFINITY;
    pool.forEach((candidate, index) => {
      const sameTopic = picked.filter(
        (p) => p.draft.topic && p.draft.topic === candidate.draft.topic,
      ).length;
      const maxSim = picked.reduce(
        (max, p) =>
          Math.max(max, similarity(p.draft.text, candidate.draft.text)),
        0,
      );
      const penalty = 0.12 * sameTopic + 0.3 * maxSim;
      const value = candidate.breakdown.total - penalty;
      if (value > bestValue) {
        bestValue = value;
        bestIndex = index;
      }
    });
    const [chosen] = pool.splice(bestIndex, 1);
    if (
      picked.some((p) => similarity(p.draft.text, chosen.draft.text) >= 0.7)
    ) {
      continue;
    }
    picked.push({
      draft: chosen.draft,
      breakdown: {
        ...chosen.breakdown,
        diversityPenalty: round(chosen.breakdown.total - bestValue),
        total: round(bestValue),
      },
    });
  }
  return picked;
}
