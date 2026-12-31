/**
 * Turning the daily pairs' picks into one preference score per idea.
 *
 * ## The model: Bradley–Terry
 *
 * Every pick is a game the chosen idea won. Bradley–Terry gives each idea a strength `p` such
 * that the chance A is picked over B is p_A / (p_A + p_B), and finds the strengths that make the
 * picks we saw most likely. Unlike a running tally (Elo, win counts) the order picks arrive in
 * does not matter, and an idea that only met strong ideas is not punished for it: beating a
 * strong idea counts for more than beating a weak one. Fitted with the standard MM iteration
 * (Hunter 2004), which always converges for this setup.
 *
 * ## The prior: one virtual win and one virtual loss
 *
 * Each idea also plays `priorGames` virtual games, half won and half lost, against a neutral
 * reference of strength 1. Without this an idea that won its only pair would have infinite
 * strength and top the roadmap on one tap. With it, a single win moves an idea a little and it
 * takes a run of wins to move it a lot, and an idea with no picks sits exactly at 50.
 *
 * ## The decay: older picks count less
 *
 * A pick's weight halves every `halfLifeDays` (90 by default), so priorities can move as the
 * product does. The raw `comparisons` and `wins` counts returned are NOT decayed: they are what
 * a person can check ("won 7 of 10").
 *
 * ## The score
 *
 * 100 × the chance the idea is picked over a typical idea, where "typical" is the geometric mean
 * strength of every idea in the fit. 50 is average; 75 means picked three times in four.
 */

export interface PairOutcome {
  winner: string;
  loser: string;
  /** How long ago the pick was made, in days (fractional is fine). */
  ageDays: number;
}

export interface PreferenceFit {
  opportunityId: string;
  /** 0–100, two decimals. */
  score: number;
  comparisons: number;
  wins: number;
}

export interface FitOptions {
  halfLifeDays?: number;
  priorGames?: number;
  maxIterations?: number;
  tolerance?: number;
}

export const PREFERENCE_DEFAULTS = {
  HALF_LIFE_DAYS: 90,
  PRIOR_GAMES: 2,
  MAX_ITERATIONS: 500,
  TOLERANCE: 1e-7,
  /** What an idea with no picks scores — the middle, like an unsized idea's effort. */
  NEUTRAL_SCORE: 50,
} as const;

export function fitPreferences(
  outcomes: PairOutcome[],
  options: FitOptions = {},
): Map<string, PreferenceFit> {
  const halfLife = options.halfLifeDays ?? PREFERENCE_DEFAULTS.HALF_LIFE_DAYS;
  const prior = options.priorGames ?? PREFERENCE_DEFAULTS.PRIOR_GAMES;
  const maxIterations =
    options.maxIterations ?? PREFERENCE_DEFAULTS.MAX_ITERATIONS;
  const tolerance = options.tolerance ?? PREFERENCE_DEFAULTS.TOLERANCE;

  const ids: string[] = [];
  const index = new Map<string, number>();
  const idOf = (id: string): number => {
    let i = index.get(id);
    if (i === undefined) {
      i = ids.length;
      ids.push(id);
      index.set(id, i);
    }
    return i;
  };

  // Weighted wins per idea, weighted games per unordered pair, and the raw counts.
  const weightedWins: number[] = [];
  const games = new Map<number, Map<number, number>>();
  const comparisons: number[] = [];
  const wins: number[] = [];
  const addGames = (i: number, j: number, w: number) => {
    const row = games.get(i) ?? new Map<number, number>();
    row.set(j, (row.get(j) ?? 0) + w);
    games.set(i, row);
  };

  for (const outcome of outcomes) {
    if (!outcome.winner || !outcome.loser) continue;
    if (outcome.winner === outcome.loser) continue;
    const w = Math.pow(0.5, Math.max(0, outcome.ageDays) / halfLife);
    const a = idOf(outcome.winner);
    const b = idOf(outcome.loser);
    for (const i of [a, b]) {
      weightedWins[i] ??= 0;
      comparisons[i] ??= 0;
      wins[i] ??= 0;
    }
    weightedWins[a] += w;
    comparisons[a] += 1;
    comparisons[b] += 1;
    wins[a] += 1;
    addGames(a, b, w);
    addGames(b, a, w);
  }

  const n = ids.length;
  if (n === 0) return new Map();

  // MM iteration, strengths start level. The reference (strength 1) is fixed, which pins the
  // scale, so no renormalisation is needed between steps.
  let p = new Array<number>(n).fill(1);
  for (let iteration = 0; iteration < maxIterations; iteration++) {
    const next = new Array<number>(n);
    let change = 0;
    for (let i = 0; i < n; i++) {
      let denominator = prior / (p[i] + 1);
      for (const [j, w] of games.get(i) ?? []) {
        denominator += w / (p[i] + p[j]);
      }
      const numerator = weightedWins[i] + prior / 2;
      next[i] = numerator / denominator;
      change = Math.max(change, Math.abs(next[i] - p[i]) / p[i]);
    }
    p = next;
    if (change < tolerance) break;
  }

  const logMean = p.reduce((sum, s) => sum + Math.log(s), 0) / n;
  const typical = Math.exp(logMean);

  const fits = new Map<string, PreferenceFit>();
  for (let i = 0; i < n; i++) {
    const raw = (100 * p[i]) / (p[i] + typical);
    fits.set(ids[i], {
      opportunityId: ids[i],
      score: Math.min(100, Math.max(0, Math.round(raw * 100) / 100)),
      comparisons: comparisons[i],
      wins: wins[i],
    });
  }
  return fits;
}
