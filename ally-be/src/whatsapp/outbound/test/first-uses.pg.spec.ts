import { DataSource } from 'typeorm';
import { ChatbotConversation } from 'src/chatbot/entity/chatbot-conversation.entity';
import { ChatbotMessage } from 'src/chatbot/entity/chatbot-message.entity';
import { LIST_ENTITIES } from 'src/chatbot/lists/list-entities';
import { ListRecordsService } from 'src/chatbot/lists/list-records.service';
import { seedLists } from 'src/chatbot/lists/list-seed';
import type { ListActor } from 'src/chatbot/lists/list-types';
import { ConversationService } from 'src/chatbot/service/conversation.service';
import {
  closeTestDataSource,
  describePg,
  openTestDataSource,
  resetTables,
  seedChatbot,
} from '../../shared-store/test/shared-store.pg';
import { recordedWebhook } from '../../test/fixtures/recorded';
import { ConsentLedgerService } from '../contacts/consent-ledger.service';
import { OutboundNumberService } from '../outbound-number.service';
import { OutboundSenderService } from '../send/outbound-sender.service';
import { MessageTemplatesService } from '../templates/message-templates.service';
import { TemplateFieldsService } from '../templates/template-fields';
import { EntryFactsService } from '../uses/entry-facts.service';
import { callbackDueAt, FirstUsesService } from '../uses/first-uses.service';
import { OutboundActionsService } from '../uses/outbound-actions.service';
import { addDays, atLocal, dayIn } from '../zone-time';

const OWNER: ListActor = { kind: 'user', userId: 1 };
const WABA = '102290129340398';
const ON = {
  outbound: {
    confirmations: true,
    reminders: true,
    callbackFollowUps: true,
    quietHours: { start: '00:00', end: '00:00' },
  },
};

