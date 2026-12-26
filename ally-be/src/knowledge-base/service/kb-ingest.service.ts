import { LimitsService } from 'src/billing/service/limits.service';
import { usageContext } from 'src/billing/context/usage-context';
import { UsageChannel, UsageKind } from 'src/billing/enum/billing.enum';
import { createHash } from 'crypto';
import {
  KB_PAUSED_MESSAGES,
  KB_PAUSED_PREFIX,
  creditPauseKind,
} from 'src/billing/util/credit-pause';
import { TEMPLATE_KNOWLEDGE_TAG } from '../constants/template-knowledge';
import { KnowledgeReviewService } from '../privacy/knowledge-review.service';
import { MIGRATION_COPY_TAG } from '../constants/migration-copy';
import { OWNER_ANSWERS_TAG } from '../constants/owner-answers';
import { Injectable, Optional } from '@nestjs/common';
import { AiService } from 'src/ai/service/ai.service';
import { KnowledgeChunkItemRequest } from 'src/ai/dto/knowledge.dto';
import { S3Service } from 'src/aws/service/s3.service';
import { LoggerService } from 'src/logger/logger.service';
import {
  KB_CHUNK_PROFILES,
  KB_INDEX_BATCH_SIZE,
  KB_MAX_CHUNKS_PER_DOCUMENT,
} from '../constants/knowledge-base.constants';
import { KbDocument } from '../entity/kb-document.entity';
import {
  KbChunkUploadStatus,
  KbCorpus,
  KbDocumentSourceType,
  KbDocumentStatus,
} from '../enum/knowledge-base.enum';
import { ExtractedDocument, extractDocument } from '../extractor';
import { KbDocumentChunkRepository } from '../repository/kb-document-chunk.repository';
import { KbDocumentTenantRepository } from '../repository/kb-document-tenant.repository';
import { KbDocumentRepository } from '../repository/kb-document.repository';
import { Chunk, chunkDocument } from '../util/chunker';
import { KbChunkState, KbIngestStep } from '../enum/knowledge-base.enum';
import { KbChapteringService } from '../book/kb-chaptering.service';
import { KbChangeLogService } from '../book/kb-change-log.service';
import { ChangeOrigin } from 'src/assistant-copilot/enum/assistant-copilot.enum';
import { KbChapter } from '../entity/kb-chapter.entity';
import { In } from 'typeorm';
import {
  embeddingMirrorsFor,
  markEmbeddingStale,
} from 'src/llm/router/recipe/embedding-mirrors';
import { OneAtATime } from '../util/one-at-a-time';

/** The paused-job kind for indexing (stage 6, `credit_paused_jobs.kind`). */
export const INDEXING_JOB = 'indexing';
/** The resume sweep's name for documents left paused with no job row. */
export const KB_PAUSED_SWEEP = 'paused-documents';
/** Assistant book (X3): the paused-job kind for hand-typed chunks waiting for credits. */
export const BOOK_CHUNKS_JOB = 'kb-book-chunks';
/** Assistant book (X3): the sweep for paused hand-typed chunks with no job row. */
export const BOOK_CHUNKS_SWEEP = 'paused-book-chunks';
/** Steps a document resumes from after a worker restart, rather than starting again. */
/** Uploaded files: read again from the file itself (FIX-14DEC P7). */
const FILE_SOURCES: ReadonlySet<string> = new Set([
  KbDocumentSourceType.PDF,
  KbDocumentSourceType.DOCX,
  KbDocumentSourceType.EPUB,
]);

const RESUMABLE_STEPS = [KbIngestStep.CHAPTERING, KbIngestStep.INDEXING];

/** The owner's notes document's tag: one fact a line, so one passage a line. */
export const OWNER_NOTES_TAG = 'owner-notes';

/** The owner's notes (setup answers, "Notes it knows"): each line its own passage. */
export function isOwnerNotes(document: Pick<KbDocument, 'tags'>): boolean {
  return (document.tags ?? []).includes(OWNER_NOTES_TAG);
}

/** A document whose every line is one passage: Owner notes and (RX1 B3) Your answers. */
export function linePerFact(document: Pick<KbDocument, 'tags'>): boolean {
  return (
    isOwnerNotes(document) || (document.tags ?? []).includes(OWNER_ANSWERS_TAG)
  );
}

/**
 * Runs one document from raw source to searchable passages.
 *
 * Walks `extracting → chunking → indexing → indexed`, persisting the stage on the row as it goes so
 * the admin table shows real progress rather than flipping from pending to done. Every failure sets
 * `status=failed` with an admin-readable `statusMessage`, because "Processing failed" makes an
 * encrypted PDF indistinguishable from an oversized one and the admin is the only person who can
 * fix either.
 */
@Injectable()
export class KbIngestService {
  private readonly logger = LoggerService.getInstance(KbIngestService.name);

  constructor(
    private readonly documentRepository: KbDocumentRepository,
    private readonly chunkRepository: KbDocumentChunkRepository,
    private readonly documentTenantRepository: KbDocumentTenantRepository,
    private readonly aiService: AiService,
    private readonly s3Service: S3Service,
    // CR1: owner-side runs and tokens (optional, so existing specs build without it).
    @Optional() private readonly limits?: LimitsService,
    // Stage 5: personal-data review before a chatbot's own document is indexed. Optional for specs.
    @Optional() private readonly review?: KnowledgeReviewService,
    // Assistant book (P2): the chaptering step, only for an assistant with the flag on.
    @Optional() private readonly chaptering?: KbChapteringService,
    @Optional() private readonly changeLog?: KbChangeLogService,
  ) {
    // Stage 6: indexing paused at $0 runs again once the builder has credits.
    this.limits?.onResume(INDEXING_JOB, async (job) => {
      const action = job.payload.action === 'reindex' ? 'reindex' : 'ingest';
      await this.run(String(job.payload.documentId), action);
    });
    this.limits?.onSweep(KB_PAUSED_SWEEP, () => this.resumePausedDocuments());
    // Assistant book (X3): hand-typed chunks saved at $0 are indexed once credits exist.
    this.limits?.onResume(BOOK_CHUNKS_JOB, async (job) => {
      await this.indexWaitingChunks(String(job.payload.chatbotId));
    });
    this.limits?.onSweep(BOOK_CHUNKS_SWEEP, () => this.sweepWaitingChunks());
  }

