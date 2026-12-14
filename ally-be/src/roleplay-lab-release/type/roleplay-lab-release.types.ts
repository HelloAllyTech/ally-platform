import type { ReleaseGate } from '../service/release-gate';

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
