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
import { CreateKbBookRegroups1990900000000 } from '../../../database/migrations/1990900000000-CreateKbBookRegroups';
import { KbBookMigration } from '../../entity/kb-book-migration.entity';
import { KbBookRegroup } from '../../entity/kb-book-regroup.entity';
import { KbChangeEvent } from '../../entity/kb-change-event.entity';
import { KbChapter } from '../../entity/kb-chapter.entity';
import { KbDocumentChunk } from '../../entity/kb-document-chunk.entity';
import { KbDocument } from '../../entity/kb-document.entity';
import { KbChangeLogService } from '../kb-change-log.service';
import { KbBookPurgeService } from '../kb-book-purge.service';
import {
  KbBookRegroupService,
  LIVE_REGROUP_FLAG,
} from '../kb-book-regroup.service';

/**
 * A live regroup (P9, X8) on real Postgres, with staging and ally-ai faked: the staged map stays
 * invisible and the live set untouched until the switch, edits are locked meanwhile, the review
 * counts answers that change, the switch is one History entry with an operation id, Undo brings
 * the old map back, "Keep the old version" deletes the staged set, hand passages move to their new
 * chapters, and the purge removes only retired versions outside the window.
 *
 * Runs only with CHATBOT_STORE_TEST_DB (see shared-store.pg.ts).
 */
