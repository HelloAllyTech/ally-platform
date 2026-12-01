/**
 * A course roleplay is passed when the learner reaches the roleplay's last state (Ankita,
 * 2026-12-01): its pass score is where that state starts. A roleplay without states has no pass
 * score (0, no score gate).
 */

interface StateBand {
  scoreLower?: unknown;
  scoreUpper?: unknown;
}

/** Where the roleplay's last (most open) state starts; 0 when it has no usable states. */
export function lastStatePassScore(states: unknown): number {
  if (!Array.isArray(states)) return 0;
  const bands = (states as StateBand[])
    .map((s) => ({
      lower: Number(s?.scoreLower),
      upper: Number(s?.scoreUpper),
    }))
    .filter((b) => Number.isFinite(b.lower) && Number.isFinite(b.upper));
  if (!bands.length) return 0;
  const last = bands.reduce((top, b) =>
    b.upper > top.upper || (b.upper === top.upper && b.lower > top.lower)
      ? b
      : top,
  );
  return Math.max(0, Math.round(last.lower));
}
