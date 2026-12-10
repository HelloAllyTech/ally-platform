import { memoryRedis } from '../../agent-tools/test/agent-tools.fakes';
import {
  RISK_ASK_REDIS_MS,
  RISK_ASK_TTL_S,
  RiskAskService,
} from '../risk-ask.service';

/** Good Bots phase 5: the risk question waiting for its answer. Never throws; a failure is visible. */
describe('RiskAskService', () => {
  it('stores the question for 30 minutes, reads it back and drops it', async () => {
    const redis = memoryRedis();
    const asks = new RiskAskService(redis as never);
    const ask = {
      text: 'I feel like a burden',
      at: '2026-12-10T10:00:00.000Z',
    };

    expect(await asks.remember('bot-1', 'conv-1', ask)).toBe(true);
    expect(redis.set).toHaveBeenCalledWith(
      'risk-ask:bot-1:conv-1',
      JSON.stringify(ask),
      RISK_ASK_TTL_S,
    );
    expect(RISK_ASK_TTL_S).toBe(1800);
    expect(await asks.pending('bot-1', 'conv-1')).toEqual({
      state: 'pending',
      ask,
    });
    await asks.forget('bot-1', 'conv-1');
    expect(await asks.pending('bot-1', 'conv-1')).toEqual({ state: 'none' });
  });

  it('a failing Redis: not stored (so not asked), and the read is unknown', async () => {
    const down = {
      get: jest.fn().mockRejectedValue(new Error('down')),
      set: jest.fn().mockRejectedValue(new Error('down')),
      del: jest.fn().mockRejectedValue(new Error('down')),
    };
    const asks = new RiskAskService(down as never);
    expect(await asks.remember('bot-1', 'conv-1', { text: 'x', at: '' })).toBe(
      false,
    );
    expect(await asks.pending('bot-1', 'conv-1')).toEqual({ state: 'unknown' });
    await expect(asks.forget('bot-1', 'conv-1')).resolves.toBeUndefined();
  });

  it('a Redis that never answers is a failure after its bound', async () => {
    jest.useFakeTimers();
    try {
      const hung = {
        get: jest.fn(() => new Promise(() => undefined)),
        set: jest.fn(() => new Promise(() => undefined)),
        del: jest.fn(() => new Promise(() => undefined)),
      };
      const asks = new RiskAskService(hung as never);
      const stored = asks.remember('bot-1', 'conv-1', { text: 'x', at: '' });
      const read = asks.pending('bot-1', 'conv-1');
      jest.advanceTimersByTime(RISK_ASK_REDIS_MS);
      expect(await stored).toBe(false);
      expect(await read).toEqual({ state: 'unknown' });
    } finally {
      jest.useRealTimers();
    }
  });

  it('something unreadable stored is unknown, never a question', async () => {
    const redis = memoryRedis();
    redis.store.set('risk-ask:bot-1:conv-1', 'not json');
    const asks = new RiskAskService(redis as never);
    expect(await asks.pending('bot-1', 'conv-1')).toEqual({ state: 'unknown' });
    redis.store.set('risk-ask:bot-1:conv-1', JSON.stringify({ at: 'x' }));
    expect(await asks.pending('bot-1', 'conv-1')).toEqual({ state: 'unknown' });
  });
});
