import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { createHmac } from 'crypto';
import { Tenant } from 'src/tenant/entity/tenant.entity';
import { InjectRepository } from '@nestjs/typeorm';
import { In, LessThan, ObjectLiteral, Repository } from 'typeorm';
import { QueryDeepPartialEntity } from 'typeorm/query-builder/QueryPartialEntity';
import { LoggerService } from 'src/logger/logger.service';
import { User } from 'src/user/entity/user.entity';
import {
  ROLEPLAY_LAB_LIMITS,
  parseRunRef,
  runRef,
} from '../constants/roleplay-lab.constants';
import {
  AddRoleplayLabCommentDto,
  AddRoleplayLabFeedbackDto,
  ListRoleplayLabRunsDto,
  RoleplayLabRunLogDto,
} from '../dto/roleplay-lab.dto';
import {
  RoleplayLabComment,
  RoleplayLabCommentSpeaker,
} from '../entity/roleplay-lab-comment.entity';
import { RoleplayLabFeedback } from '../entity/roleplay-lab-feedback.entity';
import {
  RoleplayLabActivityEntry,
  RoleplayLabRun,
  RoleplayLabRunAudience,
  RoleplayLabRunVoice,
  RoleplayLabTranscriptLine,
} from '../entity/roleplay-lab-run.entity';
import { INGREDIENT_CODE_PATTERN, cleanSignals } from './roleplay-lab-stats';
import {
  RoleplayLabCommentItem,
  RoleplayLabFeedbackItem,
  RoleplayLabPerson,
  RoleplayLabRoleplay,
  RoleplayLabRunDetail,
  RoleplayLabRunPage,
  RoleplayLabRunSummary,
} from '../type/roleplay-lab.types';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const iso = (d?: Date | null) => (d ? new Date(d).toISOString() : null);

const num = (value: unknown, fallback: number) =>
  typeof value === 'number' && Number.isFinite(value) ? value : fallback;

const str = (value: unknown, max: number) =>
  typeof value === 'string' ? value.slice(0, max) : '';

/**
 * Emitted when a run's log is stored, with `{ runId }`: a counselor run is
 * then scored and its scenario session ended (src/roleplay-lab-release/).
 */
export const ROLEPLAY_LAB_RUN_LOGGED = 'roleplay-lab.run.logged';

/**
 * The key `counselorRef` is signed with: `ROLEPLAY_LAB_REF_SECRET` when set,
 * else a sub-key derived from the JWT key for this purpose only
 * (HMAC(JWT_ACCESS_SECRET, "roleplay-lab-counselor-ref-v1")), so the JWT key
 * never signs anything else directly. Read when used, never at load.
 */
export function counselorRefKey(): string {
  const own = process.env.ROLEPLAY_LAB_REF_SECRET;
  if (own) return own;
  return createHmac('sha256', process.env.JWT_ACCESS_SECRET || 'roleplay-lab')
    .update('roleplay-lab-counselor-ref-v1')
    .digest('hex');
}

/**
 * An opaque, stable reference to the counselor who played a run (`C-3f9a…`),
 * for the MCP, which never names anyone: an HMAC of the user id under
 * `counselorRefKey()`, so it cannot be reversed by counting through ids.
 */
export function counselorRef(userId: number | null): string | null {
  if (!userId) return null;
  return `C-${createHmac('sha256', counselorRefKey())
    .update(`roleplay-lab-counselor:${userId}`)
    .digest('hex')
    .slice(0, 12)}`;
}

/** Options for what a list or a run shows. `names: false` is the MCP's view. */
export interface RunViewOptions {
  names: boolean;
}

/** Feedback and comments counted per run. */
interface RunStats {
  count: number;
  average: number | null;
  comments: number;
}

/** A row from across a roleplay's runs, with the run it belongs to. */
type WithRun<T> = T & { runRef: string; roleplayVersion: string };

