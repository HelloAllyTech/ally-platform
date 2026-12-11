import React, { useCallback, useEffect, useId, useRef, useState } from "react";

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

import { decisionCardCopy as dc, hubCopy, liveCopy, needsYouCopy as nc } from "../copy";
import { HubQueryState, hubWatch } from "../hubLive";
import { hubPath, hubTabFor } from "../hubRoutes";
import { useHubSignedIn } from "../useHubSignedIn";
import { NEEDS_KINDS, type NeedsKind, useNeedsKind, useReadOne } from "./needsLocal";

const p = hubCopy.panel;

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
 * "Your idea … is an Opportunity: OPP-0038. Choose its leader." (ally-be
 * `opportunity-generator.ts`): an update that only repeats a leader decision.
 */
export const asksForLeader = (u: HubUpdate): boolean =>
  u.kind === "opportunity" && /Choose its leader\.\s*$/.test(u.text);

/**
 * Needs you's decisions and its updates. ally-be lists the leader choices that wait on me by the
 * rule the Roadmap list's red dot uses, so they are the decisions. An older ally-be sends no list:
 * its `choose_leader` updates are the decisions, as before.
 *
 * Updates follow the bell's rule (SinceAway's `asksYou` / `missedUpdates`): what asks something of
 * me is never an update. `choose_leader`, `passed_to_you`, `sent_back` and `reminder` are left out
 * (the decisions and questions are shown as cards), and so is an `opportunity` update that ends
 * "Choose its leader." (board B folds it into its decision). Those come back as `folded`.
 */
const ASKS_YOU = new Set<HubUpdate["kind"]>([
  "choose_leader",
  "passed_to_you",
  "sent_back",
  "reminder",
]);

export const splitNeeds = (
  data: Pick<HubNeedsYou, "updates" | "leaderDecisions"> | undefined,
): { decisions: HubUpdate[]; updates: HubUpdate[]; folded: HubUpdate[] } => {
  const all = data?.updates ?? [];
  const decisions = data?.leaderDecisions
    ? data.leaderDecisions.map(leaderUpdate)
    : all.filter(isDecision);
  const folds = (u: HubUpdate) => ASKS_YOU.has(u.kind) || asksForLeader(u);
  return {
    decisions,
    updates: all.filter(u => !folds(u)),
    folded: all.filter(folds),
  };
};

/** The Opportunity's title, as ally-be quotes it in the update (`OPP-0142 "…" needs a leader…`). */
export const decisionTitle = (u: HubUpdate): string | null => /"([^"]+)"/.exec(u.text)?.[1] ?? null;

/** The DOM id of a waiting item's card on the Needs you page, for links to scroll to. */
export const needsCardId = (id: string) => `needs-${id}`;

export interface NeedsRow {
  id: string;
  kind: Exclude<NeedsKind, "all">;
  title: string;
  sub: string;
  at: string | null;
  bold: boolean;
  to: string;
  /** An update: ✓ marks it read in place. */
  update?: HubUpdate;
}

const age = (iso: string | null) => nc.ago(iso).replace(" ago", "");

const questionRow = (i: HubNeedsYouItem): NeedsRow => ({
  id: i.id,
  kind: "questions",
  title: i.question.text,
  sub: [
    i.sentBack
      ? nc.overview.sentBackBy(i.from.name ?? nc.someone)
      : p.passedThis(i.from.name ?? nc.someone),
    i.piece?.name ?? i.ideaTitle,
  ]
    .filter(Boolean)
    .join(" · "),
  at: i.heldSince,
  bold: true,
  to: `${hubPath.needsYou()}?${NEEDS_QUESTION_PARAM}=${encodeURIComponent(i.id)}`,
});

/** The product owner's "outside the strategy bets" decision. */
const betRow = (d: HubHeldBetDecision): NeedsRow => ({
  id: d.id,
  kind: "decisions",
  title: dc.needs.betTitle,
  sub: d.ideaTitle,
  at: d.createdAt,
  bold: true,
  to: `${hubPath.needsYou()}?${NEEDS_DECISION_PARAM}=${encodeURIComponent(d.id)}`,
});

const decisionRow = (u: HubUpdate): NeedsRow => {
  const code = decisionCode(u);
  return {
    id: u.id,
    kind: "decisions",
    title: code ? nc.decision.title(code) : u.text,
    sub: decisionTitle(u) ?? "",
    at: u.createdAt,
    bold: true,
    to: `${hubPath.needsYou()}?${NEEDS_DECISION_PARAM}=${encodeURIComponent(u.id)}`,
  };
};

/** Where an update's title goes: its Opportunity, else its idea. */
export const updateHref = (u: HubUpdate): string | null =>
  u.opportunityCode
    ? hubPath.opportunity(u.opportunityCode)
    : u.ideaId
      ? hubPath.idea(u.ideaId)
      : null;

