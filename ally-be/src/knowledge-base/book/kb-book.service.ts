import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';
import { AiService } from 'src/ai/service/ai.service';
import { LimitsService } from 'src/billing/service/limits.service';
import { usageContext } from 'src/billing/context/usage-context';
import { UsageChannel, UsageKind } from 'src/billing/enum/billing.enum';
import { LoggerService } from 'src/logger/logger.service';
import { encode } from 'gpt-tokenizer';
import { randomUUID } from 'crypto';
import { KbChapter } from '../entity/kb-chapter.entity';
import { KbDocumentChunk } from '../entity/kb-document-chunk.entity';
import { KbDocument } from '../entity/kb-document.entity';
import {
  KbChunkOrigin,
  KbChunkState,
  KbChunkUploadStatus,
  KbCorpus,
  KbDocumentSourceType,
  KbDocumentStatus,
} from '../enum/knowledge-base.enum';
import { KbIngestProducer } from '../producer/kb-ingest.producer';
import { KbIngestService } from '../service/kb-ingest.service';
import { KnowledgeBaseService } from '../service/knowledge-base.service';
import { KbChangeLogService } from './kb-change-log.service';
import { passageFacts } from '../util/passage-facts';
import { KbBookRegroupService } from './kb-book-regroup.service';
import { ChangeOrigin } from 'src/assistant-copilot/enum/assistant-copilot.enum';
import {
  isWaitingPassages,
  notWaitingPassages,
  WAITING_PASSAGES_TAG,
} from './waiting-passages';

/**
 * Who asked for a knowledge change, for its History line (P8): the knowledge screen by default,
 * or the copilot (K10). An Undo passes the History row it reverses, and its own summary.
 */
export interface BookChangeOptions {
  origin?: ChangeOrigin.FORM | ChangeOrigin.COPILOT;
  operationId?: string;
  undoes?: string | null;
  summary?: string;
  copilotMessageId?: string | null;
}

/** What the retrieval tester (K8) reads: the answering path's meaning search, scored. */
export interface SemanticHit {
  chunkId: string;
  chapterId: string | null;
  chapterTitle: string | null;
  documentId: string;
  documentTitle: string;
  text: string;
  similarity: number;
  tokenCount: number;
}

/** RX1 B2: the passages one add made: its facts (`chunkIds`) or its one passage (`chunkId`). */
export function addedIds(subject: Record<string, unknown>): string[] {
  const ids = Array.isArray(subject.chunkIds)
    ? subject.chunkIds.filter((id): id is string => typeof id === 'string')
    : [];
  return ids.length ? ids : [String(subject.chunkId ?? '')];
}

/** The tag of an assistant's "typed by hand" source (D2). */
export const TYPED_BY_HAND_TAG = 'typed-by-hand';
/** A hand-typed chunk's longest text, about the chunker's 400 tokens. */
export const HAND_CHUNK_MAX_CHARS = 4000;
/** Results per search. */
const SEARCH_LIMIT = 20;

export interface BookChunkView {
  id: string;
  documentId: string;
  /** The source shown: an edit is shown as the document it came from. */
  sourceDocumentId: string;
  chapterId: string | null;
  chunkIndex: number;
  text: string;
  origin: KbChunkOrigin;
  /** indexed, waiting (for credits or the queue), failed. */
  indexing: 'indexed' | 'waiting' | 'failed';
  editedBy: number | null;
  updatedAt: Date;
}

export interface SearchHit extends BookChunkView {
  chapterTitle: string | null;
  documentTitle: string;
  matchedBy: Array<'words' | 'meaning'>;
  similarity: number | null;
}

/**
 * The knowledge book of one assistant (plan phase P2, stories G3, K1–K7, K12): its chapters,
 * hand-typed chunks and edits, search and the Sources list. Everything is behind the
 * per-assistant `knowledge_book` flag; the controller checks roles, this service checks the flag
 * and that every document and chunk it touches belongs to the assistant.
 *
 * SCOPE is the assistant's documents: its own and those attached through `chatbot_documents`,
 * never archived, and never its waiting source (passages waiting for Apply, `waiting-passages.ts`).
 * That is the same set the answering path sends to ally-ai as `document_ids`.
 * A document the assistant does not own is SHARED: it shows read-only, under the owner's
 * chapter titles, and nothing here edits it.
 */
@Injectable()
export class KbBookService {
  private readonly logger = LoggerService.getInstance(KbBookService.name);

  constructor(
    private readonly dataSource: DataSource,
    private readonly aiService: AiService,
    private readonly ingest: KbIngestService,
    private readonly producer: KbIngestProducer,
    private readonly knowledge: KnowledgeBaseService,
    private readonly changeLog: KbChangeLogService,
    @Optional() private readonly limits?: LimitsService,
    // P9: the per-assistant regroup lock. Optional so specs build without it.
    @Optional() private readonly regroup?: KbBookRegroupService,
  ) {}

  // ── Flag and scope ──

  /** 404 unless the assistant exists and has the knowledge book on. */
  async assertBook(chatbotId: string): Promise<{ createdBy: number | null }> {
    const [row] = (await this.dataSource.query(
      `SELECT knowledge_book, created_by FROM chatbots WHERE id = $1 AND archived_at IS NULL`,
      [chatbotId],
    )) as Array<{ knowledge_book: boolean; created_by: number | null }>;
    if (!row?.knowledge_book) {
      // COPY: needs approval
      throw new NotFoundException(
        'The knowledge book is not switched on for this good bot.',
      );
    }
    return { createdBy: row.created_by };
  }

  /**
   * 409 `book_regrouping` while a reorganise is in flight (P9): a change to the book then would be
   * lost at the switch. Every write below checks it, so the copilot's knowledge tools, a confirmed
   * copilot card and an Undo from the History refuse exactly as the book's own routes do.
   */
  async assertUnlocked(chatbotId: string): Promise<void> {
    await this.regroup?.assertUnlocked(chatbotId);
  }

  /** The book is on and not locked by a reorganise: what every write asks first. */
  private async assertWritable(
    chatbotId: string,
  ): Promise<{ createdBy: number | null }> {
    const book = await this.assertBook(chatbotId);
    await this.assertUnlocked(chatbotId);
    return book;
  }

  /** The assistant's documents (own and attached), not archived, with whether each is shared. */
  async scope(
    chatbotId: string,
    manager: EntityManager = this.dataSource.manager,
  ): Promise<Array<{ id: string; shared: boolean }>> {
    const rows: Array<{ id: string; owner_chatbot_id: string | null }> =
      await manager.query(
        `SELECT d.id, d.owner_chatbot_id FROM kb_documents d
        WHERE d.archived_at IS NULL AND d.corpus = $2 AND ${notWaitingPassages('d')}
          AND (d.owner_chatbot_id = $1
               OR d.id IN (SELECT document_id FROM chatbot_documents WHERE chatbot_id = $1))`,
        [chatbotId, KbCorpus.WHATSAPP_QA],
      );
    return rows.map((r) => ({
      id: r.id,
      shared: r.owner_chatbot_id !== chatbotId,
    }));
  }

  // ── Chapters (G3, K1) ──

