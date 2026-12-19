/**
 * Run signals: cleaned when a run's log arrives, and summed across runs
 * (ING-023; the private repo's roleplay-lab/docs/roleplay-lab.md → Learning from runs).
 *
 * Every Lab run reports a few numbers in one shape, whatever the roleplay:
 * turns, reply times against its budget, how far the character got
 * (`progress`, from the inner-state ingredient), what the counselor did
 * (`behaviours`, from the skill observer: counts by behaviour id, `MS-02.U2`
 * or a roleplay's own `LAB-009-X1`), the level the skills report gave each
 * focus skill (`focus`, `{ "MS-02": 3 }`), what each shared ingredient did,
 * and the ingredients it pins. Summed here per version, per roleplay and per
 * ingredient, they let Claude Code see what changed without reading every
 * conversation. Plain functions: the service only loads the rows.
 *
 * No names and no words from a conversation are in the signals or the stats.
 */

export const STATS_LIMITS = {
  /** Newest runs one stats call reads; the answer says when it hit this. */
  RUNS_MAX: 5_000,
  /** A version with fewer runs is marked too few to compare. */
  TOO_FEW_RUNS: 10,
  /** Runs `find_lab_runs` returns. */
  FIND_DEFAULT: 20,
  FIND_MAX: 50,
  /** End reasons listed per version, most common first. */
  END_REASONS_MAX: 8,
} as const;

/** What one run's signals may hold, after the worker has already kept them small. */
const SIGNAL_LIMITS = {
  COUNT_MAX: 1_000_000,
  SECONDS_MAX: 3_600,
  KEY_CHARS: 40,
  ACTIVITY_KEY_CHARS: 121,
  LANDINGS_MAX: 12,
  /**
   * Behaviour ids one run counted. A focus skill has up to 13 behaviours in
   * the library, plus the roleplay's own and the safety question, and a
   * roleplay can focus on several skills.
   */
  BEHAVIOURS_MAX: 60,
  /** Focus skills one run reported a level for (the library has 15). */
  FOCUS_MAX: 15,
  INGREDIENTS_MAX: 40,
  INGREDIENT_KINDS_MAX: 20,
  ACTIVITY_KINDS_MAX: 60,
  PINS_MAX: 40,
} as const;

export const INGREDIENT_CODE_PATTERN = /^ING-\d{3}$/;
export const INGREDIENT_PIN_PATTERN = /^(ING-\d{3})@(\d+\.\d+\.\d+)$/;
/** A micro skill's code, e.g. `MS-02`. */
export const MICRO_SKILL_CODE_PATTERN = /^MS-\d{2}$/;
/** A skills report's levels: 1 Unhelpful … 4 Basic and advanced skills. */
const FOCUS_LEVEL_MIN = 1;
const FOCUS_LEVEL_MAX = 4;
/** `ING-006.fallback` (an ingredient's event) or `mind.missed` (agent.kind). */
const EVENT_PATTERN = /^(ING-\d{3})\.(.+)$/;

type Counts = Record<string, number>;

export interface RoleplayLabSignals {
  v: number;
  turns?: { player: number; character: number; interrupted: number };
  replies?: {
    count: number;
    p50S: number | null;
    p95S: number | null;
    maxS: number | null;
    budgetS: number | null;
    overBudget: number;
  };
  progress?: {
    gateFeeling: string;
    level: number | null;
    stage: string;
    stageIndex: number;
    stagesTotal: number;
    secretsUnlocked: number;
    secretsTotal: number;
    landed: Counts;
  };
  /** Counts by behaviour id (`MS-02.U2`, `LAB-009-X1`; older runs: `reflection`). */
  behaviours?: { counts: Counts; turns: number; missed: number };
  /** Each focus skill's level (1-4) in the run's skills report: `{ "MS-02": 3 }`. */
  focus?: Record<string, number>;
  /** The live coach (ING-029): notes given, turns skipped (limits, hidden, paused), kept quiet, missed. */
  coach?: { notes: number; skipped: number; silent: number; missed: number };
  ingredients?: Record<string, Counts>;
  activity?: Counts;
  pins?: string[];
}

// -- cleaning -----------------------------------------------------------------

const isRecord = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === 'object' && !Array.isArray(value);

