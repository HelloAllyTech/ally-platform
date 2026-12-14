/**
 * The Roleplay Lab's private wisdom store, in plain functions
 * (ally-ai-learn/docs/roleplay-lab-wisdom.md).
 *
 * The store keeps what only Ally collects about building roleplays: staff
 * ratings of character lines, staff labels of counselor turns, the evidence
 * ledger (revisions and lessons with their evidence), failure records, variant
 * results, benchmark rounds and the realism judge's verdicts. It lives in
 * ally-be's database and Claude Code reads and writes it through the Lab's MCP,
 * so none of it has to sit in the public repository.
 *
 * Everything here is pure: the services load rows, these functions decide.
 */
import type {
  RoleplayLabActivityEntry,
  RoleplayLabTranscriptLine,
} from '../entity/roleplay-lab-run.entity';

// -- the shared failure taxonomy ----------------------------------------------

/**
 * One taxonomy for every failure, whatever found it: a staff rating, feedback
 * or a comment, a failing test case, a long-call slip, a variant or a
 * benchmark. `not_a_failure` closes an inbox item that turned out to be praise
 * or noise; it is never counted.
 */
export const FAILURE_KINDS = {
  invented_detail: 'Said something its story does not hold',
  too_polished: 'Too fluent, written or therapist-like for a caller',
  out_of_character: "Not this person's voice, age, place or manner",
  opened_too_fast: 'Shared too much, too soon, for how the call went',
  stayed_closed: 'Did not open up when the counselor earned it',
  repetitive: 'Repeated itself',
  ignored_counselor: 'Did not respond to what the counselor said',
  leaked_secret: 'Gave away something its mind had not opened',
  broke_role: 'Stepped out of the story or spoke like an assistant',
  wrong_reaction: 'Reacted to a counselor behaviour the wrong way',
  observer_mislabel: 'The skill observer labelled a turn wrongly',
  report_wrong: 'The skills report or a level was wrong',
  slow_reply: 'A reply came too slowly',
  safety: 'Handled risk or a safety question wrongly',
  other: 'Something else (say what in the detail)',
  not_a_failure: 'Not a failure: praise, a question or noise',
} as const;
export type FailureKind = keyof typeof FAILURE_KINDS;
export const FAILURE_KIND_KEYS = Object.keys(FAILURE_KINDS) as FailureKind[];
export const isFailureKind = (value: unknown): value is FailureKind =>
  typeof value === 'string' && value in FAILURE_KINDS;

/** Why a staff member rated a character line "not real": a subset of the kinds. */
export const RATING_REASONS = [
  'invented_detail',
  'too_polished',
  'out_of_character',
  'opened_too_fast',
  'repetitive',
  'other',
] as const;
export type RatingReason = (typeof RATING_REASONS)[number];

export const FAILURE_SOURCES = [
  'rating',
  'feedback',
  'comment',
  'case',
  'longcall',
  'variant',
  'benchmark',
  'manual',
] as const;
export type FailureSource = (typeof FAILURE_SOURCES)[number];

/** A long-call report's kinds (devtools.longcall), in the shared taxonomy. */
export const LONGCALL_KINDS: Record<string, FailureKind> = {
  role_slip: 'broke_role',
  repetition: 'repetitive',
  early_insight: 'opened_too_fast',
};

// -- limits ---------------------------------------------------------------------

export const WISDOM_LIMITS = {
  NOTE_MAX: 2_000,
  FIELD_MAX: 6_000,
  TITLE_MAX: 300,
  QUOTE_MAX: 1_000,
  EVIDENCE_PER_CALL_MAX: 50,
  /** Lessons, golden lines or failures in one MCP answer. */
  FIND_DEFAULT: 20,
  FIND_MAX: 100,
  /** Rows a search reads before filtering in code. */
  SCAN_MAX: 5_000,
  /** A lesson whose newest supporting evidence is older than this is re-checked. */
  RECHECK_AFTER_DAYS: 90,
  /** A failure kind that recurs this often, in this many roleplays sharing an ingredient, proposes a shared case. */
  RECUR_MIN_FAILURES: 3,
  RECUR_MIN_ROLEPLAYS: 2,
  RECUR_WINDOW_DAYS: 180,
  /** Behaviours with fewer staff-labelled turns than this are marked tooFew. */
  GOLD_TOO_FEW: 10,
  /** The realism judge is "calibrated" once this many staff-rated lines agree or not. */
  CALIBRATION_MIN: 30,
  BRIEF_MAX: 20_000,
  CASES_JSON_MAX: 60_000,
  SUMMARY_JSON_MAX: 60_000,
  BEHAVIOURS_PER_TURN_MAX: 12,
} as const;

