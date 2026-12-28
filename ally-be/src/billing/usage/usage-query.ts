import { Injectable, Optional } from '@nestjs/common';
import { LedgerService } from '../service/ledger.service';
import { WalletService, type UsageReport } from '../service/wallet.service';

/**
 * AF1 §7d: the usage query's published shape. For now a thin adapter over
 * `WalletService.usageReport` (one account's spend from the ledger), read for one bot. FX20 G
 * puts the SQL itself behind this and adds the spend scopes.
 */
export interface UsageRequest {
  chatbotId: string;
  viewerUserId: number;
  /** The bot's creator: the account that pays, and the only person shown amounts (MESH2). */
  creatorUserId: number | null;
  period?: { from?: string; to?: string };
}

export interface UsageFigure {
  /** False when nothing is recorded for this bot in the period, or no account pays for it. */
  recorded: boolean;
  /** Amounts are shown to the bot's creator only; others get `hidden`. */
  amounts: 'shown' | 'hidden';
  who?: 'creator';
  period: { from: string; to: string } | null;
  currency: 'USD';
  botMicros: number | null;
  accountMicros: number | null;
  source: 'usage_events';
  /** Embeddings are not metered yet (TR-27): every figure says so. */
  complete: false;
}

/** Pure: one bot's figure out of its account's report. */
export function usageFigureOf(
  report: UsageReport | null,
  chatbotId: string,
  showAmounts: boolean,
): UsageFigure {
  const bot = report?.byBot.find((b) => b.chatbotId === chatbotId);
  const base = {
    period: report ? { from: report.from, to: report.to } : null,
    currency: 'USD' as const,
    source: 'usage_events' as const,
    complete: false as const,
  };
  if (!showAmounts) {
    return {
      ...base,
      recorded: Boolean(bot && bot.micros > 0),
      amounts: 'hidden',
      who: 'creator',
      botMicros: null,
      accountMicros: null,
    };
  }
  return {
    ...base,
    recorded: Boolean(bot && bot.micros > 0),
    amounts: 'shown',
    botMicros: bot?.micros ?? 0,
    accountMicros: report?.totalMicros ?? 0,
  };
}

@Injectable()
export class UsageQueryService {
  constructor(
    private readonly ledger: LedgerService,
    @Optional() private readonly wallet?: WalletService,
  ) {}

  async usage(req: UsageRequest): Promise<UsageFigure> {
    const showAmounts =
      req.creatorUserId != null &&
      Number(req.creatorUserId) === Number(req.viewerUserId);
    if (!this.wallet?.enabled() || req.creatorUserId == null) {
      return usageFigureOf(null, req.chatbotId, showAmounts);
    }
    const account = await this.ledger.findAccount(req.creatorUserId);
    if (!account) return usageFigureOf(null, req.chatbotId, showAmounts);
    const report = await this.wallet.usageReport(account, req.period ?? {});
    return usageFigureOf(report, req.chatbotId, showAmounts);
  }
}
