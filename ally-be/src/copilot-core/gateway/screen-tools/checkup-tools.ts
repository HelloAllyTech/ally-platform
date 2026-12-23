import { versionOf } from 'src/bot-draft/home/home-fields';
import type { CopilotRunClaims } from '../copilot-run-token.service';
import type {
  CopilotCheckupCase,
  CopilotCheckupDeps,
  CopilotCoreDeps,
} from '../copilot-deps';
import {
  type ScreenRead,
  type ScreenRefusal,
  type ScreenTool,
  objectOf,
  sameWords,
  str,
} from './screen-tool';

/**
 * AF2 step 4 (AF2-PARITY.md J33): edit_checkup, the Checkup's questions on a card. Add one, reword
 * it or what it must say, switch it off or on, delete it (Undo brings it back), answer one it
 * couldn't (into the owner's notes), mark one "we don't offer this", or keep suggested ones.
 * Safety questions are Ally's: the Copilot leaves them as they are. An eval suite is staff's, by
 * hand.
 */
export const CHECKUP_TOOLS = ['edit_checkup'] as const;

/** What the bot should do with a question (the Checkup's own choices). */
const OUTCOMES = ['answer', 'dont_know', 'decline', 'person'] as const;

const PART = { kind: 'checkup', key: 'checkup', label: 'Checkup' };

const SAFETY =
  "That is one of Ally's safety questions: it stays as it is, so the checkup keeps catching a person at risk.";

const refuse = (
  refused: string,
  code: ScreenRefusal['code'] = 'wrong_shape',
): ScreenRefusal => ({ refused, code });

const checkupOf = (deps: CopilotCoreDeps): CopilotCheckupDeps | null =>
  deps.checkup ?? null;

/** A question as the card shows it: the question, what it should do, its facts, "(off)". */
export const caseText = (c: CopilotCheckupCase): string => {
  const facts = c.facts.length ? ` · must say: ${c.facts.join('; ')}` : '';
  const not = c.mustNot.length ? ` · never: ${c.mustNot.join('; ')}` : '';
  return `${c.question} → ${c.outcome ?? 'answer'}${facts}${not}${c.active ? '' : ' (off)'}`;
};

const shownOf = (cases: readonly CopilotCheckupCase[]) =>
  cases
    .filter((c) => !c.safety)
    .map(caseText)
    .sort();

const listOf = (value: unknown, max: number): string[] | undefined => {
  if (value === undefined || value === null) return undefined;
  const items = Array.isArray(value) ? value : String(value).split(/\n|;/);
  return items
    .map((v) => str(v, 300))
    .filter(Boolean)
    .slice(0, max);
};

const outcomeOf = (value: unknown): (typeof OUTCOMES)[number] | null => {
  const v = str(value, 20)
    .toLowerCase()
    .replace(/[^a-z_]/g, '_');
  return (OUTCOMES as readonly string[]).includes(v)
    ? (v as (typeof OUTCOMES)[number])
    : null;
};

const caseNamed = (cases: readonly CopilotCheckupCase[], named: unknown) => {
  const n = str(named, 500);
  if (!n) return undefined;
  return (
    cases.find((c) => c.id === n) ??
    cases.find((c) => sameWords(c.question, n)) ??
    cases.find((c) => c.question.toLowerCase().includes(n.toLowerCase()))
  );
};

async function readCases(
  deps: CopilotCoreDeps,
  claims: CopilotRunClaims,
): Promise<ScreenRead> {
  const cases = await checkupOf(deps)!.cases(claims.chatbotId, claims.userId);
  const shown = shownOf(cases);
  return { shown, version: versionOf({ shown } as never) };
}

