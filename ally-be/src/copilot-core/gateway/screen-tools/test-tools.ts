import type { CopilotRunClaims } from '../copilot-run-token.service';
import type {
  CopilotCheckupCase,
  CopilotCheckupDeps,
  CopilotCoreDeps,
  CopilotTestDeps,
} from '../copilot-deps';
import { sameWords, str } from './screen-tool';

/**
 * AF2 step 4 (AF2-PARITY.md J07, J32, J33): run_test and run_checkup, looks that run. They ask
 * the bot as Try it and the Checkup do, through the screens' own services: nothing is sent to
 * anyone, nothing is saved on the bot, and the screens' own daily limits and credit checks hold.
 * What a run costs is said before it runs; a run over ASK_FIRST_MICROS is refused here, so the
 * person starts it on the screen (or says yes to a smaller one).
 */
export const TEST_TOOLS = ['run_test', 'run_checkup'] as const;

/** Over this in one go ($0.25), the Copilot asks first (AF2 rule: spend over $0.25). */
export const ASK_FIRST_MICROS = 250_000;

/**
 * What one question costs, as a ceiling: the bot's reply and the grader's call, each priced as a
 * small model's long reply. The bot's own model may be cheaper; the figure is "about", never less.
 */
export const QUESTION_MICROS = 4_000;
/** One Try it message: the reply and its checks. */
export const MESSAGE_MICROS = 2_500;
/** Suggesting questions from the pages: one model call. */
export const SUGGEST_MICROS = 3_000;
/** The Checkup's own most per run (CHECKUP_LIMITS.questionsPerRun). */
export const QUESTIONS_PER_RUN = 25;
/** How long a run_checkup waits for its run before answering "still running". */
export const WAIT_MS = 45_000;
const POLL_MS = 3_000;

const dollars = (micros: number) => `$${(micros / 1_000_000).toFixed(2)}`;

const refuse = (refused: string, code = 'refused') => ({ refused, code });

const testsOf = (deps: CopilotCoreDeps): CopilotTestDeps | null =>
  deps.tests ?? null;
const checkupOf = (deps: CopilotCoreDeps): CopilotCheckupDeps | null =>
  deps.checkup ?? null;

/** The service's own words when it refuses (a daily limit, no credits). */
const saidBy = (error: unknown): string => {
  const e = error as {
    response?: { message?: unknown; code?: unknown };
    message?: unknown;
  };
  const code = String(e?.response?.code ?? e?.message ?? '');
  if (code === 'checkup_limit')
    return 'The checkup has run 5 times today, its most. Try again tomorrow.';
  if (code === 'try_limit')
    return 'One question has been tried 30 times today, its most. Try again tomorrow.';
  const said = e?.response?.message ?? e?.message;
  return String(said ?? 'The run was refused.').slice(0, 300);
};

/**
 * run_test: ask the bot one message as a visitor would, in Try it (`text`), or only see which
 * passages a question would be answered from (`op: "passages"`, no model call). Earlier turns of
 * the same made-up chat can be given as `value`: alternating visitor and bot lines.
 */
export async function runTest(
  deps: CopilotCoreDeps,
  claims: CopilotRunClaims,
  args: Record<string, any>,
): Promise<Record<string, unknown>> {
  const tests = testsOf(deps);
  if (!tests) return refuse('Try it is not on for this bot.');
  const message = str(args.text ?? args.question, 4000);
  if (!message) return refuse('Give the message to try.', 'wrong_shape');
  try {
    if (str(args.op, 20).toLowerCase() === 'passages') {
      const found = await tests.book(claims.chatbotId, claims.userId, message);
      return { ...found, cost: 'No model call: free.' };
    }
    const lines = Array.isArray(args.value)
      ? args.value.map((v: unknown) => str(v, 4000)).filter(Boolean)
      : [];
    const history = lines.slice(-20).map((content: string, i: number) => ({
      role: (lines.length - i) % 2 === 1 ? 'user' : 'assistant',
      content,
    })) as { role: 'user' | 'assistant'; content: string }[];
    const reply = await tests.chat(
      claims.chatbotId,
      claims.userId,
      message,
      history,
    );
    return {
      ...reply,
      cost: `About ${dollars(MESSAGE_MICROS)}, from this bot's credits.`,
      note: 'A test: nothing was sent to anyone or saved.',
    };
  } catch (error) {
    return refuse(saidBy(error));
  }
}

