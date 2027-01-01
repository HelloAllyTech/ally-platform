import { AnalyticsDesk } from '../generator/analytics-desk';

const desk = (agent: object, limits = {}) =>
  new AnalyticsDesk(
    agent as never,
    { atOnce: 2, waitMs: 20, quickTimeoutMs: 200, ...limits },
    jest.fn(),
  );

describe('AnalyticsDesk', () => {
  it('picks up an answer that took longer than one call, and charges for it once', async () => {
    let answer!: (v: object) => void;
    const askTotalsInDepth = jest.fn(
      () => new Promise<object>((r) => (answer = r)),
    );
    const d = desk({ askTotalsInDepth });
    expect(await d.ask('r', 'q')).toBeNull();
    expect(d.knows('r', 'q')).toBe(true);
    answer({ ok: true, text: '12 of 40.', costUsd: 0.03 });
    expect(await d.ask('r', 'q')).toEqual({
      answer: { ok: true, text: '12 of 40.', costUsd: 0.03 },
      charge: true,
    });
    expect((await d.ask('r', 'q'))?.charge).toBe(false);
    expect(askTotalsInDepth).toHaveBeenCalledTimes(1);
    expect(d.asked('r')).toBe(1);
    d.forget('r');
    expect(d.asked('r')).toBe(0);
  });

  it('asks the one-query planner when the agent cannot be reached', async () => {
    const d = desk({
      askTotalsInDepth: jest.fn(async () => {
        throw new Error('no credentials');
      }),
      askTotals: jest.fn(async () => ({ ok: true, lines: ['n: 4'], sql: '' })),
    });
    expect((await d.ask('r', 'q'))?.answer).toEqual({
      ok: true,
      text: 'n: 4.',
      costUsd: null,
    });
  });

  it('works on a few questions at a time', async () => {
    const open: (() => void)[] = [];
    const askTotalsInDepth = jest.fn(
      () =>
        new Promise<object>((r) =>
          open.push(() => r({ ok: true, text: 'x', costUsd: 0 })),
        ),
    );
    const d = desk({ askTotalsInDepth });
    await Promise.all(['a', 'b', 'c'].map((q) => d.ask('r', q)));
    expect(askTotalsInDepth).toHaveBeenCalledTimes(2);
    open[0]();
    await d.ask('r', 'c');
    expect(askTotalsInDepth).toHaveBeenCalledTimes(3);
  });

  it('asks again after nobody answered, and keeps an answer that says no', async () => {
    const askTotals = jest
      .fn()
      .mockRejectedValueOnce(new Error('down'))
      .mockResolvedValue({ ok: false, reason: 'not in the data' });
    const d = desk({ askTotals });
    expect((await d.ask('r', 'q'))?.answer).toMatchObject({ ok: false });
    expect(d.knows('r', 'q')).toBe(false);
    await d.ask('r', 'q');
    await d.ask('r', 'q');
    expect(askTotals).toHaveBeenCalledTimes(2);
    expect(d.asked('r')).toBe(2);
  });
});