/**
 * Runs and feedback for the Roleplay Lab
 * (the private repo's roleplay-lab/docs/roleplay-lab.md → Runs and feedback).
 *
 * A run is recorded when a session starts, and the worker fills in its log —
 * the conversation as text, the activity log, the report, how it ended — when
 * it ends. Staff leave feedback on runs in the Lab tab, and comments on words
 * they select in a run's conversation; Claude Code reads runs, feedback and
 * comments through the Lab's MCP, without anyone's name, to improve the
 * roleplay's code.
 */
@Injectable()
export class RoleplayLabRunService {
  private readonly logger = LoggerService.getInstance(
    RoleplayLabRunService.name,
  );

  constructor(
    @InjectRepository(RoleplayLabRun)
    private readonly runs: Repository<RoleplayLabRun>,
    @InjectRepository(RoleplayLabFeedback)
    private readonly feedback: Repository<RoleplayLabFeedback>,
    @InjectRepository(RoleplayLabComment)
    private readonly comments: Repository<RoleplayLabComment>,
    @InjectRepository(User)
    private readonly users: Repository<User>,
    @Optional()
    private readonly events?: EventEmitter2,
    @Optional()
    @InjectRepository(Tenant)
    private readonly tenants?: Repository<Tenant>,
  ) {}

  /** Record a run as its session starts, with the voice it will speak with when known. */
  async begin(input: {
    roleplay: RoleplayLabRoleplay;
    userId: number;
    language: string;
    roomName: string;
    /** A counselor's play of a released roleplay: its organization and session. */
    counselor?: { tenantId: string; scenarioSessionId: string };
    voice?: RoleplayLabRunVoice | null;
  }): Promise<RoleplayLabRun> {
    const result = await this.runs.insert({
      ...(input.counselor
        ? {
            audience: 'counselor' as RoleplayLabRunAudience,
            tenantId: input.counselor.tenantId,
            scenarioSessionId: input.counselor.scenarioSessionId,
          }
        : {}),
      roleplayId: input.roleplay.id,
      roleplayCode: input.roleplay.code ?? null,
      roleplayVersion: input.roleplay.version.slice(0, 32),
      roleplayTitle: input.roleplay.title.slice(0, 200),
      userId: input.userId,
      language: input.language,
      roomName: input.roomName,
      ...(input.voice ? { voice: input.voice } : {}),
    });
    const id = String(result.identifiers[0]?.id);
    return this.runs.findOneByOrFail({ id });
  }

  /** Forget a run whose session never started (best effort). */
  async discard(id: string): Promise<void> {
    await this.runs.delete({ id }).catch(() => undefined);
  }

  /**
   * The worker's log for a run. The room must be the run's own (a second lock
   * beside the service key), and a run takes one log.
   */
  async recordLog(
    runId: string,
    log: RoleplayLabRunLogDto,
  ): Promise<{ ref: string }> {
    const run = UUID.test(runId)
      ? await this.runs.findOneBy({ id: runId })
      : null;
    if (!run) throw new NotFoundException('No such Lab run.');
    if (run.roomName !== log.roomName) {
      throw new ForbiddenException('That log is for another room.');
    }
    if (run.logReceivedAt) {
      throw new ConflictException('This run already has its log.');
    }
    const endedAt = log.endedAt ? new Date(log.endedAt) : new Date();
    const patch: Partial<RoleplayLabRun> = {
      endedAt,
      endReason: log.endReason?.slice(0, 80) ?? null,
      durationS:
        typeof log.durationS === 'number'
          ? log.durationS
          : Math.max(0, (endedAt.getTime() - run.startedAt.getTime()) / 1000),
      transcript: cleanTranscript(log.transcript),
      activity: cleanActivity(log.activity),
      report: isPlainObject(log.report) ? log.report : null,
      signals: cleanSignals(log.signals),
      trimmed: cleanCounts(log.trimmed),
      logReceivedAt: new Date(),
      ...(log.roleplayVersion
        ? { roleplayVersion: log.roleplayVersion.slice(0, 32) }
        : {}),
    };
    // The jsonb columns hold free-form objects, which TypeORM's deep-partial type rejects.
    await this.runs.update(
      run.id,
      patch as unknown as QueryDeepPartialEntity<RoleplayLabRun>,
    );
    const ref = runRef(run.roleplayCode, run.runNumber);
    this.logger.info(`Roleplay Lab: log stored for ${ref}`);
    this.events?.emit(ROLEPLAY_LAB_RUN_LOGGED, { runId: run.id });
    return { ref };
  }

