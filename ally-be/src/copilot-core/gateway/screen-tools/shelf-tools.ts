import { versionOf } from 'src/bot-draft/home/home-fields';
import type { Clash } from 'src/shelf/pending-parts';
import type { CopilotRunClaims } from '../copilot-run-token.service';
import type {
  CopilotCoreDeps,
  CopilotShelfCard,
  CopilotShelfDeps,
} from '../copilot-deps';
import {
  type ScreenRead,
  type ScreenRefusal,
  type ScreenTool,
  sameWords,
  str,
} from './screen-tool';

/**
 * AF2 step 4: the shelf as tools (AF2-PARITY.md J28). Add a ready-made part to the bot (it waits
 * for Publish on a live bot), take a waiting one back out, and save one of the bot's parts to Your
 * parts. A part that clashes with something the bot has, or whose answers the owner fills in, is
 * chosen on the Shelf screen: the card never merges or renames on its own. Suggesting a part to
 * Ally sends it to Ally's staff: the owner's own step.
 */
export const SHELF_TOOLS = [
  'add_shelf_part',
  'remove_shelf_part',
  'save_part',
] as const;

const refuse = (
  refused: string,
  code: ScreenRefusal['code'] = 'wrong_shape',
): ScreenRefusal => ({ refused, code });

/** A shelf card's part: by what the shelf part adds (`shelf_list`, `shelf_rule`…), for its lever. */
const onBotPart = (kind: string) => ({
  kind: `shelf_${kind}`,
  key: 'shelf',
  label: 'Shelf parts',
});
const YOURS = { kind: 'your_parts', key: 'shelf', label: 'Your parts' };

const shelfOf = (deps: CopilotCoreDeps): CopilotShelfDeps | null =>
  deps.shelf ?? null;

const off = () => refuse('The shelf is not on for this bot.', 'refused');

/** The parts on the bot as the card and the read-back show them: titles, sorted. */
async function onBot(
  shelf: CopilotShelfDeps,
  claims: CopilotRunClaims,
): Promise<string[]> {
  const now = await shelf.inUse(claims.chatbotId, claims.userId);
  return [
    ...now.titles,
    ...now.waiting.map((w) => `${w.title} (waits for Publish)`),
  ].sort();
}

async function yours(
  shelf: CopilotShelfDeps,
  claims: CopilotRunClaims,
): Promise<string[]> {
  return (await shelf.cards(claims.chatbotId, claims.userId))
    .filter((c) => c.yours)
    .map((c) => c.title)
    .sort();
}

const readBy =
  (what: 'bot' | 'yours') =>
  async (
    deps: CopilotCoreDeps,
    claims: CopilotRunClaims,
  ): Promise<ScreenRead> => {
    const shelf = shelfOf(deps)!;
    const shown =
      what === 'bot' ? await onBot(shelf, claims) : await yours(shelf, claims);
    return { shown, version: versionOf({ shown } as never) };
  };

/** A shelf part the person named: its id, or its title. */
function findCard(
  cards: readonly CopilotShelfCard[],
  named: string,
): CopilotShelfCard | string {
  const hit =
    cards.find((c) => c.id === named || sameWords(c.title, named)) ??
    (() => {
      const words = named.toLowerCase();
      const near = cards.filter((c) => c.title.toLowerCase().includes(words));
      return near.length === 1 ? near[0] : undefined;
    })();
  if (hit) return hit;
  const names = cards
    .slice(0, 12)
    .map((c) => `"${c.title}"`)
    .join(', ');
  return names
    ? `Which part? The shelf has ${names}.`
    : 'The shelf has no parts for this bot.';
}

/** A clash in the owner's words. */
export const clashWords = (c: Clash): string => {
  switch (c.kind) {
    case 'list':
      return `it already has a list "${c.name}"`;
    case 'rule':
      return `it already has the rule "${c.key}"`;
    case 'session':
      return 'it already has a guided session';
    case 'exact_answer':
      return `it already answers "${c.question}"`;
  }
};