  /**
   * Run again every document left waiting at a "Paused:" status message with no paused job to
   * resume it (its job was claimed but the run failed, or the pause row was never written). Its
   * own gate pauses it again if the reason still holds, so this is safe to repeat.
   */
  async resumePausedDocuments(limit = 200): Promise<number> {
    const rows: Array<{ id: string }> = await this.documentRepository.query(
      `SELECT d.id FROM kb_documents d
        WHERE d.status = $1 AND d.status_message LIKE $2 AND d.archived_at IS NULL
          AND NOT EXISTS (SELECT 1 FROM credit_paused_jobs j
                           WHERE j.kind = $3 AND j.subject_id = d.id::text)
        ORDER BY d."updatedAt" LIMIT $4`,
      [KbDocumentStatus.PENDING, `${KB_PAUSED_PREFIX}%`, INDEXING_JOB, limit],
    );
    for (const row of rows) {
      // A document indexed before has text to re-chunk; the gate re-checks credits either way.
      await this.run(row.id, 'ingest');
    }
    return rows.length;
  }

  static hash(text: string): string {
    return createHash('sha256').update(text, 'utf8').digest('hex');
  }

  /**
   * One job per document at a time: a document re-read twice within seconds (two notes saved one
   * after the other) otherwise ends with no passages at all, each job deleting the other's.
   */
  private readonly perDocument = new OneAtATime();

  /**
   * Full ingest: extract, chunk, index.
   *
   * `reindex` skips extraction and re-chunks the retained rawText instead. That is the whole reason
   * rawText is kept: re-parsing a 300-page PDF to change a chunk size would be slow, could fail
   * differently the second time, and needs an S3 object that may no longer exist.
   */
  async run(documentId: string, action: 'ingest' | 'reindex'): Promise<void> {
    return this.perDocument.run(documentId, () =>
      this.runOne(documentId, action),
    );
  }

  private async runOne(
    documentId: string,
    action: 'ingest' | 'reindex',
  ): Promise<void> {
    const document = await this.documentRepository.findOne({
      where: { id: documentId },
    });
    if (!document) {
      this.logger.warn(
        `Ingest skipped — document ${documentId} no longer exists`,
      );
      return;
    }
    if (document.archivedAt) {
      this.logger.info(`Ingest skipped — document ${documentId} is archived`);
      return;
    }
    // Assistant book (D2): the "typed by hand" source has no text to re-cut. Re-chunking never
    // touches it; its chunks are indexed one by one (`indexChunkRows`).
    if (document.sourceType === KbDocumentSourceType.MANUAL) {
      this.logger.info(
        `Ingest skipped — document ${documentId} is typed by hand`,
      );
      return;
    }

    try {
      // Assistant book (K1, K3): a job interrupted after its chunks were saved resumes from them
      // (a worker restart redelivers the message) instead of starting again.
      const resume =
        action === 'ingest' &&
        RESUMABLE_STEPS.includes(document.ingestStep as KbIngestStep) &&
        document.chunkCount > 0 &&
        (await this.chunkRepository.count({
          where: { documentId, chunkVersion: document.chunkVersion },
        })) === document.chunkCount;

      // A reindex re-chunks the retained rawText and never re-parses the original file. It
      // therefore has no page or section spans — those exist only in an extraction result — so a
      // reindexed PDF loses its page-level citations and falls back to document-level ones. That
      // is the deliberate cost of not depending on an S3 object that may no longer be there;
      // re-uploading the file restores page numbers.
      //
      // The exception is an onboarded assistant's pasted document (Agents v2 chunk 20a-2): it has
      // no file, only the stored text, so extracting again is cheap and recovers its headings,
      // which it keeps inside their sections (`headingAware`). Everything else reindexes as before.
      //
      // FIX-14DEC (P7): a file held for review and then approved has never been indexed. Its
      // "reindex" is its first cut, so it reads the file again for its pages and headings, as an
      // upload that wasn't held does; the stored text stands in only if the file can't be read.
      const firstAfterReview =
        action === 'reindex' &&
        document.piiReview === 'approved' &&
        !document.chunkCount &&
        FILE_SOURCES.has(document.sourceType);
      const extracted: ExtractedDocument = resume
        ? { text: document.rawText, pages: [], sections: [] }
        : firstAfterReview
          ? await this.extract(document).catch(() => ({
              text: document.rawText,
              pages: [],
              sections: [],
            }))
          : action === 'reindex' &&
              document.rawText &&
              !(await this.headingAware(document))
            ? { text: document.rawText, pages: [], sections: [] }
            : await this.extract(document);

      // Stage 5: a chatbot's own document with personal data waits at `needs_review` for its
      // owner, and nothing is indexed (`extract` records when the source was read).
      if (
        !resume &&
        (await this.review?.holdIfPersonal(document, extracted.text))
      ) {
        return;
      }

      // CR1: indexing's embeddings are billed to the document's creator and, when an assistant
      // uses it, that assistant. One run id per ingest, so a redelivered SQS message re-meters
      // nothing it already recorded.
      // Stage 3 (R4): the first indexing of an Ally template's knowledge copied onto a chatbot is
      // Ally's cost: its own kind, no creator, never charged to the builder. A later edit by the
      // builder re-indexes as their own document, as below.
      // Stage 5: the migration's per-chatbot copies of shared documents are charged to nobody yet.
      const templateCopy =
        action === 'ingest' &&
        ((document.tags ?? []).includes(TEMPLATE_KNOWLEDGE_TAG) ||
          (document.tags ?? []).includes(MIGRATION_COPY_TAG));
      const chatbotId = templateCopy
        ? (document.ownerChatbotId ?? (await this.chatbotUsing(document.id)))
        : await this.chatbotUsing(document.id);
      // Stage 6: a builder's indexing is paid from their free balance; at $0 it is PAUSED (kept
      // and resumed by the ledger once credits exist), never failed. Ally's template copy is not.
      let payerAccountId: string | null = null;
      if (chatbotId && !templateCopy && this.limits) {
        const gate = await this.limits.backgroundGate({
          kind: INDEXING_JOB,
          subjectId: document.id,
          creatorUserId: document.createdBy ?? null,
          chatbotId,
          runKey: `indexing:${document.id}:${document.updatedAt?.getTime?.() ?? 0}`,
          ownerRunKind: 'indexing',
          payload: { documentId: document.id, action },
        });
        if (!gate.ok && gate.paused) {
          const kind = creditPauseKind(gate.reason);
          this.logger.info(
            `Indexing of document ${document.id} paused (${gate.reason})`,
          );
          // The visible paused state (never failed): waiting, with its real reason. The ledger's
          // resume sweep runs it again once the reason no longer holds.
          await this.documentRepository.update(
            { id: document.id },
            {
              status: KbDocumentStatus.PENDING,
              statusMessage: KB_PAUSED_MESSAGES[kind],
            },
          );
          return;
        }
        if (gate.ok) payerAccountId = gate.accountId;
      }
      // X3: credits are checked again between index batches, so a long document that runs out
      // halfway keeps what it indexed and waits for the rest, chunk by chunk.
      const batchGate =
        chatbotId && !templateCopy && this.limits
          ? async () => {
              const again = await this.limits!.backgroundGate({
                kind: INDEXING_JOB,
                subjectId: document.id,
                creatorUserId: document.createdBy ?? null,
                chatbotId,
                runKey: `indexing:${document.id}:${document.updatedAt?.getTime?.() ?? 0}`,
                ownerRunKind: 'indexing',
                payload: { documentId: document.id, action: 'ingest' },
              });
              return again.ok;
            }
          : undefined;
      await usageContext.run(
        {
          runId: `${action}:${document.id}:${document.updatedAt?.getTime?.() ?? 0}`,
          channel: UsageChannel.OWNER,
          runKind: templateCopy ? UsageKind.TEMPLATE_INDEX : UsageKind.INDEXING,
          creatorUserId: templateCopy ? null : (document.createdBy ?? null),
          chatbotId,
          payerAccountId,
        },
        () =>
          resume
            ? this.resumeIndexing(document, batchGate)
            : this.chunkAndIndex(document, extracted, action, batchGate),
      );
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'Unknown ingest failure';
      this.logger.error(`Ingest failed for document ${documentId}: ${message}`);
      await this.documentRepository.update(
        { id: documentId },
        {
          status: KbDocumentStatus.FAILED,
          statusMessage: message,
          ingestStep: KbIngestStep.FAILED,
        },
      );
      // Swallowed rather than rethrown: the failure is already recorded where the admin will see
      // it, and rethrowing would make SQS redeliver a document that will fail identically every
      // time until someone fixes the file. The Retry action re-queues it deliberately.
    }
  }

