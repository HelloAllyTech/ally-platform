import type { HubIdea } from "@api/productHubIdeas";
import type { HubHeldBetDecision, HubNeedsYouItem } from "@api/productHubNeedsYou";
import type { HubPieceSummary } from "@api/productHubPieces";
import type { HubOpportunityRow, HubStage } from "@api/productHubRoadmap";

import { listCopy as c, oldRoadmapCopy } from "../copy";
import { hubPath } from "../hubRoutes";

/**
 * The left panel's one list under "Roadmap" (chunk 10d). Every chat is a note until it becomes an
 * Opportunity, so the list has two kinds: Notes and Opportunities. A small filter button beside the
 * picker narrows the kind picked. Built from what the Hub already serves: my ideas, the Roadmap
 * feed and Needs you. Another person's idea shows only once it is an Opportunity, or as a note
 * while a question on it waits on me (it opens Needs you, not the idea).
 */
export type ListKind = "notes" | "opps";
export const LIST_KINDS: ListKind[] = ["notes", "opps"];

export type StageTone = "grey" | "blue" | "red" | "green" | "teal" | "yellow";

/** A note is open (not started, or being asked about) or closed. */
export type NoteState = "open" | "closed";

export interface ListRow {
  /** The idea's id, or the Opportunity's code when the feed doesn't say its idea. */
  key: string;
  kind: ListKind;
  title: string;
  href: string;
  /** Addresses that mark this row open: its own, and for an Opportunity its interview. */
  opens: string[];
  stage: { label: string; tone: StageTone };
  /** An Opportunity's stage (chunk 10d); null for a note. */
  hubStage: HubStage | null;
  noteState: NoteState | null;
  meta: string;
  waiting: boolean;
  code: string | null;
  /** Raised or led by me. */
  mine: boolean;
  type: string | null;
  area: string | null;
  /** An Opportunity's leader: "none", "me", or `u:<id>`; null for a note. */
  leader: string | null;
  leaderName: string | null;
  plannedMonth: string | null;
  size: string | null;
  /** Released, Not pursuing, Archived or Closed: listed after every active row. */
  finished: boolean;
  /** Its latest activity, in ms: the order within active rows and within finished ones. */
  activity: number;
}

export interface ListSources {
  ideas: HubIdea[];
  feed: HubOpportunityRow[];
  /** Kept for the callers; a note's interview progress now shows on its own page, not here. */
  pieces?: HubPieceSummary[];
  needsYou: HubNeedsYouItem[];
  betDecisions: HubHeldBetDecision[];
  me: number | null;
}

/** An Opportunity's stage; an older ally-be sends none (read as To build). */
export const stageOf = (o: Pick<HubOpportunityRow, "stage">): HubStage => o.stage ?? "to_build";

/** An ISO time in ms; 0 when missing, so an older ally-be's rows keep their feed order. */
const ms = (...times: (string | null | undefined)[]) =>
  Math.max(0, ...times.map(t => (t ? Date.parse(t) || 0 : 0)));

const FINISHED: HubStage[] = ["released", "not_pursuing", "archived"];

/**
 * The row's tag. Released, Not pursuing and Archived say so and never ask for a leader (chunk 10d);
 * an Opportunity still to build or being built without a leader needs one.
 */
const oppStage = (o: HubOpportunityRow, me: number | null): ListRow["stage"] => {
  const stage = stageOf(o);
  if (o.status === "revisiting") return { label: c.revisiting(o.code), tone: "yellow" };
  if (FINISHED.includes(stage)) return { label: c.stageTag(o.code, stage), tone: "grey" };
  if (!o.leader) return { label: c.needsLeader(o.code), tone: "red" };
  if (stage === "building") return { label: c.stageTag(o.code, stage), tone: "blue" };
  if (me !== null && o.leader.userId === me) return { label: c.ledByYou(o.code), tone: "green" };
  return { label: c.ledBy(o.code, o.leader.name), tone: "teal" };
};

const join = (parts: (string | null | undefined)[]) => parts.filter(Boolean).join(" · ");

