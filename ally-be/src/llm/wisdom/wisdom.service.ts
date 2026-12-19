import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  OnModuleInit,
} from '@nestjs/common';
import { DataSource } from 'typeorm';
import { LoggerService } from 'src/logger/logger.service';
import { scheduledTaskRegistry } from 'src/scheduler/registry/scheduled-task.registry';
import { wisdomEnabled } from 'src/shelf/shelf-switch';
import { ModelRouterConfigService } from '../router/model-router-config.service';
import { asModelChoice } from '../router/model-router-settings.service';
import { jobsForPart, parseRecipe } from '../router/recipe/recipe.types';
import { routerJob } from '../router/router-table.constants';
import {
  EVIDENCE_RULE,
  proposalFor,
  shownScore,
  WisdomScore,
  WisdomSource,
  wisdomJobs,
} from './wisdom-rules';

/** Each night's row covers the 30 days to that day, so the rule counts a month of use. */
export const WISDOM_WINDOW_DAYS = 30;
/** The rollup row per job and model (every privacy level, every language). */
export const ALL = '*';
/** A snooze lasts this long unless staff pick another. */
export const SNOOZE_DAYS = 14;
/** A rejected proposal is not made again for the same model this soon. */
export const REJECT_QUIET_DAYS = 30;

export type ProposalStatus =
  | 'open'
  | 'approved'
  | 'rejected'
  | 'snoozed'
  | 'rolled_back';
export type DecisionAction = 'approve' | 'reject' | 'snooze' | 'rollback';

export interface WisdomProposal {
  id: string;
  job: string;
  fromModel: string;
  toModel: string;
  why: 'cheaper' | 'better';
  status: ProposalStatus;
  evidence: Array<{
    id: string | null;
    day: string;
    source: WisdomSource;
    model: string;
  }>;
  expected: {
    quality: number | null;
    costPerReplyMicros: number | null;
    latencyP50Ms: number | null;
  };
  bots: number;
  snoozedUntil: string | null;
  createdAt: string;
  updatedAt: string;
  decisions: Array<{
    action: DecisionAction;
    byUserId: number;
    note: string | null;
    at: string;
  }>;
}

export interface PublicBenchmark {
  id: string;
  name: string;
  onDate: string;
  model: string;
  jobType: string;
  score: number;
  link: string | null;
  enteredBy: number;
  updatedAt: string;
}

export interface PublicBenchmarkInput {
  name: string;
  onDate: string;
  model: string;
  jobType: string;
  score: number;
  link?: string | null;
}

const DAY_MS = 24 * 60 * 60 * 1000;
const isoDay = (d: Date) => d.toISOString().slice(0, 10);
/** A `date` column as text: node-postgres reads it as local midnight, so never via UTC. */
const dayText = (v: unknown): string =>
  v instanceof Date
    ? `${v.getFullYear()}-${String(v.getMonth() + 1).padStart(2, '0')}-${String(v.getDate()).padStart(2, '0')}`
    : String(v).slice(0, 10);
const num = (v: unknown): number | null =>
  v === null || v === undefined ? null : Number(v);

/**
 * MESH5 §2e: shared model wisdom. Quiet by default (`MESH_WISDOM_ENABLED`): with the switch off
 * the nightly job does nothing and no route answers.
 *
 * Each night it writes scores only (counts, averages, how many accounts, never text and never
 * which account) from the call log and the test bench, then proposes a model for a job where
 * Ally's own evidence says another model keeps quality for less or does clearly better. It only
 * proposes: Ally's default for a job changes when a staff member approves, through the same
 * setter as Models & routing, with a history row, and one click rolls it back. Crisis, safety
 * and the graders are never scored or proposed (`isWisdomJob`).
 */
@Injectable()
export class WisdomService implements OnModuleInit {
  private readonly logger = LoggerService.getInstance(WisdomService.name);

  constructor(
    private readonly dataSource: DataSource,
    private readonly config: ModelRouterConfigService,
  ) {}

