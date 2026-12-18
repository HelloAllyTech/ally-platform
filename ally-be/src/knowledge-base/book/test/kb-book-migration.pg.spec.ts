import { DataSource } from 'typeorm';
import {
  closeTestDataSource,
  describePg,
  openTestDataSource,
  resetTables,
  seedChatbot,
} from '../../../whatsapp/shared-store/test/shared-store.pg';
import { CreateKnowledgeBook1990580000000 } from '../../../database/migrations/1990580000000-CreateKnowledgeBook';
import { CreateKbBookMigrations1990750000000 } from '../../../database/migrations/1990750000000-CreateKbBookMigrations';
import { KbBookMigration } from '../../entity/kb-book-migration.entity';
import { KbChangeEvent } from '../../entity/kb-change-event.entity';
import { KbChapter } from '../../entity/kb-chapter.entity';
import { KbDocumentChunk } from '../../entity/kb-document-chunk.entity';
import { KbDocument } from '../../entity/kb-document.entity';
import { KbChangeLogService } from '../kb-change-log.service';
import { KbBookMigrationService } from '../kb-book-migration.service';

/**
 * The one-off book migration (P7) on real Postgres, with the staging step and ally-ai faked:
 * which documents it reads (never held, shared or hand-typed ones), that nothing changes for
 * customers until every document is staged, the cutover's Weaviate calls and row updates, that a
 * second run does nothing, that a failed document resumes without re-reading the others, the
 * rollback (refused after people's edits unless forced) and seeding decision notes once.
 *
 * Runs only with CHATBOT_STORE_TEST_DB (see shared-store.pg.ts).
 */