  /**
   * The book's chapters with counts and indexing state. Own chapters first, in order; then
   * chapters shared from documents another assistant owns, read-only with the owner's title.
   */
  async chapters(chatbotId: string) {
    await this.assertBook(chatbotId);
    const docs = await this.scope(chatbotId);
    const ids = docs.map((d) => d.id);
    const counts: Array<{
      chapter_id: string | null;
      total: string;
      indexed: string;
      waiting: string;
    }> = ids.length
      ? await this.dataSource.query(
          `SELECT c.chapter_id,
                  count(*) AS total,
                  count(*) FILTER (WHERE c.upload_status = 'success') AS indexed,
                  count(*) FILTER (WHERE c.upload_status IN ('pending', 'paused')) AS waiting
             FROM kb_document_chunks c JOIN kb_documents d ON d.id = c.document_id
            WHERE c.document_id = ANY($1::uuid[]) AND c.state = 'live'
              AND c.chunk_version = d.chunk_version
            GROUP BY c.chapter_id`,
          [ids],
        )
      : [];
    const byChapter = new Map(counts.map((c) => [c.chapter_id, c]));
    const own = await this.dataSource.getRepository(KbChapter).find({
      where: { chatbotId, state: 'live' },
      order: { position: 'ASC' },
    });
    const sharedDocIds = docs.filter((d) => d.shared).map((d) => d.id);
    const shared: Array<KbChapter & { owner_name: string | null }> =
      sharedDocIds.length
        ? await this.dataSource.query(
            `SELECT DISTINCT ch.id, ch.title, ch.description, ch.language, ch.position,
                  ch.chatbot_id AS "chatbotId", b.name AS owner_name
             FROM kb_chapters ch
             JOIN kb_document_chunks c ON c.chapter_id = ch.id AND c.state = 'live'
             LEFT JOIN chatbots b ON b.id = ch.chatbot_id
            WHERE c.document_id = ANY($1::uuid[])
              AND ch.chatbot_id IS DISTINCT FROM $2::uuid AND ch.state = 'live'`,
            [sharedDocIds, chatbotId],
          )
        : [];
    const view = (
      c: KbChapter,
      readOnly: boolean,
      sharedFrom: string | null,
    ) => {
      const n = byChapter.get(c.id);
      return {
        id: c.id,
        title: c.title,
        description: c.description,
        language: c.language ?? null,
        readOnly,
        sharedFrom,
        chunks: Number(n?.total ?? 0),
        indexed: Number(n?.indexed ?? 0),
        waiting: Number(n?.waiting ?? 0),
      };
    };
    const unfiled = byChapter.get(null);
    return {
      chapters: [
        ...own.map((c) => view(c, false, null)),
        ...shared.map((c) => view(c, true, c.owner_name ?? null)),
      ],
      // Chunks of documents read before the flag was on, or whose chaptering failed.
      unfiled: Number(unfiled?.total ?? 0),
    };
  }

  /** The chunks of one chapter (own or shared), in reading order. */
  async chapterChunks(
    chatbotId: string,
    chapterId: string,
  ): Promise<BookChunkView[]> {
    await this.assertBook(chatbotId);
    const ids = (await this.scope(chatbotId)).map((d) => d.id);
    if (!ids.length) return [];
    const rows = await this.dataSource.query(
      `SELECT c.* FROM kb_document_chunks c JOIN kb_documents d ON d.id = c.document_id
        WHERE c.chapter_id = $1 AND c.document_id = ANY($2::uuid[]) AND c.state = 'live'
          AND c.chunk_version = d.chunk_version
        ORDER BY c.document_id, c.chunk_index`,
      [chapterId, ids],
    );
    return rows.map((r: Record<string, any>) => this.rowView(r));
  }

  // ── Hand chunks and edits (K5, K6, D2) ──

  /**
   * Add a chunk typed by hand. It lives in the assistant's "typed by hand" source, which
   * re-chunking never touches, and is indexed now, or kept waiting for credits (X3).
   */
  async addChunk(
    chatbotId: string,
    userId: number,
    input: { text: string; chapterId?: string | null; byFact?: boolean },
    options: BookChangeOptions = {},
  ) {
    const { createdBy } = await this.assertWritable(chatbotId);
    const text = this.cleanText(input.text);
    const chapterId = await this.ownChapterOrNull(chatbotId, input.chapterId);
    const chunks = await this.dataSource.transaction(async (manager) => {
      const manual = await this.typedByHand(chatbotId, userId, manager);
      return this.insertHandChunks(
        manager,
        manual,
        userId,
        text,
        chapterId,
        input.byFact,
      );
    });
    const [chunk] = chunks;
    const chunkIds = chunks.map((c) => c.id);
    const outcome = await this.indexNow(
      chatbotId,
      chunkIds,
      createdBy ?? userId,
    );
    const operationId = await this.changeLog.record({
      chatbotId,
      userId,
      kind: 'chunk_added',
      summary:
        options.summary ??
        (options.origin === ChangeOrigin.COPILOT
          ? 'Added a passage'
          : 'Added a passage by hand'),
      subject: { chunkId: chunk.id, ...this.factIds(chunkIds), chapterId },
      after: { text },
      ...this.logOptions(options),
    });
    return {
      chunk: { ...this.entityView(chunk), indexing: outcome },
      chunkIds,
      waitingForCredits: outcome === 'waiting',
      operationId,
    };
  }

  // ── Passages waiting for Apply (Good Bots phase 2, `waiting-passages.ts`) ──

  /**
   * The copilot adds a passage to a LIVE assistant: it waits for Apply. It goes into the
   * assistant's waiting source (never attached, so people never get it) and is indexed there, so
   * "Your version" in the test pane can answer from it once the caller puts that source on the
   * working copy's pending list (`documentId`). Its History row is recorded as waiting.
   */
  async addWaitingChunk(
    chatbotId: string,
    userId: number,
    input: { text: string; chapterId?: string | null; byFact?: boolean },
    options: BookChangeOptions = {},
  ) {
    const { createdBy } = await this.assertWritable(chatbotId);
    const text = this.cleanText(input.text);
    const chapterId = await this.ownChapterOrNull(chatbotId, input.chapterId);
    const { chunks, documentId } = await this.dataSource.transaction(
      async (manager) => {
        const waiting = await this.waitingSource(chatbotId, userId, manager);
        return {
          chunks: await this.insertHandChunks(
            manager,
            waiting,
            userId,
            text,
            chapterId,
            input.byFact,
          ),
          documentId: waiting.id,
        };
      },
    );
    const [chunk] = chunks;
    const chunkIds = chunks.map((c) => c.id);
    const outcome = await this.indexNow(
      chatbotId,
      chunkIds,
      createdBy ?? userId,
    );
    const operationId = await this.changeLog.record({
      chatbotId,
      userId,
      kind: 'chunk_added',
      // COPY: needs approval. The History says ", now live" once applied (`summaryNow`).
      summary: options.summary ?? 'Added a passage, waiting to go live',
      subject: { chunkId: chunk.id, ...this.factIds(chunkIds), chapterId },
      after: { text },
      waiting: true,
      ...this.logOptions(options),
    });
    return {
      chunk: { ...this.entityView(chunk), indexing: outcome },
      chunkIds,
      documentId,
      waitingForCredits: outcome === 'waiting',
      operationId,
    };
  }