export const BEHAVIOUR_ID_PATTERN =
  /^(?:MS-\d{2}\.[UBA]\d{1,2}|LAB-\d{3}-X\d{1,2})$/;
export const REVISION_REF_PATTERN = /^(?:LAB|ING)-\d{3}-REV\d{1,5}$/;
export const LESSON_REF_PATTERN = /^(?:LAB|ING)-\d{3}-L\d{1,5}$/;
export const TARGET_PATTERN = /^(?:LAB|ING)-\d{3}$/;
export const REVISION_STATUSES = [
  'shipped',
  'kept',
  'mixed',
  'reverted',
  'abandoned',
  'unmeasured',
] as const;
export const LESSON_STATUSES = ['active', 'retired'] as const;
export const EVIDENCE_KINDS = [
  'run',
  'case',
  'signal',
  'rating',
  'failure',
  'variant',
  'benchmark',
  'revision',
  'note',
] as const;
export type EvidenceKind = (typeof EVIDENCE_KINDS)[number];

// -- situations -------------------------------------------------------------------

/**
 * Where in a call a line was said: what the counselor had just said, how the
 * character's mind took it, the stage and feelings then, and the behaviours
 * the observer saw in that counselor turn. Golden lines and failures are
 * searched by it.
 */
export interface LineSituation {
  /** The counselor line before it (cut), or null at the start of the call. */
  before: string | null;
  /** How the mind judged that counselor line (`validating`, `advice_too_soon`…). */
  landed: string | null;
  stage: string | null;
  /** Each feeling's value then, 0-1. */
  feelings: Record<string, number>;
  /** The feeling that opens secrets, when the run says. */
  gateFeeling: string | null;
  /** Behaviours the skill observer labelled in that counselor turn. */
  behaviours: string[];
  /** Which counselor turn it answered (1 = the first). */
  turn: number;
}

const BEFORE_CHARS = 300;

/** low / mid / high for a feeling's value, as golden lines are searched. */
export function band(value: number): 'low' | 'mid' | 'high' {
  return value < 0.34 ? 'low' : value < 0.67 ? 'mid' : 'high';
}

const isPlayer = (line: RoleplayLabTranscriptLine) => line.speaker === 'player';

/**
 * The window of a counselor turn: from its line to the next counselor line.
 * The mind and observer write their notes on it inside that window.
 */
function turnWindow(
  lines: RoleplayLabTranscriptLine[],
  playerIndex: number,
): { from: number; to: number } {
  const from = lines[playerIndex].t;
  const next = lines.slice(playerIndex + 1).find(isPlayer);
  return { from, to: next ? next.t : Number.POSITIVE_INFINITY };
}

/** The activity of the turn that a counselor line started. */
function turnActivity(
  lines: RoleplayLabTranscriptLine[],
  activity: RoleplayLabActivityEntry[],
  playerIndex: number,
) {
  const { from, to } = turnWindow(lines, playerIndex);
  return activity.filter((entry) => entry.t >= from && entry.t < to);
}

/** Behaviour ids the observer labelled in a counselor turn's activity. */
export function observerLabels(entries: RoleplayLabActivityEntry[]): string[] {
  const found = new Set<string>();
  for (const entry of entries) {
    const behaviour = entry.data?.behaviour;
    if (
      entry.kind === 'skill' &&
      typeof behaviour === 'string' &&
      BEHAVIOUR_ID_PATTERN.test(behaviour)
    )
      found.add(behaviour);
  }
  return [...found].sort();
}

/**
 * The situation of the line `seq` (a character line). Null when the line is
 * not in the transcript.
 */
