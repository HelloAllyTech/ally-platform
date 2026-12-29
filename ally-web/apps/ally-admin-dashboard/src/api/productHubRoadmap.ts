import { ApiEndpoints, HttpMethod, TAG_TYPES } from "@constants";

import { baseAPI } from "./baseApi";

import type {
  HubBet,
  HubBetPart,
  HubBetSide,
  HubCheckKind,
  HubEffortSize,
  HubShelfMetric,
} from "./productHubShelf";

/**
 * The Hub's Roadmap: Opportunities, their case, documents and leader (docs/product-hub/chunks/
 * chunk-08.md; CHUNK-08-NOTES.md). ally-be `src/product-hub/opportunities`,
 * `/v1/product-hub/roadmap*`, behind the per-user `product_hub` toggle. ally-be generates an
 * Opportunity when every needed piece locks and decides who may choose its leader.
 *
 * Shares the ideas' cache tag: a piece locking or reopening changes the Roadmap too.
 */

/** `settled`: Released, Not pursuing or Archived with nobody leading it; it asks for no leader (10d). */
export type HubOpportunityStatus = "needs_leader" | "led" | "revisiting" | "settled";

/** The stages the Hub shows (chunk 10d): To build → Building → Released, Not pursuing, Archived. */
export type HubStage =
  | "to_build"
  /** Revamp R4b: the leader's "Accept for building". */
  | "accepted"
  | "building"
  | "released"
  | "not_pursuing"
  | "archived";

export interface HubPerson {
  userId: number;
  name: string | null;
}

/** 12-15: a pull request its Builder session opened. */
export interface HubBuildPr {
  repo: string;
  number: number;
  url: string;
  state: string | null;
  merged: boolean;
}

/** 12-15: the Builder session an accepted Opportunity was sent to. Older ally-be: absent. */
export interface HubBuild {
  sessionId: string;
  /** Builder's status: INTERVIEWING, PRD_READY, BUILDING, WAITING_FOR_INPUT, COMPLETED, FAILED, CANCELLED. */
  status: string;
  /** A build was dispatched: the Opportunity reads as Building. */
  started: boolean;
  prs: HubBuildPr[];
  /** Its PRs have merged: offer Mark released (a person's click). */
  releaseReady: boolean;
}

export interface HubOpportunityRow {
  code: string;
  title: string;
  type: string | null;
  area: string | null;
  status: HubOpportunityStatus;
  leader: HubPerson | null;
  /** The idea it came from and who raised it; whether its leader waits on me. Older ally-be: absent. */
  ideaId?: string;
  owner?: HubPerson;
  youChoose?: boolean;
  pieces: { locked: number; needed: number };
  /** Chunk 10d. Older ally-be: absent (read as To build). */
  stage?: HubStage;
  /** From the old Roadmap: its title, stage and leader are its old item's. */
  imported?: boolean;
  plannedMonth?: string | null;
  size?: string | null;
  becameAt: string;
  updatedAt: string;
  /** Latest activity: became one, a stage or leader change, a question asked or answered (chunk 10d). */
  activityAt?: string;
  /** Revamp R4b: since when it is in its stage (null for an imported one), released when, its goal. */
  stageSince?: string | null;
  releasedAt?: string | null;
  goalId?: string | null;
  /** 12-30: a released one's result; null with no bet. */
  result?: { state: HubBetState; verdict: HubBetVerdict | null } | null;
  /** 12-15: its Builder session, once sent. */
  build?: HubBuild | null;
  /**
   * 12-23: its place among every open Opportunity (1 is next), the agent's reason, and who put it
   * there when a person did. Null once it is Released or Closed; absent from an older ally-be.
   */
  order?: {
    position: number;
    reason: string | null;
    setBy: HubPerson | null;
    at: string | null;
  } | null;
}

export interface HubRoadmap {
  items: HubOpportunityRow[];
  /** Whether I may put one somewhere else in the order (product owners). */
  canOrder?: boolean;
  counts: { all: number; needsLeader: number; revisiting: number } & Partial<
    Record<HubStage, number>
  >;
}

/** 12-25: why work stopped, asked with Not pursuing and Archive (ally-be STOP_REASONS). */
export type HubStopReason =
  | "no_time"
  | "priorities_changed"
  | "solved_another_way"
  | "not_right_idea";

