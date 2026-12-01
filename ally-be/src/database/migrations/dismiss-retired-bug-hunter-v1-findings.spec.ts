import { QueryRunner } from 'typeorm';
import { DismissRetiredBugHunterV1Findings1990910000000 } from './1990910000000-DismissRetiredBugHunterV1Findings';

const run = async (direction: 'up' | 'down', present = true) => {
  const calls: { sql: string; params?: unknown[] }[] = [];
  const queryRunner = {
    query: jest.fn(async (sql: string, params?: unknown[]) => {
      calls.push({ sql, params });
      return sql.includes('to_regclass') ? [{ present }] : [];
    }),
  } as unknown as QueryRunner;
  await new DismissRetiredBugHunterV1Findings1990910000000()[direction](
    queryRunner,
  );
  return calls.filter((c) => !c.sql.includes('to_regclass'));
};

describe('DismissRetiredBugHunterV1Findings', () => {
  it('dismisses only open v1 findings, as "other", keeping the old status in the note', async () => {
    const [update] = await run('up');
    expect(update.sql).toContain(`"status" = 'dismissed'`);
    expect(update.sql).toContain(`"decision_reason" = 'other'`);
    expect(update.sql).toContain(`"decision_note" = $2 || "status"`);
    expect(update.sql).not.toMatch(/DELETE/i);
    const [statuses] = update.params as [string[], string];
    expect(statuses).toEqual(
      expect.arrayContaining(['new', 'approved', 'pending_approval', 'failed']),
    );
    // a PR that may still be open, and merged fixes, are left alone
    for (const kept of [
      'pr_opened',
      'releasing',
      'release_failed',
      'merged',
      'released',
      'dismissed',
      'rejected',
      'cancelled',
    ]) {
      expect(statuses).not.toContain(kept);
    }
  });

  it('down reopens exactly the rows it closed, from the note', async () => {
    const [up] = await run('up');
    const [down] = await run('down');
    expect(down.sql).toContain(`"decision_note" LIKE $1 || '%'`);
    expect(down.params).toEqual([up.params![1], up.params![0]]);
  });

  it('does nothing where the v1 table does not exist', async () => {
    expect(await run('up', false)).toEqual([]);
    expect(await run('down', false)).toEqual([]);
  });
});
