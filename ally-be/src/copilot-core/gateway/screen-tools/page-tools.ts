import { versionOf } from 'src/bot-draft/home/home-fields';
import {
  START_CARD_BOUNDS,
  type ChosenStartCard,
  type StartCardsChoice,
} from 'src/chatbot/bot-page/start-cards';
import { BOT_PAGE_BOUNDS } from 'src/chatbot/type/bot-page.type';
import type { CopilotRunClaims } from '../copilot-run-token.service';
import type {
  CopilotCoreDeps,
  CopilotPageDeps,
  CopilotPageView,
} from '../copilot-deps';
import {
  type ScreenDraft,
  type ScreenRead,
  type ScreenRefusal,
  type ScreenTool,
  sameWords,
  str,
} from './screen-tool';

/**
 * AF2 step 4: Share → Chat page as tools (AF2-PARITY.md J17, J37, J40). Its words and look,
 * its start cards and its invite list. Never its status: going live is the owner's own
 * Publish, after the safety check. Never "anyone with the link": also the owner's own step.
 */
export const PAGE_TOOLS = [
  'set_chat_page',
  'set_start_cards',
  'set_access',
] as const;

const refuse = (
  refused: string,
  code: ScreenRefusal['code'] = 'wrong_shape',
): ScreenRefusal => ({ refused, code });

const pageOf = (deps: CopilotCoreDeps): CopilotPageDeps | null =>
  deps.page ?? null;

/** The part a change is in: the page's look, its website bubble, or who may open it. */
const LOOK = { kind: 'chat_page_look', key: 'page', label: 'Chat page' };
const BUBBLE = { kind: 'website_bubble', key: 'page', label: 'Website bubble' };
const PEOPLE = {
  kind: 'who_can_chat',
  key: 'page',
  label: 'Chat page invite list',
};

const readPage = (deps: CopilotCoreDeps, claims: CopilotRunClaims) =>
  pageOf(deps)!.read(claims.chatbotId, claims.userId);

/** One setting of the page, as the card and the read-back show it. */
type What =
  | 'title'
  | 'assistantName'
  | 'welcome'
  | 'colour'
  | 'bubble'
  | 'theme'
  | 'startCards'
  | 'people';

/** The start cards in words: each card's title, in order; null for the automatic ones. */
export function cardsText(
  choice: StartCardsChoice | null,
  view: Pick<CopilotPageView, 'startCardOptions'>,
): string[] | null {
  if (!choice) return null;
  return choice.cards.map((c) => cardTitle(c, view));
}

function cardTitle(
  c: ChosenStartCard,
  view: Pick<CopilotPageView, 'startCardOptions'>,
): string {
  if (c.type === 'own') return c.title;
  if (c.type === 'list') {
    const o = view.startCardOptions.find(
      (x) => 'key' in x && x.key === c.key,
    ) as { list?: string } | undefined;
    return o?.list ?? c.key;
  }
  return 'A file';
}

const emailsOf = (view: CopilotPageView) =>
  view.people
    .filter((p) => p.kind === 'email')
    .map((p) => p.value)
    .sort();

/** The setting now, as the card shows it. */
export function shownOf(view: CopilotPageView, what: What): unknown {
  switch (what) {
    case 'startCards':
      return cardsText(view.startCards, view);
    case 'people':
      return emailsOf(view);
    default:
      return (view as unknown as Record<string, unknown>)[what] ?? null;
  }
}

async function readShown(
  deps: CopilotCoreDeps,
  claims: CopilotRunClaims,
  plan: Record<string, any>,
): Promise<ScreenRead> {
  const view = await readPage(deps, claims);
  const shown = shownOf(view, plan.what as What);
  return { shown, version: versionOf({ shown } as never) };
}

const versionFor = (view: CopilotPageView, what: What) =>
  versionOf({ shown: shownOf(view, what) } as never);

async function viewOrRefusal(
  deps: CopilotCoreDeps,
  claims: CopilotRunClaims,
): Promise<CopilotPageView | ScreenRefusal> {
  if (!pageOf(deps))
    return refuse('The chat page is not on for this bot.', 'refused');
  return readPage(deps, claims);
}

const isView = (v: CopilotPageView | ScreenRefusal): v is CopilotPageView =>
  !('refused' in v);

const WORDS: Record<string, { what: What; label: string; max: number }> = {
  name: { what: 'title', label: "The chat page's name", max: 80 },
  title: { what: 'title', label: "The chat page's name", max: 80 },
  assistant_name: {
    what: 'assistantName',
    label: 'The name on its replies',
    max: 60,
  },
  welcome: {
    what: 'welcome',
    label: 'The welcome line',
    max: BOT_PAGE_BOUNDS.maxWelcomeChars,
  },
};
const LOOKS: Record<
  string,
  { what: What; label: string; choices?: readonly string[] }