  /** Append one piece of feedback to a run. */
  async addFeedback(
    runRefOrId: string,
    userId: number,
    input: AddRoleplayLabFeedbackDto,
  ): Promise<RoleplayLabFeedbackItem> {
    const whatWorked = (input.whatWorked ?? '').trim();
    const whatToChange = (input.whatToChange ?? '').trim();
    const rating = input.rating ?? null;
    if (rating === null && !whatWorked && !whatToChange) {
      throw new BadRequestException(
        'Give a rating, or say what worked or what should change.',
      );
    }
    const run = await this.find(runRefOrId);
    const row = await this.feedback.save(
      this.feedback.create({
        runId: run.id,
        userId,
        rating,
        whatWorked,
        whatToChange,
      }),
    );
    const names = await this.namesOf([userId]);
    return this.feedbackItem(row, names, { names: true });
  }

  /**
   * Append a comment on words selected in a run's saved conversation. The
   * selection must lie in the stored lines; the words themselves are copied
   * from there, never taken from the browser.
   */
  async addComment(
    runRefOrId: string,
    userId: number,
    input: AddRoleplayLabCommentDto,
  ): Promise<RoleplayLabCommentItem> {
    const body = (input.body ?? '').trim();
    if (!body) throw new BadRequestException('Write a comment.');
    const run = await this.find(runRefOrId);
    const lines = run.transcript ?? [];
    if (!run.logReceivedAt || !lines.length) {
      throw new BadRequestException(
        'This run has no saved conversation to comment on.',
      );
    }
    const selection = selectionIn(lines, input);
    if (!selection) {
      throw new BadRequestException(
        "That selection isn't in this run's conversation.",
      );
    }
    const row = await this.comments.save(
      this.comments.create({
        runId: run.id,
        userId,
        startSeq: input.startSeq,
        startOffset: input.startOffset,
        endSeq: input.endSeq,
        endOffset: input.endOffset,
        quote: selection.quote,
        speaker: selection.speaker,
        body,
      }),
    );
    const names = await this.namesOf([userId]);
    return this.commentItem(row, names, { names: true });
  }

  /** Runs, newest first. */
  async list(
    filter: ListRoleplayLabRunsDto & { version?: string },
    viewer: { userId?: number },
    options: RunViewOptions,
  ): Promise<RoleplayLabRunPage> {
    const limit = Math.min(
      filter.limit ?? ROLEPLAY_LAB_LIMITS.RUNS_PAGE_DEFAULT,
      ROLEPLAY_LAB_LIMITS.RUNS_PAGE_MAX,
    );
    const where: Record<string, unknown> = {};
    if (filter.code) where.roleplayCode = filter.code;
    if (filter.version) where.roleplayVersion = filter.version;
    if (filter.mine && viewer.userId) where.userId = viewer.userId;
    if (filter.audience) where.audience = filter.audience;
    if (filter.before) where.runNumber = LessThan(filter.before);
    const rows = await this.runs.find({
      where,
      select: SUMMARY_COLUMNS,
      order: { runNumber: 'DESC' },
      take: limit + 1,
    });
    const page = rows.slice(0, limit);
    const stats = await this.runStats(page.map((r) => r.id));
    const names = options.names
      ? await this.namesOf(page.map((r) => r.userId))
      : new Map<number, string>();
    const orgs = await this.orgNamesOf(page.map((r) => r.tenantId));
    return {
      runs: page.map((run) => this.summary(run, stats, names, options, orgs)),
      nextBefore: rows.length > limit ? page[page.length - 1].runNumber : null,
    };
  }

