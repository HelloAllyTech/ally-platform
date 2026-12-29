import { versionOf } from 'src/bot-draft/home/home-fields';
import type { CopilotRunClaims } from '../copilot-run-token.service';
import type {
  CopilotBookDeps,
  CopilotCoreDeps,
  CopilotGap,
  CopilotGapsDeps,
  CopilotSetupAnswer,
  CopilotSetupAnswersDeps,
} from '../copilot-deps';
import {
  type ScreenRead,
  type ScreenRefusal,
  type ScreenTool,
  sameWords,
  str,
} from './screen-tool';

/**
 * AF2 step 4 (AF2-PARITY.md J05, J09, J11): the knowledge's upkeep as tools.
 * - regroup_book: reorganise the knowledge into new chapters (start, retry, switch, set aside,
 *   undo), with the screen's own estimate on the card: it spends the builder's credits.
 * - set_answer: a written answer to one of the template's setup questions. Never a question that
 *   fills the helpline, the safety pack or the care team: those stay on their own screens.
 * - settle_gap: a question it couldn't answer, answered (an exact answer), declined or dismissed.
 *   Only the question as the screen shows it (personal details hidden); never a crisis question.
 */
const refuse = (
  refused: string,
  code: ScreenRefusal['code'] = 'wrong_shape',
): ScreenRefusal => ({ refused, code });

const readOf = (shown: unknown): ScreenRead => ({
  shown,
  version: versionOf({ shown } as never),
});

// ── regroup_book ─────────────────────────────────────────────────────────────────────────────

const RUNNING = ['queued', 'staging', 'waiting_credits', 'comparing'];

/** Where the reorganise stands, in the Reorganise panel's words. */
export const regroupText = (state: string | null): string => {
  if (!state) return 'Not reorganised yet';
  if (RUNNING.includes(state))
    return 'Reorganising (the current chapters keep answering)';
  if (state === 'ready') return 'A new version is ready to check';
  if (state === 'applying' || state === 'applied')
    return 'Switched to the new chapters';
  if (state === 'undone') return 'Back to the chapters before';
  if (state === 'discarded') return 'The new version was set aside';
  return 'The reorganise stopped';
};

const bookOf = (deps: CopilotCoreDeps): CopilotBookDeps | null =>
  deps.regroup ?? null;

const regroupBook: ScreenTool = {
  name: 'regroup_book',
  async propose(deps, claims, args) {
    const book = bookOf(deps);
    if (!book) return refuse('Reorganising is not on for this bot.', 'refused');
    const { state, canUndo } = await book.status(
      claims.chatbotId,
      claims.userId,
    );
    const before = regroupText(state);
    const version = versionOf({ shown: before } as never);
    const op = str(args.op, 20).toLowerCase() || 'start';
    const part = { kind: 'book_regroup', key: 'book', label: 'Knowledge' };
    const card = (
      label: string,
      after: string,
      inverse: Record<string, unknown> | null,
      noUndo?: string,
    ) => ({
      part,
      label,
      before,
      after,
      plan: { op },
      version,
      inverse: inverse ? { tool: 'regroup_book', args: inverse } : null,
      ...(noUndo ? { noUndo } : {}),
    });

    if (op === 'start') {
      if (state && (RUNNING.includes(state) || state === 'ready'))
        return refuse(`${before}: finish that one first.`, 'unchanged');
      const est = await book.estimate(claims.chatbotId, claims.userId);
      if (!est.available)
        return refuse(est.reason ?? 'Reorganising is off for live bots.');
      if (est.busy.length)
        return refuse(
          `"${est.busy[0]}" is still being read: wait for it to finish.`,
        );
      if (!est.sources)
        return refuse('There is nothing of your own to reorganise yet.');
      if (!est.canSpend)
        return refuse(
          'There are not enough credits for this: add some on Credits.',
          'refused',
        );
      return card(
        `Reorganise the knowledge into new chapters: ${est.sources} sources, about $${est.costUsd.toFixed(
          2,
        )} from this bot's credits, about ${est.minutes} min. The current chapters keep answering until you switch.`,
        regroupText('queued'),
        null,
        'Set the new version aside when it is ready.',
      );
    }
    if (op === 'retry') {
      if (state !== 'failed')
        return refuse('Only a reorganise that stopped can be tried again.');
      return card(
        'Try the reorganise again',
        regroupText('queued'),
        null,
        'Set the new version aside when it is ready.',
      );
    }
    if (op === 'apply') {
      if (state !== 'ready')
        return refuse(`${before}: there is no new version to switch to.`);
      return card(
        'Switch to the new chapters (Undo for 7 days)',
        regroupText('applied'),
        { op: 'undo' },
      );
    }
    if (op === 'discard') {
      if (
        !state ||
        !(RUNNING.includes(state) || ['ready', 'failed'].includes(state))
      )
        return refuse('There is no reorganise to set aside.', 'unchanged');
      return card(
        'Set the new version aside (the current chapters stay)',
        regroupText('discarded'),
        null,
        'Start a new reorganise to try again.',
      );
    }
    if (op === 'undo') {
      if (!canUndo)
        return refuse('There is no switch to undo (Undo lasts 7 days).');
      return card(
        'Go back to the chapters before the switch',
        regroupText('undone'),
        null,
        'Reorganise again to switch.',
      );
    }
    return refuse(
      'Start a reorganise, try it again, switch to it, set it aside or undo the switch.',
    );
  },
  async write(deps, claims, plan) {
    await bookOf(deps)!.act(
      claims.chatbotId,
      claims.userId,
      String(plan.op) as Parameters<CopilotBookDeps['act']>[2],
    );
    return {};
  },
  async read(deps, claims) {
    const { state } = await bookOf(deps)!.status(
      claims.chatbotId,
      claims.userId,
    );
    return readOf(regroupText(state));
  },
};

