/**
 * Sends open bugs from the old Roadmap to Bug Hunter, which the Product Hub's Bugs tab shows
 * (12-28). The codes come in on stdin as JSON: `["OPP-0001"]`. Without `--apply` it only says what
 * it would do. Safe to run again: each bug goes once. It never writes to the old Roadmap.
 *
 *   node dist/database/scripts/import-old-bugs.js < codes.json
 *   node dist/database/scripts/import-old-bugs.js --apply < codes.json
 */
import { config as loadEnv } from 'dotenv';
loadEnv();

import { readFileSync } from 'node:fs';
import { DataSource } from 'typeorm';
import {
  importOldBugs,
  readBugCodes,
} from '../../product-hub/old-roadmap/old-bugs.import';
import { dataSourceOptions } from '../data-source';

async function main() {
  const apply = process.argv.includes('--apply');
  const codes = readBugCodes(JSON.parse(readFileSync(0, 'utf8')));
  const ds = await new DataSource({
    ...dataSourceOptions,
    migrationsRun: false,
    synchronize: false,
  }).initialize();
  try {
    const r = await importOldBugs(ds, codes, apply);
    for (const q of r.queued)
      console.log(`${apply ? 'sent' : 'would send'} ${q.code}: ${q.title}`);
    for (const x of r.leftBehind) console.log(`left ${x.code}: ${x.why}`);
    console.log(
      `${r.queued.length} ${apply ? 'sent' : 'to send'}, ${r.leftBehind.length} left behind.`,
    );
  } finally {
    await ds.destroy();
  }
}

main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error(error);
    process.exit(1);
  });