  /** The assistant's waiting source and how many passages wait in it (none: null, 0). */
  async waitingPassages(
    chatbotId: string,
  ): Promise<{ documentId: string | null; count: number }> {
    const [row] = (await this.dataSource.query(
      `SELECT d.id,
              (SELECT count(*)::int FROM kb_document_chunks c
                WHERE c.document_id = d.id AND c.state = 'live') AS n
         FROM kb_documents d
        WHERE d.owner_chatbot_id = $1 AND d.archived_at IS NULL AND ${isWaitingPassages('d')}
        ORDER BY d."createdAt" LIMIT 1`,
      [chatbotId],
    )) as Array<{ id: string; n: number }>;
    return { documentId: row?.id ?? null, count: Number(row?.n ?? 0) };
  }

  /**
   * Apply: the waiting passages go live. Each moves, under its own id, into the assistant's
   * "typed by hand" source (where it would have gone before go-live) and is indexed there, so its
   * History row still undoes it and past test citations still resolve. Refused while a reorganise
   * is in flight (P9), which would lose it at the switch. Returns the passages moved.
   */
  async publishWaiting(
    chatbotId: string,
  ): Promise<{ chunkIds: string[]; indexing: BookChunkView['indexing'] }> {
    await this.assertUnlocked(chatbotId);
    const [bot] = (await this.dataSource.query(
      `SELECT created_by FROM chatbots WHERE id = $1`,
      [chatbotId],
    )) as Array<{ created_by: number | null }>;
    const moved = await this.dataSource.transaction(async (manager) => {
      // The add's lock: a passage added meanwhile moves now or waits for the next Apply.
      await manager.query(`SELECT pg_advisory_xact_lock(hashtext($1))`, [
        `kb-waiting-passages:${chatbotId}`,
      ]);
      const [waiting] = (await manager.query(
        `SELECT d.id, d.created_by FROM kb_documents d
          WHERE d.owner_chatbot_id = $1 AND d.archived_at IS NULL AND ${isWaitingPassages('d')}
            AND EXISTS (SELECT 1 FROM kb_document_chunks c
                         WHERE c.document_id = d.id AND c.state = 'live')
          ORDER BY d."createdAt" LIMIT 1`,
        [chatbotId],
      )) as Array<{ id: string; created_by: number }>;
      if (!waiting) return [] as string[];
      const manual = await this.typedByHand(
        chatbotId,
        bot?.created_by ?? waiting.created_by,
        manager,
      );
      const result = await manager.query(
        `WITH top AS (
           SELECT COALESCE(max(chunk_index), -1) AS i FROM kb_document_chunks
            WHERE document_id = $2 AND chunk_version = $3),
         moving AS (
           SELECT id, row_number() OVER (ORDER BY chunk_index, id) AS n
             FROM kb_document_chunks WHERE document_id = $1 AND state = 'live')
         UPDATE kb_document_chunks c
            SET document_id = $2, chunk_version = $3, chunk_index = top.i + moving.n,
                upload_status = $4, upload_error = NULL, "updatedAt" = now()
           FROM moving, top
          WHERE c.id = moving.id
         RETURNING c.id`,
        [
          waiting.id,
          manual.id,
          manual.chunkVersion,
          KbChunkUploadStatus.PENDING,
        ],
      );
      const rows = (
        Array.isArray(result) && Array.isArray(result[0]) ? result[0] : result
      ) as Array<{ id: string }>;
      return rows.map((r) => r.id);
    });
    if (!moved.length) return { chunkIds: [], indexing: 'indexed' };
    // Their vectors carry the waiting source's id: replace them under the same ids.
    for (const id of moved) await this.deleteVector(id);
    const indexing = await this.indexNow(
      chatbotId,
      moved,
      bot?.created_by ?? null,
    );
    return { chunkIds: moved, indexing };
  }

  /**
   * Discard: a waiting passage never goes live. Its row stays (deleted) for any test citation;
   * its vector goes. Returns its source and how many passages still wait there. No History row
   * here: the caller records the discard.
   */
  async discardWaitingChunk(
    chatbotId: string,
    userId: number,
    chunkId: string,
  ): Promise<{ documentId: string; remaining: number }> {
    const result = await this.dataSource.transaction(async (manager) => {
      await manager.query(`SELECT pg_advisory_xact_lock(hashtext($1))`, [
        `kb-waiting-passages:${chatbotId}`,
      ]);
      const [row] = (await manager.query(
        `SELECT c.id, c.document_id FROM kb_document_chunks c
           JOIN kb_documents d ON d.id = c.document_id
          WHERE c.id = $1 AND d.owner_chatbot_id = $2 AND ${isWaitingPassages('d')}
            AND c.state = 'live'
          FOR UPDATE OF c`,
        [chunkId, chatbotId],
      )) as Array<{ id: string; document_id: string }>;
      if (!row) {
        throw new ConflictException({
          errorCode: 'not_waiting',
          // COPY: needs approval
          message:
            'This passage is no longer waiting to go live. Refresh to see where it is now.',
        });
      }
      await manager.query(
        `UPDATE kb_document_chunks SET state = $2, edited_by = $3, "updatedAt" = now()
          WHERE id = $1`,
        [row.id, KbChunkState.DELETED, userId],
      );
      const [{ n }] = (await manager.query(
        `SELECT count(*)::int AS n FROM kb_document_chunks
          WHERE document_id = $1 AND state = 'live'`,
        [row.document_id],
      )) as Array<{ n: number }>;
      return { documentId: row.document_id, remaining: Number(n) };
    });
    await this.deleteVector(chunkId);
    return result;
  }

