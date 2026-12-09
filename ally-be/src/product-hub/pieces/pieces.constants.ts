/**
 * Piece state and locking (chunk 05). Every value is defined once here; the migration
 * 1994570000000-CreateProductHubPieceState repeats the enums in its CHECKs.
 */

/** A piece of one idea is open (collecting evidence) or locked (its required criteria are met). */
export const IDEA_PIECE_STATES = ['open', 'locked'] as const;
export type IdeaPieceState = (typeof IDEA_PIECE_STATES)[number];

/** What a matrix cell said when the piece was pinned (`not_used` pieces are never pinned). */
export const PINNED_REQUIREMENTS = [
  'required',
  'required_if_ui',
  'optional',
] as const;
export type PinnedRequirement = (typeof PINNED_REQUIREMENTS)[number];

/** Evidence is an answer from a person, or a source that can be checked. */
export const EVIDENCE_KINDS = ['answer', 'source'] as const;
export type EvidenceKind = (typeof EVIDENCE_KINDS)[number];

/** How well one piece of evidence meets its criterion, as recorded. */
export const EVIDENCE_GRADES = ['met', 'partly_met', 'missing'] as const;
export type EvidenceGrade = (typeof EVIDENCE_GRADES)[number];

/**
 * Who or what recorded a piece of evidence:
 * - `person`: someone on the Hub, from their own answer or a source they cite;
 * - `code_check`: a check in ally-be code (named in `recordedByCheck`);
 * - `judge`: the grading judge on the shared critic (Strategy port chunk 16; not bound yet).
 */
export const EVIDENCE_RECORDERS = ['person', 'code_check', 'judge'] as const;
export type EvidenceRecorder = (typeof EVIDENCE_RECORDERS)[number];

/** A criterion's verdict, decided in code from its evidence. */
export const CRITERION_VERDICTS = ['met', 'partly_met', 'missing'] as const;
export type CriterionVerdict = (typeof CRITERION_VERDICTS)[number];

/** A piece's history. */
export const PIECE_EVENT_KINDS = [
  'locked',
  'reopened',
  'version_moved',
  'reopen_proposed',
  /** A person added a section the type marks optional (PRD "Add requirements"). */
  'added',
] as const;
export type PieceEventKind = (typeof PIECE_EVENT_KINDS)[number];

/** Who did it. Only a `person` reopens; `agent`, `code_check` and `judge` only propose. */
export const PIECE_EVENT_ACTORS = [
  'person',
  'code_check',
  'judge',
  'agent',
] as const;
export type PieceEventActor = (typeof PIECE_EVENT_ACTORS)[number];

/** A reopening proposal waits for a person: open, then accepted (a reopen) or declined. */
export const PROPOSAL_STATUSES = ['open', 'accepted', 'declined'] as const;
export type ProposalStatus = (typeof PROPOSAL_STATUSES)[number];

export const PIECE_LIMITS = {
  /** An answer or a quote. */
  QUOTE_MAX: 4000,
  SOURCE_REF_MAX: 500,
  SOURCE_LABEL_MAX: 200,
  REASON_MAX: 1000,
  CHECK_NAME_MAX: 60,
  /** Idea summaries on My ideas. */
  SUMMARY_MAX: 200,
} as const;

/** The advisory-lock namespace for "one writer per idea" (HP4); the second key is the idea. */
export const IDEA_LOCK_NAMESPACE = 1994570000;
