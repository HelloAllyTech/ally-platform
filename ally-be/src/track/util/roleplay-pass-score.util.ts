/**
 * A course roleplay is passed when the learner reaches the roleplay's last state (Ankita,
 * 2026-12-01): its pass score is where that state starts. A roleplay that doesn't use states
 * (its main prompt has none, e.g. Main Agent Prompt #4) has no state to reach, so the course
 * sets its pass score by hand instead (Ankita, 2026-12-04).
 */

interface StateBand {
  scoreLower?: unknown;
  scoreUpper?: unknown;
}

/** Where the roleplay's last (most open) state starts; null when it has no usable states. */
export function lastStateStart(states: unknown): number | null {
  if (!Array.isArray(states)) return null;
  const bands = (states as StateBand[])
    .map((s) => ({
      lower: Number(s?.scoreLower),
      upper: Number(s?.scoreUpper),
    }))
    .filter((b) => Number.isFinite(b.lower) && Number.isFinite(b.upper));
  if (!bands.length) return null;
  const last = bands.reduce((top, b) =>
    b.upper > top.upper || (b.upper === top.upper && b.lower > top.lower)
      ? b
      : top,
  );
  return Math.max(0, Math.round(last.lower));
}

/** Where the roleplay's last (most open) state starts; 0 when it has no usable states. */
export function lastStatePassScore(states: unknown): number {
  return lastStateStart(states) ?? 0;
}
