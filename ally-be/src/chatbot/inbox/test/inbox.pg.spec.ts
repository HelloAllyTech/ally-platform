import { DataSource } from 'typeorm';
import {
  closeTestDataSource,
  describePg,
  openTestDataSource,
  resetTables,
  seedChatbot,
} from '../../../whatsapp/shared-store/test/shared-store.pg';
import { HandoverService } from '../../handover/handover.service';
import { InboxService } from '../inbox.service';

jest.mock('src/common/execution/execution-manager', () => ({
  ExecutionManager: {
    getUserId: () => 7,
    getTenantId: () => null,
    getExecutionId: () => undefined,
  },
}));

/**
 * The inbox on real Postgres (chunk 11a): two people taking over at the same instant (one wins),
 * and the list's order and unread counts. Runs only with CHATBOT_STORE_TEST_DB.
 */
describePg('Inbox (Postgres)', () => {
  let dataSource: DataSource;
  let bot: string;

  beforeAll(async () => {
    dataSource = await openTestDataSource();
  });
  afterAll(() => closeTestDataSource(dataSource));

  beforeEach(async () => {
    await resetTables(dataSource);
    await dataSource.query(`TRUNCATE chatbot_conversation_reads`);
    bot = await seedChatbot(dataSource);
    await dataSource
      .query(
        `INSERT INTO users (id, name, email, "createdAt", "updatedAt")
       VALUES (7, 'Asha Rao', 'asha@example.com', now(), now()), (8, 'Ravi Kumar', 'ravi@example.com', now(), now())
       ON CONFLICT (id) DO NOTHING`,
      )
      .catch(() => undefined);
  });

  async function chat(text: string, at: string, extra = ''): Promise<string> {
    const [contact] = await dataSource.query(
      `INSERT INTO chatbot_contacts (chatbot_id) VALUES ($1) RETURNING id`,
      [bot],
    );
    const [conversation] = await dataSource.query(
      `INSERT INTO chatbot_conversations (chatbot_id, contact_id, channel, started_at, last_message_at)
       VALUES ($1, $2, 'web', $3, $3) RETURNING id`,
      [bot, contact.id, at],
    );
    await dataSource.query(
      `INSERT INTO chatbot_messages (conversation_id, channel, direction, role, text, "createdAt")
       VALUES ($1, 'web', 'inbound', 'user', $2, $3)`,
      [conversation.id, text, at],
    );
    if (extra) {
      await dataSource.query(
        `UPDATE chatbot_conversations SET ${extra} WHERE id = $1`,
        [conversation.id],
      );
    }
    return conversation.id;
  }

  const handover = () =>
    new HandoverService(
      dataSource,
      {} as never,
      { publishInbox: jest.fn(), publishVisitor: jest.fn() } as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
    );

  it('two people taking over at once: exactly one wins', async () => {
    const id = await chat('Hello', '2026-11-09T10:00:00Z');
    const results = await Promise.allSettled([
      handover().takeOver(bot, id, 7),
      handover().takeOver(bot, id, 8),
    ]);
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect(results.filter((r) => r.status === 'rejected')).toHaveLength(1);
    const [row] = await dataSource.query(
      `SELECT handled_by_user_id FROM chatbot_conversations WHERE id = $1`,
      [id],
    );
    expect([7, 8]).toContain(row.handled_by_user_id);
  });

  it('lists Safety first, then Needs a person, then the newest; unread until opened', async () => {
    const older = await chat('Old question', '2026-11-09T08:00:00Z');
    const needs = await chat(
      'Talk to a person',
      '2026-11-09T09:00:00Z',
      `needs_person_since = now(), needs_person_reason = 'asked'`,
    );
    const safety = await chat(
      'Crisis',
      '2026-11-09T07:00:00Z',
      'safety_at = now()',
    );
    const newest = await chat('New question', '2026-11-09T11:00:00Z');
    const inbox = new InboxService(dataSource, {
      accessibleChatbotIds: async () => null,
    } as never);

    const list = await inbox.list();
    expect(list.map((c) => c.id)).toEqual([safety, needs, newest, older]);
    expect(list.find((c) => c.id === needs)).toMatchObject({
      state: 'needs_person',
      needsPersonReason: 'asked',
      unread: 1,
      visitor: expect.stringMatching(/^Visitor · \d{4}$/),
    });
    expect(
      (await inbox.list({ view: 'needs_person' })).map((c) => c.id),
    ).toEqual([needs]);

    await dataSource.query(
      `INSERT INTO chatbot_conversation_reads (conversation_id, user_id, read_at) VALUES ($1, 7, now())`,
      [newest],
    );
    expect((await inbox.list()).find((c) => c.id === newest)?.unread).toBe(0);
    expect(await inbox.counts()).toMatchObject({
      unread: 3,
      needsPerson: 1,
      safety: 1,
      people: { all: 4, needsPerson: 1 },
    });
  });

  // FIX-14DEC 9 counted people; FX21 TA-7: "Waiting for you" counts the chats that wait and lists
  // each of them, so the count and the list agree. All keeps one row per person.
  it('counts and lists each chat waiting, one row per person under All', async () => {
    const first = await chat(
      'Talk to a person',
      '2026-11-09T09:00:00Z',
      `needs_person_since = now(), needs_person_reason = 'asked'`,
    );
    const [{ contact_id }] = await dataSource.query(
      `SELECT contact_id FROM chatbot_conversations WHERE id = $1`,
      [first],
    );
    for (const at of ['2026-11-09T10:00:00Z', '2026-11-09T11:00:00Z']) {
      await dataSource.query(
        `INSERT INTO chatbot_conversations (chatbot_id, contact_id, channel, started_at, last_message_at, needs_person_since)
         VALUES ($1, $2, 'web', $3, $3, now())`,
        [bot, contact_id, at],
      );
    }
    // Someone else took this one over: it isn't waiting any more, so it's under All only.
    await chat(
      'Taken',
      '2026-11-09T12:00:00Z',
      `needs_person_since = now(), handled_by_user_id = 8`,
    );
    const inbox = new InboxService(dataSource, {
      accessibleChatbotIds: async () => null,
    } as never);
    const counts = await inbox.counts();
    expect(counts.people.needsPerson).toBe(3);
    expect(await inbox.list({ view: 'needs_person' })).toHaveLength(3);
    expect(await inbox.list()).toHaveLength(2);
  });

  // FX21 TA-7: an old crisis the person was answered in no longer hides their newest hand-over.
  it("a person's row shows their newest chat waiting for a person, not an old crisis", async () => {
    const crisis = await chat(
      'I want to end it',
      '2026-11-09T08:00:00Z',
      `safety_at = '2026-11-09T08:00:00Z', safety_first_at = '2026-11-09T08:00:00Z',
       needs_person_since = '2026-11-09T08:00:00Z', needs_person_reason = 'crisis'`,
    );
    const [{ contact_id }] = await dataSource.query(
      `SELECT contact_id FROM chatbot_conversations WHERE id = $1`,
      [crisis],
    );
    const [asked] = await dataSource.query(
      `INSERT INTO chatbot_conversations (chatbot_id, contact_id, channel, started_at, last_message_at,
                                          needs_person_since, needs_person_reason)
       VALUES ($1, $2, 'web', '2026-11-09T10:00:00Z', '2026-11-09T10:00:00Z',
               '2026-11-09T10:00:00Z', 'asked') RETURNING id`,
      [bot, contact_id],
    );
    const inbox = new InboxService(dataSource, {
      accessibleChatbotIds: async () => null,
    } as never);
    expect((await inbox.list({}, [bot])).map((c) => c.id)).toEqual([asked.id]);
    // Both wait, so both are listed under "Waiting for you": the crisis first (unread safety).
    expect(
      (await inbox.list({ view: 'needs_person' }, [bot])).map((c) => c.id),
    ).toEqual([crisis, asked.id]);
    expect((await inbox.counts([bot])).people.needsPerson).toBe(2);
  });

  // FX20 J (T20-18): "Waiting for you" lists the newest hand-over first, whatever was written since.
  it('lists waiting chats by their newest hand-over', async () => {
    // Handed over first, but the person wrote again later: still the older hand-over.
    const older = await chat(
      'Talk to a person',
      '2026-11-09T12:00:00Z',
      `needs_person_since = '2026-11-09T09:00:00Z', needs_person_reason = 'asked'`,
    );
    const newest = await chat(
      'I need a field officer',
      '2026-11-09T10:00:00Z',
      `needs_person_since = '2026-11-09T10:00:00Z', needs_person_reason = 'asked'`,
    );
    const inbox = new InboxService(dataSource, {
      accessibleChatbotIds: async () => null,
    } as never);
    expect(
      (await inbox.list({ view: 'needs_person' }, [bot])).map((c) => c.id),
    ).toEqual([newest, older]);
    expect((await inbox.list({}, [bot])).map((c) => c.id)).toEqual([
      newest,
      older,
    ]);
  });

  // RX1 G1: the list's one-line preview never shows an ID number, a phone or an email (an older
  // message, from before IDs were masked where stored, still has them).
  it('masks the preview line in the list', async () => {
    await chat(
      'aadhaar 4521 8890 1234, call 9822012345 or kamla@example.org',
      '2026-11-09T08:00:00Z',
    );
    const inbox = new InboxService(dataSource, {
      accessibleChatbotIds: async () => null,
    } as never);
    const [row] = await inbox.list({}, [bot]);
    expect(row.preview).toBe('aadhaar [id number], call [phone] or [email]');
  });

  // TF1 S5: Asha (signed in, named) showed as "Visitor · 0799" and "Visitor · 4477", one row per chat.
  it('one row per person, named from their contact, with their other chats in the thread', async () => {
    const first = await chat('My first question', '2026-11-09T08:00:00Z');
    const [{ contact_id: asha }] = await dataSource.query(
      `SELECT contact_id FROM chatbot_conversations WHERE id = $1`,
      [first],
    );
    await dataSource.query(
      `UPDATE chatbot_contacts SET display_name = 'Asha' WHERE id = $1`,
      [asha],
    );
    const second = await chat('Back again', '2026-11-09T10:00:00Z');
    await dataSource.query(
      `UPDATE chatbot_conversations SET contact_id = $2 WHERE id = $1`,
      [second, asha],
    );
    // Someone with only a verified email.
    const ravi = await chat('Hello', '2026-11-09T09:00:00Z');
    await dataSource.query(
      `INSERT INTO chatbot_contact_identities (contact_id, chatbot_id, channel, external_id, verified)
       SELECT contact_id, chatbot_id, 'email', 'ravi@example.com', true
         FROM chatbot_conversations WHERE id = $1`,
      [ravi],
    );
    const inbox = new InboxService(dataSource, {
      accessibleChatbotIds: async () => [bot],
      assert: async () => undefined,
    } as never);

    const list = await inbox.list();
    expect(list.map((c) => [c.id, c.visitor, c.chats])).toEqual([
      [second, 'Asha', 2],
      [ravi, 'ravi@example.com', 1],
    ]);

    const older = await inbox.thread(bot, first);
    expect(older?.otherChats.map((o) => o.id)).toEqual([second]);
    // Replies go where she is now.
    expect(older?.newerChatId).toBe(second);
    expect((await inbox.thread(bot, second))?.newerChatId).toBeNull();
  });

  // TF1 round 2 (Sahyog P2): after "Forget me" the row said "16 CHATS", erased ones included.
  it('does not count chats the person erased', async () => {
    const erased = await chat('[erased]', '2026-11-09T08:00:00Z');
    const [{ contact_id: ravi }] = await dataSource.query(
      `SELECT contact_id FROM chatbot_conversations WHERE id = $1`,
      [erased],
    );
    // The reply confirming the erasure comes after it and is not blanked.
    await dataSource.query(
      `INSERT INTO chatbot_messages (conversation_id, channel, direction, role, text, "createdAt")
       VALUES ($1, 'web', 'outbound', 'assistant', 'Done. I have erased your conversations.', '2026-11-09T08:01:00Z')`,
      [erased],
    );
    const kept = await chat('Still here', '2026-11-09T09:00:00Z');
    const later = await chat('Hello again', '2026-11-09T10:00:00Z');
    await dataSource.query(
      `UPDATE chatbot_conversations SET contact_id = $2 WHERE id = ANY($1::uuid[])`,
      [[kept, later], ravi],
    );
    const inbox = new InboxService(dataSource, {
      accessibleChatbotIds: async () => [bot],
      assert: async () => undefined,
    } as never);
    expect((await inbox.list()).map((c) => [c.id, c.chats])).toEqual([
      [later, 2],
    ]);
    expect(
      (await inbox.thread(bot, later))?.otherChats.map((o) => o.id),
    ).toEqual([kept]);
  });

  it('marks website chats, and filters Website apart from Bot page (chunk 13)', async () => {
    const page = await chat('From the page', '2026-11-09T10:00:00Z');
    const widget = await chat(
      'From the bubble',
      '2026-11-09T11:00:00Z',
      `metadata = '{"source": {"kind": "widget", "host": "https://sunrisemind.in", "page": null}}'::jsonb`,
    );
    const inbox = new InboxService(dataSource, {
      accessibleChatbotIds: async () => null,
      assert: async () => ({}),
    } as never);

    const list = await inbox.list();
    expect(list.find((c) => c.id === widget)?.source).toBe('widget');
    expect(list.find((c) => c.id === page)?.source).toBeNull();
    expect((await inbox.list({ channel: 'widget' })).map((c) => c.id)).toEqual([
      widget,
    ]);
    expect(
      (await inbox.list({ channel: 'web' as never })).map((c) => c.id),
    ).toEqual([page]);
    expect(
      (await inbox.thread(bot, widget)) as { source: string } | null,
    ).toMatchObject({ source: 'widget' });
  });
});
