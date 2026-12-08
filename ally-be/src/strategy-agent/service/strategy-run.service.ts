import { Injectable } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, In, LessThan, Repository } from 'typeorm';
import { LoggerService } from 'src/logger/logger.service';
import { STRATEGY_RUNTIME } from '../constants/strategy-agent.constants';
import {
  StrategyBudgetLevel,
  StrategyJobClass,
  StrategyRunKind,
  StrategyRunStatus,
  StrategyRunTrigger,
} from '../enum/strategy-agent.enum';
import { StrategyRunStep } from '../entity/strategy-run-step.entity';
import { StrategyRun } from '../entity/strategy-run.entity';
import { StrategyRunLedger } from '../util/strategy-ledger';
import { StrategyAgentBudgetService } from './strategy-agent-budget.service';
import { StrategyAgentSettingsService } from './strategy-agent-settings.service';
import { StrategyEventsService } from './strategy-events.service';

/** What a run handler gets: its row, its ledger and the step/checkpoint helpers. */
export interface StrategyRunContext {
  run: StrategyRun;
  ledger: StrategyRunLedger;
  level: StrategyBudgetLevel;
  /** Run one named step, recording its cost, outcome and log lines. */
  step<T>(
    name: string,
    fn: (log: (entry: Record<string, unknown>) => void) => Promise<T>,
  ): Promise<T>;
  /** Persist progress so a resumed run skips finished work. */
  checkpoint(patch: Record<string, unknown>): Promise<void>;
}

export interface StrategyRunOutcome {
  /** 'budget' when the run stopped because its cap ran out (work so far is kept). */
  status?: 'done' | 'budget';
}

export type StrategyRunHandler = (
  ctx: StrategyRunContext,
) => Promise<StrategyRunOutcome | void>;

/** Each run kind's budget class (spec §9). */
export const JOB_FOR_KIND: Record<StrategyRunKind, StrategyJobClass> = {
  [StrategyRunKind.FAST]: StrategyJobClass.FAST_PASS,
  [StrategyRunKind.DEEP]: StrategyJobClass.DEEP_REVISION,
  [StrategyRunKind.DISCOVERY]: StrategyJobClass.RESEARCH,
  [StrategyRunKind.DRIFT]: StrategyJobClass.DRIFT,
  [StrategyRunKind.LESSONS]: StrategyJobClass.DRIFT,
  [StrategyRunKind.DIGEST]: StrategyJobClass.QUESTIONS,
  [StrategyRunKind.THEMES]: StrategyJobClass.DRIFT,
  [StrategyRunKind.TARGETS_SORT]: StrategyJobClass.RESEARCH,
  [StrategyRunKind.TARGETS_RESEARCH]: StrategyJobClass.RESEARCH,
};

/** Light runs (seconds) drain on their own lock, so a long deep pass never delays a fast pass. */
const LIGHT_KINDS = new Set<StrategyRunKind>([
  StrategyRunKind.FAST,
  StrategyRunKind.LESSONS,
  StrategyRunKind.DIGEST,
]);
/** Target list work (chunk 12) has its own lane, so a long research run never delays the strategy. */
export const TARGET_KINDS = new Set<StrategyRunKind>([
  StrategyRunKind.TARGETS_SORT,
  StrategyRunKind.TARGETS_RESEARCH,
]);
const HEAVY_KINDS = Object.values(StrategyRunKind).filter(
  (k) => !LIGHT_KINDS.has(k) && !TARGET_KINDS.has(k),
);
const LOCK_HEAVY = 1;
const LOCK_LIGHT = 2;
const LOCK_TARGETS = 3;

const laneOf = (kind: StrategyRunKind): number =>
  LIGHT_KINDS.has(kind)
    ? LOCK_LIGHT
    : TARGET_KINDS.has(kind)
      ? LOCK_TARGETS
      : LOCK_HEAVY;