const count = (value: unknown): number =>
  typeof value === 'number' && Number.isFinite(value) && value > 0
    ? Math.min(Math.floor(value), SIGNAL_LIMITS.COUNT_MAX)
    : 0;

const seconds = (value: unknown): number | null =>
  typeof value === 'number' && Number.isFinite(value) && value >= 0
    ? Math.min(round(value), SIGNAL_LIMITS.SECONDS_MAX)
    : null;

const text = (value: unknown, max: number = SIGNAL_LIMITS.KEY_CHARS) =>
  typeof value === 'string' ? value.trim().slice(0, max) : '';

function counts(
  raw: unknown,
  maxKeys: number,
  keyChars: number = SIGNAL_LIMITS.KEY_CHARS,
  keyOk: (key: string) => boolean = () => true,
): Counts {
  if (!isRecord(raw)) return {};
  const out: Counts = {};
  for (const [key, value] of Object.entries(raw)) {
    if (Object.keys(out).length >= maxKeys) break;
    const name = key.trim().slice(0, keyChars);
    if (!name || !keyOk(name)) continue;
    const n = count(value);
    if (n > 0) out[name] = n;
  }
  return out;
}

/**
 * A run's signals as the worker sent them, re-checked and capped: unknown
 * fields are dropped, numbers must be numbers, counts are whole and not
 * negative. Null when there is nothing usable.
 */
export function cleanSignals(raw: unknown): RoleplayLabSignals | null {
  if (!isRecord(raw)) return null;
  const v = count(raw.v) || 1;
  const signals: RoleplayLabSignals = { v };
  if (isRecord(raw.turns)) {
    signals.turns = {
      player: count(raw.turns.player),
      character: count(raw.turns.character),
      interrupted: count(raw.turns.interrupted),
    };
  }
  if (isRecord(raw.replies)) {
    signals.replies = {
      count: count(raw.replies.count),
      p50S: seconds(raw.replies.p50S),
      p95S: seconds(raw.replies.p95S),
      maxS: seconds(raw.replies.maxS),
      budgetS: seconds(raw.replies.budgetS),
      overBudget: count(raw.replies.overBudget),
    };
  }
  if (isRecord(raw.progress)) {
    const p = raw.progress;
    const level =
      typeof p.level === 'number' && p.level >= 0 && p.level <= 1
        ? round(p.level)
        : null;
    signals.progress = {
      gateFeeling: text(p.gateFeeling),
      level,
      stage: text(p.stage),
      stageIndex: count(p.stageIndex),
      stagesTotal: count(p.stagesTotal),
      secretsUnlocked: count(p.secretsUnlocked),
      secretsTotal: count(p.secretsTotal),
      landed: counts(p.landed, SIGNAL_LIMITS.LANDINGS_MAX),
    };
  }
  if (isRecord(raw.behaviours)) {
    signals.behaviours = {
      counts: counts(raw.behaviours.counts, SIGNAL_LIMITS.BEHAVIOURS_MAX),
      turns: count(raw.behaviours.turns),
      missed: count(raw.behaviours.missed),
    };
  }
  if (isRecord(raw.focus)) {
    const focus: Record<string, number> = {};
    for (const [skill, level] of Object.entries(raw.focus)) {
      if (Object.keys(focus).length >= SIGNAL_LIMITS.FOCUS_MAX) break;
      if (!MICRO_SKILL_CODE_PATTERN.test(skill)) continue;
      if (
        Number.isInteger(level) &&
        (level as number) >= FOCUS_LEVEL_MIN &&
        (level as number) <= FOCUS_LEVEL_MAX
      ) {
        focus[skill] = level as number;
      }
    }
    signals.focus = focus;
  }
  if (isRecord(raw.coach)) {
    signals.coach = {
      notes: count(raw.coach.notes),
      skipped: count(raw.coach.skipped),
      silent: count(raw.coach.silent),
      missed: count(raw.coach.missed),
    };
  }
  if (isRecord(raw.ingredients)) {
    const ingredients: Record<string, Counts> = {};
    for (const [code, kinds] of Object.entries(raw.ingredients)) {
      if (Object.keys(ingredients).length >= SIGNAL_LIMITS.INGREDIENTS_MAX)
        break;
      if (!INGREDIENT_CODE_PATTERN.test(code)) continue;
      const cleaned = counts(kinds, SIGNAL_LIMITS.INGREDIENT_KINDS_MAX);
      if (Object.keys(cleaned).length) ingredients[code] = cleaned;
    }
    signals.ingredients = ingredients;
  }
  if (isRecord(raw.activity)) {
    signals.activity = counts(
      raw.activity,
      SIGNAL_LIMITS.ACTIVITY_KINDS_MAX,
      SIGNAL_LIMITS.ACTIVITY_KEY_CHARS,
    );
  }
  if (Array.isArray(raw.pins)) {
    signals.pins = [
      ...new Set(
        raw.pins.filter(
          (pin): pin is string =>
            typeof pin === 'string' && INGREDIENT_PIN_PATTERN.test(pin),
        ),
      ),
    ].slice(0, SIGNAL_LIMITS.PINS_MAX);
  }
  return signals;
}

