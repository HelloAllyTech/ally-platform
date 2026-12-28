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
export const LESSON_STATUSES = [
  'active',
  'replaced',
  'retired',
  'removed',
] as const;
export type LessonStatus = (typeof LESSON_STATUSES)[number];
/**
 * Why the agent changed a lesson. From looking at the list: people went `against` it, the problem
 * it warns of came `again`, or two said the `same` or `clash`ed. While learning: a `newer` one says
 * it, or the list was `full`.
 */
export const LESSON_CARE = ['against', 'again', 'same', 'clash'] as const;
export type LessonCare = (typeof LESSON_CARE)[number];
export interface LessonChanged {
  kind: LessonCare | 'newer' | 'full';
  /** How many of the decided proposals (`of`) said so; 0 when it wasn't about proposals. */
  count: number;
  of: number;
}

export const ASK_LIMITS = {
  /** Questions one idea may ask before it is written up. */
  PER_IDEA: 2,
  /** New questions one person gets a day from this. */
  PER_PERSON_PER_DAY: 2,
  /** Ideas one run may put on hold to ask. */
  PER_RUN: 3,
  LESSONS_MAX: 10,
  LESSON_MAX: 240,
  /** New decisions on proposals written with a lesson before the agent looks at how it does. */
  LESSON_DECIDED_MIN: 3,
  /** The newest decisions it then reads. */
  LESSON_OUTCOMES_MAX: 12,
  /** How long a change of the agent's shows in Settings, with its undo. */
  LESSON_CHANGES_DAYS: 60,
  EXAMPLES_MAX: 3,
  /** Fewer accepted proposals than this: no examples are sent, so none becomes a template. */
  EXAMPLES_MIN: 2,
  /** A check's overrule count shows once a person has decided this many. */
  OVERRULE_MIN: 3,
  /** Months of decisions Settings shows. */
  RESULT_MONTHS: 12,
} as const;

/** `GET hub-agent/lessons` */
export interface LessonView {
  id: string;
  text: string;
  from: LessonFrom;
  /** The proposal it came from, when there is one to name. */
  about: string | null;
  createdAt: string;
  /** Null until a run compared it with the others. */
  lookedAt: string | null;
  /** A person put it back; the agent leaves it alone. */
  pinned: boolean;
}

/** `GET hub-agent/lessons`: what the agent changed in the list, the newest first. */
export interface LessonChangeView extends LessonChanged {
  /** Of one of the lessons it changed: what `restore` takes. */
  id: string;
  was: string[];
  /** The lesson that stands there now; null when none does. */
  now: string | null;
  at: string;
  /** Not once the lesson that stands there now was itself changed or removed. */
  canUndo: boolean;
}

/** What product owners made of some proposals. The three never overlap. */
export interface ProposalCounts {
  /** Accepted, and nobody changed it. */
  accepted: number;
  /** Accepted, and a person changed its words. */
  edited: number;
  rejected: number;
}

/** One lesson's proposals. How they did; never that the lesson caused it. */
export interface LessonResults extends ProposalCounts {
  waiting: number;
}

/** `GET hub-agent/results`: by the month (IST) of the decision, the oldest first. */
export interface ProposalResults {
  months: ({ month: string } & ProposalCounts)[];
  /** When the first proposal was written with a lesson; null until one is. */
  lessonsSince: string | null;
}

/** `GET hub-agent/overrules`: only checks with enough decisions. */
export interface OverruleView {
  check: DoubtCheck;
  accepted: number;
  rejected: number;
}
