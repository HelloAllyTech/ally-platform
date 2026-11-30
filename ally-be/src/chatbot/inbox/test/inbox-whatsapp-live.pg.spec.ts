import { DataSource } from 'typeorm';
import {
  closeTestDataSource,
  describePg,
  openTestDataSource,
  resetTables,
  seedChatbot,
} from '../../../whatsapp/shared-store/test/shared-store.pg';
import { InboxService } from '../inbox.service';

jest.mock('src/common/execution/execution-manager', () => ({
  ExecutionManager: {
    getUserId: () => 7,
    getTenantId: () => null,
    getExecutionId: () => undefined,
  },
}));

/** UX2 (§6): Share → WhatsApp says how many WhatsApp people are chatting right now. */
describePg('Inbox counts: WhatsApp live now (Postgres)', () => {
  let dataSource: DataSource;
  let bot: string;

  beforeAll(async () => {
    dataSource = await openTestDataSource();
  });
  afterAll(() => closeTestDataSource(dataSource));

  beforeEach(async () => {
    await resetTables(dataSource);
    bot = await seedChatbot(dataSource);
  });

  async function chat(channel: string, minutesAgo: number): Promise<void> {
    const [contact] = await dataSource.query(
      `INSERT INTO chatbot_contacts (chatbot_id) VALUES ($1) RETURNING id`,
      [bot],
    );
    await dataSource.query(
      `INSERT INTO chatbot_conversations (chatbot_id, contact_id, channel, started_at, last_message_at)
       VALUES ($1, $2, $3, now() - make_interval(mins => $4), now() - make_interval(mins => $4))`,
      [bot, contact.id, channel, minutesAgo],
    );
  }

  it('counts WhatsApp people who wrote in the last 15 minutes, and no one else', async () => {
    await chat('whatsapp', 2);
    await chat('whatsapp', 90);
    await chat('web', 1);
    const inbox = new InboxService(dataSource, {
      accessibleChatbotIds: async () => [bot],
    } as never);

    const counts = await inbox.counts();
    expect(counts.people).toMatchObject({
      all: 3,
      whatsapp: 2,
      live: 2,
      whatsappLive: 1,
    });
  });
});
