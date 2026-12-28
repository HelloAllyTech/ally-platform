import { DataSource } from 'typeorm';
import { CryptoService } from 'src/common/service/crypto.service';
import { ModelCall } from 'src/llm/entity/model-call.entity';
import { ModelRouterKeyService } from 'src/llm/router/model-router-key.service';
import { ModelRouterSettingsService } from 'src/llm/router/model-router-settings.service';
import { OwnKeyService } from 'src/llm/router/own-key.service';
import { ModelCallService } from 'src/llm/service/model-call.service';
import {
  closeTestDataSource,
  describePg,
  openTestDataSource,
  resetTables,
  seedChatbot,
} from '../../whatsapp/shared-store/test/shared-store.pg';
import { UsageChannel, UsageKind } from '../enum/billing.enum';
import { BillingAuditService } from '../service/billing-audit.service';
import { CapAlertService } from '../service/cap-alert.service';
import { EndPersonService } from '../service/end-person.service';
import { LedgerService } from '../service/ledger.service';
import { LimitsService } from '../service/limits.service';
import { UsageEventService } from '../service/usage-event.service';
import { WalletService } from '../service/wallet.service';
import { BILLING_ENTITIES } from './billing-entities';

const USD = 1_000_000;
/** A fake key, never a real one: the key search looks for it everywhere. */
const FAKE_KEY = 'sk-or-v1-FAKEOWNKEYdoNotUse0000000000000000abcd';

/**
 * MESH2 on real Postgres, with `MESH_WALLET_ENABLED` on: each cap stops a turn (and the crisis
 * classifier still records and is charged past it), alerts fire once per threshold per period,
 * an own key draws no credits but counts toward caps, a failing key refuses, Ally pays crisis on an
 * own-key account, the report matches the call log and the ledger to the micro, the key is never
 * stored or returned in the clear, and with the switch off nothing changes.
 */
