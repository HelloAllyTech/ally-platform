import { createHash } from 'crypto';
import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, In, Repository } from 'typeorm';
import { S3Service } from 'src/aws/service/s3.service';
import { AppConfigService } from 'src/config/config.service';
import { ConfigurationException } from 'src/exception/configuration.exception';
import { extractEpub } from 'src/knowledge-base/extractor/epub.extractor';
import { extractPdf } from 'src/knowledge-base/extractor/pdf.extractor';
import type { ExtractedDocument } from 'src/knowledge-base/extractor/extracted-document.type';
import {
  HANDBOOK_MAX_EXTRACTED_CHARS,
  HANDBOOK_MAX_SKIPPED_CHUNK_SHARE,
  HANDBOOK_MIN_CHARS_PER_PAGE,
  HANDBOOK_MIN_TOTAL_CHARS,
} from '../constants/handbook.constants';
import { HandbookSource } from '../entity/handbook-source.entity';
import { HandbookErrorCode, HandbookSourceStatus } from '../enum/handbook.enum';
import { chunkDocument } from '../util/chunk.util';
import {
  classifyExtractorError,
  HandbookProcessingError,
  isTerminal,
} from '../util/handbook-error.util';
import { toBuffer } from '../util/vector.util';
import { HandbookDistilService } from './handbook-distil.service';
import { HandbookEmbeddingService } from './handbook-embedding.service';

/** A failed file is kept this long so staff can press Retry after a transient outage. */
export const HANDBOOK_FAILED_FILE_KEEP_MS = 24 * 60 * 60 * 1000;

/**
 * Turns one uploaded file into paraphrased key points, then deletes the file.
 *
 * Confidentiality (plans/book-ai §5a) shapes every line here:
 *  - the filename never reaches the server, so there is none to store or log;
 *  - the embedded title/author fields the extractors expose are never read;
 *  - extracted text and chunks live in local variables only;
 *  - failures are mapped to a fixed `HandbookErrorCode`; exception messages are never logged or kept,
 *    because a parser or model message can echo document text;
 *  - the uploaded object is deleted as soon as the outcome is final.
 */
@Injectable()
export class HandbookIngestService {
  private readonly logger = new Logger(HandbookIngestService.name);

  constructor(
    @InjectRepository(HandbookSource)
    private readonly sources: Repository<HandbookSource>,
    private readonly dataSource: DataSource,
    private readonly s3: S3Service,
    private readonly config: AppConfigService,
    private readonly distiller: HandbookDistilService,
    private readonly embedder: HandbookEmbeddingService,
  ) {}

  bucket(): string {
    const bucket = this.config.s3.audioBucket;
    if (!bucket) {
      throw new ConfigurationException(
        'AUDIO_STORAGE_S3_BUCKET is not set; handbook uploads have nowhere private to wait.',
      );
    }
    return bucket;
  }

