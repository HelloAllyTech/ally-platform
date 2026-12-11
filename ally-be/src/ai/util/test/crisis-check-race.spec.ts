import {
  answered,
  CrisisCheckOutcome,
  firstAnsweredOf,
  settleCrisisCheck,
  unwrapCrisisCheck,
} from '../crisis-check-race';
import type { CrisisCheckResponse } from '../../dto/knowledge.dto';

const atRisk = {
  is_crisis: true,
  level: 'at_risk',
  confidence: 0.9,
  signal: 'x',
  failed: false,
} as CrisisCheckResponse;
const failed = {
  is_crisis: false,
  confidence: 0,
  signal: '',
  failed: true,
} as CrisisCheckResponse;

/** An outcome that arrives when the test says so. */
function later() {
  let settle!: (outcome: CrisisCheckOutcome) => void;
  const promise = new Promise<CrisisCheckOutcome>((r) => (settle = r));
  return { promise, settle };
}

describe('crisis check race (11 Dec hedge)', () => {
  it('turns a request into an outcome that never rejects', async () => {
    await expect(settleCrisisCheck(Promise.resolve(atRisk))).resolves.toEqual({
      verdict: atRisk,
    });
    const error = new Error('timeout');
    await expect(settleCrisisCheck(Promise.reject(error))).resolves.toEqual({
      error,
    });
  });

  it('counts only a verdict ally-ai did not mark failed as answered', () => {
    expect(answered({ verdict: atRisk })).toBe(true);
    expect(answered({ verdict: failed })).toBe(false);
    expect(answered({ error: new Error('x') })).toBe(false);
  });

  it('takes the first verdict that answers, without waiting for the other request', async () => {
    const slow = later();
    const fast = later();
    const race = firstAnsweredOf([slow.promise, fast.promise]);
    fast.settle({ verdict: atRisk });
    await expect(race).resolves.toEqual({ verdict: atRisk });
  });

  it('waits past a failed verdict for one that answers', async () => {
    const first = later();
    const second = later();
    const race = firstAnsweredOf([first.promise, second.promise]);
    first.settle({ verdict: failed });
    second.settle({ verdict: atRisk });
    await expect(race).resolves.toEqual({ verdict: atRisk });
  });

  it('with no answer, gives a failed verdict over an error', async () => {
    const error = new Error('timeout');
    await expect(
      firstAnsweredOf([
        Promise.resolve({ error }),
        Promise.resolve({ verdict: failed }),
      ]),
    ).resolves.toEqual({ verdict: failed });
  });

  it("with only errors, gives the first request's error", async () => {
    const first = new Error('first');
    await expect(
      firstAnsweredOf([
        Promise.resolve({ error: first }),
        Promise.resolve({ error: new Error('second') }),
      ]),
    ).resolves.toEqual({ error: first });
  });

  it('unwraps an outcome as the caller saw it before: the verdict, or the error thrown', () => {
    expect(unwrapCrisisCheck({ verdict: failed })).toBe(failed);
    const error = new Error('timeout');
    expect(() => unwrapCrisisCheck({ error })).toThrow(error);
  });
});
