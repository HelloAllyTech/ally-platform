import { WaHandledBy } from '../../whatsapp/enum/whatsapp.enum';
import { parseListToolName } from '../agent-tools/list-tools';
import type { ChatbotDecision } from '../engine/chatbot-engine.types';

/**
 * OX1 §5: what one reply used, for the "Used" chips under a test reply (staff only, never
 * visitors). Built only from what the run already records: the exact-answer match
 * (`retrievalMeta.exactAnswer`), the citations, the run's list tool calls, a hand-over, the
 * crisis reply and the media item. Nothing here changes the reply.
 */
export type ReplyUsed =
  | { kind: 'exact_answer'; id: string; question: string }
  | { kind: 'page'; title: string; url: string }
  | { kind: 'document'; title: string; documentId: string | null }
  | { kind: 'list'; key: string; name: string; wrote: boolean }
  | { kind: 'handover' }
  | { kind: 'crisis' }
  | { kind: 'media'; id: string; title: string }
  | { kind: 'no_source' };

/** One list tool call of the run (`tool_runs`, status ok). */
export interface UsedToolRun {
  tool: string;
}

const text = (value: unknown): string =>
  typeof value === 'string' ? value.trim() : '';

/** Pages and documents, one chip each, in the order the reply cited them. */
function sourcesOf(citations: Record<string, any>[]): ReplyUsed[] {
  const out: ReplyUsed[] = [];
  const seen = new Set<string>();
  for (const citation of citations) {
    const url = text(citation.source_url);
    const title = text(citation.document_title) || url;
    if (!title) continue;
    if (/^https?:\/\//i.test(url)) {
      if (seen.has(`p:${url}`)) continue;
      seen.add(`p:${url}`);
      out.push({ kind: 'page', title, url });
    } else {
      const documentId = text(citation.document_id) || null;
      const key = `d:${documentId ?? title}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({ kind: 'document', title, documentId });
    }
  }
  return out;
}

/** Lists the run looked up or wrote, one chip per list ("added a row" wins over "looked up"). */
function listsOf(runs: UsedToolRun[], names: Map<string, string>): ReplyUsed[] {
  const lists = new Map<string, boolean>();
  for (const run of runs) {
    const parsed = parseListToolName(run.tool);
    if (!parsed) continue;
    const wrote = parsed.kind !== 'find';
    lists.set(parsed.key, (lists.get(parsed.key) ?? false) || wrote);
  }
  return [...lists].map(([key, wrote]) => ({
    kind: 'list' as const,
    key,
    name: names.get(key) ?? key,
    wrote,
  }));
}

export function replyUsed(
  decision: Pick<
    ChatbotDecision,
    'handledBy' | 'citations' | 'retrievalMeta' | 'handover'
  >,
  extra: {
    runs?: UsedToolRun[];
    listNames?: Map<string, string>;
    media?: { id: string; title: string } | null;
  } = {},
): ReplyUsed[] {
  // The crisis reply is fixed text: nothing else shaped it.
  if (decision.handledBy === WaHandledBy.CRISIS) return [{ kind: 'crisis' }];
  const used: ReplyUsed[] = [];
  const exact = decision.retrievalMeta?.exactAnswer as
    | { id?: unknown; question?: unknown }
    | undefined;
  if (exact && text(exact.id)) {
    used.push({
      kind: 'exact_answer',
      id: text(exact.id),
      question: text(exact.question),
    });
  }
  used.push(...sourcesOf(decision.citations ?? []));
  used.push(...listsOf(extra.runs ?? [], extra.listNames ?? new Map()));
  if (decision.handover) used.push({ kind: 'handover' });
  if (extra.media)
    used.push({
      kind: 'media',
      id: extra.media.id,
      title: extra.media.title,
    });
  if (!used.length && decision.handledBy === WaHandledBy.DECLINED) {
    used.push({ kind: 'no_source' });
  }
  return used;
}
