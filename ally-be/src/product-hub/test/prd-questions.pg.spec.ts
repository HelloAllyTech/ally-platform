import 'reflect-metadata';
import { randomUUID } from 'crypto';
import { DataSource } from 'typeorm';
import { DecisionCardStore } from '../decision-cards/decision-cards.store';
import {
  questionCard,
  type PrdQuestion,
} from '../prd-questions/prd-questions.rules';
import { PrdQuestionStore } from '../prd-questions/prd-questions.store';

/**
 * 12-30, against real Postgres: the reads behind the questions that make PRDs better. Runs only
 * when `PRODUCT_HUB_TEST_DB` names a database migrated to the latest migration.
 */
const URL = process.env.PRODUCT_HUB_TEST_DB;
const describePg = URL ? describe : describe.skip;

describePg('questions that make PRDs better, in Postgres (12-30)', () => {
  let ds: DataSource;
  let store: PrdQuestionStore;
  let cards: DecisionCardStore;
  let user: number;
  let run: string;
  const clean = async () => {
    await ds.query(
      `DELETE FROM "product_hub_decision_cards" WHERE "source" = 'hub_prd_question'`,
    );
    await ds.query(
      `DELETE FROM "product_hub_generated_drafts" WHERE "themeKey" LIKE 'prd-q-%'`,
    );
  };
  const draft = async (state: string, onePage: object | null = null) => {
    const [{ id }] = await ds.query(
      `INSERT INTO "product_hub_generated_drafts"
         ("runId", "themeKey", "title", "summary", "prd", "claims", "questions", "reviewer", "state",
          "onePage")
       VALUES ($1, $2, 'A sign for every bed', 'Beds are missed.', '{}', '[]', '[]', '{}', $3, $4)
       RETURNING "id"`,
      [run, `prd-q-${randomUUID()}`, state, onePage && JSON.stringify(onePage)],
    );
    return id as string;
  };
  const ask = async (draftId: string | null) => {
    const q: PrdQuestion = {
      draftId,
      title: draftId && 'A sign for every bed',
      waits: false,
      question: 'How many beds are missed?',
      why: '',
      options: [
        { label: 'Few', means: '' },
        { label: 'Many', means: '' },
      ],
    };
    return (await cards.insert(questionCard(q, user, randomUUID()))).row;
  };

  beforeAll(async () => {
    ds = new DataSource({ type: 'postgres', url: URL });
    await ds.initialize();
    store = new PrdQuestionStore(ds);
    cards = new DecisionCardStore(ds);
    [{ id: user }] = await ds.query(
      `SELECT "id" FROM "users" ORDER BY "id" LIMIT 1`,
    );
    [{ id: run }] = await ds.query(
      `INSERT INTO "product_hub_generation_runs" ("trigger", "status", "capUsd") VALUES ('manual', 'finished', 1) RETURNING "id"`,
    );
  }, 60_000);
  beforeEach(clean);
  afterAll(async () => {
    await clean();
    await ds.query(
      `DELETE FROM "product_hub_generation_runs" WHERE "id" = $1`,
      [run],
    );
    await ds.destroy();
  });

  it('asks about PRDs that wait and ideas in line, and nothing decided', async () => {
    const prd = await draft('with_owner', { bet: {} });
    const idea = await draft('candidate');
    const gone = await draft('dropped');
    const ids = (await store.askAbout()).map((a) => a.id);
    expect(ids).toEqual(expect.arrayContaining([prd, idea]));
    expect(ids).not.toContain(gone);
  });

  it('finds the open questions about an idea that ended', async () => {
    const live = await ask(await draft('candidate'));
    const ended = await ask(await draft('rejected'));
    const general = await ask(null);
    const stale = await store.stale();
    expect(stale).toContain(ended.externalRef);
    expect(stale).not.toContain(live.externalRef);
    expect(stale).not.toContain(general.externalRef);
  });

  it('reads answers about one idea, and those about none, apart', async () => {
    const id = await draft('candidate');
    const one = await ask(id);
    const general = await ask(null);
    await cards.answer(one.id, user, { optionKey: 'a1' });
    await cards.answer(general.id, user, { optionKey: 'a2' });
    expect((await store.answered(id, 5)).map((c) => c.answer)).toEqual([
      { optionKey: 'a1' },
    ]);
    expect((await store.answered(null, 5)).map((c) => c.answer)).toEqual([
      { optionKey: 'a2' },
    ]);
    expect(await store.earlier()).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ title: 'How many beds are missed?' }),
      ]),
    );
    expect(await store.waitingDecision(id)).toBeNull();
  });
});
