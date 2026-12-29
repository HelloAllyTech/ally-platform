import 'reflect-metadata';
import { DataSource, type QueryRunner } from 'typeorm';
import { WatchListConnector } from '../generator/connectors/watch-list.connector';
import { cleanSignal } from '../generator/signal-connectors';
import { WatchStore } from '../watch-list/watch.store';

const URL = process.env.PRODUCT_HUB_TEST_DB;
const describePg = URL ? describe : describe.skip;

/** 12-30: the watch list in Postgres. Every test is rolled back. */
describePg('Watch list, in Postgres (12-30)', () => {
  let ds: DataSource;
  let q: QueryRunner;
  let user: number;
  let store: WatchStore;
  const now = new Date();
  const later = (days: number) => new Date(+now + days * 86_400_000);
  const today = now.toISOString().slice(0, 10);
  const item = (name: string) => ({
    name,
    kind: 'competitor' as const,
    url: null,
    why: 'Similar.',
  });
  const change = (text: string, big = false) => ({
    day: today,
    big,
    text,
    source: { url: 'https://beds.example/a', title: 'beds.example' },
  });

  beforeAll(async () => {
    ds = new DataSource({ type: 'postgres', url: URL });
    await ds.initialize();
    [{ user }] = await ds.query(`SELECT min(id)::int AS user FROM users`);
  }, 60_000);
  afterAll(async () => {
    if (ds?.isInitialized) await ds.destroy();
  });
  beforeEach(async () => {
    q = ds.createQueryRunner();
    await q.connect();
    await q.startTransaction();
    await q.query(`DELETE FROM "product_hub_watch_items"`);
    const query = (sql: string, params?: unknown[]) => q.query(sql, params);
    store = new WatchStore({
      query,
      transaction: (fn: (m: unknown) => unknown) => fn({ query }),
    } as never);
  });
  afterEach(async () => {
    await q.rollbackTransaction();
    await q.release();
  });

  it('adds one once, and remembers the name of one taken off', async () => {
    const id = await store.add(item('Garden Co'), user);
    expect(id).toBeTruthy();
    expect(await store.add(item('garden co'), null, true)).toBeNull();
    expect(await store.items()).toMatchObject([
      { name: 'Garden Co', byAgent: false, addedByName: expect.anything() },
    ]);
    expect(await store.remove(id!)).toBe(true);
    expect(await store.remove(id!)).toBe(false);
    expect(await store.items()).toEqual([]);
    expect(await store.names()).toEqual(['Garden Co']);
    expect(await store.add(item('Garden Co'), user)).toBeTruthy();
  });

  it('a check is taken by one server, then waits a week, or a day when it failed', async () => {
    const id = (await store.add(item('Garden Co'), user))!;
    const soon = later(0.001);
    expect(await store.claimDue(soon, 2)).toMatchObject([{ id }]);
    expect(await store.claimDue(soon, 2)).toEqual([]);
    await store.checked(id, now, [change('Garden Co opened a shop.')]);
    expect(await store.known(id)).toEqual(['Garden Co opened a shop.']);
    expect(await store.claimDue(later(6), 2)).toEqual([]);
    expect(await store.claimDue(later(8), 2)).toHaveLength(1);
    await store.checkFailed(id, now);
    expect(await store.claimDue(later(0.5), 2)).toEqual([]);
    expect(await store.claimDue(later(1.1), 2)).toHaveLength(1);
  });

  it('one closer look at a time, taken once, and again only when it got stuck', async () => {
    const id = (await store.add(item('Garden Co'), user))!;
    const dive = (await store.askDive(id, 'Price?', user))!;
    expect(await store.askDive(id, 'Who?', user)).toBeNull();
    expect(await store.claimDive(now, dive)).toMatchObject({
      id: dive,
      question: 'Price?',
      name: 'Garden Co',
    });
    expect(await store.claimDive(now)).toBeNull();
    expect(await store.claimDive(later(1))).toMatchObject({ id: dive });
    await store.finishDive(dive, {
      text: 'Ten a month.',
      sources: [{ url: 'https://beds.example', title: 'Beds' }],
    });
    expect(await store.findings()).toMatchObject([
      {
        kind: 'dive',
        status: 'done',
        text: 'Ten a month.',
        sources: [{ title: 'Beds' }],
      },
    ]);
    expect(await store.ownDivesSince(later(-7))).toBe(0);
    expect(await store.askDive(id, 'Who?', null)).toBeTruthy();
    expect(await store.ownDivesSince(later(-7))).toBe(1);
  });

  it('looks for more organisations once a month', async () => {
    await q.query(
      `INSERT INTO "product_hub_settings" ("id") VALUES (1) ON CONFLICT DO NOTHING`,
    );
    await q.query(`UPDATE "product_hub_settings" SET "watchSuggestAt" = NULL`);
    expect(await store.claimSuggestion(now)).toBe(true);
    expect(await store.claimSuggestion(later(29))).toBe(false);
    expect(await store.claimSuggestion(later(31))).toBe(true);
  });

  it('gives the agent finished findings of what is still on the list', async () => {
    const id = (await store.add(item('Garden Co'), user))!;
    const gone = (await store.add(item('Shed Co'), user))!;
    await store.checked(id, now, [
      change('Garden Co opened a shop.'),
      change('Garden Co cut its price.', true),
    ]);
    await store.checked(gone, now, [change('Shed Co closed.')]);
    await store.remove(gone);
    await store.askDive(id, 'Price?', user);
    const connector = new WatchListConnector(q.manager as never);
    const got = await connector.read(later(-1), 20);
    expect(got.map((s) => cleanSignal(s, 'watch_list')?.observed)).toEqual([
      `Outside Ally, Garden Co (competitor), ${today}: Garden Co cut its price.`,
      `Outside Ally, Garden Co (competitor), ${today}: Garden Co opened a shop.`,
    ]);
    expect(await connector.read(later(1), 20)).toEqual([]);
  });
});