/** add_shelf_part: a ready-made part onto the bot, as the shelf's Add does. */
const addShelfPart: ScreenTool = {
  name: 'add_shelf_part',
  async propose(deps, claims, args) {
    const shelf = shelfOf(deps);
    if (!shelf) return off();
    const card = findCard(
      await shelf.cards(claims.chatbotId, claims.userId),
      str(args.part ?? args.title ?? args.value, 120),
    );
    if (typeof card === 'string') return refuse(card);
    const preview = await shelf.preview(
      claims.chatbotId,
      claims.userId,
      card.id,
    );
    if (preview.clashes.length) {
      return refuse(
        `"${card.title}" clashes: ${preview.clashes.map(clashWords).join('; ')}. Choose what to keep on the Shelf screen.`,
        'refused',
      );
    }
    if (preview.needsAnswers) {
      return refuse(
        `"${card.title}" has answers for you to fill in: add it on the Shelf screen.`,
        'refused',
      );
    }
    const before = await onBot(shelf, claims);
    const title = preview.waitsForPublish
      ? `${card.title} (waits for Publish)`
      : card.title;
    if (before.includes(title))
      return refuse('It has that part already.', 'unchanged');
    return {
      part: onBotPart(card.kind),
      label: `Add "${card.title}" from the shelf`,
      before,
      after: [...before, title].sort(),
      plan: { partId: card.id, title: card.title },
      version: versionOf({ shown: before } as never),
      inverse: preview.waitsForPublish
        ? { tool: 'remove_shelf_part', args: { part: card.title } }
        : null,
      noUndo:
        'It is on the bot now: remove its lists or rules on their screens.',
    };
  },
  async write(deps, claims, plan) {
    const result = await shelfOf(deps)!.add(
      claims.chatbotId,
      claims.userId,
      plan.partId,
    );
    if (result.status === 'clashes' || result.status === 'problems') {
      throw new Error(`The part was not added (${result.status}).`);
    }
    return { waiting: result.status === 'waiting' };
  },
  read: readBy('bot'),
};

/** remove_shelf_part: take a part waiting for Publish back out. */
const removeShelfPart: ScreenTool = {
  name: 'remove_shelf_part',
  async propose(deps, claims, args) {
    const shelf = shelfOf(deps);
    if (!shelf) return off();
    const now = await shelf.inUse(claims.chatbotId, claims.userId);
    const named = str(args.part ?? args.title ?? args.value, 120);
    const hit = now.waiting.find((w) => sameWords(w.title, named));
    if (!hit) {
      const names = now.waiting.map((w) => `"${w.title}"`).join(', ');
      return refuse(
        names
          ? `Only a part waiting for Publish can be taken back here: ${names}.`
          : 'No part is waiting for Publish. A part already on the bot is removed on its own screens.',
      );
    }
    const before = await onBot(shelf, claims);
    const gone = `${hit.title} (waits for Publish)`;
    return {
      part: onBotPart(hit.kind),
      label: `Take "${hit.title}" back out`,
      before,
      after: before.filter((t) => t !== gone),
      plan: { index: hit.index, title: hit.title },
      version: versionOf({ shown: before } as never),
      inverse: hit.partId
        ? { tool: 'add_shelf_part', args: { part: hit.partId } }
        : null,
      noUndo: 'Add it again from the shelf.',
    };
  },
  async write(deps, claims, plan) {
    // The index can move: find the part by its title again, as it is now.
    const shelf = shelfOf(deps)!;
    const now = await shelf.inUse(claims.chatbotId, claims.userId);
    const hit = now.waiting.find((w) => w.title === plan.title);
    if (!hit) throw new Error('That part is not waiting any more.');
    await shelf.removeWaiting(claims.chatbotId, claims.userId, hit.index);
    return {};
  },
  read: readBy('bot'),
};

