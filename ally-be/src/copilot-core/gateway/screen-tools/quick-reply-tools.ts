import { versionOf } from 'src/bot-draft/home/home-fields';
import type { CopilotRunClaims } from '../copilot-run-token.service';
import type {
  CopilotCoreDeps,
  CopilotQuickReply,
  CopilotQuickRepliesDeps,
} from '../copilot-deps';
import {
  type ScreenRead,
  type ScreenRefusal,
  type ScreenTool,
  sameWords,
  str,
} from './screen-tool';

/**
 * AF2 step 4 (AF2-PARITY.md J17): set_quick_replies. The bot's own quick replies only: add one,
 * reword it, switch it on or off, remove it. A reply Ally provides (crisis, consent, commands, the
 * FAQ defaults) is never changed here, and neither is a helpline number on one: those stay on the
 * Quick replies screen, where a fixed safety reply's wording stays Ally's.
 */
export const QUICK_REPLY_TOOLS = ['set_quick_replies'] as const;

const PART = {
  kind: 'quick_replies',
  key: 'quickReplies',
  label: 'Quick replies',
};

const refuse = (
  refused: string,
  code: ScreenRefusal['code'] = 'wrong_shape',
): ScreenRefusal => ({ refused, code });

const ALLYS =
  'That reply comes from Ally (safety, consent or a command): change it on the Quick replies screen.';

const repliesOf = (deps: CopilotCoreDeps): CopilotQuickRepliesDeps | null =>
  deps.quickReplies ?? null;

const isOwn = (r: CopilotQuickReply) => r.state === 'own' && !r.locked;

/** The bot's own replies as the card shows them: "name: reply", "(off)" when switched off. */
export const ownShown = (items: readonly CopilotQuickReply[]): string[] =>
  items
    .filter(isOwn)
    .map((r) => `${r.name}: ${r.responseText}${r.active ? '' : ' (off)'}`)
    .sort();

async function readShown(
  deps: CopilotCoreDeps,
  claims: CopilotRunClaims,
): Promise<ScreenRead> {
  const { items } = await repliesOf(deps)!.read(
    claims.chatbotId,
    claims.userId,
  );
  const shown = ownShown(items);
  return { shown, version: versionOf({ shown } as never) };
}

const patternsOf = (value: unknown): string[] =>
  (Array.isArray(value) ? value : String(value ?? '').split(/[,;\n]+/))
    .map((p) => String(p).trim())
    .filter(Boolean)
    .slice(0, 20);

const setQuickReplies: ScreenTool = {
  name: 'set_quick_replies',
  async propose(deps, claims, args) {
    const replies = repliesOf(deps);
    if (!replies)
      return refuse('Quick replies are not on for this bot.', 'refused');
    const { items } = await replies.read(claims.chatbotId, claims.userId);
    const before = ownShown(items);
    const version = versionOf({ shown: before } as never);
    const op = str(args.op, 20).toLowerCase();
    const name = str(args.name ?? args.title, 80);
    const text = str(args.text, 1000);
    const card = (
      label: string,
      after: CopilotQuickReply[],
      plan: Record<string, unknown>,
      inverse: Record<string, unknown>,
    ) => ({
      part: PART,
      label,
      before,
      after: ownShown(after),
      plan,
      version,
      inverse: { tool: 'set_quick_replies', args: inverse },
    });

    if (op === 'add') {
      if (!name || !text)
        return refuse('Give the reply a name and the words it sends.');
      const patterns = patternsOf(args.value ?? name);
      if (items.some((r) => sameWords(r.name, name)))
        return refuse(`It has a reply called "${name}" already.`, 'unchanged');
      const added: CopilotQuickReply = {
        id: 'new',
        name,
        patterns,
        responseText: text,
        active: true,
        required: false,
        state: 'own',
        locked: false,
      };
      return card(
        `Add the quick reply "${name}"`,
        [...items, added],
        { op: 'add', item: { name, patterns, responseText: text } },
        { op: 'remove', name },
      );
    }

    const reply = items.find((r) => sameWords(r.name, name));
    if (!reply) {
      const names = items
        .filter(isOwn)
        .map((r) => `"${r.name}"`)
        .join(', ');
      return refuse(
        names
          ? `Which reply? Its own are ${names}.`
          : 'It has no replies of its own yet.',
      );
    }
    if (!isOwn(reply)) return refuse(ALLYS, 'refused');

    if (op === 'on' || op === 'off') {
      const active = op === 'on';
      if (reply.active === active)
        return refuse(`It is ${op} already.`, 'unchanged');
      return card(
        active ? `Switch "${reply.name}" on` : `Switch "${reply.name}" off`,
        items.map((r) => (r.id === reply.id ? { ...r, active } : r)),
        { op: 'edit', id: reply.id, item: { active } },
        { op: active ? 'off' : 'on', name: reply.name },
      );
    }
    if (op === 'edit') {
      const patterns =
        args.value !== undefined ? patternsOf(args.value) : undefined;
      if (!text && !patterns) return refuse('Give the new words it sends.');
      const next = {
        ...reply,
        ...(text ? { responseText: text } : {}),
        ...(patterns ? { patterns } : {}),
      };
      if (next.responseText === reply.responseText && !patterns)
        return refuse('It already says that.', 'unchanged');
      return card(
        `Reword "${reply.name}"`,
        items.map((r) => (r.id === reply.id ? next : r)),
        {
          op: 'edit',
          id: reply.id,
          item: {
            ...(text ? { responseText: text } : {}),
            ...(patterns ? { patterns } : {}),
          },
        },
        {
          op: 'edit',
          name: reply.name,
          text: reply.responseText,
          ...(patterns ? { value: reply.patterns.join(', ') } : {}),
        },
      );
    }
    if (op === 'remove') {
      return card(
        `Remove "${reply.name}"`,
        items.filter((r) => r.id !== reply.id),
        { op: 'remove', id: reply.id },
        {
          op: 'add',
          name: reply.name,
          text: reply.responseText,
          value: reply.patterns.join(', '),
        },
      );
    }
    return refuse('Add a reply, reword it, switch it on or off, or remove it.');
  },
  async write(deps, claims, plan) {
    const replies = repliesOf(deps)!;
    const { version } = await replies.read(claims.chatbotId, claims.userId);
    await replies.change(claims.chatbotId, claims.userId, {
      ...(plan as { op: 'add' | 'edit' | 'remove' }),
      version,
    });
    return {};
  },
  read: (deps, claims) => readShown(deps, claims),
};

export const QUICK_REPLY_SCREEN_TOOLS: ScreenTool[] = [setQuickReplies];
