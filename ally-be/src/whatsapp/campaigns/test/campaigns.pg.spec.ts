import { DataSource } from 'typeorm';
import { ChatbotConversation } from 'src/chatbot/entity/chatbot-conversation.entity';
import { ChatbotMessage } from 'src/chatbot/entity/chatbot-message.entity';
import { ConversationService } from 'src/chatbot/service/conversation.service';
import {
  closeTestDataSource,
  describePg,
  openTestDataSource,
  resetTables,
  seedChatbot,
} from '../../shared-store/test/shared-store.pg';
import { recordedWebhook } from '../../test/fixtures/recorded';
import { ConsentLedgerService } from '../../outbound/contacts/consent-ledger.service';
import { ContactsService } from '../../outbound/contacts/contacts.service';
import { SegmentService } from '../../outbound/contacts/segment.service';
import { OutboundNumberService } from '../../outbound/outbound-number.service';
import { OutboundSenderService } from '../../outbound/send/outbound-sender.service';
import { MessageTemplatesService } from '../../outbound/templates/message-templates.service';
import { CampaignsService } from '../campaigns.service';
import { CampaignContextService } from '../campaign-context.service';
import { forgetInrRate } from '../inr-rate';

const WABA = '102290129340398';
const NO_QUIET = { outbound: { quietHours: { start: '00:00', end: '00:00' } } };
const PRICE = 11_800; // US$0.0118 per marketing message, in micros

/** Meta's template list with `event_update` approved, in English, for campaigns. */
const templateList = () => {
  const list = recordedWebhook('template-list');
  const event = list.data.find(
    (t: { name: string }) => t.name === 'event_update',
  );
  event.status = 'APPROVED';
  event.language = 'en';
  for (const c of event.components) {
    if (c.type === 'BODY') c.text = 'Hi {{1}}, the drive is on {{2}}.';
  }
  return list.data;
};

