import {
  type HubDraftQuestionRow,
  useGetHubAgentProposalsQuery,
  useGetHubCandidatesQuery,
  useGetHubDraftQuestionsQuery,
} from "@api/productHubGenerator";
import { type HubNeedsYou, useGetHubNeedsYouQuery } from "@api/productHubNeedsYou";
import {
  type HubDecisionWhy,
  useGetHubMyDecisionsQuery,
  useSeenHubOwnerDecisionMutation,
} from "@api/productHubOwnerDecisions";

import { hubAgentCopy, ownerDecisionCopy, shortDate } from "../copy";
import { homeNeeds, type HomeNeedKind } from "../home/HomeNeeds";
import { hubWatch } from "../hubLive";
import { hubPath } from "../hubRoutes";
import { useShelf } from "../shelf/useShelf";
import { useHubSignedIn } from "../useHubSignedIn";

const d = ownerDecisionCopy.decisions;

/** Chunk 13g: `draftQuestion` and `generated` are the Hub agent's drafts. */
export type DecisionKind =
  | "owner"
  | "assigned"
  | "draftQuestion"
  | "generated"
  | "candidate"
  | "proposal"
  | HomeNeedKind;

export interface DecisionRow {
  id: string;
  kind: DecisionKind;
  title: string;
  meta: string;
  at: string | null;
  to: string;
  action: string;
  /** Why it is mine, when it was passed or sent back to me. */
  why?: string | null;
  /** Assigned work: opening it clears its card. */
  seenId?: string;
  /** 12-22: what the card is about, so it reads without opening it. */
  context?: string | null;
  /** 12-22: what deciding it does, in a plain line. */
  hint?: string | null;
  /** 12-22: the answers it suggests, shown before Answer opens the full page. */
  suggested?: string[];
  /** 12-22 (Decisions redesign): a draft's card, its questions beside it. */
  draftId?: string;
  /** 12-24: a Hub agent's proposal: the draft whose sources show beside it. */
  sourcesOf?: string;
  /** A leader choice: the OPP code whose leader is picked. */
  leader?: string | null;
  /** 12-24: decided on the card itself (Accept, Reject), by this product owner decision. */
  decide?: { id: string; by: "agent" | "person"; from: string; fromId?: number | null };
  /** 12-28: why it stands where it does, and whether it was put off. */
  place?: HubDecisionWhy | null;
  notNow?: boolean;
}

/** 12-30 (owner): a PRD to decide is under PRDs; everything else that waits is under Questions. */
export const isPrdRow = (row: Pick<DecisionRow, "kind">): boolean =>
  row.kind === "owner" || row.kind === "generated";

/**
 * 12-22 (Decisions redesign): the tag each card carries, a word and a tone, never colour alone.
 * `sub` says which of a shared tag it is.
 */
export interface CardTag {
  tag: string;
  tone: string;
}

/** Decisions opens on the first card with a label (`?tag=Bug`). */
export const DECISIONS_TAG_PARAM = "tag";

/** 12-24 (owner): the label says what the item is and who it is from, never "Decision". */
export const cardTag = (row: Pick<DecisionRow, "kind" | "leader">): CardTag => {
  const t = d.tags;
  switch (row.kind) {
    case "candidate":
      return { tag: t.candidate, tone: "bg-primary-50 text-primary-600" };
    case "draftQuestion":
      return { tag: t.draftQuestion, tone: "bg-warning-50 text-warning-600" };
    case "generated":
      return { tag: t.generated, tone: "bg-primary-50 text-primary-600" };
    case "proposal":
      return { tag: t.proposal, tone: "bg-gray-100 text-typography-900" };
    case "owner":
      return { tag: t.owner, tone: "bg-success-50 text-success-600" };
    case "assigned":
      return { tag: t.assigned, tone: "bg-success-50 text-success-600" };
    case "question":
      return { tag: t.question, tone: "bg-warning-50 text-warning-600" };
    case "decision":
      return row.leader
        ? { tag: t.leader, tone: "bg-warning-50 text-warning-600" }
        : { tag: t.bet, tone: "bg-warning-50 text-warning-600" };
    case "bug":
      return { tag: t.bug, tone: "bg-destructive-50 text-destructive-600" };
    default:
      // edit, reply, ready, stuck.
      return {
        tag: t[row.kind],
        tone: "border border-solid border-border-light bg-white text-typography-900",
      };
  }
};

