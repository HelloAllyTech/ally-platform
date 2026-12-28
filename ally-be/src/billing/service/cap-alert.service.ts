import { Injectable, OnModuleInit, Optional } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { DataSource } from 'typeorm';
import { SESService } from 'src/aws/service/ses.service';
import { LoggerService } from 'src/logger/logger.service';
import { WALLET_COPY } from '../constants/wallet.copy';
import { formatMoney } from '../util/money-format';
import { LedgerService, LedgerWatcher } from './ledger.service';
import {
  ACCOUNT_CAP_TIME_ZONE,
  capPeriodStarts,
  walletEnabled,
} from './spend-caps';

/** MESH2: the cap alert thresholds (the brief: 50, 80 and 100%). */
export const CAP_ALERT_PERCENTS = [50, 80, 100] as const;

/** Emitted for every cap alert: the manager's "needs you" listens to it when it exists. */
export const CAP_ALERT_EVENT = 'billing.cap.alert';

/** Emitted when OpenRouter refuses a builder's own key (decision 1's "needs you at once"). */
export const OWN_KEY_FAILED_EVENT = 'billing.own_key.failed';

export interface CapAlert {
  kind: 'account_month' | 'account_quarter' | 'bot_month';
  accountId: string;
  chatbotId: string | null;
  percent: number;
  usedMicros: number;
  capMicros: number;
  periodStart: string;
}

/** The highest alert threshold `used / cap` has reached, or null. */
export function capPercent(used: number, cap: number): number | null {
  if (!(cap > 0)) return null;
  const pct = (used / cap) * 100;
  let crossed: number | null = null;
  for (const threshold of CAP_ALERT_PERCENTS)
    if (pct >= threshold) crossed = threshold;
  return crossed;
}

/** A period start as the `credit_warnings` epoch: 2026-12-01 → 20261201. */
export const periodEpoch = (start: string): number =>
  Number(start.replace(/-/g, ''));

/**
 * MESH2: alerts at 50, 80 and 100% of the account's month and quarter caps and each bot's month
 * cap, once per threshold per period (`credit_warnings`, epoch = the period). By email (SES, like
 * the budget warnings), in the builder's notification bell, and as `billing.cap.alert` for the
 * manager's "needs you". Reaching 80% straight away sends one alert, not two.
 */
@Injectable()
export class CapAlertService implements LedgerWatcher, OnModuleInit {
  private readonly logger = LoggerService.getInstance(CapAlertService.name);

  constructor(
    private readonly dataSource: DataSource,
    private readonly ledger: LedgerService,
    @Optional() private readonly ses?: SESService,
    @Optional() private readonly events?: EventEmitter2,
  ) {}

  onModuleInit(): void {
    this.ledger.addWatcher(this);
  }

  afterSpend(subject: { accountId?: string; chatbotId?: string | null }): void {
    if (!walletEnabled() || !subject.accountId) return;
    void this.check(subject.accountId, subject.chatbotId ?? null).catch(
      (error) =>
        this.logger.warn(
          `Cap alert check failed: ${error instanceof Error ? error.message : 'unknown error'}`,
        ),
    );
  }

  /**
   * FX20 G1 (T20-9): a run was refused at a limit. The 100% alert goes out now, once per period,
   * whatever the recorded spend reads: the refusal is the limit being reached.
   */
  atLimit(subject: {
    accountId: string;
    chatbotId: string | null;
    reason: 'account_cap' | 'bot_cap';
  }): void {
    if (!walletEnabled()) return;
    void this.check(subject.accountId, subject.chatbotId, new Date(), {
      refused: subject.reason === 'bot_cap' ? 'bot' : 'account',
    }).catch((error) =>
      this.logger.warn(
        `Cap alert at limit failed: ${error instanceof Error ? error.message : 'unknown error'}`,
      ),
    );
  }

