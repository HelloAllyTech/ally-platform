import 'reflect-metadata';
import { DataSource, type QueryRunner } from 'typeorm';
import { AddProductHubDefinitions1996560000000 } from '../../database/migrations/1996560000000-AddProductHubDefinitions';
import { DEFAULT_DEFINITIONS } from '../decision-rules/definitions.rules';
import { HubDefinitionsService } from '../decision-rules/hub-definitions.service';
import { DecisionRulesService } from '../decision-rules/decision-rules.service';
import { GeneratorStore } from '../generator/generator.store';
import { SqlPieceTx } from '../pieces/pieces.store';

/**
 * Settings › How things get decided (12-23) against real Postgres: a save, what new ideas and the
 * Hub agent then read, and that an idea already pinned keeps its version. All rolled back.
 *
 * Runs only when `PRODUCT_HUB_TEST_DB` is a connection URL to a database migrated to the latest
 * migration with at least one user, and is skipped otherwise.
 */
const URL = process.env.PRODUCT_HUB_TEST_DB;
const describePg = URL ? describe : describe.skip;

describePg('How things get decided, in Postgres (12-23)', () => {
  let ds: DataSource;
  let qr: QueryRunner;
  let service: DecisionRulesService;
  let store: GeneratorStore;
  let user: number;

  beforeAll(async () => {
    ds = new DataSource({ type: 'postgres', url: URL });
    await ds.initialize();
    [{ user }] = await ds.query(`SELECT min(id)::int AS user FROM users`);
  }, 60_000);
  afterAll(() => ds.destroy());

  beforeEach(async () => {
    qr = ds.createQueryRunner();
    await qr.startTransaction();
    const m = qr.manager;
    const db = {
      manager: m,
      query: m.query.bind(m),
      transaction: (fn: (x: typeof m) => unknown) => fn(m),
    } as unknown as DataSource;
    service = new DecisionRulesService(db, {
      assertEdit: async () => undefined,
      canEdit: async () => true,
    } as never);
    store = new GeneratorStore(db);
  });
  afterEach(async () => {
    await qr.rollbackTransaction();
    await qr.release();
  });

  const input = async () => {
    const r = await service.current(user);
    return {
      baseVersion: r.version,
      manual: r.manual,
      notes: r.notes,
      limits: r.limits,
    };
  };
  const newIdea = async () => {
    const [{ id }] = await qr.manager.query(
      `INSERT INTO "product_hub_ideas" ("kind", "status", "words", "source", "title", "ownerUserId", "state")
       VALUES ('idea', 'ready_for_interview', '[TEST] w', 'typed', '[TEST] rules', $1, 'in_interview')
       RETURNING "id"`,
      [user],
    );
    return new SqlPieceTx(qr.manager, id);
  };
  const pinNow = async (tx: SqlPieceTx) => {
    const pins = (await tx.manualPins())!;
    await tx.insertPieces(pins.matrixVersionId, pins.rows);
    const pieces = await tx.pieces();
    return tx.criteria(pieces.map((p) => p.criteriaSetId));
  };

  it('saving nothing new makes no version', async () => {
    const before = await service.current(user);
    const out = await service.save(await input(), user);
    expect(out).toMatchObject({ created: false, version: before.version });
  });

  it('a save changes what new ideas are asked, whatever their type, and not one under way', async () => {
    const early = await newIdea();
    const had = await pinNow(early);
    const body = await input();
    const gone = body.manual[body.manual.length - 1].key;
    body.manual = body.manual.slice(0, -1).map((x) => ({
      ...x,
      who: 'agent' as const,
    }));
    body.manual.push({
      label: 'Names a budget',
      check: 'It says what it may cost.',
      who: 'person',
      required: true,
    } as never);
    const out = await service.save(body, user);
    expect(out).toMatchObject({ created: true, version: body.baseVersion + 1 });

    const now = await pinNow(await newIdea());
    expect(now.map((x) => x.key)).not.toContain(gone);
    expect(now.find((x) => x.key === 'names_a_budget')).toMatchObject({
      who: 'person',
      answeredBy: 'idea_owner',
    });
    expect(now.filter((x) => x.who === 'person')).toHaveLength(1);

    const pieces = await early.pieces();
    const kept = await early.criteria(pieces.map((p) => p.criteriaSetId));
    expect(kept.map((x) => x.key).sort()).toEqual(had.map((x) => x.key).sort());
  });

  it("the notes checks are the Hub agent's own: changing them leaves the manual ones", async () => {
    const body = await input();
    body.notes = body.notes.slice(0, 2);
    body.limits = { ...body.limits, evidenceMinSignals: 4 };
    await service.save(body, user);
    const shape = await store.caseShape();
    expect(shape!.criteria.map((x) => x.key)).toEqual(
      body.notes.map((x) => x.key),
    );
    const after = await service.current(user);
    expect(after.manual).toEqual(body.manual);
    expect(after.limits.evidenceMinSignals).toBe(4);
    const [row] = await qr.manager.query(
      `SELECT "hubAgent"->>'evidenceMinSignals' AS n FROM "product_hub_settings" WHERE "id" = 1`,
    );
    expect(row.n).toBe('4');
  });

  it('an old version can be read and saved again, checks and all', async () => {
    const first = await input();
    await service.save({ ...first, manual: first.manual.slice(0, 3) }, user);
    const old = await service.version(first.baseVersion);
    expect(old.manual).toEqual(first.manual);
    const again = await service.save(
      {
        ...old,
        definitions: old.definitions ?? undefined,
        baseVersion: first.baseVersion + 1,
      },
      user,
    );
    expect(again.rules.manual).toEqual(first.manual);
    const versions = await service.versions();
    expect(versions.filter((v) => v.isCurrent)).toHaveLength(1);
  });

  it('refuses a save started from an older version, and one the limits rule out', async () => {
    const body = await input();
    await expect(
      service.save({ ...body, baseVersion: body.baseVersion - 1 }, user),
    ).rejects.toThrow(/while you were editing/);
    await expect(
      service.save(
        {
          ...body,
          limits: {
            ...body.limits,
            evidenceMinSignals: 2,
            evidenceMinPersonNotes: 3,
          },
        },
        user,
      ),
    ).rejects.toThrow(/can't be more than/);
  });

  it('definitions are saved with the page, and an idea keeps the ones it started with', async () => {
    const reads = new HubDefinitionsService({
      query: qr.manager.query.bind(qr.manager),
    } as never);
    const start = await service.current(user);
    const early = await newIdea();
    const pins = (await early.manualPins())!;
    expect(pins.rulesVersion).toBe(start.version);
    await early.pinRules(pins.rulesVersion);

    const definitions = { ...start.definitions, tooSmall: 'It is a typo.' };
    const out = await service.save({ ...(await input()), definitions }, user);
    expect(out).toMatchObject({ created: true, version: start.version + 1 });
    expect(out.rules.definitions).toEqual(definitions);
    expect(out.rules.manual).toEqual(start.manual);

    expect(await reads.current('all')).toMatchObject({
      version: start.version + 1,
      text: expect.stringContaining('Too small when: It is a typo.'),
    });
    const [{ ideaId }] = await qr.manager.query(
      `SELECT "id" AS "ideaId" FROM "product_hub_ideas" WHERE "rulesVersion" = $1 LIMIT 1`,
      [start.version],
    );
    const kept = await reads.forIdea(ideaId, 'opportunity');
    expect(kept.version).toBe(start.version);
    expect(kept.text).not.toContain('It is a typo.');

    // A page from before definitions sends none, and changes none.
    const without = await service.save(
      { ...(await input()), notes: start.notes.slice(0, 2) },
      user,
    );
    expect(without.rules.definitions).toEqual(definitions);
  });

  it('the migration starts one new version: definitions in, one check out, edits kept', async () => {
    const m = qr.manager;
    const migration = new AddProductHubDefinitions1996560000000();
    const words = 'My own words for the outcome.';
    const long =
      'Says why this is worth doing (what it costs to leave it, or what it unlocks) sharply enough to weigh against other work. Broad is fine; a theme or a feeling with no stated reason is not.';
    const body = await input();
    const list = [
      {
        key: 'goal_before_solution',
        label: 'Leads with the goal, not the build',
        check: 'x',
        required: true,
      },
      { key: 'clear_why', label: 'Why', check: long, required: true },
      { key: 'outcome', label: 'Outcome', check: words, required: true },
    ];
    const before = await service.save(
      {
        ...body,
        manual: list.map((x) => ({ ...x, who: 'agent' as const })),
        notes: list,
      },
      user,
    );
    await m.query(
      `UPDATE "product_hub_decision_rules" SET "definitions" = NULL WHERE "isCurrent"`,
    );
    await migration.up(qr);
    const now = await service.current(user);
    expect(now.version).toBe(before.version + 1);
    for (const l of [now.manual, now.notes]) {
      expect(l.map((x) => [x.key, x.check])).toEqual([
        ['clear_why', 'It says why this is worth doing.'],
        ['outcome', words],
      ]);
    }
    expect(now.definitions).toEqual(DEFAULT_DEFINITIONS);
    expect((await service.version(before.version)).manual).toHaveLength(3);
    // Again does nothing.
    await migration.up(qr);
    expect((await service.current(user)).version).toBe(now.version);
  });
});