  /**
   * One run with its log, every piece of feedback (oldest first) and every
   * comment (in conversation order).
   */
  async detail(
    runRefOrId: string,
    options: RunViewOptions,
  ): Promise<RoleplayLabRunDetail> {
    const run = await this.find(runRefOrId);
    const [notes, remarks] = await Promise.all([
      this.feedback.find({
        where: { runId: run.id },
        order: { createdAt: 'ASC' },
      }),
      this.comments.find({
        where: { runId: run.id },
        order: { startSeq: 'ASC', startOffset: 'ASC', createdAt: 'ASC' },
      }),
    ]);
    const names = options.names
      ? await this.namesOf([
          run.userId,
          ...notes.map((n) => n.userId),
          ...remarks.map((c) => c.userId),
        ])
      : new Map<number, string>();
    const stats = new Map([
      [run.id, { ...statsOf(notes), comments: remarks.length }],
    ]);
    return {
      ...this.summary(
        run,
        stats,
        names,
        options,
        await this.orgNamesOf([run.tenantId]),
      ),
      transcript: run.transcript ?? [],
      activity: run.activity ?? [],
      report: run.report ?? null,
      signals: run.signals ?? null,
      trimmed: run.trimmed ?? null,
      feedback: notes.map((n) => this.feedbackItem(n, names, options)),
      comments: remarks.map((c) => this.commentItem(c, names, options)),
    };
  }

  /**
   * Every piece of feedback on a roleplay's runs (or, without a code, on every
   * roleplay's), newest first, with its run.
   */
  async feedbackFor(
    code: string | undefined,
    opts: { version?: string; limit?: number },
  ): Promise<WithRun<RoleplayLabFeedbackItem>[]> {
    const rows = await this.acrossRuns(this.feedback, code, opts);
    return rows.map(({ row, ...run }) => ({
      ...this.feedbackItem(row, new Map(), { names: false }),
      ...run,
    }));
  }

  /** Every comment on a roleplay's runs (or every roleplay's), newest first, with its run. */
  async commentsFor(
    code: string | undefined,
    opts: { version?: string; limit?: number },
  ): Promise<WithRun<RoleplayLabCommentItem>[]> {
    const rows = await this.acrossRuns(this.comments, code, opts);
    return rows.map(({ row, ...run }) => ({
      ...this.commentItem(row, new Map(), { names: false }),
      ...run,
    }));
  }

  /** Runs, feedback and comments per roleplay code, for the catalog and the MCP. */
  async statsByCode(): Promise<
    Map<
      string,
      {
        runs: number;
        feedback: number;
        comments: number;
        roleplayId: string;
        title: string;
        latestVersion: string;
        lastPlayedAt: string | null;
      }
    >
  > {
    const rows: Array<Record<string, unknown>> = await this.runs
      .createQueryBuilder('r')
      .select('r.roleplay_code', 'code')
      .addSelect('COUNT(DISTINCT r.id)', 'runs')
      .addSelect('COUNT(DISTINCT f.id)', 'feedback')
      .addSelect('COUNT(DISTINCT c.id)', 'comments')
      .addSelect('MAX(r.started_at)', 'last_played_at')
      .addSelect(
        '(ARRAY_AGG(r.roleplay_version ORDER BY r.run_number DESC))[1]',
        'latest_version',
      )
      .addSelect(
        '(ARRAY_AGG(r.roleplay_id ORDER BY r.run_number DESC))[1]',
        'roleplay_id',
      )
      .addSelect(
        '(ARRAY_AGG(r.roleplay_title ORDER BY r.run_number DESC))[1]',
        'title',
      )
      .leftJoin(RoleplayLabFeedback, 'f', 'f.run_id = r.id')
      .leftJoin(RoleplayLabComment, 'c', 'c.run_id = r.id')
      .where('r.roleplay_code IS NOT NULL')
      .groupBy('r.roleplay_code')
      .getRawMany();
    return new Map(
      rows.map((row) => [
        String(row.code),
        {
          runs: Number(row.runs) || 0,
          feedback: Number(row.feedback) || 0,
          comments: Number(row.comments) || 0,
          roleplayId: String(row.roleplay_id ?? ''),
          title: String(row.title ?? ''),
          latestVersion: String(row.latest_version ?? ''),
          lastPlayedAt: iso(
            row.last_played_at ? new Date(String(row.last_played_at)) : null,
          ),
        },
      ]),
    );
  }

