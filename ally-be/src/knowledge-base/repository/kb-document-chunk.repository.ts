import { Injectable } from '@nestjs/common';
import { DataSource, In, Not, Repository } from 'typeorm';
import { KbDocumentChunk } from '../entity/kb-document-chunk.entity';
import { KbChunkState, KbChunkUploadStatus } from '../enum/knowledge-base.enum';

@Injectable()
export class KbDocumentChunkRepository extends Repository<KbDocumentChunk> {
  constructor(private readonly dataSource: DataSource) {
    super(KbDocumentChunk, dataSource.createEntityManager());
  }

  /**
   * Chunks still needing to be pushed to the vector index.
   *
   * Drives resume: after a partial batch the ingest job asks for what is left rather than
   * re-indexing everything, which is the whole point of tracking uploadStatus per chunk.
   */
  async findPendingForDocument(
    documentId: string,
    chunkVersion: number,
  ): Promise<KbDocumentChunk[]> {
    return this.find({
      where: {
        documentId,
        chunkVersion,
        uploadStatus: Not(KbChunkUploadStatus.SUCCESS),
      },
      order: { chunkIndex: 'ASC' },
    });
  }

  async markIndexed(chunkIds: string[]): Promise<void> {
    if (!chunkIds.length) return;
    await this.update(
      { id: In(chunkIds) },
      { uploadStatus: KbChunkUploadStatus.SUCCESS, uploadError: null },
    );
  }

  /**
   * Record per-chunk failures with their reasons.
   *
   * Updated one at a time because each carries its own error text, and an admin diagnosing "why is
   * this document stuck at 384 of 500" needs the actual reason per chunk, not a shared one.
   */
  async markFailed(
    failures: { chunkId: string; error: string }[],
  ): Promise<void> {
    for (const { chunkId, error } of failures) {
      await this.update(
        { id: chunkId },
        {
          uploadStatus: KbChunkUploadStatus.FAILED,
          // Truncated: an upstream error can be a whole stack trace, and this column is read in a
          // table cell.
          uploadError: error.slice(0, 500),
        },
      );
    }
  }

  async countIndexed(
    documentId: string,
    chunkVersion: number,
  ): Promise<number> {
    return this.count({
      where: {
        documentId,
        chunkVersion,
        uploadStatus: KbChunkUploadStatus.SUCCESS,
      },
    });
  }

  /**
   * Assistant book (K3 re-reading, D2): after a re-cut writes `newVersion`, a new passage whose
   * text is the same as one an author already edited or deleted keeps that decision, instead of
   * the original text coming back beside the edit. Matched by `text_hash` on the document's
   * other versions. Returns how many rows it carried over.
   */
  async carryOverHandChanges(
    documentId: string,
    newVersion: number,
  ): Promise<number> {
    const result: [unknown, number] | unknown[] = await this.query(
      `UPDATE kb_document_chunks n
          SET state = o.state, superseded_by = o.superseded_by
         FROM kb_document_chunks o
        WHERE n.document_id = $1 AND n.chunk_version = $2
          AND o.document_id = $1 AND o.chunk_version <> $2
          AND o.text_hash = n.text_hash
          AND o.state IN ($3, $4)
          AND n.state = $5`,
      [
        documentId,
        newVersion,
        KbChunkState.SUPERSEDED,
        KbChunkState.DELETED,
        KbChunkState.LIVE,
      ],
    );
    return Array.isArray(result) && typeof result[1] === 'number'
      ? result[1]
      : 0;
  }

  /**
   * Delete every chunk row of a document EXCEPT the given version.
   *
   * Called after a re-chunk has finished, so the previous generation's rows disappear only once
   * their replacements exist. Deleting them earlier would break any citation recorded against the
   * old generation before the new vectors were live.
   */
  async deleteOtherVersions(
    documentId: string,
    keepVersion: number,
  ): Promise<number> {
    const result = await this.createQueryBuilder()
      .delete()
      .where('document_id = :documentId', { documentId })
      .andWhere('chunk_version != :keepVersion', { keepVersion })
      .execute();
    return result.affected ?? 0;
  }
}
