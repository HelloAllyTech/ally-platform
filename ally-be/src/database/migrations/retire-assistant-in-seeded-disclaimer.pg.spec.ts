import { DataSource } from 'typeorm';
import {
  closeTestDataSource,
  describePg,
  openTestDataSource,
} from '../../whatsapp/shared-store/test/shared-store.pg';
import { DEFAULT_WHATSAPP_SETTINGS } from '../../whatsapp/type/whatsapp-settings.type';
import { RetireAssistantInSeededDisclaimer1995674100000 } from './1995674100000-RetireAssistantInSeededDisclaimer';

const SEEDED =
  'This is an automated assistant that answers from our reference material. It is not medical ' +
  'advice and not a crisis service. Reply STOP to opt out.';

/**
 * RX1 K7: the chat page's notice still said "automated assistant" (the retired word) because it
 * reads the platform row seeded in 1892000000008, which code defaults never reach. The migration
 * moves a row still holding the seeded text to today's default, and leaves an edited one alone.
 */
describePg('RetireAssistantInSeededDisclaimer (RX1 K7)', () => {
  let dataSource: DataSource;
  const migration = new RetireAssistantInSeededDisclaimer1995674100000();
  const disclaimer = async () =>
    (
      (await dataSource.query(
        `SELECT value->>'disclaimerText' AS text FROM global_settings WHERE name = 'whatsapp_bot'`,
      )) as { text: string }[]
    )[0]?.text;
  const set = (text: string) =>
    dataSource.query(
      `UPDATE global_settings SET value = jsonb_set(value, '{disclaimerText}', to_jsonb($1::text))
        WHERE name = 'whatsapp_bot'`,
      [text],
    );

  beforeAll(async () => {
    dataSource = await openTestDataSource();
    const [row] = (await dataSource.query(
      `SELECT 1 FROM global_settings WHERE name = 'whatsapp_bot'`,
    )) as unknown[];
    if (!row) {
      await dataSource.query(
        `INSERT INTO global_settings (name, value, "createdBy", "updatedBy")
         VALUES ('whatsapp_bot', $1::jsonb, 0, 0)`,
        [JSON.stringify({ disclaimerText: SEEDED })],
      );
    }
  });
  afterAll(async () => {
    await set(SEEDED);
    await closeTestDataSource(dataSource);
  });

  it('moves the seeded wording to today’s default, with no "assistant" in it', async () => {
    await set(SEEDED);
    await migration.up(dataSource.createQueryRunner());
    expect(await disclaimer()).toBe(DEFAULT_WHATSAPP_SETTINGS.disclaimerText);
    expect(await disclaimer()).not.toMatch(/assistant/i);
    await migration.down(dataSource.createQueryRunner());
    expect(await disclaimer()).toBe(SEEDED);
  });

  it('leaves wording an admin changed alone', async () => {
    await set('Our own words.');
    await migration.up(dataSource.createQueryRunner());
    expect(await disclaimer()).toBe('Our own words.');
  });
});
