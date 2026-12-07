import { StrategyAnswerKind } from '../enum/strategy-agent.enum';
import { StrategyPassesService } from '../service/strategy-passes.service';
import { isUuid, onlyUuids } from '../util/strategy-ids.util';

// The id a model returned in prod on 2026-12-05: one character short, so Postgres rejected it
// ("invalid input syntax for type uuid") and every fast pass failed on retry.
const TRUNCATED = '160a4ab2-c739-443b-9d9c-9b9e8fbcbf1';
const LIVE_Q = '11111111-1111-4111-8111-111111111111';
const ANSWER = '22222222-2222-4222-8222-222222222222';

function build(value: Record<string, unknown>) {
  const feed = {
    unprocessedAnswers: jest.fn(async () => [
      {
        id: ANSWER,
        kind: StrategyAnswerKind.ANSWER,
        snapshot: { text: 'Who buys?', reading: 'Helplines', affects: [] },
        freeText: null,
        confidence: null,
        createdAt: new Date(),
      },
    ]),
    live: jest.fn(async () => [
      { id: LIVE_Q, status: 'live', text: 'Who pays?' },
    ]),
    bench: jest.fn(async () => []),
    supersede: jest.fn(async () => 1),
    markProcessed: jest.fn(async () => undefined),
    refill: jest.fn(async () => 0),
  };
  const model = {
    snapshot: jest.fn(async () => ({ sections: [] })),
    applyChanges: jest.fn(async () => ({
      applied: [],
      blocked: [],
      touchedElementIds: [],
    })),
  };
  const settings = {
    get: jest.fn(async () => ({ models: {}, recheckDays: 30 })),
  };
  const service = new StrategyPassesService(
    {} as any,
    {} as any,
    model as any,
    {} as any,
    {} as any,
    {} as any,
    feed as any,
    {} as any,
    settings as any,
    {} as any,
    {} as any,
  );
  jest
    .spyOn(service as any, 'structured')
    .mockResolvedValue({ status: 'ok', value, costUsd: 0 });
  jest.spyOn(service as any, 'benchDrafts').mockResolvedValue(undefined);
  const ctx = {
    run: { id: 'run' },
    step: async (_name: string, fn: (log: () => void) => unknown) =>
      fn(() => undefined),
  };
  return { service, feed, model, ctx };
}

describe('model-supplied ids', () => {
  it('accepts only whole uuids', () => {
    expect(isUuid(LIVE_Q)).toBe(true);
    expect(isUuid(TRUNCATED)).toBe(false);
    expect(isUuid(`${LIVE_Q}x`)).toBe(false);
    expect(onlyUuids([LIVE_Q, TRUNCATED, 'e1', 7])).toEqual([LIVE_Q]);
  });
});

describe('fast pass', () => {
  it('drops a cut-off question id and still processes the answers', async () => {
    const { service, feed, ctx } = build({
      changes: [],
      supersede: [
        { questionId: TRUNCATED, reason: 'premise changed' },
        { questionId: LIVE_Q, reason: 'premise changed' },
      ],
    });
    await expect(service.fastPass(ctx as any)).resolves.toBeUndefined();
    expect(feed.supersede).toHaveBeenCalledTimes(1);
    expect(feed.supersede).toHaveBeenCalledWith([LIVE_Q], 'premise changed');
    expect(feed.markProcessed).toHaveBeenCalledWith(ANSWER);
  });

  it('ignores a supersede id for a card the model was not shown', async () => {
    const { service, feed, ctx } = build({
      changes: [],
      supersede: [{ questionId: '33333333-3333-4333-8333-333333333333' }],
    });
    await service.fastPass(ctx as any);
    expect(feed.supersede).not.toHaveBeenCalled();
    expect(feed.markProcessed).toHaveBeenCalledWith(ANSWER);
  });
});