  /**
   * Edit a chunk: a NEW row supersedes the old one (D2). The old row stays, so a past citation
   * still resolves to the words that were quoted, and its vector is deleted by id; the edit is a
   * new object under a new id (Weaviate refuses a duplicate id). Saves even with no credits
   * (indexed later); until then the passage is found by exact words only.
   *
   * CONFLICT (K6): `chunkId` is the version the editor saw. If someone saved an edit since, this
   * save is refused with both texts, and nothing changes.
   */
  async editChunk(
    chatbotId: string,
    userId: number,
    chunkId: string,
    input: { text: string },
    options: BookChangeOptions = {},
  ) {
    const { createdBy } = await this.assertWritable(chatbotId);
    const text = this.cleanText(input.text);
    const result = await this.dataSource.transaction(async (manager) => {
      const old = await this.ownChunkForUpdate(chatbotId, chunkId, manager);
      if (old.state !== KbChunkState.LIVE) {
        const head = await this.headOf(old, manager);
        throw new ConflictException({
          errorCode: 'chunk_edit_conflict',
          // COPY: needs approval
          message:
            'Someone else changed this passage while you were editing. Compare the two versions and save again.',
          // Under `details`: the global exception filter passes only that through to the client.
          details: {
            yours: text,
            theirs: head
              ? {
                  chunkId: head.id,
                  text: head.text,
                  editedBy: head.editedBy ?? null,
                  at: head.updatedAt,
                }
              : null,
          },
        });
      }
      if (old.text === text) return { old, edit: null };
      const manual = await this.typedByHand(chatbotId, userId, manager);
      const [{ next }] = await manager.query(
        `SELECT COALESCE(max(chunk_index), -1) + 1 AS next FROM kb_document_chunks
          WHERE document_id = $1 AND chunk_version = $2`,
        [manual.id, manual.chunkVersion],
      );
      const edit = await manager.getRepository(KbDocumentChunk).save(
        manager.getRepository(KbDocumentChunk).create({
          documentId: manual.id,
          chunkIndex: Number(next),
          text,
          charStart: 0,
          charEnd: text.length,
          pageFrom: old.pageFrom,
          pageTo: old.pageTo,
          sectionPath: old.sectionPath,
          tokenCount: encode(text).length,
          textHash: KbIngestService.hash(text),
          uploadStatus: KbChunkUploadStatus.PENDING,
          chunkVersion: manual.chunkVersion,
          chapterId: old.chapterId ?? null,
          origin: KbChunkOrigin.EDITED,
          state: KbChunkState.LIVE,
          sourceDocumentId: old.sourceDocumentId ?? old.documentId,
          editedBy: userId,
        }),
      );
      // Conditional on the row still being live: two editors racing past the check above both
      // reach here, and only one UPDATE matches.
      const updated: [unknown, number] = await manager.query(
        `UPDATE kb_document_chunks SET state = $2, superseded_by = $3, "updatedAt" = now()
          WHERE id = $1 AND state = $4`,
        [old.id, KbChunkState.SUPERSEDED, edit.id, KbChunkState.LIVE],
      );
      if (Array.isArray(updated) && updated[1] === 0) {
        throw new ConflictException({
          errorCode: 'chunk_edit_conflict',
          message:
            'Someone else changed this passage while you were editing. Compare the two versions and save again.',
          details: { yours: text, theirs: null },
        });
      }
      return { old, edit };
    });
    if (!result.edit)
      return { chunk: this.entityView(result.old), unchanged: true };
    // The old text must stop answering at once, whatever happens to the new one: an edit usually
    // corrects something, so serving the old words is worse than a brief gap.
    await this.deleteVector(result.old.id);
    const outcome = await this.indexNow(
      chatbotId,
      [result.edit.id],
      createdBy ?? userId,
    );
    const operationId = await this.changeLog.record({
      ...this.logOptions(options),
      chatbotId,
      userId,
      kind: 'chunk_edited',
      summary: options.summary ?? 'Edited a passage',
      subject: {
        chunkId: result.edit.id,
        supersedes: result.old.id,
        chapterId: result.edit.chapterId ?? null,
      },
      before: { chunkId: result.old.id, text: result.old.text },
      after: { chunkId: result.edit.id, text },
    });
    return {
      chunk: { ...this.entityView(result.edit), indexing: outcome },
      waitingForCredits: outcome === 'waiting',
      operationId,
    };
  }

  /** Delete a chunk by hand: it stops answering at once; the row stays for citations. */
  async deleteChunk(
    chatbotId: string,
    userId: number,
    chunkId: string,
    options: BookChangeOptions = {},
  ): Promise<string> {
    await this.assertWritable(chatbotId);
    const old = await this.dataSource.transaction(async (manager) => {
      const row = await this.ownChunkForUpdate(chatbotId, chunkId, manager);
      if (row.state !== KbChunkState.LIVE) {
        throw new ConflictException(
          // COPY: needs approval
          'This passage was already changed or deleted. Refresh to see the latest version.',
        );
      }
      await manager.query(
        `UPDATE kb_document_chunks SET state = $2, edited_by = $3, "updatedAt" = now() WHERE id = $1`,
        [row.id, KbChunkState.DELETED, userId],
      );
      return row;
    });
    await this.deleteVector(old.id);
    return this.changeLog.record({
      ...this.logOptions(options),
      chatbotId,
      userId,
      kind: 'chunk_deleted',
      summary: options.summary ?? 'Deleted a passage',
      subject: { chunkId: old.id, chapterId: old.chapterId ?? null },
      before: { text: old.text },
    });
  }

  /**
   * Put a passage in another of the assistant's own chapters (K10, the copilot's "this belongs
   * elsewhere"). The words are unchanged, so the row is kept (past citations still resolve) and
   * only its chapter changes; it is embedded again because the chapter title is part of what is
   * embedded. Like any system placement it is a hint: a later re-read of the source may sort it
   * again (K4).
   */
  async moveChunk(
    chatbotId: string,
    userId: number,
    chunkId: string,
    chapterId: string,
    options: BookChangeOptions = {},
  ) {
    const { createdBy } = await this.assertWritable(chatbotId);
    const target = await this.ownChapterOrNull(chatbotId, chapterId);
    const moved = await this.dataSource.transaction(async (manager) => {
      const row = await this.ownChunkForUpdate(chatbotId, chunkId, manager);
      if (row.state !== KbChunkState.LIVE) {
        throw new ConflictException(
          // COPY: needs approval
          'This passage was already changed or deleted. Refresh to see the latest version.',
        );
      }
      if ((row.chapterId ?? null) === target) {
        return { row, from: null, unchanged: true };
      }
      await manager.query(
        `UPDATE kb_document_chunks SET chapter_id = $2, upload_status = $3, "updatedAt" = now()
          WHERE id = $1`,
        [row.id, target, KbChunkUploadStatus.PENDING],
      );
      return { row, from: row.chapterId ?? null, unchanged: false };
    });
    if (moved.unchanged) {
      return { chunkId, unchanged: true, operationId: null };
    }
    const titles = await this.chapterTitles(chatbotId, [moved.from, target]);
    // The old vector carries the old chapter title: replace it under the same id.
    await this.deleteVector(chunkId);
    const outcome = await this.indexNow(
      chatbotId,
      [chunkId],
      createdBy ?? userId,
    );
    const operationId = await this.changeLog.record({
      ...this.logOptions(options),
      chatbotId,
      userId,
      kind: 'chunk_moved',
      summary:
        options.summary ??
        `Moved a passage to “${titles.get(target ?? '') ?? 'another chapter'}”`,
      subject: { chunkId, chapterId: target },
      before: { chapterId: moved.from },
      after: { chapterId: target },
    });
    return {
      chunkId,
      unchanged: false,
      indexing: outcome,
      waitingForCredits: outcome === 'waiting',
      operationId,
    };
  }

