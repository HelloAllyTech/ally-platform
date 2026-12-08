import React from "react";

import { Link } from "react-router-dom";

import { type HubUpdate, useGetHubNeedsYouQuery } from "@api/productHubNeedsYou";

import { dayName, sinceCopy as c } from "../copy";
import { hubPath } from "../hubRoutes";

/** Updates that are things that moved without you; the rest are things for you to do. */
const MOVED: HubUpdate["kind"][] = ["answered", "withdrawn"];

const tone: Record<string, string> = { answered: "bg-[#24a148]", withdrawn: "bg-[#a8a8a8]" };

/**
 * Home's side column (canvas: "Since Tuesday, without you"). What moved on your ideas while you
 * were away, from chunk 07's updates you haven't read: answers to questions you passed, cards no
 * longer needed. "Since" is the oldest of them. Then a link to what only you can answer. Both
 * parts always show, with a short line when there's nothing, so the layout doesn't jump when
 * something arrives [FP-1430: the first screen shows that work moved].
 */
export const SinceAway: React.FC<{ className?: string }> = ({ className = "" }) => {
  const { data } = useGetHubNeedsYouQuery();
  const moved = (data?.updates ?? []).filter(u => u.unread && MOVED.includes(u.kind));
  const waiting = data?.items ?? [];
  const since = moved.reduce((a, u) => (u.createdAt < a ? u.createdAt : a), moved[0]?.createdAt);

  return (
    <div data-testid="since-away" className={`flex flex-col gap-4 ${className}`}>
      <section aria-label={c.label} className="flex flex-col border border-border-light bg-white">
        <h2 className="m-0 px-4 pb-2 pt-3 text-base font-semibold text-typography-900">
          {moved.length ? c.title(dayName(since!)) : c.titleQuiet}
        </h2>
        {moved.length === 0 && (
          <p className="m-0 border-t border-border-light px-4 py-2.5 text-[13px] text-typography-700">
            {c.quiet}
          </p>
        )}
        {moved.slice(0, 5).map(u => (
          <Link
            key={u.id}
            to={u.ideaId ? hubPath.idea(u.ideaId) : hubPath.needsYou()}
            className="flex items-start gap-2.5 border-t border-border-light px-4 py-2.5 text-typography-900 no-underline hover:bg-[#f4f4f4]"
          >
            <span aria-hidden className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${tone[u.kind]}`} />
            <span className="min-w-0 flex-1 text-sm">{u.text}</span>
            <span className="text-[13px] text-primary-500">{c.see}</span>
          </Link>
        ))}
      </section>
      {waiting.length > 0 ? (
        <Link
          to={hubPath.needsYou()}
          className="flex items-center gap-3 border border-border-light border-l-[3px] border-l-[#da1e28] bg-white px-4 py-3 text-typography-900 no-underline hover:bg-[#f4f4f4]"
        >
          <span className="flex min-w-0 flex-1 flex-col">
            <span className="text-sm font-semibold">{c.needsYou(waiting.length)}</span>
            <span className="truncate text-xs text-typography-700">
              {waiting
                .slice(0, 2)
                .map(i => i.ideaTitle)
                .join(" · ")}
            </span>
          </span>
          <span className="text-[13px] text-primary-500">{c.open}</span>
        </Link>
      ) : (
        <div className="flex flex-col border border-border-light bg-white px-4 py-3">
          <span className="text-sm text-typography-900">{c.needsYouNone}</span>
          <span className="text-xs text-typography-700">{c.needsYouNoneHint}</span>
        </div>
      )}
    </div>
  );
};
