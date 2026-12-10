import React, { useEffect, useRef, useState } from "react";

import { Link, useLocation, useSearchParams } from "react-router-dom";

import {
  type HubHeldBetDecision,
  type HubLeaderDecision,
  type HubNeedsYou,
  type HubNeedsYouItem,
  type HubUpdate,
  useGetHubNeedsYouQuery,
  useReadHubUpdatesMutation,
} from "@api/productHubNeedsYou";

import { hubCopy, liveCopy, needsYouCopy as nc } from "../copy";
import { HubQueryState, hubWatch } from "../hubLive";
import { hubPath, hubTabFor } from "../hubRoutes";
import { initialsOf } from "../useHubSignedIn";

const p = hubCopy.panel;

type Tab = "all" | "questions" | "decisions" | "updates";

/** Opening a question or a decision in Needs you: `?q=` for a question, `?d=` for a decision. */
export const NEEDS_QUESTION_PARAM = "q";
export const NEEDS_DECISION_PARAM = "d";

/** An update that asks something of me rather than telling me something. */
export const isDecision = (u: HubUpdate): boolean => u.kind === "choose_leader";

/**
 * The Opportunity an update names: ally-be's own `opportunityCode` (joined by id), else, for
 * updates written before that column, the code in the text outside the quoted title.
 */
export const decisionCode = (u: HubUpdate): string | null =>
  u.opportunityCode ?? /\bOPP-\d+\b/.exec(u.text.replace(/"[^"]*"/g, '""'))?.[0] ?? null;

/** A leader choice waiting on me, drawn as the `choose_leader` update it stands for. */
const leaderUpdate = (d: HubLeaderDecision): HubUpdate => ({
  id: `leader-${d.code}`,
  kind: "choose_leader",
  ideaId: d.ideaId,
  questionId: null,
  actorName: null,
  opportunityId: null,
  opportunityCode: d.code,
  text: d.text,
  unread: false,
  createdAt: d.since,
});

/**
 * Needs you's decisions and its other updates. ally-be lists the leader choices that wait on me
 * by the rule the Roadmap list's red dot uses, so they are the decisions; a `choose_leader`
 * update for one is not shown twice, and one already made is news. An older ally-be sends no
 * list: its `choose_leader` updates are the decisions, as before.
 */
export const splitNeeds = (
  data: Pick<HubNeedsYou, "updates" | "leaderDecisions"> | undefined,
): { decisions: HubUpdate[]; updates: HubUpdate[] } => {
  const all = data?.updates ?? [];
  if (!data?.leaderDecisions)
    return { decisions: all.filter(isDecision), updates: all.filter(u => !isDecision(u)) };
  const waiting = new Set(data.leaderDecisions.map(d => d.code));
  return {
    decisions: data.leaderDecisions.map(leaderUpdate),
    updates: all.filter(u => !isDecision(u) || !waiting.has(decisionCode(u) ?? "")),
  };
};

/** The Opportunity's title, as ally-be quotes it in the update (`OPP-0142 "…" needs a leader…`). */
export const decisionTitle = (u: HubUpdate): string | null => /"([^"]+)"/.exec(u.text)?.[1] ?? null;

interface Row {
  id: string;
  kind: Exclude<Tab, "all">;
  badge: string;
  dot: string;
  title: string;
  sub: string;
  age: string;
  bold: boolean;
  to: string;
  open: boolean;
}

const age = (iso: string | null) => nc.ago(iso).replace(" ago", "");

const questionRow = (i: HubNeedsYouItem, openId: string | null): Row => ({
  id: i.id,
  kind: "questions",
  badge: initialsOf(i.from.name ?? i.owner.name ?? "?"),
  dot: "bg-[#007d79] text-white",
  title: i.question.text,
  sub: [
    i.sentBack
      ? nc.overview.sentBackBy(i.from.name ?? nc.someone)
      : p.passedThis(i.from.name ?? nc.someone),
    i.piece?.name ?? i.ideaTitle,
  ]
    .filter(Boolean)
    .join(" · "),
  age: age(i.heldSince),
  bold: true,
  to: `${hubPath.needsYou()}?${NEEDS_QUESTION_PARAM}=${encodeURIComponent(i.id)}`,
  open: openId === i.id,
});

/** The product owner's "outside the strategy bets" decision: decided on the overview's card. */
const betRow = (d: HubHeldBetDecision): Row => ({
  id: d.id,
  kind: "decisions",
  badge: "?",
  dot: "bg-[#fcf4d6] text-[#8e6a00]",
  title: nc.bet.question(d.ideaTitle),
  sub: [nc.bet.title, d.ownerName].filter(Boolean).join(" · "),
  age: age(d.createdAt),
  bold: true,
  to: hubPath.needsYou(),
  open: false,
});

const updateRow = (u: HubUpdate, openId: string | null, decision = false): Row => {
  const code = decision ? decisionCode(u) : null;
  return {
    id: u.id,
    kind: decision ? "decisions" : "updates",
    badge: decision ? "✓" : u.actorName ? initialsOf(u.actorName) : "•",
    dot: decision
      ? "bg-[#defbe6] text-[#0e6027]"
      : u.actorName
        ? "bg-[#1192e8] text-white"
        : "bg-[#f4f4f4] text-typography-700",
    title: code ? nc.decision.title(code) : u.text,
    sub: decision ? [nc.overview.locked, decisionTitle(u)].filter(Boolean).join(" · ") : "",
    age: age(u.createdAt),
    bold: u.unread,
    to: decision
      ? `${hubPath.needsYou()}?${NEEDS_DECISION_PARAM}=${encodeURIComponent(u.id)}`
      : u.opportunityCode
        ? hubPath.opportunity(u.opportunityCode)
        : u.ideaId
          ? hubPath.idea(u.ideaId)
          : hubPath.needsYou(),
    open: openId === u.id,
  };
};

