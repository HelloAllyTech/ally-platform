import {
  DEFAULT_CHECK_IN,
  type FollowUps,
} from 'src/chatbot/follow-ups/follow-ups';
import { WaHandledBy } from '../../enum/whatsapp.enum';
import { SendRequest } from '../outbound.types';
import { OutboundSenderService } from '../send/outbound-sender.service';
import { FollowUpsService } from '../uses/follow-ups.service';

/**
 * Good Bots phase 5, the Follow-ups lever end to end without a database: a session's end queues
 * the bot's check-ins (`FollowUpsService`), and the one outbound engine decides each when it is due
 * (`OutboundSenderService.attempt`), over a fake data source that answers its queries.
 */

const HOUR = 60 * 60 * 1000;
/** 2 pm in India (08:30 UTC): outside every quiet window. */
const AFTERNOON = new Date('2026-12-11T08:30:00Z');

const followUps = (over: Partial<FollowUps> = {}): FollowUps => ({
  checkIns: [{ ...DEFAULT_CHECK_IN }],
  nightMode: true,
  ...over,
});

const sessionEnd = {
  handledBy: WaHandledBy.RAG,
  retrievalMeta: {
    session: { key: 'calm', step: 'safety', move: 'answered', ended: true },
  },
};

describe('Follow-ups: queued when a session ends (FollowUpsService)', () => {
  const setup = (settings: Record<string, unknown> | null) => {
    const sender = {
      send: jest.fn(async (r: SendRequest) => ({
        status: 'queued' as const,
        notBefore: r.notBefore!,
        sendId: `s-${r.idempotencyKey}`,
      })),
    };
    const service = new FollowUpsService(sender as never);
    const run = (
      decision: Parameters<FollowUpsService['afterReply']>[0]['decision'],
      language: 'en' | 'hi' | 'hi-latn' = 'en',
    ) =>
      service.afterReply({
        chatbot: { id: 'bot', settings },
        contactId: 'contact',
        endedBy: 'wa-msg-1',
        decision,
        language,
        now: AFTERNOON,
      });
    return { sender, run };
  };

  it('queues each check-in its delay after the session ends, in the person’s language', async () => {
    const t = setup({
      followUps: followUps({
        checkIns: [
          { ...DEFAULT_CHECK_IN },
          {
            id: 'three_days',
            after: 'session',
            delayHours: 72,
            text: { en: 'Three days on: how is it going?' },
            templateName: 'check_in_later',
          },
        ],
      }),
    });
    const results = await t.run(sessionEnd, 'hi');
    expect(results).toHaveLength(2);
    expect(t.sender.send.mock.calls[0][0]).toEqual({
      chatbotId: 'bot',
      contactId: 'contact',
      purpose: 'bot_check_in',
      text: DEFAULT_CHECK_IN.text.hi,
      idempotencyKey: 'bot_check_in:wa-msg-1:next_day',
      notBefore: new Date(AFTERNOON.getTime() + 12 * HOUR),
    });
    // No Hindi text: English. A template goes along for outside the window.
    expect(t.sender.send.mock.calls[1][0]).toMatchObject({
      text: 'Three days on: how is it going?',
      template: { name: 'check_in_later', language: 'en' },
      idempotencyKey: 'bot_check_in:wa-msg-1:three_days',
      notBefore: new Date(AFTERNOON.getTime() + 72 * HOUR),
    });
  });

  it('queues nothing when the person stopped the session, after a crisis, or with follow-ups off', async () => {
    const on = setup({ followUps: followUps() });
    await on.run({
      ...sessionEnd,
      retrievalMeta: {
        session: { key: 'calm', step: 'safety', move: 'stop', ended: true },
      },
    });
    await on.run({ ...sessionEnd, handledBy: WaHandledBy.CRISIS });
    // A reply in the middle of a session.
    await on.run({
      handledBy: WaHandledBy.RAG,
      retrievalMeta: { session: { key: 'calm', step: 'plan' } },
    });
    expect(on.sender.send).not.toHaveBeenCalled();

    const off = setup({});
    expect(await off.run(sessionEnd)).toEqual([]);
    // An unreadable value is off too.
    const broken = setup({ followUps: { checkIns: [{ id: 'x' }] } });
    expect(await broken.run(sessionEnd)).toEqual([]);
    expect(off.sender.send).not.toHaveBeenCalled();
    expect(broken.sender.send).not.toHaveBeenCalled();
  });
});

// ── the engine, when a check-in is due ──────────────────────────────────────────────────────

