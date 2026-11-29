import { EventEmitter2 } from '@nestjs/event-emitter';
import { DataSource } from 'typeorm';
import {
  closeTestDataSource,
  describePg,
  openTestDataSource,
  resetTables,
  seedChatbot,
} from '../../../whatsapp/shared-store/test/shared-store.pg';
import { CreateAssistantCopilot1990400000000 } from '../../../database/migrations/1990400000000-CreateAssistantCopilot';
import { CreateKnowledgeBook1990580000000 } from '../../../database/migrations/1990580000000-CreateKnowledgeBook';
import { AssistantChangeEvent } from 'src/assistant-copilot/entity/assistant-change-event.entity';
import { ChangeEventService } from 'src/assistant-copilot/service/change-event.service';
import { ASSISTANT_CHANGE } from 'src/assistant-copilot/type/change-event.type';
import { KbChangeEvent } from '../../entity/kb-change-event.entity';
import { KbChapter } from '../../entity/kb-chapter.entity';
import { KbDocumentChunk } from '../../entity/kb-document-chunk.entity';
import { KbDocument } from '../../entity/kb-document.entity';
import { KbChangeLogService } from '../kb-change-log.service';
import { KbBookService } from '../kb-book.service';

/**
 * Integration of the knowledge book (P2) with the unified change history (P4), on real Postgres
 * with both migrations in their run order: every knowledge mutation lands in
 * `assistant_change_events` with area `knowledge`, its own operation id, and the "Live now" badge,
 * read back through the P4 History the toast and the timeline use.
 */
