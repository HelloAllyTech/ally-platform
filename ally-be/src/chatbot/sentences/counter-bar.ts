import type { ReplyLanguage } from '../engine/reply-language';

/**
 * TE1 (addendum A.8): languages where the question counter meets its bar on the eval set
 * (`test/question-counter.eval.json`): exact count ≥ 95%, "more than one" recall ≥ 98% and
 * false flags ≤ 3%. Elsewhere "at most N questions" stays a soft instruction: it is asked for,
 * never cut. Updated only from the eval's report (`test/question-counter.eval.spec.ts` checks it
 * matches), never by hand.
 */
export const COUNTER_ENFORCED: Record<ReplyLanguage, boolean> = {
  en: false,
  hi: false,
  'hi-latn': false,
};
