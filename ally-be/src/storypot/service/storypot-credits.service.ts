import { BadRequestException, Injectable } from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';
import { StorypotCreditAccount } from '../entity/storypot-credit-account.entity';
import { StorypotCreditLedger } from '../entity/storypot-credit-ledger.entity';
import type { StorypotLedgerKind } from '../storypot.constants';

export class NotEnoughCreditsError extends Error {}

/**
 * An organisation's own Storypot credits (rule 14). Every change happens in one transaction
 * with the account row locked, and leaves a ledger line. Credits are reserved before a final
 * video is made, then either spent (it worked) or released (it failed).
 */
@Injectable()
export class StorypotCreditsService {
  constructor(private readonly dataSource: DataSource) {}

  private async locked(
    manager: EntityManager,
    tenantId: string,
  ): Promise<StorypotCreditAccount> {
    const repo = manager.getRepository(StorypotCreditAccount);
    await repo
      .createQueryBuilder()
      .insert()
      .values({ tenantId, balance: 0, reserved: 0 })
      .orIgnore()
      .execute();
    return repo.findOneOrFail({
      where: { tenantId },
      lock: { mode: 'pessimistic_write' },
    });
  }

  private async change(
    tenantId: string,
    kind: StorypotLedgerKind,
    apply: (account: StorypotCreditAccount) => number,
    note: string,
    extra: { videoId?: string; actorUserId?: number | null } = {},
    outer?: EntityManager,
  ): Promise<StorypotCreditAccount> {
    const run = async (manager: EntityManager) => {
      const account = await this.locked(manager, tenantId);
      const amount = apply(account);
      await manager.getRepository(StorypotCreditAccount).save(account);
      await manager.getRepository(StorypotCreditLedger).save(
        manager.getRepository(StorypotCreditLedger).create({
          tenantId,
          kind,
          amount,
          balanceAfter: account.balance,
          note: note.slice(0, 300),
          videoId: extra.videoId ?? null,
          actorUserId: extra.actorUserId ?? null,
        }),
      );
      return account;
    };
    return outer ? run(outer) : this.dataSource.transaction(run);
  }

  async hasAccount(tenantId: string): Promise<boolean> {
    return (
      (await this.dataSource
        .getRepository(StorypotCreditAccount)
        .count({ where: { tenantId } })) > 0
    );
  }

  async summary(tenantId: string) {
    const account = await this.dataSource
      .getRepository(StorypotCreditAccount)
      .findOne({ where: { tenantId } });
    const ledger = await this.dataSource
      .getRepository(StorypotCreditLedger)
      .find({
        where: { tenantId },
        order: { createdAt: 'DESC' },
        take: 50,
      });
    return {
      balance: account?.balance ?? 0,
      reserved: account?.reserved ?? 0,
      history: ledger.map((line) => ({
        id: line.id,
        kind: line.kind,
        amount: line.amount,
        balanceAfter: line.balanceAfter,
        note: line.note,
        videoId: line.videoId ?? null,
        createdAt: line.createdAt,
      })),
    };
  }

  /** Ally staff add credits. Only staff routes call this. */
  grant(
    tenantId: string,
    amount: number,
    note: string,
    staffUserId: number,
    manager?: EntityManager,
  ) {
    if (!Number.isInteger(amount) || amount <= 0 || amount > 100000) {
      throw new BadRequestException(
        'Credits must be a whole number from 1 to 100000.',
      );
    }
    return this.change(
      tenantId,
      'grant',
      (account) => {
        account.balance += amount;
        return amount;
      },
      note,
      { actorUserId: staffUserId },
      manager,
    );
  }

  /** Hold credits for a video about to be made. Throws NotEnoughCreditsError. */
  reserve(
    tenantId: string,
    amount: number,
    videoId: string,
    actorUserId: number,
  ) {
    return this.change(
      tenantId,
      'reserve',
      (account) => {
        if (account.balance < amount) throw new NotEnoughCreditsError();
        account.balance -= amount;
        account.reserved += amount;
        return -amount;
      },
      'Held for a final video',
      { videoId, actorUserId },
    );
  }

  /** The video failed: the held credits come back. */
  release(tenantId: string, amount: number, videoId: string) {
    return this.change(
      tenantId,
      'release',
      (account) => {
        const back = Math.min(amount, account.reserved);
        account.reserved -= back;
        account.balance += back;
        return back;
      },
      'Returned because the video failed',
      { videoId },
    );
  }

  /** The video was made: the held credits are used up. */
  spend(tenantId: string, amount: number, videoId: string) {
    return this.change(
      tenantId,
      'spend',
      (account) => {
        account.reserved -= Math.min(amount, account.reserved);
        return 0;
      },
      'Final video made',
      { videoId },
    );
  }

  /**
   * The cost of an AI call, taken from the free balance. Never blocks the person's work:
   * when the balance is short it takes what is there.
   */
  aiCost(tenantId: string, credits: number, note: string, videoId?: string) {
    if (credits <= 0) return Promise.resolve(null);
    return this.change(
      tenantId,
      'ai_cost',
      (account) => {
        const taken = Math.min(credits, account.balance);
        account.balance -= taken;
        return -taken;
      },
      note,
      { videoId },
    );
  }
}
