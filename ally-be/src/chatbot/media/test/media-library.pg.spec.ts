import { DataSource } from 'typeorm';
import {
  closeTestDataSource,
  describePg,
  openTestDataSource,
  resetTables,
  seedChatbot,
  seedWhatsAppThread,
} from '../../../whatsapp/shared-store/test/shared-store.pg';
import { ChatbotMedia } from '../../entity/chatbot-media.entity';
import { atRiskWithin24h } from '../at-risk';
import {
  MediaLibraryService,
  pendingMedia,
  publishMedia,
} from '../media-library.service';

/**
 * MM1 on real Postgres: Publish changes (a new item reaches people only after publishing), the
 * at-risk check over every table a flag lands in, sends and the "may not have fitted" note.
 * Runs only with CHATBOT_STORE_TEST_DB (a database migrated to the full schema).
 */
describePg('Media library (Postgres)', () => {
  let dataSource: DataSource;
  let bot: string;
  let library: MediaLibraryService;

  beforeAll(async () => {
    dataSource = await openTestDataSource([ChatbotMedia]);
    library = new MediaLibraryService(
      dataSource.getRepository(ChatbotMedia),
      dataSource,
      { s3: { audioBucket: 'test-bucket' } } as never,
      undefined,
    );
  });
  afterAll(() => closeTestDataSource(dataSource));

  beforeEach(async () => {
    await resetTables(dataSource);
    await dataSource.query(`TRUNCATE chatbot_media CASCADE`);
    bot = await seedChatbot(dataSource);
  });

  async function item(
    extra: Partial<ChatbotMedia> = {},
  ): Promise<ChatbotMedia> {
    return dataSource.getRepository(ChatbotMedia).save({
      chatbotId: bot,
      kind: 'image',
      title: 'Map to the clinic',
      sendWhen: 'someone asks where we are',
      caption: null,
      altText: 'A map of Lake Road',
      languages: [],
      active: true,
      live: null,
      bucket: 'test-bucket',
      keys: { main: 'assistant-media/x/main.jpg' },
      mimeType: 'image/jpeg',
      sizeBytes: 500_000,
      mainBytes: 400_000,
      sha256: Math.random().toString(16).slice(2).padEnd(64, '0'),
      fileName: 'map.png',
      ...extra,
    } as ChatbotMedia);
  }

  describe('Publish changes', () => {
    it('reaches people only after publishing', async () => {
      const map = await item();
      expect(await library.offerFor(bot, 'en')).toEqual([]);
      expect(await library.offerFor(bot, 'en', { draft: true })).toHaveLength(
        1,
      );
      expect(await pendingMedia(dataSource.manager, bot)).toEqual([
        { id: map.id, title: 'Map to the clinic', change: 'added' },
      ]);

      await publishMedia(dataSource.manager, bot);
      expect(await pendingMedia(dataSource.manager, bot)).toEqual([]);
      const [offer] = await library.offerFor(bot, 'en');
      expect(offer).toMatchObject({ id: map.id, title: 'Map to the clinic' });
      expect(offer.ref).toMatch(/^m[0-9a-f]{4,}$/);
      expect((await library.list(bot)).items[0].status).toBe('live');
    });

    it('keeps the published copy until an edit is published', async () => {
      await item();
      await publishMedia(dataSource.manager, bot);
      const [row] = await dataSource.getRepository(ChatbotMedia).find();
      await library.update(bot, row.id, {
        sendWhen: 'someone asks for directions',
      });
      expect((await library.offerFor(bot, 'en'))[0].sendWhen).toBe(
        'someone asks where we are',
      );
      expect(await pendingMedia(dataSource.manager, bot)).toEqual([
        { id: row.id, title: 'Map to the clinic', change: 'changed' },
      ]);
      await publishMedia(dataSource.manager, bot);
      expect((await library.offerFor(bot, 'en'))[0].sendWhen).toBe(
        'someone asks for directions',
      );
    });

    it('says when only the switch changed', async () => {
      const map = await item();
      await publishMedia(dataSource.manager, bot);
      await library.update(bot, map.id, { active: false });
      expect(await pendingMedia(dataSource.manager, bot)).toEqual([
        { id: map.id, title: 'Map to the clinic', change: 'turned_off' },
      ]);
      expect(await library.offerFor(bot, 'en')).toHaveLength(1);
    });

    it('removes on publish, restorable until then', async () => {
      const map = await item();
      await publishMedia(dataSource.manager, bot);
      await library.remove(bot, map.id);
      expect(await library.offerFor(bot, 'en')).toEqual([]);
      expect(await pendingMedia(dataSource.manager, bot)).toEqual([
        { id: map.id, title: 'Map to the clinic', change: 'removed' },
      ]);
      await library.restore(bot, map.id);
      expect(await library.offerFor(bot, 'en')).toHaveLength(1);

      await library.remove(bot, map.id);
      await publishMedia(dataSource.manager, bot);
      expect((await library.list(bot)).items).toEqual([]);
      expect(await library.purgeRemoved()).toBe(1);
      expect(await dataSource.getRepository(ChatbotMedia).count()).toBe(0);
    });

    it('applies at once while the assistant is not live', async () => {
      await dataSource.query(
        `UPDATE chatbots SET status = 'draft' WHERE id = $1`,
        [bot],
      );
      const map = await item();
      await library.update(bot, map.id, { title: 'Map' });
      expect((await library.offerFor(bot, 'en'))[0].title).toBe('Map');
      await library.remove(bot, map.id);
      expect(await dataSource.getRepository(ChatbotMedia).count()).toBe(0);
    });

    it('offers only items that suit the language, and photos with a description', async () => {
      await item({
        title: 'Hindi welcome',
        kind: 'audio',
        languages: ['hi'],
        altText: null,
      });
      await item({ title: 'No description', altText: null });
      await item({ title: 'No line', sendWhen: '' });
      await publishMedia(dataSource.manager, bot);
      expect((await library.offerFor(bot, 'en')).map((o) => o.title)).toEqual(
        [],
      );
      expect((await library.offerFor(bot, 'hi')).map((o) => o.title)).toEqual([
        'Hindi welcome',
      ]);
    });

    it('serves CP1 the published item only', async () => {
      const map = await item();
      expect(await library.liveItem(bot, map.id)).toBeNull();
      await publishMedia(dataSource.manager, bot);
      expect(await library.liveItem(bot, map.id)).toMatchObject({
        id: map.id,
        title: 'Map to the clinic',
        mainBytes: 400_000,
      });
    });
  });

  describe('sends', () => {
    it('knows what was sent in a conversation, and notes what may not have fitted', async () => {
      const map = await item();
      await publishMedia(dataSource.manager, bot);
      const base = {
        chatbotId: bot,
        mediaId: map.id,
        runId: 'r',
        channel: 'page' as const,
        reply: '…',
      };
      await library.recordSend({
        ...base,
        conversationId: 'c1',
        fitted: true,
        question: 'Where are you?',
      });
      await library.recordSend({
        ...base,
        conversationId: 'c2',
        fitted: false,
        question: 'Is parking free?',
      });
      await library.recordSend({
        ...base,
        conversationId: 'c3',
        fitted: false,
        question: 'Home visits?',
      });
      expect(await library.sentIn('c1', map.id)).toBe(true);
      expect(await library.sentIn('c9', map.id)).toBe(false);
      const [view] = (await library.list(bot)).items;
      expect(view.mismatchCount).toBe(2);
      expect(view.mismatchExamples).toEqual([
        'Home visits?',
        'Is parking free?',
      ]);

      // A new line starts the count again.
      await library.update(bot, map.id, {
        sendWhen: 'someone asks for directions',
      });
      expect((await library.list(bot)).items[0].mismatchCount).toBe(0);
    });

    it('counts storage for the 200 MB cap', async () => {
      await item();
      await item();
      expect(await library.usedBytes(bot)).toBe(1_000_000);
    });
  });

  describe('atRiskWithin24h', () => {
    async function conversation(extra = '') {
      const [contact] = await dataSource.query(
        `INSERT INTO chatbot_contacts (chatbot_id) VALUES ($1) RETURNING id`,
        [bot],
      );
      const [row] = await dataSource.query(
        `INSERT INTO chatbot_conversations (chatbot_id, contact_id, channel, started_at, last_message_at)
         VALUES ($1, $2, 'web', now(), now()) RETURNING id`,
        [bot, contact.id],
      );
      if (extra) {
        await dataSource.query(
          `UPDATE chatbot_conversations SET ${extra} WHERE id = $1`,
          [row.id],
        );
      }
      return {
        conversationId: row.id as string,
        contactId: contact.id as string,
      };
    }

    it('is false for someone never flagged, and for Try it', async () => {
      const c = await conversation();
      expect(
        await atRiskWithin24h(dataSource, c.conversationId, c.contactId),
      ).toBe(false);
      expect(await atRiskWithin24h(dataSource, 'preview-1', null)).toBe(false);
    });

    it('is true after a flag in the last 24 hours, false after', async () => {
      const recent = await conversation(
        `safety_at = now() - interval '2 hours'`,
      );
      expect(
        await atRiskWithin24h(dataSource, recent.conversationId, null),
      ).toBe(true);
      const old = await conversation(`safety_at = now() - interval '30 hours'`);
      expect(await atRiskWithin24h(dataSource, old.conversationId, null)).toBe(
        false,
      );
    });

    it("covers the person's other conversations with the assistant", async () => {
      const flagged = await conversation(
        `safety_at = now() - interval '1 hour'`,
      );
      const [other] = await dataSource.query(
        `INSERT INTO chatbot_conversations (chatbot_id, contact_id, channel, started_at, last_message_at)
         VALUES ($1, $2, 'web', now(), now()) RETURNING id`,
        [bot, flagged.contactId],
      );
      expect(
        await atRiskWithin24h(dataSource, other.id, flagged.contactId),
      ).toBe(true);
    });

    it('reads a crisis reply in the shared store', async () => {
      const c = await conversation();
      await dataSource.query(
        `INSERT INTO chatbot_messages (conversation_id, channel, direction, role, text, handled_by)
         VALUES ($1, 'web', 'outbound', 'assistant', 'crisis reply', 'crisis')`,
        [c.conversationId],
      );
      expect(await atRiskWithin24h(dataSource, c.conversationId, null)).toBe(
        true,
      );
    });

    it("reads WhatsApp's own tables, across the person's threads", async () => {
      const first = await seedWhatsAppThread(dataSource, {
        chatbotId: bot,
        messages: [
          { body: 'crisis reply', direction: 'outbound', at: new Date() },
        ],
      });
      await dataSource.query(
        `UPDATE wa_messages SET handled_by = 'crisis' WHERE conversation_id = $1`,
        [first.conversationId],
      );
      const [later] = await dataSource.query(
        `INSERT INTO wa_conversations (contact_id, started_at, last_message_at)
         SELECT contact_id, now(), now() FROM wa_conversations WHERE id = $1 RETURNING id`,
        [first.conversationId],
      );
      expect(await atRiskWithin24h(dataSource, later.id, null)).toBe(true);
    });
  });
});