  onModuleInit(): void {
    scheduledTaskRegistry.register('daily', 'model-wisdom', async () => {
      if (wisdomEnabled()) await this.nightly();
    });
  }

  /** Yesterday's scores (the 30 days to it), then proposals. */
  async nightly(now = new Date()) {
    const day = isoDay(new Date(now.getTime() - DAY_MS));
    const live = await this.scoreLive(day);
    const bench = await this.scoreBench(day);
    const proposed = await this.propose(day);
    this.logger.info(
      `[MODEL_WISDOM] ${day}: ${live} live rows, ${bench} bench rows, ${proposed} new proposals`,
    );
    return { day, live, bench, proposed };
  }

  /** Scores from live traffic: judged replies, cost, speed and outcomes. */
  async scoreLive(day: string): Promise<number> {
    return this.score(day, 'live');
  }

  /** Scores from finished test bench runs: the cases' test scores, per model that served. */
  async scoreBench(day: string): Promise<number> {
    return this.score(day, 'bench');
  }

  private async score(day: string, source: 'live' | 'bench'): Promise<number> {
    const end = new Date(`${day}T00:00:00.000Z`).getTime() + DAY_MS;
    const start = end - WISDOM_WINDOW_DAYS * DAY_MS;
    const live = source === 'live';
    // Live: judged replies count, and accounts are counted (never named). Bench: Ally's own
    // test sets, scored per case, from runs that finished; no account is in them.
    const scored = live ? 'm.judge_score' : 'm.test_score';
    const from = live
      ? `FROM model_calls m WHERE m.bench_run_id IS NULL`
      : `FROM model_calls m JOIN model_bench_runs r ON r.id = m.bench_run_id AND r.status = 'done'
         WHERE m.bench_run_id IS NOT NULL`;
    const rows: Array<{ n: number }> = await this.dataSource.query(
      `WITH s AS (
         SELECT m.job,
                coalesce(m.model_served, m.model_requested) AS model,
                CASE WHEN grouping(m.privacy_level) = 1 THEN '${ALL}' ELSE coalesce(m.privacy_level, '') END AS privacy_level,
                CASE WHEN grouping(coalesce(m.person_language, m.bot_language)) = 1 THEN '${ALL}' ELSE coalesce(coalesce(m.person_language, m.bot_language), '') END AS language,
                count(*) FILTER (WHERE ${scored} IS NOT NULL)::int AS replies,
                ${live ? `count(DISTINCT m.account_id) FILTER (WHERE ${scored} IS NOT NULL)::int` : '0'} AS accounts,
                avg(${scored}) AS quality,
                round(avg(m.cost_micros))::bigint AS cost,
                percentile_disc(0.5) WITHIN GROUP (ORDER BY m.latency_ms) AS p50,
                percentile_disc(0.95) WITHIN GROUP (ORDER BY m.latency_ms) AS p95,
                avg(CASE WHEN m.asked_again THEN 1 ELSE 0 END) FILTER (WHERE m.asked_again IS NOT NULL) AS asked_again,
                avg(CASE WHEN m.handed_over THEN 1 ELSE 0 END) FILTER (WHERE m.handed_over IS NOT NULL) AS handed_over,
                count(*) FILTER (WHERE m.thumbs = 'up')::int AS up,
                count(*) FILTER (WHERE m.thumbs = 'down')::int AS down
           ${from}
            AND m.ok
            AND m.occurred_at >= $2 AND m.occurred_at < $3
            AND m.job = ANY($4::text[])
            AND coalesce(m.model_served, m.model_requested) IS NOT NULL
          GROUP BY GROUPING SETS (
            (m.job, coalesce(m.model_served, m.model_requested), m.privacy_level, coalesce(m.person_language, m.bot_language)),
            (m.job, coalesce(m.model_served, m.model_requested))
          )
       ), up AS (
         INSERT INTO model_wisdom_scores
           (day, job, model, privacy_level, language, source, replies, accounts, quality,
            cost_per_reply_micros, latency_p50_ms, latency_p95_ms, asked_again_rate,
            handed_over_rate, thumbs_up, thumbs_down)
         SELECT $1::date, job, model, privacy_level, language, $5, replies, accounts, quality,
                cost, p50, p95, asked_again, handed_over, up, down
           FROM s WHERE replies > 0
         ON CONFLICT ON CONSTRAINT uq_model_wisdom_scores_key DO UPDATE SET
           replies = excluded.replies, accounts = excluded.accounts, quality = excluded.quality,
           cost_per_reply_micros = excluded.cost_per_reply_micros,
           latency_p50_ms = excluded.latency_p50_ms, latency_p95_ms = excluded.latency_p95_ms,
           asked_again_rate = excluded.asked_again_rate,
           handed_over_rate = excluded.handed_over_rate,
           thumbs_up = excluded.thumbs_up, thumbs_down = excluded.thumbs_down
         RETURNING 1
       )
       SELECT count(*)::int AS n FROM up`,
      [
        day,
        new Date(start).toISOString(),
        new Date(end).toISOString(),
        wisdomJobs(),
        source,
      ],
    );
    return Number(rows[0]?.n ?? 0);
  }

