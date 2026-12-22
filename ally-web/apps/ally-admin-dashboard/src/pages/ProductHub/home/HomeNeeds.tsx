import React, { useState } from "react";

import { Link } from "react-router-dom";
import { toast } from "sonner";

import { hubErrorMessage } from "@api/productHub";
import {
  type HubEditToReview,
  type HubNeedsYou,
  useAnswerHeldQuestionMutation,
} from "@api/productHubNeedsYou";
import { useSendHubIdeaAgainMutation } from "@api/productHubOwnerDecisions";
import {
  type HubLeaderOption,
  type HubPrdSectionKey,
  useChooseHubLeaderMutation,
  useGetHubLeaderOptionsQuery,
  useHubOpportunityActionMutation,
  useReviewHubPrdSectionMutation,
} from "@api/productHubRoadmap";

import { useBugsWaitingCount, useHubBugs } from "../bugs/useHubBugs";
import { AnsweredLine, useUndoableSend } from "../components/DecisionCard";
import {
  decisionCardCopy,
  homeCopy,
  needsYouCopy,
  ownerDecisionCopy,
  roadmapCopy,
  workCopy,
} from "../copy";
import { hubPath } from "../hubRoutes";
import { decisionTitle, splitNeeds } from "../needs-you/needsModel";
import { queueHref, questionHref } from "../needs-you/NeedsOverview";
import { NEEDS_SHOW_PARAM } from "../needs-you/NeedsWork";
import { useHubSignedIn } from "../useHubSignedIn";

import type { DecisionGroup } from "./HomeDecisionGroups";

const c = homeCopy.act;

/** Questions and decisions waiting on me (never updates), as Home's list counts them. */
export const waitingCount = (data: HubNeedsYou | undefined): number =>
  data
    ? data.items.length +
      (data.betDecisions?.length ?? 0) +
      splitNeeds(data).decisions.length +
      (data.edits?.length ?? 0) +
      (data.replies?.length ?? 0) +
      (data.ready?.length ?? 0) +
      (data.stuck?.length ?? 0)
    : 0;

/** A row's kind, as its tag says it (canvas board 1). */
export type HomeNeedKind = "question" | "decision" | "bug" | "edit" | "reply" | "ready" | "stuck";

/** One thing that needs me, as a row of Home's list. */
export interface HomeNeed {
  id: string;
  kind: HomeNeedKind;
  title: string;
  meta: string;
  at: string | null;
  /** The answer one click gives (a question's recommended option); none means Open only. */
  quick: string | null;
  /** A leader choice's OPP code: one click makes its suggested person the leader. */
  leader: string | null;
  /** Revamp R7: an edit to review, which one click accepts. */
  edit?: HubEditToReview;
  /** Revamp R8: an idea one click makes an Opportunity. */
  readyIdea?: string;
  /** Revamp R8: a stuck Opportunity one click accepts for building, and its tag's days. */
  stuck?: { code: string; days: number };
  to: string;
}

/** The tag's colours (canvas board 1): yellow for a question, blue for a decision. */
const TAG_TONE: Record<HomeNeedKind, string> = {
  question: "bg-warning-50 text-warning-600",
  decision: "bg-primary-50 text-primary-600",
  bug: "bg-destructive-50 text-destructive-600",
  edit: "bg-success-50 text-success-600",
  ready: "bg-success-50 text-success-600",
  stuck: "bg-destructive-50 text-destructive-600",
  reply: "bg-gray-100 text-typography-900",
};

/**
 * What needs me, quickest first: rows I can settle in one click (a recommended answer) before rows
 * that need opening; oldest first within each. No date goes last.
 */
const oneClick = (r: HomeNeed) => !!(r.quick || r.leader || r.edit || r.readyIdea || r.stuck);

