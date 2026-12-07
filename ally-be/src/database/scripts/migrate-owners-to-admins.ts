/**
 * One admin system: move Assistant owners (old "custom logins") onto Ally admins limited to their
 * own organisation, keeping their feature toggles. See src/user/custom-login/migrate-owners-to-admins.ts.
 *
 *   npm run custom-logins:to-admins -- --dry-run   # list who would move and who is skipped; writes nothing
 *   npm run custom-logins:to-admins                # move them
 *
 * Exits 2 when an owner has no organisation and was left alone.
 */
import { config as loadEnv } from 'dotenv';
loadEnv();

import dataSource from '../data-source';
import { migrateOwnersToAdmins } from '../../user/custom-login/migrate-owners-to-admins';

async function main(): Promise<void> {
  const dryRun = process.argv.includes('--dry-run');
  await dataSource.initialize();
  try {
    const report = await migrateOwnersToAdmins(dataSource, { dryRun });
    console.log(
      `${dryRun ? 'Would move' : 'Moved'} ${report.moved.length} Assistant owner(s) to Ally admin${dryRun ? ' (dry run, nothing written)' : ''}:`,
    );
    for (const login of report.moved) {
      console.log(
        `  user ${login.userId}  ${login.email}  [${login.enabled.join(', ')}]`,
      );
    }
    if (report.skipped.length) {
      console.log(
        `\n${report.skipped.length} owner(s) have no organisation and were left as they are (an admin with no organisation reaches every organisation). Give them one, then run this again:`,
      );
      for (const login of report.skipped) {
        console.log(`  user ${login.userId}  ${login.email}`);
      }
      process.exitCode = 2;
    }
    if (!dryRun && report.moved.length) {
      console.log(
        '\nRole caches expire within 30 minutes; flush `user:*` in Redis to apply at once.',
      );
    }
  } finally {
    await dataSource.destroy();
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