  // -- internals ---------------------------------------------------------------

  private async find(runRefOrId: string): Promise<RoleplayLabRun> {
    const input = (runRefOrId ?? '').trim();
    let run: RoleplayLabRun | null = null;
    if (UUID.test(input)) {
      run = await this.runs.findOneBy({ id: input });
    } else {
      const ref = parseRunRef(input);
      if (ref) {
        run = await this.runs.findOneBy({ runNumber: ref.runNumber });
        if (run && ref.code && run.roleplayCode !== ref.code) run = null;
      }
    }
    if (!run) throw new NotFoundException(`No Lab run "${input}".`);
    return run;
  }

  /**
   * Feedback or comments from across a roleplay's runs, newest first, each
   * with its run's reference and version.
   */
  private async acrossRuns<T extends ObjectLiteral & { runId: string }>(
    repo: Repository<T>,
    code: string | undefined,
    opts: { version?: string; limit?: number },
  ): Promise<Array<{ row: T; runRef: string; roleplayVersion: string }>> {
    const limit = Math.min(
      opts.limit ?? ROLEPLAY_LAB_LIMITS.FEEDBACK_PAGE_MAX,
      ROLEPLAY_LAB_LIMITS.FEEDBACK_PAGE_MAX,
    );
    const qb = repo
      .createQueryBuilder('x')
      .innerJoin(RoleplayLabRun, 'r', 'r.id = x.runId')
      .addSelect('r.runNumber', 'run_number')
      .addSelect('r.roleplayCode', 'roleplay_code')
      .addSelect('r.roleplayVersion', 'roleplay_version')
      .orderBy('x.createdAt', 'DESC')
      .limit(limit);
    if (code) qb.where('r.roleplayCode = :code', { code });
    if (opts.version) {
      qb.andWhere('r.roleplayVersion = :version', { version: opts.version });
    }
    const { entities, raw } = await qb.getRawAndEntities();
    return entities.map((row, i) => ({
      row,
      runRef: runRef(
        raw[i]?.roleplay_code ?? code ?? null,
        Number(raw[i]?.run_number),
      ),
      roleplayVersion: String(raw[i]?.roleplay_version ?? ''),
    }));
  }

  private async runStats(runIds: string[]): Promise<Map<string, RunStats>> {
    if (!runIds.length) return new Map();
    const [notes, remarks] = await Promise.all([
      this.feedback.find({
        where: { runId: In(runIds) },
        select: ['runId', 'rating'],
      }),
      this.comments.find({
        where: { runId: In(runIds) },
        select: ['runId'],
      }),
    ]);
    const notesByRun = new Map<string, RoleplayLabFeedback[]>();
    for (const row of notes) {
      notesByRun.set(row.runId, [...(notesByRun.get(row.runId) ?? []), row]);
    }
    const commentsByRun = new Map<string, number>();
    for (const row of remarks) {
      commentsByRun.set(row.runId, (commentsByRun.get(row.runId) ?? 0) + 1);
    }
    return new Map(
      runIds.map((id) => [
        id,
        {
          ...statsOf(notesByRun.get(id) ?? []),
          comments: commentsByRun.get(id) ?? 0,
        },
      ]),
    );
  }

  private async namesOf(
    ids: Array<number | null | undefined>,
  ): Promise<Map<number, string>> {
    const wanted = [...new Set(ids.filter((id): id is number => !!id))];
    if (!wanted.length) return new Map();
    const users = await this.users.find({
      where: { id: In(wanted) },
      select: ['id', 'name'],
    });
    return new Map(users.map((u) => [u.id, u.name || `User ${u.id}`]));
  }