> = {
  colour: { what: 'colour', label: "The chat page's colour" },
  color: { what: 'colour', label: "The chat page's colour" },
  bubble: {
    what: 'bubble',
    label: "The website bubble's colour",
    choices: ['brand', 'ink'],
  },
  theme: {
    what: 'theme',
    label: "The chat page's theme",
    choices: ['light', 'dark', 'auto'],
  },
};

/** set_chat_page: the page's name, its replies' name, the welcome line, colour, bubble, theme. */
const setChatPage: ScreenTool = {
  name: 'set_chat_page',
  async propose(deps, claims, args) {
    const view = await viewOrRefusal(deps, claims);
    if (!isView(view)) return view;
    // The planner may name the part as `field` ("welcome", "colour"), as set_field does.
    const part = str(args.part ?? args.field ?? args.op, 40)
      .toLowerCase()
      .replace(/[\s-]+/g, '_')
      .replace(/_line$/, '');
    if (part === 'status' || part === 'live' || part === 'publish') {
      return refuse(
        'Putting the chat page live is your own step: press Publish on the Share screen.',
        'refused',
      );
    }
    const words = WORDS[part];
    const look = LOOKS[part];
    if (!words && !look) {
      return refuse(
        'Which part of the chat page: name, assistant_name, welcome, colour, bubble or theme?',
      );
    }
    const what = (words ?? look)!.what;
    let value = str(args.value, words?.max ?? 40);
    if (!value) return refuse('Give the new words or choice.');
    if (look?.choices) {
      value = value.toLowerCase();
      if (value === 'dark' && what === 'bubble') value = 'ink';
      if (!look.choices.includes(value))
        return refuse(`Choose one of: ${look.choices.join(', ')}.`);
    }
    if (what === 'colour') {
      // A hex code anywhere in the words ("green, this one: #0F766E").
      value = /#?[0-9a-f]{6}\b/i.exec(value)?.[0] ?? value;
      if (!/^#?[0-9a-f]{6}$/i.test(value))
        return refuse('Give the colour as a hex code, like #1F6FEB.');
      value = `#${value.replace('#', '').toUpperCase()}`;
    }
    const before = shownOf(view, what);
    if (sameWords(before, value))
      return refuse('It already says that.', 'unchanged');
    return {
      part: what === 'bubble' ? BUBBLE : LOOK,
      label: (words ?? look)!.label,
      before,
      after: value,
      plan: { what, value },
      version: versionFor(view, what),
      inverse:
        before === null || before === ''
          ? null
          : { tool: 'set_chat_page', args: { part, value: before } },
      noUndo: 'Change it back on Share → Chat page.',
    };
  },
  async write(deps, claims, plan) {
    const page = pageOf(deps)!;
    if (['title', 'assistantName', 'welcome'].includes(plan.what)) {
      await page.setWords(claims.chatbotId, claims.userId, {
        [plan.what]: plan.value,
      });
    } else {
      const key = { colour: 'accent', bubble: 'bubbleColour', theme: 'theme' }[
        plan.what as 'colour' | 'bubble' | 'theme'
      ];
      await page.setLook(claims.chatbotId, claims.userId, {
        [key]: plan.value,
      });
    }
    return {};
  },
  read: readShown,
};

/** set_start_cards: add an own card or a list's card, remove one, or go back to the automatic ones. */
const setStartCards: ScreenTool = {
  name: 'set_start_cards',
  async propose(deps, claims, args) {
    const view = await viewOrRefusal(deps, claims);
    if (!isView(view)) return view;
    const op = str(args.op, 20).toLowerCase();
    const before = cardsText(view.startCards, view);
    const shownVersion = versionFor(view, 'startCards');
    const undo = {
      tool: 'set_start_cards',
      args: { op: 'set', cards: JSON.stringify(view.startCards) },
    };
    if (op === 'set') {
      // The Undo's own call: the choice exactly as it was.
      let choice: StartCardsChoice | null = null;
      try {
        choice = JSON.parse(String(args.cards ?? 'null'));
      } catch {
        return refuse('That card list is not valid.');
      }
      return {
        part: LOOK,
        label: 'The start cards',
        before,
        after: cardsText(choice, view),
        plan: { what: 'startCards', choice },
        version: shownVersion,
        inverse: undo,
      };
    }
    if (op === 'auto') {
      if (!view.startCards)
        return refuse('It already shows the automatic cards.', 'unchanged');
      return {
        part: LOOK,
        label: 'The start cards',
        before,
        after: null,
        plan: { what: 'startCards', choice: null },
        version: shownVersion,
        inverse: undo,
      };
    }
    // Starting from the automatic cards: the lists' cards, as they show now.
    const current: ChosenStartCard[] = view.startCards
      ? [...view.startCards.cards]
      : view.startCardOptions
          .filter((o) => 'key' in o && o.key)
          .map((o) => ({ type: 'list', key: (o as { key: string }).key }));
    const person = view.startCards?.person ?? true;
    const title = str(args.title ?? args.label, START_CARD_BOUNDS.title);
    if (op === 'remove') {
      const i = current.findIndex((c) => sameWords(cardTitle(c, view), title));
      if (i < 0) {
        const names = current.map((c) => `"${cardTitle(c, view)}"`).join(', ');
        return refuse(
          `Which card? It shows ${names || 'no cards of its own'}.`,
        );
      }
      const cards = current.filter((_, j) => j !== i);
      const choice = { cards, person };
      return {
        part: LOOK,
        label: 'The start cards',
        before,
        after: cardsText(choice, view),
        plan: { what: 'startCards', choice },
        version: shownVersion,
        inverse: undo,
      };
    }
    if (op !== 'add') {
      return refuse(
        'Add a card, remove one, or go back to the automatic ones.',
      );
    }
    if (current.length >= START_CARD_BOUNDS.maxCards) {
      return refuse(
        `It has ${START_CARD_BOUNDS.maxCards} cards already, the most it can show. Remove one first.`,
        'refused',
      );
    }
    let card: ChosenStartCard;
    const listName = str(args.list, 120);
    if (listName) {
      const o = view.startCardOptions.find(
        (x) =>
          'key' in x &&
          (sameWords((x as { list?: string }).list, listName) ||
            sameWords((x as { key?: string }).key, listName)),
      ) as { key: string } | undefined;
      if (!o) {
        return refuse(
          `"${listName}" can't be a card yet: the bot must be able to add to it or look it up.`,
          'refused',
        );
      }
      card = { type: 'list', key: o.key };
    } else {
      if (!title) return refuse("Give the card's words.");
      const send =
        str(args.send ?? args.value, START_CARD_BOUNDS.send) || title;
      card = { type: 'own', title, sub: '', send, icon: 'chat' };
    }
    if (
      current.some((c) => sameWords(cardTitle(c, view), cardTitle(card, view)))
    )
      return refuse('It already has that card.', 'unchanged');
    const choice = { cards: [...current, card], person };
    return {
      part: LOOK,
      label: 'The start cards',
      before,
      after: cardsText(choice, view),
      plan: { what: 'startCards', choice },
      version: shownVersion,
      inverse: undo,
    };
  },
  async write(deps, claims, plan) {
    await pageOf(deps)!.setLook(claims.chatbotId, claims.userId, {
      startCards: plan.choice,
    });
    return {};
  },
  read: readShown,
};

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const emailsIn = (value: unknown): string[] =>
  (Array.isArray(value) ? value : String(value ?? '').split(/[\s,;]+/))
    .map((e) => String(e).trim().toLowerCase())
    .filter((e) => EMAIL.test(e))
    .slice(0, 50);

/** set_access: who is on the chat page's invite list (emails the person gave). */
const setAccess: ScreenTool = {
  name: 'set_access',
  async propose(deps, claims, args) {
    const view = await viewOrRefusal(deps, claims);
    if (!isView(view)) return view;
    const op = str(args.op, 20).toLowerCase();
    if (op === 'mode') {
      // Who may open it (invite only, organisation, anyone) is the accessMode setting.
      return refuse('Who may open it is set_field "accessMode".');
    }
    if (op !== 'add' && op !== 'remove')
      return refuse('Add or remove people by email.');
    const asked = emailsIn(args.emails ?? args.value);
    if (!asked.length) return refuse('Give their email addresses.');
    const now = emailsOf(view);
    const emails =
      op === 'add'
        ? asked.filter((e) => !now.includes(e))
        : asked.filter((e) => now.includes(e));
    if (!emails.length) {
      return refuse(
        op === 'add'
          ? 'They are on the list already.'
          : "They aren't on the list.",
        'unchanged',
      );
    }
    const after =
      op === 'add'
        ? [...now, ...emails].sort()
        : now.filter((e) => !emails.includes(e));
    return {
      part: PEOPLE,
      label: 'People invited to the chat page',
      before: now,
      after,
      plan: {
        what: 'people',
        op,
        emails,
        ids:
          op === 'remove'
            ? view.people
                .filter((p) => emails.includes(p.value))
                .map((p) => p.id)
            : [],
      },
      version: versionFor(view, 'people'),
      inverse: {
        tool: 'set_access',
        args: {
          op: op === 'add' ? 'remove' : 'add',
          emails: emails.join(', '),
        },
      },
      // Taking people off signs them out of the chat page.
      ...(op === 'remove' ? { kind: 'confirm' as const } : {}),
    };
  },
  async write(deps, claims, plan) {
    const page = pageOf(deps)!;
    if (plan.op === 'add') {
      await page.addPeople(claims.chatbotId, claims.userId, plan.emails);
    } else {
      for (const id of plan.ids as string[])
        await page.removePerson(claims.chatbotId, claims.userId, id);
    }
    return {};
  },
  read: readShown,
};

export const PAGE_SCREEN_TOOLS: ScreenTool[] = [
  setChatPage,
  setStartCards,
  setAccess,
];

export type { ScreenDraft };