  /** An assistant that answers from this document, if any (the first, for CR1's attribution). */
  private async creatorOf(chatbotId: string): Promise<number | null> {
    const rows: Array<{ created_by: number | null }> =
      await this.documentRepository.manager.query(
        `SELECT created_by FROM chatbots WHERE id = $1`,
        [chatbotId],
      );
    return rows[0]?.created_by ?? null;
  }

  private async chatbotUsing(documentId: string): Promise<string | null> {
    try {
      const rows: Array<{ chatbot_id: string }> =
        await this.documentRepository.manager.query(
          `SELECT chatbot_id FROM chatbot_documents WHERE document_id = $1 ORDER BY "createdAt" LIMIT 1`,
          [documentId],
        );
      return rows[0]?.chatbot_id ?? null;
    } catch {
      return null;
    }
  }

  /**
   * Extract text, persist it, and hand the whole result to the caller.
   *
   * The page and section spans are returned rather than persisted: they are only meaningful against
   * this exact rawText, so storing them separately would create a second thing that can drift out
   * of sync with the text their offsets refer to. Chunking consumes them in the same pass.
   */
  private async extract(document: KbDocument): Promise<ExtractedDocument> {
    await this.documentRepository.update(
      { id: document.id },
      {
        status: KbDocumentStatus.EXTRACTING,
        statusMessage: null,
        ingestStep: KbIngestStep.READING,
      },
    );

    const buffer = await this.loadSourceBuffer(document);
    const extracted = await extractDocument({
      sourceType: document.sourceType,
      buffer,
      text: document.rawText || undefined,
      sourceUrl: document.sourceUrl ?? undefined,
      headingsInSections: await this.headingAware(document),
    });

    await this.documentRepository.update(
      { id: document.id },
      {
        rawText: extracted.text,
        contentHash: KbIngestService.hash(extracted.text),
        // Stage 5: when the source was last read (staleness, "Read again").
        lastReadAt: new Date(),
        // Only fill in a title or language the admin left blank — never overwrite what they typed.
        ...(document.title.trim()
          ? {}
          : { title: extracted.title ?? 'Untitled' }),
        ...(document.language ? {} : { language: extracted.language ?? null }),
      },
    );

    return extracted;
  }

  /**
   * Whether a pasted document keeps its headings inside their sections (Agents v2 chunk 20a-2):
   * only an onboarded assistant's own documents (crawled pages, Owner notes), which only the v2
   * agent answers from. v1 can still answer for any bot (the platform switch and v2's fallback),
   * so every other document chunks exactly as before.
   */
  private async headingAware(document: KbDocument): Promise<boolean> {
    if (document.sourceType !== KbDocumentSourceType.PASTE) return false;
    if (document.tags?.includes('onboarding')) return true;
    // Assistant book: a book assistant's pasted text re-reads its headings too, so a reindex
    // keeps each heading with its passage instead of re-cutting the bare stored text.
    if (await this.isBookDocument(document)) return true;
    if (!document.ownerChatbotId) return false;
    const rows = await this.documentRepository.manager.query<
      { safety_pack: string | null }[]
    >(`SELECT safety_pack FROM chatbots WHERE id = $1`, [
      document.ownerChatbotId,
    ]);
    return Boolean(rows[0]?.safety_pack);
  }

