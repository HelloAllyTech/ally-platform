/**
 * How each live Statistics chart is counted, in terms a programme lead can
 * repeat to a funder. The words themselves live in the web app's locale files
 * (a chart id has no prose here); this file says WHICH explanation each chart
 * carries, so the page and the code cannot drift apart. A test fails if a live
 * chart has no entry here, or names a term the glossary does not define.
 *
 * Three facts are given for every chart:
 * - `counts`  what is being counted,
 * - `period`  which dates it covers, and whether the period buttons change it,
 * - `terms`   the defined words it relies on (each one has a plain-language
 *             entry in the glossary).
 * A chart that can show counts instead of percentages (a data floor) also gets
 * `smallSample` automatically; see {@link basisFor}.
 */
export const BASIS_COUNTS = [
  'activity',
  /** Each learner by how recently they did anything (a session or a course item). */
  'learnerActivity',
  'courseAssignments',
  /** Replaces `courseAssignments` where the chart counts everyone who can take a course. */
  'courseAudience',
  'courseList',
  'courseItems',
  'scoredSessions',
  'skills',
  'behaviours',
  'ratings',
  'reviews',
  'learnerProfile',
] as const;
export type BasisCounts = (typeof BASIS_COUNTS)[number];

/**
 * - `selected`  follows the period buttons at the top of the tab.
 * - `last90`    always the last 90 days.
 * - `allTime`   everything to date; the period buttons do not change it.
 * - `today`     the position as of today; the period buttons do not change it.
 */
export const BASIS_PERIODS = [
  'selected',
  'last90',
  'allTime',
  'today',
] as const;
export type BasisPeriod = (typeof BASIS_PERIODS)[number];

export const GLOSSARY_TERMS = [
  'learnersCounted',
  'periodButtons',
  'activeLearner',
  'completedSession',
  'scoredSession',
  /** Learner status, from the last activity of any kind. */
  'learnerStatusActivity',
  /** When a learner counts as having started a course. */
  'courseStarted',
  'typical',
  'change',
  'cohort',
  'moduleLevel',
  'skillLevel',
  'trust',
  'smallSample',
] as const;
export type GlossaryTerm = (typeof GLOSSARY_TERMS)[number];

export interface ChartBasis {
  counts: BasisCounts;
  period: BasisPeriod;
  terms: readonly GlossaryTerm[];
}

const b = (
  counts: BasisCounts,
  period: BasisPeriod,
  ...terms: GlossaryTerm[]
): ChartBasis => ({ counts, period, terms });

export const CHART_BASIS: Readonly<Record<string, ChartBasis>> = {
  // Organisation
  'TSQ-001': b('activity', 'selected', 'activeLearner', 'completedSession'),
  'TSQ-002': b('activity', 'selected', 'activeLearner'),
  'TSQ-003': b('activity', 'selected', 'completedSession'),
  'TSQ-005': b('activity', 'selected', 'completedSession'),
  'TSQ-006': b('activity', 'selected', 'completedSession', 'typical'),
  'TSQ-007': b('learnerActivity', 'today', 'learnerStatusActivity'),
  'TSQ-008': b('activity', 'selected', 'completedSession'),
  'TSQ-009': b('activity', 'selected', 'learnerStatusActivity'),
  'TSQ-011': b('activity', 'allTime', 'completedSession'),
  'TSQ-012': b('activity', 'selected', 'completedSession'),
  'TSQ-020': b('scoredSessions', 'selected', 'scoredSession', 'typical'),
  'TSQ-021': b('scoredSessions', 'selected', 'scoredSession', 'change'),
  'TSQ-022': b('scoredSessions', 'selected', 'scoredSession'),
  'TSQ-023': b('learnerActivity', 'today', 'learnerStatusActivity'),
  'TSQ-024': b('skills', 'allTime', 'skillLevel'),
  'TSQ-026': b('ratings', 'selected'),
  'TSQ-027': b('reviews', 'selected', 'completedSession'),
  'TSQ-034': b('reviews', 'last90', 'typical'),
  'TSQ-036': b('skills', 'allTime', 'skillLevel'),
  'TSQ-038': b('courseList', 'today'),
  'TSQ-087': b('reviews', 'allTime', 'scoredSession', 'trust'),
  // Course
  'TSQ-013': b('courseAudience', 'allTime', 'courseStarted'),
  'TSQ-014': b('courseList', 'today'),
  'TSQ-015': b('courseAudience', 'today', 'courseStarted'),
  'TSQ-016': b('courseAudience', 'today', 'courseStarted'),
  'TSQ-017': b('courseAudience', 'allTime', 'courseStarted'),
  'TSQ-018': b('courseItems', 'allTime'),
  'TSQ-019': b('courseItems', 'selected'),
  'TSQ-039': b('courseAudience', 'today', 'courseStarted'),
  'TSQ-041': b('courseAudience', 'allTime', 'courseStarted', 'typical'),
  'TSQ-042': b('courseAssignments', 'allTime'),
  'TSQ-043': b('courseAssignments', 'allTime', 'typical'),
  'TSQ-044': b('scoredSessions', 'allTime', 'cohort', 'scoredSession'),
  'TSQ-045': b('courseItems', 'allTime'),
  'TSQ-046': b('courseItems', 'allTime', 'typical'),
  'TSQ-047': b('courseItems', 'allTime', 'moduleLevel', 'typical'),
  'TSQ-049': b('scoredSessions', 'allTime', 'scoredSession'),
  'TSQ-050': b('behaviours', 'allTime', 'scoredSession'),
  'TSQ-051': b('behaviours', 'allTime', 'scoredSession'),
  'TSQ-053': b('activity', 'allTime', 'completedSession'),
  'TSQ-055': b('scoredSessions', 'allTime', 'scoredSession'),
  'TSQ-083': b('scoredSessions', 'allTime', 'scoredSession'),
  'TSQ-084': b('skills', 'allTime', 'skillLevel'),
  'TSQ-085': b('scoredSessions', 'allTime', 'scoredSession', 'typical'),
  'TSQ-086': b('scoredSessions', 'allTime', 'scoredSession', 'change'),
  'TSQ-088': b('courseItems', 'allTime', 'typical'),
  'TSQ-089': b('courseAudience', 'today', 'courseStarted'),
  // Learner
  'TSQ-062': b('learnerProfile', 'today'),
  'TSQ-063': b('activity', 'selected', 'completedSession'),
  'TSQ-064': b('courseItems', 'today', 'courseStarted'),
  'TSQ-065': b('skills', 'allTime', 'skillLevel'),
  'TSQ-066': b('behaviours', 'allTime', 'scoredSession'),
  'TSQ-070': b('reviews', 'today', 'completedSession'),
};

/** The explanation a chart carries, or undefined when none is written. */
export const basisFor = (
  chartId: string,
  hasDataFloor: boolean,
):
  | { counts: BasisCounts; period: BasisPeriod; terms: GlossaryTerm[] }
  | undefined => {
  const basis = CHART_BASIS[chartId];
  if (!basis) return undefined;
  const terms: GlossaryTerm[] = [...basis.terms];
  if (hasDataFloor && !terms.includes('smallSample')) terms.push('smallSample');
  if (basis.period !== 'selected' && !terms.includes('periodButtons')) {
    terms.push('periodButtons');
  }
  return { counts: basis.counts, period: basis.period, terms };
};
