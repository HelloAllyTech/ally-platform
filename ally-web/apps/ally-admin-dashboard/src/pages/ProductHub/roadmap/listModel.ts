import type { HubIdea } from "@api/productHubIdeas";
import type { HubHeldBetDecision, HubNeedsYouItem } from "@api/productHubNeedsYou";
import type { HubPieceSummary } from "@api/productHubPieces";
import type { HubOpportunityRow, HubStage } from "@api/productHubRoadmap";

import { listCopy as c, oldRoadmapCopy } from "../copy";
import { hubPath } from "../hubRoutes";

/**
 * The left panel's one list under "Roadmap" (board HubOppInList, HubListAll): six views in two
 * groups, rows of one style. Built from what the Hub already serves: my ideas, the Roadmap feed,
 * the pieces' summaries and Needs you. Another person's idea shows only once it is an Opportunity
 * (or, in Waiting on you, while a question on it waits on me: it opens Needs you, not the idea).
 */
export type ListView =
  | "mine"
  | "waiting"
  | "ledByMe"
  | "all"
  | "needsLeader"
  | "toBuild"
  | "building"
  | "released"
  | "notPursuing"
  | "archived"
  | "closed";

/** Chunk 10d: the Everyone group adds the five stages (board HubListAll). */
export const LIST_GROUPS: { key: "yours" | "everyone"; views: ListView[] }[] = [
  { key: "yours", views: ["mine", "waiting", "ledByMe"] },
  {
    key: "everyone",
    views: [
      "all",
      "needsLeader",
      "toBuild",
      "building",
      "released",
      "notPursuing",
      "archived",
      "closed",
    ],
  },
];
export const LIST_VIEWS: ListView[] = LIST_GROUPS.flatMap(g => g.views);

export type StageTone = "grey" | "blue" | "red" | "green" | "teal" | "yellow";

export interface ListRow {
  /** The idea's id, or the Opportunity's code when the feed doesn't say its idea. */
  key: string;
  title: string;
  href: string;
  /** Addresses that mark this row open: its own, and for an Opportunity its interview. */
  opens: string[];
  stage: { label: string; tone: StageTone };
  /** An Opportunity's stage (chunk 10d); null for an idea. */
  hubStage: HubStage | null;
  meta: string;
  waiting: boolean;
  code: string | null;
  /** Released, Not pursuing, Archived or Closed: listed after every active row (chunk 10d). */
  finished: boolean;
  /** Its latest activity, in ms: the order within active rows and within finished ones. */
  activity: number;
}

export interface ListSources {
  ideas: HubIdea[];
  feed: HubOpportunityRow[];
  pieces: HubPieceSummary[];
  needsYou: HubNeedsYouItem[];
  betDecisions: HubHeldBetDecision[];
  me: number | null;
}

/** An Opportunity's stage; an older ally-be sends none (read as To build). */
export const stageOf = (o: Pick<HubOpportunityRow, "stage">): HubStage => o.stage ?? "to_build";

/**
 * The row's tag. Released, Not pursuing and Archived say so and never ask for a leader (chunk 10d);
 * an Opportunity still to build or being built without a leader needs one.
 */
const oppStage = (o: HubOpportunityRow, me: number | null): ListRow["stage"] => {
  const stage = stageOf(o);
  if (o.status === "revisiting") return { label: c.revisiting(o.code), tone: "yellow" };
  if (stage === "released") return { label: c.stageTag(o.code, stage), tone: "grey" };
  if (stage === "not_pursuing" || stage === "archived") {
    return { label: c.stageTag(o.code, stage), tone: "grey" };
  }
  if (!o.leader) return { label: c.needsLeader(o.code), tone: "red" };
  if (stage === "building") return { label: c.stageTag(o.code, stage), tone: "blue" };
  if (me !== null && o.leader.userId === me) return { label: c.ledByYou(o.code), tone: "green" };
  return { label: c.ledBy(o.code, o.leader.name), tone: "teal" };
};

/** An ISO time in ms; 0 when missing, so an older ally-be's rows keep their feed order. */
const ms = (...times: (string | null | undefined)[]) =>
  Math.max(0, ...times.map(t => (t ? Date.parse(t) || 0 : 0)));

const FINISHED: HubStage[] = ["released", "not_pursuing", "archived"];

const join = (parts: (string | null | undefined)[]) => parts.filter(Boolean).join(" · ");

