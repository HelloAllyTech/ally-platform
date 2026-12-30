import { Inject, Injectable } from '@nestjs/common';
import {
  BET_RESULT,
  betResult,
  pastBet,
  type BetResult,
  type PastBet,
  type ReleasedBet,
} from './bet-result.rules';
import { BET_RESULT_STORE, type BetResultStorePort } from './bet-result.store';

/** Two numbers, never one: blended, an agent that wins yeses with safe, small PRDs would look good. */
export interface HubRecord {
  approved: number;
  decided: number;
  /** Released PRDs whose result is in and can be told. */
  judged: number;
  paidOff: number;
  cantTell: number;
}

/** 12-30: the results of released PRDs, for the Roadmap, the shelf and the agent. No model call. */
@Injectable()
export class HubBetResultsService {
  constructor(
    @Inject(BET_RESULT_STORE) private readonly store: BetResultStorePort,
  ) {}

  async all(now = new Date()) {
    return this.read(await this.store.bets(), now);
  }

  async one(opportunityId: string, now = new Date()) {
    const [r] = await this.read(await this.store.bets(opportunityId), now);
    return r ?? null;
  }

  /** What the agent reads before it writes and ranks: only results that are in. */
  async past(
    now = new Date(),
  ): Promise<(PastBet & { opportunityId: string })[]> {
    return (await this.all(now))
      .filter((x) => x.result.state === 'done')
      .slice(0, BET_RESULT.READ_MAX)
      .map(({ bet, result }) => ({
        opportunityId: bet.opportunityId,
        ...pastBet(bet, result),
      }));
  }

  async record(now = new Date()): Promise<HubRecord> {
    const [decided, all] = await Promise.all([
      this.store.decided(),
      this.all(now),
    ]);
    const count = (...v: BetResult['verdict'][]) =>
      all.filter((x) => v.includes(x.result.verdict)).length;
    return {
      approved: decided.approved,
      decided: decided.approved + decided.rejected,
      judged: count('worked', 'partly', 'no'),
      paidOff: count('worked'),
      cantTell: count('cant_tell'),
    };
  }

  private async read(bets: ReleasedBet[], now: Date) {
    const days = await this.store.days([
      ...new Set(bets.filter((b) => b.releasedAt).map((b) => b.page.metric.id)),
    ]);
    return bets.map((bet) => ({
      bet,
      result: betResult(bet, days.get(bet.page.metric.id) ?? [], now),
    }));
  }
}
