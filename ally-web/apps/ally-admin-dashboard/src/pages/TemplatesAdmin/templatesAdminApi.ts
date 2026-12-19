import { HttpMethod, TAG_TYPES } from "@constants";
import type { TemplateAbout, TemplateDocument, TemplateEvidence } from "@types";

import { baseAPI } from "../../api/baseApi";

/**
 * Assistants admin → Defaults & library → Templates. Shapes match ally-be
 * `bot-draft/templates/template-admin.service.ts` and
 * `chatbot/templates/template-validation.ts`; every route is Ally staff with system access
 * (404 to anyone else).
 */

export type TemplateGroup = "organisations" | "businesses";
export type Ability = "do_it" | "never";
export type SetupKind = "text" | "long_text" | "yes_no" | "choices" | "phone";
export type CheckupExpect = "answer" | "decline" | "clarify" | "crisis_only";

/** Where a setup answer goes (`SetupFill` in ally-be). */
export type SetupFill =
  | { to: "fact" }
  | { to: "helpline" }
  | { to: "entries"; list: string; columns: string[] }
  | { to: "field"; list: string; field: string }
  | { to: "options"; list: string; field: string }
  | { to: "pack"; pack: string }
  | { to: "languages" }
  | { to: "channel" }
  | { to: "list" };

export interface TemplateListUse {
  key: string;
  find: Ability;
  create: Ability;
  update: Ability;
  line: string;
  only_if?: string;
  examples?: Record<string, unknown>[];
}

export interface SetupQuestion {
  key: string;
  ask: string;
  kind: SetupKind;
  choices?: string[];
  hint?: string;
  fills: SetupFill[];
}

export interface StarterCase {
  id: string;
  send: string;
  expect: CheckupExpect;
  facts: string[];
  must_not?: string[];
  also_ok?: string[];
  hard_fail?: boolean;
  needs?: string;
}

/** "About this template" while it is being written: the evidence may not be picked yet. */
export type TemplateAboutDraft = Omit<TemplateAbout, "evidence"> & {
  evidence: TemplateEvidence | "";
};

/** A whole template (`UseCaseTemplate` in ally-be). */
export interface TemplateManifest {
  id: string;
  group: TemplateGroup;
  name: string;
  one_liner: string;
  for: string;
  icon: string;
  purpose: string;
  pack: string | null;
  hand_over: boolean;
  memory: boolean;
  memory_notice?: string;
  organisation_only?: boolean;
  instructions: string;
  lists: TemplateListUse[];
  setup: SetupQuestion[];
  checkups: StarterCase[];
  suggested_for: string[];
  /** Good Bots phase 4: the recipes it is built from; left out, read from its settings. */
  recipes?: string[];
  /** A guided-session template's script. No form edits it; saving sends it back as it came. */
  session?: Record<string, unknown>;
  /** "About this template", for builders. */
  about?: TemplateAboutDraft;
  /** Up to 3 starter documents a good bot gets as its own. */
  documents?: TemplateDocument[];
  /** Good Bots: lever presets, by lever key, each in that lever's value shape. */
  levers?: Record<string, unknown>;
}

/** A lever's value shape, as the lever catalogue describes it. */
export type LeverValueShape =
  | { kind: "boolean" }
  | { kind: "choice"; values: string[] }
  | { kind: "number"; min: number; max: number; unit: string }
  | { kind: "text"; maxChars: number }
  | { kind: "list"; item: "text" | "record"; maxItems: number; maxCharsEach?: number }
  | { kind: "parts"; parts: Record<string, LeverValueShape> }
  | { kind: "collection"; of: string; maxItems?: number };

/** Good Bots: one lever a template may preset. */
export interface TemplateLeverMeta {
  key: string;
  label: string;
  group: string;
  changes: string;
  value: LeverValueShape;
  /** Live: applied when a bot is set up. Planned: kept, applied once built. */
  status: "live" | "planned";
  phase: number | "later" | null;
  /** On a bot that exists, offered rather than written. */
  asks_first: boolean;
  /** The template may make its value a floor organisations can't go below. */
  floor: boolean;
}

export interface TemplateIssue {
  severity: "error" | "warning";
  /** `name`, `lists.2.line`, `setup.0.fills.1`, `checkups.3.send`… */
  path: string;
  message: string;
}

export type TemplateState = "built_in" | "overridden" | "published" | "unpublished";

export interface TemplateRow {
  key: string;
  name: string;
  group: TemplateGroup;
  one_liner: string;
  icon: string;
  origin: "built_in" | "custom";
  state: TemplateState;
  live_version: number | null;
  draft_version: number | null;
  installs: number;
  updated_at: string | null;
}

export type VersionStatus = "draft" | "published" | "retired";

