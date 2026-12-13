/**
 * One-off data fix, RX1 K7. Not a migration and never run by CI: run it by hand, dry run first.
 *
 * The chat page's notice reads the platform's `whatsapp_bot` settings row, seeded by
 * `1892000000008` with "This is an automated assistant …". The code default moved to "bot" on
 * 8 Dec, but a seeded row never follows the code, so every page still shows the retired word.
 *
 * Only a row still holding the seeded text word for word is moved; wording an admin edited is
 * left alone. `--revert` moves it back.
 *
 *   DB_DATABASE=... npx ts-node scripts/rx1-k7-retire-assistant-disclaimer.ts --dry-run
 *   DB_DATABASE=... npx ts-node scripts/rx1-k7-retire-assistant-disclaimer.ts
 *   DB_DATABASE=... npx ts-node scripts/rx1-k7-retire-assistant-disclaimer.ts --revert
 */

import { config as loadEnv } from 'dotenv';
loadEnv();

import { DataSource } from 'typeorm';

const SEEDED =
  'This is an automated assistant that answers from our reference material. It is not medical ' +
  'advice and not a crisis service. Reply STOP to opt out.';
const CURRENT =
  'This is an automated bot that answers from our reference material. It is not ' +
  'medical advice and not a crisis service. Reply STOP to opt out.';

const DRY_RUN = process.argv.includes('--dry-run');
const REVERT = process.argv.includes('--revert');

async function main(): Promise<void> {
  const database = process.env.DB_DATABASE;
  if (!database) {
    throw new Error('DB_DATABASE is not defined. Did you load your .env file?');
  }
  const ds = new DataSource({
    type: 'postgres',
    host: process.env.DB_HOST || 'localhost',
    port: parseInt(process.env.DB_PORT || '5432', 10),
    username: process.env.DB_USERNAME,
    password: process.env.DB_PASSWORD,
    database,
    entities: [],
    synchronize: false,
    ssl:
      process.env.NODE_ENV === 'production'
        ? { rejectUnauthorized: false }
        : false,
  });
  await ds.initialize();
  try {
    const [from, to] = REVERT ? [CURRENT, SEEDED] : [SEEDED, CURRENT];
    const rows: unknown[] = await ds.query(
      `SELECT name FROM global_settings
        WHERE name = 'whatsapp_bot' AND value->>'disclaimerText' = $1`,
      [from],
    );
    console.log(`${rows.length} row(s) hold the text to move.`);
    if (DRY_RUN || rows.length === 0) return;
    await ds.query(
      `UPDATE global_settings
          SET value = jsonb_set(value, '{disclaimerText}', to_jsonb($2::text))
        WHERE name = 'whatsapp_bot' AND value->>'disclaimerText' = $1`,
      [from, to],
    );
    console.log('Moved.');
  } finally {
    await ds.destroy();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
