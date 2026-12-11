import { DataSource } from 'typeorm';
import {
  closeTestDataSource,
  describePg,
  openTestDataSource,
  resetTables,
  seedChatbot,
} from '../../../whatsapp/shared-store/test/shared-store.pg';
import { backfillIdentityMasks } from '../identity-backfill';

/** RX1 G1, condition 7: a dry run counts; applying backs every row up before masking it. */
describePg('backfillIdentityMasks (Postgres)', () => {
  let dataSource: DataSource;
  let conversation: string;
  const BACKUP = 'rx1_g1_backup_test';

  beforeAll(async () => {
    dataSource = await openTestDataSource();
  });
  afterAll(() => closeTestDataSource(dataSource));

  beforeEach(async () => {
    await resetTables(dataSource);
    await dataSource.query(`DROP TABLE IF EXISTS ${BACKUP}`);
    const bot = await seedChatbot(dataSource);
    const [contact] = await dataSource.query(
      `INSERT INTO chatbot_contacts (chatbot_id) VALUES ($1) RETURNING id`,
      [bot],
    );
    const [c] = await dataSource.query(
      `INSERT INTO chatbot_conversations (chatbot_id, contact_id, channel, started_at, last_message_at)
       VALUES ($1, $2, 'web', now(), now()) RETURNING id`,
      [bot, contact.id],
    );
    conversation = c.id;
    for (const text of [
      'aadhaar 4521 8890 1234 please',
      'call me on 9822012345',
      'what are your timings?',
    ]) {
      await dataSource.query(
        `INSERT INTO chatbot_messages (conversation_id, channel, direction, role, text)
         VALUES ($1, 'web', 'inbound', 'user', $2)`,
        [conversation, text],
      );
    }
  });

  const texts = async () =>
    (
      (await dataSource.query(
        `SELECT text FROM chatbot_messages WHERE conversation_id = $1 ORDER BY text`,
        [conversation],
      )) as { text: string }[]
    ).map((r) => r.text);

  it('a dry run counts and writes nothing', async () => {
    const report = await backfillIdentityMasks(dataSource);
    expect(report.counts[0]).toEqual({
      table: 'chatbot_messages',
      scanned: 2,
      toMask: 1,
    });
    expect(await texts()).toContain('aadhaar 4521 8890 1234 please');
  });

  it('applying needs a backup table', async () => {
    await expect(
      backfillIdentityMasks(dataSource, { apply: true }),
    ).rejects.toThrow(/backup/);
  });

  it('applying keeps the original in the backup, masks it, and keeps the phone', async () => {
    await backfillIdentityMasks(dataSource, {
      apply: true,
      backupTable: BACKUP,
    });
    expect(await texts()).toEqual([
      'aadhaar [id number] please',
      'call me on 9822012345',
      'what are your timings?',
    ]);
    const backup = await dataSource.query(`SELECT original FROM ${BACKUP}`);
    expect(backup).toEqual([{ original: 'aadhaar 4521 8890 1234 please' }]);
    // A second run finds nothing left to mask.
    const again = await backfillIdentityMasks(dataSource);
    expect(again.counts[0].toMask).toBe(0);
  });
});
