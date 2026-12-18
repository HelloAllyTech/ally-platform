import type { ReadyMadeList } from '../chatbot/lists/ready-made-lists';
import type { SessionScript } from '../chatbot/sessions/session-script';
import type { SentenceDef } from '../chatbot/sentences/sentence.types';
import type { ExactAnswer } from '../chatbot/exact-answers/exact-answer';
import type { StarterCase } from '../chatbot/templates/templates';

/**
 * MESH5 §2a: one shelf part in its fixed form. No bot has a stored "TE1 document" (Step 0,
 * finding 1), so a part is a container for the four kinds of part the engine already runs (lists,
 * steps, when → then rules, exact answers) in their existing shapes, plus the four starter
 * helpers (§2c). Nothing here is a new kind of behaviour: installing a part writes the same rows a
 * template or an owner writes today. Pure: types and small readers, no I/O.
 */

export const SHELF_PART_KINDS = [
  'list',
  'steps',
  'rule',
  'exact_answers',
  'helper',
] as const;
export type ShelfPartKind = (typeof SHELF_PART_KINDS)[number];

/** The kinds the designer may draft (§2b). Helpers are Ally's only. */
export const DESIGNABLE_KINDS: readonly ShelfPartKind[] = [
  'list',
  'steps',
  'rule',
  'exact_answers',
];

/** The four starter helpers (§2c), each its own router job. */
export const HELPER_IDS = [
  'fact_check',
  'translate',
  'tone',
  'summarise',
] as const;
export type HelperId = (typeof HELPER_IDS)[number];

/** A rule as a part carries it: its key and definition. Scope comes from where it travels. */
export interface PartRule {
  key: string;
  def: SentenceDef;
}

/**
 * Lists that travel together (one that points at another moves with it, Step 0 default), with the
 * rules scoped to them. Never rows.
 */
export interface ListPartBody {
  kind: 'list';
  lists: ReadyMadeList[];
  /** Rules scoped to one of these lists, by list key. */
  rules?: { list: string; rule: PartRule }[];
}

export interface StepsPartBody {
  kind: 'steps';
  script: SessionScript;
}

/** Bot-wide when → then rules that are not safety rules. */
export interface RulePartBody {
  kind: 'rule';
  rules: PartRule[];
}

export interface ExactAnswersPartBody {
  kind: 'exact_answers';
  answers: ExactAnswer[];
}

export interface HelperPartBody {
  kind: 'helper';
  helper: HelperId;
  /** The tone polisher's setting; nothing else takes one. */
  tone?: 'warm' | 'simple' | 'formal' | 'short';
}

export type ShelfPartBody =
  | ListPartBody
  | StepsPartBody
  | RulePartBody
  | ExactAnswersPartBody
  | HelperPartBody;

/** One version of a part, as `shelf_part_versions.body` stores it. */
export interface ShelfPart {
  v: 1;
  title: string;
  description: string;
  /** BCP-47 codes the part's texts are written in (`en`, `hi`, `hi-latn`…). */
  languages: string[];
  body: ShelfPartBody;
  /** The part's own tests: the template checkups that touch it, or the designer's. */
  tests: StarterCase[];
}

export const SHELF_PART_LIMITS = {
  titleChars: 80,
  descriptionChars: 300,
  lists: 4,
  rules: 10,
  tests: 20,
} as const;

/** The list keys a part brings, in install order. */
export function listKeysOf(part: ShelfPart): string[] {
  return part.body.kind === 'list' ? part.body.lists.map((l) => l.key) : [];
}

/** The rule keys a part brings, scoped or bot-wide. */
export function ruleKeysOf(part: ShelfPart): string[] {
  if (part.body.kind === 'rule') return part.body.rules.map((r) => r.key);
  if (part.body.kind === 'list')
    return (part.body.rules ?? []).map((r) => r.rule.key);
  return [];
}
