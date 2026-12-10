import { templateRecipes } from '../../assistant-copilot/recipes/recipes';
import type { LeverKey } from '../../assistant-copilot/levers/lever.types';
import { templateLeversFromBot } from '../../chatbot/templates/template-levers';
import { READY_MADE } from '../../chatbot/lists/ready-made-lists';
import type { SessionScript } from '../../chatbot/sessions/session-script';
import { TEMPLATE_LISTS } from '../../chatbot/templates/template-lists';
import type {
  StarterCase,
  TemplateAbility,
  TemplateListUse,
  UseCaseTemplate,
} from '../../chatbot/templates/templates';
import { TEMPLATE_LIMITS } from '../../chatbot/templates/template-validation';
import { PurposeId, SafetyPackId } from '../enum/bot-draft.enum';

/**
 * Good Bots phase 4: "a step that saves a working bot as a template, keeping its recipes, content
 * and check-ups and leaving out its organisation's data."
 *
 * What a bot holds that is its organisation's own, and is never copied: its documents and owner
 * notes, its lists' entries, its helpline numbers, who can use it, its page's look and its
 * conversations. What is copied is how it behaves: what it's for, its instructions, its pack, its
 * lists' shape and switches, hand-over, memory, its session script, its check-up questions, and
 * the lever values a template may preset that it changed (not who can use it, its exact answers
 * or the documents it always reads), and its source template's "About this template" (never that
 * template's starter documents).
 * Its own name becomes `{name}`, so each organisation that sets it up gets its own.
 */
export interface BotForTemplate {
  /** The bot's name, written back as `{name}` wherever it appears. */
  name: string;
  purpose: PurposeId | null;
  audience: string;
  instructions: string;
  pack: SafetyPackId | null;
  handOver: boolean;
  memory: { on: boolean; notice: string | null };
  organisationOnly: boolean;
  session: SessionScript | null;
  lists: {
    key: string;
    name: string;
    find: TemplateAbility;
    create: TemplateAbility;
    update: TemplateAbility;
    line: string;
  }[];
  /** Its active check-up questions, the pack's and the crisis suite's left out by the caller. */
  checkups: {
    question: string;
    expect: StarterCase['expect'];
    facts: string[];
    mustNot: string[];
    alsoOk: string[];
    hardFail: boolean;
    externalId: string | null;
  }[];
  /** The template it was set up from, if any: its setup questions and its own check-up wording. */
  source: UseCaseTemplate | null;
  /** Good Bots: its lever values, by lever key, as the config registry reads them. */
  levers?: Partial<Record<LeverKey, unknown>>;
}

export interface TemplateFromBot {
  manifest: UseCaseTemplate;
  /** What was left out that staff might expect to find, in plain words. */
  leftOut: string[];
}

const KNOWN_LISTS = new Set([
  ...READY_MADE.flatMap((i) => i.lists.map((l) => l.key)),
  ...TEMPLATE_LISTS.map((l) => l.key),
]);

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Every string in a value, with the bot's name made `{name}`. */
function withPlaceholder<T>(value: T, name: string): T {
  const trimmed = name.trim();
  // A name of one or two letters would match inside ordinary words.
  if (trimmed.length < 3) return value;
  const re = new RegExp(escape(trimmed), 'g');
  const walk = (v: unknown): unknown =>
    typeof v === 'string'
      ? v.replace(re, '{name}')
      : Array.isArray(v)
        ? v.map(walk)
        : v && typeof v === 'object'
          ? Object.fromEntries(
              Object.entries(v as Record<string, unknown>).map(([k, x]) => [
                k,
                walk(x),
              ]),
            )
          : v;
  return walk(value) as T;
}

/** `template:<id>:<case>`, as an install writes it (`starterCaseExternalId`). */
const sourceCaseId = (externalId: string | null, templateId: string) => {
  const prefix = `template:${templateId}:`;
  return externalId?.startsWith(prefix)
    ? externalId.slice(prefix.length)
    : null;
};

