import { Injectable, OnModuleInit, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DataSource, EntityManager } from 'typeorm';
import { scheduledTaskRegistry } from '../../scheduler/registry/scheduled-task.registry';
import { OPT_IN_SWITCHES, optInSwitchOn } from '../safety/switches';

/**
 * TE1 (addendum A.5): the engine clock's skeleton. Its own interval, `'engine-1min'`, on its own
 * `@Cron('30 * * * * *')` and its own advisory lock (`ScheduledTaskRunnerService`), so a slow
 * engine tick never delays `crisis-alert-minute-job` on the `'1min'` tick.
 *
 * Each tick takes due firings oldest first and checks a 40 s budget before each; the rest wait for
 * the next tick. A firing is keyed (`sentence_firings`), so a source never hands back one already
 * done and nothing runs twice. One firing's queries run with a 10 s statement timeout. Sends go
 * through WA-B's `wa_outbound_sends`; the clock never calls a provider.
 *
 * Phase 1 ships the tick, the lock and the budget only: no `when` is evaluated by the clock until
 * phase 3, so the source has nothing due.
 */

export const ENGINE_TICK = 'engine-1min';
export const TICK_BUDGET_MS = 40_000;
export const STATEMENT_TIMEOUT_MS = 10_000;

export interface DueFiring {
  sentenceId: string;
  occurrenceKey: string;
  dueAt: Date;
}

export interface ClockSource {
  /** Firings due by `now` and not yet recorded, oldest first. */
  due(now: Date, limit: number): Promise<DueFiring[]>;
  /** Runs one firing and records it under its key. */
  fire(firing: DueFiring): Promise<void>;
}

export interface TickResult {
  ran: number;
  /** Firings left for the next tick because the budget ran out. */
  stoppedEarly: boolean;
}

/** One tick: oldest first, stopping at a firing boundary once the budget is spent. */
export async function runTick(
  source: ClockSource,
  now: () => number = Date.now,
  budgetMs = TICK_BUDGET_MS,
  batch = 100,
): Promise<TickResult> {
  const started = now();
  let ran = 0;
  const due = await source.due(new Date(started), batch);
  for (const firing of due) {
    if (now() - started >= budgetMs) return { ran, stoppedEarly: true };
    await source.fire(firing);
    ran++;
  }
  return { ran, stoppedEarly: false };
}

/** Runs `work` in a transaction whose statements stop after 10 s. */
export function withStatementTimeout<T>(
  dataSource: DataSource,
  work: (m: EntityManager) => Promise<T>,
): Promise<T> {
  return dataSource.transaction(async (m) => {
    await m.query(`SET LOCAL statement_timeout = ${STATEMENT_TIMEOUT_MS}`);
    return work(m);
  });
}

/** Phase 1: the clock has no `when`s yet (they arrive in phase 3). */
const NOTHING_DUE: ClockSource = {
  due: async () => [],
  fire: async () => undefined,
};

@Injectable()
export class EngineClockService implements OnModuleInit {
  constructor(@Optional() private readonly config?: ConfigService) {}

  onModuleInit(): void {
    scheduledTaskRegistry.register(ENGINE_TICK, 'engine-clock', async () => {
      await this.tick();
    });
  }

  async tick(source: ClockSource = NOTHING_DUE): Promise<TickResult | null> {
    if (!optInSwitchOn(this.config, OPT_IN_SWITCHES.sentences)) return null;
    return runTick(source);
  }
}