export const ACTION: Record<DecisionKind, string> = {
  owner: d.actions.decide,
  assigned: d.actions.open,
  question: d.actions.answer,
  decision: d.actions.decide,
  edit: d.actions.review,
  reply: d.actions.reply,
  ready: d.actions.send,
  stuck: d.actions.open,
  bug: d.actions.decide,
  draftQuestion: d.actions.answer,
  generated: d.actions.decide,
  candidate: d.actions.decide,
  proposal: d.actions.decide,
};

/** Why a draft's question is mine (the draft page says the same). */
export const draftQuestionWhy = (why: string | null | undefined): string =>
  why === "author"
    ? hubAgentCopy.question.whyAuthor
    : why === "expertise"
      ? hubAgentCopy.question.whyExpertise
      : why === "similar_work"
        ? hubAgentCopy.question.whySimilar
        : hubAgentCopy.question.whyOwner;

/** A draft's questions together, drafts in the order their first question came. */
const byDraft = (list: HubDraftQuestionRow[]): HubDraftQuestionRow[][] => {
  const groups = new Map<string, HubDraftQuestionRow[]>();
  for (const q of list) groups.set(q.draftId, [...(groups.get(q.draftId) ?? []), q]);
  return [...groups.values()];
};

const oldestFirst = <T extends { at: string | null }>(list: T[]): T[] =>
  list
    .map((n, i) => ({ n, i }))
    .sort((a, b) => {
      if (!a.n.at || !b.n.at) return a.n.at ? -1 : b.n.at ? 1 : a.i - b.i;
      return a.n.at.localeCompare(b.n.at) || a.i - b.i;
    })
    .map(x => x.n);

/**
 * 12-15 (plan.md HP11) and 12-19: everything that waits on me, as rows, oldest first within its
 * kind: product owner decisions first (12-28: the strongest first, as ally-be sorts them), then work assigned to me, then what Needs you always listed
 * (questions, decisions, edits to review, replies and mentions, ready to send again, stuck). Bugs
 * are not here (12-24): the Bugs tab counts and decides them. Decisions shows them one at a time (`NeedsHead`), never as a list.
 */
