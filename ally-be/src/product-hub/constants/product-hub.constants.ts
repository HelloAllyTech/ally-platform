/**
 * Product Hub Settings vocabulary (docs/product-hub/plan.md, chunk 01). Every value a CHECK
 * constraint in migration 1994520000000-CreateProductHubSettings also names lives here once;
 * a new value needs both this list and a new migration that widens the CHECK.
 *
 * Hub content (ideas, answers, documents) never lives in code or in the repo. These are the
 * Settings' shapes only; the seeded rows are generic process wording.
 */

/** The interview agents a piece can name. A new piece reuses one of these with its own criteria. */
export const PRODUCT_HUB_AGENTS = [
  'idea',
  'strategy',
  'prd',
  'design',
  'engineering',
] as const;
export type ProductHubAgent = (typeof PRODUCT_HUB_AGENTS)[number];

/**
 * Who may answer the questions a criterion raises:
 * - `idea_owner`: the idea's owner, from their own knowledge;
 * - `expertise`: whoever holds the criterion's own expertise tag;
 * - `piece_expertise`: whoever holds one of the piece's default expertise tags (the Engineering
 *   doc names all four engineering tags, and the idea's area picks the person).
 */
export const PRODUCT_HUB_ANSWERERS = [
  'idea_owner',
  'expertise',
  'piece_expertise',
] as const;
export type ProductHubAnswerer = (typeof PRODUCT_HUB_ANSWERERS)[number];

/**
 * What counts as evidence that a criterion is met. Code checks the rule (plan.md HP3); a model
 * only grades whether a quote or source supports the criterion.
 * - `answer`: an answer from someone allowed to answer it;
 * - `source`: a cited source;
 * - `answer_and_source`: both;
 * - `two_sources`: two independent sources from different classes (PRD v2.0 §9.13): a person's
 *   answer plus a checkable source, or two checkable sources of different kinds (code, wiki,
 *   analytics, interviews, bugs, Manual, Roadmap, a linked idea, strategy, web). A person's
 *   answer is one weak source; beside an answer, a `web` source alone is not enough.
 */
export const PRODUCT_HUB_EVIDENCE_RULES = [
  'answer',
  'source',
  'answer_and_source',
  'two_sources',
] as const;
export type ProductHubEvidenceRule =
  (typeof PRODUCT_HUB_EVIDENCE_RULES)[number];

/** A cell of the types × pieces matrix. A missing cell means `not_used`. */
export const PRODUCT_HUB_REQUIREMENTS = [
  'required',
  'required_if_ui',
  'optional',
  'not_used',
] as const;
export type ProductHubRequirement = (typeof PRODUCT_HUB_REQUIREMENTS)[number];

/** The decisions Settings routes (PRD §7.3). One row each, seeded by the migration. */
export const PRODUCT_HUB_DECISIONS = [
  'assign_leader',
  'reassign_agent_idea',
  'drop_idea',
  'reopen_piece',
  'merge_duplicates',
  'edit_settings',
] as const;
export type ProductHubDecision = (typeof PRODUCT_HUB_DECISIONS)[number];

/** The roles a decision row can name instead of a person. */
export const PRODUCT_HUB_DECISION_ROLES = [
  'idea_owner',
  'product_owner',
  /** The idea owner, or anyone holding the piece's expertise (reopening a locked piece). */
  'idea_owner_or_piece_expertise',
  /** The owner of the older of two duplicate ideas. */
  'older_idea_owner',
] as const;
export type ProductHubDecisionRole =
  (typeof PRODUCT_HUB_DECISION_ROLES)[number];

export const PRODUCT_HUB_HOLDER_KINDS = ['role', 'person'] as const;
export type ProductHubHolderKind = (typeof PRODUCT_HUB_HOLDER_KINDS)[number];

/**
 * Which roles each decision may name (PRD §7.3, "Default" and "Can move to"). A person can hold
 * any decision. The first role is the default the migration seeds.
 */
export const PRODUCT_HUB_DECISION_ALLOWED_ROLES: Record<
  ProductHubDecision,
  readonly ProductHubDecisionRole[]
> = {
  assign_leader: ['idea_owner', 'product_owner'],
  reassign_agent_idea: ['product_owner'],
  drop_idea: ['idea_owner', 'product_owner'],
  reopen_piece: ['idea_owner_or_piece_expertise', 'product_owner'],
  merge_duplicates: ['older_idea_owner', 'product_owner'],
  edit_settings: ['product_owner'],
};

/** What the audit log records an edit against. */
export const PRODUCT_HUB_AUDIT_AREAS = [
  'general',
  'piece',
  'criteria',
  'type',
  'matrix',
  'expertise',
  'people',
  'decision',
] as const;
export type ProductHubAuditArea = (typeof PRODUCT_HUB_AUDIT_AREAS)[number];

export const PRODUCT_HUB_LIMITS = {
  KEY_MAX: 60,
  NAME_MAX: 120,
  LABEL_MAX: 200,
  CHECK_MAX: 2000,
  AREA_MAX: 60,
  AREAS_PER_PERSON_MAX: 20,
  CRITERIA_PER_SET_MAX: 40,
  /** Working days before a passed question or waiting decision gets its one nudge. */
  REMINDER_WORKING_DAYS_MIN: 1,
  REMINDER_WORKING_DAYS_MAX: 20,
} as const;

/** Keys are lower snake case and never change once created: later chunks join on them. */
export const PRODUCT_HUB_KEY_PATTERN = /^[a-z][a-z0-9_]*$/;
