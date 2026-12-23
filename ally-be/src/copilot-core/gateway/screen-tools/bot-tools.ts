import { versionOf } from 'src/bot-draft/home/home-fields';
import type {
  CopilotBotsDeps,
  CopilotCoreDeps,
  CopilotTemplateCard,
} from '../copilot-deps';
import {
  type ScreenRead,
  type ScreenRefusal,
  type ScreenTool,
  isRefusal,
  objectOf,
  sameWords,
  str,
} from './screen-tool';

/**
 * AF2 step 4 (AF2-PARITY.md J01, J02): create_bot and use_template.
 *
 * create_bot makes a new draft bot for the person, from a sentence (and a template, if one fits),
 * as "Create new bot" does. It is a draft: never live, never shared, never sending anything; the
 * person finds it under Manage your bots. use_template adds a template's lists, abilities and
 * checkup questions to this bot (the safety pack only ever gets stricter), or upgrades it to its
 * template's newest version, keeping every part the owner changed unless they say otherwise.
 */
export const BOT_TOOLS = ['create_bot', 'use_template'] as const;

const refuse = (
  refused: string,
  code: ScreenRefusal['code'] = 'wrong_shape',
): ScreenRefusal => ({ refused, code });

/** The service's own words when it refuses. */
const refusalOf = (error: unknown): ScreenRefusal => {
  const e = error as { response?: { message?: unknown }; message?: unknown };
  const said = e?.response?.message ?? e?.message;
  const text = Array.isArray(said) ? said.join(' ') : String(said ?? '');
  return refuse(text.slice(0, 300) || 'That was refused.', 'refused');
};

const botsOf = (deps: CopilotCoreDeps): CopilotBotsDeps | null =>
  deps.bots ?? null;

/** A template named by id or name (or the start of its name). */
function templateNamed(
  all: readonly CopilotTemplateCard[],
  named: unknown,
): CopilotTemplateCard | ScreenRefusal {
  const wanted = str(named, 120);
  if (!wanted)
    return refuse(
      `Which template? ${all.map((t) => `"${t.name}"`).join(', ')}.`,
    );
  const found =
    all.find((t) => t.id === wanted) ??
    all.find((t) => sameWords(t.name, wanted)) ??
    all.find((t) => t.name.toLowerCase().startsWith(wanted.toLowerCase()));
  return (
    found ??
    refuse(
      `No template "${wanted}". Templates: ${all.map((t) => t.name).join(', ')}.`,
      'gone',
    )
  );
}

/** Setup answers as a JSON object text, keyed by the template's question key or its words. */
function answersFor(
  template: CopilotTemplateCard,
  value: unknown,
): Record<string, unknown> | ScreenRefusal {
  if (value === undefined || value === null || value === '') return {};
  const given = objectOf(value);
  if (!given)
    return refuse('Give the setup answers as {"question": "answer"}.');
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(given)) {
    const q =
      template.setup.find((s) => s.key === k) ??
      template.setup.find((s) => sameWords(s.ask, k));
    if (!q)
      return refuse(
        `"${template.name}" doesn't ask "${k}". It asks: ${template.setup
          .map((s) => s.ask)
          .join(' / ')}`,
      );
    out[q.key] = v;
  }
  return out;
}

const createBot: ScreenTool = {
  name: 'create_bot',
  async propose(deps, claims, args) {
    const bots = botsOf(deps);
    if (!bots) return refuse('Making bots is not on here.', 'refused');
    const name = str(args.name ?? args.title, 80);
    const description = str(args.text ?? args.value, 2000);
    if (!name) return refuse('What should the new bot be called?');
    if (!description)
      return refuse(
        'In one or two sentences: who is it for, and what should it do?',
      );
    try {
      const mine = await bots.mine(claims.userId);
      if (mine.some((n) => sameWords(n, name)))
        return refuse(`You have a bot called "${name}" already.`, 'unchanged');
      let template: CopilotTemplateCard | null = null;
      let answers: Record<string, unknown> = {};
      if (args.template) {
        const all = await bots.catalogue(claims.chatbotId, claims.userId);
        const t = templateNamed(all, args.template);
        if (isRefusal(t)) return t;
        template = t;
        const a = answersFor(t, args.answers);
        if (isRefusal(a)) return a;
        answers = a;
      }
      const before: string[] = [];
      const after = [name];
      return {
        part: { kind: 'new_bot', key: 'new', label: 'New bot' },
        label: template
          ? `Make a new draft bot "${name}" from the template "${template.name}"`
          : `Make a new draft bot "${name}"`,
        before,
        after,
        plan: {
          name,
          description,
          ...(template ? { template: template.id, answers } : {}),
        },
        version: versionOf({ shown: before } as never),
        inverse: null,
        noUndo:
          'It is a draft nobody can reach. Delete it from Manage your bots if you don’t want it.',
      };
    } catch (error) {
      return refusalOf(error);
    }
  },
  async write(deps, claims, plan) {
    await botsOf(deps)!.create(claims.userId, {
      name: String(plan.name),
      description: String(plan.description),
      ...(plan.template
        ? {
            template: String(plan.template),
            answers: (plan.answers as Record<string, unknown>) ?? {},
          }
        : {}),
    });
    return {};
  },
  async read(deps, claims, plan): Promise<ScreenRead> {
    const mine = await botsOf(deps)!.mine(claims.userId);
    const shown = mine.some((n) => sameWords(n, plan.name))
      ? [String(plan.name)]
      : [];
    return { shown, version: versionOf({ shown: [] } as never) };
  },
};

