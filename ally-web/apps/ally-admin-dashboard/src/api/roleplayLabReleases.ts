import { ApiEndpoints, HttpMethod, TAG_TYPES } from "@constants";

import { baseAPI } from "./baseApi";

/**
 * Releasing Roleplay Lab roleplays to organizations and counselors (ally-be
 * `src/roleplay-lab-release`; staff only: the `roleplay_lab` toggle, plus the scenario-tenant
 * permission to change anything). A released roleplay shows in Learn → Simulations as a
 * Simulation marked as a Lab roleplay. Sending one needs its release scorecard to pass: every test
 * case and standard check on the current code, the skill gap, its budgets, and a staff sign-off on
 * its story version. It arrives in an organization hidden, until staff pick its groups or everyone.
 */

export type RoleplayLabReleaseGateState =
  | "ok"
  | "missing"
  | "no_tests"
  | "not_run"
  | "stale"
  | "failing"
  | "standard_failing"
  | "no_scorecard"
  | "gap_too_small"
  | "over_budget"
  | "unsigned";

/** Why a roleplay can or cannot be sent now (ally-be `release-gate.ts`). */
export interface RoleplayLabReleaseGate {
  ok: boolean;
  state: RoleplayLabReleaseGateState;
  message: string;
  passed: number;
  cases: number;
  blocking: string[];
  failingSafety: string[];
  /** Things to know that do not block (too few calls to measure budgets). */
  warnings?: string[];
}

/** What the Lab built for a released roleplay (ally-be `RoleplayLabConvertService.details`). */
export interface LabRoleplayStudioDetails {
  scenarioId: number;
  roleplayId: string;
  code: string | null;
  version: string;
  status: "released" | "withdrawn" | "converted";
  title: string;
  summary: string;
  /** What the learner knows before the call. */
  brief: string;
  setting: string;
  character: string;
  about: string;
  openingLine: string;
  languages: string[];
  /** Each Lab skill and the library competency it becomes on conversion (null: none). */
  focusSkills: { code: string; competency: string | null }[];
  voice: { gender: "female" | "male"; googleSpeaker: string; name?: string | null } | null;
}

/** A staff sign-off on one story version. */
export interface RoleplayLabSignoff {
  id: string;
  version: string;
  storyVersion: string;
  note: string | null;
  by: { id: number; name: string } | null;
  createdAt: string;
}

export interface RoleplayLabBudgetLine {
  measured: number | null;
  limit: number | null;
  over: boolean;
}

/** One standard check (ING-036): how it is verified, and whether it passes (null: call-loop tests). */
export interface RoleplayLabStandardCheck {
  key: string;
  title: string;
  what: string;
  how: string;
  cases: string[];
  passed: boolean | null;
}

/** Everything the release gate checks for one roleplay (ally-be `release-scorecard.ts`). */
export interface RoleplayLabReleaseScorecard {
  tests: {
    passed: number;
    cases: number;
    current: boolean;
    ranAt: string | null;
    failingSafety: string[];
  };
  standard: { passed: number; cases: number; checks: RoleplayLabStandardCheck[] } | null;
  skillGap: {
    ranAt: string | null;
    version: string | null;
    current: boolean;
    gap: number | null;
    gapNeeded: number;
    closest: string | null;
    passed: boolean;
    callsPerPlayer: number | null;
    turns: number | null;
    players: {
      player: string;
      name: string;
      role: "good" | "poor";
      average: number | null;
      scores: (number | null)[];
    }[];
    costUsd: number | null;
  } | null;
  budgets: {
    calls: number;
    needed: number;
    measured: boolean;
    replies: RoleplayLabBudgetLine & { count: number; overCount: number };
    modelCallsPerTurn: RoleplayLabBudgetLine;
    costPerMinuteUsd: RoleplayLabBudgetLine;
    over: string[];
  } | null;
  budgetLimits: {
    firstAudioP95S: number | null;
    modelCallsPerLearnerTurn: number | null;
    costPerMinuteUsd: number | null;
  };
  story: { version: string; fingerprint: string; stamped: boolean } | null;
  signoff: {
    current: RoleplayLabSignoff | null;
    latest: RoleplayLabSignoff | null;
    canSign: boolean;
    why: string | null;
  };
}

/** For counselors: available, paused while it is being updated, or the worker can't be read. */
export type RoleplayLabPlayState = "available" | "updating" | "unavailable";

