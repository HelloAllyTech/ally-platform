import { DataSource } from 'typeorm';
import { BackfillBotSafetyPack1996130000000 } from '../../../database/migrations/1996130000000-BackfillBotSafetyPack';
import {
  closeTestDataSource,
  describePg,
  openTestDataSource,
  resetTables,
  seedChatbot,
} from '../../../whatsapp/shared-store/test/shared-store.pg';

/**
 * FX17 B2: the backfill gives a bot its open draft's pack when its own row has none, and the
 * row's trigger moves privacy to the pack's default, unless a builder set privacy by hand.
 * Runs only with CHATBOT_STORE_TEST_DB (see shared-store.pg.ts).
 */
describePg('BackfillBotSafetyPack (Postgres)', () => {
  let dataSource: DataSource;
  beforeAll(async () => {
    dataSource = await openTestDataSource();
  });
  afterAll(async () => closeTestDataSource(dataSource));
  beforeEach(async () => {
    await resetTables(dataSource);
    await dataSource.query(`TRUNCATE bot_drafts, billing_audit CASCADE`);
  });

  async function botWithDraft(name: string, draftPack: string) {
    const id = await seedChatbot(dataSource, name);
    await dataSource.query(
      `UPDATE chatbots SET status = 'draft', safety_pack = NULL WHERE id = $1`,
      [id],
    );
    await dataSource.query(
      `INSERT INTO bot_drafts (owner_user_id, status, step, chatbot_id, safety_pack, draft_config)
       VALUES (1, 'active', 'learned', $1, $2::varchar, jsonb_build_object('safetyPackId', $2::text))`,
      [id, draftPack],
    );
    return id;
  }
  const row = async (id: string) =>
    (
      await dataSource.query(
        `SELECT safety_pack, safety_pack_version, privacy_level FROM chatbots WHERE id = $1`,
        [id],
      )
    )[0];

  it('copies the draft’s pack, moves privacy to its default, and keeps a builder’s own choice', async () => {
    const plain = await botWithDraft('Saathi', 'mental_health');
    const chosen = await botWithDraft('Chosen', 'mental_health');
    await dataSource.query(
      `INSERT INTO billing_audit ("subjectType", "subjectId", action, before, after, note, "actorUserId")
       VALUES ('chatbot', $1, 'ai_settings', '{}', '{}', 'Builder changed AI settings', 1)`,
      [chosen],
    );
    const already = await botWithDraft('Already', 'mental_health');
    await dataSource.query(
      `UPDATE chatbots SET safety_pack = 'standard' WHERE id = $1`,
      [already],
    );

    const runner = dataSource.createQueryRunner();
    const log = jest.spyOn(console, 'log').mockImplementation(() => undefined);
    try {
      await new BackfillBotSafetyPack1996130000000().up(runner);
    } finally {
      await runner.release();
    }

    expect(await row(plain)).toEqual({
      safety_pack: 'mental_health',
      safety_pack_version: 2,
      privacy_level: 'strict',
    });
    expect(await row(chosen)).toEqual({
      safety_pack: 'mental_health',
      safety_pack_version: 2,
      privacy_level: 'standard',
    });
    expect(await row(already)).toMatchObject({ safety_pack: 'standard' });
    // It lists what it changed.
    const printed = log.mock.calls.map((c) => String(c[0])).join('\n');
    expect(printed).toContain('2 bot(s)');
    expect(printed).toContain(
      `${plain}  mental_health  privacy standard -> strict`,
    );
    expect(printed).toContain(
      `${chosen}  mental_health  privacy standard -> standard (kept`,
    );
    log.mockRestore();
  });
});
