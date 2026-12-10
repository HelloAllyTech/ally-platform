import {
  ChangeActor,
  ChangeArea,
  ChangeOrigin,
  ChangeState,
} from '../enum/assistant-copilot.enum';
import type { SummaryPrefix } from '../history/change-sentence';

/**
 * The one change-event format (G4, C7), shared by settings and knowledge changes so the Undo toast
 * and the History timeline read the same thing whoever made the change and wherever.
 *
 * A producer outside this module (the assistant home's hand edits, the working copy, and from P2
 * the knowledge book) emits `ASSISTANT_CHANGE` with this payload; `ChangeEventService` stores it.
 * Producers never import the store, so the module graph stays one-way.
 */
export const ASSISTANT_CHANGE = 'assistant.change';

/** A live assistant's staged fields were applied: their waiting changes are live now. */
export const ASSISTANT_CHANGES_APPLIED = 'assistant.changes-applied';

export interface AssistantChangesApplied {
  chatbotId: string;
  fields: string[];
  /**
   * Good Bots phase 2: the waiting passages Apply made live (chunk ids). Their waiting History
   * rows become applied.
   */
  passages?: string[];
}

export interface AssistantChangeInput {
  chatbotId: string;
  area: ChangeArea;
  origin: ChangeOrigin;
  actor: ChangeActor;
  userId?: number | null;
  /** The config registry's field, or a knowledge operation's kind ("knowledge.add"). */
  field?: string | null;
  label?: string | null;
  before?: unknown;
  after?: unknown;
  /**
   * A headline of the writer's own ("Moved a passage to “Fees”"). Left out, the History says the
   * change in words from the field, its before and after (`history/change-sentence.ts`); either
   * way the stored summary ends with whether it is live or waiting.
   */
  summary?: string | null;
  /** Undid, Discarded or Restored: the row reverses or brings back another change. */
  prefix?: SummaryPrefix | null;
  /** For a restore: when the version it brought back was made. */
  restoredFrom?: Date | string | null;
  /** The good bot has gone live, when the writer knows (a draft's changes are never "Live now"). */
  botLive?: boolean;
  reason?: string | null;
  costNote?: string | null;
  state?: ChangeState;
  operationId?: string | null;
  undoes?: string | null;
  copilotMessageId?: string | null;
  detail?: Record<string, unknown> | null;
}

/** A History row, as the client shows it and the toast reads it. */
export interface AssistantChangeView {
  id: string;
  at: string;
  area: ChangeArea;
  origin: ChangeOrigin;
  actor: ChangeActor;
  who: string | null;
  /**
   * Who or what made it, in words: "You", a teammate's name, "The copilot, after you approved it",
   * "Ally", "A template upgrade, started by you".
   */
  by: string;
  field: string | null;
  label: string | null;
  before: unknown;
  after: unknown;
  /** The change in words, ending with whether it is live or waiting. */
  summary: string;
  /** The summary already shows the whole before and after: a Details disclosure would repeat it. */
  valuesInTitle: boolean;
  reason: string | null;
  costNote: string | null;
  state: ChangeState;
  /** "Live now" for knowledge, "Waiting to go live" for a staged setting or a waiting passage. */
  badge: 'live_now' | 'waiting' | null;
  undone: boolean;
  /** The one button its row shows: Undo on the newest change to a field, Restore on older ones. */
  action: 'undo' | 'restore' | null;
}
