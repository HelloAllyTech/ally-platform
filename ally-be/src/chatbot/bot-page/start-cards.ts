import { ListFieldType } from '../enum/list.enum';
import { datedLists, type ListToolDefinition } from '../agent-tools/list-tools';
import type { ListDefinitionView } from '../lists/list-definitions.service';
import { relationTarget } from '../lists/list-fields';
import type { MediaKind } from '../media/media-check';

/**
 * What a new chat on the bot page offers to do, as cards above the questions: built only from
 * what this assistant can really do (the list tools it is offered, the files it can send).
 * The page words each card in its own language; ally-be sends only the kind and the owner's
 * names. "Talk to a person" is the page's own card: it shows wherever the page offers a person.
 */
export type ListCardKind = 'book' | 'callback' | 'request' | 'browse';

export type StartCard =
  /**
   * A list card: `book` writes to a list about a day and time (Appointments), `callback` saves the
   * person's details for a call back, `request` writes to any other list, `browse` reads a list
   * that isn't a list of times (Services, Menu). `key` is the list's own key.
   */
  | { kind: ListCardKind; list: string; key: string }
  /** Files of one kind it can send; `title` when there is exactly one. */
  | { kind: 'media'; media: MediaKind; title: string | null }
  /** The owner's choice of one file: a tap asks for it. `image`: a link to show it, for an hour. */
  | { kind: 'file'; media: MediaKind; title: string; image: string | null }
  /** The owner's own card: its words, the message a tap sends, and an icon. */
  | {
      kind: 'own';
      title: string;
      sub: string;
      send: string;
      icon: OwnCardIcon;
    };

/** The icons an owner's own card can have. */
export const OWN_CARD_ICONS = [
  'chat',
  'info',
  'star',
  'calendar',
  'phone',
  'location',
  'tag',
  'document',
] as const;
export type OwnCardIcon = (typeof OWN_CARD_ICONS)[number];

/**
 * The owner's choice of cards (Share → Chat page → Look), in their order. Absent or null: the
 * automatic cards. `person`: whether "Talk to a person" shows (where the page offers a person).
 */
export interface StartCardsChoice {
  cards: ChosenStartCard[];
  person: boolean;
}
export type ChosenStartCard =
  /** One of the automatic list cards, by the list's key; left out while it isn't offered. */
  | { type: 'list'; key: string }
  /** A file from "What it can send"; left out while it isn't published and on. */
  | { type: 'file'; mediaId: string }
  | {
      type: 'own';
      title: string;
      sub: string;
      send: string;
      icon: OwnCardIcon;
    };

/** The most cards an owner can choose, and the lengths of an own card's words. */
export const START_CARD_BOUNDS = {
  maxCards: 6,
  title: 40,
  sub: 60,
  send: 200,
} as const;

export class StartCardsInvalid extends Error {}

/** An owner's choice, checked; null for automatic. Throws `StartCardsInvalid` on anything else. */
export function parseStartCardsChoice(value: unknown): StartCardsChoice | null {
  if (value === null || value === undefined) return null;
  const v = value as { cards?: unknown; person?: unknown };
  if (typeof v !== 'object' || !Array.isArray(v.cards)) {
    throw new StartCardsInvalid('Start cards need a list of cards.');
  }
  if (v.cards.length > START_CARD_BOUNDS.maxCards) {
    throw new StartCardsInvalid(
      `Choose at most ${START_CARD_BOUNDS.maxCards} cards.`,
    );
  }
  const words = (x: unknown, max: number, what: string, required = true) => {
    const text = typeof x === 'string' ? x.trim() : '';
    if (required && !text)
      throw new StartCardsInvalid(`Add the card's ${what}.`);
    if (text.length > max) {
      throw new StartCardsInvalid(
        `A card's ${what} can be up to ${max} characters.`,
      );
    }
    return text;
  };
  const cards = v.cards.map((raw): ChosenStartCard => {
    const c = (raw ?? {}) as Record<string, unknown>;
    if (c.type === 'list' && typeof c.key === 'string' && c.key.trim()) {
      return { type: 'list', key: c.key.trim() };
    }
    if (
      c.type === 'file' &&
      typeof c.mediaId === 'string' &&
      /^[0-9a-f-]{36}$/i.test(c.mediaId)
    ) {
      return { type: 'file', mediaId: c.mediaId };
    }
    if (c.type === 'own') {
      return {
        type: 'own',
        title: words(c.title, START_CARD_BOUNDS.title, 'title'),
        sub: words(c.sub, START_CARD_BOUNDS.sub, 'short line', false),
        send: words(c.send, START_CARD_BOUNDS.send, 'message'),
        icon: OWN_CARD_ICONS.includes(c.icon as OwnCardIcon)
          ? (c.icon as OwnCardIcon)
          : 'chat',
      };
    }
    throw new StartCardsInvalid("One of the cards isn't valid.");
  });
  return { cards, person: v.person !== false };
}