  /** Whether the document's assistant has the knowledge book on (P2). Never throws. */
  private async isBookDocument(document: KbDocument): Promise<boolean> {
    if (!this.chaptering) return false;
    return Boolean(
      await this.chaptering.bookOwnerFor(document).catch(() => null),
    );
  }

  /**
   * A document's text with its page spans, read without writing anything (onboarding, chunk 20a,
   * reads an upload for "What we learned"). Re-extracts the file, because page spans are never
   * stored; for a file that's gone, falls back to the stored text with no pages.
   */
  async readForOnboarding(documentId: string): Promise<{
    title: string;
    fileName: string | null;
    ownerChatbotId: string | null;
    extracted: ExtractedDocument;
  } | null> {
    const document = await this.documentRepository.findOne({
      where: { id: documentId },
    });
    if (!document || document.archivedAt) return null;
    let extracted: ExtractedDocument;
    try {
      extracted = await extractDocument({
        sourceType: document.sourceType,
        buffer: await this.loadSourceBuffer(document),
        text: document.rawText || undefined,
        sourceUrl: document.sourceUrl ?? undefined,
      });
    } catch {
      if (!document.rawText) throw new Error('The document could not be read');
      extracted = { text: document.rawText, pages: [], sections: [] };
    }
    return {
      title: document.title,
      fileName: document.fileName ?? null,
      ownerChatbotId: document.ownerChatbotId ?? null,
      extracted,
    };
  }

  private async loadSourceBuffer(
    document: KbDocument,
  ): Promise<Buffer | undefined> {
    const needsFile = [
      KbDocumentSourceType.PDF,
      KbDocumentSourceType.DOCX,
      KbDocumentSourceType.EPUB,
    ].includes(document.sourceType);
    if (!needsFile) return undefined;

    if (!document.fileUrl) {
      throw new Error(
        'The uploaded file is missing from this document — upload it again.',
      );
    }
    const parsed = this.s3Service.parseS3Url(document.fileUrl);
    if (!parsed) {
      throw new Error(
        `The stored file URL could not be parsed, so the file cannot be read back: ${document.fileUrl}`,
      );
    }
    return this.s3Service.getObjectBuffer(parsed);
  }

  /** Chunk the text and push every chunk to the vector index. */
  private async chunkAndIndex(
    document: KbDocument,
    extracted: ExtractedDocument,
    action: 'ingest' | 'reindex',
    batchGate?: () => Promise<boolean>,
  ): Promise<void> {
    await this.documentRepository.update(
      { id: document.id },
      { status: KbDocumentStatus.CHUNKING, ingestStep: KbIngestStep.READING },
    );

    // Sized by the corpus, not by the document: how big a passage should be is a property of
    // what will read it. `corpus` is immutable, so a document's chunks are stable.
    // Assistant book: headings travel with the passage under them and never stand alone, for a
    // document whose assistant has the book on. Everything else cuts exactly as before.
    const chunks = chunkDocument(
      extracted,
      KB_CHUNK_PROFILES[document.corpus],
      {
        headingsWithPassage: await this.isBookDocument(document),
        linePerFact: linePerFact(document),
      },
    );

    if (!chunks.length) {
      throw new Error(
        'This document produced no chunks — it appears to contain no readable prose.',
      );
    }
    if (chunks.length > KB_MAX_CHUNKS_PER_DOCUMENT) {
      // Explicit failure naming the real numbers, never a silent truncation: a truncated document
      // reads as fully indexed while most of it is unsearchable.
      throw new Error(
        `This document produced ${chunks.length.toLocaleString()} chunks, over the ` +
          `${KB_MAX_CHUNKS_PER_DOCUMENT.toLocaleString()} limit. Split it into parts and ` +
          `upload them separately.`,
      );
    }

    // A re-chunk becomes a NEW version. Chunk rows are never edited in place, so the text behind a
    // citation cannot change under a conversation that already quoted it.
    const chunkVersion =
      action === 'reindex' ? document.chunkVersion + 1 : document.chunkVersion;

    const rows = await this.persistChunks(document, chunks, chunkVersion);

    // Assistant book (K3 re-reading): a re-cut passage whose text an author already edited or
    // deleted keeps that decision instead of coming back.
    if (action === 'reindex') {
      await this.chunkRepository.carryOverHandChanges(
        document.id,
        chunkVersion,
      );
    }

    await this.documentRepository.update(
      { id: document.id },
      {
        status: KbDocumentStatus.INDEXING,
        chunkCount: rows.length,
        indexedChunkCount: 0,
        chunkVersion,
      },
    );

    // Assistant book (P2): file the chunks into chapters, between chunking and embedding.
    await this.chapterIfBook({ ...document, chunkVersion }, rows);

    // Delete the OLD generation's vectors before writing the new ones.
    //
    // This ordering is deliberate and it accepts a brief window where the document is not
    // retrievable. The alternative — write new, then delete old — has a window where BOTH
    // generations are retrievable, and a duplicated passage produces a confidently wrong citation
    // to text the document no longer contains. A missing passage merely produces an honest decline.
    await this.deleteVectors(document.id, document.corpus);

    await this.documentRepository.update(
      { id: document.id },
      { ingestStep: KbIngestStep.INDEXING },
    );
    const live = await this.liveRows(document.id, chunkVersion);
    const outcome = await this.indexChunks(
      document,
      live,
      chunkVersion,
      batchGate,
    );

    if (action === 'reindex') {
      await this.chunkRepository.deleteOtherVersions(document.id, chunkVersion);
    }

    await this.finishIndexing(document, live.length, outcome, chunkVersion);
  }

