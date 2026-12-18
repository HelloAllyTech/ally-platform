import 'reflect-metadata';
import { DataSource } from 'typeorm';
import { StrategyQuestionsConnector } from '../generator/connectors/strategy-questions.connector';
import { DraftAnswersConnector } from '../generator/connectors/draft-answers.connector';
import { HubQuestionsConnector } from '../generator/connectors/hub-questions.connector';
import { QualityJudgesConnector } from '../generator/connectors/quality-judges.connector';
import { OrgUsageConnector } from '../generator/connectors/org-usage.connector';
import { ShippedConnector } from '../generator/connectors/shipped.connector';
import { cleanSignal } from '../generator/signal-connectors';

/**
 * Piece 7, against real Postgres: each connector's raw SQL (camelCase columns, the tables it
 * reads). Read-only: no rows are written.
 *
 * Runs only when `PRODUCT_HUB_TEST_DB` is a connection URL to a database migrated to the latest
 * migration, and is skipped otherwise.
 */
const URL = process.env.PRODUCT_HUB_TEST_DB;
const describePg = URL ? describe : describe.skip;

describePg('Hub generator signal connectors, in Postgres (piece 7)', () => {
  let ds: DataSource;

  beforeAll(async () => {
    ds = new DataSource({ type: 'postgres', url: URL });
    await ds.initialize();
  });

  afterAll(async () => {
    await ds?.destroy();
  });

  it('open Strategy questions: reads, and every signal it returns may leave ally-be', async () => {
    const c = new StrategyQuestionsConnector(ds);
    const got = await c.read(new Date(0), 5);
    expect(got.length).toBeLessThanOrEqual(5);
    for (const s of got) expect(cleanSignal(s, c.source)).not.toBeNull();
  });

  it('what shipped: reads live product updates and released Builder pull requests', async () => {
    const c = new ShippedConnector(ds);
    const got = await c.read(new Date(0), 5);
    expect(got.length).toBeLessThanOrEqual(5);
    for (const s of got) expect(cleanSignal(s, c.source)).not.toBeNull();
  });

  it('answers to draft questions and interviews: reads both, newest first', async () => {
    const c = new DraftAnswersConnector(ds);
    const got = await c.read(new Date(0), 5);
    expect(got.length).toBeLessThanOrEqual(5);
    for (const s of got) expect(cleanSignal(s, c.source)).not.toBeNull();
  });

  it('questions staff ask the Hub: reads answer chats, never [TEST] ones', async () => {
    const c = new HubQuestionsConnector(ds);
    const got = await c.read(new Date(0), 20);
    expect(got.length).toBeLessThanOrEqual(20);
    for (const s of got) {
      expect(cleanSignal(s, c.source)).not.toBeNull();
      expect(s.observed).not.toMatch(/\[TEST\]/i);
    }
  });

  it('quality judges: every figure reads (aggregates only, test organisations left out)', async () => {
    const c = new QualityJudgesConnector(ds);
    const query = jest.spyOn(ds, 'query');
    const got = await c.read(new Date(0), 20);
    // Each figure's SQL ran without an error (a failing one is skipped silently in prod).
    for (const r of query.mock.results)
      await expect(r.value).resolves.toBeDefined();
    expect(query).toHaveBeenCalledTimes(4);
    for (const s of got) expect(cleanSignal(s, c.source)).not.toBeNull();
    query.mockRestore();
  });

  it('usage by organisation: reads completed roleplays per organisation, test ones left out', async () => {
    const c = new OrgUsageConnector(ds);
    const got = await c.read(new Date(0), 20);
    for (const s of got) expect(cleanSignal(s, c.source)).not.toBeNull();
  });
});
