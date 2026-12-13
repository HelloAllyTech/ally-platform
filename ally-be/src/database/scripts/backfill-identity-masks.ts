/**
 * RX1 G1 (condition 7): mask identity numbers and dates of birth already stored in visitor text.
 * New messages are masked where they are stored; this does the old ones. Prints counts only, never
 * any text.
 *
 *   npm run backfill:identity-masks                                   # dry run: counts, writes nothing
 *   npm run backfill:identity-masks -- --apply --backup rx1_g1_backup # copy each row, then mask it
 *
 * Run the dry run first and send the counts for approval. Before `--apply`, take a database
 * snapshot as well. The backup table holds the original text: drop it once the result is checked
 * (`DROP TABLE rx1_g1_backup;`).
 */
import { config as loadEnv } from 'dotenv';
loadEnv();

import dataSource from '../data-source';
import { backfillIdentityMasks } from '../../chatbot/privacy/identity-backfill';

async function main(): Promise<void> {
  const apply = process.argv.includes('--apply');
  const at = process.argv.indexOf('--backup');
  const backupTable = at > 0 ? (process.argv[at + 1] ?? null) : null;
  await dataSource.initialize();
  try {
    const report = await backfillIdentityMasks(dataSource, {
      apply,
      backupTable,
    });
    console.log(
      apply
        ? `Masked, with the originals in "${report.backupTable}":`
        : 'Dry run, nothing written. Would mask:',
    );
    for (const c of report.counts) {
      console.log(
        `  ${c.table}: ${c.toMask} row(s) of ${c.scanned} that could hold one`,
      );
    }
  } finally {
    await dataSource.destroy();
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
