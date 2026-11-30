import { useGetRoadmapNeedsYouQuery } from "@api";
import type { RoadmapNeedsYouAgentEntry, RoadmapNeedsYouSummary } from "@types";

/**
 * What waits on you (US-40), from the Roadmap's one notice API. One cache entry shared by the
 * sidebar badge, the top tab, the phone's bottom bar and the Needs-you view; polled slowly because
 * the badge is on every page. An older server answered this route with the grouped inbox (an
 * array): that reads as nothing waiting rather than a wrong number.
 */
export const useRoadmapNeedsYou = (
  options: { skip?: boolean } = {},
): {
  summary: RoadmapNeedsYouSummary | undefined;
  count: number;
  agents: RoadmapNeedsYouAgentEntry[];
} => {
  const { data } = useGetRoadmapNeedsYouQuery(undefined, {
    pollingInterval: 60_000,
    skipPollingIfUnfocused: true,
    skip: options.skip,
  });
  const summary = data && !Array.isArray(data) && typeof data === "object" ? data : undefined;
  const count = typeof summary?.count === "number" && summary.count > 0 ? summary.count : 0;
  const agents = Array.isArray(summary?.agents) ? summary.agents : [];
  return { summary, count, agents };
};
