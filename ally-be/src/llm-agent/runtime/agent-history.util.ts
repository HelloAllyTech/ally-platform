import { AgentMessage } from '../type/agent-llm.type';
import {
  agentReceiptIsEmpty,
  renderAgentReceiptLine,
  storedAgentReceipt,
} from './agent-turn-receipt.util';

/**
 * Replaying a stored agent transcript to the model, and summarising its
 * oldest turns once it grows. Extracted from Course Copilot (which forked it
 * from Builder) so each agent that keeps a transcript replays it the same way.
 *
 * A transcript row is the shape every agent's message table already has:
 * a role, the delivered text, the tool calls and the results keyed back to
 * them, and metadata carrying the turn's receipt.
 */
export interface AgentHistoryRow {
  seq: number;
  role: string;
  content?: string | null;
  toolCalls?: Record<string, any>[] | null;
  toolResults?: Record<string, any>[] | null;
  metadata?: Record<string, any> | null;
}

const USER = 'user';
const ASSISTANT = 'assistant';

/**
 * Persisted rows as provider messages. Only tool calls with a recorded result
 * are replayed: every provider rejects a dangling tool_use.
 */
export function rebuildAgentHistory(history: AgentHistoryRow[]): any[] {
  const messages: any[] = [];
  for (const message of history) {
    if (message.role === USER) {
      if (message.content)
        messages.push({ role: 'user', content: message.content });
      continue;
    }
    if (message.role !== ASSISTANT) continue;
    const blocks: any[] = [];
    if (message.content) blocks.push({ type: 'text', text: message.content });
    const results = new Map(
      (message.toolResults ?? []).map((result: any) => [
        result.toolUseId,
        result,
      ]),
    );
    for (const call of message.toolCalls ?? []) {
      if (results.has((call as any).id)) {
        blocks.push({
          type: 'tool_use',
          id: (call as any).id,
          name: (call as any).name,
          input: (call as any).input ?? {},
        });
      }
    }
    if (!blocks.length) continue;
    // Two assistant rows in a row (a reviewer note after a turn) must not
    // be sent back to back without a user turn between them.
    if (messages.length && messages[messages.length - 1].role === 'assistant') {
      messages.push({ role: 'user', content: '(continue)' });
    }
    messages.push({ role: 'assistant', content: blocks });
    const toolResultBlocks = (message.toolCalls ?? [])
      .filter((call: any) => results.has(call.id))
      .map((call: any) => ({
        type: 'tool_result',
        tool_use_id: call.id,
        content: JSON.stringify((results.get(call.id) as any)?.result ?? {}),
      }));
    if (toolResultBlocks.length)
      messages.push({ role: 'user', content: toolResultBlocks });
  }
  // A conversation must open with a user turn.
  if (messages.length && messages[0].role !== 'user') {
    messages.unshift({ role: 'user', content: '(conversation start)' });
  }
  return messages;
}

/** Room the summarised turns' receipts get in the replayed history, by default. */
export const EARLIER_RECEIPTS_MAX_CHARS = 6_000;

/**
 * What each summarised turn did, from the server's record rather than the
 * summariser's reading of it — so a change that failed cannot drop out of
 * what the agent knows about itself past the summary boundary. Newest last,
 * capped, because this block is paid for on every turn.
 */
export function renderEarlierAgentReceipts(
  turns: AgentHistoryRow[],
  maxChars = EARLIER_RECEIPTS_MAX_CHARS,
): string {
  const lines = turns
    .filter((message) => message.role === ASSISTANT)
    .map((message) => ({
      seq: message.seq,
      receipt: storedAgentReceipt(message.metadata),
    }))
    .filter(({ receipt }) => receipt && !agentReceiptIsEmpty(receipt))
    .map(
      ({ seq, receipt }) => `- #${seq}: ${renderAgentReceiptLine(receipt!)}`,
    );
  if (!lines.length) return '';
  const kept: string[] = [];
  let budget = maxChars;
  for (const line of [...lines].reverse()) {
    if (line.length > budget) break;
    kept.unshift(line);
    budget -= line.length + 1;
  }
  const omitted = lines.length - kept.length;
  return [
    '<earlier_receipts>',
    'What each summarised turn read, changed and what failed — the system record, not ' +
      'your notes. A failure listed here was never repaired unless a later turn says so.',
    ...(omitted ? [`(${omitted} older turn(s) omitted)`] : []),
    ...kept,
    '</earlier_receipts>',
  ].join('\n');
}

