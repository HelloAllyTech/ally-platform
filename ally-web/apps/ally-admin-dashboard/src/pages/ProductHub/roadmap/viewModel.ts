import type { HubOpportunityRow } from "@api/productHubRoadmap";

import { roadmapCopy } from "../copy";

/**
 * The Roadmap's filters, shared by the left panel (the Opportunities list) and the Roadmap's
 * toolbar (which sets them). They live in the address so the panel, the page, a reload and a
 * shared link agree: `view`, `mine`, `area`, `type`, `leader`, `q`, and `open` for the Opportunity
 * shown beside the list.
 *
 * Opportunities have three statuses today (needs a leader, led, being revisited). Building,
 * Measuring and Shipped arrive with chunk 12: their buttons are drawn where the canvas puts them,
 * disabled and marked Coming soon, never with made-up counts.
 */
export type RoadmapView = "active" | "needsLeader" | "revisiting" | "all";

export const RM = {
  view: "view",
  mine: "mine",
  area: "area",
  type: "type",
  leader: "leader",
  q: "q",
  open: "open",
} as const;

const VIEWS: RoadmapView[] = ["active", "needsLeader", "revisiting", "all"];

export interface RoadmapFilters {
  view: RoadmapView;
  mine: boolean;
  area: string;
  type: string;
  /** A leader's user id, "none" for no leader yet, or "" for anyone. */
  leader: string;
  q: string;
}

export const readRoadmapFilters = (params: URLSearchParams): RoadmapFilters => {
  const v = params.get(RM.view) as RoadmapView | null;
  return {
    view: v && VIEWS.includes(v) ? v : "active",
    mine: params.get(RM.mine) === "1",
    area: params.get(RM.area) ?? "",
    type: params.get(RM.type) ?? "",
    leader: params.get(RM.leader) ?? "",
    q: params.get(RM.q) ?? "",
  };
};

export const inView = (row: HubOpportunityRow, view: RoadmapView): boolean => {
  switch (view) {
    case "all":
      return true;
    case "needsLeader":
      return row.status === "needs_leader";
    case "revisiting":
      return row.status === "revisiting";
    default:
      // Nothing ships yet (chunk 12), so every Opportunity not being revisited is active.
      return row.status !== "revisiting";
  }
};

/** Every filter but the view: what the view buttons count within. */
const matchesRest = (row: HubOpportunityRow, f: RoadmapFilters, me: number | null) => {
  const q = f.q.trim().toLowerCase();
  return (
    (!f.mine || (me !== null && row.leader?.userId === me)) &&
    (!f.area || row.area === f.area) &&
    (!f.type || row.type === f.type) &&
    (!f.leader ||
      (f.leader === "none" ? !row.leader : String(row.leader?.userId ?? "") === f.leader)) &&
    (!q || row.title.toLowerCase().includes(q) || row.code.toLowerCase().includes(q))
  );
};

export const filterRoadmap = (
  items: HubOpportunityRow[],
  f: RoadmapFilters,
  me: number | null,
): HubOpportunityRow[] => items.filter(i => inView(i, f.view) && matchesRest(i, f, me));

/** The view buttons with how many each holds under the other filters. */
export const roadmapViewCounts = (
  items: HubOpportunityRow[],
  f: RoadmapFilters,
  me: number | null,
): {
  view: RoadmapView | "building" | "measuring" | "shipped";
  label: string;
  n: number | null;
  urgent?: boolean;
  soon?: boolean;
}[] => {
  const rest = items.filter(i => matchesRest(i, f, me));
  const n = (v: RoadmapView) => rest.filter(i => inView(i, v)).length;
  const c = roadmapCopy.filters;
  const revisiting = n("revisiting");
  return [
    { view: "active", label: c.active, n: n("active") },
    { view: "needsLeader", label: c.needsLeader, n: n("needsLeader"), urgent: true },
    // Not on the canvas, but a real status: shown only while something is being revisited.
    ...(revisiting || f.view === "revisiting"
      ? [{ view: "revisiting" as const, label: c.revisiting, n: revisiting }]
      : []),
    { view: "building", label: c.building, n: null, soon: true },
    { view: "measuring", label: c.measuring, n: null, soon: true },
    { view: "shipped", label: c.shipped, n: null, soon: true },
    { view: "all", label: c.all, n: null },
  ];
};

export const viewLabel = (v: RoadmapView): string => roadmapCopy.filters[v];