const LATEST = 'The newest version of its template';

const useTemplate: ScreenTool = {
  name: 'use_template',
  async propose(deps, claims, args) {
    const bots = botsOf(deps);
    if (!bots) return refuse('Templates are not on here.', 'refused');
    const op = str(args.op, 20).toLowerCase() || 'install';
    try {
      if (op === 'upgrade') {
        const view = await bots.upgradeView(claims.chatbotId, claims.userId);
        if (!view.available)
          return refuse(
            'Its template has no newer version for it.',
            'unchanged',
          );
        // A part the owner changed stays theirs unless they say "new" for it.
        const said = objectOf(args.value) ?? {};
        const choices: Record<string, 'keep' | 'new'> = {};
        for (const c of view.changes)
          choices[c.part] = c.edited
            ? said[c.part] === 'new' || said[c.label] === 'new'
              ? 'new'
              : 'keep'
            : 'new';
        const before = [`${view.name}, version ${view.from}`];
        const changing = view.changes
          .filter((c) => choices[c.part] === 'new')
          .map((c) => c.label);
        return {
          part: { kind: 'template', key: 'upgrade', label: 'Template' },
          label: `Upgrade to ${view.name} version ${view.to}${
            changing.length ? ` (changes: ${changing.join(', ')})` : ''
          }`,
          before,
          after: [LATEST],
          plan: { op: 'upgrade', choices },
          version: versionOf({ shown: before } as never),
          inverse: null,
          noUndo: 'Each part it changes can be undone from History.',
        };
      }
      if (op !== 'install')
        return refuse(
          'Add a template to this bot, or upgrade to its newest version.',
        );
      const all = await bots.catalogue(claims.chatbotId, claims.userId);
      const template = templateNamed(all, args.template ?? args.name);
      if (isRefusal(template)) return template;
      const answers = answersFor(template, args.value);
      if (isRefusal(answers)) return answers;
      const before = await bots.installed(claims.chatbotId, claims.userId);
      if (before.some((n) => sameWords(n, template.name)))
        return refuse(`It uses "${template.name}" already.`, 'unchanged');
      const newLists = template.lists.filter((l) => !l.has).map((l) => l.name);
      return {
        part: { kind: 'template', key: template.id, label: 'Template' },
        label: `Add "${template.name}" to this bot${
          newLists.length ? ` (lists: ${newLists.join(', ')})` : ''
        }`,
        before: [...before].sort(),
        after: [...before, template.name].sort(),
        plan: { op: 'install', template: template.id, answers },
        version: versionOf({ shown: [...before].sort() } as never),
        inverse: null,
        noUndo:
          'Remove its lists on the Lists screen; its safety pack stays as strict as it became.',
      };
    } catch (error) {
      return refusalOf(error);
    }
  },
  async write(deps, claims, plan) {
    const bots = botsOf(deps)!;
    if (plan.op === 'upgrade') {
      await bots.upgrade(claims.chatbotId, claims.userId, plan.choices ?? {});
      return {};
    }
    await bots.install(
      claims.chatbotId,
      claims.userId,
      String(plan.template),
      (plan.answers as Record<string, unknown>) ?? {},
    );
    return {};
  },
  async read(deps, claims, plan): Promise<ScreenRead> {
    const bots = botsOf(deps)!;
    if (plan.op === 'upgrade') {
      const view = await bots.upgradeView(claims.chatbotId, claims.userId);
      const shown = view.available
        ? [`${view.name}, version ${view.from}`]
        : [LATEST];
      return { shown, version: versionOf({ shown } as never) };
    }
    const shown = [
      ...(await bots.installed(claims.chatbotId, claims.userId)),
    ].sort();
    return { shown, version: versionOf({ shown } as never) };
  },
};

export const BOT_SCREEN_TOOLS: ScreenTool[] = [createBot, useTemplate];
