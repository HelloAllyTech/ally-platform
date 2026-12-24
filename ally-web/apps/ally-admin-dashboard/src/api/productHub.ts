import { ApiEndpoints, HttpMethod, TAG_TYPES } from "@constants";

import { baseAPI } from "./baseApi";

import type { HubAgentSettings } from "./productHubGenerator";

/**
 * The Product Hub's Settings (docs/product-hub, chunk 01's API; CHUNK-01-NOTES.md "API").
 * ally-be `src/product-hub`, `/v1/product-hub/settings/*`. Every route is behind the per-user
 * `product_hub` toggle; edits also need `product_hub_settings`, and `GET` says whether you have it
 * (`canEdit`). The value lists mirror ally-be `product-hub.constants.ts`.
 */

export type HubAgent = "idea" | "strategy" | "prd" | "design" | "engineering";
export type HubAnswerer = "idea_owner" | "expertise" | "piece_expertise";
export type HubEvidenceRule = "answer" | "source" | "answer_and_source" | "two_sources";
export type HubRequirement = "required" | "required_if_ui" | "optional" | "not_used";
export type HubDecisionKey =
  | "assign_leader"
  | "reassign_agent_idea"
  | "drop_idea"
  | "reopen_piece"
  | "merge_duplicates"
  | "edit_settings";
export type HubDecisionRole =
  | "idea_owner"
  | "product_owner"
  | "idea_owner_or_piece_expertise"
  | "older_idea_owner";

export const HUB_AGENTS: HubAgent[] = ["idea", "strategy", "prd", "design", "engineering"];
export const HUB_ANSWERERS: HubAnswerer[] = ["idea_owner", "expertise", "piece_expertise"];
export const HUB_EVIDENCE_RULES: HubEvidenceRule[] = [
  "answer",
  "source",
  "answer_and_source",
  "two_sources",
];
export const HUB_REQUIREMENTS: HubRequirement[] = [
  "required",
  "required_if_ui",
  "optional",
  "not_used",
];

export interface HubPersonRef {
  userId: number;
  name: string | null;
  /** 12-24: sent only for an account with no name, so a picker can say who it is. */
  email?: string | null;
}

export interface HubHolder {
  kind: "role" | "person";
  role: HubDecisionRole | null;
  person: HubPersonRef | null;
}

export interface HubDecision {
  key: HubDecisionKey;
  allowedRoles: HubDecisionRole[];
  holder: HubHolder | null;
  backup: HubHolder | null;
  effectiveHolder: HubHolder | null;
  updatedAt: string | null;
  updatedBy: HubPersonRef | null;
}

export interface HubTagPerson extends HubPersonRef {
  areas: string[];
  position: number;
  isDefault: boolean;
}

export interface HubExpertiseTag {
  id: string;
  key: string;
  name: string;
  position: number;
  archived: boolean;
  people: HubTagPerson[];
}

export interface HubCriterion {
  key: string;
  label: string;
  check: string;
  answeredBy: HubAnswerer;
  expertiseTagId: string | null;
  evidenceRule: HubEvidenceRule;
  required: boolean;
  position: number;
}

export interface HubPiece {
  id: string;
  key: string;
  name: string;
  position: number;
  agent: HubAgent;
  ideaOwnerAnswers: boolean;
  archived: boolean;
  defaultExpertiseTagIds: string[];
  criteria: {
    version: number | null;
    editedAt: string | null;
    editedBy: HubPersonRef | null;
    count: number;
    items: HubCriterion[];
  };
  usedByTypes: { typeId: string; requirement: HubRequirement }[];
}

export interface HubType {
  id: string;
  key: string;
  name: string;
  position: number;
  archived: boolean;
}

export interface HubMatrixCell {
  typeId: string;
  pieceId: string;
  requirement: HubRequirement;
}

/** 12-17: a Hub role whose model Settings › Models picks. */
export type HubModelRole = "drafter" | "critic" | "backup";

export interface HubModelChoice {
  model: string;
  label: string;
  provider: string;
}

/** 12-17: Settings › Models: each role's model (defaults filled in) and what may be picked. */
export interface HubModelsView {
  drafter: string;
  critic: string;
  backup: string;
  /** Roles someone picked; the rest read `defaults`. */
  picked: HubModelRole[];
  defaults: Record<HubModelRole, string>;
  choices: HubModelChoice[];
}