/** Builds every view's rows at once: the field's menu shows each one's count. */
export const buildViews = (s: ListSources): Record<ListView, ListRow[]> => {
  const waitingIdeas = new Set([
    ...s.needsYou.map(i => i.ideaId),
    ...s.betDecisions.map(b => b.ideaId),
  ]);
  const pieces = new Map(s.pieces.map(p => [p.ideaId, p]));
  const oppOf = new Map(s.feed.filter(o => o.ideaId).map(o => [o.ideaId!, o]));
  const mineIds = new Set(s.ideas.map(i => i.id));

  const oppRow = (o: HubOpportunityRow, everyone: boolean): ListRow => {
    const raisedByMe = !!o.ideaId && mineIds.has(o.ideaId);
    return {
      key: o.ideaId ?? o.code,
      title: o.title,
      href: hubPath.opportunity(o.code),
      opens: [hubPath.opportunity(o.code), ...(raisedByMe ? [hubPath.idea(o.ideaId!)] : [])],
      stage: oppStage(o, s.me),
      hubStage: stageOf(o),
      meta: everyone
        ? join([o.type, o.owner?.name, o.area])
        : join([o.type, raisedByMe || !o.owner ? null : c.raisedBy(o.owner.name)]),
      waiting: !!o.youChoose || (!!o.ideaId && waitingIdeas.has(o.ideaId)),
      code: o.code,
      finished: FINISHED.includes(stageOf(o)),
      activity: ms(o.activityAt, o.updatedAt, o.becameAt),
    };
  };

  const ideaRow = (i: HubIdea): ListRow => {
    const opp = i.state === "opportunity" ? oppOf.get(i.id) : undefined;
    if (opp) return oppRow(opp, false);
    const p = pieces.get(i.id);
    let stage: ListRow["stage"];
    if (i.state === "closed") stage = { label: c.closed, tone: "grey" };
    else if (i.state === "not_started") stage = { label: c.notStarted, tone: "grey" };
    else stage = { label: c.inInterview(p?.locked ?? 0, p?.needed ?? 0), tone: "blue" };
    return {
      key: i.id,
      title: i.title,
      href: hubPath.idea(i.id),
      opens: [hubPath.idea(i.id)],
      stage,
      hubStage: null,
      meta: join([
        i.type?.name,
        i.fromOldRoadmap ? oldRoadmapCopy.fromOld(i.fromOldRoadmap.code) : null,
      ]),
      waiting: waitingIdeas.has(i.id),
      code: null,
      finished: i.state === "closed",
      activity: ms(i.activityAt, i.updatedAt, i.createdAt),
    };
  };

  // A question or a bet decision on someone else's idea: it opens Needs you, where it is answered.
  const cardRow = (ideaId: string, title: string, owner: string | null): ListRow => ({
    key: ideaId,
    title,
    href: hubPath.needsYou(),
    opens: [],
    stage: { label: c.inInterview(0, 0), tone: "blue" },
    hubStage: null,
    meta: c.raisedBy(owner),
    waiting: true,
    code: null,
    finished: false,
    activity: 0,
  });

  // Chunk 10d: active rows by latest activity, newest first, so a just-captured idea leads; then
  // the finished ones (Released, Not pursuing, Archived, Closed), newest first. A waiting row keeps
  // its red dot but doesn't jump the order. Ties keep the order they came in.
  const ordered = (rows: ListRow[]) =>
    rows
      .map((r, i) => ({ r, i }))
      .sort(
        (a, b) =>
          Number(a.r.finished) - Number(b.r.finished) || b.r.activity - a.r.activity || a.i - b.i,
      )
      .map(x => x.r);

  const ledByMe = s.feed.filter(o => s.me !== null && o.leader?.userId === s.me);
  const mine = ordered([
    ...s.ideas.map(ideaRow),
    ...ledByMe.filter(o => !o.ideaId || !mineIds.has(o.ideaId)).map(o => oppRow(o, false)),
  ]);
  const everyone = ordered(s.feed.map(o => oppRow(o, true)));
  const seen = new Set<string>();
  const waiting = [
    ...mine.filter(r => r.waiting),
    ...everyone.filter(r => r.waiting),
    ...s.needsYou.map(i => cardRow(i.ideaId, i.ideaTitle, i.owner.name)),
    ...s.betDecisions.map(b => cardRow(b.ideaId, b.ideaTitle, b.ownerName)),
  ].filter(r => !seen.has(r.key) && !!seen.add(r.key));

  const inStage = (stage: HubStage) => everyone.filter(r => r.hubStage === stage);
  return {
    mine,
    waiting,
    ledByMe: ordered(ledByMe.map(o => oppRow(o, false))),
    // As the old Roadmap: All leaves out Archived, which has its own view.
    all: everyone.filter(r => r.hubStage !== "archived"),
    needsLeader: everyone.filter(r => r.stage.tone === "red"),
    toBuild: inStage("to_build"),
    building: inStage("building"),
    released: inStage("released"),
    notPursuing: inStage("not_pursuing"),
    archived: inStage("archived"),
    // Closed ideas are never another person's: only mine.
    closed: ordered(s.ideas.filter(i => i.state === "closed").map(ideaRow)),
  };
};

export const searchRows = (rows: ListRow[], q: string): ListRow[] => {
  const needle = q.trim().toLowerCase();
  if (!needle) return rows;
  return rows.filter(
    r => r.title.toLowerCase().includes(needle) || !!r.code?.toLowerCase().includes(needle),
  );
};

/** The view each person last chose, kept on this browser; Mine until they choose. */
const storageKey = (me: number | null) => `productHub.listView.${me ?? "anon"}`;
export const readListView = (me: number | null): ListView => {
  try {
    const v = window.localStorage.getItem(storageKey(me)) as ListView | null;
    return v && LIST_VIEWS.includes(v) ? v : "mine";
  } catch {
    return "mine";
  }
};
export const saveListView = (me: number | null, v: ListView) => {
  try {
    window.localStorage.setItem(storageKey(me), v);
  } catch {
    // Private mode: the view lasts until the page reloads.
  }
};
