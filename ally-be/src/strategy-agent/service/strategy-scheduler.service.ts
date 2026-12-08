import { Injectable, OnModuleInit } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, In, MoreThan, Repository } from 'typeorm';
import { FeatureToggleKey } from 'src/authorization/constants/admin-feature-toggle.constants';
import { LoggerService } from 'src/logger/logger.service';
import {
  StrategyRunKind,
  StrategyRunStatus,
  StrategyRunTrigger,
} from '../enum/strategy-agent.enum';
import { StrategyRun } from '../entity/strategy-run.entity';
import { istDate, istHour, istWeekday } from '../util/strategy-ist.util';
import { StrategyAgentSettingsService } from './strategy-agent-settings.service';
import { StrategyAiEngineService } from './strategy-ai-engine.service';
import { StrategyBackgroundService } from './strategy-background.service';
import { StrategyEditService } from './strategy-edit.service';
import { StrategyFeedService } from './strategy-feed.service';
import { StrategyPassesService } from './strategy-passes.service';
import { StrategyRunService } from './strategy-run.service';
import { StrategyTargetsService } from './strategy-targets.service';

/** Pure: which timed runs are due at `now` (IST), given the settings and what already ran today. */
export function dueTimedRuns(
  now: Date,
  s: {
    nightlyHourIst: number;
    driftWeekday: number;
    digestWeekday: number;
    digestHourIst: number;
    lastNightlyDate?: string | null;
    lastDriftDate?: string | null;
    lastDigestDate?: string | null;
  },
): { nightly: boolean; drift: boolean; digest: boolean } {
  const today = istDate(now);
  const hour = istHour(now);
  const weekday = istWeekday(now);
  return {
    nightly: hour === s.nightlyHourIst && s.lastNightlyDate !== today,
    drift:
      weekday === s.driftWeekday &&
      hour === (s.nightlyHourIst + 2) % 24 &&
      s.lastDriftDate !== today,
    digest:
      weekday === s.digestWeekday &&
      hour === s.digestHourIst &&
      s.lastDigestDate !== today,
  };
}

/**
 * Wires the run kinds to their handlers and queues the timed runs on each minute tick (spec §10):
 * the nightly deep pass (only when something changed since the last one), the weekly roleplay
 * themes and drift check, the weekly lessons and digest, discovery once an owner exists, and a
 * fast pass for answers that queued while the budget was out.
 */
@Injectable()
export class StrategySchedulerService implements OnModuleInit {
  private readonly logger = LoggerService.getInstance(
    StrategySchedulerService.name,
  );

  constructor(
    private readonly runs: StrategyRunService,
    private readonly passes: StrategyPassesService,
    private readonly background: StrategyBackgroundService,
    private readonly settings: StrategyAgentSettingsService,
    private readonly feed: StrategyFeedService,
    private readonly edits: StrategyEditService,
    private readonly targets: StrategyTargetsService,
    private readonly aiEngine: StrategyAiEngineService,
    @InjectRepository(StrategyRun)
    private readonly runRows: Repository<StrategyRun>,
    private readonly dataSource: DataSource,
  ) {}

  /**
   * The owner is whoever holds the toggle. Found here too (not only when they open the tab), so
   * discovery starts as soon as the toggle is switched on and the tab is ready when they arrive.
   */
  async findOwner(): Promise<number | null> {
    const rows: Array<{ userId: number }> = await this.dataSource.query(
      `SELECT "userId" FROM admin_feature_toggles
        WHERE "featureKey" = $1 AND enabled = true
        ORDER BY "userId" LIMIT 1`,
      [FeatureToggleKey.STRATEGY_AGENT],
    );
    return rows[0]?.userId ?? null;
  }

