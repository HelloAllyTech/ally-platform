import { ApiEndpoints, HttpMethod, TAG_TYPES } from "@constants";

import { baseAPI } from "./baseApi";

/**
 * An idea's pieces, their criteria and evidence (docs/product-hub/chunks/chunk-05.md;
 * CHUNK-05-NOTES.md "API"). ally-be `src/product-hub/pieces`, `/v1/product-hub/ideas/:id/pieces*`.
 * Every route needs the per-user `product_hub` toggle and touches only the caller's own ideas. Code
 * decides each verdict and the lock; only a person reopens. Value lists mirror ally-be
 * `pieces.constants.ts`.
 *
 * Shares the ideas' cache tag: starting an interview or picking a type sets up pieces, and a piece
 * write changes My ideas' counts.
 */

export type HubPieceState = "open" | "locked";
export type HubRequirement = "required" | "required_if_ui" | "optional";
export type HubEvidenceKind = "answer" | "source";
export type HubGrade = "met" | "partly_met" | "missing";
export type HubVerdict = "met" | "partly_met" | "missing";
export type HubEvidenceRule = "answer" | "source" | "answer_and_source" | "two_sources";

export interface HubEvidence {
  id: string;
  kind: HubEvidenceKind;
  grade: HubGrade;
  quote: string | null;
  sourceRef: string | null;
  sourceLabel: string | null;
  linkedNote: { id: string; title: string | null } | null;
  recordedBy: "person" | "code_check" | "judge";
  recordedByName: string | null;
  recordedByCheck: string | null;
  counts: boolean;
  createdAt: string;
  withdrawn: { at: string; byName: string | null; reason: string | null } | null;
}

export interface HubCriterionState {
  key: string;
  label: string;
  check: string;
  required: boolean;
  evidenceRule: HubEvidenceRule;
  answeredBy: "idea_owner" | "expertise" | "piece_expertise";
  verdict: HubVerdict;
  shortfall: string | null;
  /** A met two-kinds-of-evidence check: by evidence, or by a plan to gather it (12-09). */
  settledBy?: { by: "evidence"; sources: string[] } | { by: "plan"; plan: string } | null;
  /** Whether the viewer's own answer counts for this check. */
  youAnswer: boolean;
  evidence: HubEvidence[];
}

export interface HubPieceEvent {
  id: string;
  kind: "locked" | "reopened" | "version_moved" | "reopen_proposed";
  actor: "person" | "code_check" | "judge" | "agent";
  actorName: string | null;
  actorCheck: string | null;
  detail: {
    criterionKeys?: string[];
    reason?: string;
    question?: string;
    from?: number;
    to?: number;
    state?: HubPieceState;
  };
  status: "open" | "accepted" | "declined" | null;
  decidedByName: string | null;
  decidedAt: string | null;
  at: string;
}

export interface HubIdeaPiece {
  id: string;
  piece: { id: string; key: string; name: string; agent: string };
  /** Its PRD section name (absent from an older ally-be: use the piece name). */
  section?: string;
  requirement: HubRequirement;
  needed: boolean | null;
  state: HubPieceState;
  lockedAt: string | null;
  criteriaVersion: number;
  newerVersion: number | null;
  canReopen: boolean;
  counts: {
    total: number;
    met: number;
    partlyMet: number;
    missing: number;
    required: number;
    requiredMet: number;
  };
  criteria: HubCriterionState[];
  otherEvidence: (HubEvidence & { criterionKey: string })[];
  proposals: HubPieceEvent[];
  history: HubPieceEvent[];
}

export interface HubIdeaPieces {
  ideaId: string;
  pinned: boolean;
  /** Why there are no pieces yet: closed, not started, no type, or not set up. */
  waitingFor: "closed" | "start" | "type" | "setup" | null;
  summary: { pinned: number; needed: number; locked: number };
  /** The agents that write a piece today; the page hides every other piece. */
  interviewAgents?: string[];
  /** Earlier ideas linked to this one as evidence. */
  linkedIdeas: { id: string; title: string }[];
  pieces: HubIdeaPiece[];
}

export interface HubPieceSummary {
  ideaId: string;
  locked: number;
  needed: number;
  pinned: number;
}

export interface HubEvidenceInput {
  criterionKey: string;
  kind: HubEvidenceKind;
  grade?: HubGrade;
  quote?: string;
  sourceRef?: string;
  sourceLabel?: string;
  linkedIdeaId?: string;
}