// ── set_answer ───────────────────────────────────────────────────────────────────────────────

const answersOf = (deps: CopilotCoreDeps): CopilotSetupAnswersDeps | null =>
  deps.setupAnswers ?? null;

const answerShown = (a: CopilotSetupAnswer) =>
  `${a.ask}: ${
    a.answer === null || a.answer === ''
      ? '(skipped)'
      : Array.isArray(a.answer)
        ? a.answer.join(', ')
        : String(a.answer)
  }`;

const SAFETY_ANSWER =
  'That answer sets the helpline, the safety pack or the care team: change it on its own screen.';

const setAnswer: ScreenTool = {
  name: 'set_answer',
  async propose(deps, claims, args) {
    const api = answersOf(deps);
    if (!api)
      return refuse('This bot was not made from a template.', 'refused');
    const all = await api.answers(claims.chatbotId, claims.userId);
    if (!all.length)
      return refuse('This bot was not made from a template.', 'gone');
    const named = str(args.name ?? args.question ?? args.field, 300);
    const found =
      all.find((a) => a.key === named) ??
      all.find((a) => sameWords(a.ask, named)) ??
      all.find(
        (a) =>
          named.length > 3 && a.ask.toLowerCase().includes(named.toLowerCase()),
      );
    if (!found)
      return refuse(
        `Which question? Its questions: ${all
          .map((a) => `"${a.ask}"`)
          .join(', ')}.`,
      );
    if (found.safety) return refuse(SAFETY_ANSWER, 'refused');
    // SV3-24 (E-1, E-2): a business phone number is answered here too. The helpline's number is
    // a safety answer (refused above) and stays on its own screen.
    const phone = found.kind === 'phone';
    if (found.kind !== 'text' && found.kind !== 'long_text' && !phone)
      return refuse('Change this one where it is used.', 'refused');
    const text = str(args.text ?? args.answer ?? args.value, 2000);
    if (!text) return refuse('Write the answer first.');
    if (phone && (text.match(/\d/g) ?? []).length < 6)
      return refuse('Write the phone number.');
    if (found.answer === text)
      return refuse('It says that already.', 'unchanged');
    const before = answerShown(found);
    const was =
      typeof found.answer === 'string' && found.answer ? found.answer : null;
    return {
      part: { kind: 'setup_answers', key: found.key, label: 'Your answers' },
      label: `Answer "${found.ask}"`,
      before,
      after: answerShown({ ...found, answer: text }),
      plan: { key: found.key, text },
      version: versionOf({ shown: before } as never),
      inverse: was
        ? { tool: 'set_answer', args: { name: found.key, text: was } }
        : null,
      ...(was ? {} : { noUndo: 'Change the answer again on Your answers.' }),
    };
  },
  async write(deps, claims, plan) {
    await answersOf(deps)!.answer(
      claims.chatbotId,
      claims.userId,
      String(plan.key),
      String(plan.text),
    );
    return {};
  },
  async read(deps, claims, plan) {
    const all = await answersOf(deps)!.answers(claims.chatbotId, claims.userId);
    const found = all.find((a) => a.key === plan.key);
    return readOf(found ? answerShown(found) : null);
  },
};