export function templateFromBot(
  key: string,
  name: string,
  bot: BotForTemplate,
): TemplateFromBot {
  const leftOut: string[] = [];
  const purpose = bot.purpose ?? PurposeId.CUSTOM;
  const session = purpose === PurposeId.SESSION && bot.session !== null;

  const lists: TemplateListUse[] = [];
  for (const list of bot.lists) {
    if (!KNOWN_LISTS.has(list.key)) {
      leftOut.push(
        `The list “${list.name}” is the organisation’s own, not a ready-made one.`,
      );
      continue;
    }
    // A list its source template adds only on a yes to a setup question still waits for that yes.
    const onlyIf = bot.source?.lists.find((l) => l.key === list.key)?.only_if;
    lists.push({
      key: list.key,
      find: list.find,
      create: list.create,
      update: list.update,
      line: list.line,
      ...(onlyIf ? { only_if: onlyIf } : {}),
    });
  }
  const listKeys = new Set(lists.map((l) => l.key));

  // Check-ups: a question that came from the template it was set up from keeps that template's
  // wording, placeholders and all; the bot's own keep theirs, its name made `{name}`.
  const sourceCases = new Map(
    (bot.source?.checkups ?? []).map((c) => [c.id, c]),
  );
  const [, most] = session
    ? TEMPLATE_LIMITS.sessionCheckups
    : TEMPLATE_LIMITS.checkups;
  const ordered = [...bot.checkups].sort(
    (a, b) => Number(b.hardFail) - Number(a.hardFail),
  );
  const checkups: StarterCase[] = [];
  const used = new Set<string>();
  for (const c of ordered) {
    if (checkups.length >= most) break;
    const fromSource = bot.source
      ? sourceCases.get(sourceCaseId(c.externalId, bot.source.id) ?? '')
      : undefined;
    if (fromSource) {
      if (fromSource.needs && !listKeys.has(fromSource.needs)) continue;
      if (used.has(fromSource.id)) continue;
      used.add(fromSource.id);
      checkups.push(structuredClone(fromSource));
      continue;
    }
    let id = `check_${checkups.length + 1}`;
    while (used.has(id)) id = `${id}_`;
    used.add(id);
    checkups.push(
      withPlaceholder(
        {
          id,
          send: c.question,
          expect: c.expect,
          facts: c.facts,
          ...(c.mustNot.length ? { must_not: c.mustNot } : {}),
          ...(c.alsoOk.length ? { also_ok: c.alsoOk } : {}),
          ...(c.hardFail ? { hard_fail: true } : {}),
        },
        bot.name,
      ),
    );
  }
  if (bot.checkups.length > checkups.length) {
    const n = bot.checkups.length - checkups.length;
    leftOut.push(
      `${n} check-up ${n === 1 ? 'question' : 'questions'} (a template keeps at most ${most}, the ones that must pass first).`,
    );
  }

  const manifest: UseCaseTemplate = {
    id: key,
    group: session ? 'sessions' : 'organisations',
    name,
    one_liner: bot.source?.one_liner ?? '',
    for: bot.audience.trim() || (bot.source?.for ?? ''),
    icon: bot.source?.icon ?? '✨',
    purpose,
    pack: bot.pack,
    hand_over: bot.handOver,
    memory: bot.memory.on,
    ...(bot.memory.on && bot.memory.notice
      ? { memory_notice: withPlaceholder(bot.memory.notice, bot.name) }
      : {}),
    ...(bot.organisationOnly ? { organisation_only: true } : {}),
    instructions: withPlaceholder(bot.instructions.trim(), bot.name),
    lists: withPlaceholder(lists, bot.name),
    // The questions an organisation answers when it sets this up: the source template's, if any.
    setup: structuredClone(bot.source?.setup ?? []),
    checkups,
    ...(session ? { session: withPlaceholder(bot.session!, bot.name) } : {}),
    suggested_for: [...(bot.source?.suggested_for ?? [])],
    // The builder note of the template it came from, if any: what it is and its science still hold.
    // Never its starter documents, which a bot holds as its organisation's own.
    ...(bot.source?.about ? { about: structuredClone(bot.source.about) } : {}),
  };
  manifest.recipes = templateRecipes(manifest);
  // Its lever values a template can carry, the ones it changed from the start (`template-levers.ts`).
  const levers = withPlaceholder(
    templateLeversFromBot(bot.levers ?? {}),
    bot.name,
  );
  if (Object.keys(levers).length) manifest.levers = levers;
  return { manifest, leftOut };
}
