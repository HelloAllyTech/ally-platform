import React from "react";

import { useGetStrategyAgentMeQuery, useGetStrategyAgentStateQuery } from "@api";

import { copy } from "../../../../ProductStrategy/copy";

const STATE_POLL_MS = 30_000;

/**
 * The owner's count on the Strategy tab: high-severity issues and drift (`state.badge`). Mounted by
 * the Roadmap's top tabs only for someone holding the `strategy_agent` toggle; `GET /me` still has
 * the last word on who the owner is, and nobody else ever reads the owner's state.
 */
export const StrategyTabBadge: React.FC = () => {
  const { data: me } = useGetStrategyAgentMeQuery();
  const isOwner = Boolean(me?.isOwner);
  const { data: state } = useGetStrategyAgentStateQuery(undefined, {
    skip: !isOwner,
    pollingInterval: STATE_POLL_MS,
    skipPollingIfUnfocused: true,
  });
  const count = isOwner ? (state?.badge?.count ?? 0) : 0;
  if (count <= 0) return null;
  return (
    <span
      className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-primary-600 px-1.5 text-xs font-semibold text-white"
      aria-label={copy.tabBadgeLabel(count)}
    >
      {count}
    </span>
  );
};