// -- summing ------------------------------------------------------------------

/** The columns stats read: never the transcript or activity. */
export interface StatsRun {
  id: string;
  runNumber: number;
  roleplayCode: string | null;
  roleplayVersion: string;
  roleplayTitle: string;
  startedAt: Date;
  endReason: string | null;
  durationS: number | null;
  logReceivedAt: Date | null;
  signals: RoleplayLabSignals | null;
}

/** Feedback and comments on one run. */
export interface RunFeedback {
  ratings: number[];
  feedback: number;
  comments: number;
}

export type FeedbackByRun = Map<string, RunFeedback>;

export interface RoleplayLabVersionStats {
  version: string;
  runs: number;
  /** Runs whose log arrived, and whose log carried signals. */
  logged: number;
  withSignals: number;
  /** Fewer than STATS_LIMITS.TOO_FEW_RUNS runs: too few to compare. */
  tooFew: boolean;
  firstPlayedAt: string | null;
  lastPlayedAt: string | null;
  /** End reasons, most common first; "no log" when none arrived. */
  ended: Counts;
  durationS: { median: number | null; p90: number | null };
  playerTurns: { median: number | null };
  replies: {
    budgetS: number | null;
    /** The middle of each run's 95th-percentile reply time. */
    p95Median: number | null;
    /** Replies over the budget, out of all replies. */
    overBudgetShare: number | null;
  };
  /** From the inner-state ingredient; null when no run reported it. */
  progress: {
    runs: number;
    /** Runs where the character opened at least one secret / every secret. */
    anySecretShare: number | null;
    allSecretsShare: number | null;
    levelMedian: number | null;
    /** Final stage per run. */
    stages: Counts;
    /** How counselor turns landed, as a share of all landed turns. */
    landedShare: Record<string, number>;
  } | null;
  /** From the skill observer; null when no run reported it. */
  behaviours: {
    runs: number;
    turns: number;
    /** Turns showing each behaviour, out of all turns it read. */
    perTurn: Record<string, number>;
    /** Turns it could not read, out of all turns. */
    missedShare: number | null;
  } | null;
  /**
   * From the skills report: per focus skill (`MS-02`), the runs that gave it a
   * level, the middle level (1-4), and the share of those runs at each level.
   * Null when no run reported it.
   */
  focus: Record<
    string,
    { runs: number; levelMedian: number | null; levels: Record<string, number> }
  > | null;
  /** What each shared ingredient did, per run with signals. */
  ingredients: Record<string, Record<string, number>>;
  feedback: {
    count: number;
    ratedRuns: number;
    averageRating: number | null;
    comments: number;
  };
}

function round(value: number, places = 2): number {
  const f = 10 ** places;
  return Math.round(value * f) / f;
}

const share = (part: number, whole: number) =>
  whole > 0 ? round(part / whole) : null;

/** Nearest-rank percentile `q` (0-100); null when empty. */
export function percentile(values: number[], q: number): number | null {
  if (!values.length) return null;
  const ordered = [...values].sort((a, b) => a - b);
  const rank = Math.max(1, Math.ceil((q / 100) * ordered.length));
  return round(ordered[rank - 1]);
}

const iso = (d: Date | null | undefined) =>
  d ? new Date(d).toISOString() : null;

function addAll(into: Counts, from: Counts | undefined) {
  for (const [key, n] of Object.entries(from ?? {})) {
    into[key] = (into[key] ?? 0) + n;
  }
}

