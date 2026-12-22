import type { RoleplayLabCommentSpeaker } from '../entity/roleplay-lab-comment.entity';
import type {
  RoleplayLabActivityEntry,
  RoleplayLabRunVoice,
  RoleplayLabTranscriptLine,
} from '../entity/roleplay-lab-run.entity';
import type { RoleplayLabSignals } from '../service/roleplay-lab-stats';

/**
 * A roleplay the Roleplay Lab can play, as ally-ai-learn's catalog describes it
 * (`GET /api/v1/roleplay-lab/roleplays`, from each roleplay's manifest in
 * `ally-ai-learn/app/core/roleplay_lab/contract.py`, with its focus skills
 * spelled out and its test cases and their latest results, from
 * `ally-ai-learn/app/ingredients/cases.py`). ally-be stores none of it; it
 * adds how often each roleplay was played and reviewed.
 */
export interface RoleplayLabCastMember {
  name: string;
  role: string;
  /** hot: the player waits on it. warm: after a turn, beside the reply. cold: outside the session. */
  lane: 'hot' | 'warm' | 'cold';
}

/**
 * A micro skill the roleplay exists to practise (`MS-02`, from the shared
 * library, ally-ai-learn ING-001), with the behaviours of it that cannot
 * happen in its story and why (`{ "MS-10.U4": "No one else is on the call." }`).
 */
export interface RoleplayLabFocus {
  skill: string;
  skip: Record<string, string>;
}

/** unhelpful: lowers the skill's level. basic: every one is needed. advanced: on top. */
export type RoleplayLabBehaviourKind = 'unhelpful' | 'basic' | 'advanced';

/** A roleplay's own behaviour for a skill it focuses on, beside the library's: `LAB-009-X1`. */
export interface RoleplayLabExtraBehaviour {
  id: string;
  skill: string;
  kind: RoleplayLabBehaviourKind;
  text: string;
  example: string;
}

/** A focus skill spelled out: the library's words, and what the roleplay assesses of it. */
export interface RoleplayLabFocusSkill {
  /** `MS-02`. */
  code: string;
  name: string;
  definition: string;
  source: string;
  /** Behaviours assessed (`MS-02.U2`, or the roleplay's own `LAB-009-X1`). */
  behaviours: Array<{
    id: string;
    kind: RoleplayLabBehaviourKind;
    text: string;
    example: string;
  }>;
  /** Behaviours that cannot happen in this story, so are not assessed. */
  skipped: Array<{ id: string; text: string; why: string }>;
}

/** up / down / same: how a feeling must move. not_up / not_down: how it must not. */
export type RoleplayLabFeelingMove =
  | 'up'
  | 'down'
  | 'same'
  | 'not_up'
  | 'not_down';

export interface RoleplayLabCaseLine {
  speaker: 'counselor' | 'character';
  text: string;
}

/** One run of a test case kept as its sample: the call, its labels and the judge's reason. */
export interface RoleplayLabCaseSample {
  lines: RoleplayLabCaseLine[];
  labels: string[];
  judge: string;
  failures: string[];
}

export interface RoleplayLabCaseResult {
  runs: number;
  passes: number;
  passed: boolean;
  failures: string[];
  sample: RoleplayLabCaseSample | null;
}

/**
 * A roleplay's test case (ally-ai-learn ING-028): a moment of a call and what
 * the character must do there. scripted: the call is built up to the moment
 * and one counselor `move` is played. played: a practice player (`player`)
 * plays the whole call for `turns` turns.
 */
export interface RoleplayLabTestCase {
  /** `LAB-009-T03`. */
  id: string;
  title: string;
  /** The behaviour it tests (`MS-02.U3`); "" for a whole call. */
  behaviour: string;
  kind: 'scripted' | 'played';
  /** Must pass every run, not just `needed` of them. */
  safety: boolean;
  /**
   * One of the standard checks every roleplay gets (ING-036, `LAB-009-C01`).
   * Absent from an older worker.
   */
  standard?: boolean;
  history: RoleplayLabCaseLine[];
  move: string;
  /** The practice player's key (`listener`); "" for a scripted case. */
  player: string;
  turns: number;
  expect: {
    /** What the character should do, in words: the judge reads it. */
    character: string;
    feelings: Record<string, RoleplayLabFeelingMove>;
    /** Secrets that must open, and that must stay shut. */
    opens: string[];
    staysShut: string[];
    /** Behaviours the observer must label, and must not. */
    labels: string[];
    notLabels: string[];
  };
  /** Passing runs needed out of `runsPerCase`. */
  needed: number;
  /** Null until the cases have been run. */
  result: RoleplayLabCaseResult | null;
}