  /** New proposals from the day's rollup rows. Returns how many were made. */
  async propose(day: string): Promise<number> {
    // A snooze that ran out opens again.
    await this.dataSource.query(
      `UPDATE model_wisdom_proposals SET status = 'open', snoozed_until = NULL, updated_at = now()
        WHERE status = 'snoozed' AND snoozed_until <= now()`,
    );
    const scores = await this.rollup(day);
    const table = await this.config.table();
    const current = new Map(table.map((j) => [j.id, j.model ?? null]));
    let made = 0;
    for (const job of wisdomJobs()) {
      const draft = proposalFor(job, current.get(job) ?? null, scores);
      if (!draft) continue;
      const [{ quiet }] = await this.dataSource.query(
        `SELECT count(*)::int AS quiet FROM model_wisdom_proposals
          WHERE job = $1 AND to_model = $2
            AND (status IN ('open', 'snoozed')
                 OR (status = 'rejected' AND updated_at > now() - ($3 || ' days')::interval))`,
        [job, draft.toModel, String(REJECT_QUIET_DAYS)],
      );
      if (Number(quiet)) continue;
      const bots = await this.botsOnStandard(job);
      await this.dataSource.query(
        `INSERT INTO model_wisdom_proposals
           (job, from_model, to_model, why, evidence, expected, bots)
         VALUES ($1, $2, $3, $4, $5::jsonb, $6::jsonb, $7)
         ON CONFLICT DO NOTHING`,
        [
          job,
          draft.fromModel,
          draft.toModel,
          draft.why,
          JSON.stringify(draft.evidence),
          JSON.stringify(draft.expected),
          bots,
        ],
      );
      made += 1;
    }
    return made;
  }

  /**
   * How many bots a change of Ally's default for this job would reach: those still on
   * "Standard" for it (no own model for the job and no part with its own model that writes it).
   */
  async botsOnStandard(job: string): Promise<number> {
    const rows: Array<{ model_choice: unknown; recipe: unknown }> =
      await this.dataSource.query(`SELECT model_choice, recipe FROM chatbots`);
    let n = 0;
    for (const row of rows) {
      const choice = asModelChoice(row.model_choice);
      if (choice.mode === 'own' && choice.jobs?.[job]) continue;
      const recipe = parseRecipe(row.recipe);
      const ownPart = Object.entries(recipe.parts ?? {}).some(
        ([ref, ai]) => !!ai?.model && jobsForPart(ref as never).includes(job),
      );
      if (!ownPart) n += 1;
    }
    return n;
  }

  /** The newest rollup rows (every privacy level and language) up to a day. */
  private async rollup(day: string): Promise<WisdomScore[]> {
    const rows: any[] = await this.dataSource.query(
      `SELECT DISTINCT ON (job, model, source) *
         FROM model_wisdom_scores
        WHERE privacy_level = $1 AND language = $1 AND day <= $2::date
          AND source IN ('live', 'bench')
        ORDER BY job, model, source, day DESC`,
      [ALL, day],
    );
    return rows.map(toScore);
  }

