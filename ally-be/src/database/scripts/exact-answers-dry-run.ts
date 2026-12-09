/**
 * OX1 §3, E17: what `MoveOwnerAnswersToExactAnswers` would create, per live good bot, without
 * writing anything. Run it against production (read only) before the migration runs there.
 *
 *   npm run exact-answers:dry-run            # live good bots, first 3 questions each
 *   npm run exact-answers:dry-run -- --all   # drafts too
 *   npm run exact-answers:dry-run -- --first 10
 *   npm run exact-answers:dry-run -- --json  # the whole plan, for a closer look
 *
 * The connection is read-only (default_transaction_read_only=on), so a stray write fails.
 */
import { config as loadEnv } from 'dotenv';
loadEnv();
process.env.PGOPTIONS = [
  process.env.PGOPTIONS,
  '-c default_transaction_read_only=on',
]
  .filter(Boolean)
  .join(' ');

import { DataSource } from 'typeorm';
import { dataSourceOptions } from '../data-source';
import {
  dryRunReport,
  planOwnerAnswersMove,
} from '../../chatbot/exact-answers/migrate-owner-answers';

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const firstAt = args.indexOf('--first');
  const first = firstAt >= 0 ? Number(args[firstAt + 1]) || 3 : 3;
  const dataSource = new DataSource({
    ...dataSourceOptions,
    migrations: [],
    logging: false,
  } as typeof dataSourceOptions);
  await dataSource.initialize();
  try {
    const [table] = await dataSource.query(
      `SELECT to_regclass('chatbot_exact_answers') AS t`,
    );
    if (!table?.t) {
      console.error(
        'chatbot_exact_answers does not exist yet: run CreateChatbotExactAnswers1994940000000 first, or read the plan on a copy.',
      );
      process.exit(2);
    }
    const plans = await planOwnerAnswersMove((sql, params) =>
      dataSource.query(sql, params),
    );
    console.log(
      args.includes('--json')
        ? JSON.stringify(plans, null, 2)
        : dryRunReport(plans, { all: args.includes('--all'), first }),
    );
  } finally {
    await dataSource.destroy();
  }
}

main().catch((error) => {
  console.error('Dry run failed:', error);
  process.exit(1);
});