describePg('Knowledge book in the unified change history (Postgres)', () => {
  let ds: DataSource;
  let book: KbBookService;
  let history: ChangeEventService;
  let bot: string;
  const pending: Promise<void>[] = [];

  const insertDoc = async (title: string, owner: string) => {
    const [d] = await ds.query(
      `INSERT INTO kb_documents (corpus, title, source_type, raw_text, owner_chatbot_id, created_by, status)
       VALUES ('whatsapp_qa', $1, 'paste', 'text', $2, 1, 'indexed') RETURNING id`,
      [title, owner],
    );
    await ds.query(
      `INSERT INTO chatbot_documents (chatbot_id, document_id) VALUES ($1, $2)`,
      [owner, d.id],
    );
    return d.id as string;
  };
  const insertChunk = async (documentId: string, text: string) => {
    const [c] = await ds.query(
      `INSERT INTO kb_document_chunks (document_id, chunk_index, text, chunk_version, upload_status)
       VALUES ($1, 0, $2, 1, 'success') RETURNING id`,
      [documentId, text],
    );
    return c.id as string;
  };
  const settle = async () => {
    await Promise.all(pending.splice(0));
  };

  beforeAll(async () => {
    ds = await openTestDataSource([
      KbDocument,
      KbDocumentChunk,
      KbChapter,
      KbChangeEvent,
      AssistantChangeEvent,
    ]);
    const runner = ds.createQueryRunner();
    // Reverted newest first, then run in the order a fresh database runs them: the copilot
    // tables, then the knowledge book.
    const copilot = new CreateAssistantCopilot1990400000000();
    const knowledgeBook = new CreateKnowledgeBook1990580000000();
    await knowledgeBook.down(runner);
    await copilot.down(runner);
    await copilot.up(runner);
    await knowledgeBook.up(runner);
    await runner.release();

    history = new ChangeEventService(ds);
    const emitter = new EventEmitter2();
    // In the app `@OnEvent` binds this; the spec binds it by hand and waits for it.
    emitter.on(ASSISTANT_CHANGE, (input) => {
      pending.push(history.onChange(input));
    });
    book = new KbBookService(
      ds,
      { deleteKnowledgeChunk: async () => ({ deleted: true }) } as never,
      {
        indexChunkRows: async () => ({ indexed: 0, paused: true }),
      } as never,
      { enqueue: async () => undefined } as never,
      { archiveForChatbot: async () => undefined } as never,
      new KbChangeLogService(ds, emitter),
      { ownerCanSpend: async () => false } as never,
    );
  });
  afterAll(() => closeTestDataSource(ds));

  beforeEach(async () => {
    await ds.query(
      `TRUNCATE assistant_change_events, kb_change_events, kb_document_chunks, kb_chapters,
                chatbot_documents, kb_documents CASCADE`,
    );
    await resetTables(ds);
    bot = await seedChatbot(ds, 'Book');
    await ds.query(`UPDATE chatbots SET knowledge_book = true WHERE id = $1`, [
      bot,
    ]);
  });

  it('records every hand mutation as one knowledge operation each', async () => {
    const added = await book.addChunk(bot, 7, { text: 'Open nine to five.' });
    const doc = await insertDoc('Fees', bot);
    const original = await insertChunk(doc, 'Fees are 200 rupees.');
    await book.editChunk(bot, 7, original, { text: 'Fees are 250 rupees.' });
    await book.deleteChunk(bot, 7, added.chunk.id);
    await book.resync(bot, 7, doc);
    await book.archive(bot, 7, doc);
    const other = await insertDoc('Leaflet', bot);
    await book.remove(bot, 7, other);
    await settle();

    const rows: Array<Record<string, any>> = await ds.query(
      `SELECT area, origin, actor, "userId", field, "operationId", before, after, state
         FROM assistant_change_events WHERE "chatbotId" = $1 ORDER BY at`,
      [bot],
    );
    // The listener is async, so rows written close together can land in either order.
    expect(rows.map((r) => r.field).sort()).toEqual([
      'knowledge.chunk_added',
      'knowledge.chunk_deleted',
      'knowledge.chunk_edited',
      'knowledge.source_archived',
      'knowledge.source_removed',
      'knowledge.source_resynced',
    ]);
    for (const row of rows) {
      expect(row).toEqual(
        expect.objectContaining({
          area: 'knowledge',
          origin: 'form',
          actor: 'person',
          userId: 7,
          state: 'live',
        }),
      );
      expect(row.operationId).toEqual(expect.any(String));
    }
    expect(new Set(rows.map((r) => r.operationId)).size).toBe(rows.length);
    const edit = rows.find((r) => r.field === 'knowledge.chunk_edited')!;
    expect(edit.before).toEqual(
      expect.objectContaining({ text: 'Fees are 200 rupees.' }),
    );
    expect(edit.after).toEqual(
      expect.objectContaining({ text: 'Fees are 250 rupees.' }),
    );

    // The knowledge log and the History share the operation id.
    const log: Array<{ subject: Record<string, any> }> = await ds.query(
      `SELECT subject FROM kb_change_events WHERE chatbot_id = $1`,
      [bot],
    );
    expect(new Set(log.map((l) => l.subject.operationId))).toEqual(
      new Set(rows.map((r) => r.operationId)),
    );
  });

  it('shows knowledge changes in the History as "Live now", undone as a knowledge operation', async () => {
    await book.addChunk(bot, 7, { text: 'Closed on Sundays.' });
    await settle();
    const view = await history.history(bot, { area: 'knowledge' as never });
    expect(view).toHaveLength(1);
    expect(view[0]).toEqual(
      expect.objectContaining({
        area: 'knowledge',
        badge: 'live_now',
        summary: 'Added a passage by hand',
        label: 'Passage',
        // P8: a passage operation is undone from the History by the book service (not as a
        // setting); before P8 the History offered no Undo on knowledge at all.
        action: 'undo',
      }),
    );
  });

  it('a refused mutation records nothing', async () => {
    const off = await seedChatbot(ds, 'Off');
    await expect(
      book.addChunk(off, 7, { text: 'Not switched on.' }),
    ).rejects.toThrow(/not switched on/);
    await settle();
    const [{ n }] = await ds.query(
      `SELECT count(*)::int AS n FROM assistant_change_events`,
    );
    expect(n).toBe(0);
  });
});