export const homeNeeds = (
  data: HubNeedsYou,
  bugsWaiting: number,
  me: number | null = null,
): HomeNeed[] => {
  const rows: HomeNeed[] = [
    ...data.items.map(
      (i): HomeNeed => ({
        id: i.id,
        kind: "question",
        title: i.question.text,
        meta: i.ideaTitle,
        at: i.heldSince,
        quick: i.question.options.find(o => o.recommended)?.label ?? null,
        leader: null,
        to: questionHref(i, me),
      }),
    ),
    ...(data.betDecisions ?? []).map(
      (b): HomeNeed => ({
        id: b.id,
        kind: "decision",
        title: needsYouCopy.bet.question(b.ideaTitle),
        meta: b.ownerName ?? "",
        at: b.createdAt,
        quick: null,
        leader: null,
        to: queueHref({ id: b.id, type: "decision" }),
      }),
    ),
    ...splitNeeds(data).decisions.map(
      (u): HomeNeed => ({
        id: u.id,
        kind: "decision",
        // "Who leads OPP-0034?", as the card asks it; the idea's title under it.
        title: u.opportunityCode ? decisionCardCopy.leader.question(u.opportunityCode) : u.text,
        meta: decisionTitle(u) ?? "",
        at: u.createdAt,
        quick: null,
        leader: u.opportunityCode,
        to: queueHref({ id: u.id, type: "decision" }),
      }),
    ),
    // Revamp R8 (canvas board 1): my ideas ready for their next step, and stuck Opportunities.
    ...(data.ready ?? []).map(
      (r): HomeNeed => ({
        id: `ready:${r.ideaId}`,
        kind: "ready",
        title: workCopy.readyLine,
        meta: r.title,
        at: r.since,
        quick: null,
        leader: null,
        readyIdea: r.ideaId,
        to: `${hubPath.idea(r.ideaId)}?draft=1`,
      }),
    ),
    ...(data.stuck ?? []).map(
      (o): HomeNeed => ({
        id: `stuck:${o.code}`,
        kind: "stuck",
        title: workCopy.stuckLine(o.days),
        meta: `${o.code} · ${o.title}`,
        at: o.since,
        quick: null,
        leader: null,
        stuck: { code: o.code, days: o.days },
        to: hubPath.opportunity(o.code),
      }),
    ),
    // Revamp R7 (canvas board 1): edits to review and replies waiting on me.
    ...(data.edits ?? []).map(
      (e): HomeNeed => ({
        id: `edit:${e.code}:${e.section}`,
        kind: "edit",
        title: workCopy.editTitle(e.heading),
        meta: [e.code, workCopy.editWhy(e.editedBy)].filter(Boolean).join(" · "),
        at: e.proposedAt,
        quick: null,
        leader: null,
        edit: e,
        to: `${hubPath.needsYou()}?${NEEDS_SHOW_PARAM}=edits`,
      }),
    ),
    ...(data.replies ?? []).map(
      (r): HomeNeed => ({
        id: `reply:${r.noteId}`,
        kind: "reply",
        title: `${r.from ?? workCopy.someone}: “${r.text}”`,
        meta: r.ideaTitle,
        at: r.at,
        quick: null,
        leader: null,
        to: `${hubPath.needsYou()}?${NEEDS_SHOW_PARAM}=replies`,
      }),
    ),
  ];
  const sorted = rows.sort(
    (x, y) =>
      Number(!oneClick(x)) - Number(!oneClick(y)) || (x.at ?? "￿").localeCompare(y.at ?? "￿"),
  );
  if (bugsWaiting > 0)
    sorted.push({
      id: "bugs",
      kind: "bug",
      title: c.bugs(bugsWaiting),
      meta: "",
      at: null,
      quick: null,
      leader: null,
      to: hubPath.bugs(),
    });
  return sorted;
};

const quickButton =
  "min-w-0 max-w-[260px] shrink cursor-pointer truncate border border-solid border-border-medium bg-white px-3 py-1.5 text-sm text-typography-900 hover:bg-background-secondary";

/**
 * A leader choice's one click: "Make <suggested> the leader", once the people are read (the same
 * read the full card makes, so it is shared). No suggestion, no button: Open is enough.
 */
const LeaderQuick: React.FC<{ code: string; onPick: (p: HubLeaderOption) => void }> = ({
  code,
  onPick,
}) => {
  const { data } = useGetHubLeaderOptionsQuery(code);
  const suggested = data?.people.find(p => p.suggested && !p.current);
  if (!suggested?.name) return null;
  return (
    <button
      type="button"
      onClick={() => onPick(suggested)}
      title={c.leaderHint}
      className={quickButton}
    >
      {roadmapCopy.leader.make(suggested.name)}
    </button>
  );
};

