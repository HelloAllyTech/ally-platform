import { ConflictException } from '@nestjs/common';
import { DataSource } from 'typeorm';
import {
  closeTestDataSource,
  describePg,
  openTestDataSource,
  resetTables,
  seedChatbot,
} from '../../whatsapp/shared-store/test/shared-store.pg';
import { BillingAuditService } from '../service/billing-audit.service';
import { CreditToolsService } from '../service/credit-tools.service';
import { LedgerService } from '../service/ledger.service';
import { UsageEventService } from '../service/usage-event.service';
import { BILLING_ENTITIES } from './billing-entities';

const USD = 1_000_000;

/**
 * FX2 D3 on real Postgres (runs with CHATBOT_STORE_TEST_DB, migrated through 1992900000000):
 * reversing a grant's unused part, suspending and resuming an account, and the monthly renewal of
 * the free balance (idempotent per month, month ends, stopping). Every change audited with a note.
 * FX2 M8: the builder's own view never shows Ally's note or a staff name.
 */
describePg('Billing: credit tools (FX2 D3, Postgres)', () => {
  let dataSource: DataSource;
  let ledger: LedgerService;
  let tools: CreditToolsService;
  let bot: string;

  beforeAll(async () => {
    dataSource = await openTestDataSource(BILLING_ENTITIES);
    const usage = new UsageEventService(dataSource, {
      emit: () => true,
    } as never);
    const audit = new BillingAuditService(dataSource);
    ledger = new LedgerService(dataSource, usage, audit);
    usage.addListener(ledger);
    tools = new CreditToolsService(dataSource, ledger, audit);
  });
  afterAll(() => closeTestDataSource(dataSource));

  beforeEach(async () => {
    await resetTables(dataSource);
    await dataSource.query(
      `TRUNCATE usage_events, billing_audit, credit_renewals, credit_grants, chatbot_budgets,
                credit_reservations, credit_warnings, credit_paused_jobs, billing_accounts, users CASCADE`,
    );
    await dataSource.query(
      `INSERT INTO users (id, email, name, status, username, tenant_id)
       VALUES (1, 'one@example.test', 'One', 'active', 'one', 't1'),
              (99, 'staff@example.test', 'Staff Person', 'active', 'staff', 't1')`,
    );
    bot = await seedChatbot(dataSource); // created_by = 1
    ledger.invalidate();
  });

  const account = async () =>
    (
      await dataSource.query(
        `SELECT * FROM billing_accounts WHERE owner_user_id = 1`,
      )
    )[0];
  const grantOf = async (usd: number, note = 'internal: pilot') => {
    await ledger.grant({ userId: 1, amountUsd: usd, kind: 'grant', note }, 99);
    const [g] = await dataSource.query(
      `SELECT id FROM credit_grants ORDER BY created_at DESC LIMIT 1`,
    );
    return g.id as string;
  };
  const free = async () => {
    const a = await account();
    return (
      Number(a.granted_micros) -
      Number(a.set_aside_micros) -
      Number(a.builder_spent_micros) -
      Number(a.reserved_micros)
    );
  };

  describe('reverse a grant', () => {
    it('takes back the unused part only, capped at the free balance, once', async () => {
      const id = await grantOf(10);
      await ledger.setBudget(bot, 6, 1); // $6 set aside: $4 free
      const result = await tools.reverseGrant(
        id,
        { note: 'granted by mistake' },
        99,
      );
      expect(result.reversedUsd).toBe(4);
      expect(await free()).toBe(0);
      // Nothing unused left: refused with a reason, nothing written.
      await expect(
        tools.reverseGrant(id, { note: 'again' }, 99),
      ).rejects.toBeInstanceOf(ConflictException);
      const rows = await dataSource.query(
        `SELECT kind, amount_micros, reverses_grant_id FROM credit_grants ORDER BY created_at`,
      );
      expect(rows.map((r: any) => [r.kind, Number(r.amount_micros)])).toEqual([
        ['grant', 10 * USD],
        ['reversal', -4 * USD],
      ]);
      expect(rows[1].reverses_grant_id).toBe(id);
    });

    it('needs a note and is audited', async () => {
      const id = await grantOf(5);
      await expect(tools.reverseGrant(id, { note: '  ' }, 99)).rejects.toThrow(
        'Add a note saying why.',
      );
      await tools.reverseGrant(id, { note: 'wrong account' }, 99);
      const [a] = await dataSource.query(
        `SELECT action, note, "actorUserId" FROM billing_audit WHERE action = 'reverse'`,
      );
      expect(a).toMatchObject({
        action: 'reverse',
        note: 'wrong account',
        actorUserId: 99,
      });
    });
  });

  describe('suspend and resume', () => {
    it('suspending stops every spend; resuming lets it go again', async () => {
      await grantOf(5);
      await tools.suspend((await account()).id, 'under review', 99);
      expect((await account()).status).toBe('suspended');
      const refused = await ledger.reserve({
        runId: '11111111-1111-4111-8111-111111111111',
        funding: 'free',
        estimateMicros: 20_000,
        chatbotId: bot,
        creatorUserId: 1,
      } as never);
      expect(refused).toMatchObject({ ok: false, reason: 'account_suspended' });
      await expect(
        tools.suspend((await account()).id, 'again', 99),
      ).rejects.toBeInstanceOf(ConflictException);
      await tools.resume((await account()).id, 'cleared', 99);
      const ok = await ledger.reserve({
        runId: '22222222-2222-4222-8222-222222222222',
        funding: 'free',
        estimateMicros: 20_000,
        chatbotId: bot,
        creatorUserId: 1,
      } as never);
      expect(ok).toMatchObject({ ok: true });
      const actions = (
        await dataSource.query(
          `SELECT action FROM billing_audit ORDER BY "createdAt"`,
        )
      ).map((r: any) => r.action);
      expect(actions).toEqual(expect.arrayContaining(['suspend', 'resume']));
    });
  });

  describe('monthly renewal (free balance only)', () => {
    it('tops the free balance up to the amount on its day, once a month, then moves to the next date', async () => {
      await grantOf(5);
      await ledger.setBudget(bot, 2, 1); // $3 free
      const acct = (await account()).id;
      await tools.setRenewal(
        acct,
        { topUpToUsd: 10, dayOfMonth: 31, note: 'pilot' },
        99,
        new Date('2027-01-15T10:00:00Z'),
      );
      expect((await tools.renewalOf(acct))?.nextRunOn).toBe('2027-01-31');

      expect(await tools.runDueRenewals(new Date('2027-01-30T23:00:00Z'))).toBe(
        0,
      );
      expect(await tools.runDueRenewals(new Date('2027-01-31T01:00:00Z'))).toBe(
        1,
      );
      expect(await free()).toBe(10 * USD); // topped up to $10, set-aside untouched
      const budget = await ledger.budgetView(bot);
      expect(budget.setAsideUsd).toBe(2);
      // Same month again (a second tick, a second instance): nothing more.
      expect(await tools.runDueRenewals(new Date('2027-01-31T05:00:00Z'))).toBe(
        0,
      );
      expect((await tools.renewalOf(acct))?.nextRunOn).toBe('2027-02-28');

      // Spend nothing; on Feb 28 the balance is already $10: no grant, the date still moves.
      expect(await tools.runDueRenewals(new Date('2027-02-28T01:00:00Z'))).toBe(
        0,
      );
      expect((await tools.renewalOf(acct))?.nextRunOn).toBe('2027-03-31');
      const renewals = await dataSource.query(
        `SELECT amount_micros, owner_note FROM credit_grants WHERE kind = 'renewal'`,
      );
      expect(renewals).toHaveLength(1);
      expect(Number(renewals[0].amount_micros)).toBe(7 * USD);
    });

    it('can be stopped: nothing more is granted', async () => {
      await grantOf(1);
      const acct = (await account()).id;
      await tools.setRenewal(
        acct,
        { topUpToUsd: 10, dayOfMonth: 1, note: 'pilot' },
        99,
        new Date('2027-01-01T00:00:00Z'),
      );
      await tools.stopRenewal(acct, 'pilot ended', 99);
      expect(await tools.runDueRenewals(new Date('2027-01-01T05:00:00Z'))).toBe(
        0,
      );
      expect((await tools.renewalOf(acct))?.active).toBe(false);
    });
  });

  describe("FX2 M8: the builder's own view", () => {
    it("never shows Ally's note or a staff name; the owner note when given", async () => {
      await grantOf(5, 'internal: test account, do not renew');
      await ledger.grant(
        {
          userId: 1,
          amountUsd: 2,
          kind: 'grant',
          note: 'internal',
          ownerNote: 'For your pilot',
        },
        99,
      );
      const own = await ledger.creditsFor(1, { forOwner: true });
      expect(own.grants.map((g: any) => [g.note, g.grantedBy])).toEqual([
        ['For your pilot', 'Ally'],
        [null, 'Ally'],
      ]);
      const staff = await ledger.creditsFor(1);
      expect(staff.grants.map((g: any) => g.grantedBy)).toEqual([
        'Staff Person',
        'Staff Person',
      ]);
    });
  });
});