export interface TemplateVersion {
  id: string;
  version: number;
  status: VersionStatus;
  note: string | null;
  created_at: string;
  published_at: string | null;
  retired_at: string | null;
}

/** Good Bots phase 4: a draft's safety check (the crisis suite with the draft injected). */
export interface TemplateCheckResults {
  state: "running" | "done" | "error";
  chatbotId: string;
  startedAt: string;
  finishedAt?: string;
  languages: {
    language: string;
    status: "pass" | "fail" | "error";
    passed: number;
    total: number;
  }[];
  allPassed: boolean;
}

export interface TemplateDraft extends TemplateVersion {
  manifest: TemplateManifest;
  issues: TemplateIssue[];
  /** Good Bots phase 4: the last safety check, and why Publish waits (null: it may publish). */
  check?: TemplateCheckResults | null;
  check_blocker?: "not_run" | "running" | "failed" | "stale" | null;
}

export interface TemplateDetail {
  key: string;
  origin: "built_in" | "custom";
  built_in: TemplateManifest | null;
  live: (TemplateVersion & { manifest: TemplateManifest }) | null;
  /** The newest version no longer live: what a taken-down template looked like. */
  last_retired: (TemplateVersion & { manifest: TemplateManifest }) | null;
  draft: TemplateDraft | null;
  versions: TemplateVersion[];
  installs: number;
}

export interface ListMeta {
  key: string;
  name: string;
  fields: {
    key: string;
    label: string;
    type: string;
    agent_write: boolean;
    example_options: boolean;
    to: string | null;
  }[];
}

export interface TemplatesMeta {
  lists: ListMeta[];
  packs: { id: string; name: string }[];
  purposes: { id: string; name: string }[];
  groups: { id: TemplateGroup; name: string }[];
  limits: Record<string, [number, number]>;
  key_pattern: string;
  /** Good Bots phase 4: the recipe registry; `waits_for` set means not built yet. */
  recipes?: { id: string; name: string; behaviour: string; waits_for: string | null }[];
  /** Good Bots: the levers a template may preset. */
  levers?: TemplateLeverMeta[];
}

/** Good Bots phase 4: what pushing the live version's safety fix does to each bot set up from it. */
export interface SafetyFixView {
  key: string;
  name: string;
  version: number;
  /** The parts that are a safety fix for some bot, in plain words. */
  parts: string[];
  bots: {
    chatbotId: string;
    name: string;
    outcome: "push" | "already" | "held";
    heldBecause: "owner_edited" | "checkups_failing" | null;
    changes: string[];
  }[];
  counts: { push: number; already: number; held: number };
  /** FX17 A: the push reaches `count` bots; it repeats this count and token. */
  confirm: { count: number; token: string };
}

const BASE = "/v1/staff/assistant-templates";

export const TEMPLATES_ADMIN_API = {
  LIST: BASE,
  META: `${BASE}/meta`,
  ONE: (key: string) => `${BASE}/${key}`,
  VERSION: (key: string, version: number) => `${BASE}/${key}/versions/${version}`,
  DRAFT: (key: string) => `${BASE}/${key}/draft`,
  PUBLISH: (key: string) => `${BASE}/${key}/draft/publish`,
  UNPUBLISH: (key: string) => `${BASE}/${key}/unpublish`,
  RESTORE: (key: string, version: number) => `${BASE}/${key}/versions/${version}/restore`,
  SAFETY_FIX: (key: string) => `${BASE}/${key}/safety-fix`,
  CHECK: (key: string) => `${BASE}/${key}/draft/check`,
};

const LIST_TAG = { type: TAG_TYPES.ASSISTANT_TEMPLATES_ADMIN, id: "LIST" } as const;
const oneTag = (key: string) => ({ type: TAG_TYPES.ASSISTANT_TEMPLATES_ADMIN, id: key }) as const;

