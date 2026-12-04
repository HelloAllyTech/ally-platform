import { HttpException } from '@nestjs/common';
import { UsageChannel, UsageKind } from '../enum/billing.enum';
import { LimitsService } from '../service/limits.service';
import { usageHeaders, usageContext } from '../context/usage-context';

/**
 * The stage 6 credits gate in LimitsService, without a database: the kill switch, fail-closed
 * with a short grace when the ledger can't be read, the payer stamped on the run, and owner work
 * refused at a zero free balance with `credits_required`.
 */
describe('LimitsService: credits gate (stage 6)', () => {
  const context = () => ({
    runId: 'wamid.abc',
    chatbotId: 'bot-1',
    channel: UsageChannel.WHATSAPP,
    runKind: UsageKind.CUSTOMER_REPLY,
  });
  const make = (
    ledger: Record<string, jest.Mock>,
    plans: Record<string, jest.Mock> = {},
  ) =>
    new LimitsService(
      {} as never,
      plans as never,
      {} as never,
      undefined,
      ledger as never,
      {
        find: jest.fn().mockResolvedValue(null),
        resolve: jest.fn(),
      } as never,
    );
  const okLedger = () => ({
    switches: jest
      .fn()
      .mockResolvedValue({ enforcement: true, warningEmails: true }),
    feedHealthy: jest.fn().mockResolvedValue(true),
    feedBlocksSpend: jest.fn().mockResolvedValue(false),
    builderPayer: jest.fn().mockResolvedValue('acct-1'),
    pauseJob: jest.fn().mockResolvedValue(undefined),
    reserve: jest.fn().mockResolvedValue({
      ok: true,
      accountId: 'acct-1',
      reservationId: 'r',
      reused: false,
    }),
    accountFor: jest.fn().mockResolvedValue('acct-1'),
    freeBalanceOf: jest.fn().mockResolvedValue(0),
  });

  it('stamps the payer on the run, and ally-ai is told it', async () => {
    const ledger = okLedger();
    const ctx = context();
    expect(
      await make(ledger).checkTurn({
        chatbotId: 'bot-1',
        creatorUserId: 1,
        conversationKey: 'c',
        context: ctx,
      }),
    ).toBeNull();
    expect(ctx).toMatchObject({ payerAccountId: 'acct-1' });
    const header = usageContext.run(ctx, () =>
      usageHeaders('api/v1/agent/run'),
    );
    expect(JSON.parse(header['X-Ally-Usage'])).toMatchObject({
      payer_account_id: 'acct-1',
    });
  });

  it('a refused reservation blocks the turn (OUT_OF_CREDITS)', async () => {
    const ledger = okLedger();
    ledger.reserve.mockResolvedValue({
      ok: false,
      reason: 'budget_empty',
      accountId: 'acct-1',
    });
    expect(
      await make(ledger).checkTurn({
        chatbotId: 'bot-1',
        creatorUserId: 1,
        conversationKey: 'c',
        context: context(),
      }),
    ).toBe('out_of_credits');
  });

  it('fails closed when the ledger cannot be read, after a short grace', async () => {
    const ledger = okLedger();
    const limits = make(ledger);
    const input = {
      chatbotId: 'bot-1',
      creatorUserId: 1,
      conversationKey: 'c',
      context: context(),
    };
    // Never passed: closed at once.
    ledger.feedBlocksSpend.mockRejectedValueOnce(new Error('db down'));
    expect(await limits.checkTurn(input)).toBe('out_of_credits');
    // Passed a moment ago: answered within the grace.
    expect(await limits.checkTurn({ ...input, context: context() })).toBeNull();
    ledger.feedBlocksSpend.mockRejectedValueOnce(new Error('db down'));
    expect(await limits.checkTurn({ ...input, context: context() })).toBeNull();
    // Grace over: closed.
    const now = Date.now();
    jest.spyOn(Date, 'now').mockReturnValue(now + 61_000);
    ledger.feedBlocksSpend.mockRejectedValueOnce(new Error('db down'));
    expect(await limits.checkTurn({ ...input, context: context() })).toBe(
      'out_of_credits',
    );
    jest.restoreAllMocks();
  });

  it('the owner testing at $0 is owner_credits; owner work is refused with credits_required', async () => {
    const ledger = okLedger();
    ledger.reserve.mockResolvedValue({
      ok: false,
      reason: 'free_balance_empty',
      accountId: 'acct-1',
    });
    const limits = make(ledger);
    expect(
      await limits.checkTurn({
        chatbotId: 'bot-1',
        creatorUserId: 1,
        conversationKey: 'c',
        context: {
          ...context(),
          channel: UsageChannel.OWNER,
          runKind: UsageKind.TRY_IT,
        },
      }),
    ).toBe('owner_credits');
    await expect(
      limits.assertOwnerRun(1, 'setup:x', 'setup'),
    ).rejects.toMatchObject({
      response: expect.objectContaining({ errorCode: 'credits_required' }),
    });
    await expect(
      limits.assertOwnerRun(1, 'setup:x', 'setup'),
    ).rejects.toBeInstanceOf(HttpException);
  });

  // FX2 M4 (TF3): owner work started with any balance above $0 and could go on spending.
  it('owner work inside a request reserves its estimate on the request’s run id, and is refused when the reservation is', async () => {
    const ledger = okLedger();
    ledger.freeBalanceOf.mockResolvedValue(10_000); // a cent: above $0, below a checkup's estimate
    ledger.reserve.mockResolvedValue({
      ok: false,
      reason: 'free_balance_empty',
      accountId: 'acct-1',
    });
    const limits = make(ledger);
    const ctx = {
      chatbotId: 'bot-1',
      channel: UsageChannel.OWNER,
      runKind: UsageKind.CHECKUP,
    } as Record<string, unknown>;
    await expect(
      usageContext.run(ctx as never, () =>
        limits.assertOwnerRun(1, 'checkup:x', 'checkup'),
      ),
    ).rejects.toMatchObject({
      response: expect.objectContaining({ errorCode: 'credits_required' }),
    });
    expect(ledger.reserve).toHaveBeenCalledWith(
      expect.objectContaining({
        funding: 'free',
        estimateMicros: 60_000,
        chatbotId: 'bot-1',
        creatorUserId: 1,
        runId: ctx.runId,
      }),
    );
    // The request's usage settles against the same reservation.
    expect(typeof ctx.runId).toBe('string');
  });

  it('owner work that can reserve goes ahead, with the payer stamped on the request', async () => {
    const ledger = okLedger();
    const limits = make(ledger);
    const ctx = { chatbotId: 'bot-1', channel: UsageChannel.OWNER } as Record<
      string,
      unknown
    >;
    await usageContext.run(ctx as never, () =>
      limits.assertOwnerRun(1, 'setup:x', 'setup'),
    );
    expect(ctx.payerAccountId).toBe('acct-1');
  });

  // FX2 D1 (decided 3 Dec): with credits on, seats decide who may chat; nothing else does.
  describe('seats with credits on (FX2 D1)', () => {
    const seatTurn = () => ({
      chatbotId: 'bot-1',
      creatorUserId: 1,
      conversationKey: 'c',
      context: {
        runId: 'r-seat',
        chatbotId: 'bot-1',
        channel: UsageChannel.BOT_PAGE,
        runKind: UsageKind.CUSTOMER_REPLY,
        audience: 'seat' as const,
        seatEmail: 'cust@example.test',
      },
    });
    const plansWith = (seat: unknown, seatsRequired = true) => ({
      planOf: jest.fn().mockResolvedValue({
        plan: { seatsRequired },
        subscription: { status: 'active' },
      }),
      seatOrFreeSeat: jest.fn().mockResolvedValue(seat),
    });

    it('an invited person with no seat and none free: no_seat, nothing reserved', async () => {
      const ledger = okLedger();
      const v = await make(ledger, plansWith(null)).checkTurn(
        seatTurn() as never,
      );
      expect(v).toBe('no_seat');
      expect(ledger.reserve).not.toHaveBeenCalled();
    });

    it('a lapsed seat stops chat', async () => {
      const ledger = okLedger();
      const v = await make(
        ledger,
        plansWith({ status: 'lapsed', kind: 'extra' }),
      ).checkTurn(seatTurn() as never);
      expect(v).toBe('no_seat');
    });

    it('a usable seat chats, paid from the budget; its message limit is not counted', async () => {
      const ledger = okLedger();
      const plans = plansWith({
        status: 'active',
        kind: 'included',
        messagesPerMonth: 1,
      });
      const v = await make(ledger, plans).checkTurn(seatTurn() as never);
      expect(v).toBeNull();
      expect(ledger.reserve).toHaveBeenCalledWith(
        expect.objectContaining({ funding: 'budget' }),
      );
    });

    it('a plan that needs no seats (internal): no seat check', async () => {
      const ledger = okLedger();
      const plans = plansWith(null, false);
      expect(
        await make(ledger, plans).checkTurn(seatTurn() as never),
      ).toBeNull();
      expect(plans.seatOrFreeSeat).not.toHaveBeenCalled();
    });

    it('public and WhatsApp customers are not seats', async () => {
      const ledger = okLedger();
      const plans = plansWith(null);
      const turn = seatTurn();
      const customer = {
        ...turn,
        context: { ...turn.context, audience: 'customer' as const },
      };
      expect(await make(ledger, plans).checkTurn(customer as never)).toBeNull();
      expect(plans.seatOrFreeSeat).not.toHaveBeenCalled();
    });

    it('a failing seat check lets the message through (fails open, like every limit)', async () => {
      const ledger = okLedger();
      const plans = {
        planOf: jest.fn().mockRejectedValue(new Error('db down')),
        seatOrFreeSeat: jest.fn(),
      };
      expect(
        await make(ledger, plans).checkTurn(seatTurn() as never),
      ).toBeNull();
    });
  });

  it('with enforcement switched off, the CR1 checks run instead', async () => {
    const ledger = okLedger();
    ledger.switches.mockResolvedValue({
      enforcement: false,
      warningEmails: true,
    });
    const limits = make(ledger);
    const legacy = jest
      .spyOn(limits, 'legacyCheckTurn')
      .mockResolvedValue(null);
    await limits.checkTurn({
      chatbotId: 'bot-1',
      creatorUserId: 1,
      conversationKey: 'c',
      context: context(),
    });
    expect(legacy).toHaveBeenCalled();
    expect(ledger.reserve).not.toHaveBeenCalled();
  });

  describe('a stopped usage feed (feed_off)', () => {
    const ownerContext = () => ({
      ...context(),
      channel: UsageChannel.OWNER,
      runKind: UsageKind.TRY_IT,
    });

    it('blocks a turn with its real reason stamped, never as out of credits', async () => {
      const ledger = okLedger();
      ledger.feedBlocksSpend.mockResolvedValue(true);
      const ctx = ownerContext();
      expect(
        await make(ledger).checkTurn({
          chatbotId: 'bot-1',
          creatorUserId: 1,
          conversationKey: 'c',
          context: ctx,
        }),
      ).toBe('owner_credits');
      expect(ctx).toMatchObject({ creditBlockReason: 'feed_off' });
      expect(ledger.reserve).not.toHaveBeenCalled();
    });

    it("owner work is refused with the feed message, not 'contact Ally for credits'", async () => {
      const ledger = okLedger();
      ledger.freeBalanceOf.mockResolvedValue(20_000_000);
      ledger.feedBlocksSpend.mockResolvedValue(true);
      const error = await make(ledger)
        .assertOwnerRun(1, 'setup:x', 'setup')
        .catch((e: HttpException) => e);
      const body = (error as HttpException).getResponse() as Record<
        string,
        string
      >;
      expect(body.reason).toBe('feed_off');
      expect(body.message).toMatch(
        /usage tracking is temporarily unavailable/i,
      );
      expect(body.message).not.toMatch(/contact ally|credits to your account/i);
    });

    it('background indexing pauses with reason feed_off', async () => {
      const ledger = okLedger();
      ledger.freeBalanceOf.mockResolvedValue(20_000_000);
      ledger.feedBlocksSpend.mockResolvedValue(true);
      const gate = await make(ledger).backgroundGate({
        kind: 'indexing',
        subjectId: 'doc-1',
        creatorUserId: 2,
        chatbotId: 'bot-1',
        runKey: 'k',
        ownerRunKind: 'indexing',
        payload: { documentId: 'doc-1' },
      });
      expect(gate).toEqual({ ok: false, paused: true, reason: 'feed_off' });
      expect(ledger.pauseJob).toHaveBeenCalledWith(
        expect.objectContaining({ reason: 'feed_off' }),
      );
    });

    it('a no-payer pause says so', async () => {
      const ledger = okLedger();
      ledger.builderPayer.mockResolvedValue(null);
      const gate = await make(ledger).backgroundGate({
        kind: 'indexing',
        subjectId: 'doc-1',
        creatorUserId: null,
        chatbotId: 'bot-1',
        runKey: 'k',
        ownerRunKind: 'indexing',
        payload: {},
      });
      expect(gate).toMatchObject({ paused: true, reason: 'no_payer' });
    });

    it('not blocking (local): the run goes ahead, its cost marked unrecorded', async () => {
      const ledger = okLedger();
      ledger.feedHealthy.mockResolvedValue(false);
      ledger.feedBlocksSpend.mockResolvedValue(false);
      const ctx = context();
      expect(
        await make(ledger).checkTurn({
          chatbotId: 'bot-1',
          creatorUserId: 1,
          conversationKey: 'c',
          context: ctx,
        }),
      ).toBeNull();
      expect(ctx).toMatchObject({
        payerAccountId: 'acct-1',
        costUnrecorded: true,
      });
    });
  });
});