describePg('Knowledge book live regroup (Postgres)', () => {
  let ds: DataSource;
  let service: KbBookRegroupService;
  let purge: KbBookPurgeService;
  let bot: string;
  let stateCalls: Array<
    [string, string, number | undefined, number | undefined]
  >;
  let deletedVectors: string[];
  let retiredDeletes: string[];
  let searches: Array<{ state: string; ids: string[] }>;
  let failOn: Set<string>;

  const insertDoc = async (
    title: string,
    owner: string,
    over: Record<string, unknown> = {},
  ) => {
    const o = {
      status: 'indexed',
      source_type: 'paste',
      tags: [] as string[],
      ...over,
    };
    const [d] = await ds.query(
      `INSERT INTO kb_documents (corpus, title, source_type, raw_text, owner_chatbot_id, created_by,
                                 status, chunk_version, chunk_count, indexed_chunk_count, tags)
       VALUES ('whatsapp_qa', $1, $2, $3, $4, 1, $5, 1, 2, 2, $6) RETURNING id`,
      [
        title,
        o.source_type,
        `${title}\nWe listen to you.`,
        owner,
        o.status,
        o.tags,
      ],
    );
    await ds.query(
      `INSERT INTO chatbot_documents (chatbot_id, document_id) VALUES ($1, $2)`,
      [owner, d.id],
    );
    const [chapter] = await ds.query(
      `INSERT INTO kb_chapters (chatbot_id, title) VALUES ($1, $2) RETURNING id`,
      [owner, `Old ${title}`],
    );
    for (const i of [0, 1]) {
      await ds.query(
        `INSERT INTO kb_document_chunks (document_id, chunk_index, text, text_hash, chunk_version,
                                         upload_status, token_count, chapter_id)
         VALUES ($1, $2, $3, $4, 1, 'success', 30, $5)`,
        [d.id, i, `${title} passage ${i}`, `${title}-${i}`, chapter.id],
      );
    }
    return { id: d.id as string, chapterId: chapter.id as string };
  };

  /** Stands in for stageBookVersion: the next version, filed under a staged chapter. */
  const fakeIngest = {
    stageBookVersion: async (
      documentId: string,
      chatbotId: string,
      resume: number | null,
      options: { mapState?: string; payer?: unknown },
    ) => {
      if (failOn.has(documentId)) throw new Error('model down');
      expect(options.mapState).toBe('staged');
      const [{ v }] = await ds.query(
        `SELECT max(chunk_version)::int + 1 AS v FROM kb_document_chunks WHERE document_id = $1`,
        [documentId],
      );
      const version = resume ?? v;
      let [chapter] = await ds.query(
        `SELECT id FROM kb_chapters WHERE chatbot_id = $1 AND state = 'staged' AND title = 'New'`,
        [chatbotId],
      );
      if (!chapter) {
        [chapter] = await ds.query(
          `INSERT INTO kb_chapters (chatbot_id, title, state) VALUES ($1, 'New', 'staged') RETURNING id`,
          [chatbotId],
        );
      }
      const old = await ds.query(
        `SELECT chunk_index, text, text_hash FROM kb_document_chunks
          WHERE document_id = $1 AND chunk_version = 1 ORDER BY chunk_index`,
        [documentId],
      );
      for (const r of old) {
        await ds.query(
          `INSERT INTO kb_document_chunks (document_id, chunk_index, text, text_hash, chunk_version,
                                           upload_status, chapter_id)
           VALUES ($1, $2, $3, $4, $5, 'success', $6)`,
          [documentId, r.chunk_index, r.text, r.text_hash, version, chapter.id],
        );
      }
      return {
        version,
        chunks: old.length,
        live: old.length,
        indexed: old.length,
        summary: null,
      };
    },
    stageRows: async (_doc: string, ids: string[]) => {
      await ds.query(
        `UPDATE kb_document_chunks SET upload_status = 'success' WHERE id = ANY($1::uuid[])`,
        [ids],
      );
      return ids.length;
    },
  };

  /** Search: live finds version 1 rows, staged finds the staged version's rows. */
  const fakeAi = {
    searchKnowledgeChunks: async (req: {
      query: string;
      document_ids: string[];
      state?: string;
    }) => {
      const state = req.state ?? 'live';
      searches.push({ state, ids: req.document_ids });
      const rows = await ds.query(
        `SELECT c.id, c.document_id, c.text, d.title, ch.title AS chapter
           FROM kb_document_chunks c JOIN kb_documents d ON d.id = c.document_id
           LEFT JOIN kb_chapters ch ON ch.id = c.chapter_id
          WHERE c.document_id = ANY($1::uuid[]) AND c.state = 'live'
            AND ${state === 'live' ? 'c.chunk_version = d.chunk_version' : 'c.chunk_version > d.chunk_version'}
          ORDER BY c.chunk_index, c.text_hash`,
        [req.document_ids],
      );
      // "passage 1" questions score lower after the regroup: an answer that changes.
      return {
        hits: rows.map((r: any, i: number) => ({
          chunk_id: r.id,
          document_id: r.document_id,
          document_title: r.title,
          chapter_id: '',
          chapter_title: r.chapter ?? '',
          chunk_index: i,
          text: r.text,
          section_path: '',
          similarity:
            state === 'staged' && /passage 1/.test(req.query) ? 0.2 : 0.6,
        })),
      };
    },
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
      deletedVectors.push(id);
      return { chunk_id: id, deleted: true };
    },
    deleteRetiredKnowledgeChunks: async (id: string) => {
      retiredDeletes.push(id);
      return { document_id: id, deleted: 2 };
    },
  };

  beforeAll(async () => {
    ds = await openTestDataSource([
      KbDocument,
      KbDocumentChunk,
      KbChapter,
      KbChangeEvent,
      KbBookMigration,
      KbBookRegroup,
    ]);
    const runner = ds.createQueryRunner();
    await new CreateKnowledgeBook1990580000000().up(runner);
    await new CreateKbBookMigrations1990750000000().up(runner);
    const migration = new CreateKbBookRegroups1990900000000();
    await migration.up(runner);
    await migration.up(runner); // idempotent
    await runner.release();
    service = new KbBookRegroupService(
      ds,
      fakeIngest as never,
      fakeAi as never,
      new KbChangeLogService(ds),
    );
    purge = new KbBookPurgeService(ds, fakeAi as never);
  });
  afterAll(() => closeTestDataSource(ds));

  beforeEach(async () => {
    await ds.query(
      `TRUNCATE kb_book_regroups, kb_book_migrations, kb_change_events, kb_document_chunks,
                kb_chapters, chatbot_documents, kb_documents CASCADE`,
    );
    await resetTables(ds);
    stateCalls = [];
    deletedVectors = [];
    retiredDeletes = [];
    searches = [];
    failOn = new Set();
    bot = await seedChatbot(ds, 'Live helpline');
    await ds.query(`UPDATE chatbots SET knowledge_book = true WHERE id = $1`, [
      bot,
    ]);
    process.env[LIVE_REGROUP_FLAG] = 'on';
  });
  afterEach(() => {
    delete process.env[LIVE_REGROUP_FLAG];
  });

  /** Start and wait for the background run to settle. */
  const run = async (): Promise<string> => {
    await service.start(bot, 7);
    for (let i = 0; i < 100; i += 1) {
      const s = await service.status(bot);
      if (s && !['queued', 'staging', 'comparing'].includes(s.state)) {
        return s.state;
      }
      await new Promise((r) => setTimeout(r, 30));
    }
    throw new Error(
      `never settled: ${JSON.stringify(await service.status(bot))}`,
    );
  };

  const liveChapters = async () =>
    (
      await ds.query(
        `SELECT title FROM kb_chapters WHERE chatbot_id = $1 AND state = 'live' ORDER BY title`,
        [bot],
      )
    ).map((r: any) => r.title);

  it('is off for a live assistant until the flag is on, and estimates first', async () => {
    await insertDoc('Hours', bot);
    delete process.env[LIVE_REGROUP_FLAG];
    const off = await service.estimate(bot);
    expect(off.live).toBe(true);
    expect(off.available).toBe(false);
    await expect(service.start(bot, 7)).rejects.toThrow(/not available yet/);

    process.env[LIVE_REGROUP_FLAG] = 'on';
    const on = await service.estimate(bot);
    expect(on.available).toBe(true);
    expect(on.estimate.sources).toBe(1);
    expect(on.estimate.passages).toBe(1); // the fresh cut: heading with its text
    expect(on.estimate.chaptersNow).toBe(1);
    expect(on.estimate.questions).toBe(2);
    expect(on.estimate.costUsd).toBeGreaterThan(0);
    expect(on.estimate.minutes).toBeGreaterThanOrEqual(1);
  });

  it('stages beside the live set, locks edits, reviews, and changes nothing until the switch', async () => {
    const a = await insertDoc('Hours', bot);
    const b = await insertDoc('Fees', bot);
    expect(await run()).toBe('ready');

    // Nothing customers see moved: no Weaviate state call, rows and map as they were.
    expect(stateCalls).toHaveLength(0);
    expect(await liveChapters()).toEqual(['Old Fees', 'Old Hours']);
    const docs = await ds.query(
      `SELECT chunk_version FROM kb_documents WHERE id = ANY($1::uuid[])`,
      [[a.id, b.id]],
    );
    expect(docs.every((d: any) => d.chunk_version === 1)).toBe(true);

    // The lock.
    await expect(service.assertUnlocked(bot)).rejects.toMatchObject({
      response: { errorCode: 'book_regrouping' },
    });
    await expect(service.start(bot, 7)).rejects.toThrow(/already under way/);

    // The review: staged searched in scope, the "passage 1" probes now decline.
    expect(searches.some((s) => s.state === 'staged')).toBe(true);
    const status = await service.status(bot);
    expect(status!.review!.questions).toBe(4);
    expect(status!.review!.differ).toBe(2);
    expect(status!.review!.declinesAfter).toBe(2);
    expect(status!.review!.examples.length).toBe(2);
    expect(status!.review!.chaptersAfter).toBe(1);
  });

  it('switches with one History entry and Undo brings the old map back', async () => {
    const a = await insertDoc('Hours', bot);
    expect(await run()).toBe('ready');
    await service.apply(bot, 9);

    expect(stateCalls).toEqual([
      [a.id, 'retired', undefined, 2],
      [a.id, 'live', 2, undefined],
    ]);
    expect(await liveChapters()).toEqual(['New']);
    const [doc] = await ds.query(
      `SELECT chunk_version, chunk_count FROM kb_documents WHERE id = $1`,
      [a.id],
    );
    expect(doc).toMatchObject({ chunk_version: 2, chunk_count: 2 });
    const events = await ds.query(
      `SELECT kind, user_id, subject FROM kb_change_events WHERE chatbot_id = $1`,
      [bot],
    );
    expect(events).toHaveLength(1);
    expect(events[0].kind).toBe('book_regrouped');
    const status = await service.status(bot);
    expect(status!.state).toBe('applied');
    expect(status!.canUndo).toBe(true);
    expect(status!.operationId).toBe(events[0].subject.operationId);
    await expect(service.assertUnlocked(bot)).resolves.toBeUndefined();

    stateCalls.length = 0;
    await service.undo(bot, 9);
    expect(stateCalls).toEqual([
      [a.id, 'retired', 2, undefined],
      [a.id, 'live', 1, undefined],
    ]);
    expect(await liveChapters()).toEqual(['Old Hours']);
    const [back] = await ds.query(
      `SELECT chunk_version FROM kb_documents WHERE id = $1`,
      [a.id],
    );
    expect(back.chunk_version).toBe(1);
    expect((await service.status(bot))!.state).toBe('undone');
  });

  it('undoes from the History entry only the switch it records (P9 seam)', async () => {
    await insertDoc('Hours', bot);
    expect(await run()).toBe('ready');
    await service.apply(bot, 9);
    const { operationId } = (await service.status(bot))!;
    await expect(
      service.undoByOperation(bot, '00000000-0000-4000-8000-000000000000', 9),
    ).rejects.toMatchObject({ status: 404 });

    const undone = await service.undoByOperation(bot, operationId!, 9);
    expect(await liveChapters()).toEqual(['Old Hours']);
    const [row] = await ds.query(
      `SELECT subject FROM kb_change_events WHERE chatbot_id = $1 AND kind = 'book_regroup_undone'`,
      [bot],
    );
    // The undo's History entry names the switch it undid, so the History marks that one undone.
    expect(row.subject).toMatchObject({
      undoes: operationId,
      operationId: undone.operationId,
    });
    await expect(
      service.undoByOperation(bot, operationId!, 9),
    ).rejects.toMatchObject({ response: { errorCode: 'already_undone' } });
  });

  it('refuses Undo after people changed the knowledge since the switch', async () => {
    await insertDoc('Hours', bot);
    expect(await run()).toBe('ready');
    await service.apply(bot, 9);
    await new KbChangeLogService(ds).record({
      chatbotId: bot,
      userId: 9,
      kind: 'chunk_edited',
      summary: 'Edited a passage',
    });
    await expect(service.undo(bot, 9)).rejects.toMatchObject({
      response: { errorCode: 'changed_since' },
    });
  });

  it('refuses the switch when the knowledge changed while it was staged', async () => {
    await insertDoc('Hours', bot);
    expect(await run()).toBe('ready');
    await insertDoc('Added later', bot);
    await expect(service.apply(bot, 9)).rejects.toMatchObject({
      response: { errorCode: 'regroup_out_of_date' },
    });
    expect(stateCalls).toHaveLength(0);
  });

  it('"Keep the old version" deletes the staged set and frees the lock', async () => {
    const a = await insertDoc('Hours', bot);
    expect(await run()).toBe('ready');
    await service.discard(bot, 9);
    const [{ n }] = await ds.query(
      `SELECT count(*)::int AS n FROM kb_document_chunks WHERE document_id = $1 AND chunk_version = 2`,
      [a.id],
    );
    expect(n).toBe(0);
    expect(deletedVectors).toHaveLength(2);
    const [{ staged }] = await ds.query(
      `SELECT count(*)::int AS staged FROM kb_chapters WHERE state = 'staged'`,
    );
    expect(staged).toBe(0);
    expect(stateCalls).toHaveLength(0);
    await expect(service.assertUnlocked(bot)).resolves.toBeUndefined();
  });

  it('a failed source changes nothing; a retry stages only what is missing', async () => {
    const a = await insertDoc('Hours', bot);
    const b = await insertDoc('Fees', bot);
    failOn.add(b.id);
    expect(await run()).toBe('failed');
    expect(stateCalls).toHaveLength(0);
    const failed = await service.status(bot);
    expect(failed!.error).toMatch(/1 of 2 source/);
    failOn.clear();
    await service.retry(bot);
    for (let i = 0; i < 100; i += 1) {
      if ((await service.status(bot))!.state === 'ready') break;
      await new Promise((r) => setTimeout(r, 30));
    }
    expect((await service.status(bot))!.state).toBe('ready');
    const [{ n }] = await ds.query(
      `SELECT count(*)::int AS n FROM kb_document_chunks WHERE document_id = $1 AND chunk_version = 2`,
      [a.id],
    );
    expect(n).toBe(2); // not staged twice
  });

  it('moves hand passages to the chapter their neighbours moved to, as a staged copy', async () => {
    const a = await insertDoc('Hours', bot);
    const [manual] = await ds.query(
      `INSERT INTO kb_documents (corpus, title, source_type, raw_text, owner_chatbot_id, status,
                                 chunk_version, tags, created_by)
       VALUES ('whatsapp_qa', 'Typed by hand', 'manual', '', $1, 'indexed', 1, '{typed-by-hand}', 1)
       RETURNING id`,
      [bot],
    );
    await ds.query(
      `INSERT INTO chatbot_documents (chatbot_id, document_id) VALUES ($1, $2)`,
      [bot, manual.id],
    );
    const [hand] = await ds.query(
      `INSERT INTO kb_document_chunks (document_id, chunk_index, text, text_hash, chunk_version,
                                       upload_status, chapter_id, origin)
       VALUES ($1, 0, 'Open late on Fridays', 'h-0', 1, 'success', $2, 'author') RETURNING id`,
      [manual.id, a.chapterId],
    );
    expect(await run()).toBe('ready');
    const [copy] = await ds.query(
      `SELECT c.id, c.upload_status, ch.title, ch.state FROM kb_document_chunks c
         JOIN kb_chapters ch ON ch.id = c.chapter_id
        WHERE c.document_id = $1 AND c.chunk_version = 2`,
      [manual.id],
    );
    expect(copy).toMatchObject({
      upload_status: 'success',
      title: 'New',
      state: 'staged',
    });
    expect(copy.id).not.toBe(hand.id);
    await service.apply(bot, 9);
    const [m] = await ds.query(
      `SELECT chunk_version FROM kb_documents WHERE id = $1`,
      [manual.id],
    );
    expect(m.chunk_version).toBe(2);
  });

  it('purges only retired versions outside every window, and a dry run writes nothing', async () => {
    const a = await insertDoc('Hours', bot);
    expect(await run()).toBe('ready');
    await service.apply(bot, 9);

    // Inside the Undo window: protected.
    let dry = await purge.run({ dryRun: true });
    expect(dry.documents).toBe(0);
    expect(dry.protectedDocuments).toBe(1);

    // Eight days later.
    await ds.query(
      `UPDATE kb_book_regroups SET applied_at = now() - interval '8 days'`,
    );
    await ds.query(
      `UPDATE kb_documents SET "updatedAt" = now() - interval '8 days'`,
    );
    await ds.query(
      `UPDATE kb_chapters SET "updatedAt" = now() - interval '8 days' WHERE state = 'archived'`,
    );
    dry = await purge.run({ dryRun: true });
    expect(dry).toMatchObject({ documents: 1, rows: 2, vectors: 2 });
    const [{ before }] = await ds.query(
      `SELECT count(*)::int AS before FROM kb_document_chunks`,
    );
    expect(before).toBe(4);

    const out = await purge.run({ dryRun: false });
    expect(out).toMatchObject({ documents: 1, rows: 2, vectors: 2 });
    expect(retiredDeletes).toEqual([a.id]);
    const left = await ds.query(
      `SELECT chunk_version FROM kb_document_chunks WHERE document_id = $1`,
      [a.id],
    );
    expect(left.every((r: any) => r.chunk_version === 2)).toBe(true);
    // The old chapter has no row left: it goes too.
    expect(out.chapters).toBe(1);

    // Idempotent.
    const again = await purge.run({ dryRun: false });
    expect(again).toMatchObject({ documents: 0, rows: 0, chapters: 0 });
    // Undo is closed now.
    expect((await service.status(bot))!.canUndo).toBe(false);
  });

  it('never purges a regroup in flight (its staged version)', async () => {
    await insertDoc('Hours', bot);
    expect(await run()).toBe('ready');
    await ds.query(
      `UPDATE kb_documents SET "updatedAt" = now() - interval '30 days'`,
    );
    const dry = await purge.run({ dryRun: true });
    expect(dry.documents).toBe(0);
    expect(dry.protectedDocuments).toBe(1);
  });
});