/**
 * The turns to summarise, rendered for the summariser: each line labelled,
 * its receipt alongside, so the digest can keep a failure or a change that
 * did not land — the prose alone may claim otherwise.
 */
export function renderTurnsForSummary(
  turns: AgentHistoryRow[],
  labels: { user: string | ((row: AgentHistoryRow) => string); agent: string },
): string {
  return turns
    .map((message) => {
      const who =
        message.role === USER
          ? typeof labels.user === 'function'
            ? labels.user(message)
            : labels.user
          : labels.agent;
      const line = `${who}: ${(message.content ?? '').slice(0, 2_000)}`;
      const receipt = storedAgentReceipt(message.metadata);
      return receipt && !agentReceiptIsEmpty(receipt)
        ? `${line}\n[receipt: ${renderAgentReceiptLine(receipt).slice(0, 1_000)}]`
        : line;
    })
    .filter((line) => line.length > 10)
    .join('\n\n');
}

/**
 * Where the summary ends: the index of the first kept row, moved back to a
 * user row so a kept turn never starts mid-exchange. 0 when nothing should
 * be summarised.
 */
export function agentSummaryBoundary(
  history: AgentHistoryRow[],
  summariseAfter: number,
  keepRecent: number,
): number {
  if (history.length <= summariseAfter) return 0;
  let boundary = history.length - keepRecent;
  while (boundary > 0 && history[boundary].role !== USER) boundary -= 1;
  return Math.max(0, boundary);
}

/** A summary an agent stored for reuse, keyed by the last summarised seq. */
export interface StoredAgentSummary {
  uptoSeq?: number;
  text?: string;
}

export interface ReplayAgentHistoryOptions {
  history: AgentHistoryRow[];
  summariseAfter: number;
  keepRecent: number;
  /** The summary stored last time, reused while it covers the same turns. */
  stored?: StoredAgentSummary | null;
  /** Writes a new summary; the agent's own model call. Null when none came back. */
  summarise: (turns: AgentHistoryRow[]) => Promise<string | null>;
  /** Keeps a new summary for the next turn. Failures are the agent's to swallow. */
  persist: (summary: Required<StoredAgentSummary>) => void;
  /** Told when summarising failed; the full history is replayed instead. */
  onError?: (error: unknown) => void;
  earlierReceiptsMaxChars?: number;
}

/**
 * The history a turn replays: in full while it is short; past
 * `summariseAfter` rows, a summary of all but the latest `keepRecent` rows
 * plus the receipts of the summarised turns, then the kept rows. Any failure
 * replays the history in full rather than losing it.
 */
export async function replayAgentHistory(
  options: ReplayAgentHistoryOptions,
): Promise<AgentMessage[]> {
  const { history } = options;
  const boundary = agentSummaryBoundary(
    history,
    options.summariseAfter,
    options.keepRecent,
  );
  if (boundary <= 0) return rebuildAgentHistory(history);
  try {
    const boundarySeq = history[boundary - 1]?.seq ?? 0;
    const stored = options.stored;
    let summary =
      stored?.text && stored.uptoSeq === boundarySeq ? stored.text : null;
    if (!summary) {
      summary = await options.summarise(history.slice(0, boundary));
      if (summary) options.persist({ uptoSeq: boundarySeq, text: summary });
    }
    if (!summary) return rebuildAgentHistory(history);
    const receipts = renderEarlierAgentReceipts(
      history.slice(0, boundary),
      options.earlierReceiptsMaxChars,
    );
    return [
      {
        role: 'user',
        content:
          `<earlier_conversation_summary>\n${summary}\n</earlier_conversation_summary>` +
          (receipts ? `\n\n${receipts}` : ''),
      },
      ...rebuildAgentHistory(history.slice(boundary)),
    ];
  } catch (error) {
    options.onError?.(error);
    return rebuildAgentHistory(history);
  }
}