const updateRow = (u: HubUpdate): NeedsRow => ({
  id: u.id,
  kind: "updates",
  title: u.text,
  sub: "",
  at: u.createdAt,
  bold: false,
  to: updateHref(u) ?? hubPath.needsYou(),
  update: u,
});

/** Everything waiting on me, as the panel and the page list it: newest first, updates last. */
export const needsRows = (data: HubNeedsYou | undefined, read: ReadonlySet<string>) => {
  const { decisions, updates } = splitNeeds(data);
  const newest = (x: NeedsRow, y: NeedsRow) => (y.at ?? "").localeCompare(x.at ?? "");
  const waiting = [
    ...(data?.items ?? []).map(questionRow),
    ...(data?.betDecisions ?? []).map(betRow),
    ...decisions.map(decisionRow),
  ].sort(newest);
  return [
    ...waiting,
    ...updates
      .filter(u => !read.has(u.id))
      .map(updateRow)
      .sort(newest),
  ];
};

const chevron = (
  <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden className="shrink-0">
    <path d="M2 4l4 4 4-4" fill="currentColor" className="text-typography-700" />
  </svg>
);

/** ✓ on an update: marks it read where it is. */
export const MarkReadButton: React.FC<{ onClick: () => void; size?: "sm" | "md" }> = ({
  onClick,
  size = "sm",
}) => (
  <button
    type="button"
    aria-label={dc.needs.markRead}
    title={dc.needs.markRead}
    onClick={onClick}
    className={`flex shrink-0 cursor-pointer items-center justify-center border border-solid border-border-medium bg-white text-sm font-semibold text-success-400 hover:bg-background-secondary ${
      size === "sm" ? "size-7" : "size-8"
    }`}
  >
    ✓
  </button>
);

/**
 * Needs you, as the left panel's middle (board C): the heading, then the same combobox the Roadmap
 * block uses, with All waiting, Questions, Decisions and Updates and their counts (typing searches
 * what's waiting), then the list. Rows say their kind on top; on Needs you a row scrolls to its
 * card on the page (board B); an update carries ✓ to mark it read without leaving the list.
 */