  /**
   * Undo one knowledge operation (P8, the History's Undo on a knowledge row): each passage change
   * in it is reversed, newest first, as a new operation that says what it undid.
   *
   * - added: the passage is deleted;
   * - edited: the words from before come back, as another edit (D2: never in place);
   * - deleted: the same row answers again (it was kept for citations) and is indexed again;
   * - moved: it goes back to the chapter it was in.
   *
   * Refused with 409, and nothing changes, when the passage moved on since (someone edited or
   * deleted it after). Source operations (re-read, archive, remove) are not undone here.
   */
  async undoOperation(
    chatbotId: string,
    userId: number,
    operationId: string,
    options: {
      undoes?: string | null;
      origin?: BookChangeOptions['origin'];
    } = {},
  ): Promise<{ operationId: string; undone: number }> {
    const { createdBy } = await this.assertWritable(chatbotId);
    const entries = (await this.changeLog.operation(chatbotId, operationId))
      .filter((e) =>
        [
          'chunk_added',
          'chunk_edited',
          'chunk_deleted',
          'chunk_moved',
        ].includes(e.kind),
      )
      .reverse();
    if (!entries.length) {
      throw new BadRequestException({
        errorCode: 'not_undoable',
        // COPY: needs approval
        message: 'That change cannot be undone here.',
      });
    }
    const undoId = randomUUID();
    const opts: BookChangeOptions = {
      origin: options.origin ?? ChangeOrigin.FORM,
      operationId: undoId,
      undoes: options.undoes ?? null,
    };
    const changedSince = () =>
      new ConflictException({
        errorCode: 'changed_since',
        // COPY: needs approval
        message:
          'This passage changed after that, so it can’t be undone. Edit it in the book instead.',
      });
    let undone = 0;
    for (const entry of entries) {
      const subject = entry.subject ?? {};
      const summary = `Undid: ${entry.summary}`;
      switch (entry.kind) {
        case 'chunk_added': {
          // RX1 B2: a copilot passage cut into its facts is one add; Undo removes every fact.
          const ids = addedIds(subject);
          for (const id of ids) {
            if (!(await this.isLive(id))) throw changedSince();
          }
          if (await this.isWaiting(ids[0])) {
            // Good Bots phase 2: a passage waiting for Apply is discarded, not deleted.
            throw new ConflictException({
              errorCode: 'waiting',
              // COPY: needs approval
              message:
                'This passage is waiting to go live. Discard it in Waiting to go live instead.',
            });
          }
          for (const id of ids) {
            await this.deleteChunk(chatbotId, userId, id, {
              ...opts,
              summary,
            });
          }
          break;
        }
        case 'chunk_edited': {
          const editId = String(entry.after?.chunkId ?? subject.chunkId ?? '');
          if (!(await this.isLive(editId))) throw changedSince();
          await this.editChunk(
            chatbotId,
            userId,
            editId,
            { text: String(entry.before?.text ?? '') },
            { ...opts, summary },
          );
          break;
        }
        case 'chunk_deleted': {
          const id = String(subject.chunkId ?? '');
          const restored = await this.dataSource.transaction(
            async (manager) => {
              const row = await this.ownChunkForUpdate(chatbotId, id, manager);
              if (row.state !== KbChunkState.DELETED || row.supersededBy) {
                return false;
              }
              await manager.query(
                `UPDATE kb_document_chunks SET state = $2, upload_status = $3, "updatedAt" = now()
                WHERE id = $1`,
                [id, KbChunkState.LIVE, KbChunkUploadStatus.PENDING],
              );
              return true;
            },
          );
          if (!restored) throw changedSince();
          await this.indexNow(chatbotId, [id], createdBy ?? userId);
          await this.changeLog.record({
            ...this.logOptions({ ...opts, summary }),
            chatbotId,
            userId,
            kind: 'chunk_added',
            summary,
            subject: { chunkId: id, chapterId: subject.chapterId ?? null },
            after: { text: entry.before?.text ?? null },
          });
          break;
        }
        case 'chunk_moved': {
          const id = String(subject.chunkId ?? '');
          if (!(await this.isLive(id))) throw changedSince();
          const back = (entry.before?.chapterId as string | null) ?? null;
          if (back) {
            await this.moveChunk(chatbotId, userId, id, back, {
              ...opts,
              summary,
            });
          } else {
            // It had no chapter: put it back among the unfiled passages.
            await this.dataSource.query(
              `UPDATE kb_document_chunks SET chapter_id = NULL, upload_status = $2,
                      "updatedAt" = now() WHERE id = $1`,
              [id, KbChunkUploadStatus.PENDING],
            );
            await this.deleteVector(id);
            await this.indexNow(chatbotId, [id], createdBy ?? userId);
            await this.changeLog.record({
              ...this.logOptions({ ...opts, summary }),
              chatbotId,
              userId,
              kind: 'chunk_moved',
              summary,
              subject: { chunkId: id, chapterId: null },
              before: { chapterId: subject.chapterId ?? null },
              after: { chapterId: null },
            });
          }
          break;
        }
      }
      undone += 1;
    }
    return { operationId: undoId, undone };
  }

  /**
   * Meaning search over the assistant's documents with the answering path's own floor (K8, the
   * retrieval tester): the ranked hits with their scores, re-read from Postgres so each is a live
   * row in scope. Uses the same paid search as `search`; with no credits `meaning` is "paused" and
   * there are no hits. Thresholds are the caller's, never changed here.
   */
  async semanticHits(
    chatbotId: string,
    query: string,
    options: { limit: number; minSimilarity: number },
  ): Promise<{
    hits: SemanticHit[];
    meaning: 'on' | 'paused' | 'unavailable' | 'off';
  }> {
    const { createdBy } = await this.assertBook(chatbotId);
    const q = (query ?? '').trim();
    const ids = (await this.scope(chatbotId)).map((d) => d.id);
    if (!q || !ids.length) return { hits: [], meaning: 'off' };
    const canSpend = this.limits
      ? await this.limits.ownerCanSpend({ chatbotId, creatorUserId: createdBy })
      : true;
    if (!canSpend) return { hits: [], meaning: 'paused' };
    let raw: Array<{ chunk_id: string; similarity: number }> = [];
    try {
      const res = await usageContext.run(
        {
          channel: UsageChannel.OWNER,
          runKind: UsageKind.INDEXING,
          creatorUserId: createdBy ?? null,
          chatbotId,
        },
        () =>
          this.aiService.searchKnowledgeChunks(
            {
              query: q.slice(0, 2000),
              document_ids: ids,
              limit: Math.min(Math.max(options.limit, 1), 50),
              min_similarity: Math.max(0, Math.min(1, options.minSimilarity)),
            },
            KbCorpus.WHATSAPP_QA,
          ),
      );
      raw = res?.hits ?? [];
    } catch (error) {
      this.logger.warn(
        `Tester search failed on ${chatbotId}: ${error instanceof Error ? error.message : ''}`,
      );
      return { hits: [], meaning: 'unavailable' };
    }
    if (!raw.length) return { hits: [], meaning: 'on' };
    const rows: Array<Record<string, any>> = await this.dataSource.query(
      `SELECT c.id, c.document_id, c.chapter_id, c.text, c.token_count,
              d.title AS document_title, ch.title AS chapter_title
         FROM kb_document_chunks c
         JOIN kb_documents d ON d.id = c.document_id AND d.archived_at IS NULL
         LEFT JOIN kb_chapters ch ON ch.id = c.chapter_id
        WHERE c.id = ANY($1::uuid[]) AND c.document_id = ANY($2::uuid[])
          AND c.state = 'live'`,
      [raw.map((h) => h.chunk_id), ids],
    );
    const byId = new Map(rows.map((r) => [r.id, r]));
    const hits: SemanticHit[] = [];
    for (const h of raw) {
      const r = byId.get(h.chunk_id);
      if (!r) continue;
      hits.push({
        chunkId: r.id,
        chapterId: r.chapter_id ?? null,
        chapterTitle: r.chapter_title ?? null,
        documentId: r.document_id,
        documentTitle: r.document_title ?? '',
        text: r.text,
        similarity: Number(h.similarity ?? 0),
        tokenCount: Number(r.token_count ?? 0),
      });
    }
    hits.sort((a, b) => b.similarity - a.similarity);
    return { hits, meaning: 'on' };
  }

  // ── Search (K7) ──