/** Who in one organization sees it. hidden: sent there, but nobody sees it yet. */
export interface RoleplayLabAudience {
  kind: "hidden" | "everyone" | "groups";
  groups: { id: string; name: string }[];
}

export interface RoleplayLabReleaseOrganization {
  tenantId: string;
  name: string;
  audience: RoleplayLabAudience;
}

export interface RoleplayLabRelease {
  scenarioId: number;
  /** converted: turned into a normal Studio roleplay; the Lab no longer sends or changes it. */
  status: "released" | "withdrawn" | "converted";
  allTenants: boolean;
  releasedAt: string;
  withdrawnAt: string | null;
  organizations: RoleplayLabReleaseOrganization[];
  /** Counselors get a debrief after their call (on unless switched off). Absent from an older server. */
  debrief?: boolean;
}

export interface RoleplayLabReleaseItem {
  roleplayId: string;
  code: string | null;
  title: string;
  summary: string;
  version: string | null;
  gate: RoleplayLabReleaseGate;
  playState: RoleplayLabPlayState;
  release: RoleplayLabRelease | null;
  /** Null when the worker no longer has it. */
  scorecard?: RoleplayLabReleaseScorecard | null;
}

export interface RoleplayLabOrgReleaseItem {
  scenarioId: number;
  roleplayId: string;
  code: string | null;
  title: string;
  status: "released" | "withdrawn" | "converted";
  allTenants: boolean;
  offered: boolean;
  audience: RoleplayLabAudience | null;
  playState: RoleplayLabPlayState;
}

export type RoleplayLabReleaseAction =
  | "released"
  | "withdrawn"
  | "converted"
  | "organizations_changed"
  | "audience_changed"
  | "debrief_changed";

export interface RoleplayLabReleaseEvent {
  id: string;
  action: RoleplayLabReleaseAction;
  tenantId: string | null;
  organization: string | null;
  detail: Record<string, unknown>;
  by: { id: number; name: string } | null;
  createdAt: string;
}

export interface RoleplayLabOrganizationsInput {
  allTenants: boolean;
  tenantIds: string[];
}

export interface RoleplayLabAudienceInput {
  everyone: boolean;
  /** Group ids, plus "unassigned" for people in no group. */
  cohortIds: string[];
}