  /** Organization names by tenant id (counselor runs only). */
  private async orgNamesOf(
    ids: Array<string | null | undefined>,
  ): Promise<Map<string, string>> {
    const wanted = [...new Set(ids.filter((id): id is string => !!id))];
    if (!wanted.length || !this.tenants) return new Map();
    const rows = await this.tenants
      .find({ where: { id: In(wanted) }, select: ['id', 'name'] })
      .catch(() => [] as Tenant[]);
    return new Map(rows.map((t) => [t.id, t.name]));
  }

  private person(
    id: number | null,
    names: Map<number, string>,
    options: RunViewOptions,
  ): RoleplayLabPerson | null {
    if (!options.names || !id) return null;
    return { id, name: names.get(id) ?? 'A former user' };
  }

  private summary(
    run: RoleplayLabRun,
    stats: Map<string, RunStats>,
    names: Map<number, string>,
    options: RunViewOptions,
    orgs: Map<string, string> = new Map(),
  ): RoleplayLabRunSummary {
    const counselor = run.audience === 'counselor';
    const counted = stats.get(run.id) ?? {
      count: 0,
      average: null,
      comments: 0,
    };
    return {
      id: run.id,
      ref: runRef(run.roleplayCode, run.runNumber),
      runNumber: run.runNumber,
      roleplayId: run.roleplayId,
      roleplayCode: run.roleplayCode,
      roleplayTitle: run.roleplayTitle,
      roleplayVersion: run.roleplayVersion,
      language: run.language,
      playedBy: this.person(run.userId, names, options),
      audience: counselor ? 'counselor' : 'staff',
      organization:
        counselor && run.tenantId
          ? {
              id: run.tenantId,
              name: orgs.get(run.tenantId) ?? 'An organization',
            }
          : null,
      counselorRef: counselor ? counselorRef(run.userId) : null,
      startedAt: iso(run.startedAt) as string,
      endedAt: iso(run.endedAt),
      durationS: run.durationS ?? null,
      endReason: run.endReason ?? null,
      hasLog: !!run.logReceivedAt,
      voice: run.voice ?? null,
      feedbackCount: counted.count,
      averageRating: counted.average,
      commentCount: counted.comments,
    };
  }

  private feedbackItem(
    row: RoleplayLabFeedback,
    names: Map<number, string>,
    options: RunViewOptions,
  ): RoleplayLabFeedbackItem {
    return {
      id: row.id,
      runId: row.runId,
      rating: row.rating ?? null,
      whatWorked: row.whatWorked ?? '',
      whatToChange: row.whatToChange ?? '',
      createdAt: iso(row.createdAt) as string,
      by: this.person(row.userId, names, options),
    };
  }

  private commentItem(
    row: RoleplayLabComment,
    names: Map<number, string>,
    options: RunViewOptions,
  ): RoleplayLabCommentItem {
    return {
      id: row.id,
      runId: row.runId,
      startSeq: row.startSeq,
      startOffset: row.startOffset,
      endSeq: row.endSeq,
      endOffset: row.endOffset,
      quote: row.quote,
      speaker: row.speaker,
      body: row.body,
      createdAt: iso(row.createdAt) as string,
      by: this.person(row.userId, names, options),
    };
  }
}

/** The columns a list needs: never the log itself. */
const SUMMARY_COLUMNS: (keyof RoleplayLabRun)[] = [
  'id',
  'runNumber',
  'roleplayId',
  'roleplayCode',
  'roleplayTitle',
  'roleplayVersion',
  'userId',
  'language',
  'startedAt',
  'endedAt',
  'endReason',
  'durationS',
  'logReceivedAt',
  'audience',
  'tenantId',
  'voice',
];

function statsOf(
  notes: Pick<RoleplayLabFeedback, 'rating'>[],
): Omit<RunStats, 'comments'> {
  const ratings = notes
    .map((n) => n.rating)
    .filter((r): r is number => typeof r === 'number');
  return {
    count: notes.length,
    average: ratings.length
      ? Math.round((ratings.reduce((a, b) => a + b, 0) / ratings.length) * 10) /
        10
      : null,
  };
}