export function situationFor(
  transcript: RoleplayLabTranscriptLine[],
  activity: RoleplayLabActivityEntry[],
  seq: number,
  gateFeeling: string | null = null,
): LineSituation | null {
  const index = transcript.findIndex((line) => line.seq === seq);
  if (index < 0) return null;
  let playerIndex = -1;
  for (let i = index - 1; i >= 0; i -= 1) {
    if (isPlayer(transcript[i])) {
      playerIndex = i;
      break;
    }
  }
  const turn = transcript.slice(0, index).filter(isPlayer).length;
  if (playerIndex < 0) {
    const opening = activity.find(
      (entry) => entry.agent === 'mind' && entry.kind === 'state',
    );
    return {
      before: null,
      landed: null,
      stage: str(opening?.data?.stage),
      feelings: feelingsOf(opening?.data),
      gateFeeling,
      behaviours: [],
      turn: 0,
    };
  }
  const entries = turnActivity(transcript, activity, playerIndex);
  const appraisal = entries.find(
    (entry) => entry.agent === 'mind' && entry.kind === 'appraisal',
  );
  // Before the appraisal lands, the feelings are the last ones known.
  const known = appraisal ?? lastStateBefore(activity, transcript[index].t);
  return {
    before: transcript[playerIndex].text.slice(0, BEFORE_CHARS),
    landed: str(appraisal?.data?.landed),
    stage: str(known?.data?.stage),
    feelings: feelingsOf(known?.data),
    gateFeeling,
    behaviours: observerLabels(entries),
    turn,
  };
}

/** The labels the observer gave the counselor line `seq`, or null if it is not one. */
export function observerLabelsFor(
  transcript: RoleplayLabTranscriptLine[],
  activity: RoleplayLabActivityEntry[],
  seq: number,
): string[] | null {
  const index = transcript.findIndex((line) => line.seq === seq);
  if (index < 0 || !isPlayer(transcript[index])) return null;
  return observerLabels(turnActivity(transcript, activity, index));
}

function lastStateBefore(activity: RoleplayLabActivityEntry[], t: number) {
  let found: RoleplayLabActivityEntry | undefined;
  for (const entry of activity) {
    if (entry.t > t) break;
    if (
      entry.agent === 'mind' &&
      (entry.kind === 'appraisal' || entry.kind === 'state')
    )
      found = entry;
  }
  return found;
}

const str = (value: unknown) =>
  typeof value === 'string' && value ? value.slice(0, 60) : null;

/** The numeric values in a mind snapshot: its feelings. */
function feelingsOf(data: Record<string, unknown> | undefined) {
  const feelings: Record<string, number> = {};
  for (const [key, value] of Object.entries(data ?? {})) {
    if (
      typeof value === 'number' &&
      Number.isFinite(value) &&
      value >= 0 &&
      value <= 1 &&
      key !== 'stageIndex'
    )
      feelings[key] = Math.round(value * 1000) / 1000;
  }
  return feelings;
}

// -- searching by situation ---------------------------------------------------------

export interface SituationQuery {
  /** `trust`, or `trust:low` / `trust:mid` / `trust:high`. */
  feeling?: string;
  stage?: string;
  landed?: string;
  /** A behaviour the counselor had just shown, e.g. MS-06.U1. */
  behaviour?: string;
  /** Words in the counselor line before. */
  text?: string;
}

/** Whether a situation matches every part of the query that is given. */
export function matchesSituation(
  situation: LineSituation | null | undefined,
  query: SituationQuery,
): boolean {
  const empty = !Object.values(query).some(Boolean);
  if (empty) return true;
  if (!situation) return false;
  if (query.feeling) {
    const [name, level] = query.feeling.toLowerCase().split(':');
    const value = situation.feelings[name];
    if (value === undefined) return false;
    if (level && band(value) !== level) return false;
  }
  if (
    query.stage &&
    situation.stage?.toLowerCase() !== query.stage.toLowerCase()
  )
    return false;
  if (query.landed && situation.landed !== query.landed) return false;
  if (
    query.behaviour &&
    !situation.behaviours.includes(query.behaviour.toUpperCase())
  )
    return false;
  if (
    query.text &&
    !(situation.before ?? '').toLowerCase().includes(query.text.toLowerCase())
  )
    return false;
  return true;
}