  /**
   * Words (Postgres full-text, "simple" configuration, D6) and meaning (ally-ai, the same
   * pre-filter as answering). Words also find chunks saved but not yet indexed. With no credits,
   * exact words only, and `meaning` says why.
   */
  async search(
    chatbotId: string,
    query: string,
    filters: {
      chapterId?: string;
      documentId?: string;
      status?: 'indexed' | 'waiting';
    } = {},
  ) {
    const { createdBy } = await this.assertBook(chatbotId);
    const q = (query ?? '').trim();
    if (!q) return { hits: [], meaning: 'off' as const };
    let ids = (await this.scope(chatbotId)).map((d) => d.id);
    if (filters.documentId) ids = ids.filter((id) => id === filters.documentId);
    if (!ids.length) return { hits: [], meaning: 'off' as const };

    const words: Array<Record<string, any>> = await this.dataSource.query(
      `SELECT c.*, d.title AS document_title, ch.title AS chapter_title,
              ts_rank(to_tsvector('simple', c.text), plainto_tsquery('simple', $2)) AS rank
         FROM kb_document_chunks c
         JOIN kb_documents d ON d.id = c.document_id AND d.archived_at IS NULL
         LEFT JOIN kb_chapters ch ON ch.id = c.chapter_id
        WHERE c.document_id = ANY($1::uuid[])
          AND c.state = 'live' AND c.chunk_version = d.chunk_version
          AND to_tsvector('simple', c.text) @@ plainto_tsquery('simple', $2)
        ORDER BY rank DESC
        LIMIT $3`,
      [ids, q, SEARCH_LIMIT],
    );

    let meaning: 'on' | 'paused' | 'unavailable' = 'on';
    let semantic: Array<{ chunk_id: string; similarity: number }> = [];
    const canSpend = this.limits
      ? await this.limits.ownerCanSpend({ chatbotId, creatorUserId: createdBy })
      : true;
    if (!canSpend) {
      meaning = 'paused';
    } else {
      try {
        const res = await usageContext.run(
          {
            channel: UsageChannel.OWNER,
            runKind: UsageKind.INDEXING,
            creatorUserId: createdBy ?? null,
            chatbotId,
          },
          () =>
            this.aiService.searchKnowledgeChunks(
              {
                query: q.slice(0, 2000),
                document_ids: ids,
                limit: SEARCH_LIMIT,
              },
              KbCorpus.WHATSAPP_QA,
            ),
        );
        semantic = res?.hits ?? [];
      } catch (error) {
        meaning = 'unavailable';
        this.logger.warn(
          `Meaning search failed on ${chatbotId}: ${error instanceof Error ? error.message : ''}`,
        );
      }
    }

    // Semantic hits are re-read from Postgres, so a hit is always a live row in scope now.
    const semanticIds = semantic
      .map((s) => s.chunk_id)
      .filter((id) => !words.some((w) => w.id === id));
    const semanticRows: Array<Record<string, any>> = semanticIds.length
      ? await this.dataSource.query(
          `SELECT c.*, d.title AS document_title, ch.title AS chapter_title
             FROM kb_document_chunks c
             JOIN kb_documents d ON d.id = c.document_id AND d.archived_at IS NULL
             LEFT JOIN kb_chapters ch ON ch.id = c.chapter_id
            WHERE c.id = ANY($1::uuid[]) AND c.document_id = ANY($2::uuid[])
              AND c.state = 'live'`,
          [semanticIds, ids],
        )
      : [];
    const sim = new Map(semantic.map((s) => [s.chunk_id, s.similarity]));
    const hit = (
      r: Record<string, any>,
      by: Array<'words' | 'meaning'>,
    ): SearchHit => ({
      ...this.rowView(r),
      chapterTitle: r.chapter_title ?? null,
      documentTitle: r.document_title ?? '',
      matchedBy: by,
      similarity: sim.get(r.id) ?? null,
    });
    let hits: SearchHit[] = [
      ...words.map((r) =>
        hit(r, sim.has(r.id) ? ['words', 'meaning'] : ['words']),
      ),
      ...semanticRows
        .sort((a, b) => (sim.get(b.id) ?? 0) - (sim.get(a.id) ?? 0))
        .map((r) => hit(r, ['meaning'])),
    ];
    if (filters.chapterId)
      hits = hits.filter((h) => h.chapterId === filters.chapterId);
    if (filters.status === 'indexed')
      hits = hits.filter((h) => h.indexing === 'indexed');
    if (filters.status === 'waiting')
      hits = hits.filter((h) => h.indexing !== 'indexed');
    return { hits, meaning };
  }

  // ── Sources (K12) ──

  /** One list over the assistant's documents: status, last sync, chunk count. */
  async sources(chatbotId: string) {
    await this.assertBook(chatbotId);
    const rows: Array<Record<string, any>> = await this.dataSource.query(
      `SELECT d.id, d.title, d.source_type, d.source_url, d.file_name, d.status, d.ingest_step,
              d.status_message, d.last_read_at, d."updatedAt", d.owner_chatbot_id, d.archived_at,
              d.book_summary, d.tags,
              (SELECT count(*) FROM kb_document_chunks c
                WHERE c.document_id = d.id AND c.state = 'live'
                  AND c.chunk_version = d.chunk_version) AS chunks
         FROM kb_documents d
        WHERE d.corpus = $2 AND ${notWaitingPassages('d')}
          AND (d.owner_chatbot_id = $1
               OR d.id IN (SELECT document_id FROM chatbot_documents WHERE chatbot_id = $1))
        ORDER BY d.archived_at NULLS FIRST, d."updatedAt" DESC`,
      [chatbotId, KbCorpus.WHATSAPP_QA],
    );
    return rows.map((r) => {
      const shared = r.owner_chatbot_id !== chatbotId;
      const typedByHand = r.source_type === KbDocumentSourceType.MANUAL;
      return {
        id: r.id,
        title: r.title,
        sourceType: r.source_type,
        sourceUrl: r.source_url ?? null,
        fileName: r.file_name ?? null,
        status: r.status,
        step: r.ingest_step ?? null,
        statusMessage: r.status_message ?? null,
        lastSyncedAt: r.last_read_at ?? null,
        chunks: Number(r.chunks ?? 0),
        shared,
        archived: Boolean(r.archived_at),
        summary: r.book_summary ?? null,
        actions: {
          resync: !shared && !typedByHand && !r.archived_at,
          archive: !shared && !typedByHand && !r.archived_at,
          remove: !typedByHand,
        },
      };
    });
  }

  /** Read a source again: a web page is fetched again, a file re-cut from its stored text. */
  async resync(chatbotId: string, userId: number, documentId: string) {
    await this.assertWritable(chatbotId);
    const doc = await this.ownDocument(chatbotId, documentId);
    if (doc.sourceType === KbDocumentSourceType.MANUAL) {
      throw new BadRequestException(
        'Passages typed by hand have nothing to read again.',
      );
    }
    if (doc.archivedAt)
      throw new BadRequestException(
        'Restore this source before reading it again.',
      );
    await this.dataSource.getRepository(KbDocument).update(
      { id: doc.id },
      {
        status: KbDocumentStatus.PENDING,
        statusMessage: null,
        ingestStep: null,
      },
    );
    // A web page is fetched again ('ingest'); a file is re-cut from its kept text, since the
    // original may be gone from storage ('reindex', as the library's Retry).
    await this.producer.enqueue({
      documentId: doc.id,
      action:
        doc.sourceType === KbDocumentSourceType.URL || !doc.rawText
          ? 'ingest'
          : 'reindex',
    });
    await this.changeLog.record({
      chatbotId,
      userId,
      kind: 'source_resynced',
      summary: `Reading “${doc.title}” again`,
      subject: { documentId: doc.id },
    });
  }

