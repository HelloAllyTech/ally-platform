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
import {
  type RoleplayLabPlayers,
  runRef,
} from '../constants/roleplay-lab.constants';
import { RoleplayLabComment } from '../entity/roleplay-lab-comment.entity';
import { RoleplayLabFeedback } from '../entity/roleplay-lab-feedback.entity';
import { RoleplayLabRun } from '../entity/roleplay-lab-run.entity';
import { playedBy } from './roleplay-lab-run.service';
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

/** Which runs a stats call reads: one roleplay's, from a date, whose. */
export interface StatsScope {
  since?: string;
  /** People's runs unless asked: practice runs never move a number by default. */
  players?: RoleplayLabPlayers;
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
  'practicePlayer',
];

/** Run ids per query when fetching feedback: well under Postgres' parameter limit. */
const IDS_PER_QUERY = 1_000;

/**
 * The numbers behind the Roleplay Lab MCP's stats tools (ING-023): one
 * roleplay version by version, one ingredient across the roleplays that use
 * it, an overview of both, and runs found by their signals. Reads at most the
 * newest `STATS_LIMITS.RUNS_MAX` runs that match and says when it hit that.
 * Reads people's runs unless asked for practice runs (or all), and says which
 * in `players`. Returns no names.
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

  /** With practice runs in it, each version also says how each practice player did. */
  async roleplay(code: string, opts: StatsScope = {}) {
    const players = opts.players ?? 'people';
    const { runs, window, feedback } = await this.load({
      code,
      since: opts.since,
      players,
    });
    return {
      code,
      title: runs[0]?.roleplayTitle ?? null,
      players,
      window,
      versions: roleplayStats(runs, feedback, {
        byPlayer: players !== 'people',
      }),
    };
  }

  async ingredient(code: string, opts: StatsScope = {}) {
    const players = opts.players ?? 'people';
    const { runs, window, feedback } = await this.load({
      since: opts.since,
      players,
    });
    return {
      ingredient: code,
      players,
      window,
      groups: ingredientStats(code, runs, feedback),
    };
  }

  /**
   * Every roleplay and ingredient, from people's runs; practice runs are only
   * counted, per roleplay, so the numbers stay people's.
   */
  async overview(opts: { since?: string } = {}) {
    const { runs, window, feedback } = await this.load({ since: opts.since });
    return {
      window,
      practice: await this.practiceCounts(opts.since),
      ...overview(runs, feedback),
    };
  }

  async find(
    filter: RoleplayLabRunFilter & {
      code?: string;
      since?: string;
      players?: RoleplayLabPlayers;
    },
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
    filter: RoleplayLabRunFilter & {
      code?: string;
      since?: string;
      players?: RoleplayLabPlayers;
    },
  ): Promise<{
    runs: StatsRun[];
    window: StatsWindow;
    feedback: FeedbackByRun;
  }> {
    const { runs, window, feedback } = await this.load({
      code: filter.code,
      version: filter.version,
      since: filter.since,
      players: filter.players,
      practicePlayer: filter.practicePlayer,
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
    opts: StatsScope = {},
  ) {
    const players = opts.players ?? 'people';
    const { runs, window, feedback } = await this.load({
      code,
      since: opts.since,
      players,
    });
    return {
      code,
      players,
      window,
      ...compareRoleplayVersions(runs, feedback, from, to),
    };
  }

  /** Two pinned versions of one ingredient, inside each roleplay that ran both. */
  async compareIngredient(
    code: string,
    from: string,
    to: string,
    opts: StatsScope = {},
  ) {
    const players = opts.players ?? 'people';
    const { runs, window, feedback } = await this.load({
      since: opts.since,
      players,
    });
    return {
      ingredient: code,
      from,
      to,
      players,
      window,
      roleplays: compareIngredientPins(code, runs, feedback, from, to),
    };
  }

  // -- internals ---------------------------------------------------------------

  private async load(scope: {
    code?: string;
    version?: string;
    since?: string;
    players?: RoleplayLabPlayers;
    /** One practice player's runs: that implies practice runs, whatever `players` says. */
    practicePlayer?: string;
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
    const who = scope.practicePlayer ?? playedBy(scope.players ?? 'people');
    if (who) where.practicePlayer = who;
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

  /**
   * Practice runs per roleplay in the same window as the overview. Only their
   * codes are read; capped like every stats read.
   */
  private async practiceCounts(
    sinceInput?: string,
  ): Promise<{ runs: number; byRoleplay: Record<string, number> }> {
    const since = parseSince(sinceInput);
    const where: FindOptionsWhere<RoleplayLabRun> = {
      roleplayCode: Not(IsNull()),
      practicePlayer: playedBy('practice'),
    };
    if (since) where.startedAt = MoreThanOrEqual(since);
    const rows = await this.runs.find({
      where,
      select: ['roleplayCode'],
      order: { runNumber: 'DESC' },
      take: STATS_LIMITS.RUNS_MAX,
    });
    const byRoleplay: Record<string, number> = {};
    for (const row of rows) {
      const code = String(row.roleplayCode);
      byRoleplay[code] = (byRoleplay[code] ?? 0) + 1;
    }
    return {
      runs: rows.length,
      byRoleplay: Object.fromEntries(
        Object.entries(byRoleplay).sort((a, b) => a[0].localeCompare(b[0])),
      ),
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
