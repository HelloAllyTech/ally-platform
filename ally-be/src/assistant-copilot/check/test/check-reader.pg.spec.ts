import { DataSource } from 'typeorm';
import {
  closeTestDataSource,
  describePg,
  openTestDataSource,
  resetTables,
  seedChatbot,
} from '../../../whatsapp/shared-store/test/shared-store.pg';
import { CheckReaderService } from '../check-reader.service';

/**
 * RX1 F1: Check my bot's SQL against the real schema. `SELECT "createdBy" FROM chatbots` (the
 * column is created_by) passed the mocked spec and failed on every bot (N10, MASTER S1-4).
 */
describePg('CheckReaderService (Postgres)', () => {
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

  it('reads the bot and its week’s counts', async () => {
    const service = new CheckReaderService(
      dataSource,
      { assertCan: async () => ({ roles: [] }) } as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
    );
    const status = await service.status(bot, 1);
    expect(status.counts).toMatchObject({
      conversations: 0,
      safety: 0,
      unanswered: 0,
    });
    expect(status.live).toBe(true);
  });
});
