import {
  botParts,
  type ScreenPart,
} from 'src/llm/router/recipe/recipe-view.service';
import { jobsForPart, type PartRef } from 'src/llm/router/recipe/recipe.types';

/**
 * MESH4 (Stop 1, answer 1): the one map from the screen a builder has open to the recipe part it
 * is about. The Copilot scopes its model and cost tools with it, and PL1's part list opens parts
 * with it (the web reads it from `GET …/copilot-models/parts`), so the two can never disagree.
 *
 * A screen id is a part's own id (`knowledge`, `instructions`, `lists:<key>`, `flows`, `languages`,
 * `memory`, `safety`, `channels`, `rules`) or one of today's home sections (`knowledge`, `build`).
 * Anything else is the whole bot.
 */
/** PL1: a part on the list that is no recipe part (no model of its own); see `PL1_PARTS`. */
export type ListPart = ScreenPart | 'people';

export interface PartScreen {
  /** The recipe part (`knowledge`, `bot`, `tables:<key>`, …), or a PL1 part's own id. */
  ref: PartRef;
  /** The part on PL1's list (FX15 F8's names). */
  screenPart: ListPart;
  /** The screen id that opens it: the part's id, `lists:<key>` for one list. */
  screen: string;
  /** A list's own name; null for the others. */
  label: string | null;
  /** False: the part makes no model call of its own (tone), so it has no model to choose. */
  hasModel: boolean;
}

/** Today's home sections that stand for one part. */
const SECTION_PART: Readonly<Record<string, ScreenPart>> = {
  knowledge: 'knowledge',
  // The builder (Copilot beside the preview) is where instructions are written.
  build: 'instructions',
};

/**
 * PL1: the parts on the list with no model of their own, after the recipe's parts. Safety's
 * model is Ally's (never the builder's), so it is listed here too, never with a model to choose.
 */
const PL1_PARTS: ReadonlyArray<ListPart> = ['safety', 'channels', 'people'];

/** PL1's list order (`chunk-pl1.md` §1); memory sits with sessions, the conversation's own part. */
const LIST_ORDER: ReadonlyArray<ListPart> = [
  'knowledge',
  'instructions',
  'lists',
  'flows',
  'memory',
  'safety',
  'languages',
  'channels',
  'people',
];

/** Every part of this bot with the screen that opens it, in the part list's order. */
export function partScreens(
  lists: ReadonlyArray<{ key: string; name?: string | null }>,
  session: boolean,
): PartScreen[] {
  const names = new Map(lists.map((l) => [l.key, l.name ?? null]));
  const recipe: PartScreen[] = botParts(lists, session).map(
    ({ ref, screenPart }) => {
      const key = ref.startsWith('tables:')
        ? ref.slice('tables:'.length)
        : null;
      return {
        ref,
        screenPart,
        screen: key ? `lists:${key}` : screenPart,
        label: key ? (names.get(key) ?? null) : null,
        hasModel: jobsForPart(ref).length > 0,
      };
    },
  );
  const own: PartScreen[] = PL1_PARTS.map((part) => ({
    ref: part,
    screenPart: part,
    screen: part,
    label: null,
    hasModel: false,
  }));
  const rank = (p: PartScreen) => {
    const i = LIST_ORDER.indexOf(p.screenPart);
    return i < 0 ? LIST_ORDER.length : i;
  };
  // A stable sort: lists keep their own order, and the bot's part comes before tone's.
  return [...recipe, ...own]
    .map((p, i) => ({ p, i }))
    .sort((a, b) => rank(a.p) - rank(b.p) || a.i - b.i)
    .map(({ p }) => p);
}

/**
 * The part a screen is about, among the parts with a model of their own; null for the whole bot.
 * "instructions" holds two parts (the bot and its tone); the bot's is the one with a model.
 */
export function partForScreen(
  screen: string | null | undefined,
  parts: readonly PartScreen[],
): PartRef | null {
  if (!screen) return null;
  const id = SECTION_PART[screen] ?? screen;
  const match = parts.find(
    (p) => p.hasModel && (p.screen === id || p.screenPart === id),
  );
  // "lists" alone, with several lists, is no single part.
  if (
    match &&
    id === 'lists' &&
    parts.filter((p) => p.screenPart === 'lists').length > 1
  ) {
    return null;
  }
  return match?.ref ?? null;
}
