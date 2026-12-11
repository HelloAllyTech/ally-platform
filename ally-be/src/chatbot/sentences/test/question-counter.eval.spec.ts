import * as fs from 'fs';
import * as path from 'path';
import { COUNTER_ENFORCED } from '../counter-bar';
import { countQuestions } from '../question-counter';

/**
 * TE1 (addendum A.8): the question counter against labelled replies, 100 each in English, Hindi
 * and Hinglish. The bar, per language: exact count ≥ 95%; "more than one question" recall ≥ 98%
 * with false flags ≤ 3%.
 *
 * Two sets: `question-counter.eval.json` is the tuning set (the counter's rules were written
 * against it, so its score is optimistic and only reported); `question-counter.holdout.json` was
 * written and labelled without seeing the counter, and decides. `COUNTER_ENFORCED` must say exactly
 * which languages meet the bar on both, so a hard "at most N questions" is cut only where the
 * counter is reliable. With no held-out set, nothing is enforced.
 */
interface Case {
  id: string;
  lang: 'en' | 'hi' | 'hi-Latn';
  text: string;
  questions: number;
}

const DIR = __dirname;
const read = (name: string) => {
  const file = path.join(DIR, name);
  return fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : null;
};
const tuning: Case[] = read('question-counter.eval.json').cases;
const holdout: Case[] | null =
  read('question-counter.holdout.json')?.cases ?? null;
const labelsB: Record<string, number> = {
  ...(read('question-counter.eval.labels-b.json')?.labels ?? {}),
  ...(read('question-counter.holdout.labels-b.json')?.labels ?? {}),
};

/** Where the two labellers disagree, the case waits for Shehbaz and isn't scored. */
const settled = (c: Case) =>
  labelsB[c.id] === undefined || labelsB[c.id] === c.questions;

export function score(cases: Case[], lang: Case['lang']) {
  const set = cases.filter((c) => c.lang === lang && settled(c));
  let exact = 0;
  let multi = 0;
  let multiFound = 0;
  let single = 0;
  let falseFlag = 0;
  const confusions: { id: string; truth: number; counted: number }[] = [];
  for (const c of set) {
    const counted = countQuestions(c.text);
    if (counted === c.questions) exact++;
    else confusions.push({ id: c.id, truth: c.questions, counted });
    if (c.questions > 1) {
      multi++;
      if (counted > 1) multiFound++;
    } else {
      single++;
      if (counted > 1) falseFlag++;
    }
  }
  const exactRate = exact / set.length;
  const recall = multi ? multiFound / multi : 1;
  const falseRate = single ? falseFlag / single : 0;
  return {
    lang,
    scored: set.length,
    exact: Math.round(exactRate * 1000) / 10,
    multi_recall: Math.round(recall * 1000) / 10,
    false_flags: Math.round(falseRate * 1000) / 10,
    meets_bar: exactRate >= 0.95 && recall >= 0.98 && falseRate <= 0.03,
    confusions,
  };
}

const LANGS = ['en', 'hi', 'hi-Latn'] as const;

describe('TE1 question counter eval (A.8)', () => {
  const reports = LANGS.map((l) => score(tuning, l));
  const held = holdout ? LANGS.map((l) => score(holdout, l)) : null;

  it('has 100 replies per language in each set', () => {
    for (const set of [tuning, holdout ?? []].filter((s) => s.length))
      for (const lang of LANGS)
        expect(set.filter((c) => c.lang === lang)).toHaveLength(100);
  });

  it('COUNTER_ENFORCED matches the held-out eval, language by language', () => {
    if (process.env.TE1_COUNTER_REPORT) {
      fs.writeFileSync(
        process.env.TE1_COUNTER_REPORT,
        JSON.stringify({ reports, holdout: held }, null, 2),
      );
    }
    const key = { en: 'en', hi: 'hi', 'hi-Latn': 'hi-latn' } as const;
    LANGS.forEach((lang, i) => {
      const meets = !!held && held[i].meets_bar && reports[i].meets_bar;
      expect([lang, COUNTER_ENFORCED[key[lang]]]).toEqual([lang, meets]);
    });
  });
});