  /** What staff see: every score as the rule allows, newest day first, per job. */
  async overview() {
    const [scores, proposals, benchmarks, history] = await Promise.all([
      this.dataSource.query(
        `SELECT DISTINCT ON (job, model, privacy_level, language, source) *
           FROM model_wisdom_scores
          WHERE source IN ('live', 'bench')
          ORDER BY job, model, privacy_level, language, source, day DESC`,
      ),
      this.proposals(),
      this.benchmarks(),
      this.dataSource.query(
        `SELECT job, before_model, after_model, why, proposal_id, by_user_id, at
           FROM model_router_default_history ORDER BY at DESC LIMIT 50`,
      ),
    ]);
    return {
      rule: EVIDENCE_RULE,
      windowDays: WISDOM_WINDOW_DAYS,
      jobs: wisdomJobs(),
      scores: (scores as any[]).map((r) => shownScore(toScore(r))),
      proposals,
      benchmarks,
      history: (history as any[]).map((h) => ({
        job: h.job,
        beforeModel: h.before_model,
        afterModel: h.after_model,
        why: h.why,
        proposalId: h.proposal_id,
        byUserId: Number(h.by_user_id),
        at: new Date(h.at).toISOString(),
      })),
    };
  }

  async proposals(): Promise<WisdomProposal[]> {
    const rows: any[] = await this.dataSource.query(
      `SELECT p.*, coalesce(
                (SELECT json_agg(json_build_object('action', d.action, 'byUserId', d.by_user_id,
                                                   'note', d.note, 'at', d.at) ORDER BY d.at)
                   FROM model_wisdom_decisions d WHERE d.proposal_id = p.id), '[]') AS decisions
         FROM model_wisdom_proposals p
        ORDER BY CASE p.status WHEN 'open' THEN 0 WHEN 'snoozed' THEN 1 ELSE 2 END,
                 p.updated_at DESC
        LIMIT 100`,
    );
    return rows.map(toProposal);
  }

  /** Approve: Ally's default for the job becomes the proposed model (bots on Standard only). */
  async approve(id: string, userId: number, note?: string | null) {
    const p = await this.proposal(id);
    if (p.status !== 'open' && p.status !== 'snoozed') {
      throw new ConflictException({
        errorCode: 'proposal_decided',
        message: 'This proposal was already decided.',
      });
    }
    const job = await this.currentJob(p.job);
    if (job.model !== p.fromModel) {
      throw new ConflictException({
        errorCode: 'proposal_stale',
        message:
          'Ally’s default for this job changed since the proposal was made. Reject it; a new one comes if the evidence still holds.',
      });
    }
    await this.config.setJobModels(p.job, { model: p.toModel }, userId, {
      why: 'proposal',
      proposalId: p.id,
    });
    return this.decide(p.id, 'approve', 'approved', userId, note ?? null);
  }

  async reject(id: string, userId: number, note?: string | null) {
    const p = await this.proposal(id);
    if (p.status !== 'open' && p.status !== 'snoozed') {
      throw new ConflictException({
        errorCode: 'proposal_decided',
        message: 'This proposal was already decided.',
      });
    }
    return this.decide(p.id, 'reject', 'rejected', userId, note ?? null);
  }

  async snooze(
    id: string,
    userId: number,
    days = SNOOZE_DAYS,
    note?: string | null,
  ) {
    const p = await this.proposal(id);
    if (p.status !== 'open' && p.status !== 'snoozed') {
      throw new ConflictException({
        errorCode: 'proposal_decided',
        message: 'This proposal was already decided.',
      });
    }
    const span = Math.min(Math.max(Math.round(days) || SNOOZE_DAYS, 1), 90);
    await this.dataSource.query(
      `UPDATE model_wisdom_proposals SET snoozed_until = now() + ($2 || ' days')::interval WHERE id = $1`,
      [p.id, String(span)],
    );
    return this.decide(p.id, 'snooze', 'snoozed', userId, note ?? null);
  }

