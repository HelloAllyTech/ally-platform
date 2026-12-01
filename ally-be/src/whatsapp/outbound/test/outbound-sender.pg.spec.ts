import { DataSource } from 'typeorm';
import { ChatbotConversation } from 'src/chatbot/entity/chatbot-conversation.entity';
import { ChatbotMessage } from 'src/chatbot/entity/chatbot-message.entity';
import { ConversationService } from 'src/chatbot/service/conversation.service';
import { MetaGraphError } from '../../provider/meta-whatsapp.provider';
import {
  closeTestDataSource,
  describePg,
  openTestDataSource,
  resetTables,
  seedChatbot,
} from '../../shared-store/test/shared-store.pg';
import { recordedWebhook } from '../../test/fixtures/recorded';
import { failedSendReason } from '../../wa-a-copy';
import { ConsentLedgerService } from '../contacts/consent-ledger.service';
import { OutboundNumberService } from '../outbound-number.service';
import { SendRequest } from '../outbound.types';
import { OutboundSenderService } from '../send/outbound-sender.service';
import { MessageTemplatesService } from '../templates/message-templates.service';

const WABA = '102290129340398';
const NO_QUIET = { outbound: { quietHours: { start: '00:00', end: '00:00' } } };

describePg('WA-B OutboundSender (Postgres)', () => {
  let ds: DataSource;
  let chatbotId: string;
  let contactId: string;
  let ledger: ConsentLedgerService;
  let templates: MessageTemplatesService;
  let sender: OutboundSenderService;
  let numberSettings: Record<string, unknown>;
  let sent = 0;
  const provider = {
    listTemplates: jest.fn(async () => recordedWebhook('template-list').data),
    sendTemplate: jest.fn(async () => ({
      providerMessageId: `wamid.t${++sent}`,
    })),
    sendText: jest.fn(async () => ({ providerMessageId: `wamid.x${++sent}` })),
    sendInteractive: jest.fn(async () => ({
      providerMessageId: `wamid.i${++sent}`,
    })),
  };
  const credits = {
    creditsAvailable: jest.fn(async () => ({ available: true })),
  };

  beforeAll(async () => {
    ds = await openTestDataSource();
  });
  afterAll(() => closeTestDataSource(ds));

  beforeEach(async () => {
    await resetTables(ds);
    await ds.query(
      `TRUNCATE wa_message_templates, wa_outbound_sends, contact_consents`,
    );
    jest.clearAllMocks();
    provider.sendTemplate.mockImplementation(async () => ({
      providerMessageId: `wamid.t${++sent}`,
    }));
    credits.creditsAvailable.mockResolvedValue({ available: true });
    chatbotId = await seedChatbot(ds);
    await ds.query(`UPDATE chatbots SET settings = $2 WHERE id = $1`, [
      chatbotId,
      JSON.stringify(NO_QUIET),
    ]);
    numberSettings = {};
    const numbers = {
      forChatbot: async () => ({
        businessNumberId: null,
        wabaId: WABA,
        creds: {},
        settings: numberSettings,
      }),
    } as unknown as OutboundNumberService;
    ledger = new ConsentLedgerService(ds);
    templates = new MessageTemplatesService(ds, numbers, provider as never);
    await templates.sync(chatbotId);
    sender = new OutboundSenderService(
      ds,
      numbers,
      templates,
      ledger,
      provider as never,
      undefined,
      credits as never,
    );
    await ds.query(
      `INSERT INTO wa_contacts (phone_e164, phone_last4, consent_status) VALUES ('919800000011', '0011', 'granted')`,
    );
    const conversations = new ConversationService(
      ds,
      ds.getRepository(ChatbotConversation),
      ds.getRepository(ChatbotMessage),
    );
    contactId = (
      await conversations.resolveContact(
        { chatbotId },
        'whatsapp' as never,
        '919800000011',
        { verified: true },
      )
    ).id;
    await ledger.record({
      chatbotId,
      contactId,
      kind: 'opt_in',
      purposes: ['reminder', 'confirmation'],
      how: 'owner',
      statement: 'x',
    });
  });

  const reminder = (over: Partial<SendRequest> = {}): SendRequest => ({
    chatbotId,
    contactId,
    purpose: 'reminder',
    template: { name: 'appointment_reminder', language: 'en' },
    variables: { '1': 'Priya', '2': 'Tue 1 Dec', '3': '4:00 pm' },
    buttonPayloads: ['outbound:a', 'outbound:b', 'outbound:c'],
    idempotencyKey: `reminder:${Math.random()}`,
    ...over,
  });

  const inboundAgo = async (ms: number) => {
    const [c] = await ds.query(
      `INSERT INTO chatbot_conversations (id, chatbot_id, contact_id, channel, started_at, last_message_at)
       VALUES (gen_random_uuid(), $1, $2, 'whatsapp', now(), now()) RETURNING id`,
      [chatbotId, contactId],
    );
    await ds.query(
      `INSERT INTO chatbot_messages (conversation_id, channel, direction, role, text, "createdAt")
       VALUES ($1, 'whatsapp', 'inbound', 'user', 'hi', $2)`,
      [c.id, new Date(Date.now() - ms)],
    );
    return c.id as string;
  };

  it('sends an approved template outside the window, and records it for the Inbox', async () => {
    const result = await sender.send(reminder());
    expect(result).toMatchObject({
      status: 'sent',
      providerMessageId: 'wamid.t' + sent,
      costEstimateMicros: 0,
    });
    expect(provider.sendTemplate).toHaveBeenCalledWith(
      '919800000011',
      expect.objectContaining({
        name: 'appointment_reminder',
        language: 'en',
        components: expect.arrayContaining([
          {
            type: 'body',
            parameters: [
              { type: 'text', text: 'Priya' },
              { type: 'text', text: 'Tue 1 Dec' },
              { type: 'text', text: '4:00 pm' },
            ],
          },
          expect.objectContaining({
            type: 'button',
            index: '0',
            parameters: [{ type: 'payload', payload: 'outbound:a' }],
          }),
        ]),
      }),
      {},
    );
    const [message] = await ds.query(
      `SELECT body, handled_by, status, provider_message_id FROM wa_messages`,
    );
    expect(message).toMatchObject({
      handled_by: 'outbound',
      status: 'sent',
      provider_message_id: (result as { providerMessageId: string })
        .providerMessageId,
    });
    expect(message.body).toContain(
      'Hi Priya, this is a reminder of your appointment on Tue 1 Dec at 4:00 pm.',
    );
  });

  it('a retry with the same key never sends twice', async () => {
    const request = reminder({
      idempotencyKey: 'reminder:entry-1:2026-12-01T16:00',
    });
    const first = await sender.send(request);
    const again = await sender.send(request);
    expect(again).toEqual(first);
    expect(provider.sendTemplate).toHaveBeenCalledTimes(1);
  });

  it('sends free text inside the window, and skips it outside', async () => {
    const text = reminder({
      template: undefined,
      text: 'See you tomorrow at 4 pm.',
    });
    expect(await sender.send(text)).toMatchObject({
      status: 'skipped',
      reason: 'window_closed_no_template',
    });
    await inboundAgo(60 * 60_000);
    expect(await sender.send({ ...text, idempotencyKey: 'k2' })).toMatchObject({
      status: 'sent',
      costEstimateMicros: 0,
    });
    expect(provider.sendText).toHaveBeenCalledWith(
      '919800000011',
      'See you tomorrow at 4 pm.',
      {},
    );
  });

  it('needs an approved template', async () => {
    await ds.query(
      `UPDATE wa_message_templates SET status = 'paused' WHERE name = 'appointment_reminder'`,
    );
    expect(await sender.send(reminder())).toMatchObject({
      status: 'skipped',
      reason: 'template_not_approved',
    });
    expect(
      await sender.send(
        reminder({ template: { name: 'booking_confirmed', language: 'en' } }),
      ),
    ).toMatchObject({
      status: 'skipped',
      reason: 'template_not_approved',
    });
  });

  it('skips the opted out, the not opted in and the blocked', async () => {
    expect(await sender.send(reminder({ purpose: 'campaign' }))).toMatchObject({
      reason: 'no_opt_in',
    });
    await ds.query(`UPDATE wa_contacts SET blocked_at = now()`);
    expect(await sender.send(reminder())).toMatchObject({ reason: 'blocked' });
    await ds.query(
      `UPDATE wa_contacts SET blocked_at = NULL, consent_status = 'opted_out'`,
    );
    expect(await sender.send(reminder())).toMatchObject({
      reason: 'opted_out',
    });
    await ds.query(`UPDATE wa_contacts SET consent_status = 'granted'`);
    const [wa] = await ds.query(`SELECT id FROM wa_contacts`);
    await ledger.recordKeyword(wa.id, 'opt_out');
    expect(await sender.send(reminder())).toMatchObject({
      reason: 'opted_out',
    });
    expect(provider.sendTemplate).not.toHaveBeenCalled();
  });

  it('crisis wins: nothing to someone flagged at risk in the last 24 hours', async () => {
    const thread = await inboundAgo(26 * 3600_000);
    await ds.query(
      `UPDATE chatbot_conversations SET safety_at = now() - interval '23 hours' WHERE id = $1`,
      [thread],
    );
    expect(await sender.send(reminder())).toMatchObject({
      status: 'skipped',
      reason: 'at_risk',
    });
    await ds.query(
      `UPDATE chatbot_conversations SET safety_at = now() - interval '25 hours' WHERE id = $1`,
      [thread],
    );
    expect(await sender.send(reminder())).toMatchObject({ status: 'sent' });
  });

  it('holds a send in quiet hours, and lets a confirmation to someone chatting now through', async () => {
    const zone = 'Asia/Kolkata';
    const hhmm = (offsetMin: number) =>
      new Intl.DateTimeFormat('en-GB', {
        timeZone: zone,
        hour: '2-digit',
        minute: '2-digit',
        hourCycle: 'h23',
      }).format(new Date(Date.now() + offsetMin * 60_000));
    await ds.query(`UPDATE chatbots SET settings = $2 WHERE id = $1`, [
      chatbotId,
      JSON.stringify({
        outbound: { quietHours: { start: hhmm(-60), end: hhmm(60) } },
      }),
    ]);
    const held = await sender.send(reminder());
    expect(held).toMatchObject({
      status: 'queued',
      deferredFor: 'quiet_hours',
    });
    const wait = (held as { notBefore: Date }).notBefore.getTime() - Date.now();
    expect(wait).toBeGreaterThan(55 * 60_000);
    expect(wait).toBeLessThan(61 * 60_000);
    expect(provider.sendTemplate).not.toHaveBeenCalled();

    await inboundAgo(5 * 60_000);
    const confirmation = await sender.send(
      reminder({
        purpose: 'confirmation',
        template: undefined,
        text: 'Booked: Tue 1 Dec, 4:00 pm.',
        idempotencyKey: 'c1',
      }),
    );
    expect(confirmation).toMatchObject({ status: 'sent' });
  });

  it('skips without credits', async () => {
    credits.creditsAvailable.mockResolvedValue({
      available: false,
      reason: 'budget_empty',
    } as never);
    expect(await sender.send(reminder())).toMatchObject({
      status: 'skipped',
      reason: 'no_credits',
    });
  });

  it('holds sends over the number’s daily limit until the oldest passes 24 hours', async () => {
    numberSettings.dailyLimit = 1;
    const first = await sender.send(reminder());
    expect(first.status).toBe('sent');
    const second = await sender.send(reminder());
    expect(second).toMatchObject({
      status: 'queued',
      deferredFor: 'daily_limit',
    });
    const [{ sent_at }] = await ds.query(
      `SELECT sent_at FROM wa_outbound_sends WHERE status = 'sent'`,
    );
    const gap =
      (second as { notBefore: Date }).notBefore.getTime() -
      new Date(sent_at).getTime();
    expect(Math.round(gap / 3600_000)).toBe(24);
  });

  it('retries a transient failure later, once, and fails a permanent one in plain words', async () => {
    provider.sendTemplate.mockRejectedValueOnce(
      new MetaGraphError('the send', {
        response: { status: 400, data: { error: { code: 130429 } } },
      }),
    );
    const first = await sender.send(reminder({ idempotencyKey: 'r1' }));
    expect(first).toMatchObject({ status: 'queued' });
    expect(await sender.runDue(new Date(Date.now() + 30_000))).toBe(0);
    await sender.runDue(new Date(Date.now() + 2 * 60_000));
    const [row] = await ds.query(
      `SELECT status, attempts FROM wa_outbound_sends WHERE idempotency_key = 'r1'`,
    );
    expect(row).toEqual({ status: 'sent', attempts: 2 });
    expect(provider.sendTemplate).toHaveBeenCalledTimes(2);
    expect(
      await ds.query(`SELECT count(*)::int AS n FROM wa_messages`),
    ).toEqual([{ n: 1 }]);

    provider.sendTemplate.mockRejectedValueOnce(
      new MetaGraphError('the send', {
        response: { status: 400, data: { error: { code: 131042 } } },
      }),
    );
    expect(await sender.send(reminder({ idempotencyKey: 'r2' }))).toEqual(
      expect.objectContaining({
        status: 'failed',
        errorCode: 131042,
        reason: failedSendReason(131042),
      }),
    );
  });

  it('a send whose outcome is unknown is never sent again', async () => {
    provider.sendTemplate.mockRejectedValueOnce(
      new MetaGraphError('the send', new Error('timeout of 15000ms exceeded')),
    );
    expect(await sender.send(reminder({ idempotencyKey: 'u1' }))).toMatchObject(
      { status: 'failed', reason: 'uncertain' },
    );
    await sender.runDue(new Date(Date.now() + 3 * 3600_000));
    expect(provider.sendTemplate).toHaveBeenCalledTimes(1);

    // A worker that died mid-send: its lease runs out, and the row is marked, not resent.
    await ds.query(
      `INSERT INTO wa_outbound_sends (idempotency_key, chatbot_id, contact_id, purpose, status, lease_until)
       VALUES ('u2', $1, $2, 'reminder', 'sending', now() - interval '1 minute')`,
      [chatbotId, contactId],
    );
    await sender.runDue();
    const [row] = await ds.query(
      `SELECT status FROM wa_outbound_sends WHERE idempotency_key = 'u2'`,
    );
    expect(row.status).toBe('uncertain');
    expect(provider.sendTemplate).toHaveBeenCalledTimes(1);
  });

  it('fails a template send with a missing value; skips a contact with no WhatsApp', async () => {
    expect(
      await sender.send(reminder({ variables: { '1': 'Priya' } })),
    ).toMatchObject({
      status: 'failed',
      reason: 'variable_missing',
    });
    await ds.query(`DELETE FROM chatbot_contact_identities`);
    expect(await sender.send(reminder())).toMatchObject({
      status: 'skipped',
      reason: 'no_whatsapp_address',
    });
  });

  it('waits until its time', async () => {
    const later = new Date(Date.now() + 3600_000);
    expect(
      await sender.send(reminder({ notBefore: later, idempotencyKey: 'w1' })),
    ).toMatchObject({ status: 'queued' });
    expect(await sender.runDue()).toBe(0);
    await sender.runDue(new Date(later.getTime() + 1000));
    expect(provider.sendTemplate).toHaveBeenCalledTimes(1);
  });
});
