/**
 * Ask before dropping, and learn (12-25, owner). The words the AI service, this service and the
 * admin share. Contract: docs/product-hub/notes/ASK-LEARN-OUTCOMES-NOTES.md. The migration
 * 1996660000000-AddProductHubAskLearnOutcomes repeats these lists in its CHECKs.
 */

/** What a person is asked for, before an idea is dropped. */
export const ASK_KINDS = [
  /** Too few people or sources: who else has seen it, or where does it show? */
  'evidence',
  /** A required answer the notes don't cover. */
  'answer',
  /** A claim its sources don't support. */
  'source',
  /** No clear strategy goal. */
  'goal',
  /** It may be the same as other work, and an answer would settle it. */
  'overlap',
] as const;
export type AskKind = (typeof ASK_KINDS)[number];

/** A doubt a proposal reaches the product owner with: which check raised it. */
export const DOUBT_CHECKS = [
  'overlap',
  'non_goal',
  'not_good',
  'sources',
] as const;
export type DoubtCheck = (typeof DOUBT_CHECKS)[number];
export interface Doubt {
  check: DoubtCheck;
  /** One plain sentence, as the product owner reads it. */
  text: string;
}

/** What an idea in state `waiting` waits for (`product_hub_generated_drafts.waiting`). */
export interface WaitingFor {
  kind: AskKind;
  since: string;
  /** One or two sentences: what the agent understood. The page shows it when nothing is written. */
  understood: string | null;
  /** Plain words: what is missing. The note shows it if nobody answers. */
  missing: string;
  /** The answers (criterion keys) that are not sure yet. */
  unsure: string[];
}

/** Why an answer ended an idea. */
export const STOP_KINDS = ['not_a_problem', 'same_as'] as const;
export type StopKind = (typeof STOP_KINDS)[number];

/** Where a lesson came from. All but `check` come from a person, and win over it. */
export const LESSON_FROM = [
  'rejected',
  'declined',
  'edited',
  'answered',
  'check',
] as const;
export type LessonFrom = (typeof LESSON_FROM)[number];
export const LESSON_STATUSES = ['active', 'replaced', 'removed'] as const;
export type LessonStatus = (typeof LESSON_STATUSES)[number];

export const ASK_LIMITS = {
  /** Questions one idea may ask before it is written up. */
  PER_IDEA: 2,
  /** New questions one person gets a day from this. */
  PER_PERSON_PER_DAY: 2,
  /** Ideas one run may put on hold to ask. */
  PER_RUN: 3,
  LESSONS_MAX: 10,
  LESSON_MAX: 240,
  EXAMPLES_MAX: 3,
  /** Fewer accepted proposals than this: no examples are sent, so none becomes a template. */
  EXAMPLES_MIN: 2,
  /** A check's overrule count shows once a person has decided this many. */
  OVERRULE_MIN: 3,
} as const;

/** `GET hub-agent/lessons` */
export interface LessonView {
  id: string;
  text: string;
  from: LessonFrom;
  /** The proposal it came from, when there is one to name. */
  about: string | null;
  createdAt: string;
}

/** `GET hub-agent/overrules`: only checks with enough decisions. */
export interface OverruleView {
  check: DoubtCheck;
  accepted: number;
  rejected: number;
}