  /**
   * Assistant book (K1, K3): pick up a job whose chunks were already saved: chapter them if that
   * step did not finish, then index only what is not indexed yet. Nothing is deleted first: the
   * vectors already written are this same version's.
   */
  private async resumeIndexing(
    document: KbDocument,
    batchGate?: () => Promise<boolean>,
  ): Promise<void> {
    this.logger.info(
      `Resuming document ${document.id} at ${document.ingestStep} (version ${document.chunkVersion})`,
    );
    const rows = await this.chunkRepository.find({
      where: { documentId: document.id, chunkVersion: document.chunkVersion },
      order: { chunkIndex: 'ASC' },
    });
    if (
      document.ingestStep === KbIngestStep.CHAPTERING ||
      rows.some((r) => !r.chapterId)
    ) {
      await this.chapterIfBook(document, rows);
    }
    await this.documentRepository.update(
      { id: document.id },
      { status: KbDocumentStatus.INDEXING, ingestStep: KbIngestStep.INDEXING },
    );
    const live = await this.liveRows(document.id, document.chunkVersion);
    const pending = await this.chunkRepository.findPendingForDocument(
      document.id,
      document.chunkVersion,
    );
    const pendingIds = new Set(pending.map((p) => p.id));
    const outcome = await this.indexChunks(
      document,
      live.filter((r) => pendingIds.has(r.id)),
      document.chunkVersion,
      batchGate,
    );
    await this.finishIndexing(
      document,
      live.length,
      outcome,
      document.chunkVersion,
    );
  }

  /** The rows that answer: live ones (not boilerplate, superseded or deleted). */
  private liveRows(documentId: string, chunkVersion: number) {
    return this.chunkRepository.find({
      where: { documentId, chunkVersion, state: KbChunkState.LIVE },
      order: { chunkIndex: 'ASC' },
    });
  }

  private async finishIndexing(
    document: KbDocument,
    total: number,
    outcome: { paused: boolean },
    chunkVersion: number,
  ): Promise<void> {
    const indexed = await this.chunkRepository.countIndexed(
      document.id,
      chunkVersion,
    );
    if (outcome.paused) {
      // X3: waiting for credits, never failed. The paused-documents sweep resumes it from here.
      await this.documentRepository.update(
        { id: document.id },
        {
          indexedChunkCount: indexed,
          status: KbDocumentStatus.PENDING,
          statusMessage:
            KB_PAUSED_MESSAGES[creditPauseKind('free_balance_empty')],
          ingestStep: KbIngestStep.INDEXING,
        },
      );
      this.logger.info(
        `Document ${document.id} paused at ${indexed}/${total} chunk(s): credits`,
      );
      return;
    }
    const failed = total - indexed;
    await this.documentRepository.update(
      { id: document.id },
      {
        indexedChunkCount: indexed,
        status: failed ? KbDocumentStatus.FAILED : KbDocumentStatus.INDEXED,
        statusMessage: failed
          ? `${indexed} of ${total} passages indexed; ${failed} failed. ` +
            `Use Retry to index the rest.`
          : null,
        ingestStep: failed ? KbIngestStep.FAILED : KbIngestStep.READY,
      },
    );

    this.logger.info(
      `Document ${document.id} indexed ${indexed}/${total} chunk(s) at version ${chunkVersion}`,
    );
  }

  /**
   * Assistant book (P2): when the document's assistant has the knowledge book on, file its chunks
   * into chapters and keep the after-upload summary. Without the flag, nothing changes. A failure
   * here never fails the ingest: the chunks index with no chapter, as before the book.
   */
  private async chapterIfBook(
    document: KbDocument,
    rows: Array<{
      id: string;
      chunkIndex: number;
      text: string;
      textHash: string;
    }>,
  ): Promise<void> {
    if (!this.chaptering) return;
    const chatbotId = await this.chaptering
      .bookOwnerFor(document)
      .catch(() => null);
    if (!chatbotId) return;
    await this.documentRepository.update(
      { id: document.id },
      { ingestStep: KbIngestStep.CHAPTERING },
    );
    try {
      const summary = await this.chaptering.chapterDocument(
        chatbotId,
        document,
        rows,
      );
      await this.documentRepository.update(
        { id: document.id },
        {
          bookSummary: {
            ...summary,
            at: new Date().toISOString(),
          } as Record<string, any> as never,
          ...(document.language ? {} : { language: summary.language }),
        },
      );
      await this.changeLog?.record({
        chatbotId,
        userId: null,
        kind: 'source_chaptered',
        origin: ChangeOrigin.UPLOAD,
        summary: `Read “${document.title}” into ${
          summary.newChapters.length + summary.reusedChapters.length
        } chapter(s)`,
        subject: { documentId: document.id },
        after: {
          newChapters: summary.newChapters.map((c) => c.id),
          reusedChapters: summary.reusedChapters.map((c) => c.id),
        },
      });
    } catch (error) {
      this.logger.warn(
        `Chaptering failed for document ${document.id}; indexing without chapters: ${
          error instanceof Error ? error.message : 'unknown error'
        }`,
      );
    }
  }

  // ── Assistant book (P7): the one-off migration's staged version ──

