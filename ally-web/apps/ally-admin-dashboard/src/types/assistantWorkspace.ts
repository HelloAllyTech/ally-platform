/**
 * The assistant workspace (book plan P6): the form beside the copilot and the test, driven by the
 * config registry. Shapes mirror ally-be `ConfigRegistryService` (`GET v1/chatbots/:id/copilot/config`).
 */

export type AssistantConfigGroup =
  | "personality"
  | "answering"
  | "knowledge"
  | "safety"
  | "channels"
  | "settings";

/** One setting as the form and the copilot read it. */
export interface AssistantConfigField {
  name: string;
  label: string;
  group: AssistantConfigGroup;
  value: unknown;
  version: string;
  /** Waits for Apply on a live assistant. */
  staged: boolean;
  /** A change is waiting to go live and `value` is that waiting value. */
  pending?: boolean;
  /** A change asks the person first (safety, access). */
  confirm: boolean;
  role: "build" | "author";
  /** Read-only, with the reason. */
  readOnly: string | null;
  costRaising: boolean;
  affectsAnswers: boolean;
  hint: string | null;
  /**
   * Good Bots phase 1: a lever merged from several stored settings, part by part as the form
   * edits it; null (or absent, from an older server) for a setting with one value.
   */
  form?: AssistantLeverPart[] | null;
  /**
   * Good Bots phase 2: nothing is set, so this value is used, for the reason given (the success
   * measure's suggestion); null or absent otherwise.
   */
  suggested?: { value: string; why: string } | null;
}

/** One part of a merged lever. `key` names it inside the value; null for the value itself. */
export interface AssistantLeverPart {
  key: string | null;
  label: string;
  kind: "text" | "long" | "lines" | "choice" | "toggle" | "number";
  choices?: { value: string | null; label: string }[];
  min?: number;
  max?: number;
}

export interface AssistantConfigSnapshot {
  chatbotId: string;
  live: boolean;
  costLocked: boolean;
  isAuthor: boolean;
  fields: AssistantConfigField[];
}

/** A row of "Waiting to go live". */
export interface AssistantWaitingChange {
  id: string;
  at: string;
  /**
   * Good Bots phase 2: "knowledge" for a passage the copilot added to a live good bot (field
   * `knowledge.chunk_added`, `after.text` its words); a setting otherwise.
   */
  area?: "setting" | "knowledge";
  field: string | null;
  label: string | null;
  before: unknown;
  after: unknown;
  summary: string;
  who: string | null;
  /**
   * Book plan P8: the live value moved after this change was held (someone saved the field
   * another way, such as the older settings form). Apply leaves it alone until someone chooses.
   */
  changedSince?: { now: unknown };
}

export interface AssistantApplyWaitingResult {
  applied: string[];
  notApplied: { field: string; errorCode: string }[];
  warnings: { field: string; message: string }[];
}