const roleplayLabReleasesApi = baseAPI.injectEndpoints({
  endpoints: builder => ({
    getRoleplayLabReleases: builder.query<{ roleplays: RoleplayLabReleaseItem[] }, void>({
      query: () => ({ url: ApiEndpoints.ROLEPLAY_LAB.RELEASES, method: HttpMethod.GET }),
      providesTags: [TAG_TYPES.ROLEPLAY_LAB_RELEASES],
    }),
    getRoleplayLabOrgReleases: builder.query<{ items: RoleplayLabOrgReleaseItem[] }, string>({
      query: tenantId => ({
        url: ApiEndpoints.ROLEPLAY_LAB.RELEASES_FOR_ORG(tenantId),
        method: HttpMethod.GET,
      }),
      providesTags: [TAG_TYPES.ROLEPLAY_LAB_RELEASES],
    }),
    getRoleplayLabReleaseHistory: builder.query<{ events: RoleplayLabReleaseEvent[] }, number>({
      query: scenarioId => ({
        url: ApiEndpoints.ROLEPLAY_LAB.RELEASE_HISTORY(scenarioId),
        method: HttpMethod.GET,
      }),
      providesTags: [TAG_TYPES.ROLEPLAY_LAB_RELEASES],
    }),
    releaseRoleplayLabRoleplay: builder.mutation<
      RoleplayLabRelease,
      RoleplayLabOrganizationsInput & { roleplayId: string; debrief?: boolean }
    >({
      query: body => ({ url: ApiEndpoints.ROLEPLAY_LAB.RELEASES, method: HttpMethod.POST, body }),
      invalidatesTags: [TAG_TYPES.ROLEPLAY_LAB_RELEASES, TAG_TYPES.SIMULATION],
    }),
    setRoleplayLabReleaseOrganizations: builder.mutation<
      RoleplayLabRelease,
      RoleplayLabOrganizationsInput & { scenarioId: number }
    >({
      query: ({ scenarioId, ...body }) => ({
        url: ApiEndpoints.ROLEPLAY_LAB.RELEASE_ORGANIZATIONS(scenarioId),
        method: HttpMethod.PUT,
        body,
      }),
      invalidatesTags: [TAG_TYPES.ROLEPLAY_LAB_RELEASES, TAG_TYPES.SIMULATION],
    }),
    setRoleplayLabReleaseAudience: builder.mutation<
      RoleplayLabAudience,
      RoleplayLabAudienceInput & { scenarioId: number; tenantId: string }
    >({
      query: ({ scenarioId, tenantId, ...body }) => ({
        url: ApiEndpoints.ROLEPLAY_LAB.RELEASE_AUDIENCE(scenarioId, tenantId),
        method: HttpMethod.PUT,
        body,
      }),
      invalidatesTags: [TAG_TYPES.ROLEPLAY_LAB_RELEASES],
    }),
    setRoleplayLabReleaseDebrief: builder.mutation<
      RoleplayLabRelease,
      { scenarioId: number; debrief: boolean }
    >({
      query: ({ scenarioId, debrief }) => ({
        url: ApiEndpoints.ROLEPLAY_LAB.RELEASE_DEBRIEF(scenarioId),
        method: HttpMethod.PUT,
        body: { debrief },
      }),
      invalidatesTags: [TAG_TYPES.ROLEPLAY_LAB_RELEASES],
    }),
    getLabRoleplayStudioDetails: builder.query<LabRoleplayStudioDetails, number>({
      query: scenarioId => ({
        url: ApiEndpoints.ROLEPLAY_LAB.STUDIO_DETAILS(scenarioId),
        method: HttpMethod.GET,
      }),
      providesTags: [TAG_TYPES.ROLEPLAY_LAB_RELEASES],
    }),
    convertLabRoleplay: builder.mutation<{ scenarioId: number }, number>({
      query: scenarioId => ({
        url: ApiEndpoints.ROLEPLAY_LAB.CONVERT(scenarioId),
        method: HttpMethod.POST,
      }),
      invalidatesTags: [TAG_TYPES.ROLEPLAY_LAB_RELEASES, TAG_TYPES.SIMULATION],
    }),
    getRoleplayLabSignoffs: builder.query<{ signoffs: RoleplayLabSignoff[] }, string>({
      query: roleplayId => ({
        url: ApiEndpoints.ROLEPLAY_LAB.RELEASE_SIGNOFF_HISTORY(roleplayId),
        method: HttpMethod.GET,
      }),
      providesTags: [TAG_TYPES.ROLEPLAY_LAB_RELEASES],
    }),
    signOffRoleplayLabRoleplay: builder.mutation<
      RoleplayLabSignoff,
      { roleplayId: string; version: string; note?: string }
    >({
      query: body => ({
        url: ApiEndpoints.ROLEPLAY_LAB.RELEASE_SIGNOFFS,
        method: HttpMethod.POST,
        body,
      }),
      invalidatesTags: [TAG_TYPES.ROLEPLAY_LAB_RELEASES, TAG_TYPES.SIMULATION],
    }),
    withdrawRoleplayLabRelease: builder.mutation<RoleplayLabRelease, number>({
      query: scenarioId => ({
        url: ApiEndpoints.ROLEPLAY_LAB.RELEASE_WITHDRAW(scenarioId),
        method: HttpMethod.POST,
      }),
      invalidatesTags: [TAG_TYPES.ROLEPLAY_LAB_RELEASES, TAG_TYPES.SIMULATION],
    }),
  }),
});

export const {
  useGetRoleplayLabReleasesQuery,
  useGetRoleplayLabOrgReleasesQuery,
  useGetRoleplayLabReleaseHistoryQuery,
  useReleaseRoleplayLabRoleplayMutation,
  useSetRoleplayLabReleaseOrganizationsMutation,
  useSetRoleplayLabReleaseAudienceMutation,
  useSetRoleplayLabReleaseDebriefMutation,
  useWithdrawRoleplayLabReleaseMutation,
  useGetRoleplayLabSignoffsQuery,
  useSignOffRoleplayLabRoleplayMutation,
  useGetLabRoleplayStudioDetailsQuery,
  useLazyGetLabRoleplayStudioDetailsQuery,
  useConvertLabRoleplayMutation,
} = roleplayLabReleasesApi;
