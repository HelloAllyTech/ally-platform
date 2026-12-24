import { ApiEndpoints, HttpMethod, TAG_TYPES } from "@constants";

import { baseAPI } from "./baseAPI";

/**
 * Released Roleplay Lab roleplays (ally-be `src/roleplay-lab-release/`): the join brief, its
 * portrait, starting a call, and the counselor's own results. Everything is scoped by the
 * server to the counselor's organization and own sessions. English only, like the roleplays.
 */

/** available: can start. updating: paused while its tests are fixed. unavailable: unknown. */
export type LabPlayState = "available" | "updating" | "unavailable";

export interface LabFocusSkillBrief {
  code: string;
  name: string;
  definition: string;
}

export interface LabRoleplayBrief {
  scenarioId: number;
  code: string | null;
  title: string;
  summary: string;
  setting: string;
  focusSkills: LabFocusSkillBrief[];
  playState: LabPlayState;
  portrait: boolean;
  coach: { onAtStart: boolean };
}

export interface LabRoleplaySession {
  scenarioSessionId: string;
  token: string;
  roomName: string;
  serverUrl: string;
  roleplay: LabRoleplayBrief;
}

/** The course, case or pathway item a Lab roleplay is opened as: it admits its own items. */
export interface LabContainerInput {
  trackItemProgressId?: string;
  caseSessionItemId?: string;
  scenarioPathSessionItemId?: string;
}

export interface LabStartInput extends LabContainerInput {
  scenarioId: number;
}

/** A brief or portrait request: the scenario, and the item it is opened as. */
export interface LabRoleplayRequest {
  scenarioId: number;
  container?: LabContainerInput;
}

export interface LabSkillResult {
  skill: string;
  name: string;
  level: number;
  levelName: string;
  shown: string[];
  missing: string[];
  unhelpful: { behaviour: string; quote?: string; note?: string }[];
}

export interface LabRoleplayResult {
  scenarioSessionId: string;
  scenarioId: number;
  /** The course, case or pathway item it was played as (absent from an older server). */
  trackItemProgressId?: string | null;
  caseSessionItemId?: string | null;
  scenarioPathSessionItemId?: string | null;
  /** A course assessment whose trainer withheld results: no score or evaluation. */
  resultsHidden?: boolean;
  title: string;
  status: "pending" | "ready" | "abandoned";
  score: number | null;
  capped: boolean;
  cap: number;
  capReason: string | null;
  safety: { asked: boolean; line: string | null };
  skills: LabSkillResult[];
  transcript: { seq: number; t: number; speaker: "you" | "character"; text: string }[];
  coachNotes: { t: number; turn: number | null; text: string }[];
  durationS: number | null;
  /**
   * Whether this roleplay gives a debrief (staff switch it at release). The debrief itself comes
   * from the debrief engine's own view (`useGetLearnerDebriefQuery`). Absent from an older server:
   * read as on.
   */
  debrief?: boolean;
}

const labRoleplaysAPI = baseAPI.injectEndpoints({
  endpoints: builder => ({
    getLabRoleplayBrief: builder.query<LabRoleplayBrief, LabRoleplayRequest>({
      query: ({ scenarioId, container }) => ({
        url: ApiEndpoints.LAB_ROLEPLAYS.BRIEF(scenarioId),
        method: HttpMethod.GET,
        ...(container && Object.keys(container).length ? { params: container } : {}),
      }),
    }),
    /** The portrait as an object URL (fetched with the counselor's token), freed when unused. */
    getLabRoleplayPortrait: builder.query<string | null, LabRoleplayRequest>({
      query: ({ scenarioId, container }) => ({
        url: ApiEndpoints.LAB_ROLEPLAYS.PORTRAIT(scenarioId),
        method: HttpMethod.GET,
        ...(container && Object.keys(container).length ? { params: container } : {}),
        responseHandler: async (response: Response) =>
          response.ok ? URL.createObjectURL(await response.blob()) : null,
      }),
      keepUnusedDataFor: 3600,
      async onCacheEntryAdded(_id, { cacheDataLoaded, cacheEntryRemoved }) {
        try {
          const { data } = await cacheDataLoaded;
          await cacheEntryRemoved;
          if (data) URL.revokeObjectURL(data);
        } catch {
          // It never loaded: nothing to free.
        }
      },
    }),
    startLabRoleplaySession: builder.mutation<LabRoleplaySession, LabStartInput>({
      query: ({ scenarioId, ...body }) => ({
        url: ApiEndpoints.LAB_ROLEPLAYS.START(scenarioId),
        method: HttpMethod.POST,
        body: { ...body, platform: "web" },
      }),
    }),
    getLabRoleplayResult: builder.query<LabRoleplayResult, string>({
      query: sessionId => ({
        url: ApiEndpoints.LAB_ROLEPLAYS.RESULT(sessionId),
        method: HttpMethod.GET,
      }),
      providesTags: [TAG_TYPES.LAB_ROLEPLAY_RESULT],
    }),
  }),
});

export const {
  useGetLabRoleplayBriefQuery,
  useGetLabRoleplayPortraitQuery,
  useStartLabRoleplaySessionMutation,
  useGetLabRoleplayResultQuery,
} = labRoleplaysAPI;