  /**
   * Read one document into an assistant's book as a STAGED version, beside the version that
   * answers today (plan P7, story X1). The same cut a book Re-sync makes (headings travel with
   * their passage; pasted text re-reads its headings from the stored text), chaptered under
   * `chatbotId` whether or not its flag is on yet, and embedded with `state = staged`, so nothing
   * a customer sees changes until `KbBookMigrationService` flips the versions.
   *
   * What a Re-sync does that this does NOT: fetch a web page or file again (only the stored text
   * is read, so nothing on the live row changes and a site that is down cannot fail it), delete
   * the old version's vectors or rows (the rollback needs them), touch the document row, or ask
   * the credits gate. It runs as Ally's cost (`allyPaidKind`): no creator, no payer, never the
   * assistant's credits.
   *
   * Resumable: given the version a previous attempt staged, it chapters what was not chaptered
   * and indexes only what is not indexed yet.
   *
   * P9 (a live regroup) passes `options`: `payer` makes it the author's usage (indexing, their
   * creator and paying account; the caller has asked the credits gate) instead of Ally's, and
   * `mapState: 'staged'` files the passages under the NEW chapter map being built, never the live
   * one. Without options: exactly the P7 behaviour.
   */
  async stageBookVersion(
    documentId: string,
    chatbotId: string,
    resumeVersion?: number | null,
    options: {
      payer?: { creatorUserId: number | null; payerAccountId: string | null };
      mapState?: 'live' | 'staged';
      runPrefix?: string;
    } = {},
  ): Promise<{
    version: number;
    chunks: number;
    live: number;
    indexed: number;
    summary: Record<string, unknown> | null;
  }> {
    const document = await this.documentRepository.findOne({
      where: { id: documentId },
    });
    if (!document) throw new Error('The document no longer exists.');
    if (document.archivedAt) throw new Error('The document is archived.');
    if (document.sourceType === KbDocumentSourceType.MANUAL) {
      throw new Error('Passages typed by hand are not re-read.');
    }
    if (!document.rawText?.trim()) {
      throw new Error('The document has no stored text to read again.');
    }

    const existing = resumeVersion
      ? await this.chunkRepository.find({
          where: { documentId, chunkVersion: resumeVersion },
          order: { chunkIndex: 'ASC' },
        })
      : [];
    let version: number;
    if (existing.length) {
      version = resumeVersion!;
    } else {
      const [{ max }] = (await this.documentRepository.manager.query(
        `SELECT COALESCE(MAX(chunk_version), 0) AS max FROM kb_document_chunks WHERE document_id = $1`,
        [documentId],
      )) as Array<{ max: number | string }>;
      version = Math.max(Number(max), document.chunkVersion) + 1;
    }

    const runId = `${options.runPrefix ?? 'book-migration'}:${document.id}:${version}`;
    return usageContext.run(
      options.payer
        ? {
            runId,
            channel: UsageChannel.OWNER,
            runKind: UsageKind.INDEXING,
            creatorUserId: options.payer.creatorUserId,
            payerAccountId: options.payer.payerAccountId,
            chatbotId,
          }
        : {
            runId,
            channel: UsageChannel.OWNER,
            runKind: UsageKind.TEMPLATE_INDEX,
            allyPaidKind: UsageKind.TEMPLATE_INDEX,
            creatorUserId: null,
            payerAccountId: null,
            chatbotId,
          },
      async () => {
        let rows = existing;
        let summary: Record<string, unknown> | null = null;
        if (!rows.length) {
          const extracted: ExtractedDocument =
            document.sourceType === KbDocumentSourceType.PASTE
              ? await extractDocument({
                  sourceType: KbDocumentSourceType.PASTE,
                  text: document.rawText,
                  headingsInSections: true,
                })
              : { text: document.rawText, pages: [], sections: [] };
          const chunks = chunkDocument(
            extracted,
            KB_CHUNK_PROFILES[document.corpus],
            { headingsWithPassage: true, linePerFact: linePerFact(document) },
          );
          if (!chunks.length) {
            throw new Error('The stored text produced no passages.');
          }
          if (chunks.length > KB_MAX_CHUNKS_PER_DOCUMENT) {
            throw new Error(
              `The stored text produced ${chunks.length} passages, over the ${KB_MAX_CHUNKS_PER_DOCUMENT} limit.`,
            );
          }
          rows = await this.persistChunks(document, chunks, version);
          await this.chunkRepository.carryOverHandChanges(document.id, version);
        }
        if (!this.chaptering) throw new Error('Chaptering is not wired.');
        if (rows.some((r) => !r.chapterId)) {
          summary = (await this.chaptering.chapterDocument(
            chatbotId,
            document,
            rows,
            { mapState: options.mapState ?? 'live' },
          )) as unknown as Record<string, unknown>;
        }
        const live = await this.liveRows(document.id, version);
        const pending = new Set(
          (
            await this.chunkRepository.findPendingForDocument(
              document.id,
              version,
            )
          ).map((r) => r.id),
        );
        await this.indexChunks(
          document,
          live.filter((r) => pending.has(r.id)),
          version,
          undefined,
          'staged',
        );
        return {
          version,
          chunks: rows.length,
          live: live.length,
          indexed: await this.chunkRepository.countIndexed(
            document.id,
            version,
          ),
          summary,
        };
      },
    );
  }

  /**
   * Assistant book (P9): embed given rows of one document's version as `staged` (a live
   * regroup's copy of the "typed by hand" passages under their new chapters). Never touches the
   * live version or the document row. The caller sets the usage context (the author's credits).
   * Returns how many of the rows are indexed.
   */
  async stageRows(
    documentId: string,
    rowIds: string[],
    version: number,
  ): Promise<number> {
    if (!rowIds.length) return 0;
    const document = await this.documentRepository.findOne({
      where: { id: documentId },
    });
    if (!document) throw new Error('The document no longer exists.');
    const rows = await this.chunkRepository.find({
      where: {
        id: In(rowIds),
        documentId,
        chunkVersion: version,
        state: KbChunkState.LIVE,
      },
      order: { chunkIndex: 'ASC' },
    });
    const pending = rows.filter(
      (r) => r.uploadStatus !== KbChunkUploadStatus.SUCCESS,
    );
    await this.indexChunks(document, pending, version, undefined, 'staged');
    return this.chunkRepository.count({
      where: {
        id: In(rows.map((r) => r.id)),
        uploadStatus: KbChunkUploadStatus.SUCCESS,
      },
    });
  }

  // ── Assistant book (X3): hand-typed chunks, indexed one by one ──

