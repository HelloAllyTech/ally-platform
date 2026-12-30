import 'reflect-metadata';
import { randomUUID } from 'crypto';
import { DataSource } from 'typeorm';
import { BetResultStore } from '../outcomes/bet-result.store';
import { type OnePage, parseOnePage } from '../shelf/one-page.rules';
import { PageChangeStore } from '../shelf/page-changes.store';
import { ShelfStore } from '../shelf/shelf.store';
import { METRIC, rawPage } from './shelf.fixtures';

const URL = process.env.PRODUCT_HUB_TEST_DB;
const describePg = URL ? describe : describe.skip;

/** 12-30: changes to approved PRDs, in Postgres. The ideas it makes are removed after. */
describePg('Changes to an approved PRD, in Postgres (12-30)', () => {
  let ds: DataSource;
  let user: number;
  let store: PageChangeStore;
  let bets: BetResultStore;
  const ideas: string[] = [];
  const page = parseOnePage(rawPage(), [METRIC]) as OnePage;
  const sized = (size: 'small' | 'medium' | 'large'): OnePage => ({
    ...page,
    effort: { ...page.effort, size },
  });
  const change = (size: 'medium' | 'large') => ({
    before: page,
    page: sized(size),
    changed: ['size' as const],
    why: 'It is bigger.',
  });

  beforeAll(async () => {
    ds = new DataSource({ type: 'postgres', url: URL });
    await ds.initialize();
    [{ user }] = await ds.query(`SELECT min(id)::int AS user FROM users`);
    store = new PageChangeStore(ds);
    bets = new BetResultStore(ds);
  }, 60_000);
  afterAll(async () => {
    if (ideas.length)
      await ds.query(`DELETE FROM "product_hub_ideas" WHERE "id" = ANY($1)`, [
        ideas,
      ]);
    if (ds?.isInitialized) await ds.destroy();
  });

  const approved = async () => {
    const [idea] = await ds.query(
      `INSERT INTO "product_hub_ideas" ("kind", "status", "state", "words", "source", "title", "ownerUserId")
       VALUES ('idea', 'new', 'opportunity', $1, 'typed', '[TEST] change', $2) RETURNING "id"`,
      [randomUUID(), user],
    );
    ideas.push(idea.id);
    const [opp] = await ds.query(
      `INSERT INTO "product_hub_opportunities" ("ideaId", "code", "becameAt") VALUES ($1, $2, now()) RETURNING "id"`,
      [idea.id, `T-${randomUUID().slice(0, 8)}`],
    );
    const [own] = await ds.query(
      `INSERT INTO "product_hub_idea_pages" ("ideaId", "prdVersion", "onePage", "status", "passed")
       VALUES ($1, 1, $2::jsonb, 'done', true) RETURNING "id"`,
      [idea.id, JSON.stringify(page)],
    );
    await ds.query(
      `INSERT INTO "product_hub_owner_decisions" ("origin", "ideaId", "round", "status", "decidedAt", "assignee", "opportunityId", "ideaPageId")
       VALUES ('manual', $1, 1, 'accepted', now(), 'person', $2, $3)`,
      [idea.id, opp.id, own.id],
    );
    return opp.id as string;
  };
  const inForce = async (id: string) =>
    (await bets.bets(id))[0].page.effort.size;
  const waits = async (id: string) =>
    (await store.waiting()).filter((x) => x.opportunityId === id);

  it('keeps the approved bet until the yes, and takes a shelf place meanwhile', async () => {
    const id = await approved();
    const shelf = new ShelfStore(ds);
    const people = await shelf.peopleWaiting();
    const change1 = await store.add(id, change('medium'), user, 'waiting');
    expect(await inForce(id)).toBe('small');
    expect(await shelf.peopleWaiting()).toBe(people + 1);
    const decide = () =>
      store.decide(change1, { yes: true, userId: user, comment: null });
    expect(await decide()).toBe(true);
    expect(await inForce(id)).toBe('medium');
    expect(await decide()).toBe(false);
    expect(await shelf.peopleWaiting()).toBe(people);
    // The newest yes counts.
    await store.add(id, change('large'), user, 'accepted');
    expect(await inForce(id)).toBe('large');
  });

  it('keeps the old bet on a no, and tells whoever asked', async () => {
    const id = await approved();
    const c = await store.add(id, change('large'), user, 'waiting');
    await store.decide(c, { yes: false, userId: user, comment: 'Too big.' });
    expect(await inForce(id)).toBe('small');
    const row = (await store.latest(id))!;
    expect(row).toMatchObject({ status: 'rejected', comment: 'Too big.' });
    await store.notify(row, user, 'Not approved.');
    const [n] = await ds.query(
      `SELECT "kind" FROM "product_hub_notifications" WHERE "opportunityId" = $1`,
      [id],
    );
    expect(n.kind).toBe('bet_change');
  });

  it('has one waiting at a time, which can be taken back', async () => {
    const id = await approved();
    await Promise.all([
      store.add(id, change('medium'), user, 'waiting'),
      store.add(id, change('large'), user, 'waiting'),
    ]);
    expect(await waits(id)).toHaveLength(1);
    expect(await store.takeBack(id)).toBe(true);
    expect(await store.takeBack(id)).toBe(false);
    expect(await store.latest(id)).toBeNull();
  });

  it('can no longer be decided once its PRD is released', async () => {
    const id = await approved();
    const c = await store.add(id, change('large'), user, 'waiting');
    await ds.query(
      `UPDATE "product_hub_opportunities" SET "releasedAt" = now() WHERE "id" = $1`,
      [id],
    );
    expect(await waits(id)).toEqual([]);
    expect(
      await store.decide(c, { yes: true, userId: user, comment: null }),
    ).toBe(false);
    expect(await inForce(id)).toBe('small');
  });
});
