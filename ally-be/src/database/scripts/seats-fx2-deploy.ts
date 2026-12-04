/**
 * FX2 D1 at deploy: seats decide who may chat signed in once credits are on. Run before switching
 * credits on. See docs/agents-v2/CHUNK-FX2-NOTES.md.
 *
 *   npm run build && npm run billing:seats-fx2 -- --dry-run   # what changes, seats before → after; writes nothing
 *   npm run billing:seats-fx2                                 # write it
 *
 * Runs from dist/: the data source loads the built entities (ts-node's classes don't match them).
 */
import { config as loadEnv } from 'dotenv';
loadEnv();

import dataSource from '../data-source';
import {
  FX2_DEPLOY_NOTE,
  seatsFx2Deploy,
} from '../../billing/backfill/seats-fx2-deploy';

async function main(): Promise<void> {
  const dryRun = process.argv.includes('--dry-run');
  await dataSource.initialize();
  try {
    const lines = await seatsFx2Deploy(dataSource, { dryRun });
    const tag = dryRun ? ' (dry run, nothing written)' : '';
    console.log(`Seats at the FX2 deploy${tag}:`);
    console.log('assistant | creator | seats before → after | changes');
    let extra = 0;
    for (const l of lines) {
      extra += l.extraAdded;
      const changes = [
        l.released.length ? `freed ${l.released.length}` : '',
        l.includedAdded ? `+${l.includedAdded} included` : '',
        l.extraAdded ? `+${l.extraAdded} extra ("${FX2_DEPLOY_NOTE}")` : '',
        l.seated.length
          ? `seats ${l.seated.length} ${l.seated.length === 1 ? 'person' : 'people'}`
          : '',
        l.lapsed.length ? `${l.lapsed.length} lapsed, not changed` : '',
      ]
        .filter(Boolean)
        .join(', ');
      // Counts only: no addresses in a log that may be pasted around.
      console.log(
        `${l.assistant} (${l.chatbotId}) | ${l.creator} | ${l.seatsBefore} → ${l.seatsAfter} | ${changes}`,
      );
    }
    console.log(
      `\n${lines.length} assistant(s) change; ${extra} extra seat(s) noted "${FX2_DEPLOY_NOTE}".`,
    );
  } finally {
    await dataSource.destroy();
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
