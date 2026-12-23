import { versionOf } from 'src/bot-draft/home/home-fields';
import type { CopilotRunClaims } from '../copilot-run-token.service';
import type { CopilotCoreDeps } from '../copilot-deps';
import {
  type ScreenRead,
  type ScreenRefusal,
  type ScreenTool,
  objectOf,
  str,
} from './screen-tool';

/**
 * AF2 step 7 (chunk-af2 B7, TEXTS-AF2 §1): the whole-bot plan card. "Make me a bot for…" becomes
 * one card: the bot's parts, each with what it adds and a testable "done when" line. Confirming
 * it ("Build it") keeps the plan on the Copilot session; each later turn builds the next part as
 * its own change cards, and the plan is in the planner's context until every part is done.
 * Nothing about the bot changes on this card.
 */
export const PLAN_TOOLS = ['plan_bot'] as const;

/** The parts a plan may name (TEXTS-AF2 §1, the screens' own labels). */
export const PLAN_PARTS = [
  'about',
  'knowledge',
  'list',
  'session',
  'rules',
  'exact_answers',
  'languages',
  'safety',
  'helpers',
  'start_cards',
  'chat_page',
] as const;
export type PlanPartKind = (typeof PLAN_PARTS)[number];

export const PLAN_MAX_PARTS = 12;

export interface PlanPart {
  n: number;
  part: PlanPartKind;
  /** A list's or a session's name. */
  name?: string;
  what: string;
  /** The testable "done when" line (WP-4). */
  check: string;
  /** Only the builder can do it (WP-5): a file upload, WhatsApp, a person's details. */
  byHand?: string;
  status: 'todo' | 'done' | 'skipped';
}

export interface BotPlan {
  bot: string;
  parts: PlanPart[];
  at: string;
}

const PART_LABEL: Record<PlanPartKind, string> = {
  about: 'About the bot',
  knowledge: 'What it knows',
  list: 'List',
  session: 'Guided session',
  rules: 'If→then rules',
  exact_answers: 'Exact answers',
  languages: 'Languages',
  safety: 'Safety',
  helpers: 'Helpers',
  start_cards: 'Start cards',
  chat_page: 'Chat page',
};

const refuse = (
  refused: string,
  code: ScreenRefusal['code'] = 'wrong_shape',
): ScreenRefusal => ({ refused, code });

/** A part as the card and the message show it (WP-3 and WP-4). */
export const partLine = (p: PlanPart): string => {
  const label =
    (p.part === 'list' || p.part === 'session') && p.name
      ? `${PART_LABEL[p.part]}: ${p.name}`
      : PART_LABEL[p.part];
  const mark =
    p.status === 'done' ? ' ✓' : p.status === 'skipped' ? ' (skipped)' : '';
  return p.byHand
    ? `${p.n}. ${label}${mark}: You do this one: ${p.what}. ${p.byHand}`
    : `${p.n}. ${label}${mark}: ${p.what} Done when: ${p.check}`;
};

const planLines = (plan: BotPlan | null): string[] =>
  plan ? plan.parts.map(partLine) : [];

async function currentPlan(
  deps: CopilotCoreDeps,
  claims: CopilotRunClaims,
): Promise<{ sessionId: string; plan: BotPlan | null }> {
  const session = await deps.sessions.ensure(claims.chatbotId, claims.userId);
  const plan = (session.metadata?.botPlan as BotPlan | undefined) ?? null;
  return { sessionId: session.id, plan };
}

/** A part's kind as the model may write it ("lists", "chat page", "guided session"). */
const PART_WORDS: Record<string, PlanPartKind> = {
  lists: 'list',
  booking: 'list',
  bookings: 'list',
  rule: 'rules',
  answers: 'exact_answers',
  exact_answer: 'exact_answers',
  faq: 'exact_answers',
  language: 'languages',
  guided_session: 'session',
  steps: 'session',
  page: 'chat_page',
  chat: 'chat_page',
  start_card: 'start_cards',
  cards: 'start_cards',
  helper: 'helpers',
  sources: 'knowledge',
  source: 'knowledge',
  basics: 'about',
  safety_pack: 'safety',
};
function partKind(raw: string): PlanPartKind | null {
  const key = raw
    .toLowerCase()
    .trim()
    .replace(/[\s-]+/g, '_');
  if ((PLAN_PARTS as readonly string[]).includes(key))
    return key as PlanPartKind;
  return PART_WORDS[key] ?? null;
}

