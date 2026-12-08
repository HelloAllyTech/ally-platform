import type { EntityManager } from 'typeorm';
import type { AgentPinnedPassage } from '../../ai/dto/knowledge.dto';

/**
 * SS1 S1: documents the owner marked "always read". Their current passages, in the owner's order,
 * are in every run's passages from the first step, like key facts, so an answer never depends on a
 * search finding them (a session's guide, a short policy). They are citable like any passage.
 */
export const ALWAYS_READ_MAX_DOCUMENTS = 3;
export const ALWAYS_READ_MAX_CHARS = 6000;

/** The stored setting as a clean list: unique ids, at most three. */
export function alwaysReadIds(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const ids = value
    .filter((v): v is string => typeof v === 'string' && v.trim().length > 0)
    .map((v) => v.trim());
  return [...new Set(ids)].slice(0, ALWAYS_READ_MAX_DOCUMENTS);
}

/** A reason the setting can't be saved, in plain words, or null. */
export function alwaysReadProblem(value: unknown): string | null {
  if (value === undefined || value === null) return null;
  if (!Array.isArray(value) || value.some((v) => typeof v !== 'string')) {
    return 'Always-read documents are a list of document ids.';
  }
  if (new Set(value).size > ALWAYS_READ_MAX_DOCUMENTS) {
    return `Up to ${ALWAYS_READ_MAX_DOCUMENTS} documents can be read on every answer.`;
  }
  return null;
}

/** Pure: the passages to send, in document order then chunk order, within the character cap. */
export function pinnedFrom(
  ids: string[],
  rows: {
    id: string;
    document_id: string;
    chunk_index: number;
    text: string;
    title: string | null;
  }[],
): AgentPinnedPassage[] {
  const ordered = [...rows].sort(
    (a, b) =>
      ids.indexOf(a.document_id) - ids.indexOf(b.document_id) ||
      a.chunk_index - b.chunk_index,
  );
  const passages: AgentPinnedPassage[] = [];
  let used = 0;
  for (const row of ordered) {
    const text = (row.text ?? '').trim();
    if (!text) continue;
    if (used + text.length > ALWAYS_READ_MAX_CHARS) break;
    used += text.length;
    passages.push({
      chunk_id: row.id,
      document_id: row.document_id,
      document_title: (row.title ?? 'Document').slice(0, 200),
      chunk_index: row.chunk_index,
      text,
    });
  }
  return passages;
}

/**
 * The always-read passages for an assistant: only its own documents, at each document's current
 * chunk version. Never throws: a failure, or none marked, is no pinned passages.
 */
export async function pinnedPassagesFor(
  manager: EntityManager,
  chatbotId: string,
  setting: unknown,
): Promise<AgentPinnedPassage[] | null> {
  const ids = alwaysReadIds(setting);
  if (!ids.length) return null;
  try {
    const rows = await manager.query(
      `SELECT c.id, c.document_id, c.chunk_index, c.text, d.title
         FROM kb_document_chunks c
         JOIN kb_documents d ON d.id = c.document_id
        WHERE c.document_id = ANY($1::uuid[])
          AND c.chunk_version = d.chunk_version
          AND EXISTS (SELECT 1 FROM chatbot_documents cd
                       WHERE cd.chatbot_id = $2 AND cd.document_id = c.document_id)
        ORDER BY c.chunk_index`,
      [ids, chatbotId],
    );
    const passages = pinnedFrom(ids, rows);
    return passages.length ? passages : null;
  } catch {
    return null;
  }
}
