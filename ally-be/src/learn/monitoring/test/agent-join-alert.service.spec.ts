import { DataSource } from 'typeorm';
import {
  ALERTING_KEY,
  AgentJoinAlertService,
  COOLDOWN_KEY,
} from '../agent-join-alert.service';
import { scheduledTaskRegistry } from '../../../scheduler/registry/scheduled-task.registry';

jest.mock('../../../logger/logger.service', () => ({
  LoggerService: {
    getInstance: jest.fn().mockReturnValue({
      info: jest.fn(),
      error: jest.fn(),
      warn: jest.fn(),
      debug: jest.fn(),
    }),
  },
}));

/** A Redis stand-in shared by "replicas", with real NX/TTL semantics on a fake clock. */
class FakeRedis {
  store = new Map<string, { value: string; until: number | null }>();
  failing = false;
  constructor(private readonly clock: { now: number }) {}
  private live(key: string) {
    const e = this.store.get(key);
    if (!e) return null;
    if (e.until !== null && e.until <= this.clock.now) {
      this.store.delete(key);
      return null;
    }
    return e;
  }
  private check() {
    if (this.failing) throw new Error('redis down');
  }
  async setIfAbsent(key: string, value: string, ttl: number) {
    this.check();
    if (this.live(key)) return false;
    this.store.set(key, { value, until: this.clock.now + ttl * 1000 });
    return true;
  }
  async get(key: string) {
    this.check();
    return this.live(key)?.value ?? null;
  }
  async set(key: string, value: string, ttl?: number) {
    this.check();
    this.store.set(key, {
      value,
      until: ttl ? this.clock.now + ttl * 1000 : null,
    });
  }
  async take(key: string) {
    this.check();
    const v = this.live(key)?.value ?? null;
    this.store.delete(key);
    return v;
  }
  async del(key: string) {
    this.check();
    this.store.delete(key);
  }
}

const T0 = Date.parse('2026-12-17T10:50:00Z');
const MIN = 60_000;