  /** The alerts this spend crossed (and sent). */
  async check(
    accountId: string,
    chatbotId: string | null,
    now = new Date(),
    options: { refused?: 'bot' | 'account' } = {},
  ): Promise<CapAlert[]> {
    const caps: Array<Record<string, any>> = await this.dataSource.query(
      `SELECT subject_type, subject_id, period_kind, cap_micros FROM spend_caps
        WHERE ((subject_type = 'account' AND subject_id = $1)
            OR (subject_type = 'bot' AND subject_id = $2))
          AND period_kind IN ('month', 'quarter')`,
      [accountId, chatbotId],
    );
    if (!caps.length) return [];
    const account = capPeriodStarts(now, ACCOUNT_CAP_TIME_ZONE);
    const sent: CapAlert[] = [];
    // FX20 G1: at a refusal, the refused subject's fullest cap (spent and held) counts as 100%.
    const refusedCap = options.refused
      ? await this.fullestCap(caps, options.refused, chatbotId, now)
      : null;
    for (const cap of caps) {
      const isBot = cap.subject_type === 'bot';
      const zone = isBot ? await this.zoneOf(chatbotId!) : null;
      const start = isBot
        ? capPeriodStarts(now, zone).month
        : cap.period_kind === 'quarter'
          ? account.quarter
          : account.month;
      const [row] = await this.dataSource.query(
        `SELECT spent_micros FROM cap_spend
          WHERE subject_type = $1 AND subject_id = $2 AND period_kind = $3 AND period_start = $4`,
        [isBot ? 'bot' : 'account', cap.subject_id, cap.period_kind, start],
      );
      const used = Number(row?.spent_micros ?? 0);
      const refusedHere = cap === refusedCap;
      const pct = refusedHere ? 100 : capPercent(used, Number(cap.cap_micros));
      if (!pct) continue;
      const kind: CapAlert['kind'] = isBot
        ? 'bot_month'
        : cap.period_kind === 'quarter'
          ? 'account_quarter'
          : 'account_month';
      const epoch = periodEpoch(start);
      if (!(await this.mark(kind, cap.subject_id, epoch, pct))) continue;
      const alert: CapAlert = {
        kind,
        accountId,
        chatbotId: isBot ? chatbotId : null,
        percent: pct,
        usedMicros: used,
        capMicros: Number(cap.cap_micros),
        periodStart: start,
      };
      // FX20 G6 (M12-20): the threshold counts as sent only once the email has gone. A failed
      // send gives the mark back, so the next spend or refusal tries again.
      try {
        await this.deliver(alert);
      } catch (error) {
        await this.unmark(kind, cap.subject_id, epoch, pct);
        throw error;
      }
      sent.push(alert);
    }
    return sent;
  }

  /** FX20 G1: of the refused subject's caps, the one closest to full (spent and held). */
  private async fullestCap(
    caps: Array<Record<string, any>>,
    subject: 'bot' | 'account',
    chatbotId: string | null,
    now: Date,
  ): Promise<Record<string, any> | null> {
    const account = capPeriodStarts(now, ACCOUNT_CAP_TIME_ZONE);
    let best: { cap: Record<string, any>; ratio: number } | null = null;
    for (const cap of caps.filter((c) => c.subject_type === subject)) {
      const start =
        subject === 'bot'
          ? capPeriodStarts(now, await this.zoneOf(chatbotId!)).month
          : cap.period_kind === 'quarter'
            ? account.quarter
            : account.month;
      const [row] = await this.dataSource.query(
        `SELECT spent_micros + reserved_micros AS held FROM cap_spend
          WHERE subject_type = $1 AND subject_id = $2 AND period_kind = $3 AND period_start = $4`,
        [subject, cap.subject_id, cap.period_kind, start],
      );
      const ratio =
        Number(row?.held ?? 0) / Math.max(1, Number(cap.cap_micros));
      if (!best || ratio > best.ratio) best = { cap, ratio };
    }
    return best?.cap ?? null;
  }

  /** FX20 G6: gives back one threshold's mark after its alert failed to send. */
  private async unmark(
    kind: CapAlert['kind'],
    subjectId: string,
    epoch: number,
    pct: number,
  ): Promise<void> {
    await this.dataSource.query(
      `DELETE FROM credit_warnings
        WHERE subject_type = $1 AND subject_id = $2 AND epoch = $3 AND percent = $4`,
      [kind, subjectId, epoch, pct],
    );
  }

  /** The builder hears at once that OpenRouter refused their key (email, bell, event). */
  async ownKeyFailed(accountId: string, last4: string): Promise<void> {
    const owner = await this.ownerOf(accountId);
    this.events?.emit(OWN_KEY_FAILED_EVENT, { accountId });
    if (!owner) return;
    await this.notify(
      owner,
      'own_key_failed',
      WALLET_COPY.ownKeyFailedSubject,
      WALLET_COPY.ownKeyFailedBody(last4),
      { accountId },
    );
  }

