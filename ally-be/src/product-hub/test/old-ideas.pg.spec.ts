import 'reflect-metadata';
import { DataSource, QueryRunner } from 'typeorm';
import { importOldIdeas } from '../old-roadmap/old-ideas.import';

/**
 * 12-28, against real Postgres (`PRODUCT_HUB_TEST_DB`, skipped without it): the old Roadmap's rows
 * are the same after an import, each idea comes in once, and what should stay behind does.
 */
const URL = process.env.PRODUCT_HUB_TEST_DB;
const describePg = URL ? describe : describe.skip;
const CODES = ['OPP-99999901', 'OPP-99999902', 'OPP-99999903', 'OPP-99999904'];

describePg('importing old ideas (real Postgres)', () => {
  let ds: DataSource;
  let author: number;
  let goal: string;

  const clean = async () => {
    await ds.query(
      `DELETE FROM "product_hub_notes" WHERE "oldRoadmapCode" = ANY($1)`,
      [CODES],
    );
    await ds.query(
      `DELETE FROM "roadmap_opportunities" WHERE "code" = ANY($1)`,
      [CODES],
    );
  };
  const add = (code: string, over: Record<string, unknown> = {}) => {
    const row = {
      code,
      description: `[TEST] ${code}\nWhy it helps`,
      type: 'idea',
      productGoal: goal,
      updatedBy: author,
      stage: 'new',
      createdBy: author,
      createdAt: '2025-03-04T05:06:07Z',
      ...over,
    };
    const k = Object.keys(row);
    return ds.query(
      `INSERT INTO "roadmap_opportunities" (${k.map((x) => `"${x}"`).join()})
       VALUES (${k.map((_, i) => `$${i + 1}`).join()})`,
      Object.values(row),
    );
  };
  const old = async () =>
    (
      await ds.query(
        `SELECT count(*)::int AS n, md5(string_agg(t::text, '|' ORDER BY t::text)) AS sum FROM "roadmap_opportunities" t`,
      )
    )[0];

  beforeAll(async () => {
    ds = await new DataSource({ type: 'postgres', url: URL }).initialize();
    [{ author }] = await ds.query(`SELECT min(id)::int AS author FROM users`);
    [{ goal }] = await ds.query(
      `SELECT min("name") AS goal FROM "roadmap_product_goals"`,
    );
    await clean();
    await add(CODES[0]);
    await add(CODES[1], { createdBy: 0 });
    await add(CODES[2], { type: 'bug' });
    await add(CODES[3]);
  }, 60_000);
  afterAll(async () => {
    if (!ds?.isInitialized) return;
    await clean();
    await ds.destroy();
  });

  it('brings each in once, dated and credited as it was, and never touches the old Roadmap', async () => {
    const picks = CODES.slice(0, 3).map((c, i) => ({
      codes: [c],
      turn: i + 1,
    }));
    const before = await old();
    const notes = () =>
      ds.query(
        `SELECT "oldRoadmapCode" AS "code", "source", "authorUserId", "body", "writtenAt", "agentTurn"
           FROM "product_hub_notes" WHERE "oldRoadmapCode" = ANY($1) ORDER BY 1`,
        [CODES],
      );

    const dry = await importOldIdeas(ds, picks, false);
    expect(dry.notes.map((n) => n.code)).toEqual(CODES.slice(0, 2));
    expect(dry.leftBehind).toEqual([
      { code: CODES[2], why: expect.stringMatching(/bug/) },
    ]);
    expect(await notes()).toEqual([]);

    expect((await importOldIdeas(ds, picks, true)).notes).toHaveLength(2);
    expect(await notes()).toEqual([
      {
        code: CODES[0],
        source: 'person',
        authorUserId: author,
        body: `[TEST] ${CODES[0]}\n\nWhy it helps`,
        writtenAt: new Date('2025-03-04T05:06:07Z'),
        agentTurn: 1,
      },
      expect.objectContaining({
        code: CODES[1],
        source: 'pm_agent',
        authorUserId: null,
      }),
    ]);

    // Run again, with one more: only that one is added.
    const again = await importOldIdeas(
      ds,
      [...picks, { codes: [CODES[3]], turn: 4 }],
      true,
    );
    expect(again.notes.map((n) => n.code)).toEqual([CODES[3]]);
    expect(again.already).toEqual(CODES.slice(0, 2));
    expect(await notes()).toHaveLength(3);
    expect(await old()).toEqual(before);
  });

  it('cannot write to the old Roadmap even by mistake: its reads are in a READ ONLY transaction', async () => {
    const said: string[] = [];
    const spy = {
      createQueryRunner: () => {
        const q: QueryRunner = ds.createQueryRunner();
        const query = q.query.bind(q);
        q.query = (sql: string, p?: unknown[]) => {
          said.push(sql);
          return query(sql, p);
        };
        return q;
      },
    };
    await importOldIdeas(spy as never, [{ codes: [CODES[0]], turn: 1 }], false);
    expect(said.findIndex((x) => /READ ONLY/.test(x))).toBeLessThan(
      said.findIndex((x) => /roadmap_opportunities/.test(x)),
    );
    expect(said.filter((x) => /^\s*(INSERT|UPDATE|DELETE)/i.test(x))).toEqual(
      [],
    );
  });
});
