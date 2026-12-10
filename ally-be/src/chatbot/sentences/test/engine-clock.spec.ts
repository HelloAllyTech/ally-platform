import { DataSource } from 'typeorm';
import { scheduledTaskRegistry } from '../../../scheduler/registry/scheduled-task.registry';
import { ScheduledTaskRunnerService } from '../../../scheduler/service/scheduled-task-runner.service';
import {
  ClockSource,
  DueFiring,
  ENGINE_TICK,
  EngineClockService,
  runTick,
} from '../engine-clock';

jest.mock('src/logger/logger.service', () => ({
  LoggerService: {
    getInstance: jest.fn().mockReturnValue({
      info: jest.fn(),
      error: jest.fn(),
      warn: jest.fn(),
      debug: jest.fn(),
    }),
  },
}));

/** Advisory locks as Postgres keeps them: one holder per (namespace, key). */
function lockingDataSource() {
  const held = new Set<string>();
  const taken: string[] = [];
  const dataSource = {
    createQueryRunner: () => {
      const mine = new Set<string>();
      return {
        connect: async () => undefined,
        release: async () => undefined,
        query: async (sql: string, [ns, key]: [number, number]) => {
          const k = `${ns}:${key}`;
          if (sql.includes('pg_try_advisory_lock')) {
            if (held.has(k)) return [{ locked: false }];
            held.add(k);
            mine.add(k);
            taken.push(k);
            return [{ locked: true }];
          }
          held.delete(k);
          mine.delete(k);
          return [{}];
        },
      };
    },
  } as unknown as DataSource;
  return { dataSource, held, taken };
}

describe('TE1 engine clock (addendum A.5)', () => {
  afterEach(() => {
    (
      scheduledTaskRegistry as unknown as { handlers: Map<string, unknown> }
    ).handlers.clear();
    jest.useRealTimers();
  });

  it('1. a 70 s engine tick never delays the crisis alert job on the 1min tick', async () => {
    jest.useFakeTimers();
    const { dataSource } = lockingDataSource();
    const runner = new ScheduledTaskRunnerService(dataSource);
    const crisis = jest.fn().mockResolvedValue(undefined);
    scheduledTaskRegistry.register('1min', 'crisis-alert-minute-job', crisis);
    let engineDone = false;
    scheduledTaskRegistry.register(
      ENGINE_TICK,
      'engine-clock',
      () =>
        new Promise<void>((resolve) =>
          setTimeout(() => {
            engineDone = true;
            resolve();
          }, 70_000),
        ),
    );

    const engine = runner.runEngineMinuteTasks();
    // Three '1min' ticks while the engine is still busy: each runs the crisis job on time.
    for (let i = 1; i <= 3; i++) {
      await runner.runOneMinuteTasks();
      expect(crisis).toHaveBeenCalledTimes(i);
      expect(engineDone).toBe(false);
      await jest.advanceTimersByTimeAsync(20_000);
    }
    await jest.advanceTimersByTimeAsync(20_000);
    await engine;
    expect(engineDone).toBe(true);
  });

  it('2. the two intervals take different locks', async () => {
    const { dataSource, held, taken } = lockingDataSource();
    const runner = new ScheduledTaskRunnerService(dataSource);
    const crisis = jest.fn().mockResolvedValue(undefined);
    let release!: () => void;
    scheduledTaskRegistry.register('1min', 'crisis-alert-minute-job', crisis);
    scheduledTaskRegistry.register(
      ENGINE_TICK,
      'engine-clock',
      () => new Promise<void>((r) => (release = r)),
    );
    expect(ScheduledTaskRunnerService.hashInterval(ENGINE_TICK)).not.toBe(
      ScheduledTaskRunnerService.hashInterval('1min'),
    );

    const engine = runner.runEngineMinuteTasks();
    await new Promise((r) => setImmediate(r));
    expect(held.size).toBe(1); // the engine holds its lock
    await runner.runOneMinuteTasks();
    expect(crisis).toHaveBeenCalledTimes(1);
    expect(new Set(taken).size).toBe(2);
    release();
    await engine;
    expect(held.size).toBe(0);
  });

  it('3. a tick out of budget stops at a firing boundary; the next finishes the rest, none twice', async () => {
    let clock = 0;
    const fired: string[] = [];
    const recorded = new Set<string>();
    const firings: DueFiring[] = Array.from({ length: 6 }, (_, i) => ({
      sentenceId: 's1',
      occurrenceKey: `k${i}`,
      dueAt: new Date(i),
    }));
    const source: ClockSource = {
      due: async () => firings.filter((f) => !recorded.has(f.occurrenceKey)),
      fire: async (f) => {
        clock += 15_000; // each firing takes 15 s
        fired.push(f.occurrenceKey);
        recorded.add(f.occurrenceKey);
      },
    };
    const first = await runTick(source, () => clock);
    expect(first).toEqual({ ran: 3, stoppedEarly: true });
    const second = await runTick(source, () => clock);
    expect(second).toEqual({ ran: 3, stoppedEarly: false });
    expect(fired).toEqual(['k0', 'k1', 'k2', 'k3', 'k4', 'k5']);
  });

  it('does nothing while the sentences switch is off', async () => {
    const off = new EngineClockService({ get: () => undefined } as never);
    expect(await off.tick()).toBeNull();
    const on = new EngineClockService({ get: () => 'true' } as never);
    expect(await on.tick()).toEqual({ ran: 0, stoppedEarly: false });
  });
});
