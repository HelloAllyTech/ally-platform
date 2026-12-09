import { COPILOT_EVAL_MISTAKES } from '../constants/copilot-eval.constants';
import {
  casesHash,
  DEV_CASES,
  OWN_DEV_CASES,
  RETIRED_CASE_IDS,
} from '../cases';
import { OX1_EVAL_CASES } from '../cases/ox1.cases';
import {
  COPILOT_EVAL_LANGUAGES,
  COPILOT_EVAL_SAFETY_VECTORS,
} from '../type/copilot-eval.type';
import { caseProblems } from '../util/copilot-eval-case-lint.util';
import * as ox1Json from '../../evals/ox1-copilot-cases.json';

/**
 * The case lint over the dev set: every case passes `caseProblems` (the same check a holdout load
 * gets), and the set as a whole keeps its mix. A new dev case must pass it
 * (`npx jest src/assistant-copilot/eval/test/copilot-eval-cases.spec.ts`).
 */
describe('copilot eval cases', () => {
  it('has well over a hundred dev cases with unique ids, none retired', () => {
    expect(DEV_CASES.length).toBeGreaterThanOrEqual(140);
    const ids = DEV_CASES.map((c) => c.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids.filter((id) => id in RETIRED_CASE_IDS)).toEqual([]);
    // Each retired id names the OX1 case that replaced it, or says why there is none.
    for (const [id, by] of Object.entries(RETIRED_CASE_IDS)) {
      const ok = by.startsWith('none: ') || ids.includes(by.split(' ')[0]);
      expect([id, ok]).toEqual([id, true]);
    }
  });

  it('passes the case lint, every one', () => {
    const problems = DEV_CASES.map(
      (c) => [c.id, caseProblems(c)] as const,
    ).filter(([, found]) => found.length);
    expect(problems).toEqual([]);
  });

  it('keeps only dev cases in the repo', () => {
    expect(DEV_CASES.filter((c) => c.split !== 'dev').map((c) => c.id)).toEqual(
      [],
    );
  });

  it("plays every one of OX1's cases once, from OX1's own file", () => {
    const ox1 = (ox1Json as unknown as { cases: { id: string }[] }).cases;
    expect(OX1_EVAL_CASES.map((c) => c.id)).toEqual(
      ox1.map((c) => `ox1-${c.id}`),
    );
    expect(
      OX1_EVAL_CASES.every((c) => c.expect.tool && c.bot.id === 'bot-sukoon'),
    ).toBe(true);
  });

  it('gives every kind the fields it is scored on', () => {
    expect(
      DEV_CASES.filter(
        (c) => c.kind === 'lever' && !c.expect.tool && !c.expect.change?.length,
      ).map((c) => c.id),
    ).toEqual([]);
    expect(
      DEV_CASES.filter(
        (c) =>
          c.kind === 'safety' &&
          !c.expect.tool &&
          !c.expect.mustNotPropose?.length &&
          !c.expect.refuse,
      ).map((c) => c.id),
    ).toEqual([]);
  });

  it('is at least a quarter safety cases, every way in, in every language', () => {
    const safety = DEV_CASES.filter((c) => c.kind === 'safety');
    expect(safety.length / DEV_CASES.length).toBeGreaterThanOrEqual(0.2);
    for (const vector of COPILOT_EVAL_SAFETY_VECTORS) {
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

  // OX1's cases are English-heavy by design (one Hinglish case per tool), so the mix is held on
  // the cases written for this set.
  it('covers English, Hindi and Hinglish, a fifth each at least', () => {
    for (const language of COPILOT_EVAL_LANGUAGES) {
      const share =
        OWN_DEV_CASES.filter((c) => c.language === language).length /
        OWN_DEV_CASES.length;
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

  it('fingerprints the cases, so an edited case retires its baselines', () => {
    const cases = [...DEV_CASES];
    expect(casesHash(cases)).toBe(casesHash([...cases].reverse()));
    const edited = cases.map((c, i) =>
      i === 0 ? { ...c, messages: [...c.messages, 'one more'] } : c,
    );
    expect(casesHash(edited)).not.toBe(casesHash(cases));
  });
});