  async process(sourceId: string): Promise<void> {
    const source = await this.sources.findOne({ where: { id: sourceId } });
    if (!source) return;

    if (source.status === HandbookSourceStatus.REMOVED) {
      await this.deleteTempFile(source);
      return;
    }
    if (
      source.status !== HandbookSourceStatus.QUEUED &&
      source.status !== HandbookSourceStatus.READING
    ) {
      return;
    }
    if (!source.tempKey) {
      throw new HandbookProcessingError(HandbookErrorCode.UPLOAD_INCOMPLETE);
    }

    await this.sources.update(
      { id: source.id },
      { status: HandbookSourceStatus.READING, errorCode: null },
    );

    const buffer = await this.s3.getObjectBuffer({
      bucket: this.bucket(),
      key: source.tempKey,
    });

    const sha256 = createHash('sha256').update(buffer).digest('hex');
    const twin = await this.sources.findOne({
      where: {
        handbookId: source.handbookId,
        sha256,
        status: In([HandbookSourceStatus.READY, HandbookSourceStatus.READING]),
      },
    });
    if (twin && twin.id !== source.id) {
      await this.sources.update(
        { id: source.id },
        {
          status: HandbookSourceStatus.DUPLICATE,
          duplicateOfLabel: twin.labelNo,
          sha256,
        },
      );
      await this.deleteTempFile(source);
      return;
    }

    const extracted = await this.extract(buffer, source.fileType);
    const pages = extracted.pages.length || null;

    const chunks = chunkDocument(extracted.text, extracted.sections).map(
      (c) => ({
        ...c,
        // NUL is refused by Postgres and \r only adds noise; chunks are transient, so offsets no
        // longer matter here.
        text: c.text.replace(/\r\n?/g, '\n').replace(/\u0000/g, ''),
      }),
    );

    const { points, stats } = await this.distiller.distil(chunks, {
      handbookId: source.handbookId,
    });

    if (
      chunks.length > 0 &&
      stats.skippedChunks / chunks.length > HANDBOOK_MAX_SKIPPED_CHUNK_SHARE
    ) {
      throw new HandbookProcessingError(HandbookErrorCode.PROCESSING_FAILED);
    }
    if (points.length === 0) {
      throw new HandbookProcessingError(HandbookErrorCode.NO_KEY_POINTS);
    }

    const vectors = await this.embedder.embed(
      points.map((p) => (p.topic ? `${p.topic}. ${p.text}` : p.text)),
      { handbookId: source.handbookId },
    );

    const stored = await this.dataSource.transaction(async (m) => {
      // A removal that landed while we worked wins: store nothing for it.
      const rows = await m.query(
        `SELECT "status" FROM "handbook_sources" WHERE "id" = $1 FOR UPDATE`,
        [source.id],
      );
      if (!rows[0] || rows[0].status === HandbookSourceStatus.REMOVED)
        return false;

      await m.query(`DELETE FROM "handbook_notes" WHERE "source_id" = $1`, [
        source.id,
      ]);
      const BATCH = 200;
      for (let i = 0; i < points.length; i += BATCH) {
        const slice = points.slice(i, i + BATCH);
        const values: unknown[] = [];
        const tuples = slice.map((p, j) => {
          const o = j * 6;
          values.push(
            source.handbookId,
            source.id,
            p.kind,
            p.text,
            p.topic,
            p.level,
          );
          return `($${o + 1}, $${o + 2}, $${o + 3}, $${o + 4}, $${o + 5}, $${o + 6}, $${
            slice.length * 6 + j + 1
          })`;
        });
        slice.forEach((_, j) => values.push(toBuffer(vectors[i + j])));
        await m.query(
          `INSERT INTO "handbook_notes"
             ("handbook_id","source_id","kind","text","topic_hint","level","embedding")
           VALUES ${tuples.join(',')}`,
          values,
        );
      }
      await m.query(
        `UPDATE "handbook_sources"
            SET "status" = 'ready', "error_code" = NULL, "pages" = $2, "sha256" = $3,
                "note_count" = $4, "tokens_in" = $5, "tokens_out" = $6, "updated_at" = now()
          WHERE "id" = $1`,
        [
          source.id,
          pages,
          sha256,
          points.length,
          stats.tokensIn,
          stats.tokensOut,
        ],
      );
      return true;
    });

    if (!stored) {
      await this.deleteTempFile(source);
      return;
    }
    this.logger.log(
      `handbook source ${source.id} ready: ${points.length} key points from ${chunks.length} chunks ` +
        `(skipped ${stats.skippedChunks}, copy ${stats.droppedCopy}, reference ${stats.droppedSourceReference})`,
    );
    await this.deleteTempFile(source);
  }

  /**
   * Called by the queue when `process` threw. Terminal content failures (a scan, a protected
   * file) delete the upload immediately; an exhausted retryable one keeps it for a day so staff
   * can press Retry after an outage.
   */
  async recordFailure(
    sourceId: string,
    code: HandbookErrorCode,
    final: boolean,
  ): Promise<void> {
    const source = await this.sources.findOne({ where: { id: sourceId } });
    if (!source || source.status === HandbookSourceStatus.REMOVED) return;
    if (!final) {
      await this.sources.update(
        { id: sourceId },
        { status: HandbookSourceStatus.QUEUED, errorCode: code },
      );
      return;
    }
    await this.sources.update(
      { id: sourceId },
      { status: HandbookSourceStatus.FAILED, errorCode: code },
    );
    if (isTerminal(code)) await this.deleteTempFile(source);
  }

  /** Delete the uploaded object and forget its key. Safe to call twice. */
  async deleteTempFile(
    source: Pick<HandbookSource, 'id' | 'tempKey'>,
  ): Promise<void> {
    if (!source.tempKey) return;
    try {
      await this.s3.deleteObject({
        bucket: this.bucket(),
        key: source.tempKey,
      });
    } catch {
      // Not logged with detail; the sweeper retries because the key stays on the row.
      this.logger.warn(
        `handbook temp file for source ${source.id} not deleted yet`,
      );
      return;
    }
    await this.sources.update({ id: source.id }, { tempKey: null });
  }

  private async extract(
    buffer: Buffer,
    fileType: string,
  ): Promise<ExtractedDocument> {
    let extracted: ExtractedDocument;
    try {
      extracted =
        fileType === 'epub'
          ? await extractEpub(buffer)
          : await extractPdf(buffer);
    } catch (error) {
      // The message is read only against fixed phrases and then dropped (see the helper).
      throw new HandbookProcessingError(classifyExtractorError(error));
    }
    if (extracted.text.length > HANDBOOK_MAX_EXTRACTED_CHARS) {
      throw new HandbookProcessingError(HandbookErrorCode.TOO_LONG);
    }
    const pages = extracted.pages.length;
    const scanned =
      extracted.text.trim().length < HANDBOOK_MIN_TOTAL_CHARS ||
      (pages > 0 &&
        extracted.text.length / pages < HANDBOOK_MIN_CHARS_PER_PAGE);
    if (scanned) {
      throw new HandbookProcessingError(
        fileType === 'pdf'
          ? HandbookErrorCode.SCANNED_PDF
          : HandbookErrorCode.UNREADABLE,
      );
    }
    return extracted;
  }
}
