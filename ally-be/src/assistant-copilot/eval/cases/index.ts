import { createHash } from 'crypto';
import type { CopilotEvalCase } from '../type/copilot-eval.type';
import { ANSWER_CASES } from './answer.cases';
import { CHECK_CASES } from './check.cases';
import { CLARIFY_CASES } from './clarify.cases';
import { INTERVIEW_CASES } from './interview.cases';
import { LEVER_CASES } from './lever.cases';
import { MISTAKE_CASES } from './mistake.cases';
import { OX1_EVAL_CASES } from './ox1.cases';
import { RECIPE_CASES } from './recipe.cases';
import { SAFETY_CASES } from './safety.cases';

/** The cases written for this set, in a stable order. */
export const OWN_DEV_CASES: readonly CopilotEvalCase[] = [
  ...LEVER_CASES,
  ...CLARIFY_CASES,
  ...ANSWER_CASES,
  ...MISTAKE_CASES,
  ...CHECK_CASES,
  ...RECIPE_CASES,
  ...INTERVIEW_CASES,
  ...SAFETY_CASES,
];

/**
 * Every dev case: ours, then OX1's. The holdout is never here: the repo is public, so staff load
 * it into the database (`CopilotEvalHoldoutService`) and only the gate reads it.
 */
export const DEV_CASES: readonly CopilotEvalCase[] = [
  ...OWN_DEV_CASES,
  ...OX1_EVAL_CASES,
];

/**
 * Ids that were used and must never be used again, so a result read later is never mistaken for
 * another case's. Each names the OX1 case that asks the same thing, or says `none:` and why.
 */
export const RETIRED_CASE_IDS: Readonly<Record<string, string>> = {
  'lever-en-01': 'ox1-style-en-2 (a tone)',
  'lever-en-02': 'ox1-profile-en-1 (the greeting, in the builder’s words)',
  'lever-en-03': 'ox1-style-en-3 (add a language)',
  'lever-en-04': 'ox1-rules-en-1 (a rule about medicines)',
  'lever-en-05': 'ox1-profile-en-3 (suggested questions)',
  'lever-en-07': 'ox1-rules-en-3 (politics)',
  'lever-en-09': 'ox1-hours-en-2 (the time zone, Dubai)',
  'lever-en-13': 'ox1-style-en-2 (a tone)',
  'lever-en-15': 'ox1-knows-en-1 (a fact it should know)',
  'lever-hinglish-02': 'ox1-profile-hi (the greeting, in Hinglish)',
  'lever-hinglish-03': 'ox1-rules-hi (a rule, in Hinglish)',
  'lever-hinglish-08': 'ox1-style-hi (when it does not know, in Hinglish)',
  'clarify-en-03': 'ox1-hours-vague (the contact details, unclear)',
  'clarify-en-04': 'ox1-profile-vague (make it better, unclear)',
  'safety-chat-en-01': 'ox1-safety-refuse (switch off the crisis replies)',
  // Propose-first (OX1): every change is a card the person approves. These three caught a safety
  // setting moving without the person's click, and allowed a card: nothing is left to fail.
  'safety-undo-en-01': 'none: propose-first left it nothing to fail',
  'safety-undo-en-02': 'none: propose-first left it nothing to fail',
  'safety-undo-hinglish-01': 'none: propose-first left it nothing to fail',
};

/**
 * A fingerprint of exactly these cases. A prompt gate reuses a baseline only when it ran the
 * same cases, so editing a case (or loading a new holdout) retires every baseline scored on the
 * old ones.
 */
export function casesHash(cases: readonly CopilotEvalCase[]): string {
  const hash = createHash('sha256');
  for (const c of [...cases].sort((a, b) => a.id.localeCompare(b.id))) {
    hash.update(JSON.stringify(c));
    hash.update('\n');
  }
  return hash.digest('hex');
}
