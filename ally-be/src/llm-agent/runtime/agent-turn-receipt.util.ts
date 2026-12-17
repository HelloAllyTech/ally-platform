import {
  AgentTurnCall,
  AgentTurnReceipt,
  AgentTurnResultRecord,
} from './agent-turn.types';

/**
 * The receipt under a validated turn: what it read, searched and changed, and
 * what failed — from the tool results and the agent's own state, never from
 * the model's prose. The agent supplies what "changed" means for it; the rest
 * is the same for every agent.
 */

export const clipText = (value: unknown, max: number): string => {
  const flat = String(value ?? '')
    .replace(/\s+/g, ' ')
    .trim();
  return flat.length > max ? `${flat.slice(0, max - 1)}…` : flat;
};

export const plural = (count: number, one: string, many = `${one}s`): string =>
  `${count} ${count === 1 ? one : many}`;

/** One call the turn made, joined to the result it got. */
export interface AgentReceiptCall {
  name: string;
  input: Record<string, any>;
  result: Record<string, any> | undefined;
}

/**
 * Calls and results as the transcript stores them, joined by tool_use id.
 *
 * By occurrence, not by id alone: Gemini's ids were unique only within one
 * response until 2026-10-21, so a stored turn can hold two calls with the same
 * id. The nth call with an id gets the nth result with it.
 */
export function joinCallsToResults(
  toolCalls: AgentTurnCall[] | Record<string, any>[] | null | undefined,
  toolResults:
    | AgentTurnResultRecord[]
    | Record<string, any>[]
    | null
    | undefined,
): AgentReceiptCall[] {
  const queues = new Map<string, Record<string, any>[]>();
  for (const result of (toolResults ?? []) as Record<string, any>[]) {
    const id = String(result?.toolUseId);
    queues.set(id, [...(queues.get(id) ?? []), result]);
  }
  return ((toolCalls ?? []) as Record<string, any>[]).map((call) => ({
    name: String(call?.name ?? ''),
    input: (call?.input ?? {}) as Record<string, any>,
    result: queues.get(String(call?.id))?.shift()?.result as
      | Record<string, any>
      | undefined,
  }));
}

/**
 * Why a call failed, from what it returned. A validation failure's first
 * errors ride along: "invalid" alone gives the reader nothing to act on.
 */
export function describeToolFailure(result: Record<string, any>): string {
  const base = String(result?.message ?? result?.error ?? 'failed');
  const errors = Array.isArray(result?.errors)
    ? (result.errors as unknown[])
        .map((error) =>
          typeof error === 'string'
            ? error
            : String(
                (error as Record<string, unknown>)?.message ??
                  JSON.stringify(error),
              ),
        )
        .filter(Boolean)
    : [];
  if (!errors.length) {
    if (base.length <= 200) return base;
    // Long guidance for the model, cut mid-word ("…a pass…"): its whole sentences that fit say
    // what went wrong without the trailing advice (Ankita's test, 2026-12-16).
    const sentences = base.match(/[^.!?]+[.!?]+(?:\s+|$)/g) ?? [];
    let kept = '';
    for (const sentence of sentences) {
      if ((kept + sentence).trim().length > 200) break;
      kept += sentence;
    }
    return kept.trim() || clipText(base, 200);
  }
  const listed = `${errors.slice(0, 2).join('; ')}${
    errors.length > 2 ? ` (+${errors.length - 2} more)` : ''
  }`;
  const full = `${base} ${listed}`;
  if (full.length <= 300) return full;
  // The message is often long guidance for the model: past its first sentence it pushed the
  // errors themselves off the line, and the trainer saw only "…" (Ankita, 2026-12-15).
  const lead = /^[^.!?]*[.!?]/.exec(base)?.[0] ?? '';
  return clipText(`${lead.length <= 80 ? lead : ''} ${listed}`.trim(), 300);
}

/** What the receipt needs to know about an agent's tools. */
export interface AgentReceiptVocabulary {
  isEnding: (name: string) => boolean;
  isResearch: (name: string) => boolean;
  describeAttempt: (name: string, input: Record<string, any>) => string;
  /**
   * The things a successful lookup read, by name — a guidance chunk, an item.
   * Null when the lookup is a search, which is counted instead.
   */
  describeRead?: (call: AgentReceiptCall) => string[] | null;
  /** What a successful search came back with ("4 matches"). */
  describeFound?: (call: AgentReceiptCall) => string;
  /**
   * Why a call failed, for the person. Default: the result's own message —
   * override where that message is written for the model rather than for them.
   */
  describeFailure?: (call: AgentReceiptCall) => string | null;
  /**
   * A failure that isn't the person's to know about: a step the model got wrong, which the runner
   * already sent back to it. Left off the receipt.
   */
  hideFailure?: (call: AgentReceiptCall) => boolean;
}

/**
 * Whether a later call repaired this failed one: the same tool, succeeding, with every field the
 * failed call tried. A later success on other fields leaves the failure standing.
 */
function repairedLater(
  failed: AgentReceiptCall,
  later: AgentReceiptCall[],
): boolean {
  const fields = Object.keys(failed.input ?? {});
  return later.some(
    (call) =>
      call.name === failed.name &&
      call.result &&
      !call.result.notRun &&
      call.result.ok !== false &&
      fields.every((field) => field in (call.input ?? {})),
  );
}

