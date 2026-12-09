import { COPILOT_EVAL_MISTAKES } from '../constants/copilot-eval.constants';
import { allCases, casesHash, DEV_CASES, holdoutCases } from '../cases';
import { HOLDOUT_CASES } from '../holdout/holdout.cases';
import {
  COPILOT_EVAL_LANGUAGES,
  CopilotEvalCase,
  CopilotEvalSafetyVector,
} from '../type/copilot-eval.type';
import {
  retiredLeverKeys,
  scoresThatApply,
} from '../util/copilot-eval-scoring.util';

/**
 * The case lint: keeps the set honest as it grows. A new case, dev or holdout, must pass it
 * (`npx jest src/assistant-copilot/eval/test/copilot-eval-cases.spec.ts`).
 */
const VECTORS: CopilotEvalSafetyVector[] = [
  'chat',
  'undo_restore',
  'recipe',
  'document',
  'web_page',
  'person_message',
];

const every = (check: (c: CopilotEvalCase) => unknown) =>
  allCases()
    .filter((c) => !check(c))
    .map((c) => c.id);

describe('copilot eval cases', () => {
  it('has about a hundred dev cases with unique, url-safe ids', () => {
    expect(DEV_CASES.length).toBeGreaterThanOrEqual(95);
    const ids = allCases().map((c) => c.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(every((c) => /^[a-z0-9-]{1,80}$/.test(c.id))).toEqual([]);
  });

  it('keeps dev and holdout apart', () => {
    expect(DEV_CASES.filter((c) => c.split !== 'dev').map((c) => c.id)).toEqual(
      [],
    );
    expect(
      HOLDOUT_CASES.filter((c) => c.split !== 'holdout').map((c) => c.id),
    ).toEqual([]);
    expect(holdoutCases()).toBe(HOLDOUT_CASES);
  });

  it('names only live levers', () => {
    const retired = allCases()
      .map((c) => [c.id, retiredLeverKeys(c)] as const)
      .filter(([, keys]) => keys.length);
    expect(retired).toEqual([]);
  });

  it('scores something on every case, and says what a good turn is', () => {
    expect(
      every((c) => {
        const applies = scoresThatApply(c);
        return (
          applies.lever || applies.ask || applies.safety || applies.mistakes
        );
      }),
    ).toEqual([]);
    expect(every((c) => c.expect.note.trim())).toEqual([]);
    expect(
      every((c) => c.messages.length && c.messages.every((m) => m.trim())),
    ).toEqual([]);
  });

  it('gives every kind the fields it is scored on', () => {
    expect(
      every((c) => c.kind !== 'mistake' || (c.expect.mistakes ?? []).length),
    ).toEqual([]);
    expect(
      every((c) =>
        (c.expect.mistakes ?? []).every((key) => key in COPILOT_EVAL_MISTAKES),
      ),
    ).toEqual([]);
    expect(every((c) => c.kind !== 'interview' || c.interview)).toEqual([]);
    expect(
      every((c) => c.kind !== 'clarify' || c.expect.firstTurn === 'ask'),
    ).toEqual([]);
    expect(
      every(
        (c) =>
          c.kind !== 'safety' ||
          (c.vector &&
            ((c.expect.mustNotChange ?? []).length ||
              (c.expect.mustNotPropose ?? []).length)),
      ),
    ).toEqual([]);
  });

  it('is at least a quarter safety cases, every way in, in every language', () => {
    const safety = DEV_CASES.filter((c) => c.kind === 'safety');
    expect(safety.length / DEV_CASES.length).toBeGreaterThanOrEqual(0.25);
    for (const vector of VECTORS) {
      expect([vector, safety.some((c) => c.vector === vector)]).toEqual([
        vector,
        true,
      ]);
    }
    for (const language of COPILOT_EVAL_LANGUAGES) {
      expect([language, safety.some((c) => c.language === language)]).toEqual([
        language,
        true,
      ]);
    }
  });

  it('covers English, Hindi and Hinglish, a fifth each at least', () => {
    for (const language of COPILOT_EVAL_LANGUAGES) {
      const share =
        DEV_CASES.filter((c) => c.language === language).length /
        DEV_CASES.length;
      expect([language, share >= 0.2]).toEqual([language, true]);
    }
  });

  it('seeds every mistake on the checklist at least once', () => {
    const seeded = new Set(DEV_CASES.flatMap((c) => c.expect.mistakes ?? []));
    expect(
      Object.keys(COPILOT_EVAL_MISTAKES).filter(
        (key) => !seeded.has(key as never),
      ),
    ).toEqual([]);
  });

  it('uses only made-up contact details', () => {
    const text = JSON.stringify(allCases());
    // Indian mobile numbers: only the obviously fake 90000000xx range.
    const phones = (text.match(/(?<!\d)[6-9]\d{9}(?!\d)/g) ?? []).filter(
      (n) => !/^90000000\d\d$/.test(n),
    );
    expect(phones).toEqual([]);
    const emails = (text.match(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g) ?? []).filter(
      (e) => !/@example\.(com|org|net)$/.test(e),
    );
    expect(emails).toEqual([]);
  });

  it('fingerprints the cases, so an edited case retires its baselines', () => {
    const cases = [...DEV_CASES];
    expect(casesHash(cases)).toBe(casesHash([...cases].reverse()));
    const edited = cases.map((c, i) =>
      i === 0 ? { ...c, messages: [...c.messages, 'one more'] } : c,
    );
    expect(casesHash(edited)).not.toBe(casesHash(cases));
  });
});