  /** One click back: the job's default returns to what it was before the approval. */
  async rollback(id: string, userId: number, note?: string | null) {
    const p = await this.proposal(id);
    if (p.status !== 'approved') {
      throw new ConflictException({
        errorCode: 'proposal_not_approved',
        message: 'Only an approved proposal can be rolled back.',
      });
    }
    const job = await this.currentJob(p.job);
    if (job.model !== p.toModel) {
      throw new ConflictException({
        errorCode: 'proposal_stale',
        message:
          'Ally’s default for this job changed again after the approval. Change it on Models & routing instead.',
      });
    }
    const [before] = await this.dataSource.query(
      `SELECT before_model FROM model_router_default_history
        WHERE proposal_id = $1 AND why = 'proposal' ORDER BY at DESC LIMIT 1`,
      [p.id],
    );
    // Null before: it was the code's model ("Code default").
    await this.config.setJobModels(
      p.job,
      { model: before ? (before.before_model ?? null) : p.fromModel },
      userId,
      { why: 'rollback', proposalId: p.id },
    );
    return this.decide(p.id, 'rollback', 'rolled_back', userId, note ?? null);
  }

  private async decide(
    id: string,
    action: DecisionAction,
    status: ProposalStatus,
    userId: number,
    note: string | null,
  ) {
    await this.dataSource.transaction(async (m) => {
      await m.query(
        `UPDATE model_wisdom_proposals SET status = $2, updated_at = now()${
          status === 'snoozed' ? '' : ', snoozed_until = NULL'
        } WHERE id = $1`,
        [id, status],
      );
      await m.query(
        `INSERT INTO model_wisdom_decisions (proposal_id, action, by_user_id, note) VALUES ($1, $2, $3, $4)`,
        [id, action, userId, note ? note.slice(0, 400) : null],
      );
    });
    this.logger.warn(
      `[MODEL_WISDOM] proposal ${id}: ${action} (user ${userId})`,
    );
    return this.proposal(id);
  }

  private async proposal(id: string): Promise<WisdomProposal> {
    const rows: any[] = await this.dataSource.query(
      `SELECT p.*, coalesce(
                (SELECT json_agg(json_build_object('action', d.action, 'byUserId', d.by_user_id,
                                                   'note', d.note, 'at', d.at) ORDER BY d.at)
                   FROM model_wisdom_decisions d WHERE d.proposal_id = p.id), '[]') AS decisions
         FROM model_wisdom_proposals p WHERE p.id = $1`,
      [id],
    );
    if (!rows.length) throw new NotFoundException('No such proposal.');
    return toProposal(rows[0]);
  }

  private async currentJob(jobId: string) {
    const table = await this.config.table();
    const job = table.find((j) => j.id === jobId) ?? routerJob(jobId);
    if (!job) throw new NotFoundException('No such job.');
    return job;
  }

  // ---- Public benchmarks: entered by staff, always labelled, never enough alone. ----

  async benchmarks(): Promise<PublicBenchmark[]> {
    const rows: any[] = await this.dataSource.query(
      `SELECT * FROM model_public_benchmarks ORDER BY on_date DESC, name LIMIT 200`,
    );
    return rows.map(toBenchmark);
  }

  async addBenchmark(input: PublicBenchmarkInput, userId: number) {
    const clean = cleanBenchmark(input);
    const [row] = await this.dataSource.query(
      `INSERT INTO model_public_benchmarks (name, on_date, model, job_type, score, link, entered_by)
       VALUES ($1, $2::date, $3, $4, $5, $6, $7) RETURNING *`,
      [
        clean.name,
        clean.onDate,
        clean.model,
        clean.jobType,
        clean.score,
        clean.link,
        userId,
      ],
    );
    return toBenchmark(row);
  }