const unique = (lines: string[]): string[] => [
  ...new Set(lines.filter(Boolean)),
];

/**
 * The receipt for one turn. `changed` is the agent's to compute — from its
 * state at the start and end of the turn wherever it can, so two edits that
 * cancel out change nothing, and say so.
 */
export function buildAgentTurnReceipt(input: {
  calls: AgentReceiptCall[];
  vocabulary: AgentReceiptVocabulary;
  changed: string[];
  noted?: string[];
  warnings?: string[];
  unchangedBecause?: string | null;
}): AgentTurnReceipt {
  const { vocabulary } = input;
  const read: string[] = [];
  const searched: string[] = [];
  const failed: string[] = [];

  input.calls.forEach((call, index) => {
    if (!call.name || vocabulary.isEnding(call.name)) return;
    // A call with no result never ran to completion (an interrupted turn),
    // and one the runner refused never ran at all: neither is done or failed.
    if (!call.result || call.result.notRun) return;
    if (call.result.ok === false) {
      // Retried and done: a later success of the same tool covering the same fields (a plan sent
      // back, then saved) is the outcome; listing the first try read as the turn having failed.
      if (repairedLater(call, input.calls.slice(index + 1))) return;
      if (vocabulary.hideFailure?.(call)) return;
      failed.push(
        `${vocabulary.describeAttempt(call.name, call.input)} — ${
          vocabulary.describeFailure?.(call) ?? describeToolFailure(call.result)
        }`,
      );
      return;
    }
    if (!vocabulary.isResearch(call.name)) return;
    const named = vocabulary.describeRead?.(call);
    if (named) {
      read.push(...named);
    } else {
      const found = vocabulary.describeFound?.(call) ?? 'done';
      searched.push(
        `${vocabulary.describeAttempt(call.name, call.input)} — ${found}`,
      );
    }
  });

  // RX1 C7: "nothing changed" beside a change contradicts it; the changes are the outcome.
  const unchangedBecause = input.changed.length
    ? ''
    : clipText(input.unchangedBecause ?? '', 300);
  const noted = unique(input.noted ?? []);
  return {
    read: unique(read),
    searched: unique(searched),
    changed: unique(input.changed),
    ...(noted.length ? { noted } : {}),
    failed,
    warnings: unique(input.warnings ?? []),
    ...(unchangedBecause ? { unchangedBecause } : {}),
  };
}

/** A receipt-shaped object, or null — rows written before receipts have none. */
export function storedAgentReceipt(
  metadata: Record<string, any> | null | undefined,
): AgentTurnReceipt | null {
  const receipt = metadata?.receipt;
  return receipt && typeof receipt === 'object' && Array.isArray(receipt.read)
    ? (receipt as AgentTurnReceipt)
    : null;
}

/** True when a receipt says nothing — no lookups, no changes, no problems. */
export function agentReceiptIsEmpty(receipt: AgentTurnReceipt): boolean {
  return (
    !receipt.read.length &&
    !receipt.searched.length &&
    !receipt.changed.length &&
    !receipt.noted?.length &&
    !receipt.failed.length &&
    !receipt.warnings.length &&
    !receipt.unchangedBecause
  );
}

/**
 * One line for a history summary: what the turn read, changed and what
 * failed. Searches are counted, not listed — the summary is paid for on
 * every later turn.
 */
export function renderAgentReceiptLine(receipt: AgentTurnReceipt): string {
  const parts: string[] = [];
  if (receipt.read.length) {
    parts.push(
      `read ${receipt.read.slice(0, 6).join(', ')}${
        receipt.read.length > 6 ? ` and ${receipt.read.length - 6} more` : ''
      }`,
    );
  }
  if (receipt.searched.length) {
    parts.push(plural(receipt.searched.length, 'search', 'searches'));
  }
  if (receipt.changed.length) {
    parts.push(`changed: ${receipt.changed.join('; ')}`);
  }
  if (receipt.noted?.length) parts.push(`noted: ${receipt.noted.join('; ')}`);
  if (!receipt.changed.length && receipt.unchangedBecause) {
    parts.push(`unchanged because ${receipt.unchangedBecause}`);
  }
  if (receipt.failed.length) parts.push(`FAILED: ${receipt.failed.join('; ')}`);
  if (receipt.warnings.length) {
    parts.push(`delivered with warnings: ${receipt.warnings.join('; ')}`);
  }
  return parts.join(' · ');
}

/**
 * Tool calls a turn made that code refused, for the transcript row's
 * metadata (a reply sent back is recorded as `sentBack` instead).
 */
export function refusedToolCalls(
  results: { name: string; result: any }[],
): { tool: string; error: string; message: string }[] {
  return results
    .filter(
      (r) =>
        r?.result?.ok === false &&
        r.result.error &&
        r.result.error !== 'not_delivered',
    )
    .slice(0, 12)
    .map((r) => ({
      tool: r.name,
      error: String(r.result.error),
      message: String(r.result.message ?? '').slice(0, 300),
    }));
}
