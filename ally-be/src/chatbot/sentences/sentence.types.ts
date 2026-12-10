import type { Condition } from '../tables/condition';

/**
 * TE1 (ENGINE-SPEC §5.1): one rule. Rules, follow-ups, reminders and reply checks all have this one
 * shape. Stored in `assistant_sentences.definition`; scope, hard, mode and position have columns.
 */
export interface Part {
  id: string;
  settings?: Record<string, unknown>;
}

export interface SentenceDef {
  when: Part;
  only_if?: Condition;
  /** In order. A check sentence has `check` instead. */
  then?: Part[];
  check?: Part;
  /** Who it's for, from a list or step card; the whole bot when absent. */
  limits?: {
    per_person?: { max: number; per: 'ever' | 'day' | 'week' | 'run' };
    cooldown_hours?: number;
  };
  /** Set when the owner chose which of two disagreeing rules wins (§5.5). */
  yields_to?: string;
  wins_over?: string;
}

export type SentenceScope =
  | { bot: true }
  | { list: string }
  | { procedure: string };

export interface Sentence {
  key: string;
  scope: SentenceScope;
  def: SentenceDef;
  /** Hard: code enforces it. Soft: an instruction the model is given. */
  hard: boolean;
  on: boolean;
  position: number;
  mode: 'live' | 'log_only';
  origin?: { template: string; version: number | null; block: string } | null;
}

/** What a lint says, in owner words (TEXTS-TE1 §5 "Save checks"), with a one-tap fix if any. */
export interface Lint {
  code:
    | 'unknown'
    | 'missing'
    | 'crisis_protected'
    | 'upset_protective_only'
    | 'anonymous_reveals'
    | 'conflict_limit'
    | 'collision'
    | 'unreachable'
    | 'instruction_vs_rule';
  /** `refuse` can't be saved; `ask` needs the owner's choice; `note` is shown only. */
  level: 'refuse' | 'ask' | 'note';
  message: string;
  fix?: { label: string; patch: Partial<SentenceDef> };
}