/**
 * Chunk 10d: active rows by latest activity, newest first, so a just-captured idea leads; then the
 * finished ones (Released, Not pursuing, Archived, Closed), newest first. A waiting row keeps its
 * red dot but doesn't jump the order. Ties keep the order they came in.
 */
const ordered = (rows: ListRow[]) =>
  rows
    .map((r, i) => ({ r, i }))
    .sort(
      (a, b) =>
        Number(a.r.finished) - Number(b.r.finished) || b.r.activity - a.r.activity || a.i - b.i,
    )
    .map(x => x.r);

/** Both kinds' rows, ordered, before any filter. */
export const buildLists = (s: ListSources): Record<ListKind, ListRow[]> => {
  const waitingIdeas = new Set([
    ...s.needsYou.map(i => i.ideaId),
    ...s.betDecisions.map(b => b.ideaId),
  ]);
  const mineIds = new Set(s.ideas.map(i => i.id));
  const oppIdeas = new Set(s.feed.map(o => o.ideaId).filter((v): v is string => !!v));

  const oppRow = (o: HubOpportunityRow): ListRow => {
    const raisedByMe = !!o.ideaId && mineIds.has(o.ideaId);
    const ledByMe = s.me !== null && o.leader?.userId === s.me;
    let leader = "none";
    if (o.leader) leader = ledByMe ? "me" : `u:${o.leader.userId}`;
    return {
      key: o.ideaId ?? o.code,
      kind: "opps",
      title: o.title,
      href: hubPath.opportunity(o.code),
      opens: [hubPath.opportunity(o.code), ...(raisedByMe ? [hubPath.idea(o.ideaId!)] : [])],
      stage: oppStage(o, s.me),
      hubStage: stageOf(o),
      noteState: null,
      meta: join([o.type, raisedByMe || !o.owner ? null : c.raisedBy(o.owner.name)]),
      waiting: !!o.youChoose || (!!o.ideaId && waitingIdeas.has(o.ideaId)),
      code: o.code,
      mine: raisedByMe || ledByMe,
      type: o.type,
      area: o.area,
      leader,
      leaderName: o.leader?.name ?? null,
      plannedMonth: o.plannedMonth ?? null,
      size: o.size ?? null,
      finished: FINISHED.includes(stageOf(o)),
      activity: ms(o.activityAt, o.updatedAt, o.becameAt),
    };
  };

  // A note: anything that isn't an Opportunity yet. Its interview's progress shows on its own page.
  const noteRow = (i: HubIdea): ListRow => {
    const closed = i.state === "closed";
    return {
      key: i.id,
      kind: "notes",
      title: i.title,
      href: hubPath.idea(i.id),
      opens: [hubPath.idea(i.id)],
      // Grey for a note that came from the old Roadmap, as for a closed one; blue for a new chat.
      stage: closed
        ? { label: c.noteClosed, tone: "grey" }
        : { label: c.note, tone: i.fromOldRoadmap ? "grey" : "blue" },
      hubStage: null,
      noteState: closed ? "closed" : "open",
      meta: join([
        i.type?.name,
        i.fromOldRoadmap ? oldRoadmapCopy.fromOld(i.fromOldRoadmap.code) : null,
      ]),
      waiting: waitingIdeas.has(i.id),
      code: null,
      mine: true,
      type: i.type?.name ?? null,
      area: i.area,
      leader: null,
      leaderName: null,
      plannedMonth: null,
      size: null,
      finished: closed,
      activity: ms(i.activityAt, i.updatedAt, i.createdAt),
    };
  };

  // A question or a bet decision on someone else's idea: it opens Needs you, where it is answered.
  const cardRow = (ideaId: string, title: string, owner: string | null): ListRow => ({
    key: ideaId,
    kind: "notes",
    title,
    href: hubPath.needsYou(),
    opens: [],
    stage: { label: c.note, tone: "blue" },
    hubStage: null,
    noteState: "open",
    meta: c.raisedBy(owner),
    waiting: true,
    code: null,
    mine: false,
    type: null,
    area: null,
    leader: null,
    leaderName: null,
    plannedMonth: null,
    size: null,
    finished: false,
    activity: 0,
  });

  const seen = new Set<string>();
  const notes = [
    // An idea that became an Opportunity is listed there; one the feed hasn't caught up with yet
    // stays a note until it does.
    ...s.ideas.filter(i => i.state !== "opportunity" || !oppIdeas.has(i.id)).map(noteRow),
    ...s.needsYou.map(i => cardRow(i.ideaId, i.ideaTitle, i.owner.name)),
    ...s.betDecisions.map(b => cardRow(b.ideaId, b.ideaTitle, b.ownerName)),
  ].filter(r => !oppIdeas.has(r.key) && !seen.has(r.key) && !!seen.add(r.key));
  return { notes: ordered(notes), opps: ordered(s.feed.map(oppRow)) };
};

