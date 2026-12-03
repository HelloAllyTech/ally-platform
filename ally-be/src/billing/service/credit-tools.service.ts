import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  OnModuleInit,
} from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';
import { LoggerService } from 'src/logger/logger.service';
import { scheduledTaskRegistry } from 'src/scheduler/registry/scheduled-task.registry';
import { microsToUsd, usdToMicros } from '../util/pricing.util';
import { firstRenewalFrom, nextRenewalAfter } from '../util/renewal-dates';
import { BillingAuditService } from './billing-audit.service';
import { LedgerService } from './ledger.service';
import { CREDIT_TOOLS_COPY } from '../constants/credit-tools.copy';

const n = (v: unknown): number => Number(v ?? 0) || 0;
const today = (now = new Date()) => now.toISOString().slice(0, 10);

/**
 * A Postgres `date` as `YYYY-MM-DD`. node-postgres turns a date into a Date at LOCAL midnight, so
 * its local parts are the date; a string is already the date.
 */
const dateOf = (v: unknown): string => {
  if (v instanceof Date) {
    const pad = (x: number) => String(x).padStart(2, '0');
    return `${v.getFullYear()}-${pad(v.getMonth() + 1)}-${pad(v.getDate())}`;
  }
  return String(v).slice(0, 10);
};

/** Usable amounts: a positive number of dollars, at most a billion (the column holds more). */
const MAX_USD = 1_000_000_000;
function dollars(raw: unknown, label: string): number {
  const usd = Number(raw);
  if (!Number.isFinite(usd) || usd <= 0) {
    throw new BadRequestException(`${label}: give an amount above $0.`);
  }
  if (usd > MAX_USD) {
    throw new BadRequestException(
      `${label}: that is more than Ally can grant.`,
    );
  }
  return usdToMicros(usd);
}

/**
 * FX2 D3 (Stop 3, approved 3 Dec): Ally admins' credit tools beside grant and adjustment.
 * - Reverse a grant: takes back the unused part of ONE grant (never more than the free balance),
 *   as a `reversal` row pointing at it.
 * - Suspend and resume an account: every spend stops (`LedgerService.reserve` refuses a suspended
 *   account); the crisis check still runs on every turn (FX2 M2).
 * - Monthly renewal: tops the FREE balance back up to an amount on the same day each month, as a
 *   `renewal` grant of the difference; once per account per month; can be stopped.
 * Every change needs a note, is in the billing audit with who and when, and locks the account row.
 */
@Injectable()
export class CreditToolsService implements OnModuleInit {
  private readonly logger = LoggerService.getInstance(CreditToolsService.name);

  constructor(
    private readonly dataSource: DataSource,
    private readonly ledger: LedgerService,
    private readonly audit: BillingAuditService,
  ) {}

  onModuleInit(): void {
    scheduledTaskRegistry.register('hourly', 'credits-monthly-renewals', () =>
      this.runDueRenewals().then(() => undefined),
    );
  }

  private async lockAccount(m: EntityManager, accountId: string) {
    const [account] = await m.query(
      `SELECT * FROM billing_accounts WHERE id = $1 FOR UPDATE`,
      [accountId],
    );
    if (!account) throw new NotFoundException('No such account.');
    return account as Record<string, unknown>;
  }

  private free(account: Record<string, unknown>): number {
    return (
      n(account.granted_micros) -
      n(account.set_aside_micros) -
      n(account.builder_spent_micros) -
      n(account.reserved_micros)
    );
  }

  // ── reverse a grant ────────────────────────────────────────────────

  /**
   * What reversing this grant would take back now: what is left of it (its amount less earlier
   * reversals), capped at the free balance. Zero means there is nothing to reverse.
   */
  async reversible(
    grantId: string,
    m: EntityManager = this.dataSource.manager,
  ) {
    const [grant] = await m.query(
      `SELECT g.*, coalesce((SELECT -sum(r.amount_micros) FROM credit_grants r WHERE r.reverses_grant_id = g.id), 0) AS reversed
         FROM credit_grants g WHERE g.id = $1`,
      [grantId],
    );
    if (!grant) throw new NotFoundException('No such grant.');
    if (!['grant', 'renewal'].includes(grant.kind)) {
      throw new BadRequestException(CREDIT_TOOLS_COPY.onlyGrants);
    }
    const left = Math.max(0, n(grant.amount_micros) - n(grant.reversed));
    const [account] = await m.query(
      `SELECT granted_micros - set_aside_micros - builder_spent_micros - reserved_micros AS free
         FROM billing_accounts WHERE id = $1`,
      [grant.account_id],
    );
    const free = Math.max(0, n(account?.free));
    return {
      grant,
      leftMicros: left,
      freeMicros: free,
      reversibleMicros: Math.min(left, free),
    };
  }

