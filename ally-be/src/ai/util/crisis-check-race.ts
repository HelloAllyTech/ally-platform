import type { CrisisCheckResponse } from '../dto/knowledge.dto';

/**
 * The crisis check's requests for one message, as outcomes (11 Dec, the hedge in
 * `AiService.checkWhatsAppCrisis`): a second request may run beside a slow first one, and the first
 * verdict that answers wins. Pure: no I/O, no timers.
 */

/** How one request ended: a verdict (perhaps one ally-ai marked `failed`), or the error it threw. */
export type CrisisCheckOutcome =
  | { verdict: CrisisCheckResponse }
  | { error: unknown };

/** A request as its outcome, so it never rejects. */
export const settleCrisisCheck = (
  request: Promise<CrisisCheckResponse>,
): Promise<CrisisCheckOutcome> =>
  request.then(
    (verdict) => ({ verdict }),
    (error: unknown) => ({ error }),
  );

/** Whether the classifier answered: a verdict ally-ai did not mark `failed`. */
export const answered = (
  outcome: CrisisCheckOutcome,
): outcome is { verdict: CrisisCheckResponse } =>
  'verdict' in outcome && !outcome.verdict?.failed;

/**
 * The first outcome that answered, as soon as it comes. When none does, once every request has
 * ended: a `failed` verdict if one came back (the engine reads it as it reads an error), otherwise
 * the first request's error.
 */
export function firstAnsweredOf(
  requests: Promise<CrisisCheckOutcome>[],
): Promise<CrisisCheckOutcome> {
  return new Promise((resolve) => {
    const ended: CrisisCheckOutcome[] = new Array(requests.length);
    let pending = requests.length;
    requests.forEach((request, index) => {
      void request.then((outcome) => {
        ended[index] = outcome;
        pending -= 1;
        if (answered(outcome)) {
          resolve(outcome);
        } else if (pending === 0) {
          resolve(ended.find((o) => 'verdict' in o) ?? ended[0]);
        }
      });
    });
  });
}

/** The verdict, or the error thrown, exactly as a caller saw them before the hedge. */
export function unwrapCrisisCheck(
  outcome: CrisisCheckOutcome,
): CrisisCheckResponse {
  if ('verdict' in outcome) return outcome.verdict;
  throw outcome.error;
}
