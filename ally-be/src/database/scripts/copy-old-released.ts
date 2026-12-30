/**
 * Copies a few released items from the old Roadmap into the Product Hub as Opportunities, keeping
 * their numbers (12-30). The codes come in on stdin as JSON: `["OPP-0001","OPP-0002"]`. Without
 * `--apply` it only says what it would do. Safe to run again: each comes in once. It never writes to
 * the old Roadmap.
 *
 *   node dist/database/scripts/copy-old-released.js < codes.json
 *   node dist/database/scripts/copy-old-released.js --apply < codes.json
 */
import { config as loadEnv } from 'dotenv';
loadEnv();

import { readFileSync } from 'node:fs';
import { DataSource } from 'typeorm';
import {
  copyOldReleased,
  readCodes,
} from '../../product-hub/old-roadmap/old-released.copy';
import { dataSourceOptions } from '../data-source';

async function main() {
  const apply = process.argv.includes('--apply');
  const codes = readCodes(JSON.parse(readFileSync(0, 'utf8')));
  const ds = await new DataSource({
    ...dataSourceOptions,
    migrationsRun: false,
    synchronize: false,
  }).initialize();
  try {
    const report = await copyOldReleased(ds, codes, apply);
    for (const c of report.copied)
      console.log(`${apply ? 'copied' : 'would copy'} ${c.code}: ${c.title}`);
    for (const c of report.already) console.log(`${c} is already in the Hub`);
    for (const l of report.leftBehind) console.log(`left ${l.code}: ${l.why}`);
  } finally {
    await ds.destroy();
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
