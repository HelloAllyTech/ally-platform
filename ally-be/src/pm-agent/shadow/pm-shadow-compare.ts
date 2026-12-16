import { similarity } from '../util/text-similarity.util';
import { PM_SHADOW } from './pm-agent-shadow.constants';

/** One finding as the comparison reads it, from either engine. */
export interface PmShadowFinding {
  /** TS: the card id. Shadow: `s<rank>`. */
  ref: string;
  kind: string;
  category: string;
  lane?: string | null;
  title: string;
  whyHeadline?: string;
  change?: string[];
  /** The drafted Roadmap entry (recommendations). */
  description?: string;
  evidenceSources?: string[];
}

export function findingText(f: PmShadowFinding): string {
  return [f.title, f.whyHeadline, ...(f.change ?? [])]
    .filter(Boolean)
    .join(' ');
}

export interface PmShadowComparison {
  method: 'similarity';
  threshold: number;
  counts: {
    ts: number;
    shadow: number;
    matched: number;
    tsOnly: number;
    shadowOnly: number;
  };
  matched: {
    ts: string;
    shadow: string;
    score: number;
    sameCategory: boolean;
  }[];
  tsOnly: string[];
  shadowOnly: string[];
  cost: { tsUsd: number; shadowUsd: number };
  /** Same kinds and categories, as counts per engine. */
  mix: { ts: Record<string, number>; shadow: Record<string, number> };
}

const mix = (list: PmShadowFinding[]) =>
  list.reduce<Record<string, number>>((acc, f) => {
    const key = `${f.kind}:${f.category}`;
    acc[key] = (acc[key] ?? 0) + 1;
    return acc;
  }, {});

/**
 * The stored comparison's code half: pairs a TS card with a shadow finding when their texts are
 * alike (the TS dedupe's own `similarity`, on title + headline + change, or on the drafted
 * Roadmap entries), greedily, best pair first. This only says "these read alike". Whether two
 * findings are the same idea is the judge's call (ally-ai scripts/pm_agent_shadow_compare.py,
 * docs notes "Comparison"), never this number alone.
 */
export function compareFindings(
  ts: PmShadowFinding[],
  shadow: PmShadowFinding[],
  cost: { tsUsd: number; shadowUsd: number },
  threshold: number = PM_SHADOW.MATCH_THRESHOLD,
): PmShadowComparison {
  const pairs: { i: number; j: number; score: number }[] = [];
  ts.forEach((a, i) =>
    shadow.forEach((b, j) => {
      const text = similarity(findingText(a), findingText(b));
      const entry =
        a.description && b.description
          ? similarity(a.description, b.description)
          : 0;
      const score = Math.max(text, entry);
      if (score >= threshold) pairs.push({ i, j, score });
    }),
  );
  pairs.sort((x, y) => y.score - x.score || x.i - y.i || x.j - y.j);
  const usedTs = new Set<number>();
  const usedShadow = new Set<number>();
  const matched: PmShadowComparison['matched'] = [];
  for (const pair of pairs) {
    if (usedTs.has(pair.i) || usedShadow.has(pair.j)) continue;
    usedTs.add(pair.i);
    usedShadow.add(pair.j);
    matched.push({
      ts: ts[pair.i].ref,
      shadow: shadow[pair.j].ref,
      score: Number(pair.score.toFixed(3)),
      sameCategory: ts[pair.i].category === shadow[pair.j].category,
    });
  }
  const tsOnly = ts.filter((_, i) => !usedTs.has(i)).map((f) => f.ref);
  const shadowOnly = shadow
    .filter((_, j) => !usedShadow.has(j))
    .map((f) => f.ref);
  return {
    method: 'similarity',
    threshold,
    counts: {
      ts: ts.length,
      shadow: shadow.length,
      matched: matched.length,
      tsOnly: tsOnly.length,
      shadowOnly: shadowOnly.length,
    },
    matched,
    tsOnly,
    shadowOnly,
    cost: {
      tsUsd: Number(cost.tsUsd.toFixed(4)),
      shadowUsd: Number(cost.shadowUsd.toFixed(4)),
    },
    mix: { ts: mix(ts), shadow: mix(shadow) },
  };
}

/** A card or a shadow candidate payload, read into the comparison's shape. */
export function toFinding(
  ref: string,
  kind: string,
  category: string,
  payload: Record<string, any> | null | undefined,
  extra: { lane?: string | null; evidenceSources?: string[] } = {},
): PmShadowFinding {
  const p = payload ?? {};
  return {
    ref,
    kind,
    category,
    lane: extra.lane ?? null,
    title: String(p.title ?? '').slice(0, 200),
    whyHeadline: p.whyHeadline
      ? String(p.whyHeadline).slice(0, 300)
      : undefined,
    change: Array.isArray(p.change)
      ? p.change.map(String).slice(0, 3)
      : undefined,
    description: p.opportunity?.description
      ? String(p.opportunity.description).slice(0, 1200)
      : undefined,
    ...(extra.evidenceSources
      ? { evidenceSources: extra.evidenceSources }
      : {}),
  };
}