export type HubOutcomeAnswer = "yes" | "partly" | "no" | "too_early";

/** The success signal's figure; `value` null: there is none, and `why` says so. */
export interface HubOutcomeFigure {
  value: string | null;
  source: string | null;
  at: string;
  why: string | null;
}

/** 12-25: an accepted proposal's figures, and each time it was asked whether it solved the problem. */
export type HubBetVerdict = "worked" | "partly" | "no" | "cant_tell";
export type HubBetState = "not_released" | "running" | "waiting_value" | "done";

/** 12-30: the bet a PRD was approved on, and what its metric did after release. */
export interface HubBetView {
  bet: HubBet;
  metric: HubShelfMetric;
  check: HubCheckKind;
  state: HubBetState;
  verdict: HubBetVerdict | null;
  dueOn: string | null;
  before: { value: number; measuredOn: string } | null;
  after: { value: number; measuredOn: string } | null;
  why: string;
  /** 12-30, absent from an older ally-be: how much work it is, and a change to the bet. */
  effort?: { size: HubEffortSize; why: string };
  mayChange?: boolean;
  /** A product owner: their own change counts at once. */
  decides?: boolean;
  /** The newest one that was not taken back. */
  change?:
    | (HubBetSide & {
        status: "waiting" | "accepted" | "rejected";
        changed: HubBetPart[];
        why: string;
        askedByName: string | null;
        askedAt: string;
        decidedByName: string | null;
        decidedAt: string | null;
        comment: string | null;
      })
    | null;
}

/** Only what changed, and why. */
export interface HubBetChangeInput {
  who?: string;
  metricId?: string;
  to?: number;
  by?: string;
  because?: string;
  collect?: string;
  size?: HubEffortSize;
  sizeWhy?: string;
  why: string;
}

export interface HubOutcome {
  figureBefore: HubOutcomeFigure | null;
  checks: {
    round: number;
    status: "open" | "answered" | "closed";
    askedAt: string;
    figureAfter: HubOutcomeFigure | null;
    answer: HubOutcomeAnswer | null;
    note: string | null;
    answeredBy: HubPerson | null;
    answeredAt: string | null;
  }[];
}

/** A Hub-born Opportunity's details and lifecycle (an imported one's live on its old item). */
export interface HubOpportunityDetails {
  plannedMonth: string | null;
  size: string | null;
  goal: { id: string; name: string } | null;
  releasedAt: string | null;
  releasedBy: HubPerson | null;
  stageSetBy: (Partial<HubPerson> & { at: string | null }) | null;
  notPursuing: { reason: string; at: string; by: HubPerson | null } | null;
  archivedAt: string | null;
  archivedBy: HubPerson | null;
  /** 12-25: null on older rows, absent from an older ally-be. `stopNote` goes with an archive. */
  stopReason?: HubStopReason | null;
  stopNote?: string | null;
}

export interface HubComment {
  id: string;
  userId: number | null;
  name: string | null;
  body: string;
  mentionUserIds: number[];
  createdAt: string;
}

export interface HubOpportunity {
  code: string;
  ideaId: string;
  title: string;
  type: string | null;
  area: string | null;
  status: HubOpportunityStatus;
  /** Chunk 10d (absent from an older ally-be). */
  stage?: HubStage;
  /** Imported: its old Roadmap item is the one source of truth, changed through the old routes. */
  old?: {
    code: string;
    ideaStage: string;
    leadFromOwner: boolean;
    source: "read_model" | "row";
  } | null;
  details?: HubOpportunityDetails;
  /** `release`: only its leader (12-23; absent from an older ally-be). */
  can?: { edit: boolean; release?: boolean };
  /** 12-15: its Builder session, once sent. */
  build?: HubBuild | null;
  becameAt: string;
  lockedAt: string | null;
  case: string;
  evidence: { key: string; value: number; label: string }[];
  shapedBy: {
    people: { userId: number; name: string | null; raisedIt: boolean }[];
    answers: number;
    days: number | null;
  };
  leader: {
    current: HubPerson | null;
    chosenBy: HubPerson | null;
    chosenAt: string | null;
    decider: { userId: number | null; name: string | null; reason: string };
    canChoose: boolean;
    /** The leader is the old Roadmap's builder (or its owner, read-only). */
    fromOldRoadmap?: boolean;
  };
  /** Chunk 13g: the Hub agent's draft it was accepted from; its PRD was written without an interview. */
  generatedDraftId?: string | null;
  /** 12-25: only an accepted proposal of the Hub agent's (absent from an older ally-be). */
  outcome?: HubOutcome | null;
  /** Absent from an older ally-be; null when it was approved without a bet. */
  bet?: HubBetView | null;
  documents: {
    pieceKey: string;
    name: string;
    state: "open" | "locked";
    lockedAt: string | null;
    met: number;
    total: number;
  }[];
  /** The agents that write a piece today; nothing else is shown or counted. */
  interviewAgents?: string[];
  /** The one PRD document: a section per interviewed piece (absent from an older ally-be). */
  prd?: { title: string; sections: HubPrdSection[] };
  decisions: {
    name: string | null;
    question: string;
    answer: string;
    piece: string | null;
    at: string;
  }[];
  answersCount: number;
  log: { kind: string; actor: HubPerson | null; detail: Record<string, unknown>; at: string }[];
}