interface World {
  settings: Record<string, unknown>;
  lastInbound: Date | null;
  consentStatus: string;
  consent: 'opted_in' | 'opted_out' | 'no_opt_in';
  atRisk: boolean;
  flagged: boolean;
  withPerson: boolean;
  wroteSince: boolean;
  template: boolean;
}

function engine(over: Partial<World> = {}, key = 'bot_check_in:m1:next_day') {
  const world: World = {
    settings: { followUps: followUps() },
    lastInbound: new Date(AFTERNOON.getTime() - 2 * HOUR),
    consentStatus: 'active',
    consent: 'no_opt_in',
    atRisk: false,
    flagged: false,
    withPerson: false,
    wroteSince: false,
    template: true,
    ...over,
  };
  const row = {
    id: 'send-1',
    idempotency_key: key,
    chatbot_id: 'bot',
    contact_id: 'contact',
    purpose: 'bot_check_in',
    entry_id: null,
    campaign_id: null,
    template_name: 'check_in_tomorrow',
    template_language: 'en',
    template_id: null,
    text: 'Checking in. How did your plan go?',
    variables: {},
    buttons: null,
    button_payloads: null,
    not_before: AFTERNOON,
    status: 'sending',
    skip_reason: null,
    deferred_for: null,
    failure_code: null,
    failure_reason: null,
    attempts: 1,
    provider_message_id: null,
    cost_estimate_micros: null,
    wa_message_id: null,
  };
  const outcome: { skipped?: string; deferredTo?: Date } = {};
  const query = jest.fn(async (sql: string, params: unknown[] = []) => {
    if (/SET status = 'sending'/.test(sql)) return [[row], 1];
    if (/SELECT settings FROM chatbots/.test(sql))
      return [{ settings: world.settings }];
    if (/FROM chatbot_contact_identities/.test(sql))
      return [
        {
          id: 'wa-contact',
          phone_e164: '+919800000000',
          bsuid: null,
          consent_status: world.consentStatus,
          blocked_at: null,
        },
      ];
    if (/safety_at > \$3/.test(sql)) return world.atRisk ? [{}] : [];
    if (/bool_or\(c\.safety_first_at/.test(sql))
      return [
        {
          flagged: world.flagged,
          with_person: world.withPerson,
          wrote_since: world.wroteSince,
        },
      ];
    if (/max\(m\."createdAt"\) AS at/.test(sql))
      return [{ at: world.lastInbound }];
    if (/SET status = 'skipped'/.test(sql)) {
      outcome.skipped = String(params[1]);
      return [];
    }
    if (/SET status = 'queued', not_before = \$2, deferred_for/.test(sql)) {
      outcome.deferredTo = params[1] as Date;
      return [];
    }
    if (/SELECT id FROM wa_conversations/.test(sql)) return [{ id: 't1' }];
    if (/INSERT INTO wa_messages/.test(sql)) return [{ id: 'wm1' }];
    return [];
  });
  const provider = {
    sendText: jest.fn(async () => ({ providerMessageId: 'wamid.text' })),
    sendTemplate: jest.fn(async () => ({ providerMessageId: 'wamid.tpl' })),
  };
  const templates = {
    findApproved: jest.fn(async () =>
      world.template
        ? {
            id: 'tpl',
            name: 'check_in_tomorrow',
            language: 'en',
            category: 'UTILITY',
            content: {
              name: 'check_in_tomorrow',
              language: 'en',
              category: 'UTILITY',
              body: 'Checking in after your session. How are you doing?',
              bodyExamples: [],
            },
          }
        : null,
    ),
  };
  const sender = new OutboundSenderService(
    { query } as never,
    {
      forChatbot: async () => ({
        businessNumberId: null,
        wabaId: 'waba',
        creds: {},
        settings: {},
      }),
    } as never,
    templates as never,
    { stateFor: jest.fn(async () => world.consent) } as never,
    provider as never,
  );
  const attempt = (now = AFTERNOON) => sender.attempt('send-1', now);
  return { attempt, provider, outcome, query };
}

describe('Follow-ups: when a check-in is due (the outbound engine)', () => {
  it('sends the text inside the 24-hour window, without needing an opt-in', async () => {
    const t = engine();
    const result = await t.attempt();
    expect(result.status).toBe('sent');
    expect(t.provider.sendText).toHaveBeenCalledWith(
      '+919800000000',
      'Checking in. How did your plan go?',
      {},
    );
    expect(t.provider.sendTemplate).not.toHaveBeenCalled();
  });

  it('outside the window sends its approved template, only to someone opted in', async () => {
    const closed = new Date(AFTERNOON.getTime() - 30 * HOUR);
    const optedIn = engine({ lastInbound: closed, consent: 'opted_in' });
    expect((await optedIn.attempt()).status).toBe('sent');
    expect(optedIn.provider.sendTemplate).toHaveBeenCalledTimes(1);
    expect(optedIn.provider.sendText).not.toHaveBeenCalled();

    const noOptIn = engine({ lastInbound: closed });
    expect(await noOptIn.attempt()).toMatchObject({
      status: 'skipped',
      reason: 'no_opt_in',
    });
    expect(noOptIn.provider.sendTemplate).not.toHaveBeenCalled();
  });

  it('outside the window with no template, skips it', async () => {
    const t = engine({
      lastInbound: new Date(AFTERNOON.getTime() - 30 * HOUR),
      consent: 'opted_in',
    });
    // The row was queued without a template.
    t.query.mockImplementationOnce(async () => [
      [
        {
          id: 'send-1',
          idempotency_key: 'bot_check_in:m1:next_day',
          chatbot_id: 'bot',
          contact_id: 'contact',
          purpose: 'bot_check_in',
          entry_id: null,
          template_name: null,
          text: 'Checking in.',
          variables: {},
          attempts: 1,
          status: 'sending',
        },
      ],
      1,
    ]);
    expect(await t.attempt()).toMatchObject({
      status: 'skipped',
      reason: 'window_closed_no_template',
    });
  });

  it.each([
    [
      'the person opted out (STOP)',
      { consentStatus: 'opted_out' },
      'opted_out',
    ],
    [
      'the ledger says opted out',
      { consent: 'opted_out' as const },
      'opted_out',
    ],
    ['the person wrote since', { wroteSince: true }, 'wrote_since'],
    ['a person has the chat', { withPerson: true }, 'with_a_person'],
    ['flagged at risk in the last 24 hours', { atRisk: true }, 'at_risk'],
    [
      'ever flagged at risk (resume rule: never)',
      { flagged: true },
      'crisis_hold',
    ],
  ])('skips it when %s', async (_why, over, reason) => {
    const t = engine(over as Partial<World>);
    expect(await t.attempt()).toMatchObject({ status: 'skipped', reason });
    expect(t.outcome.skipped).toBe(reason);
    expect(t.provider.sendText).not.toHaveBeenCalled();
    expect(t.provider.sendTemplate).not.toHaveBeenCalled();
  });

  it('after a flag, goes again only when the owner lets a flagged chat resume', async () => {
    const t = engine({
      flagged: true,
      settings: { followUps: followUps(), crisisResumeRule: 'after_idle' },
    });
    expect((await t.attempt()).status).toBe('sent');
  });

  it('drops a check-in its bot no longer has', async () => {
    const off = engine({ settings: {} });
    expect(await off.attempt()).toMatchObject({
      status: 'skipped',
      reason: 'switch_off',
    });
    const renamed = engine({}, 'bot_check_in:m1:some_other_check_in');
    expect(await renamed.attempt()).toMatchObject({ reason: 'switch_off' });
  });

  it('moves it to the end of quiet hours, in the bot’s time zone (IST by default)', async () => {
    // 11 pm in India.
    const late = new Date('2026-12-11T17:30:00Z');
    const t = engine({ lastInbound: new Date(late.getTime() - HOUR) });
    expect(await t.attempt(late)).toMatchObject({
      status: 'queued',
      deferredFor: 'quiet_hours',
    });
    // 8 am in India the next morning; the window is checked again then.
    expect(t.outcome.deferredTo).toEqual(new Date('2026-12-12T02:30:00Z'));
    expect(t.provider.sendText).not.toHaveBeenCalled();
  });

  it('keeps night mode’s 10 pm to 7 am even when its quiet hours are narrower', async () => {
    // 10:30 pm in India, before its own quiet hours (11 pm to 6 am) begin.
    const evening = new Date('2026-12-11T17:00:00Z');
    const narrow = { quietHours: { start: '23:00', end: '06:00' } };
    const night = engine({
      settings: { followUps: followUps(narrow) },
      lastInbound: new Date(evening.getTime() - HOUR),
    });
    expect(await night.attempt(evening)).toMatchObject({
      status: 'queued',
      deferredFor: 'quiet_hours',
    });
    // 7 am in India.
    expect(night.outcome.deferredTo).toEqual(new Date('2026-12-12T01:30:00Z'));

    const noNight = engine({
      settings: { followUps: followUps({ ...narrow, nightMode: false }) },
      lastInbound: new Date(evening.getTime() - HOUR),
    });
    expect((await noNight.attempt(evening)).status).toBe('sent');
  });
});
