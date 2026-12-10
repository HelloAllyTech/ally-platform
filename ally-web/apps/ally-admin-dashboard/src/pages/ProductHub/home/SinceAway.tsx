import React, { useState } from "react";

import { Link } from "react-router-dom";

import { type HubUpdate, useGetHubNeedsYouQuery } from "@api/productHubNeedsYou";

import { dayName, liveCopy, sinceCopy as c } from "../copy";
import { HubLoadFailed, HubLoadingLine, hubWatch } from "../hubLive";
import { hubPath } from "../hubRoutes";
import { decisionTitle, splitNeeds } from "../needs-you/NeedsQueue";

/** Updates that are things that moved without you; the rest are things for you to do. */
const MOVED: HubUpdate["kind"][] = ["answered", "withdrawn", "opportunity", "leading"];

const tone: Record<string, string> = {
  answered: "bg-[#24a148]",
  opportunity: "bg-[#24a148]",
  leading: "bg-primary-500",
  withdrawn: "bg-[#a8a8a8]",
};

const DAY = 86_400_000;

export interface FeedGroup {
  label: string;
  /** Unread: since you last looked. Older groups are de-emphasised. */
  fresh: boolean;
  updates: HubUpdate[];
}

/**
 * What moved without you, grouped: what you haven't read under "Since <its oldest day>", then
 * what you have, by age (earlier this week, last week, older). Newest first within each group.
 */
export const groupMoved = (updates: HubUpdate[], now = new Date()): FeedGroup[] => {
  const moved = updates
    .filter(u => MOVED.includes(u.kind))
    .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
  const unread = moved.filter(u => u.unread);
  const groups: FeedGroup[] = [];
  if (unread.length)
    groups.push({
      label: c.since(dayName(unread[unread.length - 1].createdAt, now)),
      fresh: true,
      updates: unread,
    });
  const buckets: [string, number][] = [
    [c.thisWeek, 7],
    [c.lastWeek, 14],
    [c.older, Infinity],
  ];
  let from = 0;
  for (const [label, days] of buckets) {
    const these = moved.filter(u => {
      if (u.unread) return false;
      const age = (now.getTime() - new Date(u.createdAt).getTime()) / DAY;
      return age >= from && age < days;
    });
    if (these.length) groups.push({ label, fresh: false, updates: these });
    from = days;
  }
  return groups;
};

const target = (u: HubUpdate): string =>
  u.opportunityCode
    ? hubPath.opportunity(u.opportunityCode)
    : u.ideaId
      ? hubPath.idea(u.ideaId)
      : hubPath.needsYou();

/**
 * Home's right column (canvas: Home · right column fills to the bottom). At the top, what only you
 * can answer: a card when something waits, a one-line quiet state when nothing does. Under it,
 * "Without you" stretches to the bottom of the column with a scrolling feed of what moved on your
 * ideas, from chunk 07's updates [FP-1430: the first screen shows that work moved]. With nothing
 * in it the card still fills the column, its quiet line at the top. There is no "all activity"
 * page, so no link to one [FP-1228]. On a phone the feed folds behind its header so the
 * conversation keeps the screen.
 */
export const SinceAway: React.FC<{ className?: string }> = ({ className = "" }) => {
  const { data, isLoading, isError, refetch } = useGetHubNeedsYouQuery(undefined, hubWatch(false));
  const groups = groupMoved(data?.updates ?? []);
  const fresh = groups.find(g => g.fresh)?.updates.length ?? 0;
  // Everything only I can answer, as Needs you counts it: questions, leader choices, bet decisions.
  const waiting: { ideaTitle: string }[] = [
    ...(data?.items ?? []),
    ...splitNeeds(data).decisions.map(u => ({ ideaTitle: decisionTitle(u) ?? u.text })),
    ...(data?.betDecisions ?? []),
  ];
  const waitingTitles = waiting
    .slice(0, 2)
    .map(i => i.ideaTitle)
    .join(" · ");
  const [open, setOpen] = useState(false);

  return (
    <aside data-testid="since-away" className={`flex min-h-0 min-w-0 flex-col gap-4 ${className}`}>
      {!data && isLoading ? (
        <HubLoadingLine className="shrink-0 border border-border-light bg-white px-4 py-2" />
      ) : !data && isError ? (
        <HubLoadFailed
          label={liveCopy.needsYouFailed}
          onRetry={refetch}
          className="shrink-0 border border-border-light bg-white px-4 py-2"
        />
      ) : waiting.length > 0 ? (
        <Link
          to={hubPath.needsYou()}
          className="flex shrink-0 items-center gap-3 border border-border-light border-l-[3px] border-l-[#da1e28] bg-white px-4 py-3 text-typography-900 no-underline hover:bg-[#f4f4f4]"
        >
          <span className="flex min-w-0 flex-1 flex-col">
            <span className="text-sm font-semibold">{c.needsYou(waiting.length)}</span>
            <span
              className="line-clamp-3 break-words text-xs text-typography-700"
              title={waitingTitles}
            >
              {waitingTitles}
            </span>
          </span>
          <span className="text-[13px] text-primary-500">{c.open}</span>
        </Link>
      ) : (
        <p
          title={c.needsYouNoneHint}
          className="m-0 shrink-0 border border-border-light bg-white px-4 py-2 text-[13px] text-typography-700"
        >
          {c.needsYouNone}
        </p>
      )}

      <section
        aria-label={c.label}
        className="flex min-h-0 flex-1 flex-col border border-border-light bg-white"
      >
        <h2 className="m-0 shrink-0 text-sm font-semibold text-typography-900">
          <button
            type="button"
            aria-expanded={open}
            onClick={() => setOpen(o => !o)}
            className="flex w-full items-center gap-2 border-0 bg-transparent px-4 pb-2 pt-3 text-left font-semibold text-typography-900 lg:pointer-events-none"
          >
            <span className="flex-1">{c.title}</span>
            {fresh > 0 && (
              <span className="text-xs font-normal text-typography-700">{c.fresh(fresh)}</span>
            )}
            <span aria-hidden className="text-typography-700 lg:hidden">
              {open ? "−" : "+"}
            </span>
          </button>
        </h2>
        <div
          className={`${open ? "flex" : "hidden"} relative max-h-[50vh] min-h-0 flex-1 flex-col overflow-y-auto lg:flex lg:max-h-none`}
        >
          {data && groups.length === 0 && (
            <p className="m-0 border-t border-border-light px-4 py-2.5 text-[13px] text-typography-700">
              {c.quiet}
            </p>
          )}
          {groups.map(g => (
            <div key={g.label} role="group" aria-label={g.label}>
              <div className="border-t border-border-light bg-[#fafafa] px-4 pb-1 pt-2 text-xs font-semibold text-typography-700">
                {g.label}
              </div>
              {g.updates.map(u => (
                <Link
                  key={u.id}
                  to={target(u)}
                  className={`flex items-start gap-2.5 border-t border-border-light px-4 py-2.5 no-underline hover:bg-[#f4f4f4] ${
                    g.fresh ? "text-typography-900" : "text-typography-700"
                  }`}
                >
                  <span
                    aria-hidden
                    className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${
                      g.fresh ? tone[u.kind] : "bg-[#c6c6c6]"
                    }`}
                  />
                  <span className="min-w-0 flex-1 text-sm">{u.text}</span>
                </Link>
              ))}
            </div>
          ))}
        </div>
      </section>
    </aside>
  );
};