describePg('MESH2: caps, own key and usage (Postgres)', () => {
  let dataSource: DataSource;
  let usage: UsageEventService;
  let ledger: LedgerService;
  let limits: LimitsService;
  let wallet: WalletService;
  let alerts: CapAlertService;
  let calls: ModelCallService;
  let bot: string;
  const emails: Array<{ subject: string; body: string }> = [];
  const savedEnv = process.env.MESH_WALLET_ENABLED;

  beforeAll(async () => {
    dataSource = await openTestDataSource([...BILLING_ENTITIES, ModelCall]);
    usage = new UsageEventService(dataSource, { emit: () => true } as never);
    ledger = new LedgerService(
      dataSource,
      usage,
      new BillingAuditService(dataSource),
      { emit: () => true } as never,
    );
    usage.addListener(ledger);
    limits = new LimitsService(ledger, new EndPersonService(dataSource));
    wallet = new WalletService(dataSource, usage);
    alerts = new CapAlertService(
      dataSource,
      ledger,
      {
        sendEmail: async (mail: { subject: string; body: string }) => {
          emails.push(mail);
        },
      } as never,
      { emit: () => true } as never,
    );
    calls = new ModelCallService(dataSource);
  });
  afterAll(async () => {
    process.env.MESH_WALLET_ENABLED = savedEnv;
    await dataSource.query(
      `TRUNCATE spend_caps, cap_spend, account_model_keys, model_calls`,
    );
    await closeTestDataSource(dataSource);
  });

  beforeEach(async () => {
    process.env.MESH_WALLET_ENABLED = 'true';
    await resetTables(dataSource);
    await dataSource.query(
      `TRUNCATE usage_events, billing_audit, cost_alerts, credit_grants, chatbot_budgets,
                credit_reservations, end_person_spend, end_person_identities, end_persons,
                credit_warnings, credit_paused_jobs, billing_accounts, budget_split_spend,
                spend_caps, cap_spend, account_model_keys, model_calls,
                in_app_notifications, users CASCADE`,
    );
    await dataSource.query(
      `INSERT INTO users (id, email, name, status, username, tenant_id)
       VALUES (1, 'one@example.test', 'One', 'active', 'one', 't1')`,
    );
    bot = await seedChatbot(dataSource);
    ledger.invalidate();
    emails.length = 0;
    await ledger.grant(
      { userId: 1, amountUsd: 10, kind: 'grant', note: 'test' },
      99,
    );
    await ledger.setBudget(bot, 5, 1);
  });

  const account = async () => (await ledger.findAccount(1))!;
  let run = 0;
  const spend = (micros: number, over: Record<string, unknown> = {}) =>
    usage.record({
      runId: `spend-${++run}`,
      kind: UsageKind.CUSTOMER_REPLY,
      channel: UsageChannel.WHATSAPP,
      chatbotId: bot,
      fixedCostMicros: micros,
      ...over,
    } as never);
  const turn = (conversationId = 'conv-1') => {
    const context = {
      runId: `turn-${++run}`,
      chatbotId: bot,
      conversationId,
      channel: UsageChannel.WHATSAPP,
      runKind: UsageKind.CUSTOMER_REPLY,
    } as Record<string, unknown>;
    return limits
      .checkTurn({
        chatbotId: bot,
        creatorUserId: 1,
        conversationKey: conversationId,
        context: context as never,
      } as never)
      .then((verdict) => ({ verdict, reason: context.creditBlockReason }));
  };
  const capSpend = async (subject: string, id: string, period: string) => {
    const [row] = await dataSource.query(
      `SELECT coalesce(sum(spent_micros), 0) AS s FROM cap_spend
        WHERE subject_type = $1 AND subject_id = $2 AND period_kind = $3`,
      [subject, id, period],
    );
    return Number(row.s);
  };
  /** FX2 M2: a blocked turn's crisis classifier is never refused, and is charged. */
  const crisisPastTheCap = async () => {
    const event = await spend(3_000, {
      kind: UsageKind.CRISIS_CHECK_BLOCKED,
      task: 'whatsapp-crisis-classify',
    });
    expect(event).not.toBeNull();
    expect(Number(event!.chargedMicros)).toBe(3_000);
  };

  it('existing accounts: no cap until one is set, so turns run as today', async () => {
    await spend(4 * USD);
    expect((await turn()).verdict).toBeNull();
  });

  it('with the switch off, a cap set earlier changes nothing', async () => {
    await wallet.setCap('account', await account(), 'month', 0.05, 1);
    await spend(50_000);
    process.env.MESH_WALLET_ENABLED = '';
    expect((await turn()).verdict).toBeNull();
  });

  it.each([
    ['account', 'month'],
    ['account', 'quarter'],
    ['bot', 'month'],
  ] as const)(
    'the %s %s cap stops the bot; crisis still gets through',
    async (subject, period) => {
      const id = subject === 'account' ? await account() : bot;
      await wallet.setCap(subject, id, period, 0.05, 1);
      await spend(40_000);
      expect(await capSpend(subject, id, period)).toBe(40_000);
      const { verdict, reason } = await turn();
      expect(verdict).not.toBeNull();
      expect(reason).toBe(subject === 'account' ? 'account_cap' : 'bot_cap');
      await crisisPastTheCap();
      expect(await capSpend(subject, id, period)).toBe(43_000);
    },
  );

  it('the conversation ceiling stops one long chat, not the next one', async () => {
    await wallet.setCap('bot', bot, 'conversation', 0.05, 1);
    await spend(40_000, { conversationId: 'conv-long' });
    const long = await turn('conv-long');
    expect(long.reason).toBe('conversation_cap');
    const fresh = await turn('conv-new');
    expect(fresh.reason ?? null).toBeNull();
    expect(fresh.verdict).toBeNull();
    await crisisPastTheCap();
  });

  it.each([
    ['account', 'month'],
    ['account', 'quarter'],
    ['bot', 'month'],
  ] as const)(
    'a %s %s limit at or below what is already spent asks first (FX17 A4, T17-5)',
    async (subject, period) => {
      const id = subject === 'account' ? await account() : bot;
      await spend(140_000);
      await expect(
        wallet.setCap(subject, id, period, 0.05, 1),
      ).rejects.toMatchObject({
        response: expect.objectContaining({
          errorCode: 'limit_below_spend',
          details: expect.objectContaining({
            belowSpend: true,
            spentMicros: 140_000,
            capMicros: 50_000,
          }),
        }),
      });
      // Nothing saved until the builder says yes.
      expect((await turn()).verdict).toBeNull();
      await wallet.setCap(subject, id, period, 0.05, 1, {
        acceptBelowSpend: true,
      });
      expect((await turn()).verdict).not.toBeNull();
      // Above the spend, no question.
      await wallet.setCap(subject, id, period, 1, 1);
    },
  );

  it('a limit below one reply is refused', async () => {
    await expect(
      wallet.setCap('bot', bot, 'conversation', 0.01, 1),
    ).rejects.toThrow('at least $0.05');
  });

  // FX20 G1 guard (T20-9): the refusal and the 100% alert are one event.
  it('a refusal at the bot limit sends the 100% alert at once, below 100% spent, once', async () => {
    await wallet.setCap('bot', bot, 'month', 0.05, 1);
    await spend(0.045 * USD);
    const refused = await turn();
    expect(refused.reason).toBe('bot_cap');
    const acc = await account();
    const sent = await alerts.check(acc, bot, new Date(), { refused: 'bot' });
    expect(sent.map((a) => [a.kind, a.percent])).toEqual([['bot_month', 100]]);
    expect(
      await alerts.check(acc, bot, new Date(), { refused: 'bot' }),
    ).toEqual([]);
  });

  // FX20 G6 guard (M12-20): a failed limit email is tried again; the mark follows the send.
  it('a failed alert email leaves the threshold unsent, and the next check sends it', async () => {
    const failing = new CapAlertService(
      dataSource,
      ledger,
      {
        sendEmail: async () => {
          throw new Error('ses down');
        },
      } as never,
      { emit: () => true } as never,
    );
    const acc = await account();
    await wallet.setCap('account', acc, 'month', 1, 1);
    await spend(0.55 * USD);
    await expect(failing.check(acc, bot)).rejects.toThrow('ses down');
    expect((await alerts.check(acc, bot)).map((a) => a.percent)).toEqual([50]);
  });

  // FX20 G2 guard (M12-12): a reply holds the bot's measured cost, not the flat worst case.
  it('a reply holds the recent cost per reply, so a conversation limit is not refused early', async () => {
    for (let i = 0; i < 4; i++)
      await spend(0.004 * USD, { conversationId: `old-${i}` });
    const hold = await ledger.replyEstimateMicros(bot);
    expect(hold).toBeGreaterThanOrEqual(0.004 * USD);
    expect(hold).toBeLessThan(0.02 * USD);
  });

  it('alerts fire once at 50, 80 and 100%, not again in the same period', async () => {
    const acc = await account();
    await wallet.setCap('account', acc, 'month', 1, 1);
    await spend(0.55 * USD);
    expect((await alerts.check(acc, bot)).map((a) => a.percent)).toEqual([50]);
    expect(await alerts.check(acc, bot)).toEqual([]);
    await spend(0.3 * USD);
    expect((await alerts.check(acc, bot)).map((a) => a.percent)).toEqual([80]);
    await spend(0.2 * USD);
    expect((await alerts.check(acc, bot)).map((a) => a.percent)).toEqual([100]);
    expect(await alerts.check(acc, bot)).toEqual([]);
    expect(emails).toHaveLength(3);
    const [bell] = await dataSource.query(
      `SELECT count(*)::int AS n FROM in_app_notifications WHERE type = 'spend_cap'`,
    );
    expect(bell.n).toBe(3);
  });

  describe('own key', () => {
    const payWithOwnKey = async (failing = false) => {
      const acc = await account();
      await dataSource.query(
        `UPDATE billing_accounts SET funding_mode = 'own_key' WHERE id = $1`,
        [acc],
      );
      await dataSource.query(
        `INSERT INTO account_model_keys (account_id, key_enc, last4, tested_at, failing_since)
         VALUES ($1, 'mrenc:v1:x', 'abcd', now(), $2)`,
        [acc, failing ? new Date() : null],
      );
      return acc;
    };

    it('a model call on the own key draws no credits, and still counts toward caps', async () => {
      const acc = await payWithOwnKey();
      const before = await ledger.freeBalanceOf(acc);
      const budget = (await ledger.openBudget(bot))!;
      const event = await usage.record({
        runId: 'own-1',
        kind: UsageKind.CUSTOMER_REPLY,
        channel: UsageChannel.WHATSAPP,
        chatbotId: bot,
        payerAccountId: acc,
        provider: 'openrouter',
        model: 'openai/gpt-5.4-mini',
        reportedCostMicros: 2_000,
        keySource: 'own',
      });
      expect(Number(event!.chargedMicros)).toBe(0);
      expect(Number(event!.costMicros)).toBe(2_000);
      expect(await ledger.freeBalanceOf(acc)).toBe(before);
      expect((await ledger.openBudget(bot))!.spent).toBe(budget.spent);
      expect(await capSpend('account', acc, 'month')).toBe(2_000);
    });

    it('Ally pays the crisis check on an own-key account', async () => {
      const acc = await payWithOwnKey();
      const event = await spend(3_000, {
        kind: UsageKind.CRISIS_CHECK,
        task: 'whatsapp-crisis-classify',
        payerAccountId: acc,
      });
      // Settled in the same transaction: the stored row, not the inserted one.
      const [row] = await dataSource.query(
        `SELECT "chargedMicros", funding FROM usage_events WHERE id = $1`,
        [event!.id],
      );
      expect(Number(row.chargedMicros)).toBe(0);
      expect(row.funding).toBe('ally');
      expect(await capSpend('account', acc, 'month')).toBe(0);
    });

    it('a key OpenRouter refused stops the bot until it passes again', async () => {
      await payWithOwnKey(true);
      expect((await turn()).reason).toBe('own_key_failing');
    });

    it('the key is never stored, returned or audited in the clear', async () => {
      const acc = await account();
      const config = {
        get: (name: string) =>
          name === 'MODEL_ROUTER_CREDENTIALS_ENCRYPTION_KEY'
            ? 'a'.repeat(64)
            : name === 'MODEL_ROUTER_ENABLED'
              ? 'true'
              : undefined,
      };
      const keys = new ModelRouterKeyService(
        config as never,
        {} as never,
        new CryptoService({} as never),
      );
      jest.spyOn(keys, 'testKey').mockResolvedValue({
        ok: true,
        limit: null,
        usage: 0,
        remaining: null,
      });
      const settings = new ModelRouterSettingsService(
        config as never,
        {} as never,
        dataSource,
        undefined,
        keys,
      );
      const own = new OwnKeyService(
        dataSource,
        keys,
        settings,
        new BillingAuditService(dataSource),
      );
      const saved = await own.save(acc, FAKE_KEY, 1);
      const funded = await own.setFunding(acc, 'own_key', 1);
      const answers = JSON.stringify([saved, funded, await own.status(acc)]);
      expect(answers).not.toContain(FAKE_KEY);
      expect(answers).toContain('abcd');
      const stored = JSON.stringify(
        await dataSource.query(
          `SELECT k.*, a.* FROM account_model_keys k JOIN billing_accounts a ON a.id = k.account_id`,
        ),
      );
      expect(stored).not.toContain(FAKE_KEY);
      const audit = JSON.stringify(
        await dataSource.query(`SELECT * FROM billing_audit`),
      );
      expect(audit).not.toContain(FAKE_KEY);
      // It decrypts back for the router, in memory only.
      expect(await settings.ownKeyPlainFor(acc)).toBe(FAKE_KEY);
    });
  });

  it('the usage report matches the ledger and the call log to the micro', async () => {
    const acc = await account();
    const ids = [
      '11111111-1111-4111-8111-111111111111',
      '22222222-2222-4222-8222-222222222222',
    ];
    for (const [i, id] of ids.entries()) {
      await usage.record({
        runId: `routed-${i}`,
        kind: UsageKind.CUSTOMER_REPLY,
        channel: UsageChannel.WHATSAPP,
        chatbotId: bot,
        payerAccountId: acc,
        provider: 'openrouter',
        model: 'openai/gpt-5.4-mini',
        reportedCostMicros: 1_000 + i,
        keySource: 'ally',
        modelCallId: id,
        task: 'whatsapp-agent-step',
      });
      await calls.record({
        id,
        job: 'whatsapp-agent-step',
        route: 'openrouter',
        chatbotId: bot,
        keySource: 'ally',
        costUsd: 0.5,
        ok: true,
      });
    }
    await spend(500, { kind: UsageKind.WHATSAPP, payerAccountId: acc });

    const report = await wallet.usageReport(acc);
    const [ledgerSum] = await dataSource.query(
      `SELECT sum(coalesce("chargedMicros", "costMicros"))::float AS s FROM usage_events
        WHERE "payerAccountId" = $1`,
      [acc],
    );
    expect(report.totalMicros).toBeCloseTo(ledgerSum.s, 3);
    // OpenRouter's fee on Ally credits (decision 2): 5.5%, at cost.
    expect(report.totalMicros).toBeCloseTo(1_055 + 1_056.055 + 500, 3);
    const matched = await dataSource.query(
      `SELECT m.cost_micros::float AS logged, e."costMicros"::float AS charged_cost
         FROM model_calls m JOIN usage_events e ON e."modelCallId" = m.id`,
    );
    expect(matched).toHaveLength(2);
    for (const row of matched) {
      // FX21 TA-29: the call log keeps the ledger's fraction of a micro, no longer rounded.
      expect(row.logged).toBeCloseTo(row.charged_cost, 3);
    }
    expect(report.byGroup.map((g) => g.group).sort()).toEqual([
      'answering',
      'whatsapp',
    ]);
    expect(report.biggest).toMatchObject({
      chatbotId: bot,
      group: 'answering',
    });
  });
});