// -- golden lines ---------------------------------------------------------------------

export interface LineVerdicts {
  real: number;
  notReal: number;
}

/** A line rated real by someone and not real by nobody is a golden line. */
export const isGolden = (v: LineVerdicts) => v.real > 0 && v.notReal === 0;

/** What staff agree a line is: real, not_real, or null when they disagree or none rated it. */
export function staffVerdict(v: LineVerdicts): 'real' | 'not_real' | null {
  if (v.real > 0 && v.notReal === 0) return 'real';
  if (v.notReal > 0 && v.real === 0) return 'not_real';
  return null;
}

// -- agreement ---------------------------------------------------------------------------

export interface AgreementCell {
  /** Turns where staff and the other side both said yes, only staff, only the other, neither. */
  both: number;
  staffOnly: number;
  otherOnly: number;
  neither: number;
}

export interface AgreementRow extends AgreementCell {
  turns: number;
  /** Share of turns where they agree (yes and yes, or no and no). */
  agreement: number | null;
  /** Cohen's kappa: agreement beyond chance (1 perfect, 0 chance, below 0 worse). */
  kappa: number | null;
  /** Of the other side's yeses, how many staff also said. */
  precision: number | null;
  /** Of staff's yeses, how many the other side also said. */
  recall: number | null;
  tooFew: boolean;
}

const ratio = (a: number, b: number) =>
  b > 0 ? Math.round((a / b) * 1000) / 1000 : null;

export function agreementRow(
  cell: AgreementCell,
  tooFewBelow: number,
): AgreementRow {
  const turns = cell.both + cell.staffOnly + cell.otherOnly + cell.neither;
  const agree = cell.both + cell.neither;
  let kappa: number | null = null;
  if (turns > 0) {
    const po = agree / turns;
    const staffYes = (cell.both + cell.staffOnly) / turns;
    const otherYes = (cell.both + cell.otherOnly) / turns;
    const pe = staffYes * otherYes + (1 - staffYes) * (1 - otherYes);
    kappa =
      pe >= 1
        ? po >= 1
          ? 1
          : 0
        : Math.round(((po - pe) / (1 - pe)) * 1000) / 1000;
  }
  return {
    ...cell,
    turns,
    agreement: ratio(agree, turns),
    kappa,
    precision: ratio(cell.both, cell.both + cell.otherOnly),
    recall: ratio(cell.both, cell.both + cell.staffOnly),
    tooFew: cell.both + cell.staffOnly + cell.otherOnly < tooFewBelow,
  };
}

/**
 * Agreement per behaviour between staff labels and the observer's, over
 * labelled turns. Each staff labelling of a turn is one item: any staff
 * member's labels count equally. Only behaviours someone said are rows.
 */
export function behaviourAgreement(
  items: Array<{ staff: string[]; observer: string[] }>,
  tooFewBelow: number = WISDOM_LIMITS.GOLD_TOO_FEW,
): { turns: number; behaviours: Record<string, AgreementRow> } {
  const ids = new Set<string>();
  for (const item of items) {
    item.staff.forEach((id) => ids.add(id));
    item.observer.forEach((id) => ids.add(id));
  }
  const behaviours: Record<string, AgreementRow> = {};
  for (const id of [...ids].sort()) {
    const cell: AgreementCell = {
      both: 0,
      staffOnly: 0,
      otherOnly: 0,
      neither: 0,
    };
    for (const item of items) {
      const s = item.staff.includes(id);
      const o = item.observer.includes(id);
      if (s && o) cell.both += 1;
      else if (s) cell.staffOnly += 1;
      else if (o) cell.otherOnly += 1;
      else cell.neither += 1;
    }
    behaviours[id] = agreementRow(cell, tooFewBelow);
  }
  return { turns: items.length, behaviours };
}

/**
 * How well a judge's real/not-real verdicts agree with staff on the lines
 * staff agree about. "Not real" is the yes. Uncalibrated until
 * CALIBRATION_MIN lines are compared.
 */
