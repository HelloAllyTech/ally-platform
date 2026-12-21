import { DataSource } from 'typeorm';
import {
  closeTestDataSource,
  describePg,
  openTestDataSource,
  resetTables,
} from 'src/whatsapp/shared-store/test/shared-store.pg';
import {
  embeddingMirrorsFor,
  markEmbeddingStale,
} from '../recipe/embedding-mirrors';
import { KnowledgeRereadService } from '../recipe/knowledge-reread.service';
import { parseRecipe } from '../recipe/recipe.types';
import { MeshRereadJobs1996010000000 } from 'src/database/migrations/1996010000000-MeshRereadJobs';

const LARGE = 'text-embedding-3-large';

/**
 * MESH3: reading a bot's knowledge with 3-large, on real Postgres. The jsonb writes are the point:
 * only one re-read at a time, the switch flips only for the job that started it, a stopped re-read
 * leaves it on 3-small, and a failed mirror drops the document from what reads 3-large; each re-read
 * is a job with a lease that the sweeper fails when its worker dies (MESH3-FX B). The
 * embedding itself is a fake (no key, no Weaviate).
 */
describePg('MESH3 knowledge re-read (Postgres)', () => {
  let dataSource: DataSource;
  const env = process.env.MESH_RECIPE_ENABLED;
  let release: () => void = () => undefined;
  let fail = false;
  const indexer = {
    reindexForModel: jest.fn(
      () =>
        new Promise<{ passages: number; failed: number }>((resolve) => {
          release = () => resolve({ passages: 2, failed: fail ? 1 : 0 });
        }),
    ),
  };
  const settings = { forget: jest.fn() };
  let service: KnowledgeRereadService;

  beforeAll(async () => {
    dataSource = await openTestDataSource();
    service = new KnowledgeRereadService(
      dataSource,
      settings as never,
      indexer as never,
    );
  });
  beforeEach(async () => {
    process.env.MESH_RECIPE_ENABLED = 'true';
    fail = false;
    await resetTables(dataSource);
    await dataSource.query(`TRUNCATE kb_documents CASCADE`);
    jest.clearAllMocks();
  });
  afterAll(async () => {
    process.env.MESH_RECIPE_ENABLED = env;
    await closeTestDataSource(dataSource);
  });

  const setUp = async (knowledgeSource = 'selected') => {
    const [bot] = await dataSource.query(
      `INSERT INTO chatbots (name, created_by, status, knowledge_source)
       VALUES ('Clinic', 1, 'live', $1) RETURNING id`,
      [knowledgeSource],
    );
    const [doc] = await dataSource.query(
      `INSERT INTO kb_documents (title, created_by) VALUES ('Fees', 1) RETURNING id`,
    );
    await dataSource.query(
      `INSERT INTO chatbot_documents (chatbot_id, document_id) VALUES ($1, $2)`,
      [bot.id, doc.id],
    );
    for (const [i, state] of ['live', 'live', 'superseded'].entries()) {
      await dataSource.query(
        `INSERT INTO kb_document_chunks (document_id, chunk_index, text, token_count, state)
         VALUES ($1, $2, 'text', 500000, $3)`,
        [doc.id, i, state],
      );
    }
    return { bot: bot.id as string, doc: doc.id as string };
  };
  const recipeOf = async (id: string) =>
    parseRecipe(
      (
        await dataSource.query(`SELECT recipe FROM chatbots WHERE id = $1`, [
          id,
        ])
      )[0].recipe,
    );
  const settle = () => new Promise((r) => setTimeout(r, 50));

  it('prices the live passages once, and refuses a bot reading the organisation library', async () => {
    const { bot } = await setUp();
    const estimate = await service.estimate(bot, LARGE);
    expect(estimate).toEqual(
      expect.objectContaining({
        current: 'text-embedding-3-small',
        documents: 1,
        passages: 2,
        tokens: 1_000_000,
        costMicros: 130_000,
        allowed: true,
      }),
    );
    const org = await setUp('organisation');
    await expect(service.start(org.bot, LARGE)).rejects.toThrow();
  });

  it('runs one re-read at a time, and switches to 3-large only when it finishes', async () => {
    const { bot, doc } = await setUp();
    const { jobId } = await service.start(bot, LARGE);
    expect(jobId).toEqual(expect.any(String));
    // Running: still reads 3-small (the recipe isn't touched until the flip), and the document is
    // mirrored for this bot.
    expect((await recipeOf(bot)).embedding).toBeUndefined();
    expect(await embeddingMirrorsFor(dataSource.manager, doc)).toEqual([LARGE]);
    await expect(service.start(bot, LARGE)).rejects.toThrow(
      'A re-read is already running for this bot.',
    );

    await settle();
    release();
    await settle();
    const recipe = await recipeOf(bot);
    expect(recipe.embedding?.model).toBe(LARGE);
    expect(recipe.embedding?.documents).toEqual([doc]);
    expect(settings.forget).toHaveBeenCalledWith(bot);

    // A failed mirror drops the document: that bot reads 3-small until it is re-read.
    await markEmbeddingStale(dataSource.manager, doc, LARGE);
    expect((await recipeOf(bot)).embedding?.documents).toEqual([]);
    expect(await embeddingMirrorsFor(dataSource.manager, doc)).toEqual([]);
  });

  it('keeps 3-small when the re-read stops, and says when', async () => {
    const { bot } = await setUp();
    fail = true;
    await service.start(bot, LARGE);
    await settle();
    release();
    await settle();
    // Nothing flipped: no embedding setting is 3-small.
    expect((await recipeOf(bot)).embedding).toBeUndefined();
    expect(await service.latest(bot)).toEqual(
      expect.objectContaining({
        state: 'failed',
        failureReason: 'documents_failed',
        finishedAt: expect.any(String),
      }),
    );
  });

  it('goes back to 3-small at once, and mirrors nothing while switched off', async () => {
    const { bot, doc } = await setUp();
    await service.start(bot, LARGE);
    await settle();
    release();
    await settle();
    await service.start(bot, 'text-embedding-3-small');
    expect((await recipeOf(bot)).embedding).toBeUndefined();

    process.env.MESH_RECIPE_ENABLED = 'false';
    expect(await embeddingMirrorsFor(dataSource.manager, doc)).toEqual([]);
  });

  const jobOf = async (bot: string) =>
    (
      await dataSource.query(
        `SELECT state, failure_reason, passages_done, passages_total, lease_expires_at
           FROM chatbot_reread_jobs WHERE chatbot_id = $1 ORDER BY created_at DESC LIMIT 1`,
        [bot],
      )
    )[0];

  /** MESH3-FX B: the job, not a marker. Hariyali's stuck "0 of 3" was a run that threw before its loop. */
  describe('the re-read job (MESH3-FX B)', () => {
    it('writes failed when the run throws before its loop, and a retry is not refused', async () => {
      const { bot } = await setUp();
      type WithDocs = { documentIds: (id: string) => Promise<string[]> };
      const original = (service as unknown as WithDocs).documentIds.bind(
        service,
      );
      const spy = jest
        .spyOn(service as unknown as WithDocs, 'documentIds')
        // The estimate in `start` reads them first; then `run`, before its loop, throws.
        .mockImplementationOnce(original)
        .mockRejectedValueOnce(new Error('before the loop'));
      await service.start(bot, LARGE);
      await settle();
      expect(await jobOf(bot)).toEqual(
        expect.objectContaining({ state: 'failed', failure_reason: 'error' }),
      );
      expect(
        (await recipeOf(bot)).embedding?.model ?? 'text-embedding-3-small',
      ).toBe('text-embedding-3-small');
      spy.mockRestore();
      // Not "already running": the failure freed the bot.
      const { jobId } = await service.start(bot, LARGE);
      expect(jobId).toEqual(expect.any(String));
      await settle();
      release();
      await settle();
      expect((await jobOf(bot)).state).toBe('succeeded');
    });

    it('counts progress in live passages, as the estimate does', async () => {
      const { bot } = await setUp();
      const { estimate } = await service.start(bot, LARGE);
      await settle();
      const running = await jobOf(bot);
      expect(running).toEqual(
        expect.objectContaining({ state: 'running', passages_done: 0 }),
      );
      expect(running.passages_total).toBe(estimate.passages);
      expect(running.lease_expires_at).toBeInstanceOf(Date);
      release();
      await settle();
      expect(await jobOf(bot)).toEqual(
        expect.objectContaining({
          state: 'succeeded',
          passages_done: estimate.passages,
          passages_total: estimate.passages,
        }),
      );
      const view = await service.latest(bot);
      expect(view).toEqual(
        expect.objectContaining({ state: 'succeeded', done: 2, total: 2 }),
      );
    });

    it('fails a job whose worker died once its lease runs out, and the mirror stops', async () => {
      const { bot, doc } = await setUp();
      // A worker that died mid-run: running, lease already past.
      await dataSource.query(
        `INSERT INTO chatbot_reread_jobs (chatbot_id, model, state, passages_total, lease_expires_at, started_at)
         VALUES ($1, $2, 'running', 2, now() - interval '1 second', now() - interval '5 minutes')`,
        [bot, LARGE],
      );
      expect(await embeddingMirrorsFor(dataSource.manager, doc)).toEqual([
        LARGE,
      ]);
      await expect(service.start(bot, LARGE)).rejects.toThrow(
        'A re-read is already running for this bot.',
      );
      expect(await service.sweep()).toBe(1);
      expect(await jobOf(bot)).toEqual(
        expect.objectContaining({
          state: 'failed',
          failure_reason: 'lease_expired',
        }),
      );
      expect(await embeddingMirrorsFor(dataSource.manager, doc)).toEqual([]);
      // A live lease is left alone.
      const { jobId } = await service.start(bot, LARGE);
      await settle();
      expect(await service.sweep()).toBe(0);
      expect(jobId).toEqual(expect.any(String));
      release();
      await settle();
    });

    it('cancels a running re-read when the builder goes back to 3-small, and nothing flips', async () => {
      const { bot } = await setUp();
      await service.start(bot, LARGE);
      await settle();
      await service.start(bot, 'text-embedding-3-small');
      release();
      await settle();
      expect((await jobOf(bot)).state).toBe('cancelled');
      expect((await recipeOf(bot)).embedding).toBeUndefined();
    });

    it('the one-time migration turns a stuck marker into a failed job and removes it', async () => {
      const { bot } = await setUp();
      await dataSource.query(
        `UPDATE chatbots SET recipe = $2::jsonb WHERE id = $1`,
        [
          bot,
          JSON.stringify({
            v: 1,
            embedding: {
              model: 'text-embedding-3-small',
              documents: [],
              pending: {
                model: LARGE,
                started_at: '2026-12-16T09:00:00.000Z',
                job_id: 'x',
                done: 0,
                total: 3,
              },
            },
          }),
        ],
      );
      const runner = dataSource.createQueryRunner();
      try {
        await new MeshRereadJobs1996010000000().up(runner);
      } finally {
        await runner.release();
      }
      const [row] = await dataSource.query(
        `SELECT recipe FROM chatbots WHERE id = $1`,
        [bot],
      );
      expect(row.recipe.embedding).toEqual({
        model: 'text-embedding-3-small',
        documents: [],
      });
      expect(await jobOf(bot)).toEqual(
        expect.objectContaining({
          state: 'failed',
          failure_reason: 'interrupted',
        }),
      );
      // Unstuck: a re-read starts.
      const { jobId } = await service.start(bot, LARGE);
      expect(jobId).toEqual(expect.any(String));
      await settle();
      release();
      await settle();
    });
  });
});