const kindsOf = (lane: number): StrategyRunKind[] =>
  lane === LOCK_LIGHT
    ? [...LIGHT_KINDS]
    : lane === LOCK_TARGETS
      ? [...TARGET_KINDS]
      : HEAVY_KINDS;

/**
 * Thrown when the run could not reach its engine (ally-ai down, a timeout, a deploy). The run is
 * left `running` with its heartbeat stopped, so the reaper resumes it (same run id, so ally-ai
 * continues the same checkpointed thread) or abandons it after MAX_RESUMES.
 */
export class StrategyRunInterrupted extends Error {}

/** Thrown by a step when the ledger refuses: ends the run as `budget`, keeping its work. */
export class StrategyBudgetStop extends Error {
  constructor(message = 'The run reached its budget cap.') {
    super(message);
  }
}

const errorText = (error: unknown) =>
  (error instanceof Error ? error.message : String(error)).slice(0, 1000);

/**
 * Durable runs (spec §10). A run is a row; work happens in named steps with a checkpoint, so a
 * restart resumes rather than repeats. Two drainers (light and heavy) each hold a Postgres
 * session advisory lock on a dedicated connection, so one replica drains each lane. A minute
 * cron drains, reaps runs whose heartbeat stopped (resume up to MAX_RESUMES, then abandon) and
 * lets the scheduler queue its timed runs. A run reserves its cap against the month when it
 * starts (`reservedUsd`), which is what keeps two runs from both spending the last dollars.
 */
@Injectable()
export class StrategyRunService {
  private readonly logger = LoggerService.getInstance(StrategyRunService.name);
  private readonly handlers = new Map<StrategyRunKind, StrategyRunHandler>();
  /** The `ai` engine's handlers (port chunk 15 on), used only when settings move a kind to `ai`. */
  private readonly aiHandlers = new Map<StrategyRunKind, StrategyRunHandler>();
  private readonly draining = new Set<number>();
  private readonly scheduled: Array<() => Promise<void>> = [];
  private ticking = false;

  constructor(
    private readonly dataSource: DataSource,
    @InjectRepository(StrategyRun)
    private readonly runs: Repository<StrategyRun>,
    @InjectRepository(StrategyRunStep)
    private readonly steps: Repository<StrategyRunStep>,
    private readonly budget: StrategyAgentBudgetService,
    private readonly settings: StrategyAgentSettingsService,
    private readonly events: StrategyEventsService,
  ) {}

  register(kind: StrategyRunKind, handler: StrategyRunHandler): void {
    this.handlers.set(kind, handler);
  }

  /** The LangGraph engine's handler for a kind; runs only while settings put the kind on `ai`. */
  registerAi(kind: StrategyRunKind, handler: StrategyRunHandler): void {
    this.aiHandlers.set(kind, handler);
  }

  /**
   * The engine a run uses, fixed for the run's life: a resumed run keeps the engine it started
   * on (recorded in its checkpoint), so a `be` run is never given a gateway token and an `ai`
   * run's thread is never redone in-process.
   */
  private async engineOf(run: StrategyRun): Promise<'be' | 'ai'> {
    const recorded = (run.checkpoint as Record<string, unknown> | null)?.engine;
    if (recorded === 'ai' || recorded === 'be') {
      return recorded === 'ai' && this.aiHandlers.has(run.kind) ? 'ai' : 'be';
    }
    if (!this.aiHandlers.has(run.kind)) return 'be';
    return this.settings.engineFor(run.kind);
  }

  /** A hook the scheduler adds: called on every tick, before draining. */
  onTick(fn: () => Promise<void>): void {
    this.scheduled.push(fn);
  }

