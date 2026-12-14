import type { RoleplayLabCommentSpeaker } from '../entity/roleplay-lab-comment.entity';
import type {
  RoleplayLabActivityEntry,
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
}

export interface RoleplayLabRoleplay {
  id: string;
  /** `LAB-001`: what staff and Claude Code call it. Absent from an older worker. */
  code?: string;
  version: string;
  title: string;
  summary: string;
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
  /** Runs recorded under its code, and feedback and comments left on them (added by ally-be). */
  runCount?: number;
  feedbackCount?: number;
  commentCount?: number;
}

export interface RoleplayLabCatalog {
  roleplays: RoleplayLabRoleplay[];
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

export interface RoleplayLabAgentKeyRow {
  id: string;
  label: string;
  keyPrefix: string;
  lastUsedAt: string | null;
  revokedAt: string | null;
  createdAt: string;
  /** Whose key it is; a key stops working when its owner loses the Lab toggle. */
  owner: RoleplayLabPerson | null;
}