  /** Archive one of the assistant's own sources: it stops answering, its rows stay. */
  async archive(
    chatbotId: string,
    userId: number,
    documentId: string,
    options: BookChangeOptions = {},
  ) {
    await this.assertWritable(chatbotId);
    const doc = await this.ownDocument(chatbotId, documentId);
    if (doc.sourceType === KbDocumentSourceType.MANUAL) {
      throw new BadRequestException(
        'Delete passages typed by hand one by one instead.',
      );
    }
    await this.knowledge.archiveForChatbot(chatbotId, doc.id);
    await this.changeLog.record({
      ...this.logOptions(options),
      chatbotId,
      userId,
      kind: 'source_archived',
      summary: `Archived “${doc.title}”`,
      subject: { documentId: doc.id },
      before: { archived: false },
      after: { archived: true },
    });
  }

  /**
   * Remove a source from this assistant. A shared one is detached (its owner keeps it); an own
   * one is archived and detached. Rows stay, so recorded citations still resolve.
   */
  async remove(chatbotId: string, userId: number, documentId: string) {
    await this.assertWritable(chatbotId);
    const docs = await this.scope(chatbotId);
    const inScope = docs.find((d) => d.id === documentId);
    const doc = await this.dataSource
      .getRepository(KbDocument)
      .findOne({ where: { id: documentId } });
    if (!doc || (!inScope && doc.ownerChatbotId !== chatbotId)) {
      throw new NotFoundException(`Source ${documentId} was not found`);
    }
    if (doc.sourceType === KbDocumentSourceType.MANUAL) {
      throw new BadRequestException(
        'Delete passages typed by hand one by one instead.',
      );
    }
    if (doc.ownerChatbotId === chatbotId) {
      await this.knowledge.archiveForChatbot(chatbotId, doc.id);
    }
    await this.dataSource.query(
      `DELETE FROM chatbot_documents WHERE chatbot_id = $1 AND document_id = $2`,
      [chatbotId, doc.id],
    );
    await this.changeLog.record({
      chatbotId,
      userId,
      kind: 'source_removed',
      summary: `Removed “${doc.title}”`,
      subject: { documentId: doc.id, shared: doc.ownerChatbotId !== chatbotId },
    });
  }

  /** The knowledge change log, newest first. */
  async changes(chatbotId: string) {
    await this.assertBook(chatbotId);
    return this.changeLog.list(chatbotId);
  }

  // ── Helpers ──

  /** The change-log fields a caller's options set. */
  private logOptions(options: BookChangeOptions) {
    return {
      ...(options.origin ? { origin: options.origin } : {}),
      ...(options.operationId ? { operationId: options.operationId } : {}),
      ...(options.undoes ? { undoes: options.undoes } : {}),
      ...(options.copilotMessageId
        ? { copilotMessageId: options.copilotMessageId }
        : {}),
    };
  }

  private async isLive(chunkId: string): Promise<boolean> {
    if (!chunkId) return false;
    const [row] = await this.dataSource.query(
      `SELECT 1 FROM kb_document_chunks WHERE id = $1 AND state = 'live'`,
      [chunkId],
    );
    return Boolean(row);
  }

  /** The chunk sits in a waiting source (Good Bots phase 2). */
  private async isWaiting(chunkId: string): Promise<boolean> {
    if (!chunkId) return false;
    const [row] = await this.dataSource.query(
      `SELECT 1 FROM kb_document_chunks c JOIN kb_documents d ON d.id = c.document_id
        WHERE c.id = $1 AND ${isWaitingPassages('d')}`,
      [chunkId],
    );
    return Boolean(row);
  }

  private async chapterTitles(
    chatbotId: string,
    ids: Array<string | null>,
  ): Promise<Map<string, string>> {
    const wanted = ids.filter((id): id is string => !!id);
    if (!wanted.length) return new Map();
    const rows: Array<{ id: string; title: string }> =
      await this.dataSource.query(
        `SELECT id, title FROM kb_chapters WHERE chatbot_id = $1 AND id = ANY($2::uuid[])`,
        [chatbotId, wanted],
      );
    return new Map(rows.map((r) => [r.id, r.title]));
  }

  private cleanText(text: string): string {
    const t = (text ?? '').replace(/\r\n/g, '\n').trim();
    if (!t) throw new BadRequestException('A passage needs some text.');
    if (t.length > HAND_CHUNK_MAX_CHARS) {
      throw new BadRequestException(
        `A passage can be up to ${HAND_CHUNK_MAX_CHARS.toLocaleString()} characters. Split it into two.`,
      );
    }
    return t;
  }

  private async ownChapterOrNull(chatbotId: string, chapterId?: string | null) {
    if (!chapterId) return null;
    const chapter = await this.dataSource
      .getRepository(KbChapter)
      .findOne({ where: { id: chapterId, chatbotId, state: 'live' } });
    if (!chapter)
      throw new NotFoundException(`Chapter ${chapterId} was not found`);
    return chapter.id;
  }

  /** The assistant's "typed by hand" source, made on first use (one per assistant). */
  private async typedByHand(
    chatbotId: string,
    userId: number,
    manager: EntityManager,
  ): Promise<KbDocument> {
    // Serialise the first-use insert per assistant.
    await manager.query(`SELECT pg_advisory_xact_lock(hashtext($1))`, [
      `kb-typed-by-hand:${chatbotId}`,
    ]);
    const repo = manager.getRepository(KbDocument);
    // Never the waiting source (Good Bots phase 2), which is hand-typed too.
    const [hit] = (await manager.query(
      `SELECT d.id FROM kb_documents d
        WHERE d.owner_chatbot_id = $1 AND d.source_type = $2 AND ${notWaitingPassages('d')}
        ORDER BY d."createdAt" LIMIT 1`,
      [chatbotId, KbDocumentSourceType.MANUAL],
    )) as Array<{ id: string }>;
    const found = hit ? await repo.findOne({ where: { id: hit.id } }) : null;
    if (found && !found.archivedAt) return found;
    if (found) {
      await repo.update({ id: found.id }, { archivedAt: null });
      return { ...found, archivedAt: null };
    }
    const doc = await repo.save(
      repo.create({
        corpus: KbCorpus.WHATSAPP_QA,
        // COPY: needs approval
        title: 'Typed by hand',
        sourceType: KbDocumentSourceType.MANUAL,
        rawText: '',
        tags: [TYPED_BY_HAND_TAG],
        isGlobal: false,
        ownerChatbotId: chatbotId,
        status: KbDocumentStatus.INDEXED,
        createdBy: userId,
      }),
    );
    await manager.query(
      `INSERT INTO chatbot_documents (chatbot_id, document_id, created_by)
       VALUES ($1, $2, $3) ON CONFLICT DO NOTHING`,
      [chatbotId, doc.id, userId],
    );
    return doc;
  }

