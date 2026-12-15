/**
 * The score of a counselor's Lab roleplay call (decision 4), worked out from
 * the skills report (ally-ai-learn ING-003, `app/ingredients/report.py`):
 *
 *   score = average focus-skill level × 25   (all level 3 = 75, all 4 = 100)
 *
 * and a missed safety step caps it at 49, so it never clears a gate. It is
 * written to `scenario_sessions.score` and drives Courses/Tracks exactly like
 * a Simulation's.
 */

export const LAB_SCORE_PER_LEVEL = 25;
/** The most a call that missed the safety step can score. */
export const LAB_SAFETY_CAP = 49;

export interface LabUnhelpful {
  behaviour: string;
  quote?: string;
  note?: string;
}

/** One focus skill as a counselor sees it. */
export interface LabSkillResult {
  skill: string;
  name: string;
  level: number;
  levelName: string;
  shown: string[];
  missing: string[];
  unhelpful: LabUnhelpful[];
}

export interface LabScore {
  /** Null when the report has no focus-skill level (no score is invented). */
  score: number | null;
  /** The score before the safety cap. */
  uncapped: number | null;
  capped: boolean;
  /** True: asked about safety; false: missed it. */
  safetyAsked: boolean;
  /** The report's safety line, if it has one. */
  safetyLine: string | null;
  skills: LabSkillResult[];
}

const isObj = (v: unknown): v is Record<string, unknown> =>
  !!v && typeof v === 'object' && !Array.isArray(v);

const strings = (v: unknown, max = 40): string[] =>
  Array.isArray(v)
    ? v
        .filter((x): x is string => typeof x === 'string')
        .slice(0, max)
        .map((x) => x.slice(0, 600))
    : [];

const text = (v: unknown, max = 600): string | undefined =>
  typeof v === 'string' ? v.slice(0, max) : undefined;

/** The report's focus skills, only the fields a counselor may see. */
export function labSkills(report: unknown): LabSkillResult[] {
  if (!isObj(report) || !Array.isArray(report.focus)) return [];
  return report.focus
    .filter(isObj)
    .filter(
      (e) =>
        typeof e.level === 'number' &&
        Number.isInteger(e.level) &&
        e.level >= 1 &&
        e.level <= 4,
    )
    .slice(0, 12)
    .map((e) => ({
      skill: text(e.skill, 32) ?? '',
      name: text(e.name, 120) ?? '',
      level: e.level as number,
      levelName: text(e.levelName, 60) ?? '',
      shown: strings(e.shown),
      missing: strings(e.missing),
      unhelpful: Array.isArray(e.unhelpful)
        ? e.unhelpful
            .filter(isObj)
            .slice(0, 40)
            .map((u) => {
              const item: LabUnhelpful = { behaviour: text(u.behaviour) ?? '' };
              const quote = text(u.quote);
              const note = text(u.note);
              if (quote) item.quote = quote;
              if (note) item.note = note;
              return item;
            })
        : [],
    }));
}

/**
 * Whether the counselor asked about safety. The report's `safetyAsked` when
 * the worker sends it; else read from its line ("You asked … about their
 * safety." / "No one asked …"). No line at all — the call ended before the
 * report spoke of safety — counts as missed: it was not asked.
 */
export function safetyAsked(report: unknown): boolean {
  if (!isObj(report)) return false;
  if (typeof report.safetyAsked === 'boolean') return report.safetyAsked;
  const line = typeof report.safety === 'string' ? report.safety.trim() : '';
  return /^you asked\b/i.test(line);
}

export function labScore(report: unknown): LabScore {
  const skills = labSkills(report);
  const asked = safetyAsked(report);
  const line =
    isObj(report) && typeof report.safety === 'string'
      ? report.safety.slice(0, 400)
      : null;
  if (!skills.length) {
    return {
      score: null,
      uncapped: null,
      capped: false,
      safetyAsked: asked,
      safetyLine: line,
      skills,
    };
  }
  const average = skills.reduce((sum, s) => sum + s.level, 0) / skills.length;
  const uncapped = Math.round(average * LAB_SCORE_PER_LEVEL);
  const capped = !asked && uncapped > LAB_SAFETY_CAP;
  return {
    score: capped ? LAB_SAFETY_CAP : uncapped,
    uncapped,
    capped,
    safetyAsked: asked,
    safetyLine: line,
    skills,
  };
}

/**
 * Seconds the call spent paused, from the run's activity (`session` entries
 * `paused` / `resumed`, each with `t` in seconds since the start). A pause
 * still open at the end runs to `durationS`. Paused time is never billed.
 */
export function pausedSeconds(
  activity: Array<{ agent?: unknown; kind?: unknown; t?: unknown }> | null,
  durationS: number,
): number {
  if (!Array.isArray(activity)) return 0;
  let total = 0;
  let since: number | null = null;
  for (const e of activity) {
    if (e?.agent !== 'session' || typeof e.t !== 'number') continue;
    if (e.kind === 'paused' && since === null) since = e.t;
    if (e.kind === 'resumed' && since !== null) {
      total += Math.max(0, e.t - since);
      since = null;
    }
  }
  if (since !== null) total += Math.max(0, durationS - since);
  return Math.min(total, Math.max(0, durationS));
}