/** What the filter button narrows. An empty list means "any". */
export interface ListFilters {
  mine: boolean;
  waiting: boolean;
  types: string[];
  areas: string[];
  /** Notes only. */
  noteStates: NoteState[];
  /** Opportunities only. */
  stages: HubStage[];
  leaders: string[];
  months: string[];
  sizes: string[];
}

export const NO_FILTERS: ListFilters = {
  mine: false,
  waiting: false,
  types: [],
  areas: [],
  noteStates: [],
  stages: [],
  leaders: [],
  months: [],
  sizes: [],
};

/** Notes start on Mine; Opportunities start without Released, Not pursuing and Archived. */
export const DEFAULT_FILTERS: Record<ListKind, ListFilters> = {
  notes: { ...NO_FILTERS, mine: true },
  opps: { ...NO_FILTERS, stages: ["to_build", "accepted", "building"] },
};

const any = <T>(picked: T[], value: T | null) =>
  !picked.length || (value !== null && picked.includes(value));

/**
 * Not pursuing and Archived show only when the Stage filter picks them, as the old Roadmap hid
 * Archived until asked (hub-fixes 12-10): with no stage picked, or after Clear, they stay out.
 */
export const HIDDEN_UNLESS_PICKED: HubStage[] = ["not_pursuing", "archived"];

const stageShown = (picked: HubStage[], stage: HubStage | null) =>
  picked.length ? stage !== null && picked.includes(stage) : !HIDDEN_UNLESS_PICKED.includes(stage!);

export const filterRows = (rows: ListRow[], f: ListFilters): ListRow[] =>
  rows.filter(
    r =>
      (!f.mine || r.mine) &&
      (!f.waiting || r.waiting) &&
      any(f.types, r.type) &&
      any(f.areas, r.area) &&
      (r.kind !== "notes" || any(f.noteStates, r.noteState)) &&
      (r.kind !== "opps" ||
        (stageShown(f.stages, r.hubStage) &&
          leaderPicked(f.leaders, r.leader) &&
          any(f.months, r.plannedMonth) &&
          any(f.sizes, r.size))),
  );

/** How many filter choices are on: the button's badge. */
export const filterCount = (f: ListFilters, kind: ListKind): number =>
  Number(f.mine) +
  Number(f.waiting) +
  f.types.length +
  f.areas.length +
  (kind === "notes"
    ? f.noteStates.length
    : f.stages.length + f.leaders.length + f.months.length + f.sizes.length);

export interface FilterOption {
  value: string;
  label: string;
}

const distinct = (values: (string | null)[]) =>
  [...new Set(values.filter((v): v is string => !!v))].sort((a, b) => a.localeCompare(b));

/**
 * The values each filter can take, from the rows of the kind picked (and any already picked).
 * Leaders are one option per name (hub-fixes 12-10): two accounts with one name ("Sandeep" #1 and
 * #208) read as one person here, and the option's value carries both ids (`u:1,208`).
 */