function topCounts(all: Counts, max: number): Counts {
  return Object.fromEntries(
    Object.entries(all)
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .slice(0, max),
  );
}

function perEach(sums: Counts, whole: number): Record<string, number> {
  const out: Record<string, number> = {};
  for (const [key, n] of Object.entries(sums).sort((a, b) =>
    a[0].localeCompare(b[0]),
  )) {
    out[key] = share(n, whole) ?? 0;
  }
  return out;
}

/** The numbers for one group of runs (usually one version of a roleplay). */
export function summarise(
  version: string,
  runs: StatsRun[],
  feedback: FeedbackByRun,
): RoleplayLabVersionStats {
  const logged = runs.filter((r) => r.logReceivedAt);
  const signalled = runs.filter((r) => r.signals);
  const ended: Counts = {};
  for (const run of runs) {
    const reason = run.logReceivedAt ? run.endReason || 'unknown' : 'no log';
    ended[reason] = (ended[reason] ?? 0) + 1;
  }
  const started = runs.map((r) => new Date(r.startedAt).getTime());

  const durations = logged
    .map((r) => r.durationS)
    .filter((d): d is number => typeof d === 'number');
  const turns = signalled
    .map((r) => r.signals?.turns?.player)
    .filter((n): n is number => typeof n === 'number');

  let replies = 0;
  let over = 0;
  let budgetS: number | null = null;
  const p95s: number[] = [];
  for (const run of signalled) {
    const r = run.signals?.replies;
    if (!r) continue;
    replies += r.count;
    over += r.overBudget;
    if (r.p95S !== null) p95s.push(r.p95S);
    if (budgetS === null && r.budgetS !== null) budgetS = r.budgetS;
  }

  const withProgress = signalled.filter((r) => r.signals?.progress);
  let progress: RoleplayLabVersionStats['progress'] = null;
  if (withProgress.length) {
    const stages: Counts = {};
    const landed: Counts = {};
    const levels: number[] = [];
    let anySecret = 0;
    let allSecrets = 0;
    let withSecrets = 0;
    for (const run of withProgress) {
      const p = run.signals!.progress!;
      if (p.stage) stages[p.stage] = (stages[p.stage] ?? 0) + 1;
      addAll(landed, p.landed);
      if (p.level !== null) levels.push(p.level);
      if (p.secretsTotal > 0) {
        withSecrets += 1;
        if (p.secretsUnlocked > 0) anySecret += 1;
        if (p.secretsUnlocked >= p.secretsTotal) allSecrets += 1;
      }
    }
    const landedTotal = Object.values(landed).reduce((a, b) => a + b, 0);
    progress = {
      runs: withProgress.length,
      anySecretShare: share(anySecret, withSecrets),
      allSecretsShare: share(allSecrets, withSecrets),
      levelMedian: percentile(levels, 50),
      stages: topCounts(stages, 20),
      landedShare: perEach(landed, landedTotal),
    };
  }

  const withBehaviours = signalled.filter((r) => r.signals?.behaviours);
  let behaviours: RoleplayLabVersionStats['behaviours'] = null;
  if (withBehaviours.length) {
    const sums: Counts = {};
    let read = 0;
    let missed = 0;
    for (const run of withBehaviours) {
      const b = run.signals!.behaviours!;
      addAll(sums, b.counts);
      read += b.turns;
      missed += b.missed;
    }
    behaviours = {
      runs: withBehaviours.length,
      turns: read,
      perTurn: perEach(sums, read),
      missedShare: share(missed, read),
    };
  }

  let focus: RoleplayLabVersionStats['focus'] = null;
  const levelsBySkill: Record<string, number[]> = {};
  for (const run of signalled) {
    for (const [skill, level] of Object.entries(run.signals?.focus ?? {})) {
      (levelsBySkill[skill] ??= []).push(level);
    }
  }
  if (Object.keys(levelsBySkill).length) {
    focus = {};
    for (const skill of Object.keys(levelsBySkill).sort()) {
      const levels = levelsBySkill[skill];
      const atLevel: Counts = {};
      for (const level of levels) {
        atLevel[String(level)] = (atLevel[String(level)] ?? 0) + 1;
      }
      focus[skill] = {
        runs: levels.length,
        levelMedian: percentile(levels, 50),
        levels: perEach(atLevel, levels.length),
      };
    }
  }

  const ingredientSums: Record<string, Counts> = {};
  for (const run of signalled) {
    for (const [code, kinds] of Object.entries(
      run.signals?.ingredients ?? {},
    )) {
      addAll((ingredientSums[code] ??= {}), kinds);
    }
  }
  const ingredients: Record<string, Record<string, number>> = {};
  for (const code of Object.keys(ingredientSums).sort()) {
    ingredients[code] = perEach(ingredientSums[code], signalled.length);
  }

  let feedbackCount = 0;
  let commentCount = 0;
  const runAverages: number[] = [];
  for (const run of runs) {
    const f = feedback.get(run.id);
    if (!f) continue;
    feedbackCount += f.feedback;
    commentCount += f.comments;
    if (f.ratings.length) {
      runAverages.push(f.ratings.reduce((a, b) => a + b, 0) / f.ratings.length);
    }
  }

  return {
    version,
    runs: runs.length,
    logged: logged.length,
    withSignals: signalled.length,
    tooFew: runs.length < STATS_LIMITS.TOO_FEW_RUNS,
    firstPlayedAt: started.length ? iso(new Date(Math.min(...started))) : null,
    lastPlayedAt: started.length ? iso(new Date(Math.max(...started))) : null,
    ended: topCounts(ended, STATS_LIMITS.END_REASONS_MAX),
    durationS: {
      median: percentile(durations, 50),
      p90: percentile(durations, 90),
    },
    playerTurns: { median: percentile(turns, 50) },
    replies: {
      budgetS,
      p95Median: percentile(p95s, 50),
      overBudgetShare: share(over, replies),
    },
    progress,
    behaviours,
    focus,
    ingredients,
    feedback: {
      count: feedbackCount,
      ratedRuns: runAverages.length,
      averageRating: runAverages.length
        ? round(runAverages.reduce((a, b) => a + b, 0) / runAverages.length, 1)
        : null,
      comments: commentCount,
    },
  };
}