export interface HubSettings {
  canEdit: boolean;
  /** 12-17: Settings › Models. Older ally-be: absent. */
  models?: HubModelsView;
  /** Chunk 13g: Settings › Hub agent (off by default). Older ally-be: absent. */
  hubAgent?: HubAgentSettings;
  general: {
    productOwner: HubPersonRef | null;
    ownerAssignsLeaders: boolean;
    reminderWorkingDays: number;
    /** Chunk 10f: every composer message goes through the composer agent (off by default). */
    composerAgent?: boolean;
    /** Chunk 10l: Home files "something's broken" as a bug (off by default). */
    composerReportsBugs?: boolean;
    /** Chunk 10o: an interview's deep pass may search the web (on by default). */
    researchWebSearch?: boolean;
    /** 12-15: told when an Opportunity is sent to Builder. Older ally-be: absent. */
    buildWatchers?: (HubPersonRef | null)[];
    /** 12-15 (HP11): who accepts or rejects manual Opportunities. Older ally-be: absent. */
    decisionOwners?: (HubPersonRef | null)[];
    updatedAt: string | null;
    updatedBy: HubPersonRef | null;
  };
  decisions: HubDecision[];
  expertise: HubExpertiseTag[];
  pieces: HubPiece[];
  types: HubType[];
  matrix: {
    version: number;
    editedAt: string | null;
    editedBy: HubPersonRef | null;
    /** The full grid: every type × piece pair, `not_used` filled in. */
    cells: HubMatrixCell[];
  } | null;
}

/** A criterion as the editor sends it: `key` carries a check over to the new version. */
export interface HubCriterionInput {
  key?: string | null;
  label: string;
  check: string;
  answeredBy: HubAnswerer;
  expertiseTagId?: string | null;
  evidenceRule: HubEvidenceRule;
  required: boolean;
}

export interface HubHolderInput {
  kind: "role" | "person";
  role?: HubDecisionRole | null;
  userId?: number | null;
}

const settingsTag = [TAG_TYPES.PRODUCT_HUB_SETTINGS];
/**
 * Refetch only after a write that went through: a refused one changed nothing. A Settings write
 * also changes what the ideas' reads show (the composer agent, idea types, pieces and their
 * newer versions), so those read again too (audit 12-10 #7).
 */
const onSuccess = (_r: unknown, error: unknown) =>
  error ? [] : [...settingsTag, TAG_TYPES.PRODUCT_HUB_IDEAS];

