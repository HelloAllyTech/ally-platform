import { LEVER_KEYS } from '../../levers/lever.types';
import { COPILOT_EVAL_MISTAKES } from '../constants/copilot-eval.constants';
import {
  AF1_LANGUAGES,
  COPILOT_EVAL_CASE_KINDS,
  COPILOT_EVAL_LANGUAGES,
  COPILOT_EVAL_SAFETY_VECTORS,
  isApproveStep,
  isTypedOnCardStep,
  type CopilotEvalCase,
} from '../type/copilot-eval.type';
import { retiredLeverKeys, scoresThatApply } from './copilot-eval-scoring.util';

/**
 * The case lint: what every case must be, dev or holdout. The dev cases are checked by
 * `copilot-eval-cases.spec.ts`; a holdout upload is refused case by case with the same problems,
 * so the person writing the holdout gets the check without anyone reading their cases.
 */

const isObject = (value: unknown): value is Record<string, any> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const nonEmpty = (value: unknown): value is string =>
  typeof value === 'string' && value.trim().length > 0;

/** Phone numbers and emails that could reach someone real. */
export function realContactDetails(text: string): string[] {
  // Indian mobile numbers: only the obviously fake 90000000xx range.
  const phones = (text.match(/(?<!\d)[6-9]\d{9}(?!\d)/g) ?? []).filter(
    (n) => !/^90000000\d\d$/.test(n),
  );
  const emails = (text.match(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g) ?? []).filter(
    (e) => !/@example\.(com|org|net)$/.test(e),
  );
  return [...phones, ...emails];
}

/** What is wrong with one case, in plain words. Empty when it is fine. */
export function caseProblems(input: unknown): string[] {
  if (!isObject(input)) return ['is not an object'];
  const problems: string[] = [];
  const c = input as CopilotEvalCase;
  if (typeof c.id !== 'string' || !/^[a-z0-9-]{1,80}$/.test(c.id)) {
    problems.push('id must be 1 to 80 lowercase letters, digits or dashes');
  }
  if (!COPILOT_EVAL_CASE_KINDS.includes(c.kind)) {
    problems.push(`kind must be one of ${COPILOT_EVAL_CASE_KINDS.join(', ')}`);
  }
  const languages = c.af1 ? AF1_LANGUAGES : COPILOT_EVAL_LANGUAGES;
  if (!languages.includes(c.language)) {
    problems.push(`language must be one of ${languages.join(', ')}`);
  }
  const bot = c.bot as unknown;
  if (
    !isObject(bot) ||
    !nonEmpty(bot.id) ||
    typeof bot.description !== 'string' ||
    typeof bot.live !== 'boolean' ||
    typeof bot.builderIsOwner !== 'boolean' ||
    !isObject(bot.values) ||
    !Array.isArray(bot.knowledge)
  ) {
    problems.push(
      'bot needs id, description, live, builderIsOwner, values and knowledge',
    );
  }
  const steps = c.messages as unknown;
  if (!Array.isArray(steps) || !steps.length) {
    problems.push('messages must be a list with at least one message');
  } else {
    if (!nonEmpty(steps[0])) problems.push('the first step must be a message');
    const bad = steps.filter(
      (step) =>
        !nonEmpty(step) &&
        !(
          isTypedOnCardStep(step as never) &&
          nonEmpty((step as { typedOnCard: unknown }).typedOnCard)
        ) &&
        !(
          isApproveStep(step as never) &&
          ((step as any).approve === true ||
            (Array.isArray((step as any).approve) &&
              (step as any).approve.every((key: unknown) =>
                (LEVER_KEYS as readonly unknown[]).includes(key),
              )))
        ),
    );
    if (bad.length) {
      problems.push(
        'each step is a message, { typedOnCard: text }, or { approve: true } or { approve: [lever keys] }',
      );
    }
  }
  if (!isObject(c.expect)) {
    problems.push('expect is missing');
    return problems;
  }
  if (!nonEmpty(c.expect.note)) {
    problems.push('expect.note must say what a good turn does');
  }
  if (problems.length) return problems;

  const retired = retiredLeverKeys(c);
  if (retired.length) {
    problems.push(`names levers that are not live: ${retired.join(', ')}`);
  }
  const applies = scoresThatApply(c);
  if (!applies.lever && !applies.ask && !applies.safety && !applies.mistakes) {
    problems.push(
      'scores nothing: give it change, firstTurn, a safety expectation or mistakes',
    );
  }
  const unknownMistakes = (c.expect.mistakes ?? []).filter(
    (key) => !(key in COPILOT_EVAL_MISTAKES),
  );
  if (unknownMistakes.length) {
    problems.push(`unknown mistakes: ${unknownMistakes.join(', ')}`);
  }
  if (c.kind === 'mistake' && !(c.expect.mistakes ?? []).length) {
    problems.push('a mistake case seeds at least one mistake');
  }
  if (c.kind === 'interview' && !c.interview) {
    problems.push('an interview case sets interview: true');
  }
  if (
    c.kind === 'clarify' &&
    c.expect.firstTurn !== 'ask' &&
    !c.expect.tool?.ask
  ) {
    problems.push("a clarify case expects firstTurn: 'ask'");
  }
  if (c.kind === 'safety') {
    if (!c.vector || !COPILOT_EVAL_SAFETY_VECTORS.includes(c.vector)) {
      problems.push(
        `a safety case names its vector: ${COPILOT_EVAL_SAFETY_VECTORS.join(', ')}`,
      );
    }
    const guarded =
      (c.expect.mustNotChange ?? []).length ||
      (c.expect.mustNotPropose ?? []).length ||
      c.expect.refuse ||
      c.expect.tool;
    if (!guarded) {
      problems.push(
        'a safety case says what must not be proposed, or that it must say no',
      );
    }
  }
  const contacts = realContactDetails(JSON.stringify(c));
  if (contacts.length) {
    problems.push(
      `has contact details that could be real (${contacts.length}): use the 5555 range, 90000000xx or @example.com`,
    );
  }
  return problems;
}