describePg('WA-C campaigns (Postgres)', () => {
  let ds: DataSource;
  let chatbotId: string;
  let ledger: ConsentLedgerService;
  let sender: OutboundSenderService;
  let campaigns: CampaignsService;
  let conversations: ConversationService;
  let sent = 0;
  let failNext: (n: number) => boolean = () => false;
  const provider = {
    listTemplates: jest.fn(async () => templateList()),
    sendTemplate: jest.fn(async () => {
      const n = ++sent;
      if (failNext(n)) {
        throw Object.assign(new Error('Recipient not on WhatsApp'), {
          code: 131026,
        });
      }
      return { providerMessageId: `wamid.c${n}` };
    }),
    sendText: jest.fn(),
  };
  const credits = {
    creditsAvailable: jest.fn(async () => ({
      available: true,
      budgetRemainingUsd: 4.5,
    })),
  };
  const catalogue = {
    whatsAppRateAt: jest.fn(async () => ({ priceMicros: PRICE })),
  };
  const config = {
    get: jest.fn((key: string) =>
      key === 'WHATSAPP_INR_PER_USD' ? '85' : undefined,
    ),
  };

  beforeAll(async () => {
    ds = await openTestDataSource();
  });
  afterAll(() => closeTestDataSource(ds));

  beforeEach(async () => {
    await resetTables(ds);
    await ds.query(
      `TRUNCATE wa_message_templates, wa_outbound_sends, contact_consents, wa_campaigns,
                wa_campaign_recipients, wa_message_statuses CASCADE`,
    );
    jest.clearAllMocks();
    forgetInrRate();
    sent = 0;
    failNext = () => false;
    chatbotId = await seedChatbot(ds);
    await ds.query(`UPDATE chatbots SET settings = $2 WHERE id = $1`, [
      chatbotId,
      JSON.stringify(NO_QUIET),
    ]);
    const numbers = {
      forChatbot: async () => ({
        businessNumberId: null,
        wabaId: WABA,
        creds: {},
        settings: {},
      }),
    } as unknown as OutboundNumberService;
    ledger = new ConsentLedgerService(ds);
    const templates = new MessageTemplatesService(
      ds,
      numbers,
      provider as never,
    );
    await templates.sync(chatbotId);
    sender = new OutboundSenderService(
      ds,
      numbers,
      templates,
      ledger,
      provider as never,
      undefined,
      credits as never,
      catalogue as never,
    );
    conversations = new ConversationService(
      ds,
      ds.getRepository(ChatbotConversation),
      ds.getRepository(ChatbotMessage),
    );
    const segments = new SegmentService(ds);
    const contacts = new ContactsService(
      ds,
      ledger,
      segments,
      numbers,
      conversations,
    );
    campaigns = new CampaignsService(
      ds,
      segments,
      sender,
      templates,
      numbers,
      contacts,
      ledger,
      config as never,
      credits as never,
      catalogue as never,
    );
  });

  /** A person on WhatsApp, with tags, optionally opted in for campaigns. */
  const person = async (
    phone: string,
    options: { optIn?: boolean; tags?: string[]; name?: string } = {},
  ): Promise<string> => {
    await ds.query(
      `INSERT INTO wa_contacts (phone_e164, phone_last4, consent_status) VALUES ($1, $2, 'granted')`,
      [phone, phone.slice(-4)],
    );
    const { id } = await conversations.resolveContact(
      { chatbotId },
      'whatsapp' as never,
      phone,
      {
        verified: true,
        ...(options.name ? { displayName: options.name } : {}),
      },
    );
    await ds.query(`UPDATE chatbot_contacts SET tags = $2 WHERE id = $1`, [
      id,
      options.tags ?? ['volunteers'],
    ]);
    if (options.optIn !== false) {
      await ledger.record({
        chatbotId,
        contactId: id,
        kind: 'opt_in',
        purposes: ['campaign'],
        how: 'owner',
        statement: 'Signed the volunteer form',
      });
    }
    return id;
  };

  const draft = (name = 'Saturday drive') =>
    campaigns.create(chatbotId, {
      name,
      audience: { tags: ['Volunteers'] },
      template: { name: 'event_update', language: 'en' },
      variables: {
        '1': { source: 'person_name' },
        '2': { text: 'Saturday at 9 am' },
      },
    });

  /** The minute: the campaign job, then WA-B's send job. */
  const tick = async () => {
    await campaigns.runDue();
    await sender.runDue(new Date(Date.now() + 5_000));
    await campaigns.runDue();
  };

  it('previews who gets it, who is skipped and why, and the cost in rupees', async () => {
    await person('919800000001', { name: 'Asha' });
    await person('919800000002');
    await person('919800000003', { optIn: false });
    const stopped = await person('919800000004');
    await ledger.record({
      chatbotId,
      contactId: stopped,
      kind: 'opt_out',
      purposes: ['*'],
      how: 'stop_keyword',
    });
    const atRisk = await person('919800000005');
    await ds.query(
      `INSERT INTO chatbot_conversations (id, chatbot_id, contact_id, channel, started_at, last_message_at, safety_at)
       VALUES (gen_random_uuid(), $1, $2, 'whatsapp', now(), now(), now() - interval '2 hours')`,
      [chatbotId, atRisk],
    );
    await person('919800000006', { tags: ['donors'] }); // not in the audience

    const campaign = await draft();
    const preview = await campaigns.preview(chatbotId, campaign.id);

    expect(preview).toMatchObject({
      audience: 5,
      willSend: 2,
      waitForQuietHours: 0,
      skipped: { no_opt_in: 1, opted_out: 1, at_risk: 1 },
      category: 'MARKETING',
      templateProblem: null,
      costUsdMicros: 2 * PRICE,
      inrPerUsd: 85,
      costInr: Math.round(((2 * PRICE) / 1_000_000) * 85),
      credits: { available: true, remainingUsd: 4.5 },
    });
    expect(provider.sendTemplate).not.toHaveBeenCalled();
    const [{ n }] = await ds.query(
      `SELECT count(*)::int AS n FROM wa_outbound_sends`,
    );
    expect(n).toBe(0);
  });

  it('counts people inside quiet hours as waiting, not skipped', async () => {
    await ds.query(`UPDATE chatbots SET settings = $2 WHERE id = $1`, [
      chatbotId,
      JSON.stringify({
        timeZone: 'Asia/Kolkata',
        outbound: { quietHours: { start: '00:00', end: '23:59' } },
      }),
    ]);
    await person('919800000001');
    const campaign = await draft();
    const preview = await campaigns.preview(chatbotId, campaign.id);
    expect(preview.willSend).toBe(1);
    expect(preview.waitForQuietHours).toBe(1);
    expect(preview.quietUntil).not.toBeNull();
  });

  it('refuses a template that is not Marketing, and a detail left empty', async () => {
    await person('919800000001');
    const utility = await campaigns.create(chatbotId, {
      name: 'Wrong kind',
      audience: { tags: ['volunteers'] },
      template: { name: 'appointment_reminder', language: 'en' },
    });
    expect(
      (await campaigns.preview(chatbotId, utility.id)).templateProblem,
    ).toBe('not_marketing');
    await expect(
      campaigns.send(chatbotId, utility.id, null),
    ).rejects.toMatchObject({
      response: { errorCode: 'template_not_marketing' },
    });
    const empty = await campaigns.create(chatbotId, {
      name: 'Empty detail',
      audience: { tags: ['volunteers'] },
      template: { name: 'event_update', language: 'en' },
      variables: { '1': { source: 'person_name' } },
    });
    await expect(
      campaigns.send(chatbotId, empty.id, null),
    ).rejects.toMatchObject({
      response: { errorCode: 'details_missing' },
    });
  });

  it('sends to everyone opted in, once each, even when the job runs again', async () => {
    const asha = await person('919800000001', { name: 'Asha' });
    await person('919800000002');
    await person('919800000003', { optIn: false });
    const campaign = await draft();

    const started = await campaigns.send(chatbotId, campaign.id, null);
    expect(started.status).toBe('sending');
    await tick();
    await tick();
    await campaigns.runDue();

    expect(provider.sendTemplate).toHaveBeenCalledTimes(2);
    expect(provider.sendTemplate).toHaveBeenCalledWith(
      '919800000001',
      expect.objectContaining({
        name: 'event_update',
        components: expect.arrayContaining([
          {
            type: 'body',
            parameters: [
              { type: 'text', text: 'Asha' },
              { type: 'text', text: 'Saturday at 9 am' },
            ],
          },
        ]),
      }),
      {},
    );
    const keys: { idempotency_key: string }[] = await ds.query(
      `SELECT idempotency_key FROM wa_outbound_sends WHERE campaign_id = $1 ORDER BY 1`,
      [campaign.id],
    );
    expect(keys.map((k) => k.idempotency_key)).toContain(
      `campaign:${campaign.id}:${asha}`,
    );
    // A retried send with the same key returns the first result and sends nothing new.
    const again = await sender.send({
      chatbotId,
      contactId: asha,
      purpose: 'campaign',
      template: { name: 'event_update', language: 'en' },
      variables: { '1': 'Asha', '2': 'x' },
      idempotencyKey: `campaign:${campaign.id}:${asha}`,
      campaignId: campaign.id,
    });
    expect(again.status).toBe('sent');
    expect(provider.sendTemplate).toHaveBeenCalledTimes(2);
    expect((await campaigns.get(chatbotId, campaign.id)).status).toBe('done');
    expect(await campaigns.results(chatbotId, campaign.id)).toMatchObject({
      recipients: 3,
      sent: 2,
      skipped: { no_opt_in: 1 },
      costUsdMicros: 2 * PRICE,
    });
  });

  it('starts a scheduled campaign at its time, not before', async () => {
    await person('919800000001');
    const campaign = await draft();
    const at = new Date(Date.now() + 3600_000);
    expect((await campaigns.send(chatbotId, campaign.id, at)).status).toBe(
      'scheduled',
    );
    await campaigns.runDue(new Date());
    expect(provider.sendTemplate).not.toHaveBeenCalled();
    expect((await campaigns.get(chatbotId, campaign.id)).status).toBe(
      'scheduled',
    );
    await campaigns.runDue(new Date(at.getTime() + 1000));
    await sender.runDue(new Date(at.getTime() + 5000));
    expect(provider.sendTemplate).toHaveBeenCalledTimes(1);
  });

  it('refuses a time that has passed', async () => {
    const campaign = await draft();
    await expect(
      campaigns.send(chatbotId, campaign.id, new Date(Date.now() - 3600_000)),
    ).rejects.toMatchObject({ response: { errorCode: 'time_passed' } });
  });

  it('pauses itself when more than 10% fail, holds the rest, and resumes', async () => {
    for (let i = 10; i < 40; i++) await person(`9198000000${i}`);
    failNext = (n) => n <= 5; // 5 of the first 30 fail: 17%
    const campaign = await draft();
    await campaigns.send(chatbotId, campaign.id, null);
    await campaigns.runDue();
    // WA-B sends at most 60 a minute per assistant: all 30 go in one minute.
    await sender.runDue(new Date(Date.now() + 5_000));
    await campaigns.runDue();
    const paused = await campaigns.get(chatbotId, campaign.id);
    expect(paused).toMatchObject({
      status: 'paused',
      pausedReason: 'failures',
    });

    const resumed = await campaigns.resume(chatbotId, campaign.id);
    expect(resumed.status).toBe('sending');
    expect(resumed.pausedReason).toBeNull();
  });

  it('holds queued sends while paused, and sends them on resume', async () => {
    await person('919800000001');
    await person('919800000002');
    const campaign = await draft();
    await campaigns.send(chatbotId, campaign.id, null);
    await campaigns.runDue(); // fed, queued a second ahead
    await campaigns.pause(chatbotId, campaign.id);
    await sender.runDue(new Date(Date.now() + 5_000));
    expect(provider.sendTemplate).not.toHaveBeenCalled();

    await campaigns.resume(chatbotId, campaign.id);
    await sender.runDue(new Date(Date.now() + 5_000));
    expect(provider.sendTemplate).toHaveBeenCalledTimes(2);
  });

  it("pauses running campaigns when Meta flags the number's quality", async () => {
    await person('919800000001');
    const campaign = await draft();
    await campaigns.send(chatbotId, campaign.id, null);
    expect(
      await campaigns.recordQuality(recordedWebhook('quality-upgrade')),
    ).toBe(0);
    expect(
      await campaigns.recordQuality(recordedWebhook('quality-flagged')),
    ).toBe(1);
    expect(await campaigns.get(chatbotId, campaign.id)).toMatchObject({
      status: 'paused',
      pausedReason: 'quality',
    });
  });

  it('cancelling skips what has not gone', async () => {
    await person('919800000001');
    const campaign = await draft();
    await campaigns.send(chatbotId, campaign.id, null);
    await campaigns.runDue();
    await campaigns.cancel(chatbotId, campaign.id);
    await sender.runDue(new Date(Date.now() + 5_000));
    expect(provider.sendTemplate).not.toHaveBeenCalled();
    const [send] = await ds.query(
      `SELECT status, skip_reason FROM wa_outbound_sends WHERE campaign_id = $1`,
      [campaign.id],
    );
    expect(send).toEqual({
      status: 'skipped',
      skip_reason: 'campaign_cancelled',
    });
  });

  it('shows delivered, read, replied and opted out, and re-sends to people who did not read', async () => {
    const asha = await person('919800000001', { name: 'Asha' });
    const ravi = await person('919800000002', { name: 'Ravi' });
    const mina = await person('919800000003', { name: 'Mina' });
    const campaign = await draft();
    await campaigns.send(chatbotId, campaign.id, null);
    await tick();

    const sends: {
      contact_id: string;
      provider_message_id: string;
      sent_at: Date;
    }[] = await ds.query(
      `SELECT contact_id, provider_message_id, sent_at FROM wa_outbound_sends WHERE campaign_id = $1`,
      [campaign.id],
    );
    const wamid = (id: string) =>
      sends.find((s) => s.contact_id === id)!.provider_message_id;
    await ds.query(
      `INSERT INTO wa_message_statuses (provider_message_id, status, delivered_at, read_at)
       VALUES ($1, 'read', now(), now()), ($2, 'delivered', now(), NULL)`,
      [wamid(asha), wamid(ravi)],
    );
    // Asha replies; Mina says STOP.
    const [ashaWa] = await ds.query(
      `SELECT id FROM wa_contacts WHERE phone_e164 = '919800000001'`,
    );
    const [thread] = await ds.query(
      `SELECT conversation_id FROM wa_messages WHERE contact_id = $1 LIMIT 1`,
      [ashaWa.id],
    );
    await ds.query(
      `INSERT INTO wa_messages (conversation_id, contact_id, direction, body, "createdAt")
       VALUES ($1, $2, 'inbound', 'How do I register?', now() + interval '1 minute')`,
      [thread.conversation_id, ashaWa.id],
    );
    await ledger.record({
      chatbotId,
      contactId: mina,
      kind: 'opt_out',
      purposes: ['*'],
      how: 'stop_keyword',
    });
    // The sends were made by a job run 5 seconds ahead; the STOP comes after them.
    await ds.query(
      `UPDATE contact_consents SET "createdAt" = now() + interval '1 minute'
        WHERE contact_id = $1 AND kind = 'opt_out'`,
      [mina],
    );

    expect(await campaigns.results(chatbotId, campaign.id)).toMatchObject({
      recipients: 3,
      sent: 3,
      delivered: 2,
      read: 1,
      replied: 1,
      optedOut: 1,
      failed: 0,
    });
    const people = await campaigns.recipients(chatbotId, campaign.id);
    expect(people.find((p) => p.contactId === asha)).toMatchObject({
      state: 'read',
      last4: '0001',
    });

    const again = await campaigns.resendToNonReaders(chatbotId, campaign.id);
    expect(again).toMatchObject({
      status: 'draft',
      parentCampaignId: campaign.id,
      audience: { notReadFrom: campaign.id },
    });
    // Ravi and Mina didn't read; Mina has since opted out, so only Ravi would get it.
    const preview = await campaigns.preview(chatbotId, again.id);
    expect(preview).toMatchObject({
      audience: 2,
      willSend: 1,
      skipped: { opted_out: 1 },
    });
  });

  it('a test goes to the owner’s own number, and records their opt-in with the button’s words', async () => {
    jest.spyOn(campaigns, 'testNumber').mockResolvedValue('919811112222');
    await person('919800000001');
    const campaign = await draft();
    const result = await campaigns.testSend(chatbotId, campaign.id, 1);
    expect(result.status).toBe('sent');
    expect(provider.sendTemplate).toHaveBeenCalledWith(
      '919811112222',
      expect.anything(),
      {},
    );
    const [consent] = await ds.query(
      `SELECT k.how, k.statement, k.purposes FROM contact_consents k
         JOIN chatbot_contact_identities i ON i.contact_id = k.contact_id
        WHERE i.external_id = '919811112222'`,
    );
    expect(consent).toMatchObject({ how: 'owner', purposes: ['campaign'] });
    expect(consent.statement).toMatch(/^Send a test to my number/);
    // Still a draft: the test doesn't start the campaign.
    expect((await campaigns.get(chatbotId, campaign.id)).status).toBe('draft');
  });
  it('a reply within 7 days gets the campaign as context; not after, and not for someone else', async () => {
    await person('919800000001', { name: 'Asha' });
    await person('919800000002');
    const campaign = await draft();
    await campaigns.send(chatbotId, campaign.id, null);
    await tick();
    const context = new CampaignContextService(ds);
    const waId = async (phone: string) =>
      (
        await ds.query(`SELECT id FROM wa_contacts WHERE phone_e164 = $1`, [
          phone,
        ])
      )[0].id as string;
    const later = new Date(Date.now() + 60_000);

    expect(
      await context.forReply(chatbotId, await waId('919800000001'), later),
    ).toEqual({
      sentOn: expect.stringMatching(/^\w{3} \d{1,2} \w{3}$/),
      text: 'Hi Asha, the drive is on Saturday at 9 am. Reply STOP to opt out',
    });
    expect(
      await context.forReply(
        chatbotId,
        await waId('919800000001'),
        new Date(Date.now() + 8 * 24 * 3600_000),
      ),
    ).toBeNull();
    const other = await seedChatbot(ds, 'Another bot');
    expect(
      await context.forReply(other, await waId('919800000001'), later),
    ).toBeNull();
  });

  it('STOP after a campaign opts them out of this one and every later one', async () => {
    await person('919800000001');
    await person('919800000002');
    const first = await draft();
    await campaigns.send(chatbotId, first.id, null);
    await tick();
    const [wa] = await ds.query(
      `SELECT id FROM wa_contacts WHERE phone_e164 = '919800000001'`,
    );
    await ledger.recordKeyword(wa.id, 'opt_out');

    const next = await draft('Next week');
    const preview = await campaigns.preview(chatbotId, next.id);
    expect(preview).toMatchObject({ willSend: 1, skipped: { opted_out: 1 } });
  });
  it("schedules a wall time on the assistant's clock (Asia/Kolkata)", async () => {
    await ds.query(`UPDATE chatbots SET settings = $2 WHERE id = $1`, [
      chatbotId,
      JSON.stringify({ ...NO_QUIET, timeZone: 'Asia/Kolkata' }),
    ]);
    const at = await campaigns.atLocalTime(chatbotId, '2030-12-05T09:00');
    expect(at.toISOString()).toBe('2030-12-05T03:30:00.000Z');
    await expect(
      campaigns.atLocalTime(chatbotId, 'tomorrow 9'),
    ).rejects.toMatchObject({ response: { errorCode: 'bad_time' } });
  });
});
