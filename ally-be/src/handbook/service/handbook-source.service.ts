import { randomUUID } from 'crypto';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import { S3Service } from 'src/aws/service/s3.service';
import {
  HANDBOOK_ALIAS_MAX_LENGTH,
  HANDBOOK_CONTENT_TYPES,
  HANDBOOK_MAX_FILE_BYTES,
  HANDBOOK_TEMP_PREFIX,
  HANDBOOK_UPLOAD_URL_TTL_SECONDS,
} from '../constants/handbook.constants';
import { Handbook } from '../entity/handbook.entity';
import { HandbookSource } from '../entity/handbook-source.entity';
import { HANDBOOK_WAITING_MESSAGE } from '../constants/handbook-generation.constants';
import {
  HandbookErrorCode,
  HandbookFileType,
  HandbookSourceStatus,
} from '../enum/handbook.enum';
import { HandbookIngestService } from './handbook-ingest.service';
import { HandbookQueueService } from './handbook-queue.service';

export interface HandbookSourceView {
  id: string;
  /** `Document 014`: the only name a document has. */
  label: string;
  alias: string | null;
  fileType: string;
  pages: number | null;
  sizeBytes: number;
  status: HandbookSourceStatus;
  errorCode: string | null;
  duplicateOfLabel: string | null;
  noteCount: number;
  /**
   * Null until a finished update has considered the document: its key points are then in a chapter
   * or deliberately left waiting (see `keyPointsWaiting`). The version is the one live at the time.
   */
  includedInVersion: string | null;
  /** Key points of this document that no chapter took in yet (only once it was considered). */
  keyPointsWaiting: number;
  /** The file is still waiting, so Retry is possible. */
  canRetry: boolean;
  createdAt: string;
}

export interface HandbookOverview {
  slug: string;
  title: string;
  visibility: string;
  documents: number;
  reading: number;
  ready: number;
  failed: number;
  /** Ready documents no finished update has considered yet: an update would have work to look at. */
  pending: number;
  keyPoints: number;
  /**
   * Key points of considered documents that no chapter took in: they wait for more material on
   * their topic. Not a pending update.
   */
  waiting: { keyPoints: number; message: string | null };
  /** What the Overview's one primary button should do. */
  nextStep: 'add_documents' | 'reading' | 'ready';
}

export const labelOf = (n: number): string =>
  `Document ${String(n).padStart(3, '0')}`;

/**
 * Staff-facing document operations. Nothing here ever receives, stores or returns a filename,
 * an embedded title, a file or its text (plans/book-ai §5a): a document is a numbered label plus
 * non-identifying facts, and an optional alias the admin types themselves.
 */
@Injectable()
export class HandbookSourceService {
  constructor(
    @InjectRepository(Handbook) private readonly books: Repository<Handbook>,
    @InjectRepository(HandbookSource)
    private readonly sources: Repository<HandbookSource>,
    private readonly dataSource: DataSource,
    private readonly s3: S3Service,
    private readonly ingest: HandbookIngestService,
    private readonly queue: HandbookQueueService,
  ) {}

  async book(slug: string): Promise<Handbook> {
    const book = await this.books.findOne({ where: { slug } });
    if (!book) throw new NotFoundException('Handbook not found');
    return book;
  }

  /** Step 1 of an upload: reserve a label, hand back a presigned PUT to a RANDOM temp key. */
  async presign(
    slug: string,
    input: { fileType: HandbookFileType; sizeBytes: number },
    userId: number,
  ): Promise<{
    sourceId: string;
    label: string;
    uploadUrl: string;
    contentType: string;
    expiresInSeconds: number;
    maxBytes: number;
  }> {
    const book = await this.book(slug);
    if (!HANDBOOK_CONTENT_TYPES[input.fileType]) {
      throw new BadRequestException('Only PDF and EPUB files can be added.');
    }
    if (input.sizeBytes > HANDBOOK_MAX_FILE_BYTES) {
      throw new BadRequestException(
        `Files can be up to ${HANDBOOK_MAX_FILE_BYTES / 1024 / 1024} MB.`,
      );
    }

    const tempKey = `${HANDBOOK_TEMP_PREFIX}/${book.slug}/${randomUUID()}`;
    const source = await this.dataSource.transaction(async (m) => {
      const res = await m.query(
        `UPDATE "handbooks" SET "label_counter" = "label_counter" + 1, "updated_at" = now()
          WHERE "id" = $1 RETURNING "label_counter"`,
        [book.id],
      );
      const rows = Array.isArray(res[0]) ? res[0] : res;
      const labelNo = Number(rows[0].label_counter);
      return m.save(
        m.create(HandbookSource, {
          handbookId: book.id,
          labelNo,
          fileType: input.fileType,
          sizeBytes: String(input.sizeBytes),
          status: HandbookSourceStatus.UPLOADING,
          tempKey,
          uploadedBy: userId,
        }),
      );
    });

    const uploadUrl = await this.s3.generatePresignedUrl({
      bucket: this.ingest.bucket(),
      key: tempKey,
      operation: 'put',
      expiresIn: HANDBOOK_UPLOAD_URL_TTL_SECONDS,
      contentType: HANDBOOK_CONTENT_TYPES[input.fileType],
    });
    return {
      sourceId: source.id,
      label: labelOf(source.labelNo),
      uploadUrl,
      contentType: HANDBOOK_CONTENT_TYPES[input.fileType],
      expiresInSeconds: HANDBOOK_UPLOAD_URL_TTL_SECONDS,
      maxBytes: HANDBOOK_MAX_FILE_BYTES,
    };
  }