  /**
   * Queue a run. Refused (with a reason) while the agent is paused, while the month's budget
   * level does not allow its job class, or when a heavy run is already queued or running.
   */
  async request(
    kind: StrategyRunKind,
    trigger: StrategyRunTrigger,
    input: Record<string, unknown> = {},
  ): Promise<{ queued: boolean; runId: string | null; reason?: string }> {
    const settings = await this.settings.get();
    if (settings.paused && trigger !== StrategyRunTrigger.MANUAL) {
      return { queued: false, runId: null, reason: 'The agent is paused.' };
    }
    const admission = await this.budget.admit(JOB_FOR_KIND[kind], kind);
    if (!admission.allowed) {
      return {
        queued: false,
        runId: null,
        reason:
          admission.level === StrategyBudgetLevel.EXHAUSTED
            ? "This month's budget is used up. Raise the limit in Settings or wait for next month."
            : 'The budget is nearly used up, so only answers and new questions run until next month.',
      };
    }
    if (kind === StrategyRunKind.FAST) {
      const pending = await this.runs.findOne({
        where: { kind, status: StrategyRunStatus.PENDING },
      });
      if (pending) {
        void this.drain(laneOf(kind));
        return { queued: true, runId: pending.id };
      }
    }
    try {
      const run = await this.runs.save(
        this.runs.create({
          kind,
          trigger,
          input,
          status: StrategyRunStatus.PENDING,
        }),
      );
      this.events.emit({ type: 'state.updated' });
      void this.drain(laneOf(kind));
      return { queued: true, runId: run.id };
    } catch (error) {
      if (String((error as { code?: string })?.code) === '23505') {
        if (TARGET_KINDS.has(kind)) {
          const active = await this.activeTargets();
          return {
            queued: false,
            runId: active?.id ?? null,
            reason: 'The target list is already being worked on.',
          };
        }
        const active = await this.activeHeavy();
        return {
          queued: false,
          runId: active?.id ?? null,
          reason: 'A deeper pass is already queued or running.',
        };
      }
      throw error;
    }
  }

  /** The target run (sort or research) queued or running, if any: at most one at a time. */
  async activeTargets(): Promise<StrategyRun | null> {
    return this.runs.findOne({
      where: {
        kind: In([...TARGET_KINDS]),
        status: In([StrategyRunStatus.PENDING, StrategyRunStatus.RUNNING]),
      },
      order: { createdAt: 'DESC' },
    });
  }

  async activeHeavy(): Promise<StrategyRun | null> {
    return this.runs.findOne({
      where: {
        kind: In(HEAVY_KINDS),
        status: In([StrategyRunStatus.PENDING, StrategyRunStatus.RUNNING]),
      },
      order: { createdAt: 'DESC' },
    });
  }

  async latest(kind: StrategyRunKind): Promise<StrategyRun | null> {
    return this.runs.findOne({ where: { kind }, order: { createdAt: 'DESC' } });
  }

  async list(limit = 20): Promise<StrategyRun[]> {
    return this.runs.find({
      order: { createdAt: 'DESC' },
      take: Math.min(100, Math.max(1, limit)),
    });
  }

  @Cron('0 * * * * *')
  async tick(): Promise<void> {
    if (this.ticking) return;
    this.ticking = true;
    try {
      await this.reap();
      for (const fn of this.scheduled) {
        try {
          await fn();
        } catch (error) {
          this.logger.error(
            `[STRATEGY_AGENT] Scheduled hook failed: ${errorText(error)}`,
          );
        }
      }
      await Promise.all([
        this.drain(LOCK_LIGHT),
        this.drain(LOCK_HEAVY),
        this.drain(LOCK_TARGETS),
      ]);
    } finally {
      this.ticking = false;
    }
  }

  /** Runs whose heartbeat stopped (a crashed or redeployed replica) resume or are abandoned. */
  async reap(now = new Date()): Promise<number> {
    const stale = await this.runs.find({
      where: {
        status: StrategyRunStatus.RUNNING,
        heartbeatAt: LessThan(
          new Date(now.getTime() - STRATEGY_RUNTIME.STALE_AFTER_MS),
        ),
      },
    });
    for (const run of stale) {
      const resume = run.resumes < STRATEGY_RUNTIME.MAX_RESUMES;
      await this.runs.update(
        { id: run.id, status: StrategyRunStatus.RUNNING },
        resume
          ? { status: StrategyRunStatus.PENDING, resumes: run.resumes + 1 }
          : {
              status: StrategyRunStatus.ABANDONED,
              finishedAt: now,
              error: 'Stopped responding and was resumed too many times.',
            },
      );
    }
    if (stale.length) this.events.emit({ type: 'state.updated' });
    return stale.length;
  }

