import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { maskPersonalText } from 'src/knowledge-base/privacy/pii-scan';
import { ASSISTANT_COPILOT_LIMITS } from '../constants/assistant-copilot.constants';

export interface KnowledgeSourceView {
  id: string;
  title: string;
  status: string;
  chunks: number;
  /** Held for the owner's personal-data review: its text is not shown (C4). */
  heldForReview: boolean;
  /** Section headings, the nearest thing to chapters until P2 builds them. */
  sections: string[];
  shared: boolean;
}

export interface KnowledgeChunkView {
  id: string;
  sourceId: string;
  sourceTitle: string;
  section: string | null;
  text: string;
}

const HELD =
  'This passage is waiting for a personal-data review, so it is hidden.';

/**
 * What the copilot may read of an assistant's knowledge (C4): its sources and their sections,
 * one passage at a time, or a search. Every passage is masked with the personal-data patterns
 * first (D5), and a source held for review is listed but never read.
 *
 * Plain SQL over `chatbot_documents`, `kb_documents` and `kb_document_chunks`, scoped to this
 * chatbot: the documents attached to it, and its own uploads (`owner_chatbot_id`).
 */
@Injectable()
export class AssistantCopilotKnowledgeService {
  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  private static readonly SCOPE = `
    d.archived_at IS NULL AND (
      d.owner_chatbot_id = $1 OR d.id IN (
        SELECT document_id FROM chatbot_documents WHERE chatbot_id = $1))`;

  async outline(chatbotId: string): Promise<KnowledgeSourceView[]> {
    const rows: Record<string, any>[] = await this.dataSource.query(
      `SELECT d.id, d.title, d.status, d.chunk_count, d.pii_review, d.owner_chatbot_id,
              (SELECT array_agg(DISTINCT split_part(c.section_path, ' > ', 1))
                 FROM kb_document_chunks c
                WHERE c.document_id = d.id AND c.section_path IS NOT NULL) AS sections
         FROM kb_documents d
        WHERE ${AssistantCopilotKnowledgeService.SCOPE}
        ORDER BY d."createdAt" ASC
        LIMIT 100`,
      [chatbotId],
    );
    return rows.map((row) => ({
      id: row.id,
      title: maskPersonalText(row.title),
      status: row.status,
      chunks: Number(row.chunk_count ?? 0),
      heldForReview: row.pii_review === 'needs_review',
      sections: (row.sections ?? [])
        .filter(Boolean)
        .slice(0, 30)
        .map((s: string) => maskPersonalText(s)),
      shared: row.owner_chatbot_id !== chatbotId,
    }));
  }

  /** One passage, masked; null when it is not this assistant's. */
  async readChunk(
    chatbotId: string,
    chunkId: string,
  ): Promise<KnowledgeChunkView | null> {
    const [row] = await this.dataSource.query(
      `SELECT c.id, c.document_id, c.section_path, c.text, d.title, d.pii_review
         FROM kb_document_chunks c JOIN kb_documents d ON d.id = c.document_id
        WHERE c.id = $2 AND ${AssistantCopilotKnowledgeService.SCOPE}`,
      [chatbotId, chunkId],
    );
    return row ? chunkView(row, ASSISTANT_COPILOT_LIMITS.readChunkChars) : null;
  }

  /**
   * Passages matching a question: Postgres full-text ("simple", any language, D6), falling back
   * to a phrase match. Masked; held sources are left out.
   */
  async search(
    chatbotId: string,
    query: string,
    limit: number = ASSISTANT_COPILOT_LIMITS.researchChunks,
  ): Promise<KnowledgeChunkView[]> {
    const q = String(query ?? '')
      .trim()
      .slice(0, 300);
    if (!q) return [];
    const rows: Record<string, any>[] = await this.dataSource.query(
      `SELECT c.id, c.document_id, c.section_path, c.text, d.title, d.pii_review
         FROM kb_document_chunks c JOIN kb_documents d ON d.id = c.document_id
        WHERE ${AssistantCopilotKnowledgeService.SCOPE}
          AND (d.pii_review IS NULL OR d.pii_review <> 'needs_review')
          AND (to_tsvector('simple', c.text) @@ plainto_tsquery('simple', $2)
               OR c.text ILIKE '%' || $2 || '%')
        ORDER BY ts_rank(to_tsvector('simple', c.text), plainto_tsquery('simple', $2)) DESC
        LIMIT $3`,
      [chatbotId, q, Math.min(Math.max(1, limit), 30)],
    );
    return rows.map((row) =>
      chunkView(row, ASSISTANT_COPILOT_LIMITS.researchChunkChars),
    );
  }
}

function chunkView(row: Record<string, any>, max: number): KnowledgeChunkView {
  const held = row.pii_review === 'needs_review';
  const text = held
    ? HELD
    : maskPersonalText(String(row.text ?? '')).slice(0, max);
  return {
    id: row.id,
    sourceId: row.document_id,
    sourceTitle: maskPersonalText(row.title),
    section: row.section_path ? maskPersonalText(row.section_path) : null,
    text,
  };
}
