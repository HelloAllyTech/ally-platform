import { DataSource } from 'typeorm';
import {
  closeTestDataSource,
  describePg,
  openTestDataSource,
  resetTables,
  seedChatbot,
} from '../../../whatsapp/shared-store/test/shared-store.pg';
import { PlanService } from '../plan.service';

/**
 * RX1 F1: the plan card's SQL against the real schema. Its mocked spec passed any SQL that
 * contained the right words, so `ORDER BY created_at` (the column is "createdAt") reached master
 * and the card answered 500 on every bot.
 */
describePg('PlanService.plan (Postgres)', () => {
  let dataSource: DataSource;
  let bot: string;

  beforeAll(async () => {
    dataSource = await openTestDataSource();
  });
  afterAll(() => closeTestDataSource(dataSource));

  beforeEach(async () => {
    await resetTables(dataSource);
    bot = await seedChatbot(dataSource);
    await dataSource.query(`DELETE FROM collections WHERE chatbot_id = $1`, [
      bot,
    ]);
    await dataSource.query(
      `DELETE FROM chatbot_template_installs WHERE chatbot_id = $1`,
      [bot],
    );
    await dataSource.query(
      `INSERT INTO chatbot_template_installs (chatbot_id, template_id, setup_answers)
       VALUES ($1, 'waitlist', '{}')`,
      [bot],
    );
    // Made a second apart, the second first in the table.
    for (const [key, at] of [
      ['second', '2026-12-01T10:00:01Z'],
      ['first', '2026-12-01T10:00:00Z'],
    ]) {
      await dataSource.query(
        `INSERT INTO collections (chatbot_id, key, name, kind, settings, "createdAt")
         VALUES ($1, $2, $2, 'list', '{"from": {"template": "waitlist"}}', $3)`,
        [bot, key, at],
      );
    }
  });

  it('lists the template’s lists in the order they were made', async () => {
    const service = new PlanService(
      dataSource,
      {
        assert: async () => ({ chatbot: { id: bot, safetyPack: null } }),
      } as never,
      { byId: async () => null } as never,
      { list: async () => [] } as never,
      {} as never,
      {} as never,
    );
    const plan = await service.plan(bot);
    expect(plan.added.lists.map((l) => l.key)).toEqual(['first', 'second']);
  });
});