  /** Step 2: the browser finished its PUT. Verify the object, then queue the work. */
  async confirm(slug: string, sourceId: string): Promise<HandbookSourceView> {
    const book = await this.book(slug);
    const source = await this.require(book.id, sourceId);
    if (source.status !== HandbookSourceStatus.UPLOADING || !source.tempKey) {
      throw new ConflictException('This document was already confirmed.');
    }

    let size: number | undefined;
    try {
      const head = await this.s3.getHeadObject({
        bucket: this.ingest.bucket(),
        key: source.tempKey,
      });
      size = head.ContentLength;
    } catch {
      throw new BadRequestException(
        'The upload did not arrive. Please add the file again.',
      );
    }
    if (!size || size > HANDBOOK_MAX_FILE_BYTES) {
      await this.sources.update(
        { id: source.id },
        {
          status: HandbookSourceStatus.FAILED,
          errorCode: HandbookErrorCode.UPLOAD_INCOMPLETE,
        },
      );
      await this.ingest.deleteTempFile(source);
      throw new BadRequestException('That file is empty or too large.');
    }

    await this.dataSource.transaction(async (m) => {
      await m.update(
        HandbookSource,
        { id: source.id },
        { status: HandbookSourceStatus.QUEUED, sizeBytes: String(size) },
      );
      await m.query(
        `INSERT INTO "handbook_jobs" ("handbook_id", "type", "source_id") VALUES ($1, 'distil', $2)`,
        [book.id, source.id],
      );
    });
    return this.viewById(book.id, sourceId);
  }

  async list(
    slug: string,
    includeRemoved = false,
  ): Promise<HandbookSourceView[]> {
    const book = await this.book(slug);
    const rows = await this.sources.find({
      where: { handbookId: book.id },
      order: { labelNo: 'DESC' },
    });
    const waiting = await this.waitingBySource(book.id);
    return rows
      .filter(
        (r) => includeRemoved || r.status !== HandbookSourceStatus.REMOVED,
      )
      .map((r) => this.view(r, waiting.get(r.id) ?? 0));
  }

  async overview(slug: string): Promise<HandbookOverview> {
    const book = await this.book(slug);
    const [row] = await this.dataSource.query(
      `SELECT
         count(*) FILTER (WHERE "status" <> 'removed')::int AS documents,
         count(*) FILTER (WHERE "status" IN ('queued','reading','uploading'))::int AS reading,
         count(*) FILTER (WHERE "status" = 'ready')::int AS ready,
         count(*) FILTER (WHERE "status" = 'failed')::int AS failed,
         count(*) FILTER (WHERE "status" = 'ready' AND "included_in_version" IS NULL)::int AS pending,
         coalesce(sum("note_count") FILTER (WHERE "status" = 'ready'), 0)::int AS "keyPoints"
       FROM "handbook_sources" WHERE "handbook_id" = $1`,
      [book.id],
    );
    const waitingKeyPoints = [
      ...(await this.waitingBySource(book.id)).values(),
    ].reduce((a, n) => a + n, 0);
    const nextStep: HandbookOverview['nextStep'] =
      row.documents === 0
        ? 'add_documents'
        : row.reading > 0
          ? 'reading'
          : row.ready > 0
            ? 'ready'
            : 'add_documents';
    return {
      slug: book.slug,
      title: book.title,
      visibility: book.visibility,
      documents: row.documents,
      reading: row.reading,
      ready: row.ready,
      failed: row.failed,
      pending: row.pending,
      keyPoints: row.keyPoints,
      waiting: {
        keyPoints: waitingKeyPoints,
        message: waitingKeyPoints > 0 ? HANDBOOK_WAITING_MESSAGE : null,
      },
      nextStep,
    };
  }