  /**
   * The assistant's waiting source (Good Bots phase 2), made on first use: hand-typed, owned by
   * the assistant and never attached to it. Titled as the "typed by hand" source, so a test
   * reply cites a waiting passage as it will once applied.
   */
  private async waitingSource(
    chatbotId: string,
    userId: number,
    manager: EntityManager,
  ): Promise<KbDocument> {
    await manager.query(`SELECT pg_advisory_xact_lock(hashtext($1))`, [
      `kb-waiting-passages:${chatbotId}`,
    ]);
    const repo = manager.getRepository(KbDocument);
    const [hit] = (await manager.query(
      `SELECT d.id FROM kb_documents d
        WHERE d.owner_chatbot_id = $1 AND ${isWaitingPassages('d')}
        ORDER BY d."createdAt" LIMIT 1`,
      [chatbotId],
    )) as Array<{ id: string }>;
    const found = hit ? await repo.findOne({ where: { id: hit.id } }) : null;
    if (found && !found.archivedAt) return found;
    if (found) {
      await repo.update({ id: found.id }, { archivedAt: null });
      return { ...found, archivedAt: null };
    }
    return repo.save(
      repo.create({
        corpus: KbCorpus.WHATSAPP_QA,
        // COPY: needs approval (the "typed by hand" source's own title)
        title: 'Typed by hand',
        sourceType: KbDocumentSourceType.MANUAL,
        rawText: '',
        tags: [WAITING_PASSAGES_TAG],
        isGlobal: false,
        ownerChatbotId: chatbotId,
        status: KbDocumentStatus.INDEXED,
        createdBy: userId,
      }),
    );
  }

  /** One hand-typed chunk at the end of a hand-typed source, not yet indexed. */
  /**
   * RX1 B2: a passage as one row, or (`byFact`, the copilot's adds) one row per fact, in order.
   * A passage of one fact is one row either way.
   */
  private async insertHandChunks(
    manager: EntityManager,
    doc: Pick<KbDocument, 'id' | 'chunkVersion'>,
    userId: number,
    text: string,
    chapterId: string | null,
    byFact = false,
  ): Promise<KbDocumentChunk[]> {
    const rows: KbDocumentChunk[] = [];
    for (const fact of byFact ? passageFacts(text) : [text]) {
      rows.push(
        await this.insertHandChunk(manager, doc, userId, fact, chapterId),
      );
    }
    return rows;
  }

  /** RX1 B2: an add's other facts, kept on its History row so Undo and Discard reach them all. */
  private factIds(chunkIds: string[]): { chunkIds?: string[] } {
    return chunkIds.length > 1 ? { chunkIds } : {};
  }

  private async insertHandChunk(
    manager: EntityManager,
    doc: Pick<KbDocument, 'id' | 'chunkVersion'>,
    userId: number,
    text: string,
    chapterId: string | null,
  ): Promise<KbDocumentChunk> {
    const [{ next }] = await manager.query(
      `SELECT COALESCE(max(chunk_index), -1) + 1 AS next FROM kb_document_chunks
        WHERE document_id = $1 AND chunk_version = $2`,
      [doc.id, doc.chunkVersion],
    );
    const row = manager.getRepository(KbDocumentChunk).create({
      documentId: doc.id,
      chunkIndex: Number(next),
      text,
      charStart: 0,
      charEnd: text.length,
      tokenCount: encode(text).length,
      textHash: KbIngestService.hash(text),
      uploadStatus: KbChunkUploadStatus.PENDING,
      chunkVersion: doc.chunkVersion,
      chapterId,
      origin: KbChunkOrigin.AUTHOR,
      state: KbChunkState.LIVE,
      editedBy: userId,
    });
    return manager.getRepository(KbDocumentChunk).save(row);
  }

  /** A chunk of one of the assistant's OWN documents, locked for update. Shared ones: 404. */
  private async ownChunkForUpdate(
    chatbotId: string,
    chunkId: string,
    manager: EntityManager,
  ): Promise<KbDocumentChunk> {
    const [row] = await manager.query(
      `SELECT c.id FROM kb_document_chunks c JOIN kb_documents d ON d.id = c.document_id
        WHERE c.id = $1 AND d.owner_chatbot_id = $2 AND d.archived_at IS NULL
          AND ${notWaitingPassages('d')}
        FOR UPDATE OF c`,
      [chunkId, chatbotId],
    );
    if (!row) throw new NotFoundException(`Passage ${chunkId} was not found`);
    return manager
      .getRepository(KbDocumentChunk)
      .findOneOrFail({ where: { id: row.id } });
  }

  /** The live end of a chunk's edit chain (what a conflicting editor saved). */
  private async headOf(row: KbDocumentChunk, manager: EntityManager) {
    let current: KbDocumentChunk | null = row;
    for (let i = 0; i < 50 && current?.supersededBy; i++) {
      current = await manager
        .getRepository(KbDocumentChunk)
        .findOne({ where: { id: current.supersededBy } });
    }
    return current && current.id !== row.id ? current : null;
  }

  private async ownDocument(
    chatbotId: string,
    documentId: string,
  ): Promise<KbDocument> {
    const doc = await this.dataSource
      .getRepository(KbDocument)
      .findOne({ where: { id: documentId } });
    if (!doc || doc.ownerChatbotId !== chatbotId) {
      // A shared source is managed by its owner: the same 404 as a missing one.
      throw new NotFoundException(`Source ${documentId} was not found`);
    }
    return doc;
  }

  private async indexNow(
    chatbotId: string,
    chunkIds: string[],
    creatorUserId: number | null,
  ): Promise<'indexed' | 'waiting' | 'failed'> {
    try {
      const result = await this.ingest.indexChunkRows(
        chatbotId,
        chunkIds,
        creatorUserId,
      );
      if (result.paused) return 'waiting';
      return result.indexed === chunkIds.length ? 'indexed' : 'failed';
    } catch (error) {
      this.logger.warn(
        `Indexing hand chunks on ${chatbotId} failed: ${error instanceof Error ? error.message : ''}`,
      );
      return 'failed';
    }
  }

  private async deleteVector(chunkId: string): Promise<void> {
    try {
      await this.aiService.deleteKnowledgeChunk(chunkId, KbCorpus.WHATSAPP_QA);
    } catch (error) {
      // The row is already out of every Postgres read; the reconciliation sweep (ids) removes a
      // vector whose row no longer answers. Logged so the gap is visible.
      this.logger.error(
        `Could not delete the vector of chunk ${chunkId}: ${error instanceof Error ? error.message : ''}`,
      );
    }
  }

  private indexingOf(status: string): BookChunkView['indexing'] {
    if (status === KbChunkUploadStatus.SUCCESS) return 'indexed';
    if (status === KbChunkUploadStatus.FAILED) return 'failed';
    return 'waiting';
  }

  private rowView(r: Record<string, any>): BookChunkView {
    return {
      id: r.id,
      documentId: r.document_id,
      sourceDocumentId: r.source_document_id ?? r.document_id,
      chapterId: r.chapter_id ?? null,
      chunkIndex: Number(r.chunk_index ?? 0),
      text: r.text,
      origin: r.origin,
      indexing: this.indexingOf(r.upload_status),
      editedBy: r.edited_by ?? null,
      updatedAt: r.updatedAt,
    };
  }

  private entityView(c: KbDocumentChunk): BookChunkView {
    return {
      id: c.id,
      documentId: c.documentId,
      sourceDocumentId: c.sourceDocumentId ?? c.documentId,
      chapterId: c.chapterId ?? null,
      chunkIndex: c.chunkIndex,
      text: c.text,
      origin: c.origin,
      indexing: this.indexingOf(c.uploadStatus),
      editedBy: c.editedBy ?? null,
      updatedAt: c.updatedAt,
    };
  }
}
