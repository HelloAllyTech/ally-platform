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
import { CustomExceptionFilter } from '../../../exception/custom.exception.filter';

/**
 * The knowledge book on real Postgres: the migration, chunk writes (add, edit as a superseding
 * row, a second editor's conflict, delete), credits-off saves, and LEAK TESTS for the search
 * scope: another assistant's passages, an unattached library document, an archived source and a
 * superseded row never come back.
 *
 * Runs only with CHATBOT_STORE_TEST_DB (see shared-store.pg.ts), on a scratch database migrated to
 * master; the spec applies its own migration, twice, to check it is idempotent.
 */
describePg('Knowledge book (Postgres)', () => {
  let ds: DataSource;
  let book: KbBookService;
  let botA: string;
  let botB: string;
  const vectorsDeleted: string[] = [];
  const indexed: string[][] = [];
  let canSpend = false;

  const insertDoc = async (
    title: string,
    owner: string | null,
    attachTo: string[] = [],
    archived = false,
  ) => {
    const [d] = await ds.query(
      `INSERT INTO kb_documents (corpus, title, source_type, raw_text, owner_chatbot_id, created_by, status, archived_at)
       VALUES ('whatsapp_qa', $1, 'paste', '', $2, 1, 'indexed', $3) RETURNING id`,
      [title, owner, archived ? new Date() : null],
    );
    for (const bot of attachTo) {
      await ds.query(
        `INSERT INTO chatbot_documents (chatbot_id, document_id) VALUES ($1, $2)`,
        [bot, d.id],
      );
    }
    return d.id as string;
  };
  const insertChunk = async (
    documentId: string,
    index: number,
    text: string,
    chapterId: string | null = null,
  ) => {
    const [c] = await ds.query(
      `INSERT INTO kb_document_chunks (document_id, chunk_index, text, chunk_version, upload_status, chapter_id)
       VALUES ($1, $2, $3, 1, 'success', $4) RETURNING id`,
      [documentId, index, text, chapterId],
    );
    return c.id as string;
  };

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

  it('the migration adds the columns with safe defaults', async () => {
    const doc = await insertDoc('Old', botA, [botA]);
    const id = await insertChunk(doc, 0, 'old text');
    const [row] = await ds.query(
      `SELECT origin, state, chapter_id FROM kb_document_chunks WHERE id = $1`,
      [id],
    );
    expect(row).toEqual({ origin: 'system', state: 'live', chapter_id: null });
    const [{ knowledge_book }] = await ds.query(
      `SELECT knowledge_book FROM chatbots WHERE id = $1`,
      [await seedChatbot(ds, 'C')],
    );
    expect(knowledge_book).toBe(false);
  });

  it('is 404 for an assistant without the flag', async () => {
    const off = await seedChatbot(ds, 'Off');
    await expect(book.sources(off)).rejects.toThrow(/not switched on/);
  });

  it('saves a hand-typed passage with credits off; words find it, meaning is paused', async () => {
    const { chunk, waitingForCredits } = await book.addChunk(botA, 7, {
      text: 'Our clinic opens at nine on Saturdays.',
    });
    expect(waitingForCredits).toBe(true);
    expect(indexed).toEqual([[chunk.id]]);
    const [manual] = await ds.query(
      `SELECT d.source_type, d.tags FROM kb_documents d JOIN chatbot_documents cd ON cd.document_id = d.id
        WHERE cd.chatbot_id = $1`,
      [botA],
    );
    expect(manual.source_type).toBe('manual');
    const result = await book.search(botA, 'Saturdays');
    expect(result.meaning).toBe('paused');
    expect(result.hits.map((h) => h.id)).toEqual([chunk.id]);
    expect(result.hits[0].indexing).toBe('waiting');
    const changes = await book.changes(botA);
    expect(changes.map((c) => c.kind)).toEqual(['chunk_added']);
  });

  it('an edit supersedes the old row, and a second editor gets both texts', async () => {
    const doc = await insertDoc('Fees', botA, [botA]);
    const original = await insertChunk(doc, 0, 'Fees are 200 rupees.');
    const first = await book.editChunk(botA, 7, original, {
      text: 'Fees are 250 rupees.',
    });
    expect(vectorsDeleted).toEqual([original]);
    const [old] = await ds.query(
      `SELECT state, superseded_by FROM kb_document_chunks WHERE id = $1`,
      [original],
    );
    expect(old).toEqual({ state: 'superseded', superseded_by: first.chunk.id });
    expect(first.chunk.sourceDocumentId).toBe(doc);

    await expect(
      book.editChunk(botA, 8, original, { text: 'Fees are 300 rupees.' }),
    ).rejects.toMatchObject({
      response: {
        errorCode: 'chunk_edit_conflict',
        details: {
          yours: 'Fees are 300 rupees.',
          theirs: expect.objectContaining({ text: 'Fees are 250 rupees.' }),
        },
      },
    });
    // Both texts must survive the global exception filter, which passes only `details` on.
    const refused = await book
      .editChunk(botA, 8, original, { text: 'Fees are 300 rupees.' })
      .catch((e: unknown) => e);
    let body: Record<string, any> = {};
    const res = {
      status: () => res,
      setHeader: () => res,
      json: (b: Record<string, any>) => (body = b),
    };
    new CustomExceptionFilter({ emit: () => true } as never).catch(refused, {
      switchToHttp: () => ({
        getRequest: () => ({ method: 'PUT', url: '/x' }),
        getResponse: () => res,
      }),
    } as never);
    expect(body).toMatchObject({
      statusCode: 409,
      errorCode: 'chunk_edit_conflict',
      details: {
        yours: 'Fees are 300 rupees.',
        theirs: expect.objectContaining({ text: 'Fees are 250 rupees.' }),
      },
    });
    const words = await book.search(botA, 'rupees');
    expect(words.hits.map((h) => h.text)).toEqual(['Fees are 250 rupees.']);
  });

  it('a deleted passage stops answering and stays for citations', async () => {
    const doc = await insertDoc('Hours', botA, [botA]);
    const id = await insertChunk(doc, 0, 'Closed on Sundays.');
    await book.deleteChunk(botA, 7, id);
    expect(vectorsDeleted).toEqual([id]);
    expect((await book.search(botA, 'Sundays')).hits).toEqual([]);
    const [row] = await ds.query(
      `SELECT state FROM kb_document_chunks WHERE id = $1`,
      [id],
    );
    expect(row.state).toBe('deleted');
  });

  it('LEAK: search never returns another assistant, an unattached or archived source', async () => {
    const mine = await insertDoc('Mine', botA, [botA]);
    const theirs = await insertDoc('Theirs', botB, [botB]);
    const library = await insertDoc('Library', null, []);
    const archived = await insertDoc('Archived', botA, [botA], true);
    const mineId = await insertChunk(
      mine,
      0,
      'helpline number for counselling',
    );
    await insertChunk(theirs, 0, 'helpline number for counselling');
    await insertChunk(library, 0, 'helpline number for counselling');
    await insertChunk(archived, 0, 'helpline number for counselling');
    const result = await book.search(botA, 'helpline counselling');
    expect(result.hits.map((h) => h.id)).toEqual([mineId]);
  });

  it('LEAK: meaning hits outside the scope are dropped even if ally-ai returned them', async () => {
    canSpend = true;
    const theirs = await insertDoc('Theirs', botB, [botB]);
    const foreign = await insertChunk(theirs, 0, 'secret text');
    (
      book as unknown as { aiService: { searchKnowledgeChunks: unknown } }
    ).aiService.searchKnowledgeChunks = async () => ({
      hits: [{ chunk_id: foreign, similarity: 0.9 }],
    });
    await insertDoc('Mine', botA, [botA]);
    const result = await book.search(botA, 'anything');
    expect(result.hits).toEqual([]);
    (
      book as unknown as { aiService: { searchKnowledgeChunks: unknown } }
    ).aiService.searchKnowledgeChunks = async () => ({ hits: [] });
  });

  it('a shared document shows under the owner’s chapter, read-only, and cannot be edited', async () => {
    const [chapter] = await ds.query(
      `INSERT INTO kb_chapters (chatbot_id, title) VALUES ($1, 'Opening hours') RETURNING id`,
      [botB],
    );
    const shared = await insertDoc('B’s page', botB, [botB, botA]);
    const chunk = await insertChunk(
      shared,
      0,
      'Open nine to five.',
      chapter.id,
    );
    const view = await book.chapters(botA);
    expect(view.chapters).toEqual([
      expect.objectContaining({
        id: chapter.id,
        title: 'Opening hours',
        readOnly: true,
        sharedFrom: 'B',
      }),
    ]);
    await expect(
      book.editChunk(botA, 7, chunk, { text: 'Open always.' }),
    ).rejects.toThrow(/not found/);
    const sources = await book.sources(botA);
    expect(sources[0]).toEqual(
      expect.objectContaining({
        shared: true,
        actions: { resync: false, archive: false, remove: true },
      }),
    );
  });

  it('remove detaches a shared source and keeps the owner’s copy', async () => {
    const shared = await insertDoc('B’s page', botB, [botB, botA]);
    await book.remove(botA, 7, shared);
    const rows = await ds.query(
      `SELECT chatbot_id FROM chatbot_documents WHERE document_id = $1`,
      [shared],
    );
    expect(rows.map((r: { chatbot_id: string }) => r.chatbot_id)).toEqual([
      botB,
    ]);
  });

  // ── P8: the copilot's move (K10) and knowledge Undo ──

  const chapter = async (bot: string, title: string) => {
    const [row] = await ds.query(
      `INSERT INTO kb_chapters (chatbot_id, title) VALUES ($1, $2) RETURNING id`,
      [bot, title],
    );
    return row.id as string;
  };

  it('moves a passage to another own chapter: same row, re-embedded, one History entry', async () => {
    const fees = await chapter(botA, 'Fees');
    const hours = await chapter(botA, 'Opening hours');
    const doc = await insertDoc('Guide', botA, [botA]);
    const id = await insertChunk(doc, 0, 'Open nine to five.', fees);
    const moved = await book.moveChunk(botA, 7, id, hours, {
      origin: 'copilot' as never,
    });
    expect(moved.unchanged).toBe(false);
    expect(vectorsDeleted).toEqual([id]);
    expect(indexed).toEqual([[id]]);
    const [row] = await ds.query(
      `SELECT chapter_id, state FROM kb_document_chunks WHERE id = $1`,
      [id],
    );
    expect(row).toEqual({ chapter_id: hours, state: 'live' });
    const [change] = await book.changes(botA);
    expect(change.kind).toBe('chunk_moved');
    expect(change.summary).toBe('Moved a passage to “Opening hours”');
    expect(change.before).toEqual({ chapterId: fees });
    expect(change.subject.operationId).toBe(moved.operationId);
  });

  it('refuses a move to another assistant’s chapter', async () => {
    const theirs = await chapter(botB, 'Theirs');
    const doc = await insertDoc('Guide', botA, [botA]);
    const id = await insertChunk(doc, 0, 'Words.');
    await expect(book.moveChunk(botA, 7, id, theirs)).rejects.toThrow(
      /not found/,
    );
  });

  it('Undo of an add deletes the passage; Undo of a delete brings the same row back', async () => {
    const added = await book.addChunk(botA, 7, { text: 'Parking is free.' });
    const undoAdd = await book.undoOperation(botA, 7, added.operationId);
    expect(undoAdd.undone).toBe(1);
    const [row] = await ds.query(
      `SELECT state FROM kb_document_chunks WHERE id = $1`,
      [added.chunk.id],
    );
    expect(row.state).toBe('deleted');

    const doc = await insertDoc('Hours', botA, [botA]);
    const id = await insertChunk(doc, 0, 'Closed on Sundays.');
    const opId = await book.deleteChunk(botA, 7, id);
    await book.undoOperation(botA, 7, opId);
    const [back] = await ds.query(
      `SELECT state, upload_status FROM kb_document_chunks WHERE id = $1`,
      [id],
    );
    expect(back.state).toBe('live');
    expect((await book.search(botA, 'Sundays')).hits.map((h) => h.id)).toEqual([
      id,
    ]);
  });

  it('Undo of an edit brings the old words back as a new edit; Undo of a move moves it back', async () => {
    const doc = await insertDoc('Fees', botA, [botA]);
    const original = await insertChunk(doc, 0, 'Fees are 200 rupees.');
    const edit = await book.editChunk(botA, 7, original, {
      text: 'Fees are 250 rupees.',
    });
    await book.undoOperation(botA, 7, edit.operationId!);
    expect((await book.search(botA, 'rupees')).hits.map((h) => h.text)).toEqual(
      ['Fees are 200 rupees.'],
    );

    const a = await chapter(botA, 'A');
    const b = await chapter(botA, 'B');
    const id = await insertChunk(doc, 1, 'Moved words.', a);
    const moved = await book.moveChunk(botA, 7, id, b);
    await book.undoOperation(botA, 7, moved.operationId!);
    const [row] = await ds.query(
      `SELECT chapter_id FROM kb_document_chunks WHERE id = $1`,
      [id],
    );
    expect(row.chapter_id).toBe(a);
  });

  it('Undo is refused, and nothing changes, when the passage moved on since', async () => {
    const doc = await insertDoc('Fees', botA, [botA]);
    const original = await insertChunk(doc, 0, 'Fees are 200 rupees.');
    const first = await book.editChunk(botA, 7, original, {
      text: 'Fees are 250 rupees.',
    });
    await book.editChunk(botA, 8, first.chunk.id, {
      text: 'Fees are 300 rupees.',
    });
    await expect(
      book.undoOperation(botA, 7, first.operationId!),
    ).rejects.toMatchObject({ response: { errorCode: 'changed_since' } });
    expect((await book.search(botA, 'rupees')).hits.map((h) => h.text)).toEqual(
      ['Fees are 300 rupees.'],
    );
  });
});