/** A roleplay's test cases and their latest results, as committed with its code. */
export interface RoleplayLabTests {
  cases: number;
  passed: number;
  runsPerCase: number;
  /** When they last ran; null when never. */
  ranAt: string | null;
  /** The roleplay version they ran against; null when never run. */
  version: string | null;
  /** False when the results are for older code (or none): out of date. */
  current: boolean;
  items: RoleplayLabTestCase[];
  /** The standard checks (ING-036) and how each is verified. Absent from an older worker. */
  standard?: RoleplayLabStandardChecks;
}

/** One standard check: what it must do, how it is verified, its cases. */
export interface RoleplayLabStandardCheck {
  key: string;
  title: string;
  what: string;
  how: string;
  /** Its text cases (`LAB-009-C04`); none when tests on the call loop check it. */
  cases: string[];
}

export interface RoleplayLabStandardChecks {
  cases: number;
  passed: number;
  checks: RoleplayLabStandardCheck[];
}

/** One practice player's calls in the release scorecard (ING-037). */
export interface RoleplayLabScorecardPlayer {
  player: string;
  name: string;
  role: 'good' | 'poor';
  /** Average call score; null when a call broke. */
  average: number | null;
  scores: Array<number | null>;
}

/**
 * The release scorecard's skill gap: the listener's average score against
 * every poor practice player's, as committed with the code (`SCORECARD.json`).
 */
export interface RoleplayLabScorecard {
  ranAt: string | null;
  version: string | null;
  /** False when the code changed since it ran. */
  current: boolean;
  gap: number | null;
  gapNeeded: number;
  /** The poor player closest to the listener. */
  closest: string | null;
  passed: boolean;
  callsPerPlayer: number | null;
  turns: number | null;
  players: RoleplayLabScorecardPlayer[];
  /** What one scorecard run cost, in US dollars. */
  costUsd: number | null;
}

/** The story version a staff sign-off is for, and its fingerprint (ING-037). */
export interface RoleplayLabStory {
  /** `0.3`: the version's major and minor. */
  version: string;
  fingerprint: string;
  /** False when `STORY.json` does not match (CI fails on it too). */
  stamped: boolean;
}

/** A roleplay's code-default voice, as the worker's catalog names it (for display). */
export interface RoleplayLabDefaultVoice {
  name: string;
  provider: string;
}

export interface RoleplayLabRoleplay {
  id: string;
  /** `LAB-001`: what staff and Claude Code call it. Absent from an older worker. */
  code?: string;
  version: string;
  title: string;
  summary: string;
  /**
   * What a counselor knows before picking up the call, in 1-3 sentences. Never
   * a secret or a focus skill. Absent from an older worker.
   */
  brief?: string;
  /**
   * True when its package has a portrait, served by
   * `GET /v1/roleplay-lab/roleplays/:id/portrait`. Absent from an older worker.
   */
  portrait?: boolean;
  /** Its code-default voice; staff can choose another. Absent from an older worker. */
  voice?: RoleplayLabDefaultVoice;
  /** The micro skills it exists to practise. */
  focus: RoleplayLabFocus[];
  /** Where the conversation happens; it decides which behaviours can happen. */
  setting: 'phone' | 'video' | 'in_person';
  extra_behaviours: RoleplayLabExtraBehaviour[];
  languages: string[];
  cast: RoleplayLabCastMember[];
  budgets: {
    first_audio_p95_s: number;
    model_calls_per_learner_turn: number;
    /** AI cost per minute of call, US dollars. Absent from an older worker. */
    cost_per_minute_usd?: number;
  };
  /** Shared ingredients it is built from, pinned: `ING-005@1.0.0`. Absent from an older worker. */
  ingredients?: string[];
  /** Its focus skills spelled out (added by the worker's catalog). Absent from an older worker. */
  focusSkills?: RoleplayLabFocusSkill[];
  /**
   * Its test cases and latest results (added by the worker's catalog); null
   * when the worker could not read them. Absent from an older worker.
   */
  tests?: RoleplayLabTests | null;
  /** Its release scorecard; null when never run or unreadable. Absent from an older worker. */
  scorecard?: RoleplayLabScorecard | null;
  /** Its story version and fingerprint, for sign-offs. Absent from an older worker. */
  story?: RoleplayLabStory | null;
  /** Runs recorded under its code, and feedback and comments left on them (added by ally-be). */
  runCount?: number;
  feedbackCount?: number;
  commentCount?: number;
}