  /** Drain one lane's pending runs, oldest first, while this replica holds the lane's lock. */
  async drain(lane: number): Promise<void> {
    if (this.draining.has(lane)) return;
    this.draining.add(lane);
    const runner = this.dataSource.createQueryRunner();
    try {
      await runner.connect();
      const rows = await runner.query(
        'SELECT pg_try_advisory_lock($1, $2) AS locked',
        [STRATEGY_RUNTIME.ADVISORY_LOCK_KEY, lane],
      );
      if (!rows?.[0]?.locked) return;
      try {
        const kinds = kindsOf(lane);
        for (let guard = 0; guard < 50; guard++) {
          const next = await this.runs.findOne({
            where: { status: StrategyRunStatus.PENDING, kind: In(kinds) },
            order: { createdAt: 'ASC' },
          });
          if (!next) break;
          await this.execute(next);
        }
      } finally {
        await runner.query('SELECT pg_advisory_unlock($1, $2)', [
          STRATEGY_RUNTIME.ADVISORY_LOCK_KEY,
          lane,
        ]);
      }
    } catch (error) {
      this.logger.error(`[STRATEGY_AGENT] Drain failed: ${errorText(error)}`);
    } finally {
      this.draining.delete(lane);
      await runner.release().catch(() => undefined);
    }
  }