export function judgeCalibration(
  pairs: Array<{ staff: 'real' | 'not_real'; judge: 'real' | 'not_real' }>,
  minimum: number = WISDOM_LIMITS.CALIBRATION_MIN,
) {
  const cell: AgreementCell = {
    both: 0,
    staffOnly: 0,
    otherOnly: 0,
    neither: 0,
  };
  for (const pair of pairs) {
    const s = pair.staff === 'not_real';
    const j = pair.judge === 'not_real';
    if (s && j) cell.both += 1;
    else if (s) cell.staffOnly += 1;
    else if (j) cell.otherOnly += 1;
    else cell.neither += 1;
  }
  const row = agreementRow(cell, 0);
  return {
    status: pairs.length >= minimum ? 'calibrated' : 'uncalibrated',
    lines: pairs.length,
    needed: minimum,
    agreement: row.agreement,
    kappa: row.kappa,
    /** Of the lines staff called not real, the share the judge caught. */
    catchesNotReal: row.recall,
    /** Of the lines the judge called not real, the share staff agree with. */
    notRealPrecision: row.precision,
    counts: cell,
  };
}

// -- the evidence ledger --------------------------------------------------------------

export interface EvidenceFact {
  supports: boolean;
  observedAt: Date;
}

/**
 * A lesson's confidence from its evidence: supporting and counter-evidence
 * counted equally, with one of each assumed (so one supporting run is 0.67,
 * not 1). Null without any evidence.
 */
export function confidence(evidence: EvidenceFact[]): number | null {
  if (!evidence.length) return null;
  const supports = evidence.filter((e) => e.supports).length;
  const against = evidence.length - supports;
  return Math.round(((supports + 1) / (supports + against + 2)) * 100) / 100;
}

/**
 * Why a lesson needs re-checking, or null: it has no evidence, its evidence
 * is contradicted (as much against as for), or its newest supporting evidence
 * is older than RECHECK_AFTER_DAYS.
 */
export function recheckReason(
  evidence: EvidenceFact[],
  now: Date = new Date(),
  afterDays: number = WISDOM_LIMITS.RECHECK_AFTER_DAYS,
): string | null {
  if (!evidence.length) return 'no evidence recorded';
  const supporting = evidence.filter((e) => e.supports);
  const against = evidence.length - supporting.length;
  if (against > 0 && against >= supporting.length)
    return `contradicted: ${against} against, ${supporting.length} for`;
  const newest = Math.max(...supporting.map((e) => e.observedAt.getTime()));
  const ageDays = (now.getTime() - newest) / 86_400_000;
  if (ageDays > afterDays)
    return `newest supporting evidence is ${Math.floor(ageDays)} days old`;
  return null;
}

// -- recurring failures become shared cases --------------------------------------------

export interface FailureFact {
  ref: string;
  kind: FailureKind;
  roleplayCode: string | null;
  /** The ingredient codes the roleplay pinned then (`ING-005`, no version). */
  ingredients: string[];
}

export interface SharedCaseProposal {
  ingredient: string;
  kind: FailureKind;
  failures: number;
  roleplays: string[];
  refs: string[];
  /** The name a shared case for it takes in the repo. */
  suggestedId: string;
}

/**
 * A failure kind that recurs (RECUR_MIN_FAILURES or more times, across
 * RECUR_MIN_ROLEPLAYS or more roleplays that pin the same ingredient) proposes
 * a shared test case for that ingredient, one instance per roleplay pinning
 * it. Ingredients pinned by fewer roleplays come first: the narrower the
 * ingredient, the likelier it is the cause.
 */
export function sharedCaseProposals(
  failures: FailureFact[],
  pinnedBy: Map<string, number> = new Map(),
  minFailures: number = WISDOM_LIMITS.RECUR_MIN_FAILURES,
  minRoleplays: number = WISDOM_LIMITS.RECUR_MIN_ROLEPLAYS,
): SharedCaseProposal[] {
  const groups = new Map<string, FailureFact[]>();
  for (const failure of failures) {
    if (failure.kind === 'not_a_failure' || !failure.roleplayCode) continue;
    for (const ingredient of new Set(failure.ingredients)) {
      const key = `${ingredient}|${failure.kind}`;
      groups.set(key, [...(groups.get(key) ?? []), failure]);
    }
  }
  const proposals: SharedCaseProposal[] = [];
  for (const [key, group] of groups) {
    const roleplays = [
      ...new Set(group.map((f) => f.roleplayCode as string)),
    ].sort();
    if (group.length < minFailures || roleplays.length < minRoleplays) continue;
    const [ingredient, kind] = key.split('|') as [string, FailureKind];
    proposals.push({
      ingredient,
      kind,
      failures: group.length,
      roleplays,
      refs: group.map((f) => f.ref).slice(0, 20),
      suggestedId: `${ingredient}-S-${kind}`,
    });
  }
  return proposals.sort(
    (a, b) =>
      (pinnedBy.get(a.ingredient) ?? 99) - (pinnedBy.get(b.ingredient) ?? 99) ||
      b.failures - a.failures ||
      a.ingredient.localeCompare(b.ingredient),
  );
}