/** Groups in first-seen order: runs come newest first, so newest group first. */
function groupBy<K>(runs: StatsRun[], key: (run: StatsRun) => K) {
  const groups = new Map<K, StatsRun[]>();
  for (const run of runs) {
    const k = key(run);
    const list = groups.get(k);
    if (list) list.push(run);
    else groups.set(k, [run]);
  }
  return groups;
}

/** One roleplay, version by version, newest version first. */
export function roleplayStats(runs: StatsRun[], feedback: FeedbackByRun) {
  return [...groupBy(runs, (r) => r.roleplayVersion)].map(([version, group]) =>
    summarise(version, group, feedback),
  );
}

/** The version of `code` a run pinned; null when it did not pin it. */
export function pinOf(run: StatsRun, code: string): string | null {
  for (const pin of run.signals?.pins ?? []) {
    const match = INGREDIENT_PIN_PATTERN.exec(pin);
    if (match && match[1] === code) return match[2];
  }
  return null;
}

/** A run used `code` when it pinned it or the ingredient reported events. */
const uses = (run: StatsRun, code: string) =>
  pinOf(run, code) !== null || !!run.signals?.ingredients?.[code];

export interface RoleplayLabIngredientGroupStats extends RoleplayLabVersionStats {
  roleplayCode: string | null;
  roleplayTitle: string;
  /** The version this group pinned; null for an ingredient the Lab gives every roleplay. */
  pinned: string | null;
  /** This ingredient's events per run. */
  events: Record<string, number>;
}

/** One ingredient, by roleplay, roleplay version and pinned version. */
export function ingredientStats(
  code: string,
  runs: StatsRun[],
  feedback: FeedbackByRun,
): RoleplayLabIngredientGroupStats[] {
  const using = runs.filter((run) => uses(run, code));
  const groups = groupBy(
    using,
    (r) => `${r.roleplayCode}\u0000${r.roleplayVersion}\u0000${pinOf(r, code)}`,
  );
  return [...groups.values()]
    .map((group) => {
      const stats = summarise(group[0].roleplayVersion, group, feedback);
      return {
        roleplayCode: group[0].roleplayCode,
        roleplayTitle: group[0].roleplayTitle,
        pinned: pinOf(group[0], code),
        ...stats,
        events: stats.ingredients[code] ?? {},
      };
    })
    .sort((a, b) =>
      String(a.roleplayCode).localeCompare(String(b.roleplayCode)),
    );
}