/** One section of the PRD: needed (the type requires it, or someone added it) or addable. */
export interface HubPrdSection {
  pieceKey: string;
  ideaPieceId: string;
  label: string;
  needed: boolean;
  requirement: string;
  addable: boolean;
  state: "open" | "locked";
  lockedAt: string | null;
  met: number;
  total: number;
  /** "Add requirements & scope", when it isn't needed yet. */
  addLabel: string | null;
  /** The viewer may add it (the idea's owner, its leader or the product owner). */
  canAdd: boolean;
  /** Experiments checks were settled on: their evidence is still to come. Older ally-be: absent. */
  evidenceToGather?: string[];
}

/** How an evidence check was settled: by evidence, or by a plan to gather it. */
export type HubEvidenceSettlement =
  | { by: "evidence"; sources: string[] }
  | { by: "plan"; plan: string };

export interface HubDocEvidence {
  kind: "answer" | "source";
  grade: "met" | "partly_met" | "missing";
  text: string | null;
  sourceLabel: string | null;
  sourceRef: string | null;
  by: string | null;
  at: string;
  counts: boolean;
  /** Chunk 10p: the source as people read it (label and link); null beside a person's answer. */
  source?: { label: string; href: string | null } | null;
}

export interface HubOpportunityDocument {
  code: string;
  title: string;
  pieceKey: string;
  pieceName: string;
  state: "open" | "locked";
  lockedAt: string | null;
  criteriaVersion: number;
  met: number;
  total: number;
  sections: {
    key: string;
    label: string;
    check: string;
    required: boolean;
    verdict: "met" | "partly_met" | "missing";
    settledBy?: HubEvidenceSettlement | null;
    evidence: HubDocEvidence[];
  }[];
  fileName: string;
  markdown: string;
}

/** The whole PRD as the full page and the expanded row read it. */
export interface HubPrd {
  code: string;
  title: string;
  sections: (Omit<HubOpportunityDocument, "fileName" | "markdown"> & { label: string })[];
  fileName: string;
  markdown: string;
}

/** Chunk 10p: where a source can be read, as people read it (never a raw id). */
export interface HubPrdSource {
  label: string;
  href: string | null;
  kind: string;
}

/** A body or a list item of the written PRD, with the keys of its sources. */
export interface HubPrdItem {
  text: string;
  sources: string[];
}

export type HubPrdSectionKey =
  | "summary"
  | "problem"
  | "goal"
  | "scope"
  | "userStory"
  | "acceptance"
  | "success"
  | "evidence"
  | "openQuestions"
  // Chunk 10t: only in a version written in the new layout.
  | "users"
  | "existing"
  | "requirements"
  | "assumptions"
  // 12-15: the build half, only once the Hub drafted it.
  | "configuration"
  | "dependsOn"
  | "alternatives"
  | "reach";

/** Chunk 10t: one requirement, with the acceptance criteria that belong to it. */
export interface HubPrdRequirement {
  title: string | null;
  text: HubPrdItem | null;
  acceptance: HubPrdItem[];
}

/** Chunk 10t: what is taken as true without a checkable source, and how to check it. */
export interface HubPrdAssumption {
  text: HubPrdItem;
  check: HubPrdItem | null;
}