  onModuleInit(): void {
    this.runs.register(StrategyRunKind.FAST, (ctx) =>
      this.passes.fastPass(ctx),
    );
    // The LangGraph engine (port chunk 15): used only where settings.engines puts FAST on `ai`.
    this.runs.registerAi(StrategyRunKind.FAST, (ctx) =>
      this.aiEngine.fastPass(ctx),
    );
    this.runs.register(StrategyRunKind.DEEP, (ctx) =>
      this.passes.deepPass(ctx, { discovery: false }),
    );
    this.runs.register(StrategyRunKind.DISCOVERY, (ctx) =>
      this.passes.deepPass(ctx, { discovery: true }),
    );
    // Port chunk 16: used only where settings.engines puts DEEP or DISCOVERY on `ai` (off by default).
    this.runs.registerAi(StrategyRunKind.DEEP, (ctx) =>
      this.aiEngine.deepPass(ctx, { discovery: false }),
    );
    this.runs.registerAi(StrategyRunKind.DISCOVERY, (ctx) =>
      this.aiEngine.deepPass(ctx, { discovery: true }),
    );
    this.runs.register(StrategyRunKind.DRIFT, (ctx) =>
      this.passes.driftCheck(ctx),
    );
    this.runs.register(StrategyRunKind.LESSONS, (ctx) =>
      this.background.lessons(ctx),
    );
    this.runs.register(StrategyRunKind.DIGEST, (ctx) =>
      this.background.digest(ctx),
    );
    this.runs.register(StrategyRunKind.THEMES, (ctx) =>
      this.background.roleplayThemes(ctx),
    );
    this.runs.register(StrategyRunKind.TARGETS_SORT, (ctx) =>
      this.targets.sort(ctx),
    );
    this.runs.register(StrategyRunKind.TARGETS_RESEARCH, (ctx) =>
      this.targets.research(ctx),
    );
    // Port chunk 17: used only where settings.engines puts these kinds on `ai` (off by default).
    this.runs.registerAi(StrategyRunKind.DRIFT, (ctx) =>
      this.aiEngine.drift(ctx),
    );
    this.runs.registerAi(StrategyRunKind.TARGETS_SORT, (ctx) =>
      this.aiEngine.targetsSort(ctx),
    );
    this.runs.registerAi(StrategyRunKind.TARGETS_RESEARCH, (ctx) =>
      this.aiEngine.targetsResearch(ctx),
    );
    this.runs.onTick(() => this.queueDue());
    // The target list has its own hook: it does not wait for discovery or an owner.
    this.runs.onTick(() => this.targets.queueDue());
  }

  /** Start discovery once there is an owner and no discovery has finished or is under way. */
  async ensureDiscovery(trigger: StrategyRunTrigger): Promise<void> {
    const settings = await this.settings.get();
    if (
      settings.discoveryCompletedAt ||
      !settings.ownerUserId ||
      settings.paused
    )
      return;
    const recent = await this.runRows.findOne({
      where: [
        {
          kind: StrategyRunKind.DISCOVERY,
          status: In([StrategyRunStatus.PENDING, StrategyRunStatus.RUNNING]),
        },
        // A failed discovery is retried at most hourly.
        {
          kind: StrategyRunKind.DISCOVERY,
          createdAt: MoreThan(new Date(Date.now() - 3_600_000)),
        },
      ],
    });
    if (recent) return;
    await this.runs.request(StrategyRunKind.DISCOVERY, trigger);
  }

  async queueDue(now = new Date()): Promise<void> {
    let settings = await this.settings.get();
    if (!settings.ownerUserId) {
      const owner = await this.findOwner();
      if (!owner) return;
      await this.settings.touchOwner(owner);
      settings = await this.settings.get();
    }
    if (settings.paused) return;
    if (!settings.discoveryCompletedAt) {
      await this.ensureDiscovery(StrategyRunTrigger.SCHEDULE);
      return;
    }
    // Answers saved while no fast pass could run (budget, a restart) are applied when one can.
    const queued = await this.feed.unprocessedAnswers(1);
    if (queued.length) {
      const pending = await this.runRows.findOne({
        where: {
          kind: StrategyRunKind.FAST,
          status: In([StrategyRunStatus.PENDING, StrategyRunStatus.RUNNING]),
        },
      });
      if (
        !pending &&
        new Date(queued[0].createdAt).getTime() < now.getTime() - 120_000
      ) {
        await this.runs.request(
          StrategyRunKind.FAST,
          StrategyRunTrigger.SCHEDULE,
        );
      }
    }

    const due = dueTimedRuns(now, settings);
    const today = istDate(now);
    // A heavy run under way: try again next minute (the hour's window is wide enough).
    if ((due.nightly || due.drift) && (await this.runs.activeHeavy())) {
      due.nightly = false;
      due.drift = false;
    }
    if (
      due.nightly &&
      (await this.settings.claimDate('lastNightlyDate', today))
    ) {
      const comments = await this.edits.unprocessedComments(1);
      if (settings.answersSinceDeepPass > 0 || comments.length) {
        await this.runs.request(
          StrategyRunKind.DEEP,
          StrategyRunTrigger.SCHEDULE,
        );
      }
    }
    if (due.drift && (await this.settings.claimDate('lastDriftDate', today))) {
      await this.runs.request(
        StrategyRunKind.THEMES,
        StrategyRunTrigger.SCHEDULE,
      );
      await this.runs.request(
        StrategyRunKind.DRIFT,
        StrategyRunTrigger.SCHEDULE,
      );
    }
    if (
      due.digest &&
      (await this.settings.claimDate('lastDigestDate', today))
    ) {
      await this.runs.request(
        StrategyRunKind.LESSONS,
        StrategyRunTrigger.SCHEDULE,
      );
      await this.runs.request(
        StrategyRunKind.DIGEST,
        StrategyRunTrigger.SCHEDULE,
      );
    }
  }
}
