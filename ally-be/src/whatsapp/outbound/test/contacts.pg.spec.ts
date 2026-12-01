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
import { ConsentLedgerService } from '../contacts/consent-ledger.service';
import { ContactsService } from '../contacts/contacts.service';
import { SegmentService } from '../contacts/segment.service';
import { OutboundNumberService } from '../outbound-number.service';

const CSV = [
  'Name,Phone,Tags',
  'Priya Test,98000 00011,volunteer;saturday',
  'Ravi,9800000012,donor',
  'Bad,123,',
].join('\n');
const MAPPING = { phone: 1, name: 0, tags: 2 };
const STATEMENT = 'They signed the volunteer form at the October drive.';

describePg('WA-B contacts and the opt-in ledger (Postgres)', () => {
  let ds: DataSource;
  let chatbotId: string;
  let ledger: ConsentLedgerService;
  let service: ContactsService;

  beforeAll(async () => {
    ds = await openTestDataSource();
  });
  afterAll(() => closeTestDataSource(ds));

  beforeEach(async () => {
    await resetTables(ds);
    await ds.query(`TRUNCATE contact_consents`);
    chatbotId = await seedChatbot(ds);
    ledger = new ConsentLedgerService(ds);
    const numbers = {
      forChatbot: async () => ({
        businessNumberId: null,
        wabaId: 'w',
        creds: {},
        settings: {},
      }),
    } as unknown as OutboundNumberService;
    service = new ContactsService(
      ds,
      ledger,
      new SegmentService(ds),
      numbers,
      new ConversationService(
        ds,
        ds.getRepository(ChatbotConversation),
        ds.getRepository(ChatbotMessage),
      ),
    );
  });

  const importAll = (over: Record<string, unknown> = {}) =>
    service.importContacts(chatbotId, {
      csv: CSV,
      mapping: MAPPING,
      statement: STATEMENT,
      purposes: ['campaign', 'reminder'],
      ...over,
    } as never);

  it('refuses an import without the owner’s statement or purposes', async () => {
    await expect(importAll({ statement: ' ' })).rejects.toMatchObject({
      response: { errorCode: 'statement_required' },
    });
    await expect(importAll({ purposes: [] })).rejects.toMatchObject({
      response: { errorCode: 'purposes_required' },
    });
    expect((await service.list(chatbotId)).total).toBe(0);
  });

  it('previews, then imports with the statement, and lists the bad row', async () => {
    const preview = await service.importPreview(chatbotId, {
      csv: CSV,
      mapping: MAPPING,
    });
    expect(preview).toMatchObject({ existing: 0, optedOut: 0 });
    expect(preview.rows).toHaveLength(2);

    const result = await importAll({ tags: ['october drive'] });
    expect(result).toMatchObject({ created: 2, updated: 0, keptOptedOut: 0 });
    expect(result.problems).toEqual([
      { line: 4, problem: 'bad_phone', value: '123' },
    ]);

    const { items } = await service.list(chatbotId, { search: 'priya' });
    expect(items).toHaveLength(1);
    const priya = await service.get(chatbotId, items[0].id);
    expect(priya).toMatchObject({
      name: 'Priya Test',
      whatsappLast4: '0011',
      onWhatsApp: true,
      source: 'import',
      consent: {
        campaign: 'opted_in',
        reminder: 'opted_in',
        confirmation: 'no_opt_in',
      },
    });
    expect(priya.tags.sort()).toEqual([
      'october drive',
      'saturday',
      'volunteer',
    ]);
    expect(priya.consentHistory[0]).toMatchObject({
      kind: 'opt_in',
      how: 'import',
      statement: STATEMENT,
    });
  });

  it('a second import updates, merges tags and keeps a name the owner set', async () => {
    await importAll();
    const { items } = await service.list(chatbotId, { search: 'Ravi' });
    await service.update(chatbotId, items[0].id, { name: 'Ravi Kumar' });
    const again = await service.importContacts(chatbotId, {
      csv: 'Phone,Name,Tags\n9800000012,R.,regular',
      mapping: { phone: 0, name: 1, tags: 2 },
      statement: STATEMENT,
      purposes: ['campaign'],
    });
    expect(again).toMatchObject({ created: 0, updated: 1 });
    const ravi = await service.get(chatbotId, items[0].id);
    expect(ravi.name).toBe('Ravi Kumar');
    expect(ravi.tags.sort()).toEqual(['donor', 'regular']);
  });

  it('never opts back in someone who opted out', async () => {
    await ds.query(
      `INSERT INTO wa_contacts (phone_e164, phone_last4, consent_status, opted_out_at)
       VALUES ('919800000012', '0012', 'opted_out', now())`,
    );
    const preview = await service.importPreview(chatbotId, {
      csv: CSV,
      mapping: MAPPING,
    });
    expect(preview).toMatchObject({ existing: 1, optedOut: 1 });
    const result = await importAll();
    expect(result).toMatchObject({ created: 2, keptOptedOut: 1 });
    const { items } = await service.list(chatbotId, { search: 'Ravi' });
    expect(items[0].consent.campaign).toBe('no_opt_in');
  });

  it('STOP overrides every opt-in; START lifts nothing until a new opt-in', async () => {
    await importAll();
    const { items } = await service.list(chatbotId, { search: 'Priya' });
    const id = items[0].id;
    const [wa] = await ds.query(
      `SELECT id FROM wa_contacts WHERE phone_e164 = '919800000011'`,
    );

    await ledger.recordKeyword(wa.id, 'opt_out');
    expect(await ledger.stateFor(chatbotId, id, 'campaign')).toBe('opted_out');
    await ledger.recordKeyword(wa.id, 'opt_in');
    expect(await ledger.stateFor(chatbotId, id, 'campaign')).toBe('opted_out');

    // A booking opts in for messages about that entry only.
    const entry = '6f1d4c56-3b8f-4a5c-9b1d-1c9a8e7b6a50';
    await ledger.record({
      chatbotId,
      contactId: id,
      kind: 'opt_in',
      purposes: ['reminder', 'confirmation'],
      how: 'booking',
      entryId: entry,
    });
    expect(await ledger.stateFor(chatbotId, id, 'reminder', entry)).toBe(
      'opted_in',
    );
    expect(
      await ledger.stateFor(
        chatbotId,
        id,
        'reminder',
        '00000000-0000-4000-8000-000000000000',
      ),
    ).toBe('opted_out');
    expect(await ledger.stateFor(chatbotId, id, 'campaign')).toBe('opted_out');

    await service.recordConsent(chatbotId, id, {
      kind: 'opt_in',
      purposes: ['campaign'],
      how: 'form',
      statement: 'Signed up again on the paper form, 30 Nov.',
    });
    expect(await ledger.stateFor(chatbotId, id, 'campaign')).toBe('opted_in');
  });

  it('owner-recorded opt-in needs a statement', async () => {
    await importAll();
    const { items } = await service.list(chatbotId);
    await expect(
      service.recordConsent(chatbotId, items[0].id, {
        kind: 'opt_in',
        purposes: ['campaign'],
        how: 'owner',
      }),
    ).rejects.toMatchObject({ response: { errorCode: 'statement_required' } });
  });

  it('segments by tags, opt-in, last chat and list entries', async () => {
    await importAll({ purposes: ['campaign'] });
    const all = (await service.list(chatbotId)).items;
    const priya = all.find((c) => c.name === 'Priya Test')!;
    const ravi = all.find((c) => c.name === 'Ravi')!;

    expect(
      (await service.list(chatbotId, { tags: ['VOLUNTEER'] })).items.map(
        (c) => c.id,
      ),
    ).toEqual([priya.id]);
    expect(
      (await service.list(chatbotId, { tags: ['volunteer', 'donor'] })).total,
    ).toBe(0);
    expect(
      (await service.list(chatbotId, { optedInFor: 'campaign' })).total,
    ).toBe(2);
    expect(
      (await service.list(chatbotId, { optedInFor: 'reminder' })).total,
    ).toBe(0);

    await ds.query(
      `INSERT INTO chatbot_conversations (id, chatbot_id, contact_id, channel, started_at, last_message_at)
       VALUES (gen_random_uuid(), $1, $2, 'whatsapp', now() - interval '3 days', now() - interval '3 days')`,
      [chatbotId, ravi.id],
    );
    expect(
      (await service.list(chatbotId, { lastChatWithinDays: 7 })).items.map(
        (c) => c.id,
      ),
    ).toEqual([ravi.id]);
    expect(
      (await service.list(chatbotId, { lastChatWithinDays: 1 })).total,
    ).toBe(0);

    const [list] = await ds.query(
      `INSERT INTO collections (chatbot_id, key, name, settings) VALUES ($1, 'registrations', 'Registrations', '{"person_field":"person"}') RETURNING id`,
      [chatbotId],
    );
    await ds.query(
      `INSERT INTO collection_records (chatbot_id, collection_id, data, contact_id) VALUES
         ($1, $2, '{"status":"registered"}', $3), ($1, $2, '{"status":"cancelled"}', $4)`,
      [chatbotId, list.id, priya.id, ravi.id],
    );
    const registered = await service.list(chatbotId, {
      listEntries: { collectionKey: 'registrations' },
    });
    expect(registered.items.map((c) => c.id)).toEqual([priya.id]);
    const cancelled = await service.list(chatbotId, {
      listEntries: { collectionKey: 'registrations', statuses: ['cancelled'] },
    });
    expect(cancelled.items.map((c) => c.id)).toEqual([ravi.id]);
    expect((await service.tags(chatbotId)).map((t) => t.tag).sort()).toEqual([
      'donor',
      'saturday',
      'volunteer',
    ]);
  });
});
