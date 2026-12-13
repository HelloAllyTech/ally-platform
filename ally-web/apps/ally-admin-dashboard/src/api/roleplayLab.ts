import { ApiEndpoints, HttpMethod, TAG_TYPES } from "@constants";

import { baseAPI } from "./baseApi";

/**
 * The Roleplay Lab (ally-be `src/roleplay-lab`, every route behind the `roleplay_lab` toggle).
 * ally-be reads the catalog from the roleplay worker and opens the room; the session itself runs
 * over LiveKit (pages/RoleplayLab/useRoleplayLabSession.ts).
 */

/** When an agent runs. hot: the player waits on it. warm: after each turn. cold: outside the call. */
export type RoleplayLabLane = "hot" | "warm" | "cold";

/** A roleplay's manifest, as its code declares it (ally-ai-learn app/core/roleplay_lab/contract.py). */
export interface RoleplayLabRoleplay {
  id: string;
  version: string;
  title: string;
  summary: string;
  trains: string[];
  languages: string[];
  cast: { name: string; role: string; lane: RoleplayLabLane }[];
  budgets: { first_audio_p95_s: number; model_calls_per_learner_turn: number };
}

export interface RoleplayLabSession {
  token: string;
  roomName: string;
  serverUrl: string;
  language: string;
  roleplay: RoleplayLabRoleplay;
}

export const roleplayLabApi = baseAPI.injectEndpoints({
  endpoints: builder => ({
    getRoleplayLabRoleplays: builder.query<{ roleplays: RoleplayLabRoleplay[] }, void>({
      query: () => ({ url: ApiEndpoints.ROLEPLAY_LAB.ROLEPLAYS, method: HttpMethod.GET }),
      providesTags: [TAG_TYPES.ROLEPLAY_LAB_ROLEPLAYS],
    }),
    startRoleplayLabSession: builder.mutation<
      RoleplayLabSession,
      { roleplayId: string; language?: string }
    >({
      query: body => ({ url: ApiEndpoints.ROLEPLAY_LAB.SESSIONS, method: HttpMethod.POST, body }),
    }),
  }),
});

export const { useGetRoleplayLabRoleplaysQuery, useStartRoleplayLabSessionMutation } =
  roleplayLabApi;