describe('AgentJoinAlertService', () => {
  let clock: { now: number };
  let redis: FakeRedis;
  let query: jest.Mock;
  let sendBlocks: jest.Mock;
  let env: Record<string, string | undefined>;
  let row: Record<string, unknown>;

  const make = (withRedis = true) =>
    new AgentJoinAlertService(
      { query } as unknown as DataSource,
      { get: (k: string) => env[k] } as never,
      { sendBlocks } as never,
      withRedis ? (redis as never) : undefined,
    );

  const bad = (failed = 5, dispatched = 12) => {
    row = {
      dispatched,
      failed,
      first_failed_at: new Date('2026-12-17T10:42:10Z'),
      last_failed_at: new Date('2026-12-17T10:48:05Z'),
    };
  };
  const good = () => {
    row = {
      dispatched: 8,
      failed: 0,
      first_failed_at: null,
      last_failed_at: null,
    };
  };
  const tick = (svc: AgentJoinAlertService, minutes = 2) => {
    clock.now += minutes * MIN;
    return svc.runScheduled(new Date(clock.now));
  };

  beforeEach(() => {
    clock = { now: T0 };
    jest.spyOn(Date, 'now').mockImplementation(() => clock.now);
    redis = new FakeRedis(clock);
    env = { NODE_ENV: 'production' };
    good();
    query = jest.fn(async () => [row]);
    sendBlocks = jest.fn(async () => ({ ok: true }));
  });
  afterEach(() => jest.restoreAllMocks());

  it('registers on the two-minute tick', () => {
    const spy = jest.spyOn(scheduledTaskRegistry, 'register');
    make().onModuleInit();
    expect(spy).toHaveBeenCalledWith(
      '2min',
      'agent-join-alert',
      expect.any(Function),
    );
  });

  describe('switch', () => {
    it('is on by default in production only', async () => {
      env = { NODE_ENV: 'development' };
      expect(await make().runScheduled()).toBe('disabled');
      expect(query).not.toHaveBeenCalled();
      env = { NODE_ENV: 'production' };
      expect(make().enabled()).toBe(true);
    });
    it('AGENT_JOIN_ALERT_ENABLED overrides either way', () => {
      env = { NODE_ENV: 'development', AGENT_JOIN_ALERT_ENABLED: 'true' };
      expect(make().enabled()).toBe(true);
      env = { NODE_ENV: 'production', AGENT_JOIN_ALERT_ENABLED: 'off' };
      expect(make().enabled()).toBe(false);
    });
  });

  describe('query window', () => {
    it('counts dispatches from now-10min to now-90s by default', async () => {
      await make().runScheduled(new Date(T0));
      const [, params] = query.mock.calls[0];
      expect(params[0]).toEqual(new Date(T0 - 10 * MIN));
      expect(params[1]).toEqual(new Date(T0 - 90_000));
    });
    it('reads window, grace and threshold from config', async () => {
      env.AGENT_JOIN_ALERT_WINDOW_MINUTES = '20';
      env.AGENT_JOIN_ALERT_GRACE_SECONDS = '120';
      env.AGENT_JOIN_ALERT_THRESHOLD = '6';
      bad(5);
      expect(await make().runScheduled(new Date(T0))).toBe('ok');
      const [, params] = query.mock.calls[0];
      expect(params[0]).toEqual(new Date(T0 - 20 * MIN));
      expect(params[1]).toEqual(new Date(T0 - 120_000));
    });
    it('ignores nonsense config values', () => {
      env.AGENT_JOIN_ALERT_THRESHOLD = 'abc';
      env.AGENT_JOIN_ALERT_WINDOW_MINUTES = '-1';
      expect(make().settings()).toEqual({
        threshold: 3,
        windowMinutes: 10,
        graceSeconds: 90,
        cooldownMinutes: 30,
      });
    });
    it('keeps the grace shorter than the window', () => {
      env.AGENT_JOIN_ALERT_WINDOW_MINUTES = '2';
      env.AGENT_JOIN_ALERT_GRACE_SECONDS = '600';
      expect(make().settings().graceSeconds).toBe(60);
    });
  });

  describe('threshold', () => {
    it('does nothing below the threshold', async () => {
      bad(2);
      expect(await make().runScheduled()).toBe('ok');
      expect(sendBlocks).not.toHaveBeenCalled();
    });
    it('alerts at the threshold with count, window, times and share', async () => {
      bad(3, 12);
      expect(await make().runScheduled(new Date(T0))).toBe('alerted');
      const { text } = sendBlocks.mock.calls[0][0];
      expect(text).toContain('3 of 12 sessions (25%)');
      expect(text).toContain('last 10 min');
      expect(text).toContain('90 s');
      expect(text).toContain('First failed dispatch 10:42 UTC, last 10:48 UTC');
      expect(text).toContain('window 10:40 UTC–10:48 UTC');
    });
    it('posts to AGENT_JOIN_ALERT_SLACK_CHANNEL when set', async () => {
      env.AGENT_JOIN_ALERT_SLACK_CHANNEL = 'C-OPS';
      bad();
      await make().runScheduled();
      expect(sendBlocks.mock.calls[0][0].channel).toBe('C-OPS');
    });
  });

  describe('dedupe and recovery', () => {
    it('alerts once per 30 min while bad, then once recovered', async () => {
      const svc = make();
      bad();
      const outcomes: string[] = [];
      for (let i = 0; i < 16; i += 1) outcomes.push(await tick(svc)); // 32 minutes bad
      expect(outcomes.filter((o) => o === 'alerted')).toHaveLength(2);
      expect(outcomes[0]).toBe('alerted');
      expect(outcomes[15]).toBe('alerted'); // the 30-minute reminder
      good();
      expect(await tick(svc)).toBe('recovered');
      expect(sendBlocks).toHaveBeenCalledTimes(3);
      expect(sendBlocks.mock.calls[2][0].text).toContain('recovered');
      expect(sendBlocks.mock.calls[2][0].text).toContain(
        'alerting since 10:52 UTC',
      );
      expect(await tick(svc)).toBe('ok');
      expect(sendBlocks).toHaveBeenCalledTimes(3);
    });

    it('a fresh outage after recovery alerts straight away', async () => {
      const svc = make();
      bad();
      await tick(svc);
      good();
      await tick(svc);
      bad();
      expect(await tick(svc)).toBe('alerted');
      expect(redis.store.has(ALERTING_KEY)).toBe(true);
    });

    it('two replicas sharing Redis never both post', async () => {
      const a = make();
      const b = make();
      bad();
      expect(await tick(a)).toBe('alerted');
      expect(await tick(b)).toBe('suppressed');
      expect(await tick(a)).toBe('suppressed');
      good();
      expect(await tick(b)).toBe('recovered');
      expect(await tick(a)).toBe('ok');
      expect(sendBlocks).toHaveBeenCalledTimes(2);
    });

    it('a failed post frees the cooldown so the next tick retries', async () => {
      const svc = make();
      bad();
      sendBlocks.mockResolvedValueOnce({ ok: false });
      expect(await tick(svc)).toBe('error');
      expect(redis.store.has(COOLDOWN_KEY)).toBe(false);
      expect(await tick(svc)).toBe('alerted');
    });

    it('a failed recovery post is retried', async () => {
      const svc = make();
      bad();
      await tick(svc);
      good();
      sendBlocks.mockResolvedValueOnce({ ok: false });
      expect(await tick(svc)).toBe('error');
      expect(await tick(svc)).toBe('recovered');
    });

    it('falls back to memory when Redis is down', async () => {
      redis.failing = true;
      const svc = make();
      bad();
      expect(await tick(svc)).toBe('alerted');
      expect(await tick(svc)).toBe('suppressed');
      good();
      expect(await tick(svc)).toBe('recovered');
    });

    it('works with no Redis provider at all', async () => {
      const svc = make(false);
      bad();
      expect(await tick(svc)).toBe('alerted');
      expect(await tick(svc)).toBe('suppressed');
    });
  });

  describe('never throws', () => {
    it('a failing query returns error', async () => {
      query.mockRejectedValueOnce(new Error('db down'));
      await expect(make().runScheduled()).resolves.toBe('error');
    });
    it('a throwing Slack client returns error', async () => {
      bad();
      sendBlocks.mockRejectedValueOnce(new Error('boom'));
      await expect(make().runScheduled()).resolves.toBe('error');
    });
    it('an empty result is ok', async () => {
      query.mockResolvedValueOnce([]);
      await expect(make().runScheduled()).resolves.toBe('ok');
    });
  });
});