  /**
   * Key points no active chapter holds, per document, for documents an update has already
   * considered. A document nothing has considered yet is "new", not "waiting".
   */
  private async waitingBySource(
    handbookId: string,
  ): Promise<Map<string, number>> {
    const rows = await this.dataSource.query(
      `SELECT n."source_id" AS "id", count(*)::int AS "c"
         FROM "handbook_notes" n
         JOIN "handbook_sources" s ON s."id" = n."source_id"
        WHERE n."handbook_id" = $1 AND s."status" = 'ready' AND s."included_in_version" IS NOT NULL
          AND NOT EXISTS (
            SELECT 1 FROM "handbook_node_notes" nn
              JOIN "handbook_nodes" hn ON hn."id" = nn."node_id" AND hn."status" = 'active'
             WHERE nn."note_id" = n."id")
        GROUP BY n."source_id"`,
      [handbookId],
    );
    return new Map(
      (rows as { id: string; c: number }[]).map((r) => [r.id, Number(r.c)]),
    );
  }

  private async viewById(
    handbookId: string,
    id: string,
  ): Promise<HandbookSourceView> {
    const source = await this.require(handbookId, id);
    const waiting = await this.waitingBySource(handbookId);
    return this.view(source, waiting.get(source.id) ?? 0);
  }

  async setAlias(
    slug: string,
    sourceId: string,
    alias: string | null | undefined,
  ): Promise<HandbookSourceView> {
    const book = await this.book(slug);
    const source = await this.require(book.id, sourceId);
    const cleaned = (alias ?? '').replace(/\s+/g, ' ').trim();
    if (cleaned.length > HANDBOOK_ALIAS_MAX_LENGTH) {
      throw new BadRequestException(
        `Keep the alias to ${HANDBOOK_ALIAS_MAX_LENGTH} characters.`,
      );
    }
    await this.sources.update({ id: source.id }, { alias: cleaned || null });
    return this.viewById(book.id, sourceId);
  }

  /** Retry a document whose file is still waiting (a failure that was not about its content). */
  async retry(slug: string, sourceId: string): Promise<HandbookSourceView> {
    const book = await this.book(slug);
    const source = await this.require(book.id, sourceId);
    if (source.status !== HandbookSourceStatus.FAILED || !source.tempKey) {
      throw new ConflictException(
        'This document cannot be retried. Add the file again.',
      );
    }
    await this.dataSource.transaction(async (m) => {
      await m.update(
        HandbookSource,
        { id: source.id },
        { status: HandbookSourceStatus.QUEUED, errorCode: null },
      );
      await m.query(
        `INSERT INTO "handbook_jobs" ("handbook_id", "type", "source_id") VALUES ($1, 'distil', $2)`,
        [book.id, source.id],
      );
    });
    return this.viewById(book.id, sourceId);
  }

  /**
   * Remove a document: its key points are deleted and any waiting file with them. Irreversible, since
   * no file is kept: to bring it back, add it again. The hash is cleared so that works.
   */
  async remove(
    slug: string,
    sourceId: string,
  ): Promise<{ removedKeyPoints: number }> {
    const book = await this.book(slug);
    const source = await this.require(book.id, sourceId);
    if (source.status === HandbookSourceStatus.REMOVED) {
      return { removedKeyPoints: 0 };
    }
    const removed = await this.dataSource.transaction(async (m) => {
      await m.query(
        `UPDATE "handbook_jobs" SET "status" = 'failed', "lease_until" = NULL, "updated_at" = now()
          WHERE "source_id" = $1 AND "status" IN ('queued', 'running')`,
        [source.id],
      );
      const del = await m.query(
        `DELETE FROM "handbook_notes" WHERE "source_id" = $1 RETURNING 1`,
        [source.id],
      );
      const n = Array.isArray(del[0]) ? del[0].length : del.length;
      await m.update(
        HandbookSource,
        { id: source.id },
        {
          status: HandbookSourceStatus.REMOVED,
          alias: null,
          sha256: null,
          errorCode: null,
          noteCount: 0,
        },
      );
      return n;
    });
    await this.ingest.deleteTempFile(source);
    return { removedKeyPoints: removed };
  }

  private async require(
    handbookId: string,
    id: string,
  ): Promise<HandbookSource> {
    const source = await this.sources.findOne({ where: { id, handbookId } });
    if (!source) throw new NotFoundException('Document not found');
    return source;
  }

  private view(s: HandbookSource, waiting = 0): HandbookSourceView {
    return {
      id: s.id,
      label: labelOf(s.labelNo),
      alias: s.alias ?? null,
      fileType: s.fileType,
      pages: s.pages ?? null,
      sizeBytes: Number(s.sizeBytes),
      status: s.status,
      errorCode: s.errorCode ?? null,
      duplicateOfLabel: s.duplicateOfLabel ? labelOf(s.duplicateOfLabel) : null,
      noteCount: s.noteCount,
      includedInVersion: s.includedInVersion ?? null,
      keyPointsWaiting: waiting,
      canRetry: s.status === HandbookSourceStatus.FAILED && !!s.tempKey,
      createdAt: s.createdAt.toISOString(),
    };
  }
}