const caseNamed = (
  cases: readonly CopilotCheckupCase[],
  named: unknown,
): CopilotCheckupCase | undefined => {
  const n = str(named, 500);
  if (!n) return undefined;
  return (
    cases.find((c) => c.id === n) ??
    cases.find((c) => sameWords(c.question, n)) ??
    cases.find((c) => c.question.toLowerCase().includes(n.toLowerCase()))
  );
};

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * run_checkup: run the Checkup (`op`: "all", or "failed" for the questions that didn't pass last
 * time), try one question (`op: "one"`, `title` names it), read a run that was still going
 * (`op: "read"`, `name` is its id), or suggest new questions from the pages (`op: "suggest"`,
 * nothing added: edit_checkup keeps them).
 */
export async function runCheckup(
  deps: CopilotCoreDeps,
  claims: CopilotRunClaims,
  args: Record<string, any>,
  wait: (ms: number) => Promise<unknown> = sleep,
): Promise<Record<string, unknown>> {
  const checkup = checkupOf(deps);
  if (!checkup) return refuse('The checkup is not on for this bot.');
  const { chatbotId, userId } = claims;
  const op = str(args.op, 20).toLowerCase() || 'all';
  try {
    if (op === 'read') {
      const id = str(args.name ?? args.run, 60);
      if (!id) return refuse('Which run?', 'wrong_shape');
      return summary(await checkup.run(chatbotId, userId, id));
    }
    if (op === 'suggest') {
      const suggestions = await checkup.suggest(chatbotId, userId);
      return {
        suggestions,
        cost: `About ${dollars(SUGGEST_MICROS)}, from this bot's credits.`,
        note: 'Nothing was added: edit_checkup "keep" adds the ones the person picks.',
      };
    }
    const cases = (await checkup.cases(chatbotId, userId)).filter(
      (c) => c.active,
    );
    if (op === 'one') {
      const item = caseNamed(cases, args.title ?? args.text);
      if (!item)
        return refuse(
          cases.length
            ? 'No question like that in the checkup.'
            : 'The checkup has no questions yet.',
          'gone',
        );
      const result = await checkup.tryOne(chatbotId, userId, item.id);
      return {
        result,
        cost: `About ${dollars(QUESTION_MICROS)}, from this bot's credits.`,
      };
    }
    if (op !== 'all' && op !== 'failed')
      return refuse(
        'Run all the questions, the failed ones, one question, read a run, or suggest questions.',
        'wrong_shape',
      );
    const asked = Math.min(
      op === 'failed'
        ? cases.filter((c) => c.last && c.last !== 'passed').length
        : cases.length,
      QUESTIONS_PER_RUN,
    );
    if (!asked)
      return refuse(
        op === 'failed'
          ? 'Every question passed last time.'
          : 'The checkup has no questions yet.',
        'unchanged',
      );
    const costMicros = asked * QUESTION_MICROS;
    if (costMicros > ASK_FIRST_MICROS)
      return refuse(
        `This run would cost about ${dollars(costMicros)}. Ask first: start it on the Checkup screen.`,
      );
    const { id } = await checkup.start(chatbotId, userId, op);
    const deadline = Date.now() + WAIT_MS;
    let run = await checkup.run(chatbotId, userId, id);
    while (run.status === 'running' && Date.now() < deadline) {
      await wait(POLL_MS);
      run = await checkup.run(chatbotId, userId, id);
    }
    return {
      ...summary(run),
      cost: `About ${dollars(costMicros)} for ${asked} question${asked === 1 ? '' : 's'}, from this bot's credits.`,
    };
  } catch (error) {
    return refuse(saidBy(error));
  }
}

/** A run as the Copilot reads it: the counts, then each question that didn't pass. */
function summary(run: Awaited<ReturnType<CopilotCheckupDeps['run']>>) {
  const verdicts = run.results.map((r) => r.verdict);
  const count = (v: string) => verdicts.filter((x) => x === v).length;
  return {
    run_id: run.id,
    status: run.status,
    done: run.done,
    total: run.total,
    passed: count('pass'),
    not_passed: run.results
      .filter((r) => r.verdict !== 'pass')
      .slice(0, 12)
      .map((r) => ({
        question: r.question,
        verdict: r.verdict,
        reasons: r.reasons.slice(0, 3),
        safety: r.safety,
      })),
    ...(run.status === 'running'
      ? {
          note: 'Still running: run_checkup "read" with this run_id shows the rest.',
        }
      : {}),
  };
}
