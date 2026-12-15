import { readFileSync } from 'fs';
import { join } from 'path';
import { DEFAULT_CHATBOT_TIME_ZONE } from '../util/credit-periods';
import { CAP_COMPUTED, CONVERSATION_PERIOD_START } from '../service/spend-caps';

/**
 * MESH2: `docs/agents-v2/mesh2/reconcile.sql` checks every limit counter against its rows with a
 * copy of `CAP_COMPUTED` (psql can't import TypeScript). This keeps the copy the same as the code.
 */
describe('MESH2 reconcile.sql', () => {
  it('holds the same cap query as the code', () => {
    const sql = readFileSync(
      join(__dirname, '../../../../docs/agents-v2/mesh2/reconcile.sql'),
      'utf8',
    );
    const copy =
      /-- mesh2-reconcile-sql\.spec\.ts fails if they drift\)\n([\s\S]*?)\n-- END CAP_COMPUTED/.exec(
        sql,
      );
    expect(copy).not.toBeNull();
    const fromCode = CAP_COMPUTED.split(DEFAULT_CHATBOT_TIME_ZONE)
      .join('Asia/Kolkata')
      .split(CONVERSATION_PERIOD_START)
      .join('1970-01-01');
    expect(copy![1]).toBe(fromCode);
  });
});