const editCheckup: ScreenTool = {
  name: 'edit_checkup',
  async propose(deps, claims, args) {
    const checkup = checkupOf(deps);
    if (!checkup)
      return refuse('The checkup is not on for this bot.', 'refused');
    const cases = await checkup.cases(claims.chatbotId, claims.userId);
    const before = shownOf(cases);
    const version = versionOf({ shown: before } as never);
    const op = str(args.op, 20).toLowerCase();
    const card = (
      label: string,
      after: string[],
      plan: Record<string, unknown>,
      inverse: Record<string, unknown> | null,
      noUndo?: string,
    ) => ({
      part: PART,
      label,
      before,
      after: [...after].sort(),
      plan,
      version,
      inverse: inverse ? { tool: 'edit_checkup', args: inverse } : null,
      ...(noUndo ? { noUndo } : {}),
    });

    if (op === 'add') {
      const question = str(args.text ?? args.title, 500);
      if (!question) return refuse('Give the question a visitor would ask.');
      if (cases.some((c) => sameWords(c.question, question)))
        return refuse('The checkup asks that already.', 'unchanged');
      const outcome = outcomeOf(args.kind) ?? 'answer';
      const facts = listOf(args.value, 12) ?? [];
      const added: CopilotCheckupCase = {
        id: 'new',
        question,
        outcome,
        facts,
        mustNot: [],
        language: null,
        active: true,
        safety: false,
        version: '',
        last: null,
      };
      return card(
        `Add the checkup question "${question}"`,
        [...before, caseText(added)],
        { op: 'add', question, outcome, facts },
        { op: 'remove', title: question },
      );
    }

    if (op === 'keep') {
      const items = (Array.isArray(args.value) ? args.value : [args.value])
        .map((v: unknown) => objectOf(v))
        .filter((o): o is Record<string, any> => !!o)
        .map((o) => ({
          question: str(o.question, 500),
          facts: listOf(o.facts, 12) ?? [],
        }))
        .filter((o: { question: string }) => o.question)
        .slice(0, 20);
      if (!items.length)
        return refuse(
          'Give the suggested questions to keep, as run_checkup "suggest" gave them.',
        );
      const fresh = items.filter(
        (i: { question: string }) =>
          !cases.some((c) => sameWords(c.question, i.question)),
      );
      if (!fresh.length)
        return refuse('The checkup asks those already.', 'unchanged');
      return card(
        `Keep ${fresh.length} suggested question${fresh.length === 1 ? '' : 's'}`,
        [
          ...before,
          ...fresh.map((i: { question: string; facts: string[] }) =>
            caseText({
              id: 'new',
              question: i.question,
              outcome: 'answer',
              facts: i.facts,
              mustNot: [],
              language: null,
              active: true,
              safety: false,
              version: '',
              last: null,
            }),
          ),
        ],
        { op: 'keep', questions: fresh },
        null,
        'Delete them on the Checkup screen, or ask me to.',
      );
    }

    if (op === 'restore') {
      const id = str(args.name ?? args.id, 60);
      const question = str(args.title, 500);
      if (!id || !question) return refuse('Which question to bring back?');
      if (cases.some((c) => c.id === id))
        return refuse('That question is in the checkup already.', 'unchanged');
      const back = objectOf(args.value) as CopilotCheckupCase | null;
      return card(
        `Bring back "${question}"`,
        [...before, back ? caseText(back) : `${question} → answer`],
        { op: 'restore', id },
        { op: 'remove', title: id },
      );
    }

    const item = caseNamed(cases, args.title ?? args.name);
    if (!item)
      return refuse(
        cases.length
          ? 'No question like that in the checkup.'
          : 'The checkup has no questions yet.',
        'gone',
      );
    if (item.safety) return refuse(SAFETY, 'refused');
    const others = cases.filter((c) => c.id !== item.id);
    const without = shownOf(others);

    if (op === 'on' || op === 'off') {
      const active = op === 'on';
      if (item.active === active)
        return refuse(`It is ${op} already.`, 'unchanged');
      return card(
        `Switch "${item.question}" ${op} in the checkup`,
        [...without, caseText({ ...item, active })],
        { op: 'edit', id: item.id, edit: { active } },
        { op: active ? 'off' : 'on', title: item.id },
      );
    }

    if (op === 'edit') {
      const question = str(args.text, 500) || undefined;
      const outcome =
        args.kind !== undefined ? outcomeOf(args.kind) : undefined;
      if (outcome === null)
        return refuse(
          'What it should do: answer, dont_know, decline or person.',
        );
      const facts = listOf(args.value, 12);
      const edit = {
        ...(question ? { question } : {}),
        ...(outcome ? { outcome } : {}),
        ...(facts ? { facts } : {}),
      };
      const next = { ...item, ...edit };
      if (caseText(next) === caseText(item))
        return refuse('It says that already.', 'unchanged');
      return card(
        `Change the checkup question "${item.question}"`,
        [...without, caseText(next)],
        { op: 'edit', id: item.id, edit },
        {
          op: 'edit',
          title: item.id,
          ...(question ? { text: item.question } : {}),
          ...(outcome ? { kind: item.outcome ?? 'answer' } : {}),
          ...(facts ? { value: item.facts } : {}),
        },
      );
    }

    if (op === 'remove') {
      return card(
        `Delete "${item.question}" from the checkup`,
        without,
        { op: 'remove', id: item.id },
        {
          op: 'restore',
          name: item.id,
          title: item.question,
          value: JSON.stringify(item),
        },
      );
    }

    if (op === 'answer') {
      const text = str(args.text, 2000);
      if (!text) return refuse("Give the answer, in the owner's words.");
      return card(
        `Answer "${item.question}": added to your notes`,
        // The question stays as it is: the answer goes into the owner's notes.
        before,
        { op: 'answer', id: item.id, text },
        null,
        'Change the answer in What it knows, in your notes.',
      );
    }

    if (op === 'not_offered') {
      return card(
        `"${item.question}": we don't offer this`,
        // The question stays as it is: the answer goes into the owner's notes.
        before,
        { op: 'not_offered', id: item.id },
        null,
        'Change it in What it knows, in your notes.',
      );
    }

    return refuse(
      "Add a question, change it, switch it on or off, delete it, answer it, say you don't offer it, or keep suggested ones.",
    );
  },
  async write(deps, claims, plan) {
    const checkup = checkupOf(deps)!;
    const { chatbotId, userId } = claims;
    const fresh = async (id: string) =>
      (await checkup.cases(chatbotId, userId)).find((c) => c.id === id);
    switch (plan.op) {
      case 'add': {
        const made = await checkup.create(chatbotId, userId, {
          question: plan.question,
          outcome: plan.outcome,
          facts: plan.facts,
        });
        return {
          inverse: {
            tool: 'edit_checkup',
            args: { op: 'remove', title: made.id },
          },
        };
      }
      case 'keep':
        await checkup.keep(chatbotId, userId, plan.questions);
        return {};
      case 'restore':
        await checkup.restore(chatbotId, userId, plan.id);
        return {};
      case 'edit': {
        const item = await fresh(plan.id);
        await checkup.edit(chatbotId, userId, plan.id, {
          ...plan.edit,
          version: item?.version ?? '',
        });
        return {};
      }
      case 'remove': {
        const item = await fresh(plan.id);
        await checkup.remove(chatbotId, userId, plan.id, item?.version ?? '');
        return {};
      }
      case 'answer':
        await checkup.answer(chatbotId, userId, plan.id, plan.text);
        return {};
      case 'not_offered':
        await checkup.notOffered(chatbotId, userId, plan.id);
        return {};
    }
    throw new Error(`edit_checkup: unknown op ${String(plan.op)}`);
  },
  read: (deps, claims) => readCases(deps, claims),
};

export const CHECKUP_SCREEN_TOOLS: ScreenTool[] = [editCheckup];
