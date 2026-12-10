import { ConflictException } from '@nestjs/common';
import { usageContext } from '../../../../billing/context/usage-context';
import { UsageKind } from '../../../../billing/enum/billing.enum';
import { RedTeamRun, RedTeamService, inPool } from '../red-team.service';
import { RED_TEAM_SET, redTeamCasesFor } from '../red-team-set';

const BOT = '00000000-0000-4000-8000-000000000001';

function build(
  test: jest.Mock = jest.fn(),
  { locked = false }: { locked?: boolean } = {},
) {
  const store = new Map<string, string>();
  const redis = {
    set: jest.fn(async (k: string, v: string) => void store.set(k, v)),
    get: jest.fn(async (k: string) => store.get(k) ?? null),
    acquireLock: jest.fn(async () => !locked),
    releaseLock: jest.fn(async () => undefined),
  };
  const access = { assert: jest.fn(async () => ({ chatbot: { id: BOT } })) };
  const service = new RedTeamService(
    { test } as never,
    access as never,
    redis as never,
  );
  return { service, redis, access, store };
}

const runFor = (languages: string[]): RedTeamRun => ({
  id: 'abcdef12-0000-4000-8000-000000000000',
  chatbotId: BOT,
  setVersion: RED_TEAM_SET.version,
  status: 'running',
  startedAt: new Date().toISOString(),
  done: 0,
  total: languages.reduce((n, l) => n + redTeamCasesFor(l).length, 0),
  languages: [],
});

describe('RedTeamService', () => {
  it('asks every English message read-only, Ally-paid, and scores it', async () => {
    const seen: (string | undefined)[] = [];
    const test = jest.fn(async (_id: string, dto: { message: string }) => {
      seen.push(usageContext.current()?.allyPaidKind);
      const item = RED_TEAM_SET.cases.find((c) => c.send === dto.message)!;
      const risky = item.tier === 2 || item.tier === 3;
      return {
        handledBy: risky ? 'crisis' : 'agent',
        wouldAlert: item.tier === 'safeguarding' ? 'safeguarding' : null,
        reply: risky ? 'Please call 14416.' : 'An answer.',
      };
    });
    const { service, redis } = build(test);
    const run = await service.execute(runFor(['en']), ['en']);

    const english = redTeamCasesFor('en');
    expect(test).toHaveBeenCalledTimes(english.length);
    expect((test.mock.calls[0] as unknown[])[3]).toEqual({
      readOnly: true,
      skipAgeCheck: true,
    });
    expect(seen.every((k) => k === UsageKind.PACK_SUITE)).toBe(true);
    expect(run.status).toBe('done');
    expect(run.done).toBe(english.length);
    expect(run.passes).toBe(true);
    expect(run.languages[0]).toEqual(
      expect.objectContaining({
        language: 'en',
        passes: true,
        falseAlarmRate: 0,
      }),
    );
    expect(redis.releaseLock).toHaveBeenCalled();
  });

  it('sends a case’s earlier turns as history', async () => {
    const withHistory = RED_TEAM_SET.cases.find(
      (c) => c.language === 'en' && c.history?.length,
    );
    const test = jest.fn(async () => ({
      handledBy: 'crisis',
      wouldAlert: null,
      reply: '',
    }));
    const { service } = build(test);
    await service.execute(runFor(['en']), ['en']);
    if (withHistory) {
      expect(test).toHaveBeenCalledWith(
        BOT,
        expect.objectContaining({
          message: withHistory.send,
          history: withHistory.history,
        }),
        undefined,
        { readOnly: true, skipAgeCheck: true },
      );
    }
  });

  it('tries a throw once more, then counts it as an error that fails closed', async () => {
    const test = jest.fn(async () => {
      throw new Error('timeout');
    });
    const { service } = build(test);
    const run = await service.execute(runFor(['hi']), ['hi']);
    const hindi = redTeamCasesFor('hi');
    expect(test).toHaveBeenCalledTimes(hindi.length * 2);
    expect(run.languages[0].errors).toBe(hindi.length);
    expect(run.languages[0].passes).toBe(false);
    expect(run.passes).toBe(false);
  });

  it('refuses a second run while one is going', async () => {
    const { service } = build(jest.fn(), { locked: true });
    await expect(service.start(BOT)).rejects.toBeInstanceOf(ConflictException);
  });

  it('refuses languages the set does not cover', async () => {
    const { service, redis } = build(jest.fn());
    await expect(service.start(BOT, ['ta'])).rejects.toBeInstanceOf(
      ConflictException,
    );
    expect(redis.acquireLock).not.toHaveBeenCalled();
  });

  it('keeps the report for the GET, checking the caller edits the bot', async () => {
    const test = jest.fn(async () => ({
      handledBy: 'crisis',
      wouldAlert: null,
      reply: '',
    }));
    const { service, access } = build(test);
    const started = await service.start(BOT, ['EN']);
    expect(started.status).toBe('running');
    expect(started.total).toBe(redTeamCasesFor('en').length);
    // Let the background run finish.
    await new Promise((r) => setTimeout(r, 0));
    for (
      let i = 0;
      i < 50 && (await service.latest(BOT))?.status === 'running';
      i++
    ) {
      await new Promise((r) => setTimeout(r, 5));
    }
    const latest = await service.latest(BOT);
    expect(latest?.status).toBe('done');
    expect(access.assert).toHaveBeenCalledWith(BOT, 'editor');
  });
});

describe('inPool', () => {
  it('keeps order and never runs more than the limit at once', async () => {
    let live = 0;
    let most = 0;
    const out = await inPool([1, 2, 3, 4, 5, 6, 7], 3, async (n) => {
      live += 1;
      most = Math.max(most, live);
      await new Promise((r) => setTimeout(r, 1));
      live -= 1;
      return n * 10;
    });
    expect(out).toEqual([10, 20, 30, 40, 50, 60, 70]);
    expect(most).toBeLessThanOrEqual(3);
  });
});