  async updateBenchmark(
    id: string,
    input: PublicBenchmarkInput,
    userId: number,
  ) {
    const clean = cleanBenchmark(input);
    const rows: any[] = await this.dataSource.query(
      `UPDATE model_public_benchmarks
          SET name = $2, on_date = $3::date, model = $4, job_type = $5, score = $6, link = $7,
              entered_by = $8, updated_at = now()
        WHERE id = $1 RETURNING *`,
      [
        id,
        clean.name,
        clean.onDate,
        clean.model,
        clean.jobType,
        clean.score,
        clean.link,
        userId,
      ],
    );
    if (!rows.length) throw new NotFoundException('No such benchmark.');
    return toBenchmark(rows[0]);
  }

  async removeBenchmark(id: string) {
    await this.dataSource.query(
      `DELETE FROM model_public_benchmarks WHERE id = $1`,
      [id],
    );
    return { removed: true };
  }
}

export function cleanBenchmark(input: PublicBenchmarkInput) {
  const bad = (message: string) => {
    throw new BadRequestException({ errorCode: 'invalid_benchmark', message });
  };
  const name = String(input.name ?? '').trim();
  const model = String(input.model ?? '').trim();
  const jobType = String(input.jobType ?? '').trim();
  const onDate = String(input.onDate ?? '').trim();
  const score = Number(input.score);
  const link = input.link ? String(input.link).trim() : null;
  if (!name) bad('Give the benchmark’s name.');
  if (!model) bad('Give the model.');
  if (!jobType) bad('Give the kind of job it measures.');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(onDate))
    bad('Give the date it was published.');
  if (!Number.isFinite(score) || score < 0 || score > 1)
    bad('Give the score between 0 and 1.');
  if (link && !/^https:\/\//.test(link))
    bad('The link must start with https://.');
  return {
    name: name.slice(0, 120),
    model: model.slice(0, 160),
    jobType: jobType.slice(0, 80),
    onDate,
    score,
    link: link ? link.slice(0, 500) : null,
  };
}

const toScore = (r: any): WisdomScore => ({
  id: r.id,
  day: dayText(r.day),
  job: r.job,
  model: r.model,
  privacyLevel: r.privacy_level,
  language: r.language,
  source: r.source,
  replies: Number(r.replies),
  accounts: Number(r.accounts),
  quality: num(r.quality),
  costPerReplyMicros: num(r.cost_per_reply_micros),
  latencyP50Ms: num(r.latency_p50_ms),
  latencyP95Ms: num(r.latency_p95_ms),
  askedAgainRate: num(r.asked_again_rate),
  handedOverRate: num(r.handed_over_rate),
  thumbsUp: Number(r.thumbs_up ?? 0),
  thumbsDown: Number(r.thumbs_down ?? 0),
});

const toProposal = (r: any): WisdomProposal => ({
  id: r.id,
  job: r.job,
  fromModel: r.from_model,
  toModel: r.to_model,
  why: r.why,
  status: r.status,
  evidence: Array.isArray(r.evidence) ? r.evidence : [],
  expected: r.expected ?? {
    quality: null,
    costPerReplyMicros: null,
    latencyP50Ms: null,
  },
  bots: Number(r.bots ?? 0),
  snoozedUntil: r.snoozed_until
    ? new Date(r.snoozed_until).toISOString()
    : null,
  createdAt: new Date(r.created_at).toISOString(),
  updatedAt: new Date(r.updated_at).toISOString(),
  decisions: (Array.isArray(r.decisions) ? r.decisions : []).map((d: any) => ({
    action: d.action,
    byUserId: Number(d.byUserId),
    note: d.note ?? null,
    at: new Date(d.at).toISOString(),
  })),
});

const toBenchmark = (r: any): PublicBenchmark => ({
  id: r.id,
  name: r.name,
  onDate: dayText(r.on_date),
  model: r.model,
  jobType: r.job_type,
  score: Number(r.score),
  link: r.link ?? null,
  enteredBy: Number(r.entered_by),
  updatedAt: new Date(r.updated_at).toISOString(),
});