export const NeedsQueue: React.FC<{ onNavigate?: () => void }> = ({ onNavigate }) => {
  const query = useGetHubNeedsYouQuery(undefined, hubWatch(false));
  const { data } = query;
  // Hub-fixes 12-10: a failed read says so (with Retry), never "Nothing is waiting on you".
  const loaded = data !== undefined;
  const [params] = useSearchParams();
  const { pathname } = useLocation();
  const { userId: me } = useHubSignedIn();
  const [kind, setKind] = useNeedsKind(me);
  const { readIds, markRead } = useReadOne(me);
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

  const rows = needsRows(data, readIds);
  const waitingCount = rows.filter(r => r.kind !== "updates").length;
  // What's open: the asked-for question or decision.
  const openId = onPage
    ? (params.get(NEEDS_DECISION_PARAM) ?? params.get(NEEDS_QUESTION_PARAM) ?? null)
    : null;

  // The combobox, as the Roadmap block draws it.
  const [text, setText] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const wrapRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const listboxId = useId();
  const q = text.trim().toLowerCase();
  const named = NEEDS_KINDS.filter(k => dc.needs.kinds[k].toLowerCase().includes(q));
  const menu = q && named.length ? named : NEEDS_KINDS;
  const n = (k: NeedsKind) => (k === "all" ? rows.length : rows.filter(r => r.kind === k).length);
  const shown = rows
    .filter(r => kind === "all" || r.kind === kind)
    .filter(r => !q || named.length || `${r.title} ${r.sub}`.toLowerCase().includes(q));
  const close = useCallback(() => {
    setOpen(false);
    setActive(0);
  }, []);
  const pick = (k: NeedsKind) => {
    setKind(k);
    if (q && named.includes(k)) setText("");
    close();
    inputRef.current?.blur();
  };
  useEffect(() => {
    if (!open) return undefined;
    const onDown = (e: MouseEvent) => {
      if (!wrapRef.current?.contains(e.target as Node)) close();
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [open, close]);
  const onKey = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      close();
      inputRef.current?.blur();
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      setOpen(true);
      setActive(x => Math.min(x + 1, menu.length - 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive(x => Math.max(x - 1, 0));
    } else if (e.key === "Enter" && open) {
      e.preventDefault();
      if (q && !named.length) close();
      else pick(menu[active] ?? kind);
    }
  };

  return (
    <div data-testid="hub-panel-needs" className="flex min-h-0 flex-1 flex-col">
      <h2 className="m-0 shrink-0 px-[18px] pb-2 pt-3.5 text-xs font-semibold text-typography-700">
        {loaded ? dc.needs.heading(waitingCount) : p.needsYou}
      </h2>
      <div className="relative flex shrink-0 gap-1.5 border-0 border-b border-solid border-border-light px-4 pb-2.5">
        <div ref={wrapRef} className="min-w-0 flex-1">
          <div
            className={`flex h-9 cursor-text items-center border border-solid px-2.5 ${
              open
                ? "border-primary-500 bg-white ring-1 ring-inset ring-primary-500"
                : "border-border-medium bg-background-secondary"
            }`}
            onMouseDown={e => {
              if (e.target !== inputRef.current) {
                e.preventDefault();
                inputRef.current?.focus();
              }
            }}
          >
            <input
              ref={inputRef}
              role="combobox"
              aria-label={dc.needs.field}
              aria-expanded={open}
              aria-controls={open ? listboxId : undefined}
              aria-autocomplete="list"
              aria-activedescendant={open ? `${listboxId}-${menu[active]}` : undefined}
              data-testid="needs-field"
              value={open || text ? text : ""}
              placeholder={open ? dc.needs.placeholder : dc.needs.kinds[kind]}
              onFocus={() => {
                setOpen(true);
                setActive(q ? 0 : Math.max(0, NEEDS_KINDS.indexOf(kind)));
              }}
              onChange={e => {
                setText(e.target.value);
                setActive(0);
                setOpen(true);
              }}
              onKeyDown={onKey}
              className={`h-full min-w-0 flex-1 border-0 bg-transparent p-0 text-sm text-typography-900 outline-none ${
                open
                  ? "placeholder:text-neutral-400"
                  : "font-medium placeholder:text-typography-900"
              }`}
            />
            {!open && loaded && (
              <span className="mr-2 text-xs text-typography-500" data-testid="needs-count">
                {shown.length}
              </span>
            )}
            {chevron}
          </div>
          {open && (
            <div
              id={listboxId}
              role="listbox"
              aria-label={dc.needs.field}
              className="absolute left-4 right-4 top-9 z-10 border border-t-0 border-solid border-primary-500 bg-white pb-1.5 pt-0.5 shadow-[0_6px_14px_rgba(0,0,0,0.15)]"
            >
              {menu.map(k => (
                <div
                  key={k}
                  id={`${listboxId}-${k}`}
                  role="option"
                  aria-selected={k === kind}
                  tabIndex={-1}
                  onMouseDown={e => e.preventDefault()}
                  onClick={() => pick(k)}
                  onMouseEnter={() => setActive(menu.indexOf(k))}
                  className={`flex cursor-pointer px-3 py-[9px] text-sm ${
                    menu[active] === k ? "bg-gray-100" : ""
                  } ${k === kind ? "font-medium" : ""}`}
                >
                  <span className="flex-1">{dc.needs.kinds[k]}</span>
                  <span className="text-xs text-typography-500">{loaded ? n(k) : ""}</span>
                </div>
              ))}
              <div className="mt-1 border-0 border-t border-solid border-border-light px-3 pb-0.5 pt-2 text-xs text-typography-700">
                {dc.needs.hint}
              </div>
            </div>
          )}
        </div>
      </div>
      <ul className="relative m-0 min-h-0 flex-1 list-none overflow-y-auto p-0 py-1">
        {shown.length === 0 && (
          <li className="px-[18px] py-3 text-sm text-typography-700">
            <HubQueryState query={query} failed={liveCopy.needsYouFailed}>
              {q && !named.length ? dc.needs.noMatch(text.trim()) : p.needsNone[kind]}
            </HubQueryState>
          </li>
        )}
        {shown.map(r => {
          const lit = openId === r.id;
          return (
            <li
              key={`${r.kind}-${r.id}`}
              className={`flex items-start gap-2 border-0 border-l-[3px] border-solid py-[9px] pl-[13px] pr-3 ${
                lit
                  ? "border-primary-500 bg-primary-50"
                  : "border-transparent bg-white hover:bg-background-secondary"
              }`}
            >
              <Link
                to={r.to}
                onClick={onNavigate}
                aria-current={lit ? "true" : undefined}
                className="min-w-0 flex-1 text-typography-900 no-underline"
              >
                {/* Chunk 10d: kind above, the text wraps to three lines (then "…", full on
                    hover), and the idea or Opportunity below, wrapping too. */}
                <span className="block text-xs text-typography-500" data-testid="needs-row-kind">
                  {p.needsKind[r.kind]}
                </span>
                <span
                  className={`line-clamp-3 break-words text-base leading-5 ${r.bold ? "font-semibold" : "font-normal"}`}
                  title={r.title}
                  data-testid="needs-row-title"
                >
                  {r.title}
                </span>
                {r.sub && (
                  <span className="block break-words text-xs text-typography-700">{r.sub}</span>
                )}
              </Link>
              {r.update ? (
                <MarkReadButton onClick={() => markRead(r.id)} />
              ) : (
                <span className="whitespace-nowrap text-xs text-typography-500">{age(r.at)}</span>
              )}
            </li>
          );
        })}
      </ul>
      <p className="m-0 px-[18px] py-2 text-xs text-typography-700">{nc.dailyEmail}</p>
    </div>
  );
};