const tag = TAG_TYPES.PRODUCT_HUB_IDEAS;
const all = [tag];
/** Refetch only after a write that went through: a refused one changed nothing. */
const onSuccess = (_r: unknown, error: unknown) => (error ? [] : all);
const piece = (ideaId: string, pieceId: string, rest = "") =>
  `${ApiEndpoints.PRODUCT_HUB.IDEA_PIECE(ideaId, pieceId)}${rest}`;

export const productHubPiecesApi = baseAPI.injectEndpoints({
  endpoints: builder => ({
    getHubIdeaPieces: builder.query<HubIdeaPieces, string>({
      query: id => ({ url: ApiEndpoints.PRODUCT_HUB.IDEA_PIECES(id), method: HttpMethod.GET }),
      providesTags: all,
    }),
    getHubPieceSummaries: builder.query<HubPieceSummary[], void>({
      query: () => ({ url: ApiEndpoints.PRODUCT_HUB.PIECES_SUMMARY, method: HttpMethod.GET }),
      providesTags: all,
    }),
    setUpHubPieces: builder.mutation<HubIdeaPieces, string>({
      query: id => ({ url: ApiEndpoints.PRODUCT_HUB.IDEA_PIECES(id), method: HttpMethod.POST }),
      invalidatesTags: onSuccess,
    }),
    recordHubEvidence: builder.mutation<
      HubIdeaPieces,
      { ideaId: string; pieceId: string; body: HubEvidenceInput }
    >({
      query: ({ ideaId, pieceId, body }) => ({
        url: piece(ideaId, pieceId, "/evidence"),
        method: HttpMethod.POST,
        body,
      }),
      invalidatesTags: onSuccess,
    }),
    withdrawHubEvidence: builder.mutation<
      HubIdeaPieces,
      { ideaId: string; pieceId: string; evidenceId: string; reason?: string }
    >({
      query: ({ ideaId, pieceId, evidenceId, reason }) => ({
        url: piece(ideaId, pieceId, `/evidence/${encodeURIComponent(evidenceId)}`),
        method: HttpMethod.DELETE,
        body: { reason },
      }),
      invalidatesTags: onSuccess,
    }),
    setHubPieceNeeded: builder.mutation<
      HubIdeaPieces,
      { ideaId: string; pieceId: string; needed: boolean }
    >({
      query: ({ ideaId, pieceId, needed }) => ({
        url: piece(ideaId, pieceId, "/needed"),
        method: HttpMethod.PATCH,
        body: { needed },
      }),
      invalidatesTags: onSuccess,
    }),
    reopenHubPiece: builder.mutation<
      HubIdeaPieces,
      { ideaId: string; pieceId: string; criterionKeys: string[]; reason: string }
    >({
      query: ({ ideaId, pieceId, ...body }) => ({
        url: piece(ideaId, pieceId, "/reopen"),
        method: HttpMethod.POST,
        body,
      }),
      invalidatesTags: onSuccess,
    }),
    decideHubProposal: builder.mutation<
      HubIdeaPieces,
      { ideaId: string; pieceId: string; proposalId: string; accept: boolean }
    >({
      query: ({ ideaId, pieceId, proposalId, accept }) => ({
        url: piece(
          ideaId,
          pieceId,
          `/proposals/${encodeURIComponent(proposalId)}/${accept ? "accept" : "decline"}`,
        ),
        method: HttpMethod.POST,
      }),
      invalidatesTags: onSuccess,
    }),
    moveHubPieceToCurrent: builder.mutation<HubIdeaPieces, { ideaId: string; pieceId: string }>({
      query: ({ ideaId, pieceId }) => ({
        url: piece(ideaId, pieceId, "/move-to-current"),
        method: HttpMethod.POST,
      }),
      invalidatesTags: onSuccess,
    }),
  }),
});

export const {
  useGetHubIdeaPiecesQuery,
  useGetHubPieceSummariesQuery,
  useSetUpHubPiecesMutation,
  useRecordHubEvidenceMutation,
  useWithdrawHubEvidenceMutation,
  useSetHubPieceNeededMutation,
  useReopenHubPieceMutation,
  useDecideHubProposalMutation,
  useMoveHubPieceToCurrentMutation,
} = productHubPiecesApi;
