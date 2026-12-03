import type { EntityManager } from 'typeorm';
import type { KnowledgeCitation } from '../../ai/dto/knowledge.dto';

/**
 * FX1 N1: a passage from "What we learned" (or the owner's notes) is cited as where its fact came
 * from. Setup turns every page and upload into short sourced facts, and the assistant searches them
 * as the "What we learned" document; TF1 round 2 hid that document's title from people, which left
 * 55 of TF2's 58 uncited right answers with no source at all. Each fact keeps its own source (the
 * page's address and title, or the upload and page), so the citation names that instead. Only when
 * a fact has none of its own (the owner typed it, or no fact matches the passage) does the citation
 * carry the generic label, the organisation's name.
 *
 * Only the shown fields change (`document_title`, `source_url`, pages): `document_id` and
 * `chunk_id` still name the passage the assistant read, for "Why?" and the conflict check.
 */

const LEARNED = /^what we learned\b/i;
const OWNER_NOTES = /^owner notes\b/i;
/** The label when nothing better is known and the organisation has no name. COPY: approved (FX1 Stop 2). */
export const FACT_SOURCE_FALLBACK = 'Our information';

export interface FactSourceFact {
  text?: string;
  sourceUrl?: string;
  sourceTitle?: string | null;
  byOwner?: boolean;
}

export interface FactSourceContext {
  /** The "What we learned" document's id, when the draft names it. */
  learnedDocumentId: string | null;
  facts: FactSourceFact[];
  /** Passage texts by chunk id, for the cited "What we learned" passages. */
  chunks: Map<string, string>;
  /** Upload titles by document id, for facts read from an upload. */
  documentTitles: Map<string, string>;
  /** The generic label: the organisation's name. */
  organisation: string | null;
}

const squash = (s: string): string =>
  s.replace(/\s+/g, ' ').trim().toLowerCase();

/** A setup document's passage: "What we learned" (by id or title) or the owner's notes. */
export function isSetupCitation(
  citation: Pick<KnowledgeCitation, 'document_id' | 'document_title'>,
  learnedDocumentId: string | null,
): boolean {
  const title = String(citation.document_title ?? '').trim();
  return (
    (Boolean(learnedDocumentId) &&
      citation.document_id === learnedDocumentId) ||
    LEARNED.test(title) ||
    OWNER_NOTES.test(title)
  );
}

/** The fact a passage holds: the passage contains the fact's first 80 characters. */
export function factOf(
  passage: string,
  facts: FactSourceFact[],
): FactSourceFact | null {
  const text = squash(passage);
  return (
    facts.find((fact) => {
      const head = squash(fact.text ?? '')
        .replace(/[.!?;:]$/, '')
        .slice(0, 80);
      return head.length >= 8 && text.includes(head);
    }) ?? null
  );
}

/** "Frequently Asked Questions (FAQ) | BHIVE Workspace" → "Frequently Asked Questions (FAQ)". */
function pageTitle(title: string | null | undefined, url: string): string {
  const first = (title ?? '').split(/\s[|–—]\s/)[0]?.trim() ?? '';
  if (first) return first;
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return '';
  }
}

const UPLOAD = /^document:([0-9a-f-]{36})(?:#page=(\d+))?$/i;

/** Where a fact came from, as the citation's shown fields; null when it has no source of its own. */
export function shownSource(
  fact: FactSourceFact | null,
  documentTitles: Map<string, string>,
): Pick<
  KnowledgeCitation,
  'document_title' | 'source_url' | 'page_from' | 'page_to'
> | null {
  if (!fact || fact.byOwner) return null;
  const url = (fact.sourceUrl ?? '').trim();
  if (/^https?:\/\//i.test(url)) {
    const title = pageTitle(fact.sourceTitle, url);
    return title
      ? { document_title: title, source_url: url, page_from: 0, page_to: 0 }
      : null;
  }
  const upload = UPLOAD.exec(url);
  if (upload) {
    const page = upload[2] ? Number(upload[2]) : 0;
    // The name setup showed ("haq-sahayak.pdf, page 1" without the page), else the upload's title.
    const title =
      (fact.sourceTitle ?? '').replace(/,\s*page\s+\d+\s*$/i, '').trim() ||
      documentTitles.get(upload[1]) ||
      '';
    return title
      ? {
          document_title: title,
          source_url: '',
          page_from: page,
          page_to: page,
        }
      : null;
  }
  return null;
}

/** The citations with each setup passage named by its fact's own source, or the generic label. */
export function withFactSources<C extends KnowledgeCitation>(
  citations: C[],
  context: FactSourceContext,
): C[] {
  const label = context.organisation?.trim() || FACT_SOURCE_FALLBACK;
  return citations.map((citation) => {
    if (
      citation.record_id ||
      !isSetupCitation(citation, context.learnedDocumentId)
    ) {
      return citation;
    }
    const passage = context.chunks.get(String(citation.chunk_id)) ?? '';
    const learned = !OWNER_NOTES.test(String(citation.document_title ?? ''));
    const source = learned
      ? shownSource(factOf(passage, context.facts), context.documentTitles)
      : null;
    return {
      ...citation,
      ...(source ?? {
        document_title: label,
        source_url: '',
        page_from: 0,
        page_to: 0,
      }),
      section_path: '',
    };
  });
}

/**
 * The context for `withFactSources`, read only when a setup passage is cited. Never throws: a
 * failed lookup gives every setup passage the generic label, never a hidden source.
 */
export async function factSourceContext(
  manager: EntityManager,
  chatbotId: string,
  organisation: string | null,
  citations: KnowledgeCitation[],
): Promise<FactSourceContext> {
  const context: FactSourceContext = {
    learnedDocumentId: null,
    facts: [],
    chunks: new Map(),
    documentTitles: new Map(),
    organisation,
  };
  try {
    const rows = await manager.query<
      {
        learned: { facts?: FactSourceFact[] } | null;
        document_id: string | null;
      }[]
    >(
      `SELECT learned, source ->> 'learnedFactsDocumentId' AS document_id FROM bot_drafts
        WHERE chatbot_id = $1
        ORDER BY "updatedAt" DESC
        LIMIT 1`,
      [chatbotId],
    );
    context.learnedDocumentId = rows?.[0]?.document_id ?? null;
    context.facts = rows?.[0]?.learned?.facts ?? [];
    const chunkIds = citations
      .filter((c) => !c.record_id && c.chunk_id)
      .filter((c) => isSetupCitation(c, context.learnedDocumentId))
      .map((c) => String(c.chunk_id));
    if (chunkIds.length) {
      const chunks = await manager.query<{ id: string; text: string }[]>(
        `SELECT id::text AS id, text FROM kb_document_chunks WHERE id::text = ANY($1::text[])`,
        [chunkIds],
      );
      context.chunks = new Map((chunks ?? []).map((c) => [c.id, c.text]));
    }
    const uploadIds = [
      ...new Set(
        context.facts
          .map((f) => UPLOAD.exec((f.sourceUrl ?? '').trim())?.[1])
          .filter((id): id is string => Boolean(id)),
      ),
    ];
    if (uploadIds.length) {
      const docs = await manager.query<{ id: string; title: string }[]>(
        `SELECT id::text AS id, title FROM kb_documents WHERE id::text = ANY($1::text[])`,
        [uploadIds],
      );
      context.documentTitles = new Map(
        (docs ?? []).filter((d) => d.title).map((d) => [d.id, d.title]),
      );
    }
  } catch {
    // The generic label for every setup passage.
  }
  return context;
}
