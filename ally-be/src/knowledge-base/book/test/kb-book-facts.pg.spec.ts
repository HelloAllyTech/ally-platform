import { DataSource } from 'typeorm';
import {
  closeTestDataSource,
  describePg,
  openTestDataSource,
  resetTables,
  seedChatbot,
} from '../../../whatsapp/shared-store/test/shared-store.pg';
import { CreateKnowledgeBook1990580000000 } from '../../../database/migrations/1990580000000-CreateKnowledgeBook';
import { KbChangeEvent } from '../../entity/kb-change-event.entity';
import { KbChapter } from '../../entity/kb-chapter.entity';
import { KbDocumentChunk } from '../../entity/kb-document-chunk.entity';
import { KbDocument } from '../../entity/kb-document.entity';
import { KbChangeLogService } from '../kb-change-log.service';
import { KbBookService } from '../kb-book.service';

/**
 * RX1 B2 (te1 N5): a passage the copilot adds is cut into its facts, one row each, under one
 * operation, so Undo and Discard still treat it as one change. Set up as kb-book.pg.spec.ts.
 *
 * Runs only with CHATBOT_STORE_TEST_DB (see shared-store.pg.ts), on a scratch database migrated to
 * master; the spec applies its own migration, twice, to check it is idempotent.
 */
describePg('RX1 B2: a copilot passage, cut into its facts (Postgres)', () => {
  let ds: DataSource;
  let book: KbBookService;
  let botA: string;
  let botB: string;
  const vectorsDeleted: string[] = [];
  const indexed: string[][] = [];
  let canSpend = false;

  beforeAll(async () => {
    ds = await openTestDataSource([
      KbDocument,
      KbDocumentChunk,
      KbChapter,
      KbChangeEvent,
    ]);
    const migration = new CreateKnowledgeBook1990580000000();
    const runner = ds.createQueryRunner();
    await migration.up(runner);
    await migration.up(runner); // idempotent
    await runner.release();
    book = new KbBookService(
      ds,
      {
        deleteKnowledgeChunk: async (id: string) => {
          vectorsDeleted.push(id);
          return { chunk_id: id, deleted: true };
        },
        searchKnowledgeChunks: async () => ({ hits: [] }),
      } as never,
      {
        // Credits off: hand chunks are kept waiting.
        indexChunkRows: async (_bot: string, ids: string[]) => {
          indexed.push(ids);
          await ds.query(
            `UPDATE kb_document_chunks SET upload_status = 'paused' WHERE id = ANY($1::uuid[])`,
            [ids],
          );
          return { indexed: 0, paused: true };
        },
      } as never,
      { enqueue: async () => undefined } as never,
      { archiveForChatbot: async () => undefined } as never,
      new KbChangeLogService(ds),
      { ownerCanSpend: async () => canSpend } as never,
    );
  });
  afterAll(() => closeTestDataSource(ds));

  beforeEach(async () => {
    await ds.query(
      `TRUNCATE kb_change_events, kb_document_chunks, kb_chapters, chatbot_documents, kb_documents CASCADE`,
    );
    await resetTables(ds);
    vectorsDeleted.length = 0;
    indexed.length = 0;
    canSpend = false;
    botA = await seedChatbot(ds, 'A');
    botB = await seedChatbot(ds, 'B');
    await ds.query(
      `UPDATE chatbots SET knowledge_book = true WHERE id = ANY($1::uuid[])`,
      [[botA, botB]],
    );
  });

  const HAQ =
    'For widow pension, bring the husband’s death certificate, Aadhaar, a bank passbook and two photos. ' +
    'For the Ayushman card, bring the ration card and Aadhaar of every family member. ' +
    'The next camp is on Sunday 17 January, 9 am to 2 pm, at Rajendra Nagar Primary School.';

  const liveTexts = async () =>
    (
      await ds.query(
        `SELECT text FROM kb_document_chunks WHERE state = 'live' ORDER BY chunk_index`,
      )
    ).map((r: { text: string }) => r.text);

  it('a copilot passage becomes one row per fact, indexed together, with one History row', async () => {
    const added = await book.addChunk(
      botA,
      7,
      { text: HAQ, byFact: true },
      { origin: 'copilot' as never },
    );
    const texts = await liveTexts();
    expect(texts).toHaveLength(3);
    expect(texts[2]).toMatch(/^The next camp/);
    expect(indexed).toHaveLength(1);
    expect(indexed[0]).toHaveLength(3);
    const changes = await book.changes(botA);
    expect(changes.map((c) => c.kind)).toEqual(['chunk_added']);
    expect(added.chunk.id).toBe(indexed[0][0]);
  });

  it('a passage typed in the book stays one row', async () => {
    await book.addChunk(botA, 7, { text: HAQ });
    expect(await liveTexts()).toHaveLength(1);
  });

  it('Undo of the add removes every fact', async () => {
    const added = await book.addChunk(botA, 7, { text: HAQ, byFact: true });
    const undo = await book.undoOperation(botA, 7, added.operationId);
    expect(undo.undone).toBe(1);
    expect(await liveTexts()).toEqual([]);
  });

  it('a waiting passage is cut too, and every fact waits in the waiting source', async () => {
    const added = await book.addWaitingChunk(botA, 7, {
      text: HAQ,
      byFact: true,
    });
    expect(await book.waitingPassages(botA)).toEqual({
      documentId: added.documentId,
      count: 3,
    });
    expect(added.chunkIds).toHaveLength(3);
    for (const id of added.chunkIds) {
      await book.discardWaitingChunk(botA, 7, id);
    }
    expect((await book.waitingPassages(botA)).count).toBe(0);
  });
});
