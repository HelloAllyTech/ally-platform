import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  OnModuleInit,
  Optional,
} from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { DataSource, EntityManager } from 'typeorm';
import { LoggerService } from 'src/logger/logger.service';
import { scheduledTaskRegistry } from 'src/scheduler/registry/scheduled-task.registry';
import {
  CREDITS,
  CREDITS_SETTINGS_NAME,
  CUSTOMER_CHANNELS,
  CreditsSwitches,
  DEFAULT_CREDITS_SWITCHES,
} from '../constants/credits.constants';
import { replyEstimateMicros } from './reply-estimate';
import type { CreditFunding } from '../entity/credit-reservation.entity';
import type { SpendPeriodKind } from '../entity/end-person-spend.entity';
import { UsageEvent } from '../entity/usage-event.entity';
import { ALLY_PAID_USAGE_KINDS, CostAlertKind } from '../enum/billing.enum';
import {
  normaliseEmail,
  normalisePhone,
  periodStartsFor,
} from '../util/credit-periods';
import { microsToUsd, usdToMicros } from '../util/pricing.util';
import { BillingAuditService } from './billing-audit.service';
import {
  CreditSplitSettings,
  POOL_BUCKET,
  SplitView,
  isInvited,
  participantsOf,
  splitOf,
  splitSettingsOf,
} from './budget-split';
import { UsageEventListener, UsageEventService } from './usage-event.service';
import {
  CapBlockReason,
  CAP_COMPUTED,
  chargeCaps,
  holdCaps,
  isSafetyCharge,
  releaseCaps,
  walletEnabled,
} from './spend-caps';

/** Per-user dollar limits on one chatbot (chatbot setting `userLimits`); null or absent = none. */
export interface UserLimits {
  dailyMicros?: number | null;
  weeklyMicros?: number | null;
  monthlyMicros?: number | null;
}

/** Why the ledger refused a run. Every one of these is the OUT_OF_CREDITS state to a customer. */
export type CreditBlockReason =
  /** No account can pay: no creator known, or (customers) no budget was ever set. */
  | 'no_payer'
  | 'account_suspended'
  | 'budget_empty'
  | 'free_balance_empty'
  | 'person_daily'
  | 'person_weekly'
  | 'person_monthly'
  /** CR4: an invited person has used their share of the budget. */
  | 'person_share'
  /** CR4: the part of the budget kept for everyone else (the pool) is used up. */
  | 'pool_empty'
  /** The usage feed has stopped: spend could not be counted, so none is allowed. */
  | 'feed_off'
  /** The ledger could not be read and the grace ran out: fail closed. */
  | 'ledger_unavailable'
  /** MESH2: a cap was reached (account month or quarter, bot month, conversation ceiling). */
  | CapBlockReason
  /** MESH2: the account pays with its own key, and OpenRouter refused that key. */
  | 'own_key_failing';

export interface ReserveInput {
  /** The run id ally-ai is sent: a retried message finds its reservation instead of a new one. */
  runId: string;
  funding: CreditFunding;
  estimateMicros: number;
  chatbotId?: string | null;
  draftId?: string | null;
  /** Who built it: pays for building when the chatbot has no budget yet. */
  creatorUserId?: number | null;
  endPersonId?: string | null;
  /**
   * Per-person dollar limits by period. CR4: only the pool's per-visitor cap is passed here, and it
   * applies only when the person turns out to draw from the pool.
   */
  userLimits?: UserLimits | null;
  timeZone?: string | null;
  /** CR4: a customer turn on a budget: hold it against the person's share or the pool. */
  split?: boolean;
  /** MESH2: the conversation, for its cost ceiling. */
  conversationId?: string | null;
  now?: Date;
}

export type ReserveResult =
  | { ok: true; accountId: string; reservationId: string; reused: boolean }
  | { ok: false; reason: CreditBlockReason; accountId: string | null };

const LIMIT_KIND: Record<SpendPeriodKind, keyof UserLimits> = {
  day: 'dailyMicros',
  week: 'weeklyMicros',
  month: 'monthlyMicros',
};
const PERSON_REASON: Record<SpendPeriodKind, CreditBlockReason> = {
  day: 'person_daily',
  week: 'person_weekly',
  month: 'person_monthly',
};

/** Thrown inside a transaction to roll it back with a reason. */
class Refused extends Error {
  constructor(readonly reason: CreditBlockReason) {
    super(reason);
  }
}

/** FX2 M14: the most one grant or adjustment may move. */
const MAX_GRANT_USD = 1_000_000;

const n = (value: unknown): number => Number(value ?? 0) || 0;
const usd = (micros: unknown) => microsToUsd(n(micros));

export interface PausedJob {
  kind: string;
  subjectId: string;
  accountId: string | null;
  ownerUserId: number | null;
  payload: Record<string, any>;
}

/** A listener told after money moved, outside the transaction (the warning emails). */
export interface LedgerWatcher {
  afterSpend(subject: {
    accountId?: string;
    budgetId?: string;
    /** MESH2: the bot the spend was on, for its monthly cap's alerts. */
    chatbotId?: string | null;
  }): void;
  /**
   * FX20 G1 (T20-9): a run was refused at a monthly or quarterly limit. The refusal and the 100%
   * alert are one event: the watcher sends the alert, the bell and the card's "Paused" from here,
   * whatever the recorded spend reads (a reservation can be refused below 100%).
   */
  atLimit?(subject: {
    accountId: string;
    chatbotId: string | null;
    reason: 'account_cap' | 'bot_cap';
  }): void;
}

/**
 * The credits ledger (stage 6, D1/R2 and the Ledger, Payer and Ledger-edges rules in section 3).
 *
 *   free balance     = granted - set aside - builder spend - reserved (free)
 *   budget remaining = set aside - customer spend - reserved (budget)
 *
 * Building and testing are paid from the free balance only; customers only from their chatbot's
 * budget. A reservation is one conditional UPDATE (`... WHERE remaining >= estimate RETURNING`),
 * so concurrent turns cannot all pass. Usage recorded for the run settles it (this is a
 * `UsageEventListener`, in the same transaction the event is inserted in); a sweep releases what an
 * expired reservation did not use, and a nightly rebuild sets every counter from its rows.
 */
@Injectable()
export class LedgerService implements UsageEventListener, OnModuleInit {
  private readonly logger = LoggerService.getInstance(LedgerService.name);
  private switchesCache: { at: number; value: CreditsSwitches } | null = null;
  private feedCache: { at: number; healthy: boolean } | null = null;
  /** When the "feed is off but not blocking" warning was last logged (once an hour). */
  private feedOffWarnedAt = 0;
  private readonly watchers: LedgerWatcher[] = [];
  private readonly resumers = new Map<
    string,
    (job: PausedJob) => Promise<void>
  >();
  /**
   * Extra resume steps for work paused outside `credit_paused_jobs` (a document whose job row was
   * lost, a crawl's stale pause marker). Each returns how many items it resumed.
   */
  private readonly sweepers = new Map<string, () => Promise<number>>();

  constructor(
    private readonly dataSource: DataSource,
    @Optional() private readonly usage?: UsageEventService,
    @Optional() private readonly audit?: BillingAuditService,
    // FX2 M6: the nightly rebuild tells Ally what it corrected.
    @Optional() private readonly events?: EventEmitter2,
  ) {}

  onModuleInit(): void {
    this.usage?.addListener(this);
    scheduledTaskRegistry.register(
      '5min',
      'credits-release-expired',
      async () => {
        await this.releaseExpired();
        await this.resumePaused();
      },
    );
    scheduledTaskRegistry.register(
      'daily',
      'credits-rebuild-counters',
      async () => {
        await this.rebuild();
        // Nightly: anything still paused whose reason no longer applies runs again.
        await this.resumeAllPaused().catch((error) =>
          this.logger.warn(
            `Nightly resume of paused work failed: ${error instanceof Error ? error.message : 'unknown error'}`,
          ),
        );
      },
    );
  }

  addWatcher(watcher: LedgerWatcher): void {
    this.watchers.push(watcher);
  }

  // ── paused background work ──────────────────────────────────────────

