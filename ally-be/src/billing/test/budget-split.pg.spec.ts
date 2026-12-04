import { DataSource } from 'typeorm';
import {
  closeTestDataSource,
  describePg,
  openTestDataSource,
  resetTables,
  seedChatbot,
} from '../../whatsapp/shared-store/test/shared-store.pg';
import { UsageChannel, UsageKind } from '../enum/billing.enum';
import { BillingAuditService } from '../service/billing-audit.service';
import { CreditWarningService } from '../service/credit-warning.service';
import { EndPersonService } from '../service/end-person.service';
import { LedgerService } from '../service/ledger.service';
import { LimitsService } from '../service/limits.service';
import { UsageEventService } from '../service/usage-event.service';
import { BILLING_ENTITIES } from './billing-entities';

const USD = 1_000_000;

/**
 * CR4 (decided 4 Dec) on real Postgres: an assistant's budget split equally among the people
 * invited by name, re-split at once on add or remove, never below what someone used; everyone else
 * from the pool with its per-visitor cap; invited people never from the pool; the books still
 * balance to the micro (FX2's drift check finds nothing).
 */
describePg('Billing: the budget split (CR4, Postgres)', () => {
  let dataSource: DataSource;
  let usage: UsageEventService;
  let ledger: LedgerService;
  let limits: LimitsService;
  let warnings: CreditWarningService;
  let bot: string;
  const emails: Array<{ to: string; subject: string; body: string }> = [];

  beforeAll(async () => {
    dataSource = await openTestDataSource(BILLING_ENTITIES);
    usage = new UsageEventService(dataSource, { emit: () => true } as never);
    ledger = new LedgerService(
      dataSource,
      usage,
      new BillingAuditService(dataSource),
      { emit: () => true } as never,
    );
    usage.addListener(ledger);
    limits = new LimitsService(ledger, new EndPersonService(dataSource));
    warnings = new CreditWarningService(dataSource, ledger, {
      sendEmail: async (m: { to: string; subject: string; body: string }) => {
        emails.push(m);
      },
    } as never);
  });
  afterAll(() => closeTestDataSource(dataSource));

  beforeEach(async () => {
    await resetTables(dataSource);
    await dataSource.query(
      `TRUNCATE usage_events, billing_audit, cost_alerts, credit_grants, chatbot_budgets,
                credit_reservations, end_person_spend, end_person_identities, end_persons,
                credit_warnings, credit_paused_jobs, billing_accounts, budget_split_spend,
                chatbot_audience, chatbot_members, users CASCADE`,
    );
    await dataSource.query(
      `INSERT INTO users (id, email, name, status, username, tenant_id)
       VALUES (1, 'owner@example.test', 'Owner', 'active', 'owner', 't1')`,
    );
    bot = await seedChatbot(dataSource); // created_by = 1
    // Only the people on the list can reach it: the default pool is 0% (Stop 1, answer 2).
    await dataSource.query(
      `UPDATE chatbots SET access_mode = 'listed' WHERE id = $1`,
      [bot],
    );
    ledger.invalidate();
    emails.length = 0;
    await ledger.grant(
      { userId: 1, amountUsd: 100, kind: 'grant', note: 'test' },
      99,
    );
  });

  const email = (i: number) => `person${i}@example.test`;
  const invite = async (...people: number[]) => {
    for (const i of people) {
      await dataSource.query(
        `INSERT INTO chatbot_audience (chatbot_id, kind, value, label) VALUES ($1, 'email', $2, $3)`,
        [bot, email(i), `Person ${i}`],
      );
    }
  };
  const uninvite = (i: number) =>
    dataSource.query(
      `DELETE FROM chatbot_audience WHERE chatbot_id = $1 AND value = $2`,
      [bot, email(i)],
    );

  let run = 0;
  /** One turn, and (when let through) its cost recorded against the same run. */
  const chat = async (
    sender: { email?: string; phone?: string; visitorId?: string },
    costUsd: number,
    channel = UsageChannel.BOT_PAGE,
  ) => {
    const runId = `cr4-${++run}`;
    const context = {
      runId,
      chatbotId: bot,
      channel,
      runKind: UsageKind.CUSTOMER_REPLY,
    } as Record<string, unknown>;
    const [row] = await dataSource.query(
      `SELECT settings->'creditSplit' AS split FROM chatbots WHERE id = $1`,
      [bot],
    );
    const verdict = await limits.checkTurn({
      chatbotId: bot,
      creatorUserId: 1,
      context: context as never,
      sender,
      creditSplit: row?.split ?? null,
    });
    if (verdict) return { ok: false, reason: context.creditBlockReason };
    await usage.record({
      runId,
      kind: UsageKind.CUSTOMER_REPLY,
      channel,
      chatbotId: bot,
      fixedCostMicros: Math.round(costUsd * USD),
    } as never);
    return { ok: true, reason: null };
  };
  const shareOf = async (i: number) =>
    ledger.shareFor(bot, { email: email(i) });
  const view = async () => (await ledger.splitView(bot))!.view;

  it('$50 and 10 invited people: each can spend $5, and not a cent more', async () => {
    await ledger.setBudget(bot, 50, 1);
    await invite(...Array.from({ length: 10 }, (_, i) => i + 1));
    const v = await view();
    expect(v.reason).toBe('list_only');
    expect(v.poolPercent).toBe(0);
    expect(v.equalShareMicros).toBe(5 * USD);

    expect((await chat({ email: email(1) }, 4.98)).ok).toBe(true);
    expect((await chat({ email: email(1) }, 0.02)).ok).toBe(true); // exactly $5 used
    expect(await chat({ email: email(1) }, 0.01)).toEqual({
      ok: false,
      reason: 'person_share',
    });
    expect(await shareOf(1)).toEqual({ pctLeft: 0, usedUp: true });
    expect(await shareOf(2)).toEqual({ pctLeft: 100, usedUp: false });
    expect((await chat({ email: email(2) }, 1)).ok).toBe(true);
    expect(await shareOf(2)).toEqual({ pctLeft: 80, usedUp: false });
    expect(await ledger.ledgerDrift()).toEqual([]);
  });

  it('an 11th added: each $4.545…; one removed: shares grow, their unspent share returns', async () => {
    await ledger.setBudget(bot, 50, 1);
    await invite(...Array.from({ length: 10 }, (_, i) => i + 1));
    await chat({ email: email(1) }, 1); // person 1 used $1

    await invite(11);
    let v = await view();
    // Person 1's $1 is under the new equal part, so everyone simply gets $50 / 11.
    expect(v.invitedCount).toBe(11);
    expect(v.equalShareMicros).toBeCloseTo((50 / 11) * USD, 0);
    for (const limit of v.limits.values())
      expect(limit).toBeCloseTo((50 / 11) * USD, 0);

    await uninvite(1);
    v = await view();
    // Person 1 is gone with their $1 spent: the other ten share the remaining $49.
    expect(v.invitedCount).toBe(10);
    expect(v.unbucketedSpentMicros).toBe(1 * USD);
    expect(v.splittableMicros).toBe(49 * USD);
    expect(v.equalShareMicros).toBe(4.9 * USD);
    // Their own turns now come from the pool, which is 0% here: refused.
    expect(await chat({ email: email(1) }, 0.1)).toEqual({
      ok: false,
      reason: 'pool_empty',
    });
    expect(await ledger.ledgerDrift()).toEqual([]);
  });

  it('never below what someone already used: a big spender keeps theirs, the rest share what is left', async () => {
    await ledger.setBudget(bot, 10, 1);
    await invite(1, 2);
    expect((await chat({ email: email(1) }, 4.5)).ok).toBe(true); // share was $5
    await invite(3, 4); // equal part now $2.50, under person 1's $4.50
    const v = await view();
    const people = await dataSource.query(
      `SELECT i.value, i.end_person_id FROM end_person_identities i WHERE chatbot_id = $1`,
      [bot],
    );
    const p1 = people.find((p: any) => p.value === email(1)).end_person_id;
    expect(v.limits.get(p1)).toBe(4.5 * USD);
    // The other three share $5.50: $1.8333… each; together everything adds up to the budget.
    const others = [...v.limits.entries()].filter(([b]) => b !== p1);
    for (const [, limit] of others)
      expect(limit).toBeCloseTo((5.5 / 3) * USD, 0);
    const total = [...v.limits.values()].reduce((a, b) => a + b, 0);
    expect(total).toBeCloseTo(10 * USD, 0);
    // Person 1 is at their share: refused.
    expect((await chat({ email: email(1) }, 0.01)).reason).toBe('person_share');
  });

  it('visitors draw from the pool and stop at the per-visitor cap; invited people never draw from it', async () => {
    // A public way in: the default pool is 20% with invited people (Stop 1, answer 2).
    await dataSource.query(
      `UPDATE chatbots SET access_mode = 'anyone' WHERE id = $1`,
      [bot],
    );
    await ledger.setBudget(bot, 10, 1);
    await invite(1);
    let v = await view();
    expect(v.reason).toBe('mixed');
    expect(v.poolLimitMicros).toBe(2 * USD);
    expect(v.equalShareMicros).toBe(8 * USD);

    await ledger.setSharing(
      bot,
      { poolPercent: 20, visitorCapUsd: 0.5, visitorCapPeriod: 'day' },
      1,
    );
    // A WhatsApp number not on the list: up to $0.50 a day. A turn holds $0.02 before it runs,
    // so after $0.49 the next one would pass the cap and is refused.
    const wa = { phone: '+91 98000 00009' };
    expect((await chat(wa, 0.49, UsageChannel.WHATSAPP)).ok).toBe(true);
    expect(await chat(wa, 0.1, UsageChannel.WHATSAPP)).toEqual({
      ok: false,
      reason: 'person_daily',
    });
    // An anonymous chat-page visitor, counted by their visitor id.
    expect((await chat({ visitorId: 'browser-1' }, 0.49)).ok).toBe(true);
    expect((await chat({ visitorId: 'browser-1' }, 0.1)).reason).toBe(
      'person_daily',
    );
    // The invited person spends from their share, uncapped by the visitor cap.
    expect((await chat({ email: email(1) }, 3)).ok).toBe(true);
    const buckets = await dataSource.query(
      `SELECT bucket, spent_micros::float AS spent FROM budget_split_spend ORDER BY bucket`,
    );
    const pool = buckets.find((b: any) => b.bucket === 'pool');
    expect(pool.spent).toBeCloseTo(0.98 * USD, 0);
    expect(buckets.filter((b: any) => b.bucket !== 'pool')).toEqual([
      expect.objectContaining({ spent: 3 * USD }),
    ]);

    // The pool used up: visitors get T41 (pool_empty), invited people still chat.
    await ledger.setSharing(bot, { poolPercent: 9.8 }, 1); // pool = $0.98, all used
    v = await view();
    expect(v.poolLimitMicros).toBeCloseTo(0.98 * USD, 0);
    expect((await chat({ visitorId: 'browser-2' }, 0.1)).reason).toBe(
      'pool_empty',
    );
    expect((await chat({ email: email(1) }, 0.1)).ok).toBe(true);
    expect(await ledger.ledgerDrift()).toEqual([]);
  });

  it('nobody invited: everyone draws from the whole budget, and the pool can’t be set lower', async () => {
    await ledger.setBudget(bot, 1, 1);
    await ledger.setSharing(bot, { poolPercent: 10 }, 1);
    const v = await view();
    expect(v.locked).toBe(true);
    expect(v.poolPercent).toBe(100);
    expect((await chat({ visitorId: 'b' }, 0.9)).ok).toBe(true);
    expect((await chat({ visitorId: 'c' }, 0.05)).ok).toBe(true);
  });

  it('an organisation entry means people come in by organisation: the default pool is 20%', async () => {
    await ledger.setBudget(bot, 1, 1);
    await invite(1);
    await dataSource.query(
      `INSERT INTO chatbot_audience (chatbot_id, kind, value) VALUES ($1, 'organisation', 't1')`,
      [bot],
    );
    const v = await view();
    expect(v.reason).toBe('mixed');
    expect(v.poolPercent).toBe(20);
    expect(v.invitedCount).toBe(1); // the organisation isn't a person
  });

  it('the creator hears once a day per assistant, with the names batched (E2)', async () => {
    await ledger.setBudget(bot, 3, 1);
    await invite(1, 2, 3); // $1 each; person 3's dollar keeps the budget itself from running out
    await chat({ email: email(1) }, 1);
    await chat({ email: email(2) }, 1);
    expect((await chat({ email: email(1) }, 0.01)).reason).toBe('person_share'); // marked
    expect((await chat({ email: email(2) }, 0.01)).reason).toBe('person_share'); // marked
    await new Promise((r) => setTimeout(r, 50)); // the marks are written in the background
    const day = new Date('2026-12-04T10:00:00Z');
    expect(await warnings.sendShareNotes(day)).toBe(1);
    const note = emails.find((e) => e.subject.startsWith('Someone has used'))!;
    expect(note.to).toBe('owner@example.test');
    expect(note.body).toMatch(
      /^Person 1 and Person 2 used their share of "Test bot"\./,
    );
    // Nothing new: no second email; a new mark the same day waits for tomorrow.
    expect(await warnings.sendShareNotes(day)).toBe(0);
  });

  it('the 100% budget email says it is used up (E1)', async () => {
    await ledger.setBudget(bot, 1, 1);
    await chat({ visitorId: 'v' }, 1); // nobody invited: the whole budget
    await warnings.check({
      budgetId: (await ledger.openBudget(bot))!.id,
    });
    expect(emails.map((e) => e.subject)).toContain(
      '"Test bot" has used its budget',
    );
  });

  it('the nightly rebuild sets the split from its rows, and finds a broken one first', async () => {
    await ledger.setBudget(bot, 5, 1);
    await invite(1);
    await chat({ email: email(1) }, 1.25);
    expect(await ledger.ledgerDrift()).toEqual([]);
    await dataSource.query(`UPDATE budget_split_spend SET spent_micros = 7`);
    const drift = await ledger.ledgerDrift();
    expect(drift).toEqual([
      expect.objectContaining({ subject: 'split', field: 'spent' }),
    ]);
    await ledger.rebuild();
    expect(await ledger.ledgerDrift()).toEqual([]);
    const [row] = await dataSource.query(
      `SELECT spent_micros::float AS spent FROM budget_split_spend`,
    );
    expect(row.spent).toBe(1.25 * USD);
  });
});
