import { FC } from "react";

import { en } from "@constants";
import { useRoadmapNeedsYou } from "@pages/Opportunity/access/useRoadmapNeedsYou";

/**
 * The Roadmap's badge: how many things wait on you (US-40), from the Roadmap's one notice API
 * (`GET /v1/roadmap/notifications?view=needs-you`) — ideas plus agent work that is not an idea yet.
 * The same cache entry the Needs you tab, the top tab and the phone's bottom bar read.
 */
export const RoadmapNavBadge: FC = () => {
  const { count } = useRoadmapNeedsYou();
  if (count === 0) return null;
  return (
    <span
      className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-primary-600 px-1.5 text-xs font-semibold text-white"
      aria-label={en.roadmapV2.mobile.forYouBadge(count)}
    >
      {count}
    </span>
  );
};