  /**
   * Background AI work with nobody watching (site reading, re-indexing) pauses at a zero free
   * balance rather than failing: the job is kept here and resumed by the sweep once its account
   * has credits again (section 3, "Background AI with no user present").
   */
  async pauseJob(job: {
    kind: string;
    subjectId: string;
    accountId: string | null;
    ownerUserId: number | null;
    reason: CreditBlockReason;
    payload: Record<string, unknown>;
  }): Promise<void> {
    await this.dataSource.query(
      `INSERT INTO credit_paused_jobs (kind, subject_id, account_id, owner_user_id, reason, payload)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [
        job.kind,
        job.subjectId,
        job.accountId,
        job.ownerUserId,
        job.reason,
        JSON.stringify(job.payload),
      ],
    );
  }

  /** What is paused for a subject (a draft, a document): the "paused: out of credits" state. */
  async pausedFor(
    subjectId: string,
  ): Promise<Array<{ kind: string; reason: string; since: Date }>> {
    const rows: Array<Record<string, any>> = await this.dataSource.query(
      `SELECT kind, reason, min(created_at) AS since FROM credit_paused_jobs
        WHERE subject_id = $1 GROUP BY kind, reason`,
      [subjectId],
    );
    return rows.map((r) => ({
      kind: r.kind,
      reason: r.reason,
      since: r.since,
    }));
  }

  /** Paused jobs of a builder, for the Credits page. */
  async pausedForUser(userId: number) {
    const rows: Array<Record<string, any>> = await this.dataSource.query(
      `SELECT kind, subject_id, reason, min(created_at) AS since, count(*)::int AS batches
         FROM credit_paused_jobs WHERE owner_user_id = $1 GROUP BY 1, 2, 3 ORDER BY 4`,
      [userId],
    );
    return rows.map((r) => ({
      kind: r.kind as string,
      subjectId: r.subject_id as string,
      reason: r.reason as string,
      since: r.since as Date,
      batches: r.batches as number,
    }));
  }

  registerResumer(
    kind: string,
    handler: (job: PausedJob) => Promise<void>,
  ): void {
    this.resumers.set(kind, handler);
  }

  registerSweeper(name: string, sweep: () => Promise<number>): void {
    this.sweepers.set(name, sweep);
  }

  /**
   * Resume everything paused for credits whose reason no longer applies: every claimable
   * `credit_paused_jobs` row, then each registered sweeper (documents left at "Paused:" with no
   * job row, crawls' stale pause markers). Idempotent: a job whose reason still holds is paused
   * again by its own gate, and a second call finds nothing new. While a stopped usage feed blocks
   * spend nothing is resumed (it would only pause again).
   */
  async resumeAllPaused(): Promise<{
    jobs: number;
    swept: Record<string, number>;
    skipped: 'feed_off' | null;
  }> {
    if (await this.feedBlocksSpend()) {
      return { jobs: 0, swept: {}, skipped: 'feed_off' };
    }
    let jobs = 0;
    for (let round = 0; round < 20; round++) {
      const resumed = await this.resumePaused(50);
      jobs += resumed;
      if (resumed < 50) break;
    }
    const swept: Record<string, number> = {};
    for (const [name, sweep] of this.sweepers) {
      try {
        swept[name] = await sweep();
      } catch (error) {
        swept[name] = 0;
        this.logger.warn(
          `Resume sweep ${name} failed: ${error instanceof Error ? error.message : 'unknown error'}`,
        );
      }
    }
    if (jobs || Object.values(swept).some(Boolean)) {
      this.logger.info(
        `Credits: resumed ${jobs} paused job(s); swept ${JSON.stringify(swept)}`,
      );
    }
    return { jobs, swept, skipped: null };
  }

  /** Resume paused jobs whose account has credits again. Each job is claimed (deleted) first. */
  async resumePaused(limit = 50): Promise<number> {
    if (!this.resumers.size) return 0;
    // A stopped feed that blocks spend would pause every one of them again at once.
    if (await this.feedBlocksSpend().catch(() => true)) return 0;
    const rows: Array<Record<string, any>> = await this.dataSource.query(
      `DELETE FROM credit_paused_jobs WHERE id IN (
         SELECT j.id FROM credit_paused_jobs j
           LEFT JOIN billing_accounts a
             ON a.id = coalesce(j.account_id, (SELECT id FROM billing_accounts WHERE owner_user_id = j.owner_user_id))
          WHERE j.kind = ANY($1)
            AND a.status = 'active'
            AND a.granted_micros - a.set_aside_micros - a.builder_spent_micros - a.reserved_micros > 0
          ORDER BY j.created_at LIMIT $2 FOR UPDATE OF j SKIP LOCKED)
       RETURNING *`,
      [[...this.resumers.keys()], limit],
    );
    for (const row of returned(rows) as Array<Record<string, any>>) {
      const handler = this.resumers.get(row.kind);
      try {
        await handler?.({
          kind: row.kind,
          subjectId: row.subject_id,
          accountId: row.account_id,
          ownerUserId: row.owner_user_id,
          payload: row.payload ?? {},
        });
      } catch (error) {
        this.logger.warn(
          `Resuming paused ${row.kind} for ${row.subject_id} failed: ${error instanceof Error ? error.message : 'unknown error'}`,
        );
      }
    }
    return (returned(rows) as unknown[]).length;
  }

  // ── switches and feed ───────────────────────────────────────────────

  /**
   * The kill switches. CR4 (decided 4 Dec): credits are the only limit, so they FAIL CLOSED. A
   * missing row means ON in every environment, production included; only a row that says
   * `enforcement: false` turns them off (and then nothing limits spending). An unreadable row keeps
   * the default, ON.
   */
  async switches(): Promise<CreditsSwitches> {
    if (this.switchesCache && Date.now() - this.switchesCache.at < 30_000) {
      return this.switchesCache.value;
    }
    let value: CreditsSwitches = { ...DEFAULT_CREDITS_SWITCHES };
    try {
      const [row] = await this.dataSource.query(
        `SELECT value FROM global_settings WHERE name = $1 LIMIT 1`,
        [CREDITS_SETTINGS_NAME],
      );
      if (row?.value && typeof row.value === 'object') {
        value = {
          enforcement:
            typeof row.value.enforcement === 'boolean'
              ? row.value.enforcement
              : value.enforcement,
          warningEmails:
            typeof row.value.warningEmails === 'boolean'
              ? row.value.warningEmails
              : value.warningEmails,
        };
      }
    } catch {
      // The default stands; a database that can't be read is handled by the gate's grace.
    }
    this.switchesCache = { at: Date.now(), value };
    return value;
  }

  /** Forget cached switches and feed health (tests, and after an admin change). */
  invalidate(): void {
    this.switchesCache = null;
    this.feedCache = null;
  }

  /**
   * Is the usage feed recording? Off when ally-ai reported it off today (the existing
   * USAGE_FEED_OFF alert), or when reservations keep expiring unsettled while no usage at all is
   * recorded. While it is off no new spend is allowed: nothing would be counted.
   */
  async feedHealthy(now = new Date()): Promise<boolean> {
    if (
      this.feedCache &&
      now.getTime() - this.feedCache.at < CREDITS.FEED_CHECK_TTL_MS
    ) {
      return this.feedCache.healthy;
    }
    const since = new Date(now.getTime() - CREDITS.FEED_WINDOW_MS);
    const [row] = await this.dataSource.query(
      `SELECT
         EXISTS (SELECT 1 FROM cost_alerts WHERE kind = $1 AND day = $2::date) AS "reportedOff",
         (SELECT count(*) FROM credit_reservations
           WHERE expires_at >= $3 AND expires_at < $4 AND consumed_micros = 0
             AND state IN ('reserved', 'released')) AS "stalled",
         EXISTS (SELECT 1 FROM usage_events WHERE "recordedAt" >= $3) AS "recorded"`,
      [
        CostAlertKind.USAGE_FEED_OFF,
        now.toISOString().slice(0, 10),
        since,
        now,
      ],
    );
    const healthy =
      !row?.reportedOff &&
      !(
        n(row?.stalled) >= CREDITS.FEED_STALL_EXPIRED_RESERVATIONS &&
        !row?.recorded
      );
    this.feedCache = { at: now.getTime(), healthy };
    return healthy;
  }

  /**
   * Whether the usage feed being off blocks new spend (the design rule "a feed that stops
   * recording blocks new spend"). Only where the rule protects real money: in production, or
   * wherever `ASSISTANT_CREDITS_BLOCK_ON_FEED_OFF=true`. Elsewhere (local and dev, where ally-ai
   * usually has no usage queue and nothing ever settles) a stopped feed is logged once an hour and
   * work goes ahead with its cost unrecorded. `ASSISTANT_CREDITS_BLOCK_ON_FEED_OFF=false` turns
   * the block off in production too.
   */
  async feedBlocksSpend(now = new Date()): Promise<boolean> {
    if (await this.feedHealthy(now)) return false;
    if (blockOnFeedOff()) return true;
    if (now.getTime() - this.feedOffWarnedAt >= 3_600_000) {
      this.feedOffWarnedAt = now.getTime();
      this.logger.warn(
        'Credits: the usage feed is not recording (no usage events arrive), but ASSISTANT_CREDITS_BLOCK_ON_FEED_OFF is off here, so work goes ahead with its cost unrecorded. Set LLM_USAGE__QUEUE_URL in ally-ai to record it.',
      );
    }
    return false;
  }

  // ── accounts ────────────────────────────────────────────────────────

  /**
   * Staff grants to someone who has never built a chatbot have no account to pick, so they
   * name the person by the email they sign in with. Case-insensitive; never guesses between two.
   */
  private async userIdByEmail(
    email: string,
    manager: EntityManager,
  ): Promise<number> {
    const rows: Array<{ id: number }> = await manager.query(
      `SELECT id FROM users WHERE lower(email) = lower($1) ORDER BY id LIMIT 2`,
      [email.trim()],
    );
    if (!rows.length) {
      throw new NotFoundException(
        'No one signs in with that email. Check it, or create their login first.',
      );
    }
    if (rows.length > 1) {
      throw new ConflictException(
        'More than one login uses that email. Grant from their account instead.',
      );
    }
    return Number(rows[0].id);
  }

  /** The builder's account, created on first use (every builder starts at $0, D1). */
  async accountFor(
    userId: number,
    manager: EntityManager = this.dataSource.manager,
  ): Promise<string> {
    const [row] = await manager.query(
      `INSERT INTO billing_accounts (owner_user_id) VALUES ($1)
       ON CONFLICT (owner_user_id) DO UPDATE SET owner_user_id = EXCLUDED.owner_user_id
       RETURNING id`,
      [userId],
    );
    return row.id;
  }

  /** The account that already exists for a user, without creating one. */
  async findAccount(userId: number): Promise<string | null> {
    const [row] = await this.dataSource.query(
      `SELECT id FROM billing_accounts WHERE owner_user_id = $1`,
      [userId],
    );
    return row?.id ?? null;
  }

  /** The chatbot's open budget, if one was ever set. */
  async openBudget(
    chatbotId: string,
    manager: EntityManager = this.dataSource.manager,
  ): Promise<{
    id: string;
    accountId: string;
    setAside: number;
    spent: number;
    reserved: number;
    epoch: number;
  } | null> {
    const [row] = await manager.query(
      `SELECT id, account_id, set_aside_micros, spent_micros, reserved_micros, epoch
         FROM chatbot_budgets WHERE chatbot_id = $1 AND archived_at IS NULL`,
      [chatbotId],
    );
    return row
      ? {
          id: row.id,
          accountId: row.account_id,
          setAside: n(row.set_aside_micros),
          spent: n(row.spent_micros),
          reserved: n(row.reserved_micros),
          epoch: n(row.epoch),
        }
      : null;
  }

  /** Whoever built the chatbot or draft: they pay for building it. */
  private async creatorOf(
    manager: EntityManager,
    input: Pick<ReserveInput, 'chatbotId' | 'draftId' | 'creatorUserId'>,
  ): Promise<number | null> {
    if (input.creatorUserId) return input.creatorUserId;
    if (input.chatbotId) {
      const [row] = await manager.query(
        `SELECT created_by FROM chatbots WHERE id = $1`,
        [input.chatbotId],
      );
      if (row?.created_by) return row.created_by;
    }
    if (input.draftId) {
      const [row] = await manager.query(
        `SELECT owner_user_id FROM bot_drafts WHERE id = $1`,
        [input.draftId],
      );
      if (row?.owner_user_id) return row.owner_user_id;
    }
    return null;
  }

  /**
   * The account that pays for building this chatbot or draft: the one that holds its budget, else
   * its creator's. Null when there is nobody (missing payer counts as blocked, never as free).
   */
  async builderPayer(
    input: Pick<ReserveInput, 'chatbotId' | 'draftId' | 'creatorUserId'>,
    manager: EntityManager = this.dataSource.manager,
  ): Promise<string | null> {
    if (input.chatbotId) {
      const budget = await this.openBudget(input.chatbotId, manager);
      if (budget) return budget.accountId;
    }
    const creator = await this.creatorOf(manager, input);
    return creator ? this.accountFor(creator, manager) : null;
  }

  // ── reservations ────────────────────────────────────────────────────

  /**
   * Hold money for one run before any model call. Idempotent on the run id: a retried message
   * reuses its reservation. Refused (and nothing held) when any of the account, the budget or the
   * person's limits would go past its line.
   */
  async reserve(input: ReserveInput): Promise<ReserveResult> {
    const now = input.now ?? new Date();
    const estimate = Math.max(1, Math.round(input.estimateMicros));
    let accountId: string | null = null;
    try {
      return await this.dataSource.transaction(async (manager) => {
        const [existing] = await manager.query(
          `SELECT id, account_id FROM credit_reservations WHERE run_id = $1`,
          [input.runId],
        );
        if (existing) {
          return {
            ok: true as const,
            accountId: existing.account_id as string,
            reservationId: existing.id as string,
            reused: true,
          };
        }

        let budgetId: string | null = null;
        let splitBucket: string | null = null;
        if (input.funding === 'budget') {
          const budget = input.chatbotId
            ? await this.openBudget(input.chatbotId, manager)
            : null;
          if (!budget) throw new Refused('no_payer');
          accountId = budget.accountId;
          budgetId = budget.id;
        } else {
          accountId = await this.builderPayer(input, manager);
          if (!accountId) throw new Refused('no_payer');
        }

        const wallet = walletEnabled();
        const [account] = await manager.query(
          wallet
            ? `SELECT a.status, a.funding_mode, k.failing_since
                 FROM billing_accounts a LEFT JOIN account_model_keys k ON k.account_id = a.id
                WHERE a.id = $1`
            : `SELECT status FROM billing_accounts WHERE id = $1`,
          [accountId],
        );
        if (!account) throw new Refused('no_payer');
        if (account.status !== 'active') throw new Refused('account_suspended');
        // MESH2: a refused own key stops the account's model calls until a passing Test key (or a
        // switch back to Ally credits). The crisis check still runs, on Ally's key (M2).
        if (
          wallet &&
          account.funding_mode === 'own_key' &&
          account.failing_since
        ) {
          throw new Refused('own_key_failing');
        }

        const [claimed] = await manager.query(
          `INSERT INTO credit_reservations
             (run_id, account_id, chatbot_id, end_person_id, funding, reserved_micros, expires_at,
              conversation_id)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
           ON CONFLICT (run_id) DO NOTHING RETURNING id`,
          [
            input.runId,
            accountId,
            input.chatbotId ?? null,
            input.endPersonId ?? null,
            input.funding,
            estimate,
            new Date(now.getTime() + CREDITS.RESERVATION_TTL_MS),
            input.conversationId?.slice(0, 120) ?? null,
          ],
        );
        if (!claimed) {
          // The same run, reserved concurrently by a redelivery: theirs stands.
          const [other] = await manager.query(
            `SELECT id, account_id FROM credit_reservations WHERE run_id = $1`,
            [input.runId],
          );
          return {
            ok: true as const,
            accountId: other.account_id as string,
            reservationId: other.id as string,
            reused: true,
          };
        }

        // MESH2: the caps come before the budget: account month and quarter, then (customers) the
        // bot's month and the conversation's ceiling.
        const capHeld = wallet
          ? await holdCaps(
              manager,
              {
                accountId,
                chatbotId: input.chatbotId ?? null,
                conversationId: input.conversationId ?? null,
                customer: input.funding === 'budget',
                timeZone: input.timeZone ?? null,
                at: now,
              },
              estimate,
            )
          : { held: [] };
        if ('refused' in capHeld) throw new Refused(capHeld.refused);

        if (budgetId) {
          const held = await manager.query(
            `UPDATE chatbot_budgets
                SET reserved_micros = reserved_micros + $2, updated_at = now()
              WHERE id = $1 AND archived_at IS NULL
                AND set_aside_micros - spent_micros - reserved_micros >= $2
              RETURNING id`,
            [budgetId, estimate],
          );
          if (!returned(held).length) throw new Refused('budget_empty');
          if (input.split && input.chatbotId) {
            splitBucket = await this.holdSplit(
              manager,
              budgetId,
              input.chatbotId,
              input.endPersonId ?? null,
              estimate,
            );
          }
        } else {
          const held = await manager.query(
            `UPDATE billing_accounts
                SET reserved_micros = reserved_micros + $2, updated_at = now()
              WHERE id = $1 AND status = 'active'
                AND granted_micros - set_aside_micros - builder_spent_micros - reserved_micros >= $2
              RETURNING id`,
            [accountId, estimate],
          );
          if (!returned(held).length) throw new Refused('free_balance_empty');
        }

        const periods: Array<
          | {
              kind: SpendPeriodKind | 'split';
              start: string;
              budgetId?: string;
            }
          | (typeof capHeld.held)[number]
        > = [...capHeld.held];
        if (splitBucket && budgetId) {
          periods.push({ kind: 'split', start: splitBucket, budgetId });
        }
        // CR4: the per-visitor cap is the pool's; someone with a share is never capped by it.
        const capLimits =
          !input.split || splitBucket === POOL_BUCKET ? input.userLimits : null;
        if (input.endPersonId && input.chatbotId && capLimits) {
          const starts = periodStartsFor(now, input.timeZone);
          for (const kind of ['day', 'week', 'month'] as SpendPeriodKind[]) {
            const limit = capLimits[LIMIT_KIND[kind]];
            if (limit === null || limit === undefined || !(Number(limit) >= 0))
              continue;
            await manager.query(
              `INSERT INTO end_person_spend (end_person_id, period_kind, period_start, chatbot_id)
               VALUES ($1, $2, $3, $4) ON CONFLICT DO NOTHING`,
              [input.endPersonId, kind, starts[kind], input.chatbotId],
            );
            const held = await manager.query(
              `UPDATE end_person_spend
                  SET reserved_micros = reserved_micros + $4, updated_at = now()
                WHERE end_person_id = $1 AND period_kind = $2 AND period_start = $3
                  AND spent_micros + reserved_micros + $4 <= $5
                RETURNING end_person_id`,
              [input.endPersonId, kind, starts[kind], estimate, Number(limit)],
            );
            if (!returned(held).length) throw new Refused(PERSON_REASON[kind]);
            periods.push({ kind, start: starts[kind] });
          }
        }
        if (periods.length) {
          await manager.query(
            `UPDATE credit_reservations SET periods = $2 WHERE id = $1`,
            [claimed.id, JSON.stringify(periods)],
          );
        }
        return {
          ok: true as const,
          accountId: accountId!,
          reservationId: claimed.id as string,
          reused: false,
        };
      });
    } catch (error) {
      if (error instanceof Refused) {
        if (
          accountId &&
          (error.reason === 'bot_cap' || error.reason === 'account_cap')
        ) {
          for (const watcher of this.watchers)
            watcher.atLimit?.({
              accountId,
              chatbotId: input.chatbotId ?? null,
              reason: error.reason,
            });
        }
        return { ok: false, reason: error.reason, accountId };
      }
      throw error;
    }
  }

  /**
   * FX20 G2 (T20-9, M12-12): what to hold for one customer reply on this bot. The bot's real
   * recent cost per reply (its last 20 runs in 30 days, every event of each run: the agent, the
   * crisis check, memory and summary), with half again for a longer reply, between a floor and the
   * old flat estimate as a ceiling. Before, every reply held the flat $0.02, so a $0.05
   * conversation limit refused at $0.024 spent. A new bot, with no runs yet, holds the ceiling.
   */
  async replyEstimateMicros(
    chatbotId: string | null | undefined,
  ): Promise<number> {
    return replyEstimateMicros(this.dataSource, chatbotId);
  }

  /** Give back what a reservation holds now (a run that never started its model calls). */
  async release(runId: string): Promise<void> {
    await this.dataSource.transaction(async (manager) => {
      const [res] = await manager.query(
        `SELECT * FROM credit_reservations WHERE run_id = $1 AND state = 'reserved' FOR UPDATE`,
        [runId],
      );
      if (res) await this.releaseRow(manager, res);
    });
  }

  /** The sweep: every expired reservation gives back what it did not use. */
  async releaseExpired(now = new Date()): Promise<number> {
    let released = 0;
    for (;;) {
      const batch = await this.dataSource.transaction(async (manager) => {
        const rows = await manager.query(
          `SELECT * FROM credit_reservations
            WHERE state = 'reserved' AND expires_at < $1
            ORDER BY expires_at LIMIT 200 FOR UPDATE SKIP LOCKED`,
          [now],
        );
        for (const row of rows) await this.releaseRow(manager, row);
        return rows.length as number;
      });
      released += batch;
      if (batch < 200) return released;
    }
  }

  private async releaseRow(
    manager: EntityManager,
    res: Record<string, any>,
  ): Promise<void> {
    const leftover = Math.max(
      0,
      n(res.reserved_micros) - n(res.consumed_micros),
    );
    // MESH2: a cap's hold is given back whole when the run ends; charges count as spent on their
    // own (a run on the builder's key consumes nothing from credits but still spends).
    if (res.state === 'reserved') {
      await releaseCaps(manager, res.periods ?? [], n(res.reserved_micros));
    }
    if (leftover > 0) {
      if (res.funding === 'budget') {
        // An archived budget also lets go of the set-aside it kept for this run.
        await manager.query(
          `UPDATE chatbot_budgets SET reserved_micros = greatest(0, reserved_micros - $2),
                  set_aside_micros = CASE WHEN archived_at IS NULL THEN set_aside_micros
                                          ELSE greatest(spent_micros, set_aside_micros - $2) END,
                  updated_at = now()
            WHERE chatbot_id = $1 AND account_id = $3
              AND id = (SELECT id FROM chatbot_budgets WHERE chatbot_id = $1 AND account_id = $3
                         ORDER BY archived_at IS NULL DESC, created_at DESC LIMIT 1)`,
          [res.chatbot_id, leftover, res.account_id],
        );
        await this.recomputeAccountSetAside(manager, res.account_id);
      } else {
        await manager.query(
          `UPDATE billing_accounts SET reserved_micros = greatest(0, reserved_micros - $2), updated_at = now()
            WHERE id = $1`,
          [res.account_id, leftover],
        );
      }
      for (const period of (res.periods ?? []) as Array<{
        kind: string;
        start: string;
        budgetId?: string;
      }>) {
        if (period.kind === 'cap') continue;
        if (period.kind === 'split') {
          await manager.query(
            `UPDATE budget_split_spend SET reserved_micros = greatest(0, reserved_micros - $3), updated_at = now()
              WHERE budget_id = $1 AND bucket = $2`,
            [period.budgetId, period.start, leftover],
          );
          continue;
        }
        await manager.query(
          `UPDATE end_person_spend SET reserved_micros = greatest(0, reserved_micros - $4), updated_at = now()
            WHERE end_person_id = $1 AND period_kind = $2 AND period_start = $3`,
          [res.end_person_id, period.kind, period.start, leftover],
        );
      }
    }
    await manager.query(
      `UPDATE credit_reservations
          SET state = CASE WHEN consumed_micros > 0 THEN 'settled' ELSE 'released' END,
              settled_at = now()
        WHERE id = $1`,
      [res.id],
    );
  }

  // ── settling: called for every newly recorded usage event ───────────

  async onUsageRecorded(
    manager: EntityManager,
    event: UsageEvent,
  ): Promise<void> {
    // R4: indexing an Ally template's knowledge is Ally's cost, never a builder's.
    // Stage 9: so is the safety-pack release suite.
    if (ALLY_PAID_USAGE_KINDS.has(event.kind as string)) return;
    let charge = n(event.chargedMicros ?? event.costMicros);
    const wallet = walletEnabled();
    // MESH2: a call on the builder's own key draws no credits; its cost still counts toward caps.
    const ownKey = event.keySource === 'own';
    const [res] = await manager.query(
      `SELECT * FROM credit_reservations WHERE run_id = $1 FOR UPDATE`,
      [event.runId],
    );

    let accountId: string | null =
      res?.account_id ?? event.payerAccountId ?? null;
    let funding: CreditFunding;
    if (res) funding = res.funding;
    else
      funding =
        CUSTOMER_CHANNELS.has(event.channel) && event.chatbotId
          ? 'budget'
          : 'free';

    let budgetId: string | null = null;
    if (funding === 'budget' && event.chatbotId) {
      const [budget] = await manager.query(
        `SELECT id, account_id FROM chatbot_budgets
          WHERE chatbot_id = $1 ${accountId ? 'AND account_id = $2' : ''}
          ORDER BY archived_at IS NULL DESC, created_at DESC LIMIT 1`,
        accountId ? [event.chatbotId, accountId] : [event.chatbotId],
      );
      if (budget) {
        budgetId = budget.id;
        accountId = budget.account_id;
      } else {
        // Customer spend with no budget (credits off, or before cutover): it is still spent,
        // and the honest place for it is the creator's account.
        funding = 'free';
      }
    }
    if (!accountId) {
      accountId = await this.builderPayer(
        {
          chatbotId: event.chatbotId,
          draftId: event.draftId,
          creatorUserId: event.creatorUserId,
        },
        manager,
      ).catch(() => null);
    }
    const endPersonId: string | null =
      res?.end_person_id ?? event.endPersonId ?? null;

    // MESH2 decision 1: on an own-key account, crisis and safety checks run on Ally's key and
    // Ally pays: nothing charged, nothing counted toward the builder's caps.
    let allyPaidSafety = false;
    if (
      wallet &&
      accountId &&
      !ownKey &&
      isSafetyCharge(event.kind as string, event.task ?? null)
    ) {
      const [acc] = await manager.query(
        `SELECT funding_mode FROM billing_accounts WHERE id = $1`,
        [accountId],
      );
      allyPaidSafety = acc?.funding_mode === 'own_key';
    }
    const capCost = allyPaidSafety ? 0 : ownKey ? n(event.costMicros) : charge;
    const customerSpend = funding === 'budget';
    if (ownKey || allyPaidSafety) {
      charge = 0;
      budgetId = null;
    }

    // CR4: the share or the pool this budget spend counts against. The reservation names it; spend
    // with none (a blocked turn's crisis check, never refused) goes to the person's share when they
    // are invited, otherwise to the pool.
    let splitBucket: string | null = null;
    let splitHeld = false;
    if (budgetId && event.chatbotId) {
      const held = (
        (res?.periods ?? []) as Array<{ kind: string; start: string }>
      ).find((p) => p.kind === 'split');
      if (held) {
        splitBucket = held.start;
        splitHeld = true;
      } else {
        const who = await participantsOf(manager, event.chatbotId).catch(
          () => null,
        );
        splitBucket =
          endPersonId && who?.invited.some((p) => p.personId === endPersonId)
            ? endPersonId
            : POOL_BUCKET;
      }
    }

    const paidOutside = ownKey || allyPaidSafety;
    await manager.query(
      `UPDATE usage_events SET "payerAccountId" = $2, "endPersonId" = $3, funding = $4,
              "chargedMicros" = CASE WHEN $6 THEN 0 ELSE coalesce("chargedMicros", "costMicros") END,
              "splitBucket" = $5
        WHERE id = $1`,
      [
        event.id,
        accountId,
        endPersonId,
        !accountId
          ? null
          : ownKey
            ? 'own_key'
            : allyPaidSafety
              ? 'ally'
              : funding,
        paidOutside ? null : splitBucket,
        paidOutside,
      ],
    );
    if (wallet && accountId && capCost > 0) {
      await chargeCaps(
        manager,
        {
          accountId,
          chatbotId: event.chatbotId ?? null,
          conversationId: event.conversationId ?? res?.conversation_id ?? null,
          customer: customerSpend,
          timeZone: event.chatbotId
            ? await this.timeZoneOf(manager, event.chatbotId)
            : null,
          at: event.createdAt ?? new Date(),
        },
        capCost,
      );
    }
    if (!accountId || !(charge > 0)) {
      if (wallet && accountId && capCost > 0)
        this.notifyWatchers({ accountId, chatbotId: event.chatbotId ?? null });
      return;
    }

    // Only a live reservation still holds money; a released one already gave its leftover back.
    const take =
      res && res.state === 'reserved'
        ? Math.min(
            charge,
            Math.max(0, n(res.reserved_micros) - n(res.consumed_micros)),
          )
        : 0;
    if (res) {
      await manager.query(
        `UPDATE credit_reservations SET consumed_micros = consumed_micros + $2 WHERE id = $1`,
        [res.id, charge],
      );
    }
    if (budgetId) {
      await manager.query(
        `UPDATE chatbot_budgets SET spent_micros = spent_micros + $2,
                reserved_micros = greatest(0, reserved_micros - $3), updated_at = now()
          WHERE id = $1`,
        [budgetId, charge, take],
      );
      if (splitBucket) {
        await manager.query(
          `INSERT INTO budget_split_spend (budget_id, bucket, chatbot_id, spent_micros)
           VALUES ($1, $2, $3, $4)
           ON CONFLICT (budget_id, bucket) DO UPDATE SET
             spent_micros = budget_split_spend.spent_micros + EXCLUDED.spent_micros,
             reserved_micros = greatest(0, budget_split_spend.reserved_micros - $5),
             updated_at = now()`,
          [
            budgetId,
            splitBucket,
            event.chatbotId,
            charge,
            splitHeld ? take : 0,
          ],
        );
      }
    } else {
      await manager.query(
        `UPDATE billing_accounts SET builder_spent_micros = builder_spent_micros + $2,
                reserved_micros = greatest(0, reserved_micros - $3), updated_at = now()
          WHERE id = $1`,
        [accountId, charge, res?.funding === 'free' ? take : 0],
      );
    }

    if (endPersonId && event.chatbotId) {
      const zone = await this.timeZoneOf(manager, event.chatbotId);
      const starts = periodStartsFor(event.createdAt ?? new Date(), zone);
      const heldIn = new Map<string, string>(
        ((res?.periods ?? []) as Array<{ kind: string; start: string }>).map(
          (p) => [p.kind, p.start],
        ),
      );
      for (const kind of ['day', 'week', 'month'] as SpendPeriodKind[]) {
        await manager.query(
          `INSERT INTO end_person_spend (end_person_id, period_kind, period_start, chatbot_id, spent_micros)
           VALUES ($1, $2, $3, $4, $5)
           ON CONFLICT (end_person_id, period_kind, period_start)
             DO UPDATE SET spent_micros = end_person_spend.spent_micros + EXCLUDED.spent_micros, updated_at = now()`,
          [endPersonId, kind, starts[kind], event.chatbotId, charge],
        );
        const held = heldIn.get(kind);
        if (held && take > 0) {
          await manager.query(
            `UPDATE end_person_spend SET reserved_micros = greatest(0, reserved_micros - $4)
              WHERE end_person_id = $1 AND period_kind = $2 AND period_start = $3`,
            [endPersonId, kind, held, take],
          );
        }
      }
    }

    this.notifyWatchers(
      budgetId
        ? { budgetId, accountId, chatbotId: event.chatbotId ?? null }
        : { accountId, chatbotId: event.chatbotId ?? null },
    );
  }

  private notifyWatchers(subject: {
    accountId?: string;
    budgetId?: string;
    chatbotId?: string | null;
  }): void {
    setImmediate(() => {
      for (const watcher of this.watchers) {
        try {
          watcher.afterSpend(subject);
        } catch {
          // a warning never fails a recording
        }
      }
    });
  }

  /**
   * CR4: hold a customer turn's estimate against the sender's share, or the pool when they aren't
   * invited by name. Worked out inside the reservation's transaction, from the list as it is now.
   * Refused with `person_share` or `pool_empty`. Returns the bucket held.
   */
  private async holdSplit(
    manager: EntityManager,
    budgetId: string,
    chatbotId: string,
    endPersonId: string | null,
    estimate: number,
  ): Promise<string> {
    const [row] = await manager.query(
      `SELECT b.set_aside_micros, b.spent_micros, c.settings
         FROM chatbot_budgets b JOIN chatbots c ON c.id = b.chatbot_id WHERE b.id = $1`,
      [budgetId],
    );
    const view = await splitOf(
      manager,
      {
        id: budgetId,
        chatbotId,
        setAside: n(row?.set_aside_micros),
        spent: n(row?.spent_micros),
      },
      splitSettingsOf(row?.settings),
    );
    const bucket = isInvited(view, endPersonId) ? endPersonId! : POOL_BUCKET;
    const limit =
      bucket === POOL_BUCKET ? view.poolLimitMicros : view.limits.get(bucket)!;
    await manager.query(
      `INSERT INTO budget_split_spend (budget_id, bucket, chatbot_id) VALUES ($1, $2, $3)
       ON CONFLICT DO NOTHING`,
      [budgetId, bucket, chatbotId],
    );
    const held = await manager.query(
      `UPDATE budget_split_spend SET reserved_micros = reserved_micros + $3, updated_at = now()
        WHERE budget_id = $1 AND bucket = $2 AND spent_micros + reserved_micros + $3 <= $4
        RETURNING bucket`,
      [budgetId, bucket, estimate, limit],
    );
    if (!returned(held).length) {
      throw new Refused(bucket === POOL_BUCKET ? 'pool_empty' : 'person_share');
    }
    return bucket;
  }

  /** CR4: an open budget's split now (the creator's view and the chat page's share line). */
  async splitView(chatbotId: string): Promise<{
    view: SplitView;
    budget: NonNullable<Awaited<ReturnType<LedgerService['openBudget']>>>;
    settings: CreditSplitSettings;
  } | null> {
    const budget = await this.openBudget(chatbotId);
    if (!budget) return null;
    const [bot] = await this.dataSource.query(
      `SELECT settings FROM chatbots WHERE id = $1`,
      [chatbotId],
    );
    const settings = splitSettingsOf(bot?.settings);
    const view = await splitOf(
      this.dataSource.manager,
      {
        id: budget.id,
        chatbotId,
        setAside: budget.setAside,
        spent: budget.spent,
      },
      settings,
    );
    return { view, budget, settings };
  }

  private async timeZoneOf(
    manager: EntityManager,
    chatbotId: string,
  ): Promise<string | null> {
    const [row] = await manager.query(
      `SELECT settings->>'timeZone' AS zone FROM chatbots WHERE id = $1`,
      [chatbotId],
    );
    return row?.zone ?? null;
  }

  // ── grants (Ally staff) ─────────────────────────────────────────────

  /**
   * Add credits (`grant`, positive) or take some back (`adjustment`, either sign). A negative
   * adjustment can never take the account below what it has spent plus what it has set aside.
   * Every grant opens a new warning epoch, so the 50/80/95% emails re-arm.
   */
  async grant(
    input: {
      userId?: number;
      accountId?: string;
      /** The person by sign-in email, for someone with no account yet. */
      email?: string;
      amountUsd: number;
      kind: 'grant' | 'adjustment';
      note: string;
      /** FX2 M8: the reason the builder sees; `note` stays Ally's own. */
      ownerNote?: string | null;
      idempotencyKey?: string | null;
    },
    actor: number | null,
  ): Promise<{
    grantId: string | null;
    accountId: string;
    duplicate: boolean;
  }> {
    const note = BillingAuditService.requireNote(input.note);
    const amount = usdToMicros(Number(input.amountUsd));
    if (!Number.isFinite(amount) || amount === 0) {
      throw new BadRequestException('Give an amount other than $0.');
    }
    // FX2 M14 (TF3): a sub-cent grant was kept and shown as "$0.0000"; $10T overflowed the
    // column and answered 500. Credits move in whole cents, up to a million dollars at a time.
    if (Math.abs(Number(input.amountUsd)) > MAX_GRANT_USD) {
      throw new BadRequestException(
        'Give an amount up to $1,000,000 at a time.',
      );
    }
    if (Math.abs(amount % 10_000) > 1e-6) {
      throw new BadRequestException(
        'Give an amount in whole cents, like 20 or 20.50.',
      );
    }
    if (input.kind === 'grant' && amount < 0) {
      throw new BadRequestException(
        'A grant adds credits; use an adjustment to take some back.',
      );
    }
    const result = await this.dataSource.transaction(async (manager) => {
      const userId =
        input.userId ??
        (input.email?.trim()
          ? await this.userIdByEmail(input.email, manager)
          : undefined);
      const accountId =
        input.accountId ??
        (userId ? await this.accountFor(userId, manager) : null);
      if (!accountId)
        throw new BadRequestException(
          'Name the account, the user or their email.',
        );
      if (input.idempotencyKey) {
        const [done] = await manager.query(
          `SELECT id FROM credit_grants WHERE idempotency_key = $1`,
          [input.idempotencyKey],
        );
        if (done) return { grantId: done.id, accountId, duplicate: true };
      }
      const updated = returned(
        await manager.query(
          `UPDATE billing_accounts
              SET granted_micros = granted_micros + $2,
                  grant_epoch = grant_epoch + CASE WHEN $2 > 0 THEN 1 ELSE 0 END,
                  updated_at = now()
            WHERE id = $1
              AND granted_micros + $2 >= set_aside_micros + builder_spent_micros + reserved_micros
            RETURNING grant_epoch, granted_micros`,
          [accountId, amount],
        ),
      );
      if (!updated.length) {
        const [exists] = await manager.query(
          `SELECT 1 FROM billing_accounts WHERE id = $1`,
          [accountId],
        );
        if (!exists) throw new NotFoundException('No such account.');
        throw new ConflictException(
          'That would take the account below what it has already spent and set aside for its chatbots.',
        );
      }
      const [grant] = await manager.query(
        `INSERT INTO credit_grants (account_id, amount_micros, kind, note, owner_note, granted_by, epoch, idempotency_key)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING id`,
        [
          accountId,
          amount,
          input.kind,
          note,
          input.ownerNote?.trim() || null,
          actor,
          (updated[0] as { grant_epoch: number }).grant_epoch,
          input.idempotencyKey ?? null,
        ],
      );
      await this.audit?.record(
        {
          subjectType: 'credits',
          subjectId: accountId,
          action: input.kind,
          before: null,
          after: { amountMicros: amount },
          note,
          actorUserId: actor,
        },
        manager,
      );
      return { grantId: grant.id as string, accountId, duplicate: false };
    });
    // A grant may be what paused work was waiting for: resume it now, not at the next sweep.
    if (!result.duplicate && amount > 0) {
      setImmediate(() => {
        void this.resumeAllPaused().catch((error) =>
          this.logger.warn(
            `Resume after grant failed: ${error instanceof Error ? error.message : 'unknown error'}`,
          ),
        );
      });
    }
    return result;
  }

  // ── budgets ─────────────────────────────────────────────────────────

  /**
   * Set how much is set aside for a chatbot's customers. Raising it moves money from the free
   * balance (refused without enough); lowering it is clamped at what is spent and held, and gives
   * the rest back. The first budget is paid by the chatbot's creator. A raise opens a new warning
   * epoch. `warning` is set when the free balance left is under the reserve.
   */
  async setBudget(
    chatbotId: string,
    setAsideUsd: number,
    actor: number | null,
  ): Promise<{
    setAsideMicros: number;
    clamped: boolean;
    warning: string | null;
  }> {
    const target = usdToMicros(Number(setAsideUsd));
    if (!Number.isFinite(target) || target < 0) {
      throw new BadRequestException('A budget is $0 or more.');
    }
    const result = await this.dataSource.transaction(async (manager) => {
      let budget = await this.openBudget(chatbotId, manager);
      if (!budget) {
        const accountId = await this.builderPayer({ chatbotId }, manager);
        if (!accountId)
          throw new NotFoundException(
            'This chatbot has no owner to pay for it.',
          );
        await manager.query(
          `INSERT INTO chatbot_budgets (account_id, chatbot_id) VALUES ($1, $2)`,
          [accountId, chatbotId],
        );
        budget = (await this.openBudget(chatbotId, manager))!;
      }
      // Locked for the change: settlement and reservations wait.
      const [locked] = await manager.query(
        `SELECT set_aside_micros, spent_micros, reserved_micros FROM chatbot_budgets WHERE id = $1 FOR UPDATE`,
        [budget.id],
      );
      const floor = n(locked.spent_micros) + n(locked.reserved_micros);
      const next = Math.max(target, floor);
      const delta = next - n(locked.set_aside_micros);
      if (delta > 0) {
        const moved = returned(
          await manager.query(
            `UPDATE billing_accounts SET set_aside_micros = set_aside_micros + $2, updated_at = now()
              WHERE id = $1 AND status = 'active'
                AND granted_micros - set_aside_micros - builder_spent_micros - reserved_micros >= $2
              RETURNING id`,
            [budget.accountId, delta],
          ),
        );
        if (!moved.length) {
          throw new ConflictException({
            errorCode: 'CREDITS_FREE_BALANCE_TOO_LOW',
            message:
              'Your free balance is too low for that budget. Contact Ally for more credits.', // COPY: needs approval
          });
        }
      } else if (delta < 0) {
        await manager.query(
          `UPDATE billing_accounts SET set_aside_micros = greatest(0, set_aside_micros + $2), updated_at = now() WHERE id = $1`,
          [budget.accountId, delta],
        );
      }
      await manager.query(
        `UPDATE chatbot_budgets SET set_aside_micros = $2,
                epoch = epoch + CASE WHEN $3 > 0 THEN 1 ELSE 0 END, updated_at = now()
          WHERE id = $1`,
        [budget.id, next, delta],
      );
      await this.audit?.record(
        {
          subjectType: 'chatbot_budget',
          subjectId: chatbotId,
          action: 'set',
          before: { setAsideMicros: n(locked.set_aside_micros) },
          after: { setAsideMicros: next },
          note: 'budget set',
          actorUserId: actor,
        },
        manager,
      );
      const free = await this.freeBalanceOf(budget.accountId, manager);
      return {
        setAsideMicros: next,
        clamped: next !== target,
        warning:
          free < CREDITS.FREE_BALANCE_RESERVE_MICROS
            ? `This leaves $${usd(free).toFixed(2)} for building and testing, under the $${usd(CREDITS.FREE_BALANCE_RESERVE_MICROS).toFixed(2)} we suggest keeping.` // COPY: needs approval
            : null,
      };
    });
    return result;
  }

  /**
   * Going live (TF1 S2): customer replies are paid only from a chatbot's budget, so an assistant
   * that goes live with none answers nobody. When it has no open budget, set aside the starting
   * budget (as the cutover does) from the free balance, or whatever is free if that's less. Never
   * touches a budget the owner set, even one at $0 on purpose; nothing happens with credits off.
   * Returns what is set aside afterwards and whether this added it.
   */
  async ensureStartingBudget(
    chatbotId: string,
    actor: number | null,
  ): Promise<{ setAsideUsd: number; added: boolean } | null> {
    if (!(await this.switches()).enforcement) return null;
    const existing = await this.openBudget(chatbotId);
    if (existing) return { setAsideUsd: usd(existing.setAside), added: false };
    const accountId = await this.builderPayer({ chatbotId });
    if (!accountId) return { setAsideUsd: 0, added: false };
    const amount = Math.min(
      CREDITS.STARTING_BUDGET_MICROS,
      await this.freeBalanceOf(accountId),
    );
    if (amount <= 0) return { setAsideUsd: 0, added: false };
    const set = await this.setBudget(chatbotId, usd(amount), actor);
    return { setAsideUsd: usd(set.setAsideMicros), added: true };
  }

  /** Add to a chatbot's budget from the free balance. */
  async topUpBudget(
    chatbotId: string,
    amountUsd: number,
    actor: number | null,
  ) {
    if (!(Number(amountUsd) > 0))
      throw new BadRequestException('Top up by more than $0.');
    const budget = await this.openBudget(chatbotId);
    return this.setBudget(
      chatbotId,
      usd(budget?.setAside ?? 0) + Number(amountUsd),
      actor,
    );
  }

  /**
   * Archiving a chatbot: its budget stops, and whatever it had not spent goes back to the free
   * balance. What is still held for a run in flight is kept until that run settles or expires.
   */
  async archiveBudget(chatbotId: string): Promise<{ returnedMicros: number }> {
    return this.dataSource.transaction(async (manager) => {
      const [row] = await manager.query(
        `SELECT id, account_id, set_aside_micros, spent_micros, reserved_micros FROM chatbot_budgets
          WHERE chatbot_id = $1 AND archived_at IS NULL FOR UPDATE`,
        [chatbotId],
      );
      if (!row) return { returnedMicros: 0 };
      const keep = n(row.spent_micros) + n(row.reserved_micros);
      const back = Math.max(0, n(row.set_aside_micros) - keep);
      await manager.query(
        `UPDATE chatbot_budgets SET archived_at = now(), set_aside_micros = $2, updated_at = now() WHERE id = $1`,
        [row.id, keep],
      );
      await this.recomputeAccountSetAside(manager, row.account_id);
      return { returnedMicros: back };
    });
  }

  /**
   * Move a chatbot's budget to another account (ownership transfer). The receiving account sets
   * aside what was unspent from its own free balance, or the move is refused (Ally can grant first,
   * or do it by hand). The old account gets its unspent part back.
   */
  async transferBudget(
    chatbotId: string,
    to: { userId?: number; accountId?: string },
    actor: number | null,
  ): Promise<{
    fromAccountId: string;
    toAccountId: string;
    movedMicros: number;
  }> {
    return this.dataSource.transaction(async (manager) => {
      const [row] = await manager.query(
        `SELECT id, account_id, set_aside_micros, spent_micros, reserved_micros FROM chatbot_budgets
          WHERE chatbot_id = $1 AND archived_at IS NULL FOR UPDATE`,
        [chatbotId],
      );
      if (!row)
        throw new NotFoundException('This chatbot has no budget to move.');
      const toAccountId =
        to.accountId ??
        (to.userId ? await this.accountFor(to.userId, manager) : null);
      if (!toAccountId)
        throw new BadRequestException('Name the receiving account or user.');
      if (toAccountId === row.account_id) {
        return { fromAccountId: row.account_id, toAccountId, movedMicros: 0 };
      }
      const keep = n(row.spent_micros) + n(row.reserved_micros);
      const unspent = Math.max(0, n(row.set_aside_micros) - keep);
      if (unspent > 0) {
        const moved = returned(
          await manager.query(
            `UPDATE billing_accounts SET set_aside_micros = set_aside_micros + $2, updated_at = now()
              WHERE id = $1 AND status = 'active'
                AND granted_micros - set_aside_micros - builder_spent_micros - reserved_micros >= $2
              RETURNING id`,
            [toAccountId, unspent],
          ),
        );
        if (!moved.length) {
          throw new ConflictException({
            errorCode: 'CREDITS_RECEIVER_FREE_BALANCE_TOO_LOW',
            message:
              "The receiving account's free balance is too low to take over this budget. Grant it credits first.",
          });
        }
      }
      await manager.query(
        `UPDATE chatbot_budgets SET archived_at = now(), set_aside_micros = $2, updated_at = now() WHERE id = $1`,
        [row.id, keep],
      );
      await this.recomputeAccountSetAside(manager, row.account_id);
      await manager.query(
        `INSERT INTO chatbot_budgets (account_id, chatbot_id, set_aside_micros, epoch) VALUES ($1, $2, $3, 1)`,
        [toAccountId, chatbotId, unspent],
      );
      await this.audit?.record(
        {
          subjectType: 'chatbot_budget',
          subjectId: chatbotId,
          action: 'transfer',
          before: { accountId: row.account_id },
          after: { accountId: toAccountId, movedMicros: unspent },
          note: 'budget moved between accounts',
          actorUserId: actor,
        },
        manager,
      );
      return {
        fromAccountId: row.account_id,
        toAccountId,
        movedMicros: unspent,
      };
    });
  }

  /**
   * Why this person cannot be removed from this chatbot yet, or null. The account paying for its
   * budget must hand it over first (Ledger edges: the creator cannot be removed until ownership and
   * budgets are transferred). For the member-removal code to call.
   */
  async removalBlockedReason(
    chatbotId: string,
    userId: number,
  ): Promise<string | null> {
    const [row] = await this.dataSource.query(
      `SELECT 1 FROM chatbot_budgets b JOIN billing_accounts a ON a.id = b.account_id
        WHERE b.chatbot_id = $1 AND b.archived_at IS NULL AND a.owner_user_id = $2`,
      [chatbotId, userId],
    );
    return row
      ? "This person's credits pay for this chatbot's budget. Move the budget to another owner first."
      : null;
  }

  private async recomputeAccountSetAside(
    manager: EntityManager,
    accountId: string,
  ): Promise<void> {
    await manager.query(
      `UPDATE billing_accounts a SET set_aside_micros =
         coalesce((SELECT sum(set_aside_micros) FROM chatbot_budgets b WHERE b.account_id = a.id), 0),
         updated_at = now()
        WHERE a.id = $1`,
      [accountId],
    );
  }

  // ── reading ─────────────────────────────────────────────────────────

  async freeBalanceOf(
    accountId: string,
    manager: EntityManager = this.dataSource.manager,
  ): Promise<number> {
    const [row] = await manager.query(
      `SELECT granted_micros - set_aside_micros - builder_spent_micros - reserved_micros AS free
         FROM billing_accounts WHERE id = $1`,
      [accountId],
    );
    return n(row?.free);
  }

  /** What is left in a chatbot's budget for customers; 0 with no budget. */
  async budgetRemaining(chatbotId: string): Promise<number> {
    const budget = await this.openBudget(chatbotId);
    return budget ? budget.setAside - budget.spent - budget.reserved : 0;
  }

  /**
   * Memory and summary after a reply run only while the budget still has room (the reply that
   * empties it does not trigger them). Never throws: an unreadable ledger means no.
   */
  async budgetHasRoom(chatbotId: string): Promise<boolean> {
    try {
      if (!(await this.switches()).enforcement) return true;
      return (await this.budgetRemaining(chatbotId)) > 0;
    } catch {
      return false;
    }
  }

  /** The builder's Credits page (`GET v1/me/credits`). Dollars, never micros. */
  /**
   * `forOwner` (FX2 M8): the builder's own view. Grants show only the customer-facing reason, if
   * Ally wrote one, and "Ally" as who gave them: never Ally's internal note or a staff name.
   */
  async creditsFor(userId: number, opts: { forOwner?: boolean } = {}) {
    const accountId = await this.findAccount(userId);
    if (!accountId) return this.emptyCredits();
    return this.accountView(accountId, opts);
  }

  private emptyCredits() {
    return {
      accountId: null as string | null,
      status: 'none' as string,
      grantedUsd: 0,
      usedUsd: 0,
      builderSpentUsd: 0,
      customerSpentUsd: 0,
      setAsideUsd: 0,
      reservedUsd: 0,
      freeBalanceUsd: 0,
      reserveUsd: usd(CREDITS.FREE_BALANCE_RESERVE_MICROS),
      budgets: [] as Array<Record<string, unknown>>,
      spendByTask: [] as Array<Record<string, unknown>>,
      spendByKind: [] as Array<Record<string, unknown>>,
      spendByChatbot: [] as Array<Record<string, unknown>>,
      spendByDay: [] as Array<Record<string, unknown>>,
      grants: [] as Array<Record<string, unknown>>,
    };
  }

  /** One account, as the builder and Ally staff see it. */
  async accountView(accountId: string, { forOwner = false } = {}) {
    const [account] = await this.dataSource.query(
      `SELECT * FROM billing_accounts WHERE id = $1`,
      [accountId],
    );
    if (!account) throw new NotFoundException('No such account.');
    const budgets: Array<Record<string, any>> = await this.dataSource.query(
      `SELECT b.id, b.chatbot_id, c.name, c.settings, b.set_aside_micros, b.spent_micros, b.reserved_micros, b.archived_at
         FROM chatbot_budgets b LEFT JOIN chatbots c ON c.id = b.chatbot_id
        WHERE b.account_id = $1 ORDER BY b.archived_at IS NULL DESC, b.created_at`,
      [accountId],
    );
    // CR4 (TEXTS-CR4 B3): how each open budget is shared.
    const sharing = new Map<
      string,
      { invitedCount: number; invitedPartUsd: number; poolUsd: number }
    >();
    for (const b of budgets.filter((row) => !row.archived_at)) {
      const view = await splitOf(
        this.dataSource.manager,
        {
          id: b.id,
          chatbotId: b.chatbot_id,
          setAside: n(b.set_aside_micros),
          spent: n(b.spent_micros),
        },
        splitSettingsOf(b.settings),
      ).catch(() => null);
      if (view) {
        sharing.set(b.id, {
          invitedCount: view.invitedCount,
          invitedPartUsd: usd(view.invitedPartMicros),
          poolUsd: usd(view.poolLimitMicros),
        });
      }
    }
    // Every charge this account paid: the builder's own work (Try it, checkups, likely questions,
    // setup, site reading; funding 'free') and its customers' turns (funding 'budget'). A draft's
    // work counts under the chatbot it builds once it has one.
    const spend = (group: string) =>
      this.dataSource.query(
        `SELECT ${group} AS key,
                coalesce(sum(coalesce(e."chargedMicros", e."costMicros")), 0) AS cost
           FROM usage_events e
           LEFT JOIN bot_drafts d ON d.id = e."draftId"
          WHERE e."payerAccountId" = $1 AND e."createdAt" >= now() - interval '90 days'
          GROUP BY 1 ORDER BY 1`,
        [accountId],
      ) as Promise<Array<{ key: string | null; cost: string }>>;
    const [byTask, byKind, byChatbot, byDay] = await Promise.all([
      spend(`coalesce(e.task, e.kind)`),
      spend(`e.kind`),
      spend(`coalesce(e."chatbotId", d.chatbot_id)::text`),
      spend(`to_char(e."createdAt", 'YYYY-MM-DD')`),
    ]);
    // Names for every chatbot spent on, with or without a budget (a builder testing before
    // setting one aside still sees which chatbot it was).
    const spentOn = byChatbot
      .map((r) => r.key)
      .filter((key): key is string => Boolean(key));
    const named: Array<{ id: string; name: string }> = spentOn.length
      ? await this.dataSource.query(
          `SELECT id::text AS id, name FROM chatbots WHERE id = ANY($1::uuid[])`,
          [spentOn],
        )
      : [];
    const names = new Map<string, string | null>([
      ...budgets.map((b) => [b.chatbot_id, b.name] as [string, string | null]),
      ...named.map((c) => [c.id, c.name] as [string, string | null]),
    ]);
    const grants: Array<Record<string, any>> = await this.dataSource.query(
      `SELECT g.id, g.amount_micros, g.kind, g.note, g.owner_note, g.created_at, g.granted_by, u.name AS granted_by_name
         FROM credit_grants g LEFT JOIN users u ON u.id = g.granted_by
        WHERE g.account_id = $1 ORDER BY g.created_at DESC`,
      [accountId],
    );
    const customerSpent = budgets.reduce(
      (sum, b) => sum + n(b.spent_micros),
      0,
    );
    const free =
      n(account.granted_micros) -
      n(account.set_aside_micros) -
      n(account.builder_spent_micros) -
      n(account.reserved_micros);
    return {
      accountId,
      ownerUserId: account.owner_user_id as number,
      status: account.status as string,
      grantedUsd: usd(account.granted_micros),
      usedUsd: usd(n(account.builder_spent_micros) + customerSpent),
      builderSpentUsd: usd(account.builder_spent_micros),
      customerSpentUsd: usd(customerSpent),
      setAsideUsd: usd(account.set_aside_micros),
      reservedUsd: usd(account.reserved_micros),
      freeBalanceUsd: usd(free),
      reserveUsd: usd(CREDITS.FREE_BALANCE_RESERVE_MICROS),
      budgets: budgets.map((b) => ({
        chatbotId: b.chatbot_id as string,
        name: (b.name as string) ?? null,
        setAsideUsd: usd(b.set_aside_micros),
        spentUsd: usd(b.spent_micros),
        remainingUsd: usd(
          Math.max(
            0,
            n(b.set_aside_micros) - n(b.spent_micros) - n(b.reserved_micros),
          ),
        ),
        archived: Boolean(b.archived_at),
        ...(sharing.has(b.id) ? { sharing: sharing.get(b.id) } : {}),
      })),
      spendByTask: byTask.map((r) => ({
        task: r.key ?? 'other',
        costUsd: usd(r.cost),
      })),
      // By usage kind (try_it, checkup, setup, customer_reply…): what the work was for.
      spendByKind: byKind.map((r) => ({
        kind: r.key ?? 'other',
        costUsd: usd(r.cost),
      })),
      spendByChatbot: byChatbot.map((r) => ({
        chatbotId: r.key,
        name: r.key ? (names.get(r.key) ?? null) : null,
        costUsd: usd(r.cost),
      })),
      spendByDay: byDay.map((r) => ({ day: r.key, costUsd: usd(r.cost) })),
      grants: grants.map((g) => ({
        id: g.id as string,
        kind: g.kind as string,
        amountUsd: usd(g.amount_micros),
        note: forOwner
          ? ((g.owner_note as string | null) ?? null)
          : (g.note as string),
        ...(forOwner ? {} : { ownerNote: (g.owner_note as string) ?? null }),
        at: g.created_at as Date,
        grantedBy: forOwner ? 'Ally' : ((g.granted_by_name as string) ?? null),
      })),
    };
  }

  /**
   * FX2 D4 (decided 3 Dec): a chatbot's budget for its owners who aren't its creator, with no
   * amounts. Running low: under 20% of what is set aside is left.
   */
  async budgetStatus(
    chatbotId: string,
  ): Promise<'enough' | 'running_low' | 'used_up'> {
    const budget = await this.openBudget(chatbotId);
    if (!budget) return 'used_up';
    return budgetStatusOf(budget.setAside, budget.spent, budget.reserved);
  }

  /** A chatbot's budget panel (its creator's view). */
  async budgetView(chatbotId: string) {
    const budget = await this.openBudget(chatbotId);
    const free = budget ? await this.freeBalanceOf(budget.accountId) : null;
    return {
      chatbotId,
      hasBudget: Boolean(budget),
      setAsideUsd: usd(budget?.setAside ?? 0),
      spentUsd: usd(budget?.spent ?? 0),
      reservedUsd: usd(budget?.reserved ?? 0),
      remainingUsd: usd(
        budget
          ? Math.max(0, budget.setAside - budget.spent - budget.reserved)
          : 0,
      ),
      freeBalanceUsd: free === null ? null : usd(free),
      reserveUsd: usd(CREDITS.FREE_BALANCE_RESERVE_MICROS),
      sharing: await this.sharingView(chatbotId),
    };
  }

  /**
   * CR4: Budget and sharing, for the creator. Dollars for the totals and the share; people by name
   * with a percentage only (TEXTS-CR4 B14).
   */
  async sharingView(chatbotId: string) {
    const budget = await this.openBudget(chatbotId);
    const [bot] = await this.dataSource.query(
      `SELECT settings FROM chatbots WHERE id = $1`,
      [chatbotId],
    );
    const settings = splitSettingsOf(bot?.settings);
    const view = await splitOf(
      this.dataSource.manager,
      {
        id: budget?.id ?? '00000000-0000-0000-0000-000000000000',
        chatbotId,
        setAside: budget?.setAside ?? 0,
        spent: budget?.spent ?? 0,
      },
      settings,
    );
    const people = view.people
      .map((p) => {
        const used = view.used.get(p.bucket) ?? 0;
        const limit = view.limits.get(p.bucket) ?? 0;
        return {
          name: p.label ?? '',
          used,
          pctUsed:
            limit > 0
              ? Math.min(100, Math.round((used / limit) * 1000) / 10)
              : used > 0
                ? 100
                : 0,
          usedUp: used > 0 && used >= limit,
        };
      })
      .filter((p) => p.used > 0)
      .sort((a, b) => b.pctUsed - a.pctUsed)
      .map((p) => ({ name: p.name, pctUsed: p.pctUsed, usedUp: p.usedUp }));
    let removedSpent = false;
    if (budget) {
      const takingPart = [POOL_BUCKET, ...view.people.map((p) => p.bucket)];
      const [row] = await this.dataSource.query(
        `SELECT 1 FROM budget_split_spend WHERE budget_id = $1 AND spent_micros > 0
            AND NOT (bucket = ANY($2::text[])) LIMIT 1`,
        [budget.id, takingPart],
      );
      removedSpent = Boolean(row);
    }
    return {
      poolPercent: view.poolPercent,
      poolPercentSet: view.poolPercentSet,
      defaultReason: view.reason,
      locked: view.locked,
      visitorCapUsd:
        settings.visitorCapMicros === null ||
        settings.visitorCapMicros === undefined
          ? null
          : usd(settings.visitorCapMicros),
      visitorCapPeriod: (settings.visitorCapPeriod ?? 'day') as 'day' | 'month',
      invitedCount: view.invitedCount,
      shareUsd: usd(view.equalShareMicros),
      invitedPartUsd: usd(view.invitedPartMicros),
      poolUsd: usd(view.poolLimitMicros),
      poolUsedUsd: usd(view.poolUsedMicros),
      totalUsedUsd: usd(budget?.spent ?? 0),
      setAsideUsd: usd(budget?.setAside ?? 0),
      people,
      removedSpent,
    };
  }

  /**
   * CR4: the pool % and the per-visitor cap (`settings.creditSplit`). Null pool % means the
   * default. The creator-only check is the controller's.
   */
  async setSharing(
    chatbotId: string,
    input: {
      poolPercent?: number | null;
      visitorCapUsd?: number | null;
      visitorCapPeriod?: 'day' | 'month' | null;
    },
    actor: number | null,
  ) {
    const invalidPool = 'Enter a percentage from 0 to 100.';
    const invalidCap = 'Enter $0 or more, or leave it empty for no limit.';
    const empty = (v: unknown) => v === null || v === undefined || v === '';
    let poolPercent: number | null = null;
    if (!empty(input.poolPercent)) {
      const v = Number(input.poolPercent);
      if (!Number.isFinite(v) || v < 0 || v > 100)
        throw new BadRequestException(invalidPool);
      poolPercent = Math.round(v * 100) / 100;
    }
    let visitorCapMicros: number | null = null;
    if (!empty(input.visitorCapUsd)) {
      const v = Number(input.visitorCapUsd);
      if (!Number.isFinite(v) || v < 0)
        throw new BadRequestException(invalidCap);
      visitorCapMicros = usdToMicros(v);
    }
    const period = input.visitorCapPeriod ?? 'day';
    if (period !== 'day' && period !== 'month')
      throw new BadRequestException(invalidCap);
    const next: CreditSplitSettings = {
      poolPercent,
      visitorCapMicros,
      visitorCapPeriod: period,
    };
    await this.dataSource.transaction(async (manager) => {
      const [before] = await manager.query(
        `SELECT settings->'creditSplit' AS split FROM chatbots WHERE id = $1 FOR UPDATE`,
        [chatbotId],
      );
      await manager.query(
        `UPDATE chatbots SET settings = coalesce(settings, '{}'::jsonb) || jsonb_build_object('creditSplit', $2::jsonb)
          WHERE id = $1`,
        [chatbotId, JSON.stringify(next)],
      );
      await this.audit?.record(
        {
          subjectType: 'chatbot_budget',
          subjectId: chatbotId,
          action: 'sharing',
          before: (before?.split ?? {}) as Record<string, unknown>,
          after: next as Record<string, unknown>,
          note: 'pool and per-visitor cap set',
          actorUserId: actor,
        },
        manager,
      );
    });
    return this.sharingView(chatbotId);
  }

  /**
   * CR4: an invited person's own share, for the chat page (TEXTS-CR4 C5–C7). Null for anyone
   * without one (visitors, the team, an assistant with no budget). A percentage, never dollars.
   */
  async shareFor(
    chatbotId: string,
    sender: { email?: string | null; phone?: string | null },
  ): Promise<{ pctLeft: number; usedUp: boolean } | null> {
    const split = await this.splitView(chatbotId);
    if (!split) return null;
    const keys = [
      ...(sender.phone
        ? [['phone', normalisePhone(sender.phone)] as const]
        : []),
      ...(sender.email
        ? [['email', normaliseEmail(sender.email)] as const]
        : []),
    ].filter(([, v]) => Boolean(v));
    const bucket = split.view.people.find((p) =>
      keys.some(([kind, value]) => p.bucket === `key:${kind}:${value}`),
    )?.bucket;
    let personBucket = bucket ?? null;
    if (!personBucket) {
      for (const [kind, value] of keys) {
        const [row] = await this.dataSource.query(
          `SELECT end_person_id FROM end_person_identities WHERE chatbot_id = $1 AND kind = $2 AND value = $3`,
          [chatbotId, kind, value],
        );
        if (row && split.view.limits.has(row.end_person_id)) {
          personBucket = row.end_person_id;
          break;
        }
      }
    }
    if (!personBucket) return null;
    const limit = split.view.limits.get(personBucket) ?? 0;
    const used = split.view.used.get(personBucket) ?? 0;
    if (!(limit > 0) || used >= limit) return { pctLeft: 0, usedUp: true };
    const pct = Math.floor(((limit - used) / limit) * 10_000) / 100;
    return { pctLeft: pct, usedUp: false };
  }

  /**
   * CR4: an invited person reached their share. Marked once per person per budget epoch (a top-up
   * re-arms it); `CreditWarningService` sends the creator one email a day per assistant with the
   * names marked since its last one (TEXTS-CR4 E2).
   */
  async noteShareUsedUp(chatbotId: string, endPersonId: string): Promise<void> {
    const budget = await this.openBudget(chatbotId);
    if (!budget) return;
    await this.dataSource.query(
      `INSERT INTO credit_warnings (subject_type, subject_id, epoch, percent)
       VALUES ('share', $1, $2, 100) ON CONFLICT DO NOTHING`,
      [endPersonId, budget.epoch],
    );
  }

  /** Users who have created an assistant, or custom logins with Chatbots on (FX2 D2's payers): an organisation-limited Ally admin. Unrestricted Ally staff are not payers. */
  async isCreator(userId: number): Promise<boolean> {
    const [row] = await this.dataSource.query(
      `SELECT EXISTS (SELECT 1 FROM chatbots WHERE created_by = $1)
           OR EXISTS (SELECT 1 FROM user_groups ug JOIN groups g ON g.id = ug."groupId"
                       JOIN admin_feature_toggles t ON t."userId" = ug."userId"
                      WHERE ug."userId" = $1
                        AND g.name = 'PLATFORM_ADMIN'
                        AND EXISTS (
                              SELECT 1 FROM admin_tenants a
                               WHERE a."userId" = ug."userId" AND a."deletedAt" IS NULL)
                        AND t."featureKey" = 'whatsapp_bot' AND t.enabled) AS creator`,
      [userId],
    );
    return Boolean(row?.creator);
  }

  /** Ally admin: every account with its balance. */
  async listAccounts() {
    const rows: Array<Record<string, any>> = await this.dataSource.query(
      `SELECT a.*, u.name, u.email FROM billing_accounts a LEFT JOIN users u ON u.id = a.owner_user_id
        ORDER BY a.created_at DESC LIMIT 1000`,
    );
    return rows.map((a) => ({
      accountId: a.id as string,
      ownerUserId: a.owner_user_id as number,
      name: (a.name as string) ?? null,
      email: (a.email as string) ?? null,
      status: a.status as string,
      grantedUsd: usd(a.granted_micros),
      setAsideUsd: usd(a.set_aside_micros),
      builderSpentUsd: usd(a.builder_spent_micros),
      freeBalanceUsd: usd(
        n(a.granted_micros) -
          n(a.set_aside_micros) -
          n(a.builder_spent_micros) -
          n(a.reserved_micros),
      ),
    }));
  }

  // ── the nightly rebuild ─────────────────────────────────────────────

  /**
   * Set every counter from its rows: grants, budgets, settled usage and open reservations, and
   * the person-period spend of the last 40 days in each chatbot's zone. Usage priced after it was
   * recorded (a model added later) replaces its fallback charge here.
   */
  /**
   * FX2 M6 (TF3): every stored counter that differs from what its rows add up to, BEFORE the
   * rebuild overwrites it. Exact (to the thousandth of a micro).
   */
  async ledgerDrift(
    manager: EntityManager = this.dataSource.manager,
  ): Promise<LedgerDrift[]> {
    const accounts: Array<Record<string, unknown>> = await manager.query(`
      WITH computed AS (
        SELECT a.id, a.owner_user_id,
          a.granted_micros AS granted, coalesce((SELECT sum(amount_micros) FROM credit_grants g WHERE g.account_id = a.id), 0) AS granted_c,
          a.set_aside_micros AS set_aside, coalesce((SELECT sum(set_aside_micros) FROM chatbot_budgets b WHERE b.account_id = a.id), 0) AS set_aside_c,
          a.builder_spent_micros AS spent, coalesce((SELECT sum(coalesce(e."chargedMicros", e."costMicros")) FROM usage_events e
                                                     WHERE e."payerAccountId" = a.id AND e.funding = 'free'), 0) AS spent_c,
          a.reserved_micros AS reserved, coalesce((SELECT sum(greatest(0, r.reserved_micros - r.consumed_micros)) FROM credit_reservations r
                                                    WHERE r.account_id = a.id AND r.funding = 'free' AND r.state = 'reserved'), 0) AS reserved_c
        FROM billing_accounts a)
      SELECT * FROM computed
       WHERE granted <> granted_c OR set_aside <> set_aside_c OR spent <> spent_c OR reserved <> reserved_c`);
    const budgets: Array<Record<string, unknown>> = await manager.query(`
      WITH computed AS (
        SELECT b.id, b.chatbot_id, b.account_id,
          b.spent_micros AS spent, coalesce((SELECT sum(coalesce(e."chargedMicros", e."costMicros")) FROM usage_events e
                                             WHERE e."chatbotId" = b.chatbot_id AND e."payerAccountId" = b.account_id
                                               AND e.funding = 'budget' AND e."recordedAt" >= b.created_at), 0) AS spent_c,
          b.reserved_micros AS reserved, coalesce((SELECT sum(greatest(0, r.reserved_micros - r.consumed_micros)) FROM credit_reservations r
                                                    WHERE r.chatbot_id = b.chatbot_id AND r.account_id = b.account_id
                                                      AND r.funding = 'budget' AND r.state = 'reserved'), 0) AS reserved_c
        FROM chatbot_budgets b WHERE b.archived_at IS NULL)
      SELECT * FROM computed WHERE spent <> spent_c OR reserved <> reserved_c`);
    const out: LedgerDrift[] = [];
    for (const a of accounts) {
      for (const [field, stored, rows] of [
        ['granted', a.granted, a.granted_c],
        ['set_aside', a.set_aside, a.set_aside_c],
        ['builder_spent', a.spent, a.spent_c],
        ['reserved', a.reserved, a.reserved_c],
      ] as const) {
        if (n(stored) !== n(rows)) {
          out.push({
            subject: 'account',
            id: String(a.id),
            ownerUserId: Number(a.owner_user_id),
            field,
            storedMicros: n(stored),
            fromRowsMicros: n(rows),
          });
        }
      }
    }
    for (const b of budgets) {
      for (const [field, stored, rows] of [
        ['spent', b.spent, b.spent_c],
        ['reserved', b.reserved, b.reserved_c],
      ] as const) {
        if (n(stored) !== n(rows)) {
          out.push({
            subject: 'budget',
            id: String(b.id),
            chatbotId: String(b.chatbot_id),
            field,
            storedMicros: n(stored),
            fromRowsMicros: n(rows),
          });
        }
      }
    }
    const splits: Array<Record<string, unknown>> = await manager.query(
      `SELECT * FROM (${SPLIT_COMPUTED}) x WHERE spent <> spent_c OR reserved <> reserved_c`,
    );
    for (const sp of splits) {
      for (const [field, stored, rows] of [
        ['spent', sp.spent, sp.spent_c],
        ['reserved', sp.reserved, sp.reserved_c],
      ] as const) {
        if (n(stored) !== n(rows)) {
          out.push({
            subject: 'split',
            id: `${String(sp.budget_id)}/${String(sp.bucket)}`,
            chatbotId: String(sp.chatbot_id),
            field,
            storedMicros: n(stored),
            fromRowsMicros: n(rows),
          });
        }
      }
    }
    // MESH2: the cap counters. Checked only with the wallet on (off, nothing keeps them; the
    // nightly rebuild still sets them, so turning the wallet on starts from true numbers).
    if (walletEnabled()) {
      const caps: Array<Record<string, unknown>> = await manager.query(
        `SELECT * FROM (${CAP_COMPUTED}) x WHERE spent <> spent_c OR reserved <> reserved_c`,
      );
      for (const cap of caps) {
        for (const [field, stored, rows] of [
          ['spent', cap.spent, cap.spent_c],
          ['reserved', cap.reserved, cap.reserved_c],
        ] as const) {
          if (n(stored) !== n(rows)) {
            out.push({
              subject: 'cap',
              id: `${String(cap.subject_type)}/${String(cap.subject_id)}/${String(cap.period_kind)}/${String(cap.period_start instanceof Date ? cap.period_start.toISOString().slice(0, 10) : cap.period_start)}`,
              ...(cap.chatbot_id ? { chatbotId: String(cap.chatbot_id) } : {}),
              field,
              storedMicros: n(stored),
              fromRowsMicros: n(rows),
            });
          }
        }
      }
    }
    return out;
  }

  /**
   * The nightly rebuild. FX2 M6 (TF3): every difference is found FIRST, logged and written to the
   * billing audit (before and after), and Ally is alerted (`LEDGER_DRIFT_EVENT` → a cost alert:
   * the Costs banner, email and Slack). Before, a broken balance was overwritten silently.
   */
  async rebuild(): Promise<LedgerDrift[]> {
    const drift = await this.dataSource.transaction(async (manager) => {
      const found = await this.ledgerDrift(manager);
      for (const d of found) {
        this.logger.error(
          `ledger_drift ${d.subject}=${d.id} field=${d.field} stored=${d.storedMicros} from_rows=${d.fromRowsMicros}`,
        );
        await this.audit?.record(
          {
            subjectType: 'credits',
            subjectId: d.id,
            action: 'rebuild_correction',
            before: { [d.field]: d.storedMicros, subject: d.subject },
            after: { [d.field]: d.fromRowsMicros, subject: d.subject },
            note: 'Nightly rebuild: the stored balance differed from its records and was corrected.',
            actorUserId: null,
          },
          manager,
        );
      }
      await this.rebuildCounters(manager);
      return found;
    });
    if (drift.length) {
      this.events?.emit(LEDGER_DRIFT_EVENT, { drift });
    }
    return drift;
  }

  private async rebuildCounters(manager: EntityManager): Promise<void> {
    await manager.query(`
      UPDATE billing_accounts a SET
        granted_micros = coalesce((SELECT sum(amount_micros) FROM credit_grants g WHERE g.account_id = a.id), 0),
        set_aside_micros = coalesce((SELECT sum(set_aside_micros) FROM chatbot_budgets b WHERE b.account_id = a.id), 0),
        builder_spent_micros = coalesce((SELECT sum(coalesce(e."chargedMicros", e."costMicros")) FROM usage_events e
                                          WHERE e."payerAccountId" = a.id AND e.funding = 'free'), 0),
        reserved_micros = coalesce((SELECT sum(greatest(0, r.reserved_micros - r.consumed_micros)) FROM credit_reservations r
                                     WHERE r.account_id = a.id AND r.funding = 'free' AND r.state = 'reserved'), 0),
        updated_at = now()`);
    await manager.query(`
      UPDATE chatbot_budgets b SET
        spent_micros = coalesce((SELECT sum(coalesce(e."chargedMicros", e."costMicros")) FROM usage_events e
                                  WHERE e."chatbotId" = b.chatbot_id AND e."payerAccountId" = b.account_id
                                    AND e.funding = 'budget' AND e."recordedAt" >= b.created_at), 0),
        reserved_micros = coalesce((SELECT sum(greatest(0, r.reserved_micros - r.consumed_micros)) FROM credit_reservations r
                                     WHERE r.chatbot_id = b.chatbot_id AND r.account_id = b.account_id
                                       AND r.funding = 'budget' AND r.state = 'reserved'), 0),
        updated_at = now()
      WHERE b.archived_at IS NULL`);
    await manager.query(
      `INSERT INTO budget_split_spend (budget_id, bucket, chatbot_id, spent_micros, reserved_micros)
       SELECT budget_id, bucket, chatbot_id, spent_c, reserved_c FROM (${SPLIT_COMPUTED}) x
        WHERE spent <> spent_c OR reserved <> reserved_c
       ON CONFLICT (budget_id, bucket) DO UPDATE SET
         spent_micros = EXCLUDED.spent_micros, reserved_micros = EXCLUDED.reserved_micros, updated_at = now()`,
    );
    for (const [kind, trunc] of [
      ['day', 'day'],
      ['week', 'week'],
      ['month', 'month'],
    ] as const) {
      await manager.query(
        `INSERT INTO end_person_spend (end_person_id, period_kind, period_start, chatbot_id, spent_micros)
         SELECT e."endPersonId", $1,
                date_trunc('${trunc}', (e."createdAt" AT TIME ZONE 'UTC') AT TIME ZONE coalesce(c.settings->>'timeZone', 'Asia/Kolkata'))::date,
                e."chatbotId", sum(coalesce(e."chargedMicros", e."costMicros"))
           FROM usage_events e JOIN chatbots c ON c.id = e."chatbotId"
          WHERE e."endPersonId" IS NOT NULL AND e."createdAt" >= now() - interval '40 days'
          GROUP BY 1, 3, 4
         ON CONFLICT (end_person_id, period_kind, period_start)
           DO UPDATE SET spent_micros = EXCLUDED.spent_micros, updated_at = now()`,
        [kind],
      );
    }
    // MESH2: the cap counters, from their events and live reservations.
    await manager.query(
      `INSERT INTO cap_spend (subject_type, subject_id, period_kind, period_start, chatbot_id, spent_micros, reserved_micros)
       SELECT subject_type, subject_id, period_kind, period_start, chatbot_id, spent_c, reserved_c
         FROM (${CAP_COMPUTED}) x
        WHERE spent <> spent_c OR reserved <> reserved_c
       ON CONFLICT (subject_type, subject_id, period_kind, period_start) DO UPDATE SET
         spent_micros = EXCLUDED.spent_micros, reserved_micros = EXCLUDED.reserved_micros, updated_at = now()`,
    );
  }
}

/** CR4: each open budget's split rows against what the events and live reservations add up to. */
const SPLIT_COMPUTED = `
  WITH open_budgets AS (SELECT id, chatbot_id, account_id, created_at FROM chatbot_budgets WHERE archived_at IS NULL),
  ev AS (
    SELECT b.id AS budget_id, b.chatbot_id, e."splitBucket" AS bucket, sum(coalesce(e."chargedMicros", e."costMicros")) AS spent
      FROM open_budgets b JOIN usage_events e
        ON e."chatbotId" = b.chatbot_id AND e."payerAccountId" = b.account_id AND e.funding = 'budget'
       AND e."recordedAt" >= b.created_at AND e."splitBucket" IS NOT NULL
     GROUP BY 1, 2, 3),
  rs AS (
    SELECT b.id AS budget_id, b.chatbot_id, p->>'start' AS bucket, sum(greatest(0, r.reserved_micros - r.consumed_micros)) AS reserved
      FROM credit_reservations r CROSS JOIN LATERAL jsonb_array_elements(r.periods) p
      JOIN open_budgets b ON b.id::text = p->>'budgetId'
     WHERE r.state = 'reserved' AND p->>'kind' = 'split'
     GROUP BY 1, 2, 3),
  keys AS (
    SELECT s.budget_id, s.chatbot_id, s.bucket FROM budget_split_spend s JOIN open_budgets b ON b.id = s.budget_id
    UNION SELECT budget_id, chatbot_id, bucket FROM ev
    UNION SELECT budget_id, chatbot_id, bucket FROM rs)
  SELECT k.budget_id, k.chatbot_id, k.bucket,
         coalesce(s.spent_micros, 0) AS spent, coalesce(ev.spent, 0) AS spent_c,
         coalesce(s.reserved_micros, 0) AS reserved, coalesce(rs.reserved, 0) AS reserved_c
    FROM keys k
    LEFT JOIN budget_split_spend s ON s.budget_id = k.budget_id AND s.bucket = k.bucket
    LEFT JOIN ev ON ev.budget_id = k.budget_id AND ev.bucket = k.bucket
    LEFT JOIN rs ON rs.budget_id = k.budget_id AND rs.bucket = k.bucket`;

/**
 * `ASSISTANT_CREDITS_BLOCK_ON_FEED_OFF`: `true`/`false` when set; otherwise on in production only.
 */
export function blockOnFeedOff(env: NodeJS.ProcessEnv = process.env): boolean {
  const raw = (env.ASSISTANT_CREDITS_BLOCK_ON_FEED_OFF ?? '')
    .trim()
    .toLowerCase();
  if (raw === 'true' || raw === '1') return true;
  if (raw === 'false' || raw === '0') return false;
  return env.NODE_ENV === 'production';
}

function returned(result: unknown): unknown[] {
  // `manager.query` on an UPDATE … RETURNING gives [rows, count] on postgres.
  if (
    Array.isArray(result) &&
    result.length === 2 &&
    Array.isArray(result[0])
  ) {
    return result[0];
  }
  return Array.isArray(result) ? result : [];
}

/** FX2 D4: Enough / Running low (under 20% of what is set aside left) / Used up. */
export const BUDGET_LOW_FRACTION = 0.2;

export function budgetStatusOf(
  setAside: number,
  spent: number,
  reserved = 0,
): 'enough' | 'running_low' | 'used_up' {
  const left = setAside - spent - reserved;
  if (setAside <= 0 || left <= 0) return 'used_up';
  return left < setAside * BUDGET_LOW_FRACTION ? 'running_low' : 'enough';
}

/** FX2 M6: a stored ledger counter that differs from what its rows add up to. */
export interface LedgerDrift {
  subject: 'account' | 'budget' | 'split' | 'cap';
  /** For `split` (CR4): `<budget id>/<bucket>`. For `cap` (MESH2): `<subject>/<id>/<period>/<start>`. */
  id: string;
  ownerUserId?: number;
  chatbotId?: string;
  field: string;
  storedMicros: number;
  fromRowsMicros: number;
}

/** FX2 M6: emitted after a rebuild that corrected anything. */
export const LEDGER_DRIFT_EVENT = 'billing.ledger.drift';
