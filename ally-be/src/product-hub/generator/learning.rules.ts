import {
  HUB_AGENT_BOUNDS,
  SOURCE_WEIGHT_BOUNDS,
  type HubAgentSettings,
  type ThemeBucketMove,
} from './generator.constants';

/**
 * Piece 10 (design, 12-18): what the Hub agent learns from the product owners' decisions. Code
 * counts; nothing here calls a model. Every result is a proposal a product owner confirms in
 * Decisions, never a change: the evidence bar, how much a source counts when ranking, and a theme
 * that keeps being turned down as off strategy. The weekly mix is never proposed: people change
 * it on purpose.
 */

/** One decided candidate or draft: liked (👍 or accepted) or not (👎 or rejected). */
export interface DecidedItem {
  themeKey: string;
  bucket: 'lane' | 'emerging' | 'wildcard' | null;
  laneId: string | null;
  liked: boolean;
  /** Distinct sources it cited. */
  signalCount: number;
  sources: string[];
  reason: string | null;
}

export interface LearningProposal {
  kind: 'bar' | 'source_weight' | 'theme_bucket';
  subject: string;
  payload: Record<string, unknown>;
}

export const LEARNING = {
  /** A source or the bar needs this many decisions before it is judged. */
  MIN_PER_GROUP: 6,
  /** A source liked this much more (or less) often than everything else moves. */
  RATE_GAP: 0.2,
  WEIGHT_STEP_UP: 1.25,
  WEIGHT_STEP_DOWN: 0.75,
  /** Turned down as off strategy this often, and never liked: propose leaving it out. */
  OFF_STRATEGY_DOWNS: 2,
  /** The monthly tuning runs at most this often. */
  TUNING_EVERY_DAYS: 30,
} as const;

const rate = (xs: DecidedItem[]) =>
  xs.length ? xs.filter((x) => x.liked).length / xs.length : 0;
const quarter = (n: number) => Math.round(n * 4) / 4;
const pct = (n: number) => Math.round(n * 100);

export function learningProposals(
  items: DecidedItem[],
  s: Pick<
    HubAgentSettings,
    'evidenceMinSignals' | 'sourceWeights' | 'themeBuckets'
  >,
): LearningProposal[] {
  const out: LearningProposal[] = [];
  const overall = rate(items);

  // The bar: things sitting right at it are liked far less often than the rest. A person's note
  // never needs it (12-28), so those say nothing about where it should be.
  const atBar = items.filter(
    (x) =>
      x.signalCount <= s.evidenceMinSignals &&
      !x.sources.some((k) => k === 'notes' || k === 'roadmap_ideas'),
  );
  const [, barMax] = HUB_AGENT_BOUNDS.evidenceMinSignals;
  if (
    atBar.length >= LEARNING.MIN_PER_GROUP &&
    rate(atBar) <= overall / 2 &&
    s.evidenceMinSignals < barMax
  )
    out.push({
      kind: 'bar',
      subject: 'evidenceMinSignals',
      payload: {
        current: s.evidenceMinSignals,
        proposed: s.evidenceMinSignals + 1,
        atBar: atBar.length,
        atBarLikedPct: pct(rate(atBar)),
        overallLikedPct: pct(overall),
        decisions: items.length,
      },
    });

  // A source's weight: what cites it is liked clearly more, or less, often than the rest.
  const sources = [...new Set(items.flatMap((x) => x.sources))].sort();
  const [lo, hi] = SOURCE_WEIGHT_BOUNDS;
  for (const source of sources) {
    const mine = items.filter((x) => x.sources.includes(source));
    if (mine.length < LEARNING.MIN_PER_GROUP) continue;
    const r = rate(mine);
    const current = s.sourceWeights[source as never] ?? 1;
    let proposed: number | null = null;
    if (r >= overall + LEARNING.RATE_GAP && current < hi)
      proposed = Math.min(hi, quarter(current * LEARNING.WEIGHT_STEP_UP));
    else if (r <= overall - LEARNING.RATE_GAP && current > lo)
      proposed = Math.max(lo, quarter(current * LEARNING.WEIGHT_STEP_DOWN));
    if (proposed === null || proposed === current) continue;
    out.push({
      kind: 'source_weight',
      subject: source,
      payload: {
        current,
        proposed,
        decisions: mine.length,
        likedPct: pct(r),
        overallLikedPct: pct(overall),
      },
    });
  }

  // A theme turned down as off strategy again and again, never liked: leave it out.
  const byTheme = new Map<string, DecidedItem[]>();
  for (const x of items)
    byTheme.set(x.themeKey, [...(byTheme.get(x.themeKey) ?? []), x]);
  for (const [themeKey, xs] of byTheme) {
    const off = xs.filter((x) => !x.liked && x.reason === 'off_strategy');
    if (
      off.length >= LEARNING.OFF_STRATEGY_DOWNS &&
      !xs.some((x) => x.liked) &&
      s.themeBuckets[themeKey] !== 'out'
    )
      out.push({
        kind: 'theme_bucket',
        subject: themeKey,
        payload: {
          current: s.themeBuckets[themeKey] ?? null,
          proposed: 'out' satisfies ThemeBucketMove,
          offStrategy: off.length,
        },
      });
  }
  return out;
}

/** An accepted Opportunity the Hub agent drafted, for "Could this be a strategy?". */
export interface AcceptedItem {
  themeKey: string;
  title: string;
  bucket: 'lane' | 'emerging' | 'wildcard' | null;
  sources: string[];
}

/**
 * Emerging themes that earned a strategy question: at least `promotionAccepts` accepted
 * Opportunities, citing at least `promotionSources` kinds of source between them.
 */
export function promotions(
  accepted: AcceptedItem[],
  s: Pick<HubAgentSettings, 'promotionAccepts' | 'promotionSources'>,
) {
  const byTheme = new Map<string, AcceptedItem[]>();
  for (const a of accepted)
    if (a.bucket === 'emerging')
      byTheme.set(a.themeKey, [...(byTheme.get(a.themeKey) ?? []), a]);
  const out: {
    themeKey: string;
    titles: string[];
    accepts: number;
    sources: string[];
  }[] = [];
  for (const [themeKey, xs] of byTheme) {
    const sources = [...new Set(xs.flatMap((x) => x.sources))].sort();
    if (xs.length >= s.promotionAccepts && sources.length >= s.promotionSources)
      out.push({
        themeKey,
        titles: xs.map((x) => x.title),
        accepts: xs.length,
        sources,
      });
  }
  return out;
}

/**
 * Lanes with nothing accepted in the window. Only once the candidate cards have been running for
 * the whole window, so a new setup doesn't report every lane at once.
 */
export function silentLanes(
  lanes: { id: string; statement: string }[],
  acceptedLaneIds: Set<string>,
  firstCandidatesAt: Date | null,
  cutoff: Date,
) {
  if (!firstCandidatesAt || firstCandidatesAt > cutoff) return [];
  return lanes.filter((l) => !acceptedLaneIds.has(l.id));
}