  /**
   * Index chunks saved by hand (a new chunk or an edit). With no credits they are kept as
   * `paused` (they still show, and full-text search finds them) and a paused job resumes them.
   * Returns how many were indexed.
   */
  async indexChunkRows(
    chatbotId: string,
    chunkIds: string[],
    creatorUserId: number | null,
  ): Promise<{ indexed: number; paused: boolean }> {
    if (!chunkIds.length) return { indexed: 0, paused: false };
    let payerAccountId: string | null = null;
    if (this.limits) {
      const gate = await this.limits.backgroundGate({
        kind: BOOK_CHUNKS_JOB,
        subjectId: chatbotId,
        creatorUserId,
        chatbotId,
        runKey: `book-chunks:${chatbotId}:${chunkIds.join(',').slice(0, 200)}`,
        ownerRunKind: 'indexing',
        payload: { chatbotId },
      });
      if (!gate.ok) {
        await this.chunkRepository.update(
          { id: In(chunkIds) },
          { uploadStatus: KbChunkUploadStatus.PAUSED, uploadError: null },
        );
        return { indexed: 0, paused: true };
      }
      payerAccountId = gate.accountId;
    }
    const rows = await this.chunkRepository.find({
      where: { id: In(chunkIds), state: KbChunkState.LIVE },
    });
    let indexed = 0;
    const byDocument = new Map<string, typeof rows>();
    for (const row of rows) {
      byDocument.set(row.documentId, [
        ...(byDocument.get(row.documentId) ?? []),
        row,
      ]);
    }
    for (const [documentId, docRows] of byDocument) {
      const document = await this.documentRepository.findOne({
        where: { id: documentId },
      });
      if (!document || document.archivedAt) continue;
      await usageContext.run(
        {
          runId: `book-chunks:${chatbotId}:${docRows
            .map((r) => r.id)
            .join(',')
            .slice(0, 120)}`,
          channel: UsageChannel.OWNER,
          runKind: UsageKind.INDEXING,
          creatorUserId,
          chatbotId,
          payerAccountId,
        },
        () => this.indexChunks(document, docRows, document.chunkVersion),
      );
      indexed += await this.chunkRepository.count({
        where: {
          id: In(docRows.map((r) => r.id)),
          uploadStatus: KbChunkUploadStatus.SUCCESS,
        },
      });
    }
    return { indexed, paused: false };
  }

  /**
   * MESH3: write one document's live passages to another embedding model's collection (the
   * knowledge re-read). Billed as indexing to the document's creator, like a re-index (CR1).
   */
  async reindexForModel(
    documentId: string,
    model: string,
    /** The bot the re-read is for: its creator pays, as for its own re-index. */
    chatbotId?: string,
  ): Promise<{ passages: number; failed: number }> {
    const result = { passages: 0, failed: 0 };
    const document = await this.documentRepository.findOne({
      where: { id: documentId },
    });
    if (!document || document.archivedAt) return result;
    const rows = await this.chunkRepository.find({
      where: { documentId, state: KbChunkState.LIVE },
      order: { chunkIndex: 'ASC' },
    });
    if (!rows.length) return result;
    await usageContext.run(
      {
        runId: `reread:${model}:${documentId}`,
        channel: UsageChannel.OWNER,
        runKind: UsageKind.INDEXING,
        creatorUserId: chatbotId
          ? await this.creatorOf(chatbotId)
          : (document.createdBy ?? null),
        chatbotId: chatbotId ?? (await this.chatbotUsing(documentId)),
      },
      () =>
        this.indexChunks(
          document,
          rows,
          document.chunkVersion,
          undefined,
          'live',
          { model, result },
        ),
    );
    return result;
  }

  /** X3: index an assistant's chunks still waiting for credits (the paused job's resume). */
  async indexWaitingChunks(chatbotId: string): Promise<number> {
    const rows: Array<{ id: string; created_by: number | null }> =
      await this.documentRepository.query(
        `SELECT c.id, d.created_by FROM kb_document_chunks c
           JOIN kb_documents d ON d.id = c.document_id AND d.archived_at IS NULL
           JOIN chatbot_documents cd ON cd.document_id = d.id AND cd.chatbot_id = $1
          WHERE c.upload_status = $2 AND c.state = $3
          LIMIT 500`,
        [chatbotId, KbChunkUploadStatus.PAUSED, KbChunkState.LIVE],
      );
    if (!rows.length) return 0;
    const result = await this.indexChunkRows(
      chatbotId,
      rows.map((r) => r.id),
      rows[0].created_by ?? null,
    );
    return result.indexed;
  }

  /** X3: the retry sweep, for paused chunks whose job row is gone. Safe to repeat. */
  async sweepWaitingChunks(limit = 50): Promise<number> {
    const bots: Array<{ chatbot_id: string }> =
      await this.documentRepository.query(
        `SELECT DISTINCT cd.chatbot_id FROM kb_document_chunks c
         JOIN chatbot_documents cd ON cd.document_id = c.document_id
        WHERE c.upload_status = $1 AND c.state = $2
          AND NOT EXISTS (SELECT 1 FROM credit_paused_jobs j
                           WHERE j.kind = $3 AND j.subject_id = cd.chatbot_id::text)
        LIMIT $4`,
        [KbChunkUploadStatus.PAUSED, KbChunkState.LIVE, BOOK_CHUNKS_JOB, limit],
      );
    let n = 0;
    for (const bot of bots) n += await this.indexWaitingChunks(bot.chatbot_id);
    return n;
  }

  private async persistChunks(
    document: KbDocument,
    chunks: Chunk[],
    chunkVersion: number,
  ) {
    const entities = chunks.map((chunk) =>
      this.chunkRepository.create({
        documentId: document.id,
        chunkIndex: chunk.chunkIndex,
        text: chunk.text,
        charStart: chunk.charStart,
        charEnd: chunk.charEnd,
        pageFrom: chunk.pageFrom,
        pageTo: chunk.pageTo,
        sectionPath: chunk.sectionPath,
        tokenCount: chunk.tokenCount,
        textHash: KbIngestService.hash(chunk.text),
        uploadStatus: KbChunkUploadStatus.PENDING,
        chunkVersion,
      }),
    );
    // Chunked save: a single insert of 3000 rows can exceed the driver's parameter limit.
    const saved = [];
    for (let i = 0; i < entities.length; i += 500) {
      saved.push(
        ...(await this.chunkRepository.save(entities.slice(i, i + 500))),
      );
    }
    return saved;
  }