/**
 * Needs you, as the left panel's list (canvas: IdeasPane on Needs you; replaces NeedsPane): All,
 * Questions, Decisions and Updates with counts, the open one marked. Questions are the cards only
 * I can answer; decisions are Opportunities whose leader I choose; updates are what moved.
 */
export const NeedsQueue: React.FC<{ onNavigate?: () => void }> = ({ onNavigate }) => {
  const query = useGetHubNeedsYouQuery(undefined, hubWatch(false));
  const { data } = query;
  // Hub-fixes 12-10: a failed read says so (with Retry), never "Nothing is waiting on you".
  const loaded = data !== undefined;
  const [params] = useSearchParams();
  const { pathname } = useLocation();
  const [tab, setTab] = useState<Tab>("all");
  const [read] = useReadHubUpdatesMutation();
  const unread = data?.unread ?? 0;
  const onPage = hubTabFor(pathname) === "needsYou";

  // Seen once Needs you has been open a moment: the unread marks clear next time.
  const marked = useRef(false);
  useEffect(() => {
    if (!onPage || unread === 0 || marked.current) return undefined;
    marked.current = true;
    const t = setTimeout(
      () =>
        void read()
          .unwrap()
          .catch(() => undefined),
      3000,
    );
    return () => clearTimeout(t);
  }, [onPage, unread, read]);

  const items = data?.items ?? [];
  const { decisions, updates } = splitNeeds(data);
  // What's open: the asked-for question or decision. With neither, the page shows everything.
  const openId = onPage
    ? (params.get(NEEDS_DECISION_PARAM) ?? params.get(NEEDS_QUESTION_PARAM) ?? null)
    : null;
  const rows: Row[] = [
    ...items.map(i => questionRow(i, openId)),
    ...(data?.betDecisions ?? []).map(betRow),
    ...decisions.map(u => updateRow(u, openId, true)),
    ...updates.map(u => updateRow(u, openId)),
  ];
  const n = (t: Tab) => (t === "all" ? rows.length : rows.filter(r => r.kind === t).length);
  const shown = rows.filter(r => tab === "all" || r.kind === tab);
  const tabs: Tab[] = ["all", "questions", "decisions", "updates"];

  return (
    <div data-testid="hub-panel-needs" className="flex min-h-0 flex-1 flex-col">
      <div className="flex items-baseline gap-2 px-[18px] pb-1.5 pt-3.5">
        <h2 className="m-0 flex-1 text-xs font-semibold text-typography-700">{p.needsYou}</h2>
        {items.length > 0 && (
          <span className="text-xs text-typography-700">{p.needsSummary(items.length)}</span>
        )}
      </div>
      <div
        role="group"
        aria-label={p.needsYou}
        className="flex overflow-x-auto whitespace-nowrap border-0 border-b border-solid border-border-light px-2.5"
      >
        {tabs.map(t => (
          <button
            key={t}
            type="button"
            aria-pressed={tab === t}
            onClick={() => setTab(t)}
            className={`cursor-pointer border-0 bg-transparent px-1.5 py-2 text-[13px] ${
              tab === t
                ? "text-typography-900 shadow-[inset_0_-2px_0_#0f62fe]"
                : "text-typography-700"
            }`}
          >
            {p.needsTabs[t]} {loaded && <span className="text-xs text-[#6f6f6f]">{n(t)}</span>}
          </button>
        ))}
      </div>
      <ul className="relative m-0 min-h-0 flex-1 list-none overflow-y-auto p-0 py-1">
        {shown.length === 0 && (
          <li className="px-[18px] py-3 text-[13px] text-typography-700">
            <HubQueryState query={query} failed={liveCopy.needsYouFailed}>
              {p.needsNone[tab]}
            </HubQueryState>
          </li>
        )}
        {shown.map(r => (
          <li key={`${r.kind}-${r.id}`}>
            <Link
              to={r.to}
              onClick={onNavigate}
              aria-current={r.open ? "true" : undefined}
              className={`flex items-start gap-2.5 border-0 border-l-[3px] border-solid py-2.5 pl-[13px] pr-3.5 text-typography-900 no-underline ${
                r.open
                  ? "border-primary-500 bg-[#edf5ff]"
                  : "border-transparent bg-white hover:bg-[#f4f4f4]"
              }`}
            >
              <span
                aria-hidden
                className={`flex size-[26px] shrink-0 items-center justify-center rounded-full text-[11px] font-semibold ${r.dot}`}
              >
                {r.badge}
              </span>
              {/* Chunk 10d: kind above, the text wraps to three lines (then "…", full on
                  hover), and the idea or Opportunity below, wrapping too. */}
              <span className="min-w-0 flex-1">
                <span className="block text-xs text-[#6f6f6f]" data-testid="needs-row-kind">
                  {p.needsKind[r.kind]}
                </span>
                <span
                  className={`line-clamp-3 break-words text-[14px] leading-5 ${r.bold ? "font-semibold" : "font-normal"}`}
                  title={r.title}
                  data-testid="needs-row-title"
                >
                  {r.title}
                </span>
                {r.sub && (
                  <span className="block break-words text-xs text-typography-700">{r.sub}</span>
                )}
              </span>
              <span className="whitespace-nowrap text-xs text-[#6f6f6f]">{r.age}</span>
            </Link>
          </li>
        ))}
      </ul>
      <p className="m-0 px-[18px] py-2 text-xs text-typography-700">{nc.dailyEmail}</p>
    </div>
  );
};
