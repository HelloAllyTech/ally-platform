import 'reflect-metadata';
import * as fs from 'fs';
import * as path from 'path';
import { DataSource } from 'typeorm';
import { OldRoadmapImportService } from '../old-roadmap/old-roadmap-import.service';
import { OldRoadmapImportStore } from '../old-roadmap/old-roadmap-import.store';
import { OldRoadmapReader } from '../old-roadmap/old-roadmap.reader';
import { OldRoadmapRunService } from '../old-roadmap/old-roadmap-run.service';

/**
 * Chunk 10a, against real Postgres: a full copy and a refresh leave every old Roadmap table exactly
 * as it was (row count and a checksum of every row), and the code sequence is never advanced.
 *
 * Runs only when `PRODUCT_HUB_TEST_DB` is a connection URL to a scratch database migrated to the
 * latest schema (for example a copy of the local database:
 * `CREATE DATABASE ally_hub10a_test TEMPLATE ally_local`), and is skipped otherwise (as in CI). It
 * seeds chunk 03's old Roadmap fixtures there and removes what it added, so the database name
 * must end in `_test`.
 */
const URL = process.env.PRODUCT_HUB_TEST_DB;
const describePg = URL ? describe : describe.skip;

/** Every table and sequence that belongs to the old Roadmap, the plan and the Builder. */
const OLD = '^(roadmap|item|plan|builder)_';
const FIXTURES = path.join(
  __dirname,
  '..',
  '..',
  '..',
  'scripts',
  'product-hub',
  'old-roadmap-fixtures.sql',
);

async function snapshot(ds: DataSource) {
  const tables: { table_name: string }[] = await ds.query(
    `SELECT table_name FROM information_schema.tables
      WHERE table_schema = 'public' AND table_type = 'BASE TABLE' AND table_name ~ $1
      ORDER BY table_name`,
    [OLD],
  );
  const out: Record<string, { rows: number; md5: string }> = {};
  for (const { table_name } of tables) {
    const [r] = await ds.query(
      `SELECT count(*)::int AS rows,
              md5(coalesce(string_agg(t::text, '|' ORDER BY t::text), '')) AS md5
         FROM "${table_name}" t`,
    );
    out[table_name] = r;
  }
  const seqs: { sequence_name: string }[] = await ds.query(
    `SELECT sequence_name FROM information_schema.sequences
      WHERE sequence_schema = 'public' AND sequence_name ~ $1`,
    [OLD],
  );
  for (const { sequence_name } of seqs) {
    const [r] = await ds.query(
      `SELECT last_value::text AS v, is_called FROM "${sequence_name}"`,
    );
    out[`seq:${sequence_name}`] = { rows: 1, md5: `${r.v}/${r.is_called}` };
  }
  return out;
}

/** A grader that answers every call with no verdicts: no model, no spend. */
const grader = {
  model: async () => 'gpt-4o-mini',
  render: async () => 'fixture prompt',
  grade: async () => ({
    text: '{"verdicts":[]}',
    model: 'gpt-4o-mini',
    inputTokens: 0,
    outputTokens: 0,
    cachedTokens: 0,
  }),
};

describePg(
  'Old Roadmap copy: the old Roadmap is left exactly as it was',
  () => {
    let ds: DataSource;
    let service: OldRoadmapImportService;
    let actor: number;

    beforeAll(async () => {
      const name = new globalThis.URL(URL!).pathname.replace(/^\//, '');
      if (!name.endsWith('_test')) {
        throw new Error(
          `Refusing to run against "${name}": this spec seeds and removes rows, so the database ` +
            'name must end in _test.',
        );
      }
      ds = new DataSource({ type: 'postgres', url: URL });
      await ds.initialize();
      // Seeding is the test's own setup, before the first snapshot; the copy never writes there.
      await ds.query(fs.readFileSync(FIXTURES, 'utf8'));
      const access = { assertEdit: async () => undefined } as never;
      const reader = new OldRoadmapReader(ds);
      const runs = new OldRoadmapRunService(
        ds,
        access,
        reader,
        grader as never,
      );
      service = new OldRoadmapImportService(
        new OldRoadmapImportStore(ds),
        access,
        reader,
        runs,
        { listEnabledHolderIds: async () => [] } as never,
        grader as never,
      );
      [{ id: actor }] = await ds.query(`SELECT min(id)::int AS id FROM users`);
    }, 60_000);

    afterAll(async () => {
      if (!ds?.isInitialized) return;
      await ds.query(
        `DELETE FROM product_hub_ideas WHERE "oldRoadmapCode" IS NOT NULL`,
      );
      await ds.query(`DELETE FROM product_hub_old_roadmap_refreshes`);
      await ds.query(
        `DELETE FROM roadmap_opportunities WHERE description LIKE 'Dry-run fixture:%'`,
      );
      await ds.destroy();
    });

    const copy = async () => {
      const { refreshId } = await service.start(actor);
      await service.current;
      const status = await service.status(actor);
      return status.history.find((h) => h.id === refreshId)!;
    };

    it('a full first copy, then a refresh, change no old Roadmap row or sequence', async () => {
      const before = await snapshot(ds);
      expect(Object.keys(before).length).toBeGreaterThan(20);
      expect(before.roadmap_opportunities.rows).toBeGreaterThan(0);

      const first = await copy();
      expect(first.status).toBe('done');
      expect(first.counts.added).toBeGreaterThan(0);
      expect(await snapshot(ds)).toEqual(before);

      const again = await copy();
      expect(again.status).toBe('done');
      expect(again.counts.added).toBe(0);
      expect(await snapshot(ds)).toEqual(before);
    }, 120_000);

    it('a refresh after old items change (edited, archived) still writes nothing there', async () => {
      // The test changes the old Roadmap itself, as people would, then snapshots.
      await ds.query(
        `UPDATE roadmap_opportunities SET stage = 'archived', "updatedAt" = now()
        WHERE description LIKE 'Dry-run fixture: trainers running cohorts%'`,
      );
      await ds.query(
        `UPDATE roadmap_opportunities
          SET description = description || ' (edited)', "updatedAt" = now()
        WHERE description LIKE 'Dry-run fixture: a fresh idea%'`,
      );
      const before = await snapshot(ds);
      const r = await copy();
      expect(r.status).toBe('done');
      expect(r.counts.updated + r.counts.closed).toBeGreaterThan(0);
      expect(await snapshot(ds)).toEqual(before);
    }, 120_000);

    it('a write on the old Roadmap inside the read-only transaction is refused', async () => {
      const store = new OldRoadmapImportStore(ds);
      await expect(
        store.readOnly((q) =>
          q(`UPDATE roadmap_opportunities SET stage = stage WHERE false`),
        ),
      ).rejects.toThrow(/read-only transaction/);
    });
  },
);