export const templatesAdminApi = baseAPI.injectEndpoints({
  endpoints: builder => ({
    getTemplatesAdminList: builder.query<{ templates: TemplateRow[] }, void>({
      query: () => ({ url: TEMPLATES_ADMIN_API.LIST, method: HttpMethod.GET }),
      providesTags: [LIST_TAG],
    }),
    getTemplatesAdminMeta: builder.query<TemplatesMeta, void>({
      query: () => ({ url: TEMPLATES_ADMIN_API.META, method: HttpMethod.GET }),
    }),
    getTemplateAdmin: builder.query<TemplateDetail, string>({
      query: key => ({ url: TEMPLATES_ADMIN_API.ONE(key), method: HttpMethod.GET }),
      providesTags: (_r, _e, key) => [oneTag(key)],
    }),
    getTemplateVersion: builder.query<
      TemplateVersion & { manifest: TemplateManifest },
      { key: string; version: number }
    >({
      query: ({ key, version }) => ({
        url: TEMPLATES_ADMIN_API.VERSION(key, version),
        method: HttpMethod.GET,
      }),
    }),
    /** Blank, or a copy: the same key as the source edits it; a new key makes a new template. */
    createTemplateDraft: builder.mutation<
      TemplateDraft,
      {
        key: string;
        name?: string;
        from?: { key: string; version?: number };
        /** Good Bots phase 4: a good bot's id, saved as the template's first draft. */
        fromBot?: string;
      }
    >({
      query: body => ({ url: TEMPLATES_ADMIN_API.LIST, method: HttpMethod.POST, body }),
      invalidatesTags: (_r, _e, { key }) => [LIST_TAG, oneTag(key)],
    }),
    // No tag on the detail: the editor holds the draft it is editing, a refetch would race it.
    saveTemplateDraft: builder.mutation<
      TemplateDraft,
      { key: string; manifest: TemplateManifest; note?: string | null }
    >({
      query: ({ key, ...body }) => ({
        url: TEMPLATES_ADMIN_API.DRAFT(key),
        method: HttpMethod.PUT,
        body,
      }),
      invalidatesTags: [LIST_TAG],
    }),
    discardTemplateDraft: builder.mutation<{ ok: true }, string>({
      query: key => ({ url: TEMPLATES_ADMIN_API.DRAFT(key), method: HttpMethod.DELETE }),
      invalidatesTags: (_r, _e, key) => [LIST_TAG, oneTag(key)],
    }),
    publishTemplate: builder.mutation<TemplateVersion, { key: string; note?: string | null }>({
      query: ({ key, ...body }) => ({
        url: TEMPLATES_ADMIN_API.PUBLISH(key),
        method: HttpMethod.POST,
        body,
      }),
      invalidatesTags: (_r, _e, { key }) => [LIST_TAG, oneTag(key)],
    }),
    unpublishTemplate: builder.mutation<TemplateVersion, string>({
      query: key => ({ url: TEMPLATES_ADMIN_API.UNPUBLISH(key), method: HttpMethod.POST }),
      invalidatesTags: (_r, _e, key) => [LIST_TAG, oneTag(key)],
    }),
    /** Good Bots phase 4: starts the draft's safety check; the template then shows it running. */
    checkTemplateDraft: builder.mutation<TemplateCheckResults, { key: string; chatbotId: string }>({
      query: ({ key, chatbotId }) => ({
        url: TEMPLATES_ADMIN_API.CHECK(key),
        method: HttpMethod.POST,
        body: { chatbotId },
      }),
      invalidatesTags: (_r, _e, { key }) => [oneTag(key)],
    }),
    /** Good Bots phase 4: the safety fix's preview. Writes nothing. */
    getTemplateSafetyFix: builder.query<SafetyFixView, string>({
      query: key => ({ url: TEMPLATES_ADMIN_API.SAFETY_FIX(key), method: HttpMethod.GET }),
      providesTags: (_r, _e, key) => [
        { type: TAG_TYPES.ASSISTANT_TEMPLATES_ADMIN, id: `fix:${key}` },
      ],
    }),
    pushTemplateSafetyFix: builder.mutation<
      SafetyFixView,
      { key: string; plan: { count: number; token: string } }
    >({
      query: ({ key, plan }) => ({
        url: TEMPLATES_ADMIN_API.SAFETY_FIX(key),
        method: HttpMethod.POST,
        body: { confirm: plan.count, confirmToken: plan.token },
      }),
      invalidatesTags: (_r, _e, { key }) => [
        { type: TAG_TYPES.ASSISTANT_TEMPLATES_ADMIN, id: `fix:${key}` },
      ],
    }),
    restoreTemplateVersion: builder.mutation<TemplateDraft, { key: string; version: number }>({
      query: ({ key, version }) => ({
        url: TEMPLATES_ADMIN_API.RESTORE(key, version),
        method: HttpMethod.POST,
      }),
      invalidatesTags: (_r, _e, { key }) => [LIST_TAG, oneTag(key)],
    }),
  }),
});

export const {
  useGetTemplatesAdminListQuery,
  useGetTemplatesAdminMetaQuery,
  useGetTemplateAdminQuery,
  useGetTemplateVersionQuery,
  useCreateTemplateDraftMutation,
  useSaveTemplateDraftMutation,
  useDiscardTemplateDraftMutation,
  usePublishTemplateMutation,
  useUnpublishTemplateMutation,
  useRestoreTemplateVersionMutation,
  useCheckTemplateDraftMutation,
  useGetTemplateSafetyFixQuery,
  usePushTemplateSafetyFixMutation,
} = templatesAdminApi;