export interface RoleplayLabOverview {
  roleplays: Array<{
    code: string;
    title: string;
    latestVersion: string;
    /** Runs in the window, and how many versions they cover. */
    runs: number;
    versions: number;
    latest: RoleplayLabVersionStats;
  }>;
  ingredients: Array<{
    code: string;
    /** Each roleplay version that pinned it, at which version. */
    pinnedBy: Array<{ roleplay: string; version: string; pinned: string }>;
    runs: number;
    /** Its events per run, over the runs that used it. */
    eventsPerRun: Record<string, number>;
  }>;
}

/** Every roleplay's latest version, and every ingredient the runs used. */
export function overview(
  runs: StatsRun[],
  feedback: FeedbackByRun,
): RoleplayLabOverview {
  const byRoleplay = groupBy(
    runs.filter((r) => r.roleplayCode),
    (r) => r.roleplayCode as string,
  );
  const roleplays = [...byRoleplay]
    .map(([code, group]) => {
      const latestVersion = group[0].roleplayVersion;
      return {
        code,
        title: group[0].roleplayTitle,
        latestVersion,
        runs: group.length,
        versions: new Set(group.map((r) => r.roleplayVersion)).size,
        latest: summarise(
          latestVersion,
          group.filter((r) => r.roleplayVersion === latestVersion),
          feedback,
        ),
      };
    })
    .sort((a, b) => a.code.localeCompare(b.code));

  const codes = new Set<string>();
  for (const run of runs) {
    for (const pin of run.signals?.pins ?? []) {
      const match = INGREDIENT_PIN_PATTERN.exec(pin);
      if (match) codes.add(match[1]);
    }
    for (const code of Object.keys(run.signals?.ingredients ?? {})) {
      codes.add(code);
    }
  }
  const ingredients = [...codes].sort().map((code) => {
    const using = runs.filter((run) => uses(run, code));
    const pinnedBy = new Map<
      string,
      { roleplay: string; version: string; pinned: string }
    >();
    const sums: Counts = {};
    for (const run of using) {
      const pinned = pinOf(run, code);
      if (pinned && run.roleplayCode) {
        const key = `${run.roleplayCode}@${run.roleplayVersion}`;
        if (!pinnedBy.has(key)) {
          pinnedBy.set(key, {
            roleplay: run.roleplayCode,
            version: run.roleplayVersion,
            pinned,
          });
        }
      }
      addAll(sums, run.signals?.ingredients?.[code]);
    }
    return {
      code,
      pinnedBy: [...pinnedBy.values()],
      runs: using.length,
      eventsPerRun: perEach(sums, using.length),
    };
  });
  return { roleplays, ingredients };
}

// -- finding runs -------------------------------------------------------------

export interface RoleplayLabRunFilter {
  version?: string;
  /** `ING-005` (pinned or reported) or `ING-005@1.1.0` (exactly that pin). */
  ingredient?: string;
  /** How many of the character's secrets opened. */
  secrets?: 'none' | 'some' | 'all';
  /** Part of the end reason, e.g. `time_limit`. */
  ended?: string;
  /** `ING-006.fallback` or `mind.missed`: happened at least once. */
  event?: string;
  /** At least one reply over the roleplay's budget. */
  slow?: boolean;
  /** Has a rating at or below this. */
  maxRating?: number;
  /** Has feedback or comments. */
  hasFeedback?: boolean;
}

