import 'reflect-metadata';
import { randomUUID } from 'crypto';
import { DataSource } from 'typeorm';
import { GeneratorStore } from '../generator/generator.store';
import { OwnerDecisionStore } from '../owner-decisions/owner-decisions.store';
import { type OnePage, parseOnePage } from '../shelf/one-page.rules';
import { IdeaPageStore } from '../shelf/idea-page.store';
import { IDEA_PAGE } from '../shelf/shelf.constants';
import { METRIC, rawPage } from './shelf.fixtures';

const URL = process.env.PRODUCT_HUB_TEST_DB;
const describePg = URL ? describe : describe.skip;

/** 12-29: the pages of people's own PRDs, in Postgres. The ideas it makes are removed after. */
describePg("People's own pages, in Postgres (12-29)", () => {
  let ds: DataSource;
  let user: number;
  let pages: IdeaPageStore;
  let decisions: OwnerDecisionStore;
  const ideas: string[] = [];
  const page = parseOnePage(rawPage(), [METRIC]) as OnePage;
  const DAY = new Date(Date.now() - 24 * 60 * 60_000);

  beforeAll(async () => {
    ds = new DataSource({ type: 'postgres', url: URL });
    await ds.initialize();
    [{ user }] = await ds.query(`SELECT min(id)::int AS user FROM users`);
    pages = new IdeaPageStore(ds);
    decisions = new OwnerDecisionStore(ds);
  }, 60_000);
  afterAll(async () => {
    if (ideas.length)
      await ds.query(`DELETE FROM "product_hub_ideas" WHERE "id" = ANY($1)`, [
        ideas,
      ]);
    if (ds?.isInitialized) await ds.destroy();
  });

  const idea = async () => {
    const [row] = await ds.query(
      `INSERT INTO "product_hub_ideas" ("kind", "status", "state", "words", "source", "title", "ownerUserId")
       VALUES ('idea', 'new', 'in_interview', $1, 'typed', '[TEST] page', $2) RETURNING "id"`,
      [randomUUID(), user],
    );
    ideas.push(row.id);
    return row.id as string;
  };
  const begin = async (ideaId: string, capUsd = 0.5) =>
    pages.start(
      {
        ideaId,
        prdVersion: 1,
        editedBy: null,
        onePage: null,
        miniPrd: null,
        capUsd,
      },
      DAY,
    );
  const done = async (ideaId: string, passed: boolean) => {
    const { id } = (await begin(ideaId)) as { id: string };
    await pages.finish(id, {
      status: 'done',
      onePage: page,
      miniPrd: null,
      passed,
      fault: null,
      against: null,
      checks: [{ key: 'believable', answer: 'yes', evidence: 'It holds.' }],
      costUsd: 0.25,
    });
    return id;
  };

  it('keeps one row a check, one at a time, and the newest is the page', async () => {
    const id = await idea();
    const first = await done(id, false);
    const { id: second } = (await begin(id)) as { id: string };
    expect(await begin(id)).toBe('busy');
    expect(await pages.latest(id)).toMatchObject({
      id: second,
      status: 'working',
    });
    expect(await pages.one(first)).toMatchObject({
      status: 'done',
      passed: false,
      onePage: { bet: { build: page.bet.build } },
      checks: [{ key: 'believable', answer: 'yes', evidence: 'It holds.' }],
    });
    // Cut off by a deploy: it reads as failed, and another may start.
    await ds.query(
      `UPDATE "product_hub_idea_pages" SET "createdAt" = now() - interval '1 hour' WHERE "ideaId" = $1`,
      [id],
    );
    expect((await pages.one(second))?.status).toBe('failed');
    expect(await begin(id)).toEqual({ id: expect.any(String) });
  });

  it('sends only the latest page, only when it passed, and nothing is checked after', async () => {
    const id = await idea();
    const no = await done(id, false);
    const send = (pageId: string) =>
      decisions.submit(id, user, { firstOnly: false, pageId });
    expect(await send(no)).toBeNull();
    const old = await done(id, true);
    const last = await done(id, true);
    expect(await send(old)).toBeNull();
    const sent = await send(last);
    expect((await decisions.one(sent!.id))?.ideaPageId).toBe(last);
    expect(await begin(id)).toBe('sent');
  });

  it('stops after a day of checks, and what they cost is in the Hub budget', async () => {
    const id = await idea();
    const store = new GeneratorStore(ds);
    const before = await store.spentSince(DAY);
    await done(id, false);
    await begin(id, 0.5);
    // Finished: what it cost. Working: what it may.
    expect((await store.spentSince(DAY)) - before).toBeCloseTo(0.75, 5);
    await ds.query(
      `INSERT INTO "product_hub_idea_pages" ("ideaId", "prdVersion", "status")
       SELECT $1, 1, 'done' FROM generate_series(1, $2::int)`,
      [id, IDEA_PAGE.CHECKS_PER_DAY],
    );
    await ds.query(
      `UPDATE "product_hub_idea_pages" SET "status" = 'done' WHERE "ideaId" = $1`,
      [id],
    );
    expect(await begin(id)).toBe('day_done');
  });
});
