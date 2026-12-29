import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { maskPersonalText } from 'src/knowledge-base/privacy/pii-scan';
import { notWaitingPassages } from 'src/knowledge-base/book/waiting-passages';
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
  /**
   * The chapter it is in (assistant book), the name authors see in the book. Null without the
   * book, or for a passage not in a chapter yet.
   */
  chapter: string | null;
  chapterId: string | null;
  /** The heading inside the source it was cut from: a detail, never how authors name it. */
  section: string | null;
  text: string;
}

/** Where a source is on its way to being knowledge the bot answers from. */
export type KnowledgeSourceState =
  | 'ready'
  | 'being_read'
  | 'failed'
  | 'waiting_for_review';

/** A source the words name by its title, with its first passages once it is read. */
export interface KnowledgeNamedSource {
  title: string;
  state: KnowledgeSourceState;
  passages: KnowledgeChunkView[];
}

/** A title or a query as bare words: "harbour-dental-price-list.pdf" → "harbour dental price list pdf". */
const bareWords = (text: string): string =>
  String(text ?? '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();

/** The words name this title: one holds the other whole (never a two-letter scrap). */
export function namesTitle(query: string, title: string): boolean {
  const q = bareWords(query);
  const t = bareWords(title);
  if (t.length < 3 || q.length < 3) return false;
  return (
    ` ${q} `.includes(` ${t} `) ||
    (q.length >= 4 && ` ${t} `.includes(` ${q} `))
  );
}

const sourceState = (source: KnowledgeSourceView): KnowledgeSourceState => {
  if (source.heldForReview || source.status === 'needs_review')
    return 'waiting_for_review';
  if (source.status === 'failed') return 'failed';
  return source.status === 'indexed' ? 'ready' : 'being_read';
};

export interface KnowledgeChapterView {
  id: string;
  title: string;
  description: string | null;
  passages: number;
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

  // Never the waiting source (Good Bots phase 2): its passages are not knowledge people get yet.
  private static readonly SCOPE = `
    d.archived_at IS NULL AND ${notWaitingPassages('d')} AND (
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

  /** The book's own chapters (K10); empty without the knowledge book. */
  async chapters(chatbotId: string): Promise<KnowledgeChapterView[]> {
    return ownChapters(this.dataSource, chatbotId);
  }

  /** One passage, masked; null when it is not this assistant's. */
  async readChunk(
    chatbotId: string,
    chunkId: string,
  ): Promise<KnowledgeChunkView | null> {
    const [row] = await this.dataSource.query(
      `SELECT c.id, c.document_id, c.section_path, c.text, c.chapter_id, c.state,
              ch.title AS chapter_title, d.title, d.pii_review
         FROM kb_document_chunks c JOIN kb_documents d ON d.id = c.document_id
         LEFT JOIN kb_chapters ch ON ch.id = c.chapter_id
        WHERE c.id = $2 AND ${AssistantCopilotKnowledgeService.SCOPE}`,
      [chatbotId, chunkId],
    );
    return row ? chunkView(row, ASSISTANT_COPILOT_LIMITS.readChunkChars) : null;
  }

  /**
   * AF2: one passage's own words, unmasked, with whether it still answers: for the gateway's edit
   * to work on the real text and its read-back. Never sent to a model; held sources are refused.
   */
  async passageText(
    chatbotId: string,
    chunkId: string,
  ): Promise<{
    id: string;
    text: string;
    live: boolean;
    sourceTitle: string;
    held: boolean;
  } | null> {
    const [row] = await this.dataSource.query(
      `SELECT c.id, c.text, c.state, d.title, d.pii_review
         FROM kb_document_chunks c JOIN kb_documents d ON d.id = c.document_id
        WHERE c.id = $2 AND ${AssistantCopilotKnowledgeService.SCOPE}`,
      [chatbotId, chunkId],
    );
    if (!row) return null;
    return {
      id: row.id,
      text: String(row.text ?? ''),
      live: row.state === 'live',
      sourceTitle: maskPersonalText(String(row.title ?? '')),
      held: row.pii_review === 'needs_review',
    };
  }

  /**
   * The sources the words name by title, each with how far its reading has got and, once read, its
   * first passages. A search matches passage text only, so "what does <file name> cover?" found
   * nothing: a file's name is rarely in its own words, and a file just added has no passages yet.
   */
  async named(
    chatbotId: string,
    query: string,
    limit: number = ASSISTANT_COPILOT_LIMITS.researchChunks,
  ): Promise<KnowledgeNamedSource[]> {
    // The same file added twice has two sources of one title: the newest is the one meant.
    const titles = new Set<string>();
    const sources = (await this.outline(chatbotId))
      .filter((source) => namesTitle(query, source.title))
      .reverse()
      .filter(
        (source) =>
          !titles.has(bareWords(source.title)) &&
          titles.add(bareWords(source.title)),
      )
      .slice(0, 3);
    const out: KnowledgeNamedSource[] = [];
    for (const source of sources) {
      const state = sourceState(source);
      const rows: Record<string, any>[] =
        state === 'ready'
          ? await this.dataSource.query(
              `SELECT c.id, c.document_id, c.section_path, c.text, c.chapter_id,
                      ch.title AS chapter_title, d.title, d.pii_review
                 FROM kb_document_chunks c JOIN kb_documents d ON d.id = c.document_id
                 LEFT JOIN kb_chapters ch ON ch.id = c.chapter_id
                WHERE ${AssistantCopilotKnowledgeService.SCOPE}
                  AND c.document_id = $2 AND c.state = 'live'
                ORDER BY c.chunk_index ASC
                LIMIT $3`,
              [chatbotId, source.id, Math.min(Math.max(1, limit), 30)],
            )
          : [];
      out.push({
        title: source.title,
        state,
        passages: rows.map((row) =>
          chunkView(row, ASSISTANT_COPILOT_LIMITS.researchChunkChars),
        ),
      });
    }
    return out;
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
      `SELECT c.id, c.document_id, c.section_path, c.text, c.chapter_id,
              ch.title AS chapter_title, d.title, d.pii_review
         FROM kb_document_chunks c JOIN kb_documents d ON d.id = c.document_id
         LEFT JOIN kb_chapters ch ON ch.id = c.chapter_id
        WHERE ${AssistantCopilotKnowledgeService.SCOPE}
          AND c.state = 'live'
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

/**
 * The book's own chapters, for the copilot to name and to choose a move target (K10). Titles are
 * masked like everything else it reads; shared chapters are left out (it never edits those).
 */
export async function ownChapters(
  dataSource: DataSource,
  chatbotId: string,
): Promise<KnowledgeChapterView[]> {
  const rows: Record<string, any>[] = await dataSource.query(
    `SELECT ch.id, ch.title, ch.description,
            (SELECT count(*) FROM kb_document_chunks c
               JOIN kb_documents d ON d.id = c.document_id
              WHERE c.chapter_id = ch.id AND c.state = 'live'
                AND ${notWaitingPassages('d')}) AS passages
       FROM kb_chapters ch
      WHERE ch.chatbot_id = $1 AND ch.state = 'live'
      ORDER BY ch.position ASC
      LIMIT 200`,
    [chatbotId],
  );
  return rows.map((r) => ({
    id: r.id,
    title: maskPersonalText(String(r.title ?? '')),
    description: r.description ? maskPersonalText(String(r.description)) : null,
    passages: Number(r.passages ?? 0),
  }));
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
    chapter: row.chapter_title ? maskPersonalText(row.chapter_title) : null,
    chapterId: row.chapter_id ?? null,
    section: row.section_path ? maskPersonalText(row.section_path) : null,
    text,
  };
}