/** Whether a run matches every filter given. */
export function matches(
  run: StatsRun,
  feedback: FeedbackByRun,
  filter: RoleplayLabRunFilter,
): boolean {
  const s = run.signals;
  if (filter.version && run.roleplayVersion !== filter.version) return false;
  if (filter.ingredient) {
    const pin = INGREDIENT_PIN_PATTERN.exec(filter.ingredient);
    if (pin) {
      if (pinOf(run, pin[1]) !== pin[2]) return false;
    } else if (!uses(run, filter.ingredient)) {
      return false;
    }
  }
  if (filter.secrets) {
    const p = s?.progress;
    if (!p || p.secretsTotal === 0) return false;
    const opened = p.secretsUnlocked;
    if (filter.secrets === 'none' && opened !== 0) return false;
    if (filter.secrets === 'some' && (opened === 0 || opened >= p.secretsTotal))
      return false;
    if (filter.secrets === 'all' && opened < p.secretsTotal) return false;
  }
  if (
    filter.ended &&
    !(run.endReason ?? '').toLowerCase().includes(filter.ended.toLowerCase())
  ) {
    return false;
  }
  if (filter.event) {
    const match = EVENT_PATTERN.exec(filter.event);
    const n = match
      ? s?.ingredients?.[match[1]]?.[match[2]]
      : s?.activity?.[filter.event];
    if (!n) return false;
  }
  if (filter.slow && !(s?.replies?.overBudget ?? 0)) return false;
  const f = feedback.get(run.id);
  if (
    filter.maxRating !== undefined &&
    !(f?.ratings ?? []).some((r) => r <= filter.maxRating!)
  ) {
    return false;
  }
  if (filter.hasFeedback && !((f?.feedback ?? 0) + (f?.comments ?? 0))) {
    return false;
  }
  return true;
}

export interface RoleplayLabRunDigest {
  ref: string;
  version: string;
  startedAt: string;
  durationS: number | null;
  endReason: string | null;
  playerTurns: number | null;
  /** `1/2`: secrets opened out of all. */
  secrets: string | null;
  stage: string | null;
  slowReplies: number | null;
  /** Ingredient events in this run, e.g. `{ "ING-006.fallback": 1 }`. */
  events: Counts;
  averageRating: number | null;
  feedback: number;
  comments: number;
}

/** One line about a run, from its signals: enough to choose which to read. */
export function digest(
  run: StatsRun,
  ref: string,
  feedback: FeedbackByRun,
): RoleplayLabRunDigest {
  const s = run.signals;
  const p = s?.progress;
  const f = feedback.get(run.id);
  const events: Counts = {};
  for (const [code, kinds] of Object.entries(s?.ingredients ?? {})) {
    for (const [kind, n] of Object.entries(kinds))
      events[`${code}.${kind}`] = n;
  }
  return {
    ref,
    version: run.roleplayVersion,
    startedAt: iso(run.startedAt) as string,
    durationS: run.durationS ?? null,
    endReason: run.logReceivedAt ? run.endReason : 'no log',
    playerTurns: s?.turns?.player ?? null,
    secrets:
      p && p.secretsTotal ? `${p.secretsUnlocked}/${p.secretsTotal}` : null,
    stage: p?.stage || null,
    slowReplies: s?.replies ? s.replies.overBudget : null,
    events,
    averageRating: f?.ratings.length
      ? round(f.ratings.reduce((a, b) => a + b, 0) / f.ratings.length, 1)
      : null,
    feedback: f?.feedback ?? 0,
    comments: f?.comments ?? 0,
  };
}

// -- comparing versions -------------------------------------------------------

/** One version's numbers flattened to dotted names, e.g. `progress.anySecretShare`. */
export function metricsOf(
  stats: RoleplayLabVersionStats,
): Record<string, number | null> {
  const m: Record<string, number | null> = {};
  const ended = Object.values(stats.ended).reduce((a, b) => a + b, 0);
  for (const [reason, n] of Object.entries(stats.ended)) {
    m[`ended.${reason}`] = share(n, ended);
  }
  m['durationS.median'] = stats.durationS.median;
  m['playerTurns.median'] = stats.playerTurns.median;
  m['replies.p95Median'] = stats.replies.p95Median;
  m['replies.overBudgetShare'] = stats.replies.overBudgetShare;
  if (stats.progress) {
    m['progress.anySecretShare'] = stats.progress.anySecretShare;
    m['progress.allSecretsShare'] = stats.progress.allSecretsShare;
    m['progress.levelMedian'] = stats.progress.levelMedian;
    for (const [label, value] of Object.entries(stats.progress.landedShare)) {
      m[`progress.landed.${label}`] = value;
    }
  }
  if (stats.behaviours) {
    for (const [name, value] of Object.entries(stats.behaviours.perTurn)) {
      m[`behaviours.${name}`] = value;
    }
    m['behaviours.missedShare'] = stats.behaviours.missedShare;
  }
  for (const [skill, f] of Object.entries(stats.focus ?? {})) {
    m[`focus.${skill}.levelMedian`] = f.levelMedian;
  }
  for (const [code, kinds] of Object.entries(stats.ingredients)) {
    for (const [kind, perRun] of Object.entries(kinds)) {
      m[`${code}.${kind}`] = perRun;
    }
  }
  m['feedback.averageRating'] = stats.feedback.averageRating;
  return m;
}

