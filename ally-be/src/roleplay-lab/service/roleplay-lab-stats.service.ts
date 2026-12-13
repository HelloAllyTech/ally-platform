import { BadRequestException, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import {
  FindOptionsWhere,
  In,
  IsNull,
  MoreThanOrEqual,
  Not,
  Repository,
} from 'typeorm';
import { runRef } from '../constants/roleplay-lab.constants';
import { RoleplayLabComment } from '../entity/roleplay-lab-comment.entity';
import { RoleplayLabFeedback } from '../entity/roleplay-lab-feedback.entity';
import { RoleplayLabRun } from '../entity/roleplay-lab-run.entity';
import {
  FeedbackByRun,
  RoleplayLabRunFilter,
  STATS_LIMITS,
  StatsRun,
  compareIngredientPins,
  compareRoleplayVersions,
  digest,
  ingredientStats,
  matches,
  overview,
  roleplayStats,
} from './roleplay-lab-stats';

/** Which runs a stats call read. */
export interface StatsWindow {
  /** Runs read, newest first. */
  runs: number;
  /** True when there were more than `max`: only the newest were read. */
  capped: boolean;
  max: number;
  since: string | null;
}

/** The columns stats need: never the transcript, activity or report. */
const STATS_COLUMNS: (keyof RoleplayLabRun)[] = [
  'id',
  'runNumber',
  'roleplayCode',
  'roleplayVersion',
  'roleplayTitle',
  'startedAt',
  'endReason',
  'durationS',
  'logReceivedAt',
  'signals',
];

/** Run ids per query when fetching feedback: well under Postgres' parameter limit. */
const IDS_PER_QUERY = 1_000;

/**
 * The numbers behind the Roleplay Lab MCP's stats tools (ING-023): one
 * roleplay version by version, one ingredient across the roleplays that use
 * it, an overview of both, and runs found by their signals. Reads at most the
 * newest `STATS_LIMITS.RUNS_MAX` runs that match and says when it hit that.
 * Returns no names.
 */
@Injectable()
export class RoleplayLabStatsService {
  constructor(
    @InjectRepository(RoleplayLabRun)
    private readonly runs: Repository<RoleplayLabRun>,
    @InjectRepository(RoleplayLabFeedback)
    private readonly feedback: Repository<RoleplayLabFeedback>,
    @InjectRepository(RoleplayLabComment)
    private readonly comments: Repository<RoleplayLabComment>,
  ) {}

  async roleplay(code: string, opts: { since?: string } = {}) {
    const { runs, window, feedback } = await this.load({
      code,
      since: opts.since,
    });
    return {
      code,
      title: runs[0]?.roleplayTitle ?? null,
      window,
      versions: roleplayStats(runs, feedback),
    };
  }

  async ingredient(code: string, opts: { since?: string } = {}) {
    const { runs, window, feedback } = await this.load({ since: opts.since });
    return {
      ingredient: code,
      window,
      groups: ingredientStats(code, runs, feedback),
    };
  }

  async overview(opts: { since?: string } = {}) {
    const { runs, window, feedback } = await this.load({ since: opts.since });
    return { window, ...overview(runs, feedback) };
  }

  async find(
    filter: RoleplayLabRunFilter & { code?: string; since?: string },
    limit: number = STATS_LIMITS.FIND_DEFAULT,
  ) {
    const { runs: found, window, feedback } = await this.matching(filter);
    const take = Math.min(Math.max(1, limit), STATS_LIMITS.FIND_MAX);
    return {
      window,
      matched: found.length,
      runs: found
        .slice(0, take)
        .map((run) =>
          digest(run, runRef(run.roleplayCode, run.runNumber), feedback),
        ),
    };
  }

  /** The runs that match a filter, newest first, within the stats window. */
  async matching(
    filter: RoleplayLabRunFilter & { code?: string; since?: string },
  ): Promise<{
    runs: StatsRun[];
    window: StatsWindow;
    feedback: FeedbackByRun;
  }> {
    const { runs, window, feedback } = await this.load({
      code: filter.code,
      version: filter.version,
      since: filter.since,
    });
    return {
      runs: runs.filter((run) => matches(run, feedback, filter)),
      window,
      feedback,
    };
  }

  /** Two versions of one roleplay, side by side: how a revision did. */
  async compareVersions(
    code: string,
    from: string,
    to: string,
    opts: { since?: string } = {},
  ) {
    const { runs, window, feedback } = await this.load({
      code,
      since: opts.since,
    });
    return {
      code,
      window,
      ...compareRoleplayVersions(runs, feedback, from, to),
    };
  }

  /** Two pinned versions of one ingredient, inside each roleplay that ran both. */
  async compareIngredient(
    code: string,
    from: string,
    to: string,
    opts: { since?: string } = {},
  ) {
    const { runs, window, feedback } = await this.load({ since: opts.since });
    return {
      ingredient: code,
      from,
      to,
      window,
      roleplays: compareIngredientPins(code, runs, feedback, from, to),
    };
  }

  // -- internals ---------------------------------------------------------------

  private async load(scope: {
    code?: string;
    version?: string;
    since?: string;
  }): Promise<{
    runs: StatsRun[];
    window: StatsWindow;
    feedback: FeedbackByRun;
  }> {
    const since = parseSince(scope.since);
    const where: FindOptionsWhere<RoleplayLabRun> = {
      roleplayCode: scope.code ?? Not(IsNull()),
    };
    if (scope.version) where.roleplayVersion = scope.version;
    if (since) where.startedAt = MoreThanOrEqual(since);
    const rows = await this.runs.find({
      where,
      select: STATS_COLUMNS,
      order: { runNumber: 'DESC' },
      take: STATS_LIMITS.RUNS_MAX + 1,
    });
    const capped = rows.length > STATS_LIMITS.RUNS_MAX;
    const runs = rows.slice(0, STATS_LIMITS.RUNS_MAX) as StatsRun[];
    return {
      runs,
      window: {
        runs: runs.length,
        capped,
        max: STATS_LIMITS.RUNS_MAX,
        since: since ? since.toISOString().slice(0, 10) : null,
      },
      feedback: await this.feedbackOn(runs.map((r) => r.id)),
    };
  }

  private async feedbackOn(ids: string[]): Promise<FeedbackByRun> {
    const byRun: FeedbackByRun = new Map();
    const entry = (id: string) => {
      let f = byRun.get(id);
      if (!f) {
        f = { ratings: [], feedback: 0, comments: 0 };
        byRun.set(id, f);
      }
      return f;
    };
    for (let i = 0; i < ids.length; i += IDS_PER_QUERY) {
      const chunk = ids.slice(i, i + IDS_PER_QUERY);
      const [notes, remarks] = await Promise.all([
        this.feedback.find({
          where: { runId: In(chunk) },
          select: ['runId', 'rating'],
        }),
        this.comments.find({
          where: { runId: In(chunk) },
          select: ['runId'],
        }),
      ]);
      for (const note of notes) {
        const f = entry(note.runId);
        f.feedback += 1;
        if (typeof note.rating === 'number') f.ratings.push(note.rating);
      }
      for (const remark of remarks) entry(remark.runId).comments += 1;
    }
    return byRun;
  }
}

/** `YYYY-MM-DD` (or any ISO date) to a Date; a 400 for anything else. */
export function parseSince(since?: string): Date | null {
  if (since === undefined || since === null || since === '') return null;
  const value = String(since).trim();
  const date = /^\d{4}-\d{2}-\d{2}/.test(value) ? new Date(value) : null;
  if (!date || Number.isNaN(date.getTime())) {
    throw new BadRequestException('Give "since" as a date, e.g. 2026-12-01.');
  }
  return date;
}
