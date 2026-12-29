import { useGetHubNeedsYouCountQuery, useGetHubNeedsYouQuery } from "@api/productHubNeedsYou";

import { hubWatch } from "../hubLive";
import { useOtherWaitingCount } from "./decisionRows";
import { useShelf } from "../shelf/useShelf";

/**
 * 12-22: the one count of what waits on me, so the Decisions badge, Home's "N things need you"
 * and Decisions' "Card 1 of N" agree (Home said 18 beside a badge of 17). It counts cards as
 * Decisions shows them: a draft and its questions are one, bugs are left to their own tab, and the
 * agents' cards each count. Until what waits has loaded, `fallback` (the server's count) stands.
 */
export const useDecisionsTotal = (fallback: number): number => {
  const needs = useGetHubNeedsYouQuery(undefined, hubWatch(true, 120_000)).data;
  const others = useOtherWaitingCount();
  const count = useGetHubNeedsYouCountQuery(undefined, hubWatch(true, 120_000)).data as
    | { cards?: number }
    | undefined;
  const { shelf } = useShelf();
  // 12-29: what is on the shelf waits on a product owner; everyone else only reads it.
  const onShelf = shelf?.canDecide ? shelf.items.length : 0;
  return needs ? others + (count?.cards ?? 0) + onShelf : fallback;
};
