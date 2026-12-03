import { randomUUID } from 'crypto';
import { DataSource } from 'typeorm';
import { CreateWaMessageTemplates1991000000000 } from 'src/database/migrations/1991000000000-CreateWaMessageTemplates';
import { WhatsAppNumberProvider1992800000000 } from 'src/database/migrations/1992800000000-WhatsAppNumberProvider';
import { recordedWebhook } from '../../test/fixtures/recorded';
import { fromGupshupTemplate } from '../../provider/gupshup-template';
import {
  closeTestDataSource,
  describePg,
  openTestDataSource,
} from '../../shared-store/test/shared-store.pg';
import { OutboundNumberService } from '../outbound-number.service';
import { MessageTemplatesService } from '../templates/message-templates.service';

const WABA = '116676371511027';

/**
 * WA-G: WA-B's templates service on a Gupshup number keeps Gupshup's own template id and edits
 * by it; on a Meta number it does exactly what it did (Meta's id, no provider id). Runs on a
 * scratch database with only the tables it needs (made here).
 */
describePg('WA-G templates on a Gupshup number (Postgres)', () => {
  let ds: DataSource;
  const chatbotId = randomUUID();
  let provider: Record<string, jest.Mock>;
  let service: MessageTemplatesService;

  beforeAll(async () => {
    ds = await openTestDataSource();
    const runner = ds.createQueryRunner();
    await runner.query(`DROP TABLE IF EXISTS wa_message_templates`);
    await runner.query(`DROP TABLE IF EXISTS wa_number_setups`);
    await runner.query(`DROP TABLE IF EXISTS wa_business_numbers`);
    await runner.query(`DROP TABLE IF EXISTS chatbots`);
    await runner.query(
      `CREATE TABLE chatbots (id uuid PRIMARY KEY, safety_pack text NULL)`,
    );
    await runner.query(`
      CREATE TABLE wa_business_numbers (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        phone_number_id varchar(64) NOT NULL,
        "deletedAt" timestamp NULL
      )`);
    await new CreateWaMessageTemplates1991000000000().up(runner);
    await new WhatsAppNumberProvider1992800000000().up(runner);
    await runner.query(`INSERT INTO chatbots (id) VALUES ($1)`, [chatbotId]);
    await runner.release();
  });

  afterAll(async () => {
    if (ds) {
      for (const t of [
        'wa_message_templates',
        'wa_number_setups',
        'wa_business_numbers',
        'chatbots',
      ]) {
        await ds.query(`DROP TABLE IF EXISTS ${t}`);
      }
    }
    await closeTestDataSource(ds);
  });

  const useNumber = (gupshup: boolean) => {
    provider = {
      listTemplates: jest.fn(async () =>
        gupshup
          ? recordedWebhook('gupshup/partner/template-list-page').templates.map(
              fromGupshupTemplate,
            )
          : recordedWebhook('template-list').data,
      ),
      createTemplate: jest.fn(async () =>
        gupshup
          ? { id: '', status: 'PENDING', providerTemplateId: 'g-new-1' }
          : { id: '777', status: 'PENDING' },
      ),
      editTemplate: jest.fn(async () => undefined),
    };
    const numbers = {
      forChatbot: async () => ({
        businessNumberId: null,
        wabaId: WABA,
        creds: gupshup
          ? {
              businessAccountId: WABA,
              provider: 'gupshup',
              appId: 'app-1',
              accessToken: 'sk_x',
            }
          : { businessAccountId: WABA },
        settings: {},
      }),
    } as unknown as OutboundNumberService;
    service = new MessageTemplatesService(ds, numbers, provider as never);
  };

  beforeEach(async () => {
    await ds.query(`TRUNCATE wa_message_templates`);
  });

  it("a Gupshup number's sync keeps both ids", async () => {
    useNumber(true);
    expect(await service.sync(chatbotId)).toEqual({ synced: 2 });
    const rows = await ds.query(
      `SELECT name, status, meta_template_id, provider_template_id, rejected_reason
         FROM wa_message_templates ORDER BY name`,
    );
    expect(rows).toEqual([
      {
        name: 'appointment_reminder',
        status: 'approved',
        meta_template_id: '1100458124470144',
        provider_template_id: '00b8d1ed-7af6-4734-a7a1-e3062f21d7df',
        rejected_reason: null,
      },
      {
        name: 'evening_classes',
        status: 'rejected',
        meta_template_id: null,
        provider_template_id: 'e8e837c2-a3a8-4845-958f-ec7febb54aec',
        rejected_reason: 'Invalid Format',
      },
    ]);
    // The body and its examples came through for the screen.
    const [view] = await service.list(chatbotId);
    expect(view.content).toMatchObject({
      header: 'Reminder',
      body: 'Hi {{1}}, a reminder of your visit on {{2}}.',
      bodyExamples: ['Asha', 'Tue 2 Dec, 10:00'],
      buttons: ['Confirm', 'Cancel'],
    });
  });

  it("an edit goes by Gupshup's id", async () => {
    useNumber(true);
    await service.sync(chatbotId);
    const [reminder] = await service.list(chatbotId);
    await service.update(chatbotId, reminder.id, {
      content: { footer: 'Reply STOP to stop these' },
    });
    expect(provider.editTemplate).toHaveBeenCalledWith(
      '00b8d1ed-7af6-4734-a7a1-e3062f21d7df',
      expect.objectContaining({ category: 'UTILITY' }),
      expect.objectContaining({ provider: 'gupshup' }),
    );
  });

  it("a submitted draft stores Gupshup's id now, and Meta's id stays empty until Meta gives one", async () => {
    useNumber(true);
    const draft = await service.create(chatbotId, {
      content: {
        name: 'booking_confirmed',
        language: 'en',
        category: 'UTILITY',
        body: 'Hi {{1}}, your booking is confirmed.',
        bodyExamples: ['Asha'],
      },
    });
    await service.submit(chatbotId, draft.id);
    const [stored] = await ds.query(
      `SELECT status, meta_template_id, provider_template_id FROM wa_message_templates`,
    );
    expect(stored).toEqual({
      status: 'pending',
      meta_template_id: null,
      provider_template_id: 'g-new-1',
    });
    // A resync with Meta's id fills it in, and keeps Gupshup's.
    provider.listTemplates.mockResolvedValueOnce([
      {
        id: '555',
        provider_template_id: 'g-new-1',
        name: 'booking_confirmed',
        language: 'en',
        status: 'APPROVED',
        category: 'UTILITY',
        components: [
          { type: 'BODY', text: 'Hi {{1}}, your booking is confirmed.' },
        ],
      },
    ]);
    await service.sync(chatbotId);
    const [after] = await ds.query(
      `SELECT status, meta_template_id, provider_template_id FROM wa_message_templates`,
    );
    expect(after).toEqual({
      status: 'approved',
      meta_template_id: '555',
      provider_template_id: 'g-new-1',
    });
  });

  describe('a Meta number, unchanged', () => {
    it('syncs with no provider id, and edits by Meta id', async () => {
      useNumber(false);
      await service.sync(chatbotId);
      const rows = await ds.query(
        `SELECT name, meta_template_id, provider_template_id FROM wa_message_templates ORDER BY name`,
      );
      expect(
        rows.every(
          (r: { provider_template_id: unknown }) =>
            r.provider_template_id === null,
        ),
      ).toBe(true);
      const reminder = (await service.list(chatbotId)).find(
        (t) => t.name === 'appointment_reminder',
      )!;
      await service.update(chatbotId, reminder.id, {
        content: { footer: 'Changed' },
      });
      const metaId = rows.find(
        (r: { name: string }) => r.name === 'appointment_reminder',
      ).meta_template_id;
      expect(provider.editTemplate).toHaveBeenCalledWith(
        metaId,
        expect.anything(),
        { businessAccountId: WABA },
      );
    });

    it("a submit stores Meta's id as before", async () => {
      useNumber(false);
      const draft = await service.create(chatbotId, {
        content: {
          name: 'booking_confirmed',
          language: 'en',
          category: 'UTILITY',
          body: 'Hi {{1}}, your booking is confirmed.',
          bodyExamples: ['Asha'],
        },
      });
      await service.submit(chatbotId, draft.id);
      const [stored] = await ds.query(
        `SELECT meta_template_id, provider_template_id FROM wa_message_templates`,
      );
      expect(stored).toEqual({
        meta_template_id: '777',
        provider_template_id: null,
      });
    });
  });
});