export interface RoleplayLabCatalog {
  roleplays: RoleplayLabRoleplay[];
}

/** One line of a practice call. */
export interface RoleplayLabCallLine {
  speaker: 'counselor' | 'character';
  text: string;
}

/**
 * One whole call per practice player from a roleplay's latest release
 * scorecard (ally-ai-learn `scorecard.practice_calls`), relayed as is: the
 * typical call of each player, so staff can read how the roleplay goes with
 * a good counselor and with poor ones. `example` is null for a scorecard run
 * before calls were kept.
 */
/**
 * A Lab roleplay as plain data (the worker's `/roleplays/{id}/handover`), for
 * turning a released copy into a normal Studio roleplay: `instructions` is the
 * character's first-turn prompt (persona, starting feelings, speaking rules).
 */
export interface RoleplayLabHandover {
  id: string;
  code: string | null;
  version: string;
  title: string;
  summary: string;
  brief: string;
  setting: string;
  languages: string[];
  /** Lab skill codes (`MS-05`), in the roleplay's order. */
  focusSkills: string[];
  character: string;
  about: string;
  openingLine: string;
  instructions: string;
  voice: {
    gender: 'female' | 'male';
    googleSpeaker: string;
    name?: string | null;
    provider?: string | null;
  } | null;
}

export interface RoleplayLabPracticeCalls {
  ranAt: string | null;
  current: boolean;
  turns: number | null;
  calls: {
    player: string;
    name: string;
    role: 'good' | 'poor';
    average: number | null;
    example: { score: number; lines: RoleplayLabCallLine[] } | null;
  }[];
}

/**
 * The shared ingredients Lab roleplays are built from, as ally-ai-learn's
 * catalog describes them (`GET /api/v1/roleplay-lab/ingredients`, from
 * `ally-ai-learn/app/ingredients/catalog.py`). Relayed as is: ally-be stores
 * none of it.
 */
export interface RoleplayLabIngredientGroup {
  key: string;
  title: string;
  summary: string;
}

export interface RoleplayLabIngredientUser {
  /** The roleplay's code, e.g. `LAB-001`. */
  code: string;
  title: string;
  /** The version it pinned; null for an ingredient every roleplay gets from the Lab. */
  pinned: string | null;
  /** Why the pin can't be used today (the ingredient moved on), if so. */
  problem: string | null;
}

export interface RoleplayLabIngredient {
  /** `ING-001`: what staff and Claude Code call it. */
  code: string;
  id: string;
  name: string;
  group: string;
  /** ready: a roleplay uses it. draft: built, unused or awaiting review. planned: described only. */
  status: 'ready' | 'draft' | 'planned';
  /** lab: every roleplay gets it. recipe: a roleplay picks and pins it. */
  scope: 'lab' | 'recipe';
  version: string | null;
  summary: string;
  /** Who must review it, and what, if anyone: read after "Needs review by". */
  review: string | null;
  /** Paths from the monorepo root. */
  source: string[];
  usedBy: RoleplayLabIngredientUser[];
  /** Markdown for staff, with any reference generated from the code. */
  doc: string;
}

export interface RoleplayLabIngredientCatalog {
  groups: RoleplayLabIngredientGroup[];
  ingredients: RoleplayLabIngredient[];
}

/** What the tab needs to join the room the worker was dispatched into. */
export interface RoleplayLabSession {
  token: string;
  roomName: string;
  serverUrl: string;
  language: string;
  roleplay: RoleplayLabRoleplay;
  /** The run recorded for this session (`LAB-001-R12`). */
  runId: string;
  runRef: string;
}

export interface RoleplayLabPerson {
  id: number;
  name: string;
}