/**
 * Home's list of what needs me (canvas "Revamp · act first", board 1): a kind tag, one line and
 * where it comes from, the one-click answer when there is a recommended one, and Open. A one-click
 * answer folds to "✓ Answered: … · Undo" and waits `UNDO_MS` before it is sent [FP-1425].
 */
export const HomeNeeds: React.FC<{
  data: HubNeedsYou;
  /** 12-22: what waits in Decisions beyond these rows, one row per tag. */
  groups?: DecisionGroup[];
}> = ({ data, groups = [] }) => {
  const bugsAllowed = useHubBugs().allowed;
  const bugsWaiting = useBugsWaitingCount();
  const { userId: me } = useHubSignedIn();
  const rows = homeNeeds(data, bugsAllowed ? bugsWaiting : 0, me);
  const [answer] = useAnswerHeldQuestionMutation();
  const { schedule, undo, waiting } = useUndoableSend();
  const [answered, setAnswered] = useState<Record<string, string>>({});
  const drop = (id: string) =>
    setAnswered(m => {
      const next = { ...m };
      delete next[id];
      return next;
    });

  const [choose] = useChooseHubLeaderMutation();
  const quickLeader = (row: HomeNeed, code: string, person: HubLeaderOption) => {
    const name = person.name ?? roadmapCopy.leader.someoneElse;
    setAnswered(m => ({ ...m, [row.id]: roadmapCopy.leader.make(name) }));
    schedule(row.id, () =>
      choose({ code, leaderUserId: person.userId })
        .unwrap()
        .then(() => toast.success(roadmapCopy.leader.done(name)))
        .catch(e => {
          toast.error(hubErrorMessage(e, roadmapCopy.leader.failed));
          drop(row.id);
        }),
    );
  };

  const [review] = useReviewHubPrdSectionMutation();
  const quickEdit = (row: HomeNeed, e: HubEditToReview) => {
    setAnswered(m => ({ ...m, [row.id]: workCopy.accept }));
    schedule(row.id, () =>
      review({
        code: e.code,
        key: e.section as HubPrdSectionKey,
        choice: "hub",
        baseVersion: e.baseVersion,
      })
        .unwrap()
        .then(() => toast.success(workCopy.accepted))
        .catch(err => {
          toast.error(hubErrorMessage(err, workCopy.failed));
          drop(row.id);
        }),
    );
  };

  // HP11: a ready idea is one a product owner sent back and its creator settled again: send it.
  const [make] = useSendHubIdeaAgainMutation();
  const quickReady = (row: HomeNeed, ideaId: string) => {
    setAnswered(m => ({ ...m, [row.id]: ownerDecisionCopy.chat.sendAgain }));
    schedule(row.id, () =>
      make(ideaId)
        .unwrap()
        .then(() => toast.success(ownerDecisionCopy.chat.sentAgain))
        .catch(err => {
          toast.error(hubErrorMessage(err, workCopy.makeFailed));
          drop(row.id);
        }),
    );
  };

  const [act] = useHubOpportunityActionMutation();
  const quickStuck = (row: HomeNeed, code: string) => {
    setAnswered(m => ({ ...m, [row.id]: workCopy.acceptForBuilding }));
    schedule(row.id, () =>
      act({ code, action: "stage", body: { stage: "accepted" } })
        .unwrap()
        .then(() => toast.success(workCopy.acceptedForBuilding))
        .catch(err => {
          toast.error(hubErrorMessage(err, workCopy.acceptFailed));
          drop(row.id);
        }),
    );
  };

  const quickAnswer = (row: HomeNeed, label: string) => {
    setAnswered(m => ({ ...m, [row.id]: label }));
    schedule(row.id, () =>
      answer({ questionId: row.id, answer: label })
        .unwrap()
        .then(() => toast.success(needsYouCopy.thanks))
        .catch(e => {
          toast.error(hubErrorMessage(e, needsYouCopy.failed));
          drop(row.id);
        }),
    );
  };

  if (!rows.length && !groups.length && !Object.keys(answered).length) return null;
  return (
    <section
      aria-labelledby="home-needs-title"
      data-testid="home-needs"
      className="border border-solid border-border-light bg-white"
    >
      <div className="flex items-baseline gap-3 border-0 border-b border-solid border-border-light px-4 py-2.5">
        <h2 id="home-needs-title" className="m-0 flex-1 text-sm font-semibold text-typography-900">
          {c.listTitle}
        </h2>
        {/* 12-14: no "See all N": the list already holds every row, and the link landed on the
            Questions tab, empty when nothing but bugs and a ready idea waited. */}
        <span className="text-xs text-typography-700">{c.quickestFirst}</span>
      </div>
      <ul className="m-0 list-none p-0">
        {rows.map(row =>
          answered[row.id] ? (
            <li key={row.id} className="border-0 border-b border-solid border-border-light">
              <AnsweredLine
                text={`${answered[row.id]} · ${row.meta}`}
                title={row.title}
                onUndo={
                  waiting.has(row.id)
                    ? () => {
                        undo(row.id);
                        drop(row.id);
                      }
                    : undefined
                }
              />
            </li>
          ) : (
            <li
              key={row.id}
              data-testid="home-need"
              className="flex flex-wrap items-center gap-x-4 gap-y-2 border-0 border-b border-solid border-border-light px-4 py-3 last:border-b-0 md:flex-nowrap max-md:py-4"
            >
              {/* 12-15: on a phone the tag and title fill the first line, the actions the next.
                  12-18: there the tag sits above a title of up to two lines, so it reads whole. */}
              <span className="shrink-0 md:w-[104px] max-md:basis-full">
                <span className={`whitespace-nowrap px-2 py-0.5 text-xs ${TAG_TONE[row.kind]}`}>
                  {row.stuck ? c.stuckDays(row.stuck.days) : c.kind[row.kind]}
                </span>
              </span>
              <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span
                  className="text-sm text-typography-900 md:truncate max-md:line-clamp-2"
                  title={row.title}
                >
                  {row.title}
                </span>
                {row.meta && (
                  <span className="truncate text-xs text-typography-700" title={row.meta}>
                    {row.meta}
                  </span>
                )}
              </span>
              <span className="flex w-full min-w-0 items-center justify-end gap-4 md:w-auto md:shrink-0 max-md:justify-between">
                {row.quick && (
                  <button
                    type="button"
                    onClick={() => quickAnswer(row, row.quick!)}
                    title={c.quickHint(row.quick)}
                    className={quickButton}
                  >
                    {c.quick(row.quick)}
                  </button>
                )}
                {row.leader && (
                  <LeaderQuick code={row.leader} onPick={p => quickLeader(row, row.leader!, p)} />
                )}
                {row.edit && (
                  <button
                    type="button"
                    onClick={() => quickEdit(row, row.edit!)}
                    className={quickButton}
                  >
                    {workCopy.accept}
                  </button>
                )}
                {row.readyIdea && (
                  <button
                    type="button"
                    onClick={() => quickReady(row, row.readyIdea!)}
                    className={quickButton}
                  >
                    {workCopy.make}
                  </button>
                )}
                {row.stuck && (
                  <button
                    type="button"
                    onClick={() => quickStuck(row, row.stuck!.code)}
                    className={quickButton}
                  >
                    {workCopy.acceptForBuilding}
                  </button>
                )}
                <Link
                  to={row.to}
                  className="shrink-0 text-sm text-primary-500 max-md:ml-auto max-md:inline-flex max-md:min-h-11 max-md:items-center max-md:px-2"
                >
                  {row.kind === "reply" ? workCopy.reply : c.open}
                </Link>
              </span>
            </li>
          ),
        )}
        {groups.map(g => (
          <li
            key={`group:${g.tag}`}
            data-testid="home-decision-group"
            className="flex flex-wrap items-center gap-x-4 gap-y-2 border-0 border-b border-solid border-border-light px-4 py-3 last:border-b-0 md:flex-nowrap max-md:py-4"
          >
            <span className="shrink-0 md:w-[104px] max-md:basis-full">
              <span className={`whitespace-nowrap px-2 py-0.5 text-xs ${g.tone}`}>{g.tag}</span>
            </span>
            <span className="min-w-0 flex-1 text-sm text-typography-900 md:truncate">
              {g.label}
            </span>
            <Link
              to={g.to}
              className="shrink-0 text-sm text-primary-500 max-md:ml-auto max-md:inline-flex max-md:min-h-11 max-md:items-center max-md:px-2"
            >
              {c.open}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
};