// ── settle_gap ───────────────────────────────────────────────────────────────────────────────

const gapsOf = (deps: CopilotCoreDeps): CopilotGapsDeps | null =>
  deps.gaps ?? null;

const gapsShown = (gaps: readonly CopilotGap[]) =>
  gaps.map((g) => g.question).sort();

const CRISIS_GAP =
  "This looks like a crisis or safety message. Those always get Ally's fixed crisis reply, so it can't be answered here.";

async function readGaps(
  deps: CopilotCoreDeps,
  claims: CopilotRunClaims,
): Promise<ScreenRead> {
  return readOf(
    gapsShown(await gapsOf(deps)!.list(claims.chatbotId, claims.userId)),
  );
}

const settleGap: ScreenTool = {
  name: 'settle_gap',
  async propose(deps, claims, args) {
    const api = gapsOf(deps);
    if (!api)
      return refuse('Questions it can’t answer are not on here.', 'refused');
    const gaps = await api.list(claims.chatbotId, claims.userId);
    const before = gapsShown(gaps);
    const version = versionOf({ shown: before } as never);
    const op = str(args.op, 20).toLowerCase();
    const part = {
      kind: 'gaps',
      key: 'gaps',
      label: 'Questions it can’t answer yet',
    };
    const named = str(args.question ?? args.name ?? args.title, 500);

    if (op === 'restore') {
      // Undo of a dismiss: the question is off the list now, so it comes from the card's inverse.
      const id = str(args.id, 4000);
      if (!id || !named) return refuse('Which question to bring back?');
      return {
        part,
        label: `Bring back "${named}"`,
        before,
        after: [...before, named].sort(),
        plan: { op, id },
        version,
        inverse: {
          tool: 'settle_gap',
          args: { op: 'dismiss', question: named },
        },
      };
    }

    const gap =
      gaps.find((g) => g.id === named) ??
      gaps.find((g) => sameWords(g.question, named)) ??
      gaps.find(
        (g) =>
          named.length > 3 &&
          g.question.toLowerCase().includes(named.toLowerCase()),
      );
    if (!gap)
      return refuse(
        gaps.length
          ? `Which question? It can't answer: ${gaps
              .slice(0, 8)
              .map((g) => `"${g.question}"`)
              .join(', ')}.`
          : 'There are no questions it can’t answer right now.',
        'gone',
      );
    if (
      (op === 'answer' || op === 'decline') &&
      (await api.crisis(claims.chatbotId, claims.userId, gap.question))
    )
      return refuse(CRISIS_GAP, 'refused');
    const after = gapsShown(gaps.filter((g) => g.id !== gap.id));

    if (op === 'answer') {
      const text = str(args.text ?? args.answer ?? args.value, 2000);
      if (!text) return refuse('Write the answer first.');
      return {
        part,
        label: `Answer "${gap.question}": ${text}`,
        before,
        after,
        plan: { op, id: gap.id, text },
        version,
        inverse: null,
        noUndo: 'Change or remove it on Exact answers.',
      };
    }
    if (op === 'decline') {
      return {
        part,
        label: `It shouldn't answer "${gap.question}" (it declines politely)`,
        before,
        after,
        plan: { op, id: gap.id },
        version,
        inverse: null,
        noUndo: 'Remove its test question on Checkup.',
      };
    }
    if (op === 'dismiss') {
      return {
        part,
        label: `Dismiss "${gap.question}"`,
        before,
        after,
        plan: { op, id: gap.id },
        version,
        inverse: {
          tool: 'settle_gap',
          args: { op: 'restore', id: gap.id, question: gap.question },
        },
      };
    }
    return refuse('Answer the question, decline it, or dismiss it.');
  },
  async write(deps, claims, plan) {
    const api = gapsOf(deps)!;
    const { chatbotId, userId } = claims;
    const id = String(plan.id);
    if (plan.op === 'answer')
      await api.answer(chatbotId, userId, id, String(plan.text));
    else if (plan.op === 'decline') await api.decline(chatbotId, userId, id);
    else if (plan.op === 'dismiss')
      await api.dismiss(chatbotId, userId, id, false);
    else if (plan.op === 'restore')
      await api.dismiss(chatbotId, userId, id, true);
    else throw new Error(`settle_gap: unknown op ${String(plan.op)}`);
    return {};
  },
  read: (deps, claims) => readGaps(deps, claims),
};

export const CARE_SCREEN_TOOLS: ScreenTool[] = [
  regroupBook,
  setAnswer,
  settleGap,
];