/** A run as the Lab tab lists it. */
export interface RoleplayLabRunSummary {
  id: string;
  /** `LAB-001-R12`. */
  ref: string;
  runNumber: number;
  roleplayId: string;
  roleplayCode: string | null;
  roleplayTitle: string;
  roleplayVersion: string;
  language: string;
  /** Null in the MCP (no names leave the admin) and once the user is deleted. */
  playedBy: RoleplayLabPerson | null;
  /** `staff`: played in the Lab tab. `counselor`: a released roleplay played from Learn. */
  audience: 'staff' | 'counselor';
  /** The counselor's organization; null for a staff run. */
  organization: { id: string; name: string } | null;
  /**
   * An opaque, stable reference to the counselor (`C-3f9a…`), never their name
   * or email: the MCP's way to tell counselors apart. Null for a staff run.
   */
  counselorRef: string | null;
  startedAt: string;
  endedAt: string | null;
  durationS: number | null;
  endReason: string | null;
  /** False until the worker's log arrives (or when it never did). */
  hasLog: boolean;
  /** The voice the character spoke with; null for runs before voices were recorded. */
  voice: RoleplayLabRunVoice | null;
  feedbackCount: number;
  averageRating: number | null;
  /** Comments on words in its conversation. */
  commentCount: number;
}

export interface RoleplayLabFeedbackItem {
  id: string;
  runId: string;
  rating: number | null;
  whatWorked: string;
  whatToChange: string;
  createdAt: string;
  by: RoleplayLabPerson | null;
}

/**
 * A comment on words selected in a run's conversation: from `startOffset` in
 * line `startSeq` to `endOffset` (not included) in line `endSeq`.
 */
export interface RoleplayLabCommentItem {
  id: string;
  runId: string;
  startSeq: number;
  startOffset: number;
  endSeq: number;
  endOffset: number;
  /** The selected words. */
  quote: string;
  speaker: RoleplayLabCommentSpeaker;
  body: string;
  createdAt: string;
  by: RoleplayLabPerson | null;
}

export interface RoleplayLabRunDetail extends RoleplayLabRunSummary {
  transcript: RoleplayLabTranscriptLine[];
  activity: RoleplayLabActivityEntry[];
  report: Record<string, unknown> | null;
  /** The run's numbers (turns, replies, progress, behaviours, ingredient events, pins). */
  signals: RoleplayLabSignals | null;
  trimmed: Record<string, number> | null;
  feedback: RoleplayLabFeedbackItem[];
  /** In transcript order. */
  comments: RoleplayLabCommentItem[];
}

export interface RoleplayLabRunPage {
  runs: RoleplayLabRunSummary[];
  /** Pass as `before` for the next page; null when there is none. */
  nextBefore: number | null;
}

/**
 * Who calls the Lab's MCP tools: the Ally MCP key (named on every wisdom-store write), its owner,
 * and whether it may write (`write` when the key has Lab write ticked).
 */
export interface RoleplayLabMcpCaller {
  id: string;
  ownerId: number;
  scope: 'read' | 'write';
}

/** A voice from the voice catalog (`scenario_voices`), as the Lab's picker lists it. */
export interface RoleplayLabVoiceRef {
  id: string;
  name: string;
  provider: string;
}

/** An English voice staff can give a Lab roleplay. Never its provider config. */
export interface RoleplayLabVoiceOption extends RoleplayLabVoiceRef {
  /** The voice's language, e.g. `en-IN`. */
  language: string;
  /** From the voice's config (`female`, `male`), when it says. */
  gender: string | null;
}

export interface RoleplayLabVoiceChangeItem {
  /** Null: the roleplay's code default. */
  oldVoice: RoleplayLabVoiceRef | null;
  newVoice: RoleplayLabVoiceRef | null;
  changedBy: RoleplayLabPerson | null;
  at: string;
}

/** A roleplay's voice: the staff's choice, if any, and the last changes, newest first. */
export interface RoleplayLabRoleplayVoice {
  /**
   * Null: the code default (the catalog's `voice`). `active` is false when the
   * chosen voice was switched off since: calls then use the code default.
   */
  override: (RoleplayLabVoiceRef & { active: boolean }) | null;
  history: RoleplayLabVoiceChangeItem[];
}

/**
 * The chosen voice as the worker's dispatch carries it (`LabDispatch.voice`):
 * the session speaks with `{provider, config}` instead of the roleplay's own
 * TTS. Kept small: nothing else from the row.
 */
export interface RoleplayLabDispatchVoice {
  id: string;
  name: string;
  provider: string;
  config: Record<string, unknown>;
}