  private async deleteVectors(
    documentId: string,
    corpus: KbCorpus,
  ): Promise<void> {
    try {
      await this.aiService.deleteKnowledgeChunksByDocument(documentId, corpus);
    } catch (error) {
      // Surfaced, not swallowed: proceeding to write the new generation while the old one may
      // still be live is exactly the double-retrieval case the ordering above exists to avoid.
      throw new Error(
        `Could not clear the previous version from the search index, so indexing was stopped ` +
          `to avoid serving two versions of the same passage: ${
            error instanceof Error ? error.message : 'unknown error'
          }`,
      );
    }
  }

  /**
   * Push chunks in batches, recording per-chunk outcomes. `batchGate` (X3) is asked before every
   * batch after the first; when it refuses, the rest wait for credits (`paused`).
   */
  private async indexChunks(
    document: KbDocument,
    rows: { id: string; [key: string]: any }[],
    chunkVersion: number,
    batchGate?: () => Promise<boolean>,
    // Assistant book (P7): the migration writes its version `staged`, out of retrieval until
    // the cutover flips it. Everything else writes `live`, as before.
    state: 'live' | 'staged' = 'live',
    /**
     * MESH3: write these passages to one other embedding model's collection only (a re-read),
     * counting into `only.result`. Postgres's indexing status is 3-small's and is left alone.
     */
    only?: { model: string; result: { passages: number; failed: number } },
  ): Promise<{ paused: boolean }> {
    // MESH3: the models other than 3-small that bots read this document with. Each write here is
    // mirrored to them, so an edit reaches a bot reading 3-large too. None while the recipe is off.
    const mirrors = only
      ? []
      : await embeddingMirrorsFor(
          this.documentRepository.manager,
          document.id,
        ).catch(() => [] as string[]);
    // Assistant book (P2): each chunk is embedded with its chapter's title.
    const chapterIds = [
      ...new Set(rows.map((r) => r.chapterId).filter(Boolean)),
    ];
    const chapters = chapterIds.length
      ? await this.documentRepository.manager
          .getRepository(KbChapter)
          .find({ where: { id: In(chapterIds as string[]) } })
      : [];
    const titleOf = new Map(chapters.map((c) => [c.id, c.title]));
    // An edit lives in the "typed by hand" source but is cited as the document it came from.
    const sourceIds = [
      ...new Set(rows.map((r) => r.sourceDocumentId).filter(Boolean)),
    ] as string[];
    const sourceTitle = new Map(
      sourceIds.length
        ? (
            await this.documentRepository.find({
              where: { id: In(sourceIds) },
              select: ['id', 'title'],
            })
          ).map((d) => [d.id, d.title])
        : [],
    );

    // The audience is read ONCE and stamped onto every chunk of this generation. Read here
    // rather than passed in because ingest runs on a queue, potentially minutes after the
    // document was created — the audience as it stands now is the correct one, and a value
    // captured at enqueue time would be stale for exactly the admin who fixed a mis-targeted
    // document while it was still processing.
    const tenantIds = document.isGlobal
      ? []
      : await this.documentTenantRepository.tenantIdsForDocument(document.id);

    for (let i = 0; i < rows.length; i += KB_INDEX_BATCH_SIZE) {
      if (i > 0 && batchGate && !(await batchGate().catch(() => true))) {
        return { paused: true };
      }
      const batch = rows.slice(i, i + KB_INDEX_BATCH_SIZE);
      const items: KnowledgeChunkItemRequest[] = batch.map((row) => ({
        chunk_id: row.id,
        document_id: document.id,
        document_title:
          (row.sourceDocumentId && sourceTitle.get(row.sourceDocumentId)) ||
          document.title,
        chunk_index: row.chunkIndex,
        text: row.text,
        char_start: row.charStart,
        char_end: row.charEnd,
        page_from: row.pageFrom,
        page_to: row.pageTo,
        section_path: row.sectionPath ?? '',
        source_url: document.sourceUrl ?? '',
        language: document.language ?? '',
        tags: document.tags ?? [],
        token_count: row.tokenCount,
        is_global: document.isGlobal,
        tenant_ids: tenantIds,
        chapter_id: row.chapterId ?? '',
        chapter_title: row.chapterId ? (titleOf.get(row.chapterId) ?? '') : '',
        chunk_version: row.chunkVersion ?? chunkVersion,
        state,
      }));

      if (only) {
        const response = await this.aiService
          .bulkUpsertKnowledgeChunks({ items }, document.corpus, only.model)
          .catch(() => null);
        only.result.passages += response?.succeeded.length ?? 0;
        only.result.failed += response ? response.failed.length : items.length;
        continue;
      }

      try {
        const response = await this.aiService.bulkUpsertKnowledgeChunks(
          { items },
          document.corpus,
        );
        for (const model of mirrors) {
          const mirrored = await this.aiService
            .bulkUpsertKnowledgeChunks({ items }, document.corpus, model)
            .catch(() => null);
          if (!mirrored || mirrored.failed.length) {
            // Never a half-current 3-large: its bots read 3-small until it is re-read.
            await markEmbeddingStale(
              this.documentRepository.manager,
              document.id,
              model,
            ).catch(() => undefined);
          }
        }
        await this.chunkRepository.markIndexed(
          response.succeeded.map((s) => s.chunk_id),
        );
        if (response.failed.length) {
          await this.chunkRepository.markFailed(
            response.failed.map((f) => ({
              chunkId: f.chunk_id,
              error: f.error,
            })),
          );
        }
      } catch (error) {
        // A whole-batch transport failure is recorded per chunk so the retry path knows exactly
        // which passages are still missing rather than starting the document over.
        const message =
          error instanceof Error ? error.message : 'unknown indexing error';
        await this.chunkRepository.markFailed(
          batch.map((row) => ({ chunkId: row.id, error: message })),
        );
        this.logger.error(
          `Indexing batch failed for document ${document.id}: ${message}`,
        );
      }

      // Progress is written per batch, not at the end, so the admin sees 128/500 while it runs.
      const indexedSoFar = await this.chunkRepository.countIndexed(
        document.id,
        chunkVersion,
      );
      await this.documentRepository.update(
        { id: document.id },
        { indexedChunkCount: indexedSoFar },
      );
    }

    return { paused: false };
  }
}
