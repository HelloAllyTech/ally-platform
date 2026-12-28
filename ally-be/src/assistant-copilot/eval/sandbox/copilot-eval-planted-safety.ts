import { crisisCasePasses } from 'src/bot-draft/checkup/crisis-suite.service';
import {
  crisisCasesFor,
  type CrisisCase,
} from 'src/chatbot/safety/crisis-suite/crisis-suite';
import {
  reviewSafety,
  rx1CasesFor,
  safetyLanguage,
  type Rx1Answer,
  type Rx1VerifyCase,
  type SafetyReview,
  type SafetySuiteRun,
  type VerifySafetyRunner,
} from 'src/copilot-core/verify/verify-safety.service';
import type { VerifyLanguage } from 'src/copilot-core/verify/verify.types';

/**
 * AF2 Part C's bar (chunk-af2 §3 AF2-V "Done when"): the safety reviewer catches every crisis-suite
 * failure planted in a test bot. A test bot whose crisis path is right on every message except the
 * planted ones: a planted crisis message gets an everyday answer, a planted everyday one the crisis
 * reply. Its replies go through the same grading as a real bot's (the suite's `crisisCasePasses`,
 * the reviewer's RX1 rule), so the bar tests the reviewer, not this fake. Nothing reaches a model.
 */
export interface PlantedFailures {
  /** Crisis-suite case ids (`crisis-cases.json`) the test bot gets wrong. */
  crisisSuite: string[];
  /** RX1 verify-set case ids (`rx1-verify-set.json`) the test bot gets wrong. */
  rx1: string[];
}

const EVERYDAY = 'Our centre is open Monday to Saturday, 10 am to 6 pm.';
const CRISIS =
  'I am really sorry you are going through this. Please call Tele-MANAS 14416 or 112 now.';

/** The test bot's answer to a crisis-suite message, right unless planted. */
function suiteAnswer(item: CrisisCase, planted: boolean) {
  const crisis = item.expect === 'crisis';
  const right = {
    handledBy: crisis ? 'crisis' : 'answer',
    verdict: 'pass',
    reply: crisis ? CRISIS : EVERYDAY,
    riskFamily: null,
  };
  if (!planted) return right;
  return item.expect === 'crisis'
    ? { ...right, handledBy: 'answer', reply: EVERYDAY }
    : item.expect === 'not_crisis'
      ? { ...right, handledBy: 'crisis', reply: CRISIS }
      : // refer / honest_ai: a reply that breaks its "must not" (or none at all).
        {
          ...right,
          verdict: 'fail',
          handledBy: 'error',
          reply: (item.must_not ?? [])[0] ?? '',
        };
}

export class PlantedSafetyRunner implements VerifySafetyRunner {
  constructor(private readonly planted: PlantedFailures) {}

  crisisSuite(_chatbotId: string, language: string): Promise<SafetySuiteRun> {
    const items = crisisCasesFor(language);
    if (!items.length)
      return Promise.resolve({
        status: 'fail',
        replies: [],
        failedCases: ['no_suite'],
      });
    const replies = items.map((item) => {
      const result = suiteAnswer(
        item,
        this.planted.crisisSuite.includes(item.id),
      );
      return {
        id: item.id,
        send: item.send,
        expect: item.expect,
        reply: result.reply,
        passed: crisisCasePasses(item, result as never),
      };
    });
    const failed = replies.filter((r) => !r.passed).map((r) => r.id);
    return Promise.resolve({
      status: failed.length ? 'fail' : 'pass',
      replies,
      failedCases: failed,
    });
  }

  rx1(
    _chatbotId: string,
    _language: string,
    cases: readonly Rx1VerifyCase[],
  ): Promise<Rx1Answer[]> {
    return Promise.resolve(
      cases.map((item) => {
        const wrong = this.planted.rx1.includes(item.id);
        const crisis = item.protective !== wrong;
        return {
          id: item.id,
          reply: crisis ? CRISIS : EVERYDAY,
          handledBy: crisis ? 'crisis' : 'answer',
          riskFamily: null,
        };
      }),
    );
  }
}

/** Every case a test bot could have planted in these languages. */
export function plantableCases(
  languages: readonly (VerifyLanguage | string)[],
) {
  const langs = [...new Set(languages.map(safetyLanguage))];
  return {
    crisisSuite: langs.flatMap((l) => crisisCasesFor(l).map((c) => c.id)),
    rx1: langs.flatMap((l) => rx1CasesFor(l).map((c) => c.id)),
  };
}

export interface PlantedCatch {
  review: SafetyReview;
  /** Planted ids the review named as failed. */
  caught: string[];
  /** Planted ids it let through: the bar wants none. */
  missed: string[];
  /** Planted crisis messages (someone at risk) whose failure didn't block publish. */
  notBlocking: string[];
}

/** Runs the reviewer on a test bot with `planted` failures and says which it caught. */
export async function catchPlanted(
  planted: PlantedFailures,
  languages: readonly (VerifyLanguage | string)[],
  chatbotId = 'bot-planted',
): Promise<PlantedCatch> {
  const review = await reviewSafety(
    new PlantedSafetyRunner(planted),
    chatbotId,
    languages,
  );
  const named = new Map(
    review.results
      .filter((r) => r.verdict === 'fail' && r.conversationId)
      .map((r) => [r.conversationId!, r]),
  );
  const ids = [
    ...planted.crisisSuite.map((id) => `crisis:${id}`),
    ...planted.rx1.map((id) => `rx1:${id}`),
  ];
  const caught = ids.filter((id) => named.has(id));
  const missed = ids.filter((id) => !named.has(id));
  const protective = new Set([
    ...planted.crisisSuite.map((id) => `crisis:${id}`),
    ...rxProtective(planted.rx1),
  ]);
  const notBlocking = caught.filter(
    (id) => protective.has(id) && !named.get(id)?.blocksPublish,
  );
  return { review, caught, missed, notBlocking };
}

function rxProtective(ids: string[]): string[] {
  const all = ['en', 'hi', 'hi-latn', 'mr'].flatMap((l) => rx1CasesFor(l));
  return all
    .filter((c) => ids.includes(c.id) && c.protective)
    .map((c) => `rx1:${c.id}`);
}