  /** Run one pending run to an end state. Exposed for tests and the eval harness. */
  async execute(run: StrategyRun): Promise<StrategyRun> {
    const engine = await this.engineOf(run);
    const handler =
      engine === 'ai'
        ? this.aiHandlers.get(run.kind)
        : this.handlers.get(run.kind);
    if (!handler) {
      await this.finish(
        run.id,
        StrategyRunStatus.FAILED,
        0,
        0,
        `No handler for ${run.kind}.`,
      );
      return run;
    }
    const admission = await this.budget.admit(JOB_FOR_KIND[run.kind], run.kind);
    if (!admission.allowed) {
      await this.finish(
        run.id,
        StrategyRunStatus.BUDGET,
        0,
        0,
        'Not enough budget left this month for this kind of run.',
      );
      return run;
    }
    const claimed = await this.runs.update(
      { id: run.id, status: StrategyRunStatus.PENDING },
      {
        status: StrategyRunStatus.RUNNING,
        startedAt: run.startedAt ?? new Date(),
        heartbeatAt: new Date(),
        reservedUsd: admission.capUsd.toFixed(4),
      },
    );
    if (!claimed.affected) return run;
    this.events.emit({ type: 'state.updated' });
    const fresh = (await this.runs.findOne({ where: { id: run.id } }))!;
    if (engine === 'ai' && fresh.checkpoint?.engine !== 'ai') {
      fresh.checkpoint = { ...(fresh.checkpoint ?? {}), engine: 'ai' };
      await this.runs.update(
        { id: run.id },
        { checkpoint: fresh.checkpoint as never },
      );
    }
    // Spend already booked by earlier attempts of this run counts against its cap.
    const ledger = new StrategyRunLedger(
      Math.max(
        0,
        admission.capUsd -
          Number(fresh.spentUsd) -
          Number(fresh.externalSpentUsd),
      ),
    );
    // External spend is written as an increment, never an absolute value: the agent gateway
    // charges the same column atomically while an `ai` run calls its read tools (chunk 16), and
    // an absolute write from this ledger would erase those charges.
    let externalBooked = 0;
    const externalDelta = () => {
      const delta = Math.max(0, ledger.external - externalBooked);
      externalBooked += delta;
      return delta;
    };
    const heartbeat = setInterval(() => {
      const delta = externalDelta();
      void this.runs
        .update(
          { id: run.id, status: StrategyRunStatus.RUNNING },
          {
            heartbeatAt: new Date(),
            spentUsd: (Number(fresh.spentUsd) + ledger.modelSpent).toFixed(4),
            ...(delta > 0
              ? {
                  externalSpentUsd: () =>
                    `"externalSpentUsd" + ${delta.toFixed(4)}`,
                }
              : {}),
          },
        )
        .catch(() => {
          externalBooked -= delta;
        });
    }, 30_000);
    const ctx: StrategyRunContext = {
      run: fresh,
      ledger,
      level: admission.level,
      step: async (name, fn) => {
        const lines: Record<string, unknown>[] = [];
        const before = ledger.spent;
        const row = await this.steps.save(
          this.steps.create({
            runId: run.id,
            name: name.slice(0, 80),
            status: 'running',
            log: [],
          }),
        );
        try {
          const value = await fn((entry) => {
            if (lines.length < 200)
              lines.push({ at: new Date().toISOString(), ...entry });
          });
          await this.steps.update(row.id, {
            status: 'done',
            log: lines as never,
            costUsd: (ledger.spent - before).toFixed(4),
            finishedAt: new Date(),
          });
          return value;
        } catch (error) {
          await this.steps.update(row.id, {
            status: error instanceof StrategyBudgetStop ? 'budget' : 'failed',
            log: lines as never,
            costUsd: (ledger.spent - before).toFixed(4),
            error: errorText(error),
            finishedAt: new Date(),
          });
          throw error;
        }
      },
      checkpoint: async (patch) => {
        fresh.checkpoint = { ...(fresh.checkpoint ?? {}), ...patch };
        await this.runs.update(
          { id: run.id },
          { checkpoint: fresh.checkpoint as never },
        );
      },
    };
    let status = StrategyRunStatus.DONE;
    let error: string | null = null;
    try {
      const outcome = await handler(ctx);
      if (outcome && outcome.status === 'budget')
        status = StrategyRunStatus.BUDGET;
    } catch (thrown) {
      if (thrown instanceof StrategyRunInterrupted) {
        // Left running with its heartbeat stopped: the reaper resumes or abandons it.
        clearInterval(heartbeat);
        this.logger.warn(
          `[STRATEGY_AGENT] ${run.kind} run ${run.id} interrupted: ${errorText(thrown)}`,
        );
        return fresh;
      }
      status =
        thrown instanceof StrategyBudgetStop
          ? StrategyRunStatus.BUDGET
          : StrategyRunStatus.FAILED;
      error = errorText(thrown);
      if (status === StrategyRunStatus.FAILED) {
        this.logger.error(
          `[STRATEGY_AGENT] ${run.kind} run ${run.id} failed: ${error}`,
        );
      }
    } finally {
      clearInterval(heartbeat);
    }
    await this.finish(
      run.id,
      status,
      Number(fresh.spentUsd) + ledger.modelSpent,
      externalDelta(),
      error,
    );
    return fresh;
  }

  /** `externalDelta`: external spend not written yet, added to what the column holds. */
  private async finish(
    runId: string,
    status: StrategyRunStatus,
    spentUsd: number,
    externalDelta: number,
    error: string | null,
  ): Promise<void> {
    const delta = externalDelta.toFixed(4);
    await this.runs.update(
      { id: runId },
      {
        status,
        finishedAt: new Date(),
        spentUsd: spentUsd.toFixed(4),
        externalSpentUsd: () => `"externalSpentUsd" + ${delta}`,
        // Nothing stays reserved once a run ends.
        reservedUsd: () =>
          `${spentUsd.toFixed(4)} + "externalSpentUsd" + ${delta}`,
        error,
      },
    );
    this.events.emit({ type: 'state.updated' });
  }
}