export const filterOptions = (rows: ListRow[], f: ListFilters) => {
  const byName = new Map<string, { ids: number[]; name: string }>();
  rows.forEach(r => {
    if (!r.leader?.startsWith("u:")) return;
    const id = Number(r.leader.slice(2));
    const name = r.leaderName ?? c.someone;
    const key = name.trim().toLowerCase();
    const p = byName.get(key) ?? { ids: [], name };
    if (!p.ids.includes(id)) p.ids.push(id);
    byName.set(key, p);
  });
  return {
    types: distinct([...rows.map(r => r.type), ...f.types]),
    areas: distinct([...rows.map(r => r.area), ...f.areas]),
    months: distinct([...rows.map(r => r.plannedMonth), ...f.months]),
    sizes: distinct([...rows.map(r => r.size), ...f.sizes]),
    leaders: [
      { value: "none", label: c.filters.needsLeader },
      { value: "me", label: c.filters.ledByMe },
      ...[...byName.values()]
        .map(p => ({ value: `u:${[...p.ids].sort((a, b) => a - b).join(",")}`, label: p.name }))
        .sort((a, b) => a.label.localeCompare(b.label)),
    ] as FilterOption[],
  };
};

/** A picked leader option matches a row's leader: "none", "me", or any id in `u:1,208`. */
const leaderPicked = (picked: string[], leader: string | null) =>
  !picked.length ||
  (leader !== null &&
    picked.some(
      v =>
        v === leader ||
        (v.startsWith("u:") &&
          leader.startsWith("u:") &&
          v.slice(2).split(",").includes(leader.slice(2))),
    ));

export const searchRows = (rows: ListRow[], q: string): ListRow[] => {
  const needle = q.trim().toLowerCase();
  if (!needle) return rows;
  return rows.filter(
    r => r.title.toLowerCase().includes(needle) || !!r.code?.toLowerCase().includes(needle),
  );
};

/** The kind and filters each person last chose, kept on this browser. */
export interface ListChoice {
  kind: ListKind;
  filters: Record<ListKind, ListFilters>;
}
export const DEFAULT_CHOICE: ListChoice = { kind: "notes", filters: DEFAULT_FILTERS };

const storageKey = (me: number | null) => `productHub.list.${me ?? "anon"}`;

const cleanFilters = (raw: unknown, kind: ListKind): ListFilters => {
  if (!raw || typeof raw !== "object") return DEFAULT_FILTERS[kind];
  const r = raw as Record<string, unknown>;
  const list = (k: string) =>
    Array.isArray(r[k])
      ? (r[k] as unknown[]).filter((v): v is string => typeof v === "string")
      : [];
  return {
    mine: r.mine === true,
    waiting: r.waiting === true,
    types: list("types"),
    areas: list("areas"),
    noteStates: list("noteStates") as NoteState[],
    stages: list("stages") as HubStage[],
    leaders: list("leaders"),
    months: list("months"),
    sizes: list("sizes"),
  };
};

// Parsed once per stored string, so the panel's two copies (desktop and phone drawer) share one
// object and useSyncExternalStore sees no change until something is saved.
let cache: { me: number | null; raw: string | null; value: ListChoice } | null = null;

export const readListChoice = (me: number | null): ListChoice => {
  let raw: string | null = null;
  try {
    raw = window.localStorage.getItem(storageKey(me));
  } catch {
    raw = null;
  }
  if (cache && cache.me === me && cache.raw === raw) return cache.value;
  let value = DEFAULT_CHOICE;
  if (raw) {
    try {
      const v = JSON.parse(raw) as { kind?: unknown; filters?: Record<string, unknown> };
      value = {
        kind: LIST_KINDS.includes(v.kind as ListKind) ? (v.kind as ListKind) : "notes",
        filters: {
          notes: cleanFilters(v.filters?.notes, "notes"),
          opps: cleanFilters(v.filters?.opps, "opps"),
        },
      };
    } catch {
      value = DEFAULT_CHOICE;
    }
  }
  cache = { me, raw, value };
  return value;
};

export const saveListChoice = (me: number | null, v: ListChoice) => {
  try {
    window.localStorage.setItem(storageKey(me), JSON.stringify(v));
  } catch {
    // Private mode: the choice lasts until the page reloads.
    cache = { me, raw: null, value: v };
  }
};
