import React from "react";

import type { HubBetPart, HubBetSide } from "@api/productHubShelf";

import { changeCopy as c, effortLabel } from "./copy";
import { dayLabel, goalOf, withUnit } from "./prdWords";

const ORDER: HubBetPart[] = ["metric", "goal", "who", "size"];

const valueOf = (part: HubBetPart, { bet, metric, effort }: HubBetSide): string => {
  const g = goalOf(bet, metric);
  return {
    metric: metric.name,
    goal: (g.to === null ? c.noNumber : withUnit(g.to, g.unit)) + c.by(dayLabel(bet.by)),
    who: bet.who,
    size: effortLabel[effort],
  }[part];
};

/** What a change alters, old above new, in words as well as weight. Nothing that stays is listed. */
export const ChangedParts: React.FC<{
  changed: HubBetPart[];
  before: HubBetSide;
  after: HubBetSide;
}> = ({ changed, before, after }) => (
  <dl className="m-0 flex flex-col gap-3" data-testid="hub-bet-changes">
    {ORDER.filter(p => changed.includes(p)).map(p => (
      <div key={p} className="flex flex-col gap-0.5">
        <dt className="text-xs text-typography-700">{c.parts[p]}</dt>
        <dd className="m-0 break-words text-sm text-typography-700">
          {c.was}: {valueOf(p, before)}
        </dd>
        <dd className="m-0 break-words text-sm font-semibold text-typography-900">
          {c.now}: {valueOf(p, after)}
        </dd>
      </div>
    ))}
  </dl>
);