/**
 * What a name missing from one side means: none of it (0) when that side
 * measured the thing at all, otherwise unknown (null).
 */
function absent(stats: RoleplayLabVersionStats, metric: string): number | null {
  if (metric.startsWith('ended.')) return stats.runs ? 0 : null;
  if (metric.startsWith('progress.landed.')) return stats.progress ? 0 : null;
  if (metric.startsWith('behaviours.')) return stats.behaviours ? 0 : null;
  if (/^ING-\d{3}\./.test(metric)) return stats.withSignals ? 0 : null;
  return null;
}

export interface RoleplayLabComparisonSide {
  version: string;
  runs: number;
  withSignals: number;
  tooFew: boolean;
  firstPlayedAt: string | null;
  lastPlayedAt: string | null;
}

export interface RoleplayLabComparison {
  before: RoleplayLabComparisonSide;
  after: RoleplayLabComparisonSide;
  /** Both sides have enough runs to compare (STATS_LIMITS.TOO_FEW_RUNS). */
  enough: boolean;
  /** Every number either side has, before and after; `change` is after minus before. */
  metrics: Array<{
    metric: string;
    before: number | null;
    after: number | null;
    change: number | null;
  }>;
}

const side = (s: RoleplayLabVersionStats): RoleplayLabComparisonSide => ({
  version: s.version,
  runs: s.runs,
  withSignals: s.withSignals,
  tooFew: s.tooFew,
  firstPlayedAt: s.firstPlayedAt,
  lastPlayedAt: s.lastPlayedAt,
});

/** Two versions' numbers side by side: how a revision did (ING-025). */
export function compare(
  before: RoleplayLabVersionStats,
  after: RoleplayLabVersionStats,
): RoleplayLabComparison {
  const b = metricsOf(before);
  const a = metricsOf(after);
  const names = [...new Set([...Object.keys(b), ...Object.keys(a)])];
  return {
    before: side(before),
    after: side(after),
    enough: !before.tooFew && !after.tooFew,
    metrics: names.map((metric) => {
      const x = metric in b ? b[metric] : absent(before, metric);
      const y = metric in a ? a[metric] : absent(after, metric);
      return {
        metric,
        before: x,
        after: y,
        change: x !== null && y !== null ? round(y - x) : null,
      };
    }),
  };
}

/** One roleplay's runs of two versions, compared. */
export function compareRoleplayVersions(
  runs: StatsRun[],
  feedback: FeedbackByRun,
  from: string,
  to: string,
): RoleplayLabComparison {
  return compare(
    summarise(
      from,
      runs.filter((r) => r.roleplayVersion === from),
      feedback,
    ),
    summarise(
      to,
      runs.filter((r) => r.roleplayVersion === to),
      feedback,
    ),
  );
}

/**
 * An ingredient's two pinned versions compared inside each roleplay that ran
 * both, never across roleplays: different roleplays differ for many reasons.
 */
export function compareIngredientPins(
  code: string,
  runs: StatsRun[],
  feedback: FeedbackByRun,
  from: string,
  to: string,
): Array<{
  roleplayCode: string | null;
  roleplayTitle: string;
  roleplayVersions: { before: string[]; after: string[] };
  comparison: RoleplayLabComparison;
}> {
  return [...groupBy(runs, (r) => r.roleplayCode)]
    .map(([roleplayCode, group]) => {
      const before = group.filter((r) => pinOf(r, code) === from);
      const after = group.filter((r) => pinOf(r, code) === to);
      if (!before.length || !after.length) return null;
      const versions = (list: StatsRun[]) => [
        ...new Set(list.map((r) => r.roleplayVersion)),
      ];
      return {
        roleplayCode,
        roleplayTitle: group[0].roleplayTitle,
        roleplayVersions: { before: versions(before), after: versions(after) },
        comparison: compare(
          summarise(`${code}@${from}`, before, feedback),
          summarise(`${code}@${to}`, after, feedback),
        ),
      };
    })
    .filter((x): x is NonNullable<typeof x> => x !== null);
}
