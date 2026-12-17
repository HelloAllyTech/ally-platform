import type {
  RoleplayLabScorecard,
  RoleplayLabStandardCheck,
  RoleplayLabStory,
} from 'src/roleplay-lab/type/roleplay-lab.types';
import type { LabBudgetCheck } from '../service/lab-budgets';
import type { ReleaseGate } from '../service/release-gate';

/** A staff sign-off as the Lab shows it. */
export interface LabSignoffView {
  id: string;
  version: string;
  storyVersion: string;
  note: string | null;
  by: { id: number; name: string } | null;
  createdAt: string;
}

/** One standard check with whether it passes now. */
export interface LabStandardCheckView extends RoleplayLabStandardCheck {
  /** True/false from its cases; null when tests on the call loop check it. */
  passed: boolean | null;
}

/**
 * Everything the release gate checks for one roleplay, for the Lab's
 * scorecard (staff only, never sent to counselors).
 */
export interface LabReleaseScorecard {
  tests: {
    passed: number;
    cases: number;
    current: boolean;
    ranAt: string | null;
    failingSafety: string[];
  };
  standard: {
    passed: number;
    cases: number;
    checks: LabStandardCheckView[];
  } | null;
  skillGap: RoleplayLabScorecard | null;
  budgets: LabBudgetCheck | null;
  /** The budgets the roleplay promises (from its manifest). */
  budgetLimits: {
    firstAudioP95S: number | null;
    modelCallsPerLearnerTurn: number | null;
    costPerMinuteUsd: number | null;
  };
  story: RoleplayLabStory | null;
  signoff: {
    /** The sign-off that holds for the current story version, if any. */
    current: LabSignoffView | null;
    /** The newest sign-off of any version, for context. */
    latest: LabSignoffView | null;
    /** Whether staff may sign now: every automated check passes and none holds. */
    canSign: boolean;
    /** Why not, in plain words, when they can't. */
    why: string | null;
  };
}

/** What a counselor may know of a Lab roleplay's focus skill. */
export interface LabFocusSkillBrief {
  code: string;
  name: string;
  definition: string;
}

/**
 * A Lab roleplay as ally-be keeps it between catalog reads: only what the
 * release controls and counselors need. Never the persona, cast, cases or
 * their samples.
 */
export interface LabRoleplayDigest {
  id: string;
  code: string | null;
  version: string;
  title: string;
  summary: string;
  setting: string;
  focusSkills: LabFocusSkillBrief[];
  gate: ReleaseGate;
  /** What the gate checked, for the Lab's scorecard (staff only). */
  scorecard?: LabReleaseScorecard;
  /** Whether the worker has a portrait for it. */
  portrait: boolean;
  /** Its code-default voice, for the run record (staff only, never sent to counselors). */
  voice: { name?: string; provider?: string } | null;
  /** The languages it speaks; a chosen catalog voice applies to English only. */
  languages: string[];
}

/**
 * `available`: it can be started. `updating`: its test cases are stale or
 * failing for the code now deployed, so new plays pause until it is fixed (the
 * entry stays listed so Courses don't break). `unavailable`: the worker could
 * not be read; starting will say so.
 */
export type LabPlayState = 'available' | 'updating' | 'unavailable';

/** Added to a Lab roleplay's entry in `GET /v2/learn/scenarios`. */
export interface LabRoleplayListInfo {
  code: string | null;
  playState: LabPlayState;
  focusSkills: LabFocusSkillBrief[];
}
