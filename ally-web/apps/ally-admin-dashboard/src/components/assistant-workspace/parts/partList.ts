import type { AssistantChecklist, ChecklistItemId, ChecklistState } from "@api";
import type { CopilotModelParts } from "@types";

/**
 * PL1: the part list. Its rows come from the one map the server serves (MESH4's
 * `copilot-models/parts`), so the list, the Copilot's open part and the model tools can't disagree.
 * Its ✓ / ! marks come from the same checklist as "N left to do", so the marks and the count can't
 * disagree either: every checklist item belongs to exactly one place on the list.
 */
export type PartRowId =
  | "knowledge"
  | "instructions"
  | "lists"
  | "sessions"
  | "safety"
  | "languages"
  | "channels"
  | "people";

/** Where an item that is no part's own lives: the Settings button or Preview / Try it. */
export type BotWidePlace = "settings" | "preview";

export type PartPlace = PartRowId | BotWidePlace;

/** The map's screen parts → the list's rows (memory is the conversation's, so it sits in Sessions). */
const ROW_OF_SCREEN_PART: Readonly<Record<string, PartRowId>> = {
  knowledge: "knowledge",
  instructions: "instructions",
  lists: "lists",
  flows: "sessions",
  memory: "sessions",
  safety: "safety",
  languages: "languages",
  channels: "channels",
  people: "people",
};

export const PART_ROWS: readonly PartRowId[] = [
  "knowledge",
  "instructions",
  "lists",
  "sessions",
  "safety",
  "languages",
  "channels",
  "people",
];

/** Each checklist item's one place. A spec walks every item id so a new one can't go unplaced. */
export const ITEM_PLACE: Readonly<Record<ChecklistItemId, PartPlace>> = {
  name: "settings",
  answers: "knowledge",
  sources: "knowledge",
  learned: "knowledge",
  common_questions: "knowledge",
  lists: "lists",
  safety: "safety",
  safety_test: "safety",
  try_it: "preview",
  turn_on: "settings",
  who: "people",
  share: "channels",
  first_chat: "channels",
};

export const isDone = (state: ChecklistState): boolean => state === "done" || state === "noted";

export type PartMark = "done" | "needs" | null;

export interface PartRow {
  id: PartRowId;
  /** The map's parts in this row, in the map's order (a list row has one per list). */
  parts: CopilotModelParts["parts"];
  /** ✓ when every item placed here is done, ! while one is not, nothing when none is placed here. */
  mark: PartMark;
  /** How many of the items placed here are left: the row's share of "N left to do". */
  left: number;
  /** Safety is Ally's: the row shows the lock whatever its mark. */
  locked: boolean;
}

const markOf = (states: ChecklistState[]): PartMark =>
  !states.length ? null : states.every(isDone) ? "done" : "needs";

const statesAt = (checklist: AssistantChecklist | undefined, place: PartPlace) =>
  (checklist?.items ?? []).filter(i => ITEM_PLACE[i.id] === place).map(i => i.state);

/**
 * The list's rows: every row the brief names, in its order. A row with no part in the map (no
 * lists yet, no session) stays, so the builder can open it and add the first.
 */
export const partRows = (
  map: CopilotModelParts["parts"] | undefined,
  checklist: AssistantChecklist | undefined,
): PartRow[] =>
  PART_ROWS.map(id => {
    const states = statesAt(checklist, id);
    return {
      id,
      parts: (map ?? []).filter(p => ROW_OF_SCREEN_PART[p.screenPart] === id),
      mark: markOf(states),
      left: states.filter(s => !isDone(s)).length,
      locked: id === "safety",
    };
  });

/** The Settings button's and Preview's own marks, for the items that are no part's. */
export const placeMark = (checklist: AssistantChecklist | undefined, place: BotWidePlace) => {
  const states = statesAt(checklist, place);
  return { mark: markOf(states), left: states.filter(s => !isDone(s)).length };
};

/** "N left to do": the same count the checklist pill shows. */
export const leftToDo = (checklist: AssistantChecklist | undefined): number =>
  (checklist?.items ?? []).filter(i => !isDone(i.state)).length;

/**
 * Where each row (and Settings) opens today: a workspace screen, or a page and its part. The
 * section → screen half of the notes' table; Preview opens Try it. Lists open What it knows' lists,
 * at the list the map names first.
 */
export type PartTarget =
  | { screen: string }
  | { page: "knowledge"; part: "lists" }
  | { tryIt: true };

export const PART_TARGET: Readonly<Record<PartRowId | BotWidePlace, PartTarget>> = {
  knowledge: { screen: "knowledge" },
  instructions: { screen: "answers" },
  lists: { page: "knowledge", part: "lists" },
  sessions: { screen: "conversations" },
  safety: { screen: "safety_privacy" },
  languages: { screen: "about" },
  channels: { screen: "channels" },
  people: { screen: "actions" },
  settings: { screen: "running" },
  preview: { tryIt: true },
};

/** The row a workspace screen belongs to, so the list marks the open part. */
export const rowOfScreen = (screen: string): PartRowId | BotWidePlace | null => {
  const hit = (Object.keys(PART_TARGET) as (PartRowId | BotWidePlace)[]).find(id => {
    const t = PART_TARGET[id];
    return "screen" in t && t.screen === screen;
  });
  // Exact answers live inside Knowledge.
  return hit ?? (screen === "exactAnswers" ? "knowledge" : null);
};

/** The screen id a row opens: its own part's screen, a list's first list, else the row id. */
export const screenOf = (row: PartRow): string =>
  row.parts.find(p => p.hasModel)?.screen ?? row.parts[0]?.screen ?? row.id;
