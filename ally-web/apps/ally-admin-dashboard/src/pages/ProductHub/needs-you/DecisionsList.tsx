import React from "react";

import { Link, useSearchParams } from "react-router-dom";

import { useGetHubDraftQuestionsQuery } from "@api/productHubGenerator";
import type { HubNeedsYou } from "@api/productHubNeedsYou";
import {
  useGetHubMyDecisionsQuery,
  useSeenHubOwnerDecisionMutation,
} from "@api/productHubOwnerDecisions";

import { useBugsWaitingCount, useHubBugs } from "../bugs/useHubBugs";
import { hubAgentCopy, ownerDecisionCopy, shortDate } from "../copy";
import { homeNeeds, type HomeNeedKind } from "../home/HomeNeeds";
import { HubLoadingLine, hubWatch } from "../hubLive";
import { hubPath } from "../hubRoutes";
import { useHubSignedIn } from "../useHubSignedIn";

const d = ownerDecisionCopy.decisions;

/** Chunk 13g: `draftQuestion` and `generated` are the Hub agent's drafts. */
type Kind = "owner" | "assigned" | "draftQuestion" | "generated" | HomeNeedKind;

interface Row {
  id: string;
  kind: Kind;
  title: string;
  meta: string;
  at: string | null;
  to: string;
  action: string;
  /** Why it is mine, when it was passed or sent back to me. */
  why?: string | null;
  /** Assigned work: opening it clears its card. */
  seenId?: string;
}

const TONE: Record<Kind, string> = {
  owner: "bg-primary-50 text-primary-600",
  assigned: "bg-success-50 text-success-600",
  question: "bg-warning-50 text-warning-600",
  decision: "bg-primary-50 text-primary-600",
  edit: "bg-success-50 text-success-600",
  reply: "bg-gray-100 text-typography-900",
  ready: "bg-success-50 text-success-600",
  stuck: "bg-destructive-50 text-destructive-600",
  bug: "bg-destructive-50 text-destructive-600",
  draftQuestion: "bg-warning-50 text-warning-600",
  generated: "bg-primary-50 text-primary-600",
};

const ACTION: Record<Kind, string> = {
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
};

const oldestFirst = <T extends { at: string | null }>(list: T[]): T[] =>
  list
    .map((n, i) => ({ n, i }))
    .sort((a, b) => {
      if (!a.n.at || !b.n.at) return a.n.at ? -1 : b.n.at ? 1 : a.i - b.i;
      return a.n.at.localeCompare(b.n.at) || a.i - b.i;
    })
    .map(x => x.n);

/** The `?kind=` filter. */
export const DECISIONS_KIND_PARAM = "kind";

/**
 * 12-15 (plan.md HP11): Decisions, which replaces Needs you's overview. One list of everything that
 * waits on me, each row naming its kind (canvas "Decisions"): product owner decisions first, then
 * work assigned to me, then what Needs you always listed (questions, decisions, edits to review,
 * replies and mentions, ready to send again, stuck) and bugs waiting on a verdict. A kind filter
 * narrows it. Each row opens where the work is done.
 */
