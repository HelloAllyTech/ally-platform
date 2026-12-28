/**
 * `npm run parity:table`: write docs/agents-v2/AF2-PARITY.md from the parity list.
 * `screen-actions.spec.ts` fails while the doc is stale.
 */
import { writeFileSync } from 'fs';
import { join } from 'path';
import { parityMarkdown } from './screen-actions';

export const PARITY_DOC = join(
  __dirname,
  '../../../../docs/agents-v2/AF2-PARITY.md',
);

if (require.main === module) {
  writeFileSync(PARITY_DOC, parityMarkdown());
  console.log(`Wrote ${PARITY_DOC}`);
}
