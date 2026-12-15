import { ApiEndpoints, HttpMethod, TAG_TYPES } from "@constants";

import { baseAPI } from "./baseApi";

/**
 * Releasing Roleplay Lab roleplays to organizations and counselors (ally-be
 * `src/roleplay-lab-release`; staff only: the `roleplay_lab` toggle, plus the scenario-tenant
 * permission to change anything). A released roleplay shows in Learn → Simulations as a
 * Simulation marked as a Lab roleplay. Sending one needs every test case passing on the current
 * code; it arrives in an organization hidden, until staff pick its groups or everyone.
 */

/** Why a roleplay can or cannot be sent now (ally-be `release-gate.ts`). */
export interface RoleplayLabReleaseGate {
  ok: boolean;
  state: "ok" | "missing" | "no_tests" | "not_run" | "stale" | "failing";
  message: string;
  passed: number;
  cases: number;
  blocking: string[];
  failingSafety: string[];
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
  status: "released" | "withdrawn";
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
}

export interface RoleplayLabOrgReleaseItem {
  scenarioId: number;
  roleplayId: string;
  code: string | null;
  title: string;
  status: "released" | "withdrawn";
  allTenants: boolean;
  offered: boolean;
  audience: RoleplayLabAudience | null;
  playState: RoleplayLabPlayState;
}

export type RoleplayLabReleaseAction =
  | "released"
  | "withdrawn"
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
} = roleplayLabReleasesApi;
