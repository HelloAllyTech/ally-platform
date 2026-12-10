import 'reflect-metadata';
import { DataSource } from 'typeorm';
import { SqlBugReportCounts } from '../interview/research-sources.service';

/**
 * The `bug_reports` research tool's SQL, against real Postgres (prod 12-10: it failed every call
 * with `column o.tenantId does not exist`; the column is `tenant_id`).
 *
 * Runs only when `PRODUCT_HUB_TEST_DB` is a connection URL to a database migrated to the latest
 * schema, and is skipped otherwise (as in CI). Read-only: it writes nothing, so any migrated
 * database will do (for example the local one).
 */
const URL = process.env.PRODUCT_HUB_TEST_DB;
const describePg = URL ? describe : describe.skip;

describePg('bug_reports SQL runs against the real schema', () => {
  let ds: DataSource;

  beforeAll(async () => {
    ds = new DataSource({ type: 'postgres', url: URL });
    await ds.initialize();
  });
  afterAll(async () => {
    await ds?.destroy();
  });

  it('counts by stage and lists recent titles, with and without a keyword', async () => {
    const counts = new SqlBugReportCounts(ds);
    for (const query of ['', 'mic audio']) {
      const out = await counts.counts(query);
      expect(Array.isArray(out.byStage)).toBe(true);
      expect(Array.isArray(out.recent)).toBe(true);
      for (const r of out.byStage) expect(typeof r.n).toBe('number');
    }
  });
});
