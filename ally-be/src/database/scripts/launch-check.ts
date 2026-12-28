/**
 * FX21 (TA-9): `npm run launch:check`. What a deploy must pass before the mesh launch
 * (docs/agents-v2/LAUNCH-MESH.md): migrations run, switches as expected, WhatsApp on, no job on a
 * retiring model, crisis and safety jobs direct, routing's state. Read-only: the connection is
 * opened with default_transaction_read_only=on, and it only SELECTs. Never prints a key.
 *
 *   npm run launch:check            # against the database in .env
 *
 * Exit 0 when nothing fails (warnings are a person's call), 1 on a failure, 2 when it can't run.
 */
import { config as loadEnv } from 'dotenv';
loadEnv();
process.env.PGOPTIONS = [
  process.env.PGOPTIONS,
  '-c default_transaction_read_only=on',
]
  .filter(Boolean)
  .join(' ');

import {
  formatLaunchReport,
  launchExitCode,
  runLaunchChecks,
} from './launch-check.lib';

async function main(): Promise<number> {
  const { default: dataSource } = await import('../data-source');
  const ds = await dataSource.initialize();
  try {
    // Not `showMigrations()`: it creates the migrations table when missing, a write.
    const pending = await pendingMigrationNames(ds);
    const [{ settingsTable }]: Array<{ settingsTable: boolean }> =
      await ds.query(
        `SELECT to_regclass('public.global_settings') IS NOT NULL AS "settingsTable"`,
      );
    const rows: Array<{ name: string; value: unknown }> = !settingsTable
      ? []
      : await ds.query(
          `SELECT name, value FROM global_settings
        WHERE name IN ('whatsapp_bot', 'model_router_jobs', 'model_router_key', 'assistant_credits')`,
        );
    const settings: Record<string, unknown> = {};
    for (const row of rows) settings[row.name] = row.value;
    const results = runLaunchChecks({
      pendingMigrations: pending,
      env: process.env,
      settings,
      today: new Date(),
    });
    console.log(formatLaunchReport(results));
    return launchExitCode(results);
  } finally {
    await ds.destroy();
  }
}

async function pendingMigrationNames(
  ds: import('typeorm').DataSource,
): Promise<string[]> {
  const [{ present }]: Array<{ present: boolean }> = await ds.query(
    `SELECT to_regclass('public.migrations') IS NOT NULL AS present`,
  );
  const ran: Array<{ name: string }> = present
    ? await ds.query(`SELECT name FROM migrations`)
    : [];
  const done = new Set(ran.map((r) => r.name));
  return ds.migrations
    .map((m) => m.name ?? m.constructor.name)
    .filter((name) => !done.has(name));
}

main()
  .then((code) => process.exit(code))
  .catch((error) => {
    console.error(
      `launch:check could not run: ${error instanceof Error ? error.message : 'error'}`,
    );
    process.exit(2);
  });
