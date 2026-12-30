import React from "react";

import { type HubAgentToday, useGetHubAgentTodayQuery } from "@api/productHubGenerator";
import { useGetHubNeedsYouQuery } from "@api/productHubNeedsYou";

import { todayShortCopy as c } from "../copy";
import { hubWatch } from "../hubLive";
import { useShelf } from "../shelf/useShelf";

/** The groups named in the line; the rest are too small to help anyone. */
const NAMED = 3;

export const todayShortLine = (t: HubAgentToday): string | null => {
  if (!t.short) return null;
  const why =
    t.short === "evidence"
      ? t.leftOut.length
        ? c.leftOut(
            t.leftOut
              .slice(0, NAMED)
              .map(x => (c.kinds[x.kind] ?? c.kinds.other)(x.count))
              .join(", "),
          )
        : t.asking || t.stopped
          ? ""
          : c.nothing
      : c[t.short];
  return [
    c.count(t.sent, t.min),
    why,
    t.asking && c.asking(t.asking),
    t.stopped && c.stopped(t.stopped),
  ]
    .filter(Boolean)
    .join(" ");
};

/**
 * 12-25 (owner): on a day short of its least, how many the Hub agent proposed and why. Nothing on
 * any other day, while it still looks, or for someone who doesn't decide opportunities.
 * 12-30: and, when more questions wait than a day allows, how many. The first belongs with the PRDs,
 * the second with the questions (`only`).
 */
export const TodayShort: React.FC<{ only?: "prds" | "questions" }> = ({ only }) => {
  const { data } = useGetHubAgentTodayQuery(undefined, hubWatch(false));
  // 12-29: with the shelf there is no least a day, and the shelf says what comes next.
  const { shelf } = useShelf();
  const line = data && !shelf && only !== "questions" ? todayShortLine(data) : null;
  const day = useGetHubNeedsYouQuery(undefined, hubWatch(true, 120_000)).data?.questionDay;
  return (
    <>
      {line && (
        <p className="m-0 text-sm text-typography-700" data-testid="hub-today-short">
          {line}
        </p>
      )}
      {only !== "prds" && !!day?.waiting && (
        <p className="m-0 text-sm text-typography-700" data-testid="hub-questions-wait">
          {c.more(day.waiting, day.limit)}
        </p>
      )}
    </>
  );
};