export interface HubPrdContent {
  summary: HubPrdItem | null;
  problem: { who: HubPrdItem | null; pain: HubPrdItem | null; whyNow: HubPrdItem | null } | null;
  goal: {
    text: HubPrdItem | null;
    decision: { name: string; bet: string | null; at: string; sources: string[] } | null;
    wontDo: HubPrdItem | null;
  } | null;
  scope: { in: HubPrdItem[]; out: HubPrdItem[] } | null;
  userStory: HubPrdItem | null;
  acceptance: HubPrdItem[] | null;
  success: {
    target: HubPrdItem | null;
    baseline: {
      label: string;
      bars: { label: string; value: number }[];
      sources: string[];
    } | null;
  } | null;
  evidence: { header: string | null; items: HubPrdItem[] } | null;
  openQuestions: HubPrdItem[] | null;
  // Chunk 10t: absent on versions written before it.
  users?: { who: HubPrdItem | null; context: HubPrdItem | null } | null;
  /** What research found, and (code's lines) what it searched. */
  existing?: { text: HubPrdItem | null; items: HubPrdItem[]; searched: string[] } | null;
  requirements?: HubPrdRequirement[] | null;
  assumptions?: HubPrdAssumption[] | null;
  // 12-15: the build half (absent before it).
  configuration?: HubPrdItem[] | null;
  dependsOn?: HubPrdItem[] | null;
  alternatives?: HubPrdItem[] | null;
  reach?: HubPrdItem | null;
}

/** The PRD as a written document (chunk 10p): one version, the Version menu, the pass state. */
export interface HubPrdDocument {
  code: string;
  ideaId: string;
  /** `writing`/`failed`: no version yet; `empty`: nothing has locked. */
  status: "ready" | "writing" | "failed" | "empty";
  /** A newer version is being written while this one shows. */
  writing: boolean;
  failed: { at: string; message: string } | null;
  versions: {
    version: number;
    writtenAt: string | null;
    label: string;
    /** Who wrote it: the Hub's writer, or a person ("You" for the viewer). */
    author: { kind: "hub" | "person"; name: string | null };
    changeSummary: string | null;
  }[];
  latest: number | null;
  /** The idea's owner, the Opportunity's leader and the product owner may edit a section. */
  canEdit: boolean;
  version: {
    version: number;
    writtenAt: string | null;
    label: string;
    content: HubPrdContent;
    evidenceToGather: string[];
    checks: number;
    pieces: number;
    /** 12-15: sections the Hub drafted for the build half (absent from older servers). */
    proposed?: HubPrdSectionKey[];
    /** 12-24: sections with too few people or sources behind them (absent from older servers). */
    needsEvidence?: HubPrdSectionKey[];
    sectionSources: Record<HubPrdSectionKey, string[]>;
    sources: Record<string, HubPrdSource>;
    /** Each section's body as Markdown: what Edit opens. */
    sectionMarkdown: Record<HubPrdSectionKey, string>;
    /** Sections a person edited: their Markdown is the section. */
    edits: Partial<Record<HubPrdSectionKey, { markdown: string; name: string | null; at: string }>>;
    /** The Hub's newer text for an edited section, waiting for review. */
    proposals: Partial<
      Record<
        HubPrdSectionKey,
        {
          content: unknown;
          sources: string[];
          at: string;
          /** Revamp R9: an edit the Hub suggested in the Opportunity's chat, as Markdown. */
          markdown?: string;
          from?: "chat";
          /** Who told the Hub ("You" for the viewer). */
          by?: string | null;
          note?: string | null;
        }
      >
    >;
  } | null;
  /** Needed pieces reopened while a version stands: "Being updated: …". */
  beingUpdated: string[];
  sections: {
    key: HubPrdSectionKey;
    heading: string;
    waitingOn: { label: string; added: boolean } | null;
  }[];
  pieces: { pieceKey: string; label: string; state: "open" | "locked"; lockedAt: string | null }[];
  fileName: string;
  markdown: string | null;
}

export interface HubLeaderOption {
  userId: number;
  name: string | null;
  suggested: boolean;
  why: string | null;
  /** 12-14: sent only when two people share a name, to tell them apart. */
  email?: string | null;
  current: boolean;
}

const all = [TAG_TYPES.PRODUCT_HUB_IDEAS];
const P = ApiEndpoints.PRODUCT_HUB;

