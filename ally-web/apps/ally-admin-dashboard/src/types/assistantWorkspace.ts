/**
 * The assistant workspace (book plan P6): the form beside the copilot and the test, driven by the
 * config registry. Shapes mirror ally-be `ConfigRegistryService` (`GET v1/chatbots/:id/copilot/config`).
 */

/** The registry's own grouping, from before the eight groups; still sent for older admins. */
export type AssistantConfigGroup =
  | "personality"
  | "answering"
  | "knowledge"
  | "safety"
  | "channels"
  | "settings";

/**
 * Good Bots phase 2: the lever catalogue's eight groups, the form's sections, in the order a builder
 * sees them (ally-be `levers/lever.types.ts` `LEVER_GROUPS`).
 */
export type AssistantLeverGroup =
  | "about"
  | "knowledge"
  | "answers"
  | "conversations"
  | "actions"
  | "safety_privacy"
  | "channels"
  | "running";

/** One group: its name and the one question it answers (ally-be `LEVER_GROUP_INFO`). */
export interface AssistantLeverGroupInfo {
  id: AssistantLeverGroup;
  label: string;
  question: string;
}

/** One setting as the form and the copilot read it. */
export interface AssistantConfigField {
  name: string;
  label: string;
  group: AssistantConfigGroup;
  /** Good Bots phase 2: the group the form shows it in; absent from an older server. */
  leverGroup?: AssistantLeverGroup;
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
  /** FIX-14DEC 6: only Ally changes it, so the owner's form leaves it out. */
  allyOnly?: boolean;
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
  /** Good Bots phase 2: the eight groups in order; absent from an older server. */
  groups?: AssistantLeverGroupInfo[];
  fields: AssistantConfigField[];
  /**
   * Good Bots phase 5: a guided session may have a practice step (both of its server switches are
   * on); absent from an older server, which means no.
   */
  practiceSteps?: boolean;
  /**
   * FX15 N10: what `{name}` in a guided session reads as to a person ("the organisation" while
   * the bot has no name); absent from an older server.
   */
  orgName?: string;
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
  /**
   * FX21 TA-4: a setting held outside the working copy (who can chat, fixed messages …), so the
   * working copy's pending list doesn't have it; the home's Publish changes publishes it by id.
   */
  held?: boolean;
}

export interface AssistantApplyWaitingResult {
  applied: string[];
  notApplied: { field: string; errorCode: string }[];
  warnings: { field: string; message: string }[];
}
