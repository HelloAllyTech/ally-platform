import { DataSource } from 'typeorm';
import { KbIngestService } from 'src/knowledge-base/service/kb-ingest.service';
import {
  closeTestDataSource,
  describePg,
  openTestDataSource,
  resetTables,
} from 'src/whatsapp/shared-store/test/shared-store.pg';
import {
  embeddingMirrorsFor,
  KnowledgeRereadService,
  markEmbeddingStale,
} from '../recipe/knowledge-reread.service';
import { parseRecipe } from '../recipe/recipe.types';

const LARGE = 'text-embedding-3-large';

/**
 * MESH3: reading a bot's knowledge with 3-large, on real Postgres. The jsonb writes are the point:
 * only one re-read at a time, the switch flips only for the job that started it, a stopped re-read
 * leaves it on 3-small, and a failed mirror drops the document from what reads 3-large. The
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
      {
        get: (cls: unknown) => (cls === KbIngestService ? indexer : undefined),
      } as never,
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
    // Running: still reads 3-small, and the document is mirrored for this bot.
    expect((await recipeOf(bot)).embedding?.model).toBe(
      'text-embedding-3-small',
    );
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
    expect(recipe.embedding?.pending).toBeUndefined();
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
    const recipe = await recipeOf(bot);
    expect(recipe.embedding?.model).toBe('text-embedding-3-small');
    expect(recipe.embedding?.failed_at).toEqual(expect.any(String));
    expect(recipe.embedding?.pending).toBeUndefined();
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
});
