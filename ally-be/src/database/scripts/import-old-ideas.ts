/**
 * Brings open ideas from the old Roadmap into the Product Hub as notes (12-28). The list of items
 * comes in on stdin as JSON: `{"notes":[{"codes":["OPP-0001"],"turn":1}],
 * "building":[{"code":"OPP-0002","leaderUserId":7}]}`. One being built goes to the Roadmap as an
 * Opportunity in Building, by the person in `--by=<user id>`. Without `--apply` it only says
 * what it would do. Safe to run again: each idea comes in once. It never writes to the old Roadmap.
 *
 *   node dist/database/scripts/import-old-ideas.js < picks.json
 *   node dist/database/scripts/import-old-ideas.js --apply < picks.json
 */
import { config as loadEnv } from 'dotenv';
loadEnv();

import { readFileSync } from 'node:fs';
import { DataSource } from 'typeorm';
import {
  buildingIdeas,
  importOldIdeas,
} from '../../product-hub/old-roadmap/old-ideas.import';
import { NoteMoveStore } from '../../product-hub/notes/note-move.store';
import { readList } from '../../product-hub/old-roadmap/old-ideas.rules';
import { dataSourceOptions } from '../data-source';

async function main() {
  const apply = process.argv.includes('--apply');
  const by = Number(process.argv.find((a) => a.startsWith('--by='))?.slice(5));
  const list = readList(JSON.parse(readFileSync(0, 'utf8')));
  if (list.building.length && !Number.isInteger(by))
    throw new Error('Say who moves the ones being built: --by=<user id>.');
  const ds = await new DataSource({
    ...dataSourceOptions,
    migrationsRun: false,
    synchronize: false,
  }).initialize();
  try {
    const moves = new NoteMoveStore(ds);
    const shown = await buildingIdeas(ds);
    for (const b of list.building) {
      const item = shown.includes(b.code) ? await moves.item(b.code) : null;
      const made =
        item && apply
          ? await moves.move({
              noteId: null,
              item,
              by,
              leaderUserId: b.leaderUserId,
            })
          : null;
      console.log(
        !item
          ? `left ${b.code}: not being built`
          : !apply
            ? `would move ${b.code} to Building, led by user ${b.leaderUserId}`
            : made
              ? `moved ${b.code} to Building, led by user ${b.leaderUserId}`
              : `${b.code} is already on the new Roadmap`,
      );
    }
    const rest = shown.filter((c) => !list.building.some((b) => b.code === c));
    if (rest.length)
      console.log(
        `Also shown as Building, not on the list: ${rest.join(', ')}`,
      );
    const r = await importOldIdeas(ds, list.notes, apply);
    for (const n of r.notes)
      console.log(
        `${apply ? 'added' : 'would add'} ${n.code} turn ${n.turn} (${n.body.length} characters${n.authorUserId ? '' : ', no person behind it'})`,
      );
    for (const x of r.leftBehind) console.log(`left ${x.code}: ${x.why}`);
    console.log(
      `${r.notes.length} ${apply ? 'added' : 'to add'}, ${r.already.length} already in, ${r.leftBehind.length} left behind.`,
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