export const DecisionsList: React.FC<{
  data: HubNeedsYou;
  /** Rows answered in place a moment ago (their Undo still open). */
  hidden?: (id: string) => boolean;
  /** Needs you's own line for a question or decision: where it is from, and why me. */
  detail?: Map<string, { title: string; meta: string; why: string | null }>;
}> = ({ data, hidden, detail }) => {
  const { userId: me } = useHubSignedIn();
  const myQuery = useGetHubMyDecisionsQuery(null, hubWatch(true, 60_000));
  const mine = myQuery.data;
  const draftQuestions = useGetHubDraftQuestionsQuery(undefined, hubWatch(true, 60_000)).data;
  const bugsAllowed = useHubBugs().allowed;
  const bugsWaiting = useBugsWaitingCount();
  const [params, setParams] = useSearchParams();
  const [seen] = useSeenHubOwnerDecisionMutation();
  const rows: Row[] = [
    ...(mine?.owner ?? []).map(
      (r): Row =>
        r.origin === "agent" && r.generatedDraftId
          ? {
              id: `owner:${r.id}`,
              kind: "generated",
              title: r.title,
              meta: hubAgentCopy.decisions.generatedLine(shortDate(r.since) ?? ""),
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
              at: r.since,
              to: hubPath.ownerDecision(r.id),
              action: ACTION.owner,
            },
    ),
    // Chunk 13g: questions on drafts the Hub agent wrote, waiting on me.
    ...(draftQuestions ?? []).map(
      (q): Row => ({
        id: `draft-question:${q.questionId}`,
        kind: "draftQuestion",
        title: q.text,
        meta: hubAgentCopy.decisions.questionLine(q.draftTitle),
        at: q.since,
        to: hubPath.generatedDraft(q.draftId),
        action: ACTION.draftQuestion,
      }),
    ),
    ...(mine?.assigned ?? []).map(
      (r): Row => ({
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
    ...oldestFirst(homeNeeds(data, bugsAllowed ? bugsWaiting : 0, me)).map(
      (n): Row => ({
        id: n.id,
        kind: n.kind,
        title: n.kind === "ready" ? n.meta : (detail?.get(n.id)?.title ?? n.title),
        meta: n.kind === "ready" ? "" : (detail?.get(n.id)?.meta ?? n.meta),
        why: detail?.get(n.id)?.why ?? null,
        at: n.at,
        to: n.kind === "ready" && n.readyIdea ? hubPath.idea(n.readyIdea) : n.to,
        action: ACTION[n.kind],
      }),
    ),
  ];
  const listed = hidden ? rows.filter(r => !hidden(r.id)) : rows;
  const kinds = [...new Set(listed.map(r => r.kind))];
  const picked = params.get(DECISIONS_KIND_PARAM);
  const shown = picked ? listed.filter(r => r.kind === picked) : listed;
  // The product owner's rows come first: wait for them, so the count and the order don't jump.
  if (myQuery.isLoading) return <HubLoadingLine />;
  return (
    <section className="flex w-full flex-col gap-3" data-testid="hub-decisions">
      <div className="flex flex-wrap items-end gap-3">
        <div className="flex min-w-0 flex-[1_1_240px] flex-col gap-0.5">
          <h2 className="m-0 font-serif text-xl font-normal text-typography-900">
            {listed.length ? d.title(listed.length) : d.none}
          </h2>
          {listed.length > 0 && <p className="m-0 text-sm text-typography-700">{d.sub}</p>}
        </div>
        {kinds.length > 1 && (
          <label className="flex items-center gap-2 text-sm text-typography-700">
            {d.show}
            <select
              data-testid="hub-decisions-kind"
              value={picked ?? ""}
              onChange={e =>
                setParams(
                  p => {
                    const next = new URLSearchParams(p);
                    if (e.target.value) next.set(DECISIONS_KIND_PARAM, e.target.value);
                    else next.delete(DECISIONS_KIND_PARAM);
                    return next;
                  },
                  { replace: true },
                )
              }
              className="min-h-9 border border-solid border-border-light bg-white px-2 text-sm text-typography-900"
            >
              <option value="">{d.all}</option>
              {kinds.map(k => (
                <option key={k} value={k}>
                  {d.kinds[k]}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>
      {shown.length > 0 && (
        <ul className="m-0 flex list-none flex-col border border-solid border-border-light bg-white p-0">
          {shown.map(r => (
            <li
              key={r.id}
              data-testid="hub-decision-row"
              data-kind={r.kind}
              className="flex items-center gap-3 border-0 border-b border-solid border-border-light px-4 py-3 last:border-b-0"
            >
              <div className="flex min-w-0 flex-1 flex-col gap-1">
                <span className={`self-start px-2 py-0.5 text-xs font-medium ${TONE[r.kind]}`}>
                  {d.kinds[r.kind]}
                </span>
                <span
                  data-testid="hub-decision-title"
                  className="text-sm font-semibold text-typography-900 md:truncate max-md:line-clamp-2"
                  title={r.title}
                >
                  {r.title}
                </span>
                {r.meta && (
                  <span className="truncate text-xs text-typography-700" title={r.meta}>
                    {r.meta}
                  </span>
                )}
                {r.why && <span className="text-xs text-warning-600">{r.why}</span>}
              </div>
              <Link
                to={r.to}
                onClick={r.seenId ? () => void seen(r.seenId!) : undefined}
                className="flex min-h-9 shrink-0 items-center border border-solid border-primary-500 px-3.5 text-sm text-primary-500 no-underline hover:bg-primary-50"
              >
                {r.action}
              </Link>
            </li>
          ))}
        </ul>
      )}
      {listed.length > 0 && <p className="m-0 text-xs text-typography-700">{d.footer}</p>}
    </section>
  );
};
