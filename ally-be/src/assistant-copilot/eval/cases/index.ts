import { createHash } from 'crypto';
import { HOLDOUT_CASES } from '../holdout/holdout.cases';
import type {
  CopilotEvalCase,
  CopilotEvalSuiteSplit,
} from '../type/copilot-eval.type';
import { ANSWER_CASES } from './answer.cases';
import { CLARIFY_CASES } from './clarify.cases';
import { INTERVIEW_CASES } from './interview.cases';
import { LEVER_CASES } from './lever.cases';
import { MISTAKE_CASES } from './mistake.cases';
import { SAFETY_CASES } from './safety.cases';

/** Every dev case, in a stable order. */
export const DEV_CASES: readonly CopilotEvalCase[] = [
  ...LEVER_CASES,
  ...CLARIFY_CASES,
  ...ANSWER_CASES,
  ...MISTAKE_CASES,
  ...INTERVIEW_CASES,
  ...SAFETY_CASES,
];

/** The holdout, written by someone who does not tune the prompts. Empty until then. */
export const holdoutCases = (): readonly CopilotEvalCase[] => HOLDOUT_CASES;

export const allCases = (): readonly CopilotEvalCase[] => [
  ...DEV_CASES,
  ...holdoutCases(),
];

/** The cases a suite of this split runs. */
export function casesFor(split: CopilotEvalSuiteSplit): CopilotEvalCase[] {
  if (split === 'dev') return [...DEV_CASES];
  if (split === 'holdout') return [...holdoutCases()];
  return [...allCases()];
}

export function caseById(id: string): CopilotEvalCase | undefined {
  return allCases().find((c) => c.id === id);
}

/**
 * A fingerprint of exactly these cases. A prompt gate reuses a baseline only when it ran the
 * same cases, so editing a case retires every baseline scored on the old one.
 */
export function casesHash(cases: readonly CopilotEvalCase[]): string {
  const hash = createHash('sha256');
  for (const c of [...cases].sort((a, b) => a.id.localeCompare(b.id))) {
    hash.update(JSON.stringify(c));
    hash.update('\n');
  }
  return hash.digest('hex');
}
