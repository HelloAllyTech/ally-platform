/**
 * Choosing which pairs of ideas one person sees in one day's email.
 *
 * The aim is the most information per tap, fairly spread:
 *
 *  - FIRST IDEA, by need: weighted towards ideas with few comparisons so far (weight
 *    1 / (1 + comparisons)), so a new idea is in front of people within days instead of waiting
 *    to be drawn by chance.
 *  - SECOND IDEA, by closeness: weighted towards ideas whose current score is near the first's
 *    (weight e^(−gap / 15) on the 0–100 scale). "Top idea against bottom idea" tells us nothing
 *    we didn't know; two close ideas are where a pick moves the ranking.
 *  - NO REPEATS FOR THE SAME PERSON: a pair this person was already shown is skipped while
 *    unseen pairs remain. Once a small pool is exhausted, seen pairs come back rather than the
 *    email going out with fewer pairs.
 *  - NO IDEA TWICE IN ONE DAY while the pool is big enough (at least 2 × count ideas), so three
 *    pairs are six different ideas. A smaller pool reuses ideas, but never the same pair twice
 *    in one email.
 *
 * Randomness is injected so tests are deterministic; the service passes Math.random.
 */

export interface PairCandidate {
  id: string;
  /** Answered pairs this idea has been in so far. */
  comparisons: number;
  /** Its current preference score, 0–100 (50 when it has none). */
  score: number;
}

export interface ChoosePairsInput {
  candidates: PairCandidate[];
  count: number;
  /** pairKey()s this person has already been shown. */
  seenPairs: Set<string>;
  random: () => number;
}

/** Order-free key for a pair, so A|B and B|A are the same pair. */
export function pairKey(a: string, b: string): string {
  return a < b ? `${a}|${b}` : `${b}|${a}`;
}

const CLOSENESS_SCALE = 15;

export function choosePairs(input: ChoosePairsInput): Array<[string, string]> {
  const { candidates, count, seenPairs, random } = input;
  if (candidates.length < 2 || count < 1) return [];

  const distinctIdeasPerDay = candidates.length >= count * 2;
  const pairs: Array<[string, string]> = [];
  const usedToday = new Set<string>();
  const pairsToday = new Set<string>();

  for (let slot = 0; slot < count; slot++) {
    const pair =
      pickPair(true) ??
      // Every unseen pair is used up (a small pool, or a long-serving person): let seen pairs back.
      pickPair(false);
    if (!pair) break;
    pairs.push(pair);
    pairsToday.add(pairKey(pair[0], pair[1]));
    usedToday.add(pair[0]);
    usedToday.add(pair[1]);
  }
  return pairs;

  function pickPair(unseenOnly: boolean): [string, string] | null {
    const available = (id: string) =>
      !distinctIdeasPerDay || !usedToday.has(id);
    const allowed = (a: string, b: string) => {
      const key = pairKey(a, b);
      if (pairsToday.has(key)) return false;
      return !unseenOnly || !seenPairs.has(key);
    };

    let firsts = candidates.filter((c) => available(c.id));
    // Draw a first idea; if it has no allowed partner, drop it and draw again.
    while (firsts.length > 0) {
      const first = weightedPick(
        firsts,
        (c) => 1 / (1 + Math.max(0, c.comparisons)),
        random,
      );
      const partners = candidates.filter(
        (c) => c.id !== first.id && available(c.id) && allowed(first.id, c.id),
      );
      if (partners.length > 0) {
        const second = weightedPick(
          partners,
          (c) =>
            Math.exp(-Math.abs(c.score - first.score) / CLOSENESS_SCALE) /
            Math.sqrt(1 + Math.max(0, c.comparisons)),
          random,
        );
        // Which card sits on the left is random, so neither side earns a position bias.
        return random() < 0.5 ? [first.id, second.id] : [second.id, first.id];
      }
      firsts = firsts.filter((c) => c.id !== first.id);
    }
    return null;
  }
}

function weightedPick<T>(
  items: T[],
  weightOf: (item: T) => number,
  random: () => number,
): T {
  const weights = items.map((item) => Math.max(0, weightOf(item)));
  const total = weights.reduce((sum, w) => sum + w, 0);
  if (total <= 0) return items[Math.floor(random() * items.length)];
  let roll = random() * total;
  for (let i = 0; i < items.length; i++) {
    roll -= weights[i];
    if (roll < 0) return items[i];
  }
  return items[items.length - 1];
}

/** A small seeded generator (mulberry32) for deterministic tests. */
export function seededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