/**
 * The words a selection covers in a run's conversation, and who said them;
 * null when the selection isn't in `lines` or covers only blanks. A selection
 * runs from `startOffset` in line `startSeq` to `endOffset` (not included) in
 * line `endSeq`; lines are joined with a newline.
 */
export function selectionIn(
  lines: RoleplayLabTranscriptLine[],
  at: Pick<
    AddRoleplayLabCommentDto,
    'startSeq' | 'startOffset' | 'endSeq' | 'endOffset'
  >,
): { quote: string; speaker: RoleplayLabCommentSpeaker } | null {
  const first = lines.findIndex((line) => line.seq === at.startSeq);
  const last = lines.findIndex((line) => line.seq === at.endSeq);
  if (first < 0 || last < first) return null;
  if (
    at.startOffset > lines[first].text.length ||
    at.endOffset > lines[last].text.length ||
    (first === last && at.endOffset <= at.startOffset)
  ) {
    return null;
  }
  const picked = lines.slice(first, last + 1).map((line, i, all) => ({
    speaker: line.speaker,
    words: line.text.slice(
      i === 0 ? at.startOffset : 0,
      i === all.length - 1 ? at.endOffset : line.text.length,
    ),
  }));
  const said = picked.filter((part) => part.words.trim());
  if (!said.length) return null;
  const quote = said
    .map((part) => part.words)
    .join('\n')
    .trim();
  const speakers = new Set(said.map((part) => part.speaker));
  const max = ROLEPLAY_LAB_LIMITS.QUOTE_CHARS_MAX;
  return {
    quote: quote.length > max ? `${quote.slice(0, max - 1)}…` : quote,
    speaker: speakers.size === 1 ? said[0].speaker : 'both',
  };
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

/** The worker's transcript lines, re-checked and capped. */
export function cleanTranscript(raw: unknown): RoleplayLabTranscriptLine[] {
  if (!Array.isArray(raw)) return [];
  const lines: RoleplayLabTranscriptLine[] = [];
  for (const item of raw.slice(0, ROLEPLAY_LAB_LIMITS.TRANSCRIPT_LINES_MAX)) {
    if (!isPlainObject(item)) continue;
    const text = str(item.text, ROLEPLAY_LAB_LIMITS.LINE_CHARS_MAX).trim();
    if (!text) continue;
    lines.push({
      seq: num(item.seq, lines.length + 1),
      t: num(item.t, 0),
      speaker: item.speaker === 'character' ? 'character' : 'player',
      text,
      interrupted: item.interrupted === true,
    });
  }
  return lines;
}

/** The worker's activity entries, re-checked and capped. */
export function cleanActivity(raw: unknown): RoleplayLabActivityEntry[] {
  if (!Array.isArray(raw)) return [];
  const entries: RoleplayLabActivityEntry[] = [];
  for (const item of raw.slice(0, ROLEPLAY_LAB_LIMITS.ACTIVITY_ENTRIES_MAX)) {
    if (!isPlainObject(item)) continue;
    entries.push({
      seq: num(item.seq, entries.length + 1),
      t: num(item.t, 0),
      agent: str(item.agent, 60) || 'Roleplay',
      kind: str(item.kind, 60),
      text: str(item.text, ROLEPLAY_LAB_LIMITS.LINE_CHARS_MAX),
      data: isPlainObject(item.data) ? item.data : {},
      ...(typeof item.ingredient === 'string' &&
      INGREDIENT_CODE_PATTERN.test(item.ingredient)
        ? { ingredient: item.ingredient }
        : {}),
    });
  }
  return entries;
}

function cleanCounts(raw: unknown): Record<string, number> | null {
  if (!isPlainObject(raw)) return null;
  const counts = Object.fromEntries(
    Object.entries(raw)
      .filter(([, v]) => typeof v === 'number' && v > 0)
      .slice(0, 10) as [string, number][],
  );
  return Object.keys(counts).length ? counts : null;
}
