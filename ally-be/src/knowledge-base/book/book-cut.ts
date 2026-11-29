import { DataSource } from 'typeorm';
import { KB_CHUNK_PROFILES } from '../constants/knowledge-base.constants';
import { KbCorpus, KbDocumentSourceType } from '../enum/knowledge-base.enum';
import { extractDocument } from '../extractor';
import { chunkDocument } from '../util/chunker';
import { PassageTokens } from './book-migration-plan';

/**
 * The passages a book re-read of a document's stored text makes, in memory only: the same cut as
 * `KbIngestService.stageBookVersion` (headings travel with their passage; pasted text re-reads its
 * headings). No writes, no model, no network. Sizes "Reorganise" before it runs (plan P9, K4).
 */
export async function cutStoredText(
  dataSource: DataSource,
  documentId: string,
): Promise<PassageTokens> {
  const [doc] = (await dataSource.query(
    `SELECT source_type, raw_text, corpus FROM kb_documents WHERE id = $1`,
    [documentId],
  )) as Array<{
    source_type: string;
    raw_text: string | null;
    corpus: KbCorpus;
  }>;
  if (!doc?.raw_text?.trim()) return { tokens: [], chars: [] };
  const extracted =
    doc.source_type === KbDocumentSourceType.PASTE
      ? await extractDocument({
          sourceType: KbDocumentSourceType.PASTE,
          text: doc.raw_text,
          headingsInSections: true,
        })
      : { text: doc.raw_text, pages: [], sections: [] };
  const chunks = chunkDocument(extracted, KB_CHUNK_PROFILES[doc.corpus], {
    headingsWithPassage: true,
  });
  return {
    tokens: chunks.map((c) => c.tokenCount),
    chars: chunks.map((c) => c.text.length),
  };
}
