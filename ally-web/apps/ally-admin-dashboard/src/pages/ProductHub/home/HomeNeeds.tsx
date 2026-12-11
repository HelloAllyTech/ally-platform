import React, { useState } from "react";

import { Link } from "react-router-dom";
import { toast } from "sonner";

import { hubErrorMessage } from "@api/productHub";
import { type HubNeedsYou, useAnswerHeldQuestionMutation } from "@api/productHubNeedsYou";
import {
  type HubLeaderOption,
  useChooseHubLeaderMutation,
  useGetHubLeaderOptionsQuery,
} from "@api/productHubRoadmap";

import { useBugsWaitingCount, useHubBugs } from "../bugs/useHubBugs";
import { AnsweredLine, useUndoableSend } from "../components/DecisionCard";
import { decisionCardCopy, homeCopy, needsYouCopy, roadmapCopy } from "../copy";
import { hubPath } from "../hubRoutes";
import { queueHref } from "../needs-you/NeedsOverview";
import { decisionTitle, splitNeeds } from "../needs-you/NeedsQueue";

const c = homeCopy.act;

/** Questions and decisions waiting on me (never updates), as Home's list counts them. */
export const waitingCount = (data: HubNeedsYou | undefined): number =>
  data
    ? data.items.length + (data.betDecisions?.length ?? 0) + splitNeeds(data).decisions.length
    : 0;

/** A row's kind, as its tag says it (canvas board 1). */
export type HomeNeedKind = "question" | "decision" | "bug";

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
  to: string;
}

/** The tag's colours (canvas board 1): yellow for a question, blue for a decision. */
const TAG_TONE: Record<HomeNeedKind, string> = {
  question: "bg-warning-50 text-warning-600",
  decision: "bg-primary-50 text-primary-600",
  bug: "bg-destructive-50 text-destructive-600",
};

/**
 * What needs me, quickest first: rows I can settle in one click (a recommended answer) before rows
 * that need opening; oldest first within each. No date goes last.
 */
export const homeNeeds = (data: HubNeedsYou, bugsWaiting: number): HomeNeed[] => {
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
        to: queueHref({ id: i.id, type: "question" }),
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
  ];
  const sorted = rows.sort(
    (x, y) =>
      Number(!(x.quick || x.leader)) - Number(!(y.quick || y.leader)) ||
      (x.at ?? "￿").localeCompare(y.at ?? "￿"),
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
  "max-w-[260px] shrink-0 cursor-pointer truncate border border-solid border-border-medium bg-white px-3 py-1.5 text-sm text-typography-900 hover:bg-background-secondary";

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
export const HomeNeeds: React.FC<{ data: HubNeedsYou }> = ({ data }) => {
  const bugsAllowed = useHubBugs().allowed;
  const bugsWaiting = useBugsWaitingCount();
  const rows = homeNeeds(data, bugsAllowed ? bugsWaiting : 0);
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

  // Everything that needs me, each bug counted (they share one row).
  const total = rows.filter(r => r.kind !== "bug").length + (bugsAllowed ? bugsWaiting : 0);
  if (!rows.length && !Object.keys(answered).length) return null;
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
        <span className="text-xs text-typography-700">{c.quickestFirst}</span>
        <Link to={hubPath.needsYou()} className="text-sm text-primary-500">
          {c.seeAll(total)}
        </Link>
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
              className="flex items-center gap-4 border-0 border-b border-solid border-border-light px-4 py-3 last:border-b-0"
            >
              <span className="w-[104px] shrink-0">
                <span className={`whitespace-nowrap px-2 py-0.5 text-xs ${TAG_TONE[row.kind]}`}>
                  {c.kind[row.kind]}
                </span>
              </span>
              <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className="truncate text-sm text-typography-900" title={row.title}>
                  {row.title}
                </span>
                {row.meta && (
                  <span className="truncate text-xs text-typography-700" title={row.meta}>
                    {row.meta}
                  </span>
                )}
              </span>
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
              <Link to={row.to} className="shrink-0 text-sm text-primary-500">
                {c.open}
              </Link>
            </li>
          ),
        )}
      </ul>
    </section>
  );
};
