import React from "react";

import { Link, useLocation } from "react-router-dom";

import { useGetStrategyAgentStateQuery } from "@api";

import { hubPath, hubTabFor } from "../hubRoutes";
import { HUB_STRATEGY_POLL_MS, useHubStrategy, useStrategyView } from "./access";
import { strategyHubCopy as c } from "./copy";

/**
 * Strategy's views in the Hub panel (board HubStrategy): the Hub has no underline tabs, so a page
 * with views lists them here, the way the Manual lists its pages. Questions carries the owner's
 * count of questions waiting. On a phone the same list sits at the top of the page.
 */
export const StrategyPane: React.FC<{ onNavigate?: () => void; phone?: boolean }> = ({
  onNavigate,
  phone = false,
}) => {
  const { pathname } = useLocation();
  const { isOwner, views } = useHubStrategy();
  const current = useStrategyView(views);
  const onStrategy = hubTabFor(pathname) === "strategy";
  const { data: state } = useGetStrategyAgentStateQuery(undefined, {
    skip: !isOwner,
    pollingInterval: HUB_STRATEGY_POLL_MS,
    skipPollingIfUnfocused: true,
  });
  const waiting = isOwner ? (state?.badge?.count ?? 0) : 0;

  return (
    <div
      data-testid="hub-strategy-pane"
      className={`flex min-h-0 flex-col ${phone ? "border-0 border-b border-solid border-border-light bg-white" : "flex-1 border-0 border-t border-solid border-border-light"}`}
    >
      <h2 className="m-0 px-[18px] pb-1.5 pt-2.5 text-xs font-semibold text-typography-700">
        {c.heading}
      </h2>
      <ul className="m-0 list-none overflow-y-auto p-0 pb-1">
        {views.map(view => {
          const lit = onStrategy && view === current;
          return (
            <li key={view}>
              <Link
                to={hubPath.strategy(view === views[0] ? undefined : view)}
                onClick={onNavigate}
                aria-current={lit ? "page" : undefined}
                data-testid={`hub-strategy-view-${view}`}
                className={`flex items-center gap-2 border-0 border-l-[3px] border-solid px-[15px] py-2 text-sm text-typography-900 no-underline ${
                  lit
                    ? "border-l-[#0f62fe] bg-[#edf5ff]"
                    : "border-l-transparent hover:bg-[#f4f4f4]"
                }`}
              >
                <span className="flex-1">{c.views[view]}</span>
                {view === "questions" && waiting > 0 && (
                  <span
                    aria-label={c.questionsWaiting(waiting)}
                    className="shrink-0 rounded-[10px] bg-[#da1e28] px-[7px] py-px text-xs font-semibold text-white"
                  >
                    {waiting}
                  </span>
                )}
              </Link>
            </li>
          );
        })}
      </ul>
      {!isOwner && (
        <p className="m-0 px-[18px] pb-3 pt-1 text-xs leading-normal text-typography-700">
          {c.readOnly}
        </p>
      )}
    </div>
  );
};