  async reverseGrant(
    grantId: string,
    input: { note: string; ownerNote?: string | null },
    actor: number | null,
  ) {
    const note = BillingAuditService.requireNote(input.note);
    const result = await this.dataSource.transaction(async (m) => {
      const [{ account_id: accountId }] = await m
        .query(`SELECT account_id FROM credit_grants WHERE id = $1`, [grantId])
        .then((rows: unknown[]) => {
          if (!rows.length) throw new NotFoundException('No such grant.');
          return rows as Array<{ account_id: string }>;
        });
      await this.lockAccount(m, accountId);
      const { reversibleMicros, leftMicros } = await this.reversible(
        grantId,
        m,
      );
      if (reversibleMicros <= 0) {
        throw new ConflictException(
          leftMicros <= 0
            ? CREDIT_TOOLS_COPY.alreadyReversed
            : CREDIT_TOOLS_COPY.nothingUnused,
        );
      }
      await m.query(
        `UPDATE billing_accounts SET granted_micros = granted_micros - $2, updated_at = now() WHERE id = $1`,
        [accountId, reversibleMicros],
      );
      const [row] = await m.query(
        `INSERT INTO credit_grants (account_id, amount_micros, kind, note, owner_note, granted_by, reverses_grant_id)
         VALUES ($1, $2, 'reversal', $3, $4, $5, $6) RETURNING id`,
        [
          accountId,
          -reversibleMicros,
          note,
          input.ownerNote?.trim() || null,
          actor,
          grantId,
        ],
      );
      await this.audit.record(
        {
          subjectType: 'credits',
          subjectId: accountId,
          action: 'reverse',
          before: { grantId },
          after: { reversalId: row.id, amountMicros: -reversibleMicros },
          note,
          actorUserId: actor,
        },
        m,
      );
      return { accountId, reversedUsd: microsToUsd(reversibleMicros) };
    });
    return {
      ...result,
      account: await this.ledger.accountView(result.accountId),
    };
  }

  // ── suspend and resume ─────────────────────────────────────────────

  async suspend(accountId: string, noteRaw: string, actor: number | null) {
    const note = BillingAuditService.requireNote(noteRaw);
    await this.dataSource.transaction(async (m) => {
      const account = await this.lockAccount(m, accountId);
      if (account.status === 'suspended') {
        throw new ConflictException(CREDIT_TOOLS_COPY.alreadySuspended);
      }
      await m.query(
        `UPDATE billing_accounts SET status = 'suspended', suspended_at = now(), suspended_by = $2,
                suspend_note = $3, updated_at = now() WHERE id = $1`,
        [accountId, actor, note],
      );
      await this.audit.record(
        {
          subjectType: 'credits',
          subjectId: accountId,
          action: 'suspend',
          before: { status: account.status },
          after: { status: 'suspended' },
          note,
          actorUserId: actor,
        },
        m,
      );
    });
    this.ledger.invalidate();
    return this.ledger.accountView(accountId);
  }

  async resume(accountId: string, noteRaw: string, actor: number | null) {
    const note = BillingAuditService.requireNote(noteRaw);
    await this.dataSource.transaction(async (m) => {
      const account = await this.lockAccount(m, accountId);
      if (account.status !== 'suspended') {
        throw new ConflictException(CREDIT_TOOLS_COPY.notSuspended);
      }
      await m.query(
        `UPDATE billing_accounts SET status = 'active', suspended_at = NULL, suspended_by = NULL,
                suspend_note = NULL, updated_at = now() WHERE id = $1`,
        [accountId],
      );
      await this.audit.record(
        {
          subjectType: 'credits',
          subjectId: accountId,
          action: 'resume',
          before: { status: 'suspended', note: account.suspend_note },
          after: { status: 'active' },
          note,
          actorUserId: actor,
        },
        m,
      );
    });
    this.ledger.invalidate();
    // Work paused for want of money may run again.
    setImmediate(
      () => void this.ledger.resumeAllPaused().catch(() => undefined),
    );
    return this.ledger.accountView(accountId);
  }

  // ── monthly renewal ────────────────────────────────────────────────

  async renewalOf(accountId: string) {
    const [row] = await this.dataSource.query(
      `SELECT * FROM credit_renewals WHERE account_id = $1`,
      [accountId],
    );
    return row ? toRenewalView(row) : null;
  }

  async setRenewal(
    accountId: string,
    input: { topUpToUsd: number; dayOfMonth: number; note: string },
    actor: number | null,
    now = new Date(),
  ) {
    const note = BillingAuditService.requireNote(input.note);
    const amount = dollars(input.topUpToUsd, 'Top up to');
    const day = Number(input.dayOfMonth);
    if (!Number.isInteger(day) || day < 1 || day > 31) {
      throw new BadRequestException(CREDIT_TOOLS_COPY.dayOfMonth);
    }
    const next = firstRenewalFrom(day, now);
    await this.dataSource.transaction(async (m) => {
      await this.lockAccount(m, accountId);
      const [before] = await m.query(
        `SELECT * FROM credit_renewals WHERE account_id = $1`,
        [accountId],
      );
      await m.query(
        `INSERT INTO credit_renewals (account_id, top_up_to_micros, day_of_month, next_run_on, active, note, created_by)
         VALUES ($1, $2, $3, $4, true, $5, $6)
         ON CONFLICT (account_id) DO UPDATE SET top_up_to_micros = EXCLUDED.top_up_to_micros,
           day_of_month = EXCLUDED.day_of_month, next_run_on = EXCLUDED.next_run_on, active = true,
           note = EXCLUDED.note, stopped_at = NULL, stopped_by = NULL, updated_at = now()`,
        [accountId, amount, day, next, note, actor],
      );
      await this.audit.record(
        {
          subjectType: 'credits',
          subjectId: accountId,
          action: before ? 'renewal_edit' : 'renewal_add',
          before: before ? toRenewalView(before) : null,
          after: { topUpToMicros: amount, dayOfMonth: day, nextRunOn: next },
          note,
          actorUserId: actor,
        },
        m,
      );
    });
    return this.renewalOf(accountId);
  }