const SAVE_KINDS = ['list', 'session', 'rule', 'exact_answers'] as const;

/** save_part: one of the bot's parts saved to Your parts (stripped of the bot's own words). */
const savePart: ScreenTool = {
  name: 'save_part',
  async propose(deps, claims, args) {
    const shelf = shelfOf(deps);
    if (!shelf) return off();
    const kind = str(args.kind ?? args.op, 20)
      .toLowerCase()
      .replace(/^steps$/, 'session')
      .replace(/^answers?$/, 'exact_answers');
    if (!(SAVE_KINDS as readonly string[]).includes(kind)) {
      return refuse('Save a list, the guided session, a rule or the answers.');
    }
    const can = await shelf.savable(claims.chatbotId, claims.userId);
    const named = str(args.list ?? args.rule ?? args.name, 120);
    let ref: { kind: string; key?: string };
    let what: string;
    if (kind === 'list') {
      const list = can.lists.find(
        (l) => sameWords(l.name, named) || l.key === named,
      );
      if (!list) {
        const names = can.lists.map((l) => `"${l.name}"`).join(', ');
        return refuse(names ? `Which list? ${names}.` : 'It has no lists.');
      }
      ref = { kind, key: list.key };
      what = list.name;
    } else if (kind === 'rule') {
      const key = can.rules.find((r) => r === named || sameWords(r, named));
      if (!key) {
        return refuse(
          can.rules.length
            ? `Which rule? ${can.rules.join(', ')}. A safety rule is never saved as a part.`
            : 'It has no rules that can be saved.',
        );
      }
      ref = { kind, key };
      what = key;
    } else if (kind === 'session') {
      if (!can.session) return refuse('It has no guided session.');
      ref = { kind: 'steps' };
      what = can.session;
    } else {
      if (!can.exactAnswers) return refuse('It has no set answers.');
      ref = { kind };
      what = 'Set answers';
    }
    const title = str(args.title, 80) || what;
    const before = await yours(shelf, claims);
    if (before.some((t) => sameWords(t, title)))
      return refuse(`Your parts have "${title}" already.`, 'unchanged');
    return {
      part: YOURS,
      label: `Save "${title}" to Your parts`,
      before,
      after: [...before, title].sort(),
      plan: { ref, title },
      version: versionOf({ shown: before } as never),
      inverse: null,
      noUndo: 'Remove it from Your parts on the Shelf screen.',
    };
  },
  async write(deps, claims, plan) {
    const saved = await shelfOf(deps)!.save(
      claims.chatbotId,
      claims.userId,
      plan.ref,
      plan.title,
    );
    if (!saved.saved)
      throw new Error(saved.problems[0] ?? 'The part was not saved.');
    return {};
  },
  read: readBy('yours'),
};

export const SHELF_SCREEN_TOOLS: ScreenTool[] = [
  addShelfPart,
  removeShelfPart,
  savePart,
];

/** find_shelf_parts (a look): the parts this bot can add, what it has, what waits for Publish. */
export async function findShelfParts(
  deps: CopilotCoreDeps,
  claims: CopilotRunClaims,
  args: Record<string, any>,
): Promise<Record<string, unknown>> {
  const shelf = shelfOf(deps);
  if (!shelf) return off();
  const words = str(args.query ?? args.value, 120).toLowerCase();
  const cards = (await shelf.cards(claims.chatbotId, claims.userId)).filter(
    (c) =>
      !words ||
      `${c.title} ${c.description} ${c.kind}`.toLowerCase().includes(words) ||
      words
        .split(/\s+/)
        .some((w) => w.length > 3 && c.title.toLowerCase().includes(w)),
  );
  return {
    parts: cards.slice(0, 20).map((c) => ({
      part: c.title,
      kind: c.kind,
      about: c.description,
      from: c.official ? 'Ally' : c.yours ? 'Your parts' : 'your team',
    })),
    on_bot: await onBot(shelf, claims),
  };
}
