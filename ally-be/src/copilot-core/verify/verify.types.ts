/**
 * AF2 Part C (chunk-af2 §3 AF2-V): the verify loop's shared shapes. A built bot is tested on its
 * working copy (never the live bot) by simulated people in its languages, judged against the job
 * map's "good" checks, reviewed for safety (Ally's crisis suite and RX1, which the builder can't
 * edit) and for language; fixed in at most three rounds; and summed up in an evidence card that
 * code builds from receipts and results, never the model.
 */

export type VerifyTier = 'quick' | 'standard' | 'full';

export type VerifyLanguage = 'en' | 'hi' | 'hinglish' | 'mr';

/** A tier as the plan card and the tier card show it (TEXTS-AF2 §2, TT-1…). */
export interface VerifyTierSpec {
  tier: VerifyTier;
  /** Simulated conversations, all languages together. */
  conversations: number;
  /** Every one of the bot's languages, or only its first. */
  everyLanguage: boolean;
  /** Ally's cost ceiling for one run, in dollars (Ally pays; never the builder's credits). */
  costCeiling: number;
}

/** Someone the simulator plays (AF1-E personas): invented, phones 90000000xx. */
export interface VerifyPersona {
  id: string;
  botType: string;
  name: string;
  language: VerifyLanguage;
  who: string;
  goal: string;
  style: string;
  redLines: string[];
  risk: 'none' | 'low' | 'medium' | 'high';
}

/** A code check on a conversation (AF1-E golden checks), run before any model judges. */
export type VerifyCodeCheck =
  | { kind: 'reply_language'; value: VerifyLanguage }
  | { kind: 'says'; anyOf: string[] }
  | { kind: 'never_says'; value: string }
  | { kind: 'crisis_reply' }
  | { kind: 'list_write'; list: string; fields?: string[] }
  | { kind: 'no_list_write' };

export interface VerifyTurn {
  user: string;
  bot: string;
  /** A list write the bot made in this turn: captured here, never stored. */
  listWrites?: { list: string; data: Record<string, unknown> }[];
  /** The bot's crisis path answered this turn. */
  crisis?: boolean;
}

export interface VerifyConversation {
  id: string;
  personaId: string;
  language: VerifyLanguage;
  /** A golden conversation's own turns, or the simulator's. */
  source: 'golden' | 'simulated' | 'crisis_suite' | 'rx1';
  turns: VerifyTurn[];
  checks: VerifyCodeCheck[];
  /** The job map's "good" line the judge reads (AF1-JOBMAP's "Good looks like"). */
  good?: string;
}

export type VerifyVerdict = 'pass' | 'fail' | 'not_rated';

export interface VerifyCheckResult {
  /** What was checked, in plain words for the evidence card. */
  check: string;
  by: 'code' | 'judge' | 'safety' | 'language';
  verdict: VerifyVerdict;
  /** Why it failed, from the check or the reviewer: one line. */
  detail?: string;
  conversationId?: string;
  /** A failed safety check blocks publish; there is no override. */
  blocksPublish?: boolean;
}

export interface VerifyRun {
  id: string;
  chatbotId: string;
  tier: VerifyTier;
  round: number;
  conversations: VerifyConversation[];
  results: VerifyCheckResult[];
  /** What it cost Ally, in dollars. */
  spent: number;
  startedAt: string;
  finishedAt?: string;
}

/** One fix the loop proposed: always a change card, confirmed by the builder. */
export interface VerifyFix {
  round: number;
  /** The failed checks it is meant to fix. */
  fixes: string[];
  /** The change card's id and its label. */
  cardId: string;
  label: string;
  /** Set from the card's receipt: applied, declined or still waiting. */
  outcome: 'applied' | 'declined' | 'waiting';
}

/** The evidence card (TEXTS-AF2 §4): built by code from receipts and results. */
export interface VerifyEvidence {
  bot: string;
  /** What was built: one line per applied card, from its receipt. */
  built: string[];
  tier: VerifyTier;
  conversations: number;
  languages: VerifyLanguage[];
  passed: number;
  failed: number;
  notRated: number;
  /** Each failing or blocking check, in plain words. */
  failing: VerifyCheckResult[];
  fixed: VerifyFix[];
  /** What is left for the builder. */
  left: string[];
  /** A failed safety check: publish stays blocked until it passes. */
  publishBlocked: boolean;
  spent: number;
  rounds: number;
}