  async stopRenewal(accountId: string, noteRaw: string, actor: number | null) {
    const note = BillingAuditService.requireNote(noteRaw);
    await this.dataSource.transaction(async (m) => {
      const [row] = await m.query(
        `UPDATE credit_renewals SET active = false, stopped_at = now(), stopped_by = $2, updated_at = now()
          WHERE account_id = $1 AND active RETURNING *`,
        [accountId, actor],
      );
      if (!row) throw new NotFoundException(CREDIT_TOOLS_COPY.noRenewal);
      await this.audit.record(
        {
          subjectType: 'credits',
          subjectId: accountId,
          action: 'renewal_stop',
          before: toRenewalView(row),
          after: { active: false },
          note,
          actorUserId: actor,
        },
        m,
      );
    });
    return this.renewalOf(accountId);
  }

  /**
   * Every renewal due on or before `now`: top the free balance up to its amount (nothing when it is
   * already there), then move it to its next date. Idempotent per account per month (the grant's
   * key), so a rerun or a second instance grants once. Returns how many accounts were topped up.
   */
  async runDueRenewals(now = new Date()): Promise<number> {
    const due: Array<{ account_id: string }> = await this.dataSource.query(
      `SELECT account_id FROM credit_renewals WHERE active AND next_run_on <= $1`,
      [today(now)],
    );
    let toppedUp = 0;
    for (const { account_id: accountId } of due) {
      try {
        const granted = await this.renewOne(accountId, now);
        if (granted) toppedUp += 1;
      } catch (error) {
        this.logger.error(
          `Monthly renewal failed for account ${accountId}: ${
            error instanceof Error ? error.message : 'unknown'
          }`,
        );
      }
    }
    return toppedUp;
  }

  private async renewOne(accountId: string, now: Date): Promise<boolean> {
    const granted = await this.dataSource.transaction(async (m) => {
      const account = await this.lockAccount(m, accountId);
      const [renewal] = await m.query(
        `SELECT * FROM credit_renewals WHERE account_id = $1 AND active AND next_run_on <= $2 FOR UPDATE`,
        [accountId, today(now)],
      );
      if (!renewal) return false;
      const runOn = dateOf(renewal.next_run_on);
      const key = `renewal:${accountId}:${runOn.slice(0, 7)}`;
      const gap = Math.max(
        0,
        n(renewal.top_up_to_micros) - Math.max(0, this.free(account)),
      );
      let didGrant = false;
      if (gap > 0) {
        const [done] = await m.query(
          `SELECT 1 FROM credit_grants WHERE idempotency_key = $1`,
          [key],
        );
        if (!done) {
          await m.query(
            `UPDATE billing_accounts SET granted_micros = granted_micros + $2, grant_epoch = grant_epoch + 1,
                    updated_at = now() WHERE id = $1`,
            [accountId, gap],
          );
          await m.query(
            `INSERT INTO credit_grants (account_id, amount_micros, kind, note, owner_note, granted_by, epoch, idempotency_key)
             VALUES ($1, $2, 'renewal', $3, $4, NULL, $5, $6)`,
            [
              accountId,
              gap,
              `Monthly renewal (${runOn}): ${renewal.note}`,
              CREDIT_TOOLS_COPY.renewalOwnerNote,
              n(account.grant_epoch) + 1,
              key,
            ],
          );
          didGrant = true;
        }
      }
      await m.query(
        `UPDATE credit_renewals SET last_run_on = $2, next_run_on = $3, updated_at = now() WHERE id = $1`,
        [renewal.id, runOn, nextRenewalAfter(n(renewal.day_of_month), runOn)],
      );
      return didGrant;
    });
    if (granted) {
      setImmediate(
        () => void this.ledger.resumeAllPaused().catch(() => undefined),
      );
    }
    return granted;
  }
}

function toRenewalView(row: Record<string, unknown>) {
  return {
    topUpToUsd: microsToUsd(n(row.top_up_to_micros)),
    dayOfMonth: n(row.day_of_month),
    nextRunOn: row.active ? dateOf(row.next_run_on) : null,
    lastRunOn: row.last_run_on ? dateOf(row.last_run_on) : null,
    active: Boolean(row.active),
    note: (row.note as string) ?? null,
  };
}