export const productHubRoadmapApi = baseAPI.injectEndpoints({
  endpoints: builder => ({
    getHubRoadmap: builder.query<HubRoadmap, void>({
      query: () => ({ url: P.ROADMAP, method: HttpMethod.GET }),
      providesTags: all,
    }),
    getHubOpportunity: builder.query<HubOpportunity, string>({
      query: code => ({ url: P.OPPORTUNITY(code), method: HttpMethod.GET }),
      providesTags: all,
    }),
    getHubOpportunityDocument: builder.query<
      HubOpportunityDocument,
      { code: string; pieceKey: string }
    >({
      query: ({ code, pieceKey }) => ({
        url: P.OPPORTUNITY_DOCUMENT(code, pieceKey),
        method: HttpMethod.GET,
      }),
      providesTags: all,
    }),
    getHubOpportunityPrd: builder.query<HubPrd, string>({
      query: code => ({ url: P.OPPORTUNITY_PRD(code), method: HttpMethod.GET }),
      providesTags: all,
    }),
    getHubPrdDocument: builder.query<HubPrdDocument, { code: string; version?: number | null }>({
      query: ({ code, version }) => ({
        url: P.OPPORTUNITY_PRD_DOCUMENT(code),
        method: HttpMethod.GET,
        params: version ? { version } : undefined,
      }),
      providesTags: all,
    }),
    writeHubPrdDocument: builder.mutation<HubPrdDocument, string>({
      query: code => ({ url: P.OPPORTUNITY_PRD_DOCUMENT_WRITE(code), method: HttpMethod.POST }),
      invalidatesTags: (_r, error) => (error ? [] : all),
    }),
    editHubPrdSection: builder.mutation<
      HubPrdDocument,
      {
        code: string;
        key: HubPrdSectionKey;
        markdown: string;
        summary?: string;
        baseVersion: number;
      }
    >({
      query: ({ code, key, ...body }) => ({
        url: P.OPPORTUNITY_PRD_SECTION(code, key),
        method: HttpMethod.PATCH,
        body,
      }),
      invalidatesTags: (_r, error) => (error ? [] : all),
    }),
    reviewHubPrdSection: builder.mutation<
      HubPrdDocument,
      { code: string; key: HubPrdSectionKey; choice: "hub" | "mine"; baseVersion: number }
    >({
      query: ({ code, key, ...body }) => ({
        url: P.OPPORTUNITY_PRD_SECTION_REVIEW(code, key),
        method: HttpMethod.POST,
        body,
      }),
      invalidatesTags: (_r, error) => (error ? [] : all),
    }),
    addHubSection: builder.mutation<
      { added: boolean; started: boolean; pieceKey: string },
      { ideaId: string; ideaPieceId: string }
    >({
      query: ({ ideaId, ideaPieceId }) => ({
        url: P.IDEA_ADD_SECTION(ideaId, ideaPieceId),
        method: HttpMethod.POST,
      }),
      invalidatesTags: (_r, error) => (error ? [] : all),
    }),
    getHubLeaderOptions: builder.query<{ people: HubLeaderOption[] }, string>({
      query: code => ({ url: P.OPPORTUNITY_LEADER_OPTIONS(code), method: HttpMethod.GET }),
      providesTags: all,
    }),
    chooseHubLeader: builder.mutation<HubOpportunity, { code: string; leaderUserId: number }>({
      query: ({ code, leaderUserId }) => ({
        url: P.OPPORTUNITY_LEADER(code),
        method: HttpMethod.POST,
        body: { leaderUserId },
      }),
      invalidatesTags: (_r, error) => (error ? [] : all),
    }),
    // ── Chunk 10d: a Hub-born Opportunity ──
    getHubGoals: builder.query<{ goals: { id: string; name: string }[] }, void>({
      query: () => ({ url: P.ROADMAP_GOALS, method: HttpMethod.GET }),
    }),
    patchHubOpportunity: builder.mutation<
      HubOpportunity,
      {
        code: string;
        patch: {
          title?: string;
          goalId?: string | null;
          plannedMonth?: string | null;
          size?: string | null;
        };
      }
    >({
      query: ({ code, patch }) => ({
        url: P.OPPORTUNITY(code),
        method: HttpMethod.PATCH,
        body: patch,
      }),
      invalidatesTags: (_r, error) => (error ? [] : all),
    }),
    hubOpportunityAction: builder.mutation<
      HubOpportunity,
      {
        code: string;
        action:
          | "stage"
          | "mark-released"
          | "not-pursuing"
          | "reopen"
          | "archive"
          | "unarchive"
          | "leader/hand-over"
          | "leader/remove";
        body?: Record<string, unknown>;
      }
    >({
      query: ({ code, action, body }) => ({
        url: P.OPPORTUNITY_ACTION(code, action),
        method: HttpMethod.POST,
        body: body ?? {},
      }),
      invalidatesTags: (_r, error) => (error ? [] : all),
    }),
    /** 12-30: change an approved PRD's bet. It waits for the product owner, unless you are one. */
    changeHubBet: builder.mutation<HubOpportunity, { code: string; change: HubBetChangeInput }>({
      query: ({ code, change }) => ({
        url: P.OPPORTUNITY_ACTION(code, "bet-change"),
        method: HttpMethod.POST,
        body: change,
      }),
      invalidatesTags: (_r, error) => (error ? [] : all),
    }),
    takeBackHubBetChange: builder.mutation<HubOpportunity, string>({
      query: code => ({
        url: P.OPPORTUNITY_ACTION(code, "bet-change"),
        method: HttpMethod.DELETE,
      }),
      invalidatesTags: all,
    }),
    /** 12-23: puts it at a place (it stays there), or null hands it back to the Hub agent. */
    orderHubOpportunity: builder.mutation<
      { ok: boolean },
      { code: string; position: number | null }
    >({
      query: ({ code, position }) => ({
        url: P.OPPORTUNITY_ACTION(code, "order"),
        method: HttpMethod.POST,
        body: { position },
      }),
      invalidatesTags: (_r, error) => (error ? [] : all),
    }),
    // ── 12-15: Send to Builder ──
    getHubBuilderOptions: builder.query<
      {
        repos: { repo: string; description: string }[];
        proposed?: string[];
        mayBuild: boolean;
        linked: string | null;
      },
      string
    >({
      query: code => ({ url: P.OPPORTUNITY_ACTION(code, "builder"), method: HttpMethod.GET }),
    }),
    sendHubToBuilder: builder.mutation<
      { sessionId: string; created: boolean; openingMessage: string | null },
      { code: string }
    >({
      // 12-15: no repos: Builder's own plan picks them.
      query: ({ code }) => ({
        url: P.OPPORTUNITY_ACTION(code, "builder"),
        method: HttpMethod.POST,
        body: {},
      }),
      invalidatesTags: (_r, error) => (error ? [] : all),
    }),
    getHubPeople: builder.query<{ people: HubPerson[] }, string>({
      query: code => ({ url: P.OPPORTUNITY_ACTION(code, "people"), method: HttpMethod.GET }),
    }),
    getHubComments: builder.query<{ comments: HubComment[] }, string>({
      query: code => ({ url: P.OPPORTUNITY_ACTION(code, "comments"), method: HttpMethod.GET }),
      providesTags: all,
    }),
    postHubComment: builder.mutation<
      { comment: HubComment },
      { code: string; body: string; mentionUserIds: number[] }
    >({
      query: ({ code, body, mentionUserIds }) => ({
        url: P.OPPORTUNITY_ACTION(code, "comments"),
        method: HttpMethod.POST,
        body: { body, mentionUserIds },
      }),
      invalidatesTags: (_r, error) => (error ? [] : all),
    }),
  }),
});

export const {
  useGetHubRoadmapQuery,
  useGetHubOpportunityQuery,
  useGetHubBuilderOptionsQuery,
  useSendHubToBuilderMutation,
  useGetHubOpportunityDocumentQuery,
  useGetHubOpportunityPrdQuery,
  useGetHubPrdDocumentQuery,
  useWriteHubPrdDocumentMutation,
  useEditHubPrdSectionMutation,
  useReviewHubPrdSectionMutation,
  useAddHubSectionMutation,
  useGetHubLeaderOptionsQuery,
  useChooseHubLeaderMutation,
  useGetHubGoalsQuery,
  usePatchHubOpportunityMutation,
  useHubOpportunityActionMutation,
  useChangeHubBetMutation,
  useTakeBackHubBetChangeMutation,
  useOrderHubOpportunityMutation,
  useGetHubPeopleQuery,
  useGetHubCommentsQuery,
  usePostHubCommentMutation,
} = productHubRoadmapApi;