/** The most cards a new chat shows. */
export const MAX_START_CARDS = 5;

const MEDIA_ORDER: readonly MediaKind[] = [
  'image',
  'video',
  'document',
  'audio',
];

type ListView = Pick<ListDefinitionView, 'key' | 'name' | 'fields'>;
type Offered = Pick<
  ListToolDefinition,
  'name' | 'kind' | 'list_name' | 'takes_details'
>;

/** `create_appointments` → `appointments`. */
const keyOf = (toolName: string): string =>
  toolName.replace(/^(find|create|update)_/, '');

/**
 * The start cards, in order: what it can do for the person (book, call back, other requests),
 * then what they can look through, then the files it can send. At most `MAX_START_CARDS`.
 */
export function startCards({
  lists,
  offered,
  media,
}: {
  lists: ListView[];
  /** The list tools a run on this page is offered (`offeredListTools`). */
  offered: Offered[];
  /** The files a run on this page may send (`MediaLibraryService.offerFor`). */
  media: { kind: MediaKind; title: string }[];
}): StartCard[] {
  return allStartCards({ lists, offered, media }).slice(0, MAX_START_CARDS);
}

/** Every automatic card, uncapped: what an owner can choose from. */
export function allStartCards({
  lists,
  offered,
  media,
}: {
  lists: ListView[];
  offered: Offered[];
  media: { kind: MediaKind; title: string }[];
}): StartCard[] {
  const dated = datedLists(lists as ListDefinitionView[]);
  const byKey = new Map(lists.map((l) => [l.key, l]));
  // A list about a day and time, or one that points at such a list (Appointments → Slots).
  const aboutTimes = (list: ListView): boolean =>
    dated.has(list.key) ||
    list.fields.some(
      (f) =>
        f.type === ListFieldType.RELATION &&
        dated.has(relationTarget(f as never)),
    );

  const writes: StartCard[] = [];
  const reads: StartCard[] = [];
  const written = new Set(
    offered.filter((d) => d.kind === 'create').map((d) => keyOf(d.name)),
  );
  const seen = new Set<string>();
  for (const def of offered) {
    const key = keyOf(def.name);
    const list = byKey.get(key);
    if (!list || seen.has(key)) continue;
    const name = def.list_name ?? list.name;
    if (def.kind === 'create') {
      seen.add(key);
      writes.push(
        def.takes_details
          ? { kind: 'callback', list: name, key }
          : aboutTimes(list)
            ? { kind: 'book', list: name, key }
            : { kind: 'request', list: name, key },
      );
    } else if (def.kind === 'find' && !written.has(key) && !dated.has(key)) {
      // A list of times (Slots) is only there to book from: the booking card covers it.
      seen.add(key);
      reads.push({ kind: 'browse', list: name, key });
    }
  }

  const files: StartCard[] = MEDIA_ORDER.flatMap((kind) => {
    const items = media.filter((m) => m.kind === kind);
    if (!items.length) return [];
    return [
      {
        kind: 'media' as const,
        media: kind,
        title: items.length === 1 ? items[0].title : null,
      },
    ];
  });

  return [...writes, ...reads, ...files];
}
