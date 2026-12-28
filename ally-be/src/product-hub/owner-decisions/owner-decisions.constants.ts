/**
 * 12-15 (plan.md HP11): a manual Opportunity ends in the product owner's decision. Every value is
 * defined once here; migration 1995900000000-AddProductHubOwnerDecisions repeats the enums in its
 * CHECKs.
 */
export const OWNER_DECISION_STATUSES = [
  'waiting',
  'accepted',
  'rejected',
  /** The creator closed or deleted the idea while it waited. */
  'withdrawn',
] as const;
export type OwnerDecisionStatus = (typeof OWNER_DECISION_STATUSES)[number];

/**
 * What was sent to the product owners: a person's idea (HP11), or a draft the Hub agent wrote
 * (the weekly generator, later). Migration 1995920000000 ties each to its subject in a CHECK.
 */
export const OWNER_DECISION_ORIGINS = ['manual', 'agent'] as const;
export type OwnerDecisionOrigin = (typeof OWNER_DECISION_ORIGINS)[number];

export const OWNER_DECISION_ASSIGNEES = ['person', 'builder'] as const;
export type OwnerDecisionAssignee = (typeof OWNER_DECISION_ASSIGNEES)[number];

/**
 * 12-28 (owner): why something is turned down, in one click. A comment may be added; `other` needs
 * one. `off_strategy` is the same key a candidate's 👎 uses, so both are learned from together.
 */
export const OWNER_REJECT_REASONS = [
  { key: 'not_priority', label: 'Not a priority' },
  { key: 'already_have', label: 'We already have this' },
  { key: 'off_strategy', label: "Doesn't fit our strategy" },
  { key: 'unclear', label: 'Too unclear' },
  { key: 'other', label: 'Other' },
] as const;
export type OwnerRejectReason = (typeof OWNER_REJECT_REASONS)[number]['key'];

export const OWNER_DECISION_LIMITS = {
  /** Rejection feedback, required. */
  FEEDBACK_MIN: 3,
  FEEDBACK_MAX: 2000,
  /** Rows the Decisions list reads at once. */
  LIST_MAX: 100,
  /** Rejection feedback the weekly packer reads in one page. */
  FEEDBACK_PAGE_MAX: 500,
} as const;