describePg('Knowledge book migration (Postgres)', () => {
  let ds: DataSource;
  let service: KbBookMigrationService;
  // FX17 A: a run repeats the dry run's count and token.
  const startConfirmed = async (chatbotIds: string[]) => {
    const { confirm } = await service.plan({ chatbotIds });
    return service.start({ chatbotIds }, 7, {
      seedNotes: false,
      confirm: { confirm: confirm.count, confirmToken: confirm.token },
    });
  };
  let bot: string;
  let stateCalls: Array<
    [string, string, number | undefined, number | undefined]
  >;
  let deleted: string[];
  let staged: string[];
  let failOn: Set<string>;

  const insertDoc = async (
    title: string,
    owner: string | null,
    over: Record<string, unknown> = {},
  ) => {
    const o = {
      status: 'indexed',
      source_type: 'paste',
      pii_review: null,
      raw_text: 'About us\nWe listen.',
      ...over,
    };
    const [d] = await ds.query(
      `INSERT INTO kb_documents (corpus, title, source_type, raw_text, owner_chatbot_id, created_by,
                                 status, pii_review, chunk_version, chunk_count, indexed_chunk_count)
       VALUES ('whatsapp_qa', $1, $2, $3, $4, 1, $5, $6, 1, 2, 2) RETURNING id`,
      [title, o.source_type, o.raw_text, owner, o.status, o.pii_review],
    );
    if (owner) {
      await ds.query(
        `INSERT INTO chatbot_documents (chatbot_id, document_id) VALUES ($1, $2)`,
        [owner, d.id],
      );
    }
    for (const i of [0, 1]) {
      await ds.query(
        `INSERT INTO kb_document_chunks (document_id, chunk_index, text, chunk_version, upload_status, token_count)
         VALUES ($1, $2, $3, 1, 'success', 30)`,
        [d.id, i, `${title} passage ${i}`],
      );
    }
    return d.id as string;
  };

  /** Stands in for KbIngestService.stageBookVersion: writes version 2 with a chapter. */
  const fakeIngest = {
    stageBookVersion: async (documentId: string, chatbotId: string) => {
      staged.push(documentId);
      if (failOn.has(documentId)) throw new Error('model down');
      // As the real one: the next version after any the document has.
      const [{ v }] = await ds.query(
        `SELECT max(chunk_version)::int + 1 AS v FROM kb_document_chunks WHERE document_id = $1`,
        [documentId],
      );
      const [chapter] = await ds.query(
        `INSERT INTO kb_chapters (chatbot_id, title) VALUES ($1, 'About') RETURNING id`,
        [chatbotId],
      );
      for (const i of [0, 1, 2]) {
        await ds.query(
          `INSERT INTO kb_document_chunks (document_id, chunk_index, text, chunk_version, upload_status, chapter_id)
           VALUES ($1, $2, $3, $5, 'success', $4)`,
          [documentId, i, `book ${i}`, chapter.id, v],
        );
      }
      return { version: v, chunks: 3, live: 3, indexed: 3, summary: null };
    },
  };

  beforeAll(async () => {
    ds = await openTestDataSource([
      KbDocument,
      KbDocumentChunk,
      KbChapter,
      KbChangeEvent,
      KbBookMigration,
    ]);
    const runner = ds.createQueryRunner();
    await new CreateKnowledgeBook1990580000000().up(runner);
    const migration = new CreateKbBookMigrations1990750000000();
    await migration.up(runner);
    await migration.up(runner); // idempotent
    await runner.release();
    service = new KbBookMigrationService(
      ds,
      fakeIngest as never,
      {
        setKnowledgeDocumentState: async (
          id: string,
          state: string,
          _corpus: string,
          version?: number,
          except?: number,
        ) => {
          stateCalls.push([id, state, version, except]);
          return { document_id: id, updated: 1 };
        },
        deleteKnowledgeChunk: async (id: string) => {
          deleted.push(id);
          return { chunk_id: id, deleted: true };
        },
      } as never,
      new KbChangeLogService(ds),
    );
  });
  afterAll(() => closeTestDataSource(ds));

  beforeEach(async () => {
    await ds.query(
      `TRUNCATE kb_book_migrations, kb_change_events, kb_document_chunks, kb_chapters,
                chatbot_documents, kb_documents, assistant_copilot_decision_notes,
                assistant_copilot_sessions CASCADE`,
    );
    await resetTables(ds);
    stateCalls = [];
    deleted = [];
    staged = [];
    failOn = new Set();
    bot = await seedChatbot(ds, 'Demo');
    await ds.query(`UPDATE chatbots SET status = 'draft' WHERE id = $1`, [bot]);
  });

  const runNow = async () => {
    await startConfirmed([bot]);
    // `start` runs in the background; run the same assistant here to await it.
    return service.runOne(bot, 7).catch(() => undefined);
  };
  const waitFor = async (state: string) => {
    for (let i = 0; i < 50; i += 1) {
      const [row] = await ds.query(
        `SELECT state FROM kb_book_migrations WHERE chatbot_id = $1`,
        [bot],
      );
      if (row?.state === state) return;
      await new Promise((r) => setTimeout(r, 50));
    }
    const [row] = await ds.query(
      `SELECT state, error, documents, chapter_ids FROM kb_book_migrations WHERE chatbot_id = $1`,
      [bot],
    );
    throw new Error(`never reached ${state}: ${JSON.stringify(row)}`);
  };

  it('sizes and dry-runs without writing, and lists what it leaves out', async () => {
    await insertDoc('Own', bot);
    await insertDoc('Held', bot, { status: 'needs_review' });
    await insertDoc('Failed', bot, { status: 'failed' });
    await insertDoc('Typed', bot, { source_type: 'manual' });
    const other = await seedChatbot(ds, 'Other');
    const shared = await insertDoc('Shared', other);
    await ds.query(
      `INSERT INTO chatbot_documents (chatbot_id, document_id) VALUES ($1, $2)`,
      [bot, shared],
    );

    const size = await service.plan({ chatbotIds: [bot] });
    const mine = size.assistants[0];
    expect(mine.documents.map((d) => d.title)).toEqual(['Own']);
    expect(mine.documents[0].passages).toBe(2);
    expect(mine.skipped.map((s) => s.title).sort()).toEqual([
      'Failed',
      'Held',
      'Shared',
      'Typed',
    ]);
    expect(mine.vectorsToRetire).toBe(2);
    expect(size.totals.cost.totalUsd).toBeGreaterThanOrEqual(0);

    const dry = await service.plan({ chatbotIds: [bot] }, true);
    // The fresh cut of "About us\nWe listen.": one passage, the heading with its text.
    expect(dry.assistants[0].documents[0].passages).toBe(1);
    const [{ n }] = await ds.query(
      `SELECT count(*)::int AS n FROM kb_book_migrations`,
    );
    expect(n).toBe(0);
  });

  it('stages every document, then cuts over: retire the old version, the book version live, flag on', async () => {
    const a = await insertDoc('A', bot);
    const b = await insertDoc('B', bot);
    await runNow();
    await waitFor('migrated');

    expect(staged.sort()).toEqual([a, b].sort());
    expect(stateCalls).toEqual(
      expect.arrayContaining([
        [a, 'retired', undefined, 2],
        [a, 'live', 2, undefined],
        [b, 'retired', undefined, 2],
        [b, 'live', 2, undefined],
      ]),
    );
    const docs = await ds.query(
      `SELECT chunk_version, chunk_count FROM kb_documents WHERE id = ANY($1::uuid[])`,
      [[a, b]],
    );
    expect(
      docs.every((d: any) => d.chunk_version === 2 && d.chunk_count === 3),
    ).toBe(true);
    const [flag] = await ds.query(
      `SELECT knowledge_book FROM chatbots WHERE id = $1`,
      [bot],
    );
    expect(flag.knowledge_book).toBe(true);
    const row = await service.status(bot);
    expect(row.chapterIds).toHaveLength(2);
    // The old rows stay for the rollback.
    const [{ old }] = await ds.query(
      `SELECT count(*)::int AS old FROM kb_document_chunks WHERE chunk_version = 1`,
    );
    expect(old).toBe(4);

    // Idempotent: a second run touches nothing.
    stateCalls.length = 0;
    await expect(startConfirmed([bot])).rejects.toThrow(/Nothing to migrate/);
    expect(stateCalls).toHaveLength(0);
  });

  it('changes nothing for customers when a document fails, and resumes only that one', async () => {
    const a = await insertDoc('A', bot);
    const b = await insertDoc('B', bot);
    failOn.add(b);
    await runNow();
    await waitFor('failed');
    expect(stateCalls).toHaveLength(0);
    const [flag] = await ds.query(
      `SELECT knowledge_book FROM chatbots WHERE id = $1`,
      [bot],
    );
    expect(flag.knowledge_book).toBe(false);

    failOn.clear();
    staged.length = 0;
    await runNow();
    await waitFor('migrated');
    // A was already staged: not read again.
    expect(staged).toEqual([b]);
    expect(stateCalls.filter((c) => c[0] === a)).toHaveLength(2);
  });

  it('never runs a live assistant unless asked', async () => {
    await ds.query(`UPDATE chatbots SET status = 'live' WHERE id = $1`, [bot]);
    await insertDoc('A', bot);
    await expect(startConfirmed([bot])).rejects.toThrow(/Nothing to migrate/);
  });

  it('takes back an assistant stranded as queued after a restart, but not one just queued', async () => {
    const a = await insertDoc('A', bot);
    // A drain that died with its process leaves the row queued and untouched.
    await ds.query(
      `INSERT INTO kb_book_migrations (chatbot_id, state, "updatedAt")
       VALUES ($1, 'queued', now() - interval '20 minutes')`,
      [bot],
    );
    const stranded = await startConfirmed([bot]);
    expect(stranded.queued).toEqual([bot]);
    await service.runOne(bot, 7);
    await waitFor('migrated');
    expect(staged).toEqual([a]);

    // A row queued a moment ago belongs to a drain that is still working: leave it.
    const other = await seedChatbot(ds, 'Other');
    await ds.query(`UPDATE chatbots SET status = 'draft' WHERE id = $1`, [
      other,
    ]);
    await insertDoc('B', other);
    await ds.query(
      `INSERT INTO kb_book_migrations (chatbot_id, state) VALUES ($1, 'queued')`,
      [other],
    );
    const fresh = await startConfirmed([other]);
    expect(fresh.queued).toEqual([]);
    expect(fresh.skipped).toBe(1);
  });

  it('rolls back: book version retired, old one live, chapters archived, flag off', async () => {
    const a = await insertDoc('A', bot);
    await runNow();
    await waitFor('migrated');
    stateCalls.length = 0;

    await service.rollback(bot, 9);
    expect(stateCalls).toEqual([
      [a, 'retired', 2, undefined],
      [a, 'live', undefined, 2],
    ]);
    expect(deleted).toHaveLength(3);
    const [doc] = await ds.query(
      `SELECT chunk_version, chunk_count, indexed_chunk_count FROM kb_documents WHERE id = $1`,
      [a],
    );
    expect(doc).toEqual({
      chunk_version: 1,
      chunk_count: 2,
      indexed_chunk_count: 2,
    });
    const [flag] = await ds.query(
      `SELECT knowledge_book FROM chatbots WHERE id = $1`,
      [bot],
    );
    expect(flag.knowledge_book).toBe(false);
    const chapters = await ds.query(
      `SELECT state FROM kb_chapters WHERE chatbot_id = $1`,
      [bot],
    );
    expect(chapters.every((c: any) => c.state === 'archived')).toBe(true);
    expect((await service.status(bot)).state).toBe('rolled_back');

    // It can run again after a rollback, as a fresh plan.
    staged.length = 0;
    await runNow();
    await waitFor('migrated');
    expect(staged).toEqual([a]);
  });

  it('refuses a rollback after people changed the book, unless forced', async () => {
    await insertDoc('A', bot);
    await runNow();
    await waitFor('migrated');
    await new Promise((r) => setTimeout(r, 20));
    await new KbChangeLogService(ds).record({
      chatbotId: bot,
      userId: 5,
      kind: 'chunk_added',
      summary: 'Added a passage',
    });
    await expect(service.rollback(bot, 9)).rejects.toThrow(
      /changed by people|change\(s\)/,
    );
    await expect(service.rollback(bot, 9, true)).resolves.toMatchObject({
      state: 'rolled_back',
    });
  });

  it('seeds decision notes once, and an empty thread', async () => {
    await ds.query(
      `UPDATE chatbots SET purpose_note = 'Help callers', persona = '{"tone":"warm"}' WHERE id = $1`,
      [bot],
    );
    // The two settings every assistant has (answer mode, access) plus the two set here.
    expect(await service.seedNotes(bot)).toBe(4);
    const [{ sessions }] = await ds.query(
      `SELECT count(*)::int AS sessions FROM assistant_copilot_sessions WHERE "chatbotId" = $1`,
      [bot],
    );
    expect(sessions).toBe(1);
    // An Author deletes one; a second seeding writes nothing.
    await ds.query(
      `UPDATE assistant_copilot_decision_notes SET "deletedAt" = now() WHERE "chatbotId" = $1`,
      [bot],
    );
    expect(await service.seedNotes(bot)).toBe(0);
    const notes = await ds.query(
      `SELECT text, source FROM assistant_copilot_decision_notes WHERE "chatbotId" = $1 ORDER BY text`,
      [bot],
    );
    expect(notes).toEqual(
      expect.arrayContaining([
        { text: 'Tone: warm', source: 'seed' },
        { text: 'What it is for: Help callers', source: 'seed' },
      ]),
    );
    expect(notes).toHaveLength(4);
  });

  it('runs only with the dry run’s count and token (FX17 A)', async () => {
    await insertDoc('A', bot);
    await expect(
      service.start({ chatbotIds: [bot] }, 7, { seedNotes: false }),
    ).rejects.toMatchObject({
      response: expect.objectContaining({ errorCode: 'confirm_required' }),
    });
    const { confirm } = await service.plan({ chatbotIds: [bot] });
    expect(confirm.count).toBe(1);
    await expect(
      service.start({ chatbotIds: [bot] }, 7, {
        seedNotes: false,
        confirm: { confirm: 2, confirmToken: confirm.token },
      }),
    ).rejects.toMatchObject({
      response: expect.objectContaining({ errorCode: 'confirm_mismatch' }),
    });
  });
});