/** The plan's parts from the model: each a JSON object text (strict output has no free maps). */
function partsOf(given: unknown): PlanPart[] | ScreenRefusal {
  const list = Array.isArray(given) ? given : [];
  if (!list.length) return refuse('Give the plan its parts.');
  if (list.length > PLAN_MAX_PARTS)
    return refuse(`At most ${PLAN_MAX_PARTS} parts in one plan.`);
  const parts: PlanPart[] = [];
  for (const raw of list) {
    const o = objectOf(
      typeof raw === 'string'
        ? raw.replace(/^```(json)?|```$/g, '').trim()
        : raw,
    );
    const part = partKind(str(o?.part, 40));
    if (!o || !part)
      return refuse(`A part is one of: ${PLAN_PARTS.join(', ')}.`);
    const what = str(o.what, 300) || str(o.name, 300);
    const byHand = str(o.by_hand, 300) || undefined;
    if (!what) return refuse('Each part says what it adds.');
    // A part the Copilot builds needs a testable done line; without one, what it adds is the line
    // (AF2 Part E: a missing line refused the whole plan).
    const check = str(o.check, 300) || (byHand ? '' : what);
    parts.push({
      n: parts.length + 1,
      part,
      ...(str(o.name, 80) ? { name: str(o.name, 80) } : {}),
      what,
      check,
      ...(byHand ? { byHand } : {}),
      status: 'todo',
    });
  }
  return parts;
}

async function readPlan(
  deps: CopilotCoreDeps,
  claims: CopilotRunClaims,
): Promise<ScreenRead> {
  const { plan } = await currentPlan(deps, claims);
  const shown = planLines(plan);
  return { shown, version: versionOf({ shown } as never) };
}

const planBot: ScreenTool = {
  name: 'plan_bot',
  async propose(deps, claims, args) {
    if (!deps.sessions.patchMetadata)
      return refuse('Plans are not on here.', 'refused');
    const { plan } = await currentPlan(deps, claims);
    const before = planLines(plan);
    const version = versionOf({ shown: before } as never);
    const op = str(args.op, 20).toLowerCase() || 'set';
    const part = { kind: 'bot_plan', key: 'plan', label: 'Plan' };

    if (op === 'set') {
      const bot = str(args.name ?? args.bot, 120) || 'your bot';
      const parts = partsOf(args.rows ?? args.parts);
      if (!Array.isArray(parts)) return parts;
      const next: BotPlan = { bot, parts, at: new Date().toISOString() };
      return {
        part,
        // WP-1's words; the parts and done lines are in the message above (AF1 Stop 2, option a).
        label: `Here's how I'll build ${bot}. Nothing changes until you confirm each part.`,
        before,
        after: planLines(next),
        plan: { botPlan: next },
        version,
        inverse: {
          tool: 'plan_bot',
          args: { op: 'restore', value: JSON.stringify(plan) },
        },
      };
    }

    if (op === 'done' || op === 'skip') {
      if (!plan) return refuse('There is no plan yet.', 'gone');
      const n = Number(args.n);
      const target = plan.parts.find((p) => p.n === n);
      if (!target)
        return refuse(`The plan has parts 1 to ${plan.parts.length}.`);
      const status = op === 'done' ? 'done' : 'skipped';
      if (target.status === status)
        return refuse('It says that already.', 'unchanged');
      const next: BotPlan = {
        ...plan,
        parts: plan.parts.map((p) => (p.n === n ? { ...p, status } : p)),
      };
      return {
        part,
        label:
          status === 'done'
            ? `Mark part ${n} done: ${target.check}`
            : `Skip part ${n} for now`,
        before,
        after: planLines(next),
        plan: { botPlan: next },
        version,
        inverse: {
          tool: 'plan_bot',
          args: { op: 'restore', value: JSON.stringify(plan) },
        },
      };
    }

    if (op === 'restore') {
      // Undo: the plan as it was (none, when the card made the first one).
      const was = objectOf(args.value) as BotPlan | null;
      return {
        part,
        label: was ? 'Put the plan back as it was' : 'Take the plan back',
        before,
        after: planLines(was),
        plan: { botPlan: was },
        version,
        inverse: null,
        noUndo: 'Make a new plan instead.',
      };
    }
    return refuse('Make a plan, mark a part done or skipped, or put it back.');
  },
  async write(deps, claims, plan) {
    const { sessionId } = await currentPlan(deps, claims);
    await deps.sessions.patchMetadata!(sessionId, {
      botPlan: (plan as { botPlan: BotPlan | null }).botPlan,
    });
    return {};
  },
  read: (deps, claims) => readPlan(deps, claims),
};

export const PLAN_SCREEN_TOOLS: ScreenTool[] = [planBot];

/** The plan for the planner's context: what is left, the next part first. */
export async function planForContext(
  deps: CopilotCoreDeps,
  claims: CopilotRunClaims,
): Promise<{ bot: string; next: PlanPart | null; parts: string[] } | null> {
  try {
    const { plan } = await currentPlan(deps, claims);
    if (!plan) return null;
    const next = plan.parts.find((p) => p.status === 'todo') ?? null;
    return { bot: plan.bot, next, parts: planLines(plan) };
  } catch {
    return null;
  }
}