export const useDecisionRows = (
  data: HubNeedsYou | undefined,
  /** Rows answered in place a moment ago (their Undo still open). */
  hidden?: (id: string) => boolean,
  /** Needs you's own line for a question or decision: where it is from, and why me. */
  detail?: Map<string, { title: string; meta: string; why: string | null }>,
): { rows: DecisionRow[]; loading: boolean; markSeen: (id: string) => void } => {
  const { userId: me } = useHubSignedIn();
  const myQuery = useGetHubMyDecisionsQuery(null, hubWatch(true, 60_000));
  const mine = myQuery.data;
  const draftQuestions = useGetHubDraftQuestionsQuery(undefined, hubWatch(true, 60_000)).data;
  const { shelf, loading: shelfLoading } = useShelf();
  const [seen] = useSeenHubOwnerDecisionMutation();
  const rows: DecisionRow[] = [
    // 12-29: once the shelf is on, these are on it, three at a time.
    ...(shelf || shelfLoading ? [] : (mine?.owner ?? [])).map(
      (r): DecisionRow =>
        r.origin === "agent" && r.generatedDraftId
          ? {
              id: `owner:${r.id}`,
              kind: "generated",
              title: r.title,
              meta: hubAgentCopy.decisions.generatedLine(shortDate(r.since) ?? ""),
              context: r.summary || null,
              decide: { id: r.id, by: "agent", from: "" },
              sourcesOf: r.generatedDraftId,
              place: r.why,
              notNow: r.notNow,
              at: r.since,
              to: hubPath.generatedDraft(r.generatedDraftId),
              action: ACTION.generated,
            }
          : {
              id: `owner:${r.id}`,
              kind: "owner",
              title: r.title,
              meta:
                r.round > 1
                  ? d.sentAgainLine(r.from?.name ?? "")
                  : d.fromLine(r.from?.name ?? "", shortDate(r.since) ?? ""),
              // 12-22: sent again, the card says what was asked last time.
              context: r.earlierFeedback
                ? hubAgentCopy.decisions.earlierFeedback(r.earlierFeedback)
                : r.summary && r.summary.trim() !== r.title.trim()
                  ? r.summary
                  : null,
              decide: { id: r.id, by: "person", from: r.from?.name ?? "", fromId: r.from?.userId },
              place: r.why,
              notNow: r.notNow,
              at: r.since,
              to: hubPath.ownerDecision(r.id),
              action: ACTION.owner,
            },
    ),
    // Chunk 13g: questions on drafts the Hub agent wrote, waiting on me. 12-22: one card per
    // draft, its questions beside it (a question means little without its draft).
    ...byDraft(draftQuestions ?? []).map(
      (qs): DecisionRow => ({
        id: `draft:${qs[0].draftId}`,
        kind: "draftQuestion",
        title: qs[0].draftTitle,
        meta: hubAgentCopy.decisions.draftQuestionsLine(qs.length),
        context: qs[0].summary || null,
        draftId: qs[0].draftId,
        at: qs[0].since,
        to: hubPath.generatedDraft(qs[0].draftId),
        action: ACTION.draftQuestion,
      }),
    ),
    // 12-24: not what I accepted and gave to myself: I know about it already.
    ...(mine?.assigned ?? [])
      .filter(r => me === null || r.by.userId !== me)
      .map(
        (r): DecisionRow => ({
          id: `assigned:${r.id}`,
          kind: "assigned",
          title: [r.code, r.title].filter(Boolean).join(" · "),
          meta: d.acceptedBy(r.by.name ?? ""),
          at: r.since,
          to: r.code
            ? hubPath.opportunity(r.code)
            : r.ideaId
              ? hubPath.idea(r.ideaId)
              : hubPath.needsYou(),
          action: ACTION.assigned,
          seenId: r.id,
        }),
      ),
    // What Needs you listed keeps its order: oldest first, as Needs you sorted it.
    ...oldestFirst(data ? homeNeeds(data, 0, me) : []).map(
      (n): DecisionRow => ({
        id: n.id,
        kind: n.kind,
        title: n.kind === "ready" ? n.meta : (detail?.get(n.id)?.title ?? n.title),
        meta: n.kind === "ready" ? "" : (detail?.get(n.id)?.meta ?? n.meta),
        why: detail?.get(n.id)?.why ?? null,
        leader: n.leader,
        at: n.at,
        to: n.kind === "ready" && n.readyIdea ? hubPath.idea(n.readyIdea) : n.to,
        action: ACTION[n.kind],
      }),
    ),
  ];
  const listed = hidden ? rows.filter(r => !hidden(r.id)) : rows;
  return {
    rows: listed,
    loading: myQuery.isLoading || shelfLoading,
    markSeen: id => void seen(id),
  };
};

/**
 * How many cards wait besides the ones agents posted to the card table: what Needs you always
 * listed, the Hub agent's ideas and its suggestions, never a PRD (`usePrdWaitingCount`). Questions adds it to the card table's own
 * total, so "Card 1 of N" counts everything that waits on me.
 */
export const useOtherWaitingCount = (): number => {
  const needs = useGetHubNeedsYouQuery(undefined, hubWatch(false)).data;
  const { rows } = useDecisionRows(needs);
  const ideas = useGetHubCandidatesQuery(undefined, hubWatch(true, 60_000)).data?.candidates;
  const suggestions = useGetHubAgentProposalsQuery(undefined, hubWatch(true, 300_000)).data;
  return rows.filter(r => !isPrdRow(r)).length + (ideas?.length ?? 0) + (suggestions?.length ?? 0);
};