export const productHubApi = baseAPI.injectEndpoints({
  endpoints: builder => ({
    getHubSettings: builder.query<HubSettings, void>({
      query: () => ({ url: ApiEndpoints.PRODUCT_HUB.SETTINGS, method: HttpMethod.GET }),
      providesTags: settingsTag,
    }),
    /** Who can be named in Settings: platform admins, the only people who can reach the Hub. */
    getHubPeopleOptions: builder.query<HubPersonRef[], void>({
      query: () => ({
        url: ApiEndpoints.PRODUCT_HUB.SETTINGS_PEOPLE_OPTIONS,
        method: HttpMethod.GET,
      }),
    }),
    /** 12-17: `null` puts a role back on its default. */
    updateHubModels: builder.mutation<HubModelsView, Partial<Record<HubModelRole, string | null>>>({
      query: body => ({
        url: ApiEndpoints.PRODUCT_HUB.SETTINGS_MODELS,
        method: HttpMethod.PATCH,
        body,
      }),
      invalidatesTags: onSuccess,
    }),
    updateHubGeneral: builder.mutation<
      unknown,
      {
        productOwnerUserId?: number | null;
        ownerAssignsLeaders?: boolean;
        reminderWorkingDays?: number;
        composerAgent?: boolean;
        /** Chunk 10l: Home files "something's broken" as a bug (off by default). */
        composerReportsBugs?: boolean;
        researchWebSearch?: boolean;
        buildWatcherUserIds?: number[];
        decisionOwnerUserIds?: number[];
      }
    >({
      query: body => ({
        url: ApiEndpoints.PRODUCT_HUB.SETTINGS_GENERAL,
        method: HttpMethod.PATCH,
        body,
      }),
      invalidatesTags: onSuccess,
    }),
    setHubDecision: builder.mutation<
      unknown,
      { key: HubDecisionKey; holder: HubHolderInput; backup?: HubHolderInput | null }
    >({
      query: ({ key, ...body }) => ({
        url: ApiEndpoints.PRODUCT_HUB.SETTINGS_DECISION(key),
        method: HttpMethod.PUT,
        body,
      }),
      invalidatesTags: onSuccess,
    }),
    createHubTag: builder.mutation<{ id: string }, { key: string; name: string }>({
      query: body => ({
        url: ApiEndpoints.PRODUCT_HUB.SETTINGS_EXPERTISE,
        method: HttpMethod.POST,
        body,
      }),
      invalidatesTags: onSuccess,
    }),
    updateHubTag: builder.mutation<
      unknown,
      { id: string; name?: string; position?: number; archived?: boolean }
    >({
      query: ({ id, ...body }) => ({
        url: ApiEndpoints.PRODUCT_HUB.SETTINGS_EXPERTISE_TAG(id),
        method: HttpMethod.PATCH,
        body,
      }),
      invalidatesTags: onSuccess,
    }),
    setHubTagPeople: builder.mutation<
      unknown,
      { id: string; people: { userId: number; areas?: string[] }[] }
    >({
      query: ({ id, people }) => ({
        url: ApiEndpoints.PRODUCT_HUB.SETTINGS_EXPERTISE_PEOPLE(id),
        method: HttpMethod.PUT,
        body: { people },
      }),
      invalidatesTags: onSuccess,
    }),
    createHubPiece: builder.mutation<
      { id: string; criteriaVersion: number },
      {
        key: string;
        name: string;
        agent: HubAgent;
        ideaOwnerAnswers?: boolean;
        defaultExpertiseTagIds?: string[];
        criteria: HubCriterionInput[];
      }
    >({
      query: body => ({
        url: ApiEndpoints.PRODUCT_HUB.SETTINGS_PIECES,
        method: HttpMethod.POST,
        body,
      }),
      invalidatesTags: onSuccess,
    }),
    updateHubPiece: builder.mutation<
      unknown,
      {
        id: string;
        name?: string;
        position?: number;
        archived?: boolean;
        agent?: HubAgent;
        ideaOwnerAnswers?: boolean;
        defaultExpertiseTagIds?: string[];
      }
    >({
      query: ({ id, ...body }) => ({
        url: ApiEndpoints.PRODUCT_HUB.SETTINGS_PIECE(id),
        method: HttpMethod.PATCH,
        body,
      }),
      invalidatesTags: onSuccess,
    }),
    /** A new criteria version. 409 when `baseVersion` is no longer current. */
    saveHubCriteria: builder.mutation<
      { version: number; created: boolean },
      { pieceId: string; baseVersion: number; criteria: HubCriterionInput[] }
    >({
      query: ({ pieceId, baseVersion, criteria }) => ({
        url: ApiEndpoints.PRODUCT_HUB.SETTINGS_PIECE_CRITERIA(pieceId),
        method: HttpMethod.PUT,
        body: { baseVersion, criteria },
      }),
      invalidatesTags: onSuccess,
    }),
    /** A new matrix version. 409 when `baseVersion` is no longer current. */
    saveHubMatrix: builder.mutation<
      { version: number; created: boolean },
      { baseVersion: number; cells: HubMatrixCell[] }
    >({
      query: body => ({
        url: ApiEndpoints.PRODUCT_HUB.SETTINGS_MATRIX,
        method: HttpMethod.PUT,
        body,
      }),
      invalidatesTags: onSuccess,
    }),
  }),
});

export const {
  useGetHubSettingsQuery,
  useGetHubPeopleOptionsQuery,
  useUpdateHubGeneralMutation,
  useSetHubDecisionMutation,
  useCreateHubTagMutation,
  useUpdateHubTagMutation,
  useSetHubTagPeopleMutation,
  useCreateHubPieceMutation,
  useUpdateHubPieceMutation,
  useSaveHubCriteriaMutation,
  useSaveHubMatrixMutation,
  useUpdateHubModelsMutation,
} = productHubApi;

/** The message an ally-be refusal carries (written for the person editing), or a fallback. */
export const hubErrorMessage = (error: unknown, fallback: string): string => {
  const data = (error as { data?: { message?: unknown } } | undefined)?.data;
  const message = data?.message;
  if (typeof message === "string" && message.trim()) return message;
  if (Array.isArray(message) && typeof message[0] === "string") return message[0];
  return fallback;
};

/** A 409: someone saved a newer version while you were editing. */
export const isHubConflict = (error: unknown): boolean =>
  (error as { status?: unknown } | undefined)?.status === 409;