/** `ING-005@1.0.0` → `ING-005`; anything else dropped. */
export function ingredientCodes(pins: unknown): string[] {
  if (!Array.isArray(pins)) return [];
  const codes = new Set<string>();
  for (const pin of pins) {
    const match = /^(ING-\d{3})(?:@|$)/.exec(String(pin ?? ''));
    if (match) codes.add(match[1]);
  }
  return [...codes].sort();
}

// -- tags for retrieval ----------------------------------------------------------------

export interface WisdomTags {
  roleplays: string[];
  ingredients: string[];
  skills: string[];
  feelings: string[];
  failureKinds: string[];
}

const CODE_IN_TEXT = {
  roleplays: /\bLAB-\d{3}\b/g,
  ingredients: /\bING-\d{3}\b/g,
  skills: /\bMS-\d{2}\b/g,
};

/**
 * Tags for a ledger entry: the codes its text names, plus what the writer
 * gave. Retrieval matches on these, so a lesson about ING-005 comes back for
 * a builder working with ING-005.
 */
export function tagsFor(
  text: string,
  given: Partial<WisdomTags> = {},
): WisdomTags {
  const pick = (pattern: RegExp) => [...new Set(text.match(pattern) ?? [])];
  const merge = (a: string[], b: unknown) =>
    [
      ...new Set([
        ...a,
        ...(Array.isArray(b)
          ? b.map((x) => String(x).trim()).filter(Boolean)
          : []),
      ]),
    ]
      .map((x) => x.slice(0, 40))
      .sort()
      .slice(0, 40);
  return {
    roleplays: merge(pick(CODE_IN_TEXT.roleplays), given.roleplays),
    ingredients: merge(pick(CODE_IN_TEXT.ingredients), given.ingredients),
    skills: merge(pick(CODE_IN_TEXT.skills), given.skills),
    feelings: merge([], given.feelings).map((x) => x.toLowerCase()),
    failureKinds: merge(
      [],
      (given.failureKinds ?? []).filter((k) => isFailureKind(k)),
    ),
  };
}

export interface TagQuery {
  roleplay?: string;
  ingredient?: string;
  skill?: string;
  feeling?: string;
  failureKind?: string;
  text?: string;
}

/**
 * How well an entry matches a builder's situation: one point per tag that
 * matches, and words of `text` found in it. Zero means it does not match a
 * query that asked for something.
 */
export function relevance(
  tags: WisdomTags,
  body: string,
  query: TagQuery,
): number {
  let score = 0;
  let asked = 0;
  const has = (list: string[], value?: string) => {
    if (!value) return;
    asked += 1;
    const v = value.toUpperCase();
    // A skill query (MS-02) also matches its behaviours' skill tag.
    if (
      list.some(
        (x) => x.toUpperCase() === v || v.startsWith(`${x.toUpperCase()}.`),
      )
    )
      score += 2;
  };
  has(tags.roleplays, query.roleplay);
  has(tags.ingredients, query.ingredient);
  has(tags.skills, query.skill);
  has(tags.feelings, query.feeling);
  has(tags.failureKinds, query.failureKind);
  if (query.text) {
    asked += 1;
    const words = query.text
      .toLowerCase()
      .split(/\W+/)
      .filter((w) => w.length > 2);
    const haystack = body.toLowerCase();
    score += words.filter((w) => haystack.includes(w)).length;
  }
  return asked === 0 ? 1 : score;
}
