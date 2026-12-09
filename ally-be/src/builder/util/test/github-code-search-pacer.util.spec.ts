import {
  GithubCodeSearchPacer,
  isRateLimitError,
} from '../github-code-search-pacer.util';

/** A clock the test moves by hand; `sleep` advances it, so a wait is instant but counted. */
function clock(start = 1_000_000) {
  let now = start;
  const slept: number[] = [];
  return {
    now: () => now,
    advance: (ms: number) => {
      now += ms;
    },
    sleep: async (ms: number) => {
      slept.push(ms);
      now += ms;
    },
    slept,
  };
}

const pacer = (
  c: ReturnType<typeof clock>,
  perMinute = 3,
  maxWaitMs = 20_000,
) =>
  new GithubCodeSearchPacer({
    perMinute,
    maxWaitMs,
    now: c.now,
    sleep: c.sleep,
  });

describe('GithubCodeSearchPacer', () => {
  it('lets the first searches of a minute go at once', async () => {
    const c = clock();
    const p = pacer(c);
    for (let i = 0; i < 3; i += 1) {
      await expect(p.acquire()).resolves.toEqual({ ok: true });
    }
    expect(c.slept).toEqual([]);
  });

  it('makes a search past the per-minute allowance wait for the oldest slot to free', async () => {
    const c = clock();
    const p = pacer(c);
    await p.acquire();
    c.advance(10_000);
    await p.acquire();
    c.advance(5_000);
    await p.acquire();
    c.advance(30_000); // 45s after the first
    await expect(p.acquire()).resolves.toEqual({ ok: true });
    expect(c.slept).toEqual([15_000]);
  });

  it('refuses, without waiting, a search that would wait longer than allowed, and says how long', async () => {
    const c = clock();
    const p = pacer(c);
    await p.acquire();
    await p.acquire();
    await p.acquire();
    await expect(p.acquire()).resolves.toEqual({ ok: false, waitMs: 60_000 });
    expect(c.slept).toEqual([]);
    // A refused search takes no slot: the next one waits for the same oldest slot.
    c.advance(45_000);
    await expect(p.acquire()).resolves.toEqual({ ok: true });
    expect(c.slept).toEqual([15_000]);
  });

  it('hands out slots in arrival order to searches sent together', async () => {
    const c = clock();
    const p = pacer(c, 2, 120_000);
    const order: number[] = [];
    await Promise.all(
      [0, 1, 2, 3].map((i) => p.acquire().then(() => order.push(i))),
    );
    expect(order).toEqual([0, 1, 2, 3]);
    // Two went at once; the third waited a minute for a slot, the fourth went with it.
    expect(c.slept).toEqual([60_000]);
  });

  it('counts time queued behind a waiting search against the allowance', async () => {
    const c = clock();
    const p = pacer(c, 1, 40_000);
    await p.acquire();
    c.advance(30_000);
    const second = p.acquire(); // waits 30s for the slot
    const third = p.acquire(); // would queue 30s, then wait 60s more
    await expect(second).resolves.toEqual({ ok: true });
    await expect(third).resolves.toEqual({ ok: false, waitMs: 60_000 });
  });

  it('stops every search until the reset GitHub announces when the budget is spent', async () => {
    const c = clock(1_700_000_000_000);
    const p = pacer(c, 9);
    const resetAt = Math.floor(c.now() / 1_000) + 12;
    p.observe({ 'x-ratelimit-remaining': '0', 'x-ratelimit-reset': resetAt });
    expect(p.waitFor()).toBe(resetAt * 1_000 + 1_000 - c.now());
    await expect(p.acquire()).resolves.toEqual({ ok: true });
    expect(c.slept[0]).toBeGreaterThanOrEqual(11_000);
    expect(c.slept[0]).toBeLessThanOrEqual(13_000);
  });

  it('waits out retry-after on a rate-limit answer, and a whole minute when GitHub names no time', () => {
    const c = clock();
    const p = pacer(c, 9);
    p.observe({ 'retry-after': '7' }, 429);
    expect(p.waitFor()).toBe(7_000);
    const q = pacer(c, 9);
    q.observe({}, 429);
    expect(q.waitFor()).toBe(60_000);
  });

  it('ignores budget headers with quota left, and reads a Headers-like object', () => {
    const c = clock();
    const p = pacer(c, 9);
    p.observe({ 'x-ratelimit-remaining': '4', 'x-ratelimit-reset': '1' });
    expect(p.waitFor()).toBe(0);
    const headers = {
      get: (name: string) => (name === 'retry-after' ? '3' : undefined),
    };
    p.observe(headers as never, 403);
    expect(p.waitFor()).toBe(3_000);
  });
});

describe('isRateLimitError', () => {
  const err = (status: number, headers = {}, data = {}) => ({
    response: { status, headers, data },
  });

  it('takes every 429, and a 403 only when GitHub says it is a rate limit', () => {
    expect(isRateLimitError(err(429))).toBe(true);
    expect(isRateLimitError(err(403, { 'x-ratelimit-remaining': '0' }))).toBe(
      true,
    );
    expect(isRateLimitError(err(403, { 'retry-after': '30' }))).toBe(true);
    expect(
      isRateLimitError(
        err(403, {}, { message: 'You have exceeded a secondary rate limit.' }),
      ),
    ).toBe(true);
    expect(isRateLimitError(err(403, {}, { message: 'Forbidden' }))).toBe(
      false,
    );
    expect(isRateLimitError(err(422))).toBe(false);
    expect(isRateLimitError(new Error('socket hang up'))).toBe(false);
  });
});