  private async deliver(alert: CapAlert): Promise<void> {
    this.events?.emit(CAP_ALERT_EVENT, alert);
    const owner = await this.ownerOf(alert.accountId);
    if (!owner) return;
    const used = formatMoney(alert.usedMicros);
    const cap = formatMoney(alert.capMicros);
    let subject: string;
    let body: string;
    if (alert.kind === 'bot_month') {
      const [bot] = await this.dataSource.query(
        `SELECT name FROM chatbots WHERE id = $1`,
        [alert.chatbotId],
      );
      const name = bot?.name ?? 'your good bot';
      subject =
        alert.percent === 100
          ? WALLET_COPY.botCapFullSubject(name)
          : WALLET_COPY.botCapWarnSubject(name, alert.percent);
      body =
        alert.percent === 100
          ? WALLET_COPY.botCapFullBody(name, cap)
          : WALLET_COPY.botCapWarnBody(name, alert.percent, used, cap);
    } else {
      const period =
        alert.kind === 'account_quarter'
          ? WALLET_COPY.quarter
          : WALLET_COPY.month;
      subject =
        alert.percent === 100
          ? WALLET_COPY.accountCapFullSubject(period)
          : WALLET_COPY.accountCapWarnSubject(alert.percent, period);
      body =
        alert.percent === 100
          ? WALLET_COPY.accountCapFullBody(period, cap)
          : WALLET_COPY.accountCapWarnBody(alert.percent, period, used, cap);
    }
    await this.notify(owner, 'spend_cap', subject, body, {
      kind: alert.kind,
      percent: alert.percent,
      chatbotId: alert.chatbotId,
    });
  }

  private async notify(
    owner: { id: number; email: string | null; tenantId: string | null },
    type: string,
    subject: string,
    body: string,
    data: Record<string, unknown>,
  ): Promise<void> {
    if (owner.tenantId) {
      await this.dataSource
        .query(
          `INSERT INTO in_app_notifications ("userId", tenant_id, type, title, body, data)
           VALUES ($1, $2, $3, $4, $5, $6)`,
          [owner.id, owner.tenantId, type, subject, body, JSON.stringify(data)],
        )
        .catch((error) =>
          this.logger.warn(
            `Cap alert bell notice failed: ${error instanceof Error ? error.message : 'unknown error'}`,
          ),
        );
    }
    if (owner.email && this.ses) {
      await this.ses.sendEmail({
        to: owner.email,
        subject,
        body,
        purpose: 'billing-credits-warning',
        maskRecipientsInLog: true,
        alertOnFailure: false,
      });
    }
  }

  /** Marks this threshold and every lower one for the period; true when this one was new. */
  private async mark(
    kind: CapAlert['kind'],
    subjectId: string,
    epoch: number,
    pct: number,
  ): Promise<boolean> {
    let fresh = false;
    for (const threshold of CAP_ALERT_PERCENTS) {
      if (threshold > pct) break;
      const rows = await this.dataSource.query(
        `INSERT INTO credit_warnings (subject_type, subject_id, epoch, percent)
         VALUES ($1, $2, $3, $4) ON CONFLICT DO NOTHING RETURNING percent`,
        [kind, subjectId, epoch, threshold],
      );
      if (threshold === pct && rows.length) fresh = true;
    }
    return fresh;
  }

  private async ownerOf(accountId: string): Promise<{
    id: number;
    email: string | null;
    tenantId: string | null;
  } | null> {
    const [row] = await this.dataSource.query(
      `SELECT u.id, u.email, u.tenant_id FROM billing_accounts a
         JOIN users u ON u.id = a.owner_user_id WHERE a.id = $1`,
      [accountId],
    );
    return row
      ? {
          id: Number(row.id),
          email: row.email ?? null,
          tenantId: row.tenant_id ?? null,
        }
      : null;
  }

  private async zoneOf(chatbotId: string): Promise<string | null> {
    const [row] = await this.dataSource.query(
      `SELECT settings->>'timeZone' AS zone FROM chatbots WHERE id = $1`,
      [chatbotId],
    );
    return row?.zone ?? null;
  }
}