describePg(
  'WA-B first uses: confirmations, reminders, follow-ups (Postgres)',
  () => {
    let ds: DataSource;
    let bot: string;
    let person: string;
    let records: ListRecordsService;
    let facts: EntryFactsService;
    let actions: OutboundActionsService;
    let uses: FirstUsesService;
    let templates: MessageTemplatesService;
    const tokens = { issue: jest.fn(async () => 'bt1.token') };
    let sent = 0;
    const provider = {
      listTemplates: jest.fn(async () => recordedWebhook('template-list').data),
      sendTemplate: jest.fn(async () => ({
        providerMessageId: `wamid.t${++sent}`,
      })),
      sendText: jest.fn(async () => ({
        providerMessageId: `wamid.x${++sent}`,
      })),
    };

    beforeAll(async () => {
      ds = await openTestDataSource(LIST_ENTITIES);
    });
    afterAll(() => closeTestDataSource(ds));

    beforeEach(async () => {
      await resetTables(ds);
      await ds.query(
        `TRUNCATE wa_message_templates, wa_outbound_sends, contact_consents, outbound_actions`,
      );
      jest.clearAllMocks();
      bot = await seedChatbot(ds, 'Sukoon Clinic');
      await ds.query(`UPDATE chatbots SET settings = $2 WHERE id = $1`, [
        bot,
        JSON.stringify(ON),
      ]);
      person = (await seedLists(ds, bot)).testPersonId;
      // The Test person is also on WhatsApp.
      await ds.query(
        `INSERT INTO wa_contacts (phone_e164, phone_last4, consent_status) VALUES ('919800000011', '0011', 'granted')`,
      );
      await ds.query(
        `INSERT INTO chatbot_contact_identities (contact_id, chatbot_id, channel, external_id) VALUES ($1, $2, 'whatsapp', '919800000011')`,
        [person, bot],
      );

      const numbers = {
        forChatbot: async () => ({
          businessNumberId: null,
          wabaId: WABA,
          creds: {},
          settings: {},
        }),
      } as unknown as OutboundNumberService;
      templates = new MessageTemplatesService(ds, numbers, provider as never);
      await templates.sync(bot);
      const reminder = (await templates.list(bot)).find(
        (t) => t.name === 'appointment_reminder',
      )!;
      await templates.setVariableMap(bot, reminder.id, {
        '1': 'person_name',
        '2': 'entry_date',
        '3': 'entry_time',
      });
      // booking_confirmed approved too, for the confirmation outside the window.
      await ds.query(
        `UPDATE wa_message_templates SET status = 'approved', variable_map = '{"1":"person_name","2":"entry_date"}' WHERE name = 'booking_confirmed'`,
      );

      const ledger = new ConsentLedgerService(ds);
      const sender = new OutboundSenderService(
        ds,
        numbers,
        templates,
        ledger,
        provider as never,
      );
      records = new ListRecordsService(ds);
      facts = new EntryFactsService(ds);
      actions = new OutboundActionsService(ds, facts, records, tokens as never);
      uses = new FirstUsesService(
        ds,
        facts,
        sender,
        ledger,
        templates,
        numbers,
        actions,
      );
    });

    const slotAt = async (at: Date) =>
      (
        await records.create(bot, 'slots', OWNER, {
          starts_at: at.toISOString(),
          practitioner: 'Dr Rao',
        })
      ).record.id;
    const book = async (at: Date) =>
      (
        await records.create(bot, 'appointments', OWNER, {
          slot: await slotAt(at),
          client: person,
        })
      ).record.id;
    const zone = 'Asia/Kolkata';
    const tomorrowAt = (hh: number) =>
      atLocal(zone, addDays(dayIn(zone, new Date()), 1), hh * 60);

    it('reads an appointment’s time from its slot, and its day in the assistant’s zone', async () => {
      const at = tomorrowAt(16);
      const entry = await book(at);
      const f = await facts.factsFor(bot, entry);
      expect(f).toMatchObject({
        collectionKey: 'appointments',
        contactId: person,
        status: 'booked',
        timeZone: zone,
      });
      expect(f!.startsAt!.getTime()).toBe(at.getTime());
      expect(f!.startsOnLocal).toBe(addDays(dayIn(zone, new Date()), 1));
    });

    it('queues one reminder the day before, with Confirm, Change and Cancel', async () => {
      const entry = await book(tomorrowAt(16));
      await book(atLocal(zone, addDays(dayIn(zone, new Date()), 3), 16 * 60)); // not tomorrow

      expect(await uses.runReminders()).toBe(1);
      expect(await uses.runReminders()).toBe(0);
      const rows = await ds.query(
        `SELECT purpose, entry_id, template_name, variables, button_payloads FROM wa_outbound_sends`,
      );
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({
        purpose: 'reminder',
        entry_id: entry,
        template_name: 'appointment_reminder',
      });
      expect(rows[0].variables['1']).toBe('Test person');
      expect(rows[0].button_payloads).toHaveLength(3);
      const kinds = await ds.query(
        `SELECT kind FROM outbound_actions ORDER BY kind`,
      );
      expect(kinds.map((k: { kind: string }) => k.kind)).toEqual([
        'cancel',
        'change',
        'confirm',
      ]);
      // The booking itself was recorded as the opt-in for messages about it.
      expect(
        await ds.query(`SELECT how, entry_id FROM contact_consents`),
      ).toEqual([{ how: 'booking', entry_id: entry }]);
    });

    it('uses the assistant’s own time zone for "tomorrow"', async () => {
      await ds.query(
        `UPDATE chatbots SET settings = settings || '{"timeZone":"America/New_York"}' WHERE id = $1`,
        [bot],
      );
      const ny = 'America/New_York';
      await book(atLocal(ny, addDays(dayIn(ny, new Date()), 1), 9 * 60));
      expect(await uses.runReminders()).toBe(1);
    });

    it('a moved booking gets a new reminder; the old one is dropped', async () => {
      const entry = await book(tomorrowAt(16));
      await ds.query(
        `UPDATE chatbots SET settings = jsonb_set(settings, '{outbound,quietHours}', '{"start":"00:00","end":"23:59"}') WHERE id = $1`,
        [bot],
      );
      await uses.runReminders(); // held by quiet hours: still queued
      const newSlot = await slotAt(tomorrowAt(18));
      await ds.query(
        `UPDATE collection_records SET data = data || jsonb_build_object('slot', $2::text) WHERE id = $1`,
        [entry, newSlot],
      );
      expect(await uses.runReminders()).toBe(1);
      const rows = await ds.query(
        `SELECT status, skip_reason FROM wa_outbound_sends ORDER BY "createdAt"`,
      );
      expect(rows[0]).toEqual({
        status: 'skipped',
        skip_reason: 'entry_changed',
      });
      expect(rows[1].status).toBe('queued');
    });

    it('a cancelled booking’s queued reminder is never sent', async () => {
      const entry = await book(tomorrowAt(16));
      await ds.query(
        `UPDATE chatbots SET settings = jsonb_set(settings, '{outbound,quietHours}', '{"start":"00:00","end":"23:59"}') WHERE id = $1`,
        [bot],
      );
      await uses.runReminders();
      await records.update(
        bot,
        'appointments',
        OWNER,
        entry,
        { status: 'cancelled' },
        undefined,
      );
      await ds.query(
        `UPDATE chatbots SET settings = jsonb_set(settings, '{outbound,quietHours}', '{"start":"00:00","end":"00:00"}') WHERE id = $1`,
        [bot],
      );
      await ds.query(
        `UPDATE wa_outbound_sends SET not_before = now() - interval '1 minute'`,
      );
      const sender = (uses as unknown as { sender: OutboundSenderService })
        .sender;
      await sender.runDue();
      expect(provider.sendTemplate).not.toHaveBeenCalled();
      expect(
        await ds.query(`SELECT skip_reason FROM wa_outbound_sends`),
      ).toEqual([{ skip_reason: 'entry_changed' }]);
    });

    it('nothing while the switch is off', async () => {
      await ds.query(`UPDATE chatbots SET settings = '{}' WHERE id = $1`, [
        bot,
      ]);
      await book(tomorrowAt(16));
      expect(await uses.runReminders()).toBe(0);
    });

    it('a reminder’s Confirm marks the booking confirmed and thanks them; once only', async () => {
      const entry = await book(tomorrowAt(16));
      const [payload] = await actions.payloadsFor({
        chatbotId: bot,
        contactId: person,
        entryId: entry,
        buttons: ['Confirm', 'Change', 'Cancel'],
        expiresAt: tomorrowAt(16),
      });
      const where = {
        chatbotId: bot,
        conversationId: '00000000-0000-4000-8000-0000000000aa',
        contactId: person,
        language: 'en' as const,
      };
      expect(await actions.tap(payload, where)).toEqual({
        kind: 'reply',
        text: 'Thank you, see you then.',
      });
      const [row] = await ds.query(
        `SELECT data->>'status' AS status FROM collection_records WHERE id = $1`,
        [entry],
      );
      expect(row.status).toBe('confirmed');
      expect(await actions.tap(payload, where)).toEqual({ kind: 'words' });
    });

    it('Change and Cancel go on through BT1’s tap path, for that entry', async () => {
      const entry = await book(tomorrowAt(16));
      const [, change, cancel] = await actions.payloadsFor({
        chatbotId: bot,
        contactId: person,
        entryId: entry,
        buttons: ['Confirm', 'Change', 'Cancel'],
        expiresAt: tomorrowAt(16),
      });
      const where = {
        chatbotId: bot,
        conversationId: '00000000-0000-4000-8000-0000000000aa',
        contactId: person,
        language: 'hi-latn' as const,
      };
      expect(await actions.tap(cancel, where)).toEqual({
        kind: 'bt1',
        actionId: 'bt1.token',
      });
      expect(tokens.issue).toHaveBeenLastCalledWith(
        expect.objectContaining({
          kind: 'cancel',
          entryId: entry,
          contactId: person,
          text: expect.stringMatching(
            /^Kripya .* ki meri booking cancel karein\.$/,
          ),
        }),
      );
      await actions.tap(change, where);
      expect(tokens.issue).toHaveBeenLastCalledWith(
        expect.objectContaining({ kind: 'move', entryId: entry }),
      );
    });

    it('an expired button, or someone else’s, reads as words', async () => {
      const entry = await book(tomorrowAt(16));
      const [expired] = await actions.payloadsFor({
        chatbotId: bot,
        contactId: person,
        entryId: entry,
        buttons: ['Confirm'],
        expiresAt: new Date(Date.now() - 1000),
      });
      const [mine] = await actions.payloadsFor({
        chatbotId: bot,
        contactId: person,
        entryId: entry,
        buttons: ['Confirm'],
        expiresAt: tomorrowAt(16),
      });
      const where = {
        chatbotId: bot,
        conversationId: '00000000-0000-4000-8000-0000000000aa',
        contactId: person,
        language: 'en' as const,
      };
      expect(await actions.tap(expired, where)).toEqual({ kind: 'words' });
      const other = (
        await ds.query(
          `INSERT INTO chatbot_contacts (chatbot_id) VALUES ($1) RETURNING id`,
          [bot],
        )
      )[0].id;
      expect(await actions.tap(mine, { ...where, contactId: other })).toEqual({
        kind: 'words',
      });
      expect(await actions.tap('outbound:../../etc', where)).toEqual({
        kind: 'words',
      });
    });

    describe('a typed "cancel"', () => {
      const where = () => ({
        chatbotId: bot,
        conversationId: '00000000-0000-4000-8000-0000000000aa',
        contactId: person,
        language: 'en' as const,
      });
      const inDays = (n: number) =>
        atLocal(zone, addDays(dayIn(zone, new Date()), n), 16 * 60);
      const sentAbout = (entry: string, purpose: string, hoursAgo: number) =>
        ds.query(
          `INSERT INTO wa_outbound_sends (idempotency_key, chatbot_id, contact_id, purpose, entry_id, status, sent_at)
           VALUES ($1, $2, $3, $4, $5, 'sent', $6)`,
          [
            `test:${entry}:${purpose}`,
            bot,
            person,
            purpose,
            entry,
            new Date(Date.now() - hoursAgo * 3600_000),
          ],
        );

      it('cancels their next booking still to come, through BT1’s card', async () => {
        await book(inDays(5));
        const next = await book(inDays(2));
        expect(await actions.typedCancel(where())).toBe('bt1.token');
        expect(tokens.issue).toHaveBeenLastCalledWith(
          expect.objectContaining({
            kind: 'cancel',
            entryId: next,
            contactId: person,
            text: expect.stringMatching(/^Please cancel my booking for .*\.$/),
          }),
        );
      });

      it('means the booking a reminder or confirmation was about in the last 48 hours', async () => {
        await book(inDays(1));
        const later = await book(inDays(6));
        await sentAbout(later, 'confirmation', 47);
        await actions.typedCancel(where());
        expect(tokens.issue).toHaveBeenLastCalledWith(
          expect.objectContaining({ kind: 'cancel', entryId: later }),
        );
      });

      it('a message older than 48 hours doesn’t count', async () => {
        const soon = await book(inDays(1));
        const later = await book(inDays(6));
        await sentAbout(later, 'reminder', 49);
        await actions.typedCancel(where());
        expect(tokens.issue).toHaveBeenLastCalledWith(
          expect.objectContaining({ entryId: soon }),
        );
      });

      it('null with no booking to come, so the words opt out', async () => {
        const past = await book(inDays(-1));
        await sentAbout(past, 'reminder', 30);
        const cancelled = await book(inDays(3));
        await ds.query(
          `UPDATE collection_records SET data = data || '{"status":"cancelled"}' WHERE id = $1`,
          [cancelled],
        );
        expect(await actions.typedCancel(where())).toBeNull();
        expect(
          await actions.typedCancel({ ...where(), contactId: null }),
        ).toBeNull();
        expect(tokens.issue).not.toHaveBeenCalled();
      });
    });

    describe('details filled from list fields', () => {
      const BOT_ROW = () => ({
        id: bot,
        name: 'Sukoon Clinic',
        safety_pack: null,
        settings: null,
      });
      const reminderWith = async (variableMap: Record<string, unknown>) => {
        const t = (await templates.list(bot)).find(
          (x) => x.name === 'appointment_reminder',
        )!;
        return { ...t, variableMap } as typeof t;
      };

      it('offers short fields and leaves out notes, status, people and links', async () => {
        const lists = await new TemplateFieldsService(ds).available(bot, false);
        const keys = (list: string) =>
          lists.find((l) => l.list === list)?.fields.map((f) => f.key) ?? [];
        expect(keys('slots')).toEqual(
          expect.arrayContaining(['practitioner', 'starts_at']),
        );
        expect(keys('slots')).not.toContain('open');
        expect(keys('appointments')).toEqual(
          expect.arrayContaining(['service', 'booked_for']),
        );
        for (const hidden of ['notes', 'status', 'client', 'slot'])
          expect(keys('appointments')).not.toContain(hidden);
        expect(
          await new TemplateFieldsService(ds).available(bot, true),
        ).toEqual([]);
      });

      it('fills a detail from the booking’s slot, dates in the assistant’s zone', async () => {
        const at = tomorrowAt(16);
        const facts = await new EntryFactsService(ds).factsFor(
          bot,
          await book(at),
        );
        const vars = await uses.variablesFor(
          BOT_ROW(),
          facts!,
          await reminderWith({
            '1': 'person_name',
            '2': { list: 'slots', field: 'practitioner' },
            '3': { list: 'slots', field: 'starts_at' },
          }),
        );
        expect(vars['2']).toBe('Dr Rao');
        expect(vars['3']).toMatch(/4:00\s?pm$/i);
      });

      it('uses the fallback when the booking has no value, and leaves the detail out without one', async () => {
        const facts = await new EntryFactsService(ds).factsFor(
          bot,
          await book(tomorrowAt(16)),
        );
        const vars = await uses.variablesFor(
          BOT_ROW(),
          facts!,
          await reminderWith({
            '1': {
              list: 'appointments',
              field: 'booked_for',
              fallback: 'person_name',
            },
            '2': { list: 'appointments', field: 'service' },
            '3': {
              list: 'event_registrations',
              field: 'event',
              fallback: 'assistant_name',
            },
          }),
        );
        expect(vars['1']).toBe('Test person');
        expect(vars['2']).toBeUndefined();
        expect(vars['3']).toBe('Sukoon Clinic');
      });

      it('a field marked private after the template was saved fills nothing', async () => {
        const facts = await new EntryFactsService(ds).factsFor(
          bot,
          await book(tomorrowAt(16)),
        );
        await ds.query(
          `UPDATE collection_fields SET privacy = '{"never_store": true}'
            WHERE key = 'practitioner'
              AND collection_id IN (SELECT id FROM collections WHERE chatbot_id = $1)`,
          [bot],
        );
        const vars = await uses.variablesFor(
          BOT_ROW(),
          facts!,
          await reminderWith({ '2': { list: 'slots', field: 'practitioner' } }),
        );
        expect(vars['2']).toBeUndefined();
      });

      it('saving refuses a field a message may not say, and keeps one it may', async () => {
        const t = (await templates.list(bot)).find(
          (x) => x.name === 'appointment_reminder',
        )!;
        await expect(
          templates.setVariableMap(bot, t.id, {
            '1': 'person_name',
            '2': { list: 'appointments', field: 'notes' },
          }),
        ).rejects.toMatchObject({
          response: { problems: ['variable_field_unknown'] },
        });
        await templates.setVariableMap(bot, t.id, {
          '1': 'person_name',
          '2': {
            list: 'slots',
            field: 'practitioner',
            fallback: 'entry_place',
          },
        });
        expect(
          (await templates.list(bot)).find((x) => x.id === t.id)!.variableMap[
            '2'
          ],
        ).toEqual({
          list: 'slots',
          field: 'practitioner',
          fallback: 'entry_place',
        });
      });
    });

    it('confirms a booking right after it (template outside the window), and skips one made in this chat', async () => {
      const entry = await book(tomorrowAt(16));
      const web = await uses.onEntryCreated({
        chatbotId: bot,
        listKey: 'appointments',
        entryId: entry,
        actor: 'user',
      });
      expect(web).toMatchObject({ status: 'sent' });
      expect(provider.sendTemplate).toHaveBeenCalledWith(
        '919800000011',
        expect.objectContaining({ name: 'booking_confirmed' }),
        {},
      );

      // Booked by the agent in the WhatsApp chat a minute ago: the done card already said so.
      const conversations = new ConversationService(
        ds,
        ds.getRepository(ChatbotConversation),
        ds.getRepository(ChatbotMessage),
      );
      const thread = await conversations.openConversation(
        bot,
        person,
        'whatsapp' as never,
        { idleWindowMinutes: 1440 },
      );
      await ds.query(
        `INSERT INTO chatbot_messages (conversation_id, channel, direction, role, text) VALUES ($1, 'whatsapp', 'inbound', 'user', 'book 4pm')`,
        [thread.id],
      );
      const inChat = await book(tomorrowAt(17));
      expect(
        await uses.onEntryCreated({
          chatbotId: bot,
          listKey: 'appointments',
          entryId: inChat,
          actor: 'agent',
        }),
      ).toMatchObject({
        status: 'skipped',
        reason: 'confirmed_in_chat',
      });
      // The same booking made from the bot page while the window is open gets the free-text line.
      await records.update(
        bot,
        'appointments',
        OWNER,
        entry,
        { status: 'cancelled' },
        undefined,
      ); // two per person
      const fromPage = await book(tomorrowAt(18));
      expect(
        await uses.onEntryCreated({
          chatbotId: bot,
          listKey: 'appointments',
          entryId: fromPage,
          actor: 'user',
        }),
      ).toMatchObject({ status: 'sent' });
      expect(provider.sendText).toHaveBeenCalledWith(
        '919800000011',
        expect.stringMatching(
          /^You're booked: .*, (4|6):00 pm\. Reply here if you need to change it\.$/,
        ),
        {},
      );
    });

    it('emits the created event only after a real write, never on a dry run', async () => {
      const events = { emitAsync: jest.fn(async () => []) };
      const withEvents = new ListRecordsService(ds, events as never);
      const slot = await slotAt(tomorrowAt(12));
      await withEvents.create(
        bot,
        'appointments',
        OWNER,
        { slot, client: person },
        { dryRun: true },
      );
      expect(events.emitAsync).not.toHaveBeenCalled();
      const { record } = await withEvents.create(bot, 'appointments', OWNER, {
        slot,
        client: person,
      });
      expect(events.emitAsync).toHaveBeenCalledWith('list.entry.created', {
        chatbotId: bot,
        listKey: 'appointments',
        entryId: record.id,
        actor: 'user',
      });
    });

    it('a callback request still open after its time gets one follow-up', async () => {
      const [list] = await ds.query(
        `INSERT INTO collections (chatbot_id, key, name, settings, agent_read)
       VALUES ($1, 'callback_requests', 'Callback requests', '{"person_field":"requester"}', true) RETURNING id`,
        [bot],
      );
      await ds.query(
        `INSERT INTO collection_fields (collection_id, key, label, type, options, position) VALUES
         ($1, 'requester', 'Requester', 'relation', '{"to":"contact"}', 0),
         ($1, 'preferred_day', 'Preferred day', 'date', '{}', 1),
         ($1, 'preferred_time', 'Preferred time', 'select', '{"values":["morning","afternoon","evening","any time"]}', 2),
         ($1, 'status', 'Status', 'select', '{"values":["requested","called","closed","withdrawn"]}', 3)`,
        [list.id],
      );
      const yesterday = addDays(dayIn(zone, new Date()), -1);
      const insert = (day: string, status: string) =>
        ds.query(
          `INSERT INTO collection_records (chatbot_id, collection_id, data, contact_id)
         VALUES ($1, $2, jsonb_build_object('requester', $3::text, 'preferred_day', $4::text,
                 'preferred_time', 'morning', 'status', $5::text), $3::uuid) RETURNING id`,
          [bot, list.id, person, day, status],
        );
      const [open] = await insert(yesterday, 'requested');
      await insert(yesterday, 'called');
      await insert(addDays(dayIn(zone, new Date()), 2), 'requested');

      expect(await uses.runCallbackFollowUps()).toBe(1);
      expect(await uses.runCallbackFollowUps()).toBe(0);
      const rows = await ds.query(
        `SELECT purpose, entry_id, idempotency_key, status FROM wa_outbound_sends`,
      );
      expect(rows).toEqual([
        {
          purpose: 'follow_up',
          entry_id: open.id,
          idempotency_key: `callback:${open.id}`,
          status: 'skipped',
        },
      ]);
      // callback_followup isn't approved in the recorded list, and the window is closed.
      expect(
        await ds.query(`SELECT skip_reason FROM wa_outbound_sends`),
      ).toEqual([{ skip_reason: 'template_not_approved' }]);
    });
  },
);

describe('WA-B callback follow-up due time', () => {
  const base = {
    entryId: 'e',
    chatbotId: 'b',
    collectionKey: 'callback_requests',
    collectionName: 'Callback requests',
    contactId: 'c',
    status: 'requested',
    startsAt: null,
    startsOnLocal: null,
    place: null,
    title: null,
    timeZone: 'Asia/Kolkata',
  };
  it('the end of the asked-for time of day plus two hours, in the assistant’s zone', () => {
    const due = callbackDueAt(
      { ...base, day: '2026-12-01', data: { preferred_time: 'morning' } },
      new Date(),
    );
    expect(due.toISOString()).toBe('2026-12-01T08:30:00.000Z'); // 12:00 + 2 h IST
    const any = callbackDueAt(
      { ...base, day: '2026-12-01', data: {} },
      new Date(),
    );
    expect(any.toISOString()).toBe('2026-12-01T17:30:00.000Z'); // 21:00 + 2 h IST
  });
  it('without a day: a day after the request, plus two hours', () => {
    const created = new Date('2026-11-30T10:00:00Z');
    expect(
      callbackDueAt({ ...base, day: null, data: {} }, created).toISOString(),
    ).toBe('2026-12-01T12:00:00.000Z');
  });
});
