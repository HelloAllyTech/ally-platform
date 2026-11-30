import { DataSource } from 'typeorm';
import {
  closeTestDataSource,
  describePg,
  openTestDataSource,
  resetTables,
  seedChatbot,
} from '../../shared-store/test/shared-store.pg';
import { recordedWebhook } from '../../test/fixtures/recorded';
import { OutboundNumberService } from '../outbound-number.service';
import { MessageTemplatesService } from '../templates/message-templates.service';

const WABA = '102290129340398';

describePg('WA-B MessageTemplatesService (Postgres)', () => {
  let ds: DataSource;
  let chatbotId: string;
  const provider = {
    listTemplates: jest.fn(async () => recordedWebhook('template-list').data),
    createTemplate: jest.fn(async () => ({ id: '777', status: 'PENDING' })),
    editTemplate: jest.fn(async () => undefined),
  };
  let service: MessageTemplatesService;

  beforeAll(async () => {
    ds = await openTestDataSource();
  });
  afterAll(() => closeTestDataSource(ds));

  beforeEach(async () => {
    await resetTables(ds);
    await ds.query(`TRUNCATE wa_message_templates`);
    chatbotId = await seedChatbot(ds);
    jest.clearAllMocks();
    const numbers = {
      forChatbot: async () => ({
        businessNumberId: null,
        wabaId: WABA,
        creds: { businessAccountId: WABA },
        settings: {},
      }),
    } as unknown as OutboundNumberService;
    service = new MessageTemplatesService(ds, numbers, provider as never);
  });

  it('syncs the hand-submitted templates as they are, keeping Ally’s mapping', async () => {
    expect(await service.sync(chatbotId)).toEqual({ synced: 3 });
    const list = await service.list(chatbotId);
    expect(list.map((t) => [t.name, t.language, t.status])).toEqual([
      ['appointment_reminder', 'en', 'approved'],
      ['booking_confirmed', 'en', 'pending'],
      ['event_update', 'hi', 'rejected'],
    ]);
    const reminder = list[0];
    await service.setVariableMap(chatbotId, reminder.id, {
      '1': 'person_name',
      '2': 'entry_date',
      '3': 'entry_time',
    });
    await service.sync(chatbotId);
    const again = (await service.list(chatbotId))[0];
    expect(again.id).toBe(reminder.id);
    expect(again.variableMap).toEqual({
      '1': 'person_name',
      '2': 'entry_date',
      '3': 'entry_time',
    });
  });

  it('creates a draft, refuses one that breaks Meta’s rules, and submits', async () => {
    await expect(
      service.create(chatbotId, {
        content: {
          name: 'Bad Name',
          language: 'en',
          category: 'UTILITY',
          body: '{{1}} hi',
          bodyExamples: [],
        },
      }),
    ).rejects.toMatchObject({
      response: {
        errorCode: 'template_invalid',
        problems: expect.arrayContaining([
          'name_invalid',
          'variable_at_edge',
          'example_missing',
        ]),
      },
    });

    const draft = await service.create(chatbotId, {
      content: {
        name: 'callback_followup',
        language: 'en',
        category: 'UTILITY',
        body: 'Hi {{1}}, we tried to call you back. Reply here to pick a new time.',
        bodyExamples: ['Priya'],
      },
      variableMap: { '1': 'person_name' },
    });
    expect(draft.status).toBe('draft');
    expect(provider.createTemplate).not.toHaveBeenCalled();

    const submitted = await service.submit(chatbotId, draft.id);
    expect(submitted).toMatchObject({
      status: 'pending',
      metaTemplateId: '777',
    });
    expect(provider.createTemplate).toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'callback_followup',
        category: 'UTILITY',
      }),
      expect.anything(),
    );
  });

  it('a health assistant can’t map what the appointment is for', async () => {
    await ds.query(
      `UPDATE chatbots SET safety_pack = 'medical' WHERE id = $1`,
      [chatbotId],
    );
    await service.sync(chatbotId);
    const [reminder] = await service.list(chatbotId);
    await expect(
      service.setVariableMap(chatbotId, reminder.id, {
        '1': 'person_name',
        '2': 'entry_title',
        '3': 'entry_time',
      }),
    ).rejects.toMatchObject({
      response: { problems: ['variable_not_for_health'] },
    });
  });

  it('edits a template Meta knows and sends it back for review', async () => {
    await service.sync(chatbotId);
    const rejected = (await service.list(chatbotId)).find(
      (t) => t.name === 'event_update',
    )!;
    const edited = await service.update(chatbotId, rejected.id, {
      content: {
        footer: '',
        body: 'नमस्ते {{1}}, कार्यक्रम {{2}} को है। धन्यवाद',
      },
    });
    expect(provider.editTemplate).toHaveBeenCalledWith(
      '594425479261598',
      expect.objectContaining({ category: 'MARKETING' }),
      expect.anything(),
    );
    expect(edited.status).toBe('pending');
    expect(edited.name).toBe('event_update');
  });

  it('records the status webhook: approved, rejected with reason, paused', async () => {
    await service.sync(chatbotId);
    const byName = async () =>
      (await service.list(chatbotId)).find(
        (t) => t.name === 'appointment_reminder',
      )!;

    expect(
      await service.recordStatusUpdates(
        recordedWebhook('template-status-rejected'),
      ),
    ).toBe(1);
    expect(await byName()).toMatchObject({
      status: 'rejected',
      rejectedReason: 'INVALID_FORMAT',
    });
    expect(
      await service.findApproved(WABA, {
        name: 'appointment_reminder',
        language: 'en',
      }),
    ).toBeNull();

    await service.recordStatusUpdates(
      recordedWebhook('template-status-approved'),
    );
    expect(await byName()).toMatchObject({
      status: 'approved',
      rejectedReason: null,
    });
    expect(
      await service.findApproved(WABA, {
        name: 'appointment_reminder',
        language: 'en_US',
      }),
    ).toMatchObject({ name: 'appointment_reminder' });

    await service.recordStatusUpdates(
      recordedWebhook('template-status-paused'),
    );
    expect((await byName()).status).toBe('paused');
    expect(
      await service.recordStatusUpdates(recordedWebhook('status-sent')),
    ).toBe(0);
  });
});
