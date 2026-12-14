/**
 * `npm run router:table`: write ally-ai's copy of the router table.
 * `router-table.spec.ts` fails while the copy is stale.
 */
import { writeFileSync } from 'fs';
import { join } from 'path';
import { routerTableForAllyAi } from './router-table.export';

const target = join(
  __dirname,
  '../../../../ally-ai/app/core/llm/router_table.json',
);
writeFileSync(target, JSON.stringify(routerTableForAllyAi(), null, 2) + '\n');
console.log(`Wrote ${target}`);
