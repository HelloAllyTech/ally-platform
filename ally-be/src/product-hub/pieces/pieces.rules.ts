import type {
  ProductHubAnswerer,
  ProductHubDecisionRole,
  ProductHubEvidenceRule,
  ProductHubHolderKind,
  ProductHubRequirement,
} from '../constants/product-hub.constants';
import {
  contextLabel,
  EVIDENCE_PLAN_CLASS,
  isEvidencePlanRef,
  ruleMet,
  sourceClassOf,
  twoSourcesWay,
  verifyQuote,
  WEAK_SOURCE_CLASSES,
  type VerifiedEvidence,
} from '../old-roadmap/old-roadmap.rules';

/**
 * Chunk 10q: an `answer` check is also met by a checkable source of Ally's own (not the web) that
 * the grader found plainly states it, so the owner is not asked what Ally's data already shows.
 * Research-only grades below the settle bar never reach here as met (`belowSettleBar`).
 */
const hubRuleMet = (
  rule: CriterionRule['evidenceRule'],
  counting: VerifiedEvidence[],
): boolean =>
  ruleMet(rule, counting) ||
  (rule === 'answer' &&
    counting.some(
      (e) =>
        e.kind === 'source' &&
        !WEAK_SOURCE_CLASSES.includes(
          e.sourceClass ?? sourceClassOf({ sourceId: e.sourceId }),
        ),
    ));
import { agentWrittenState, type AgentPartState } from './agent-written.rules';
import type {
  CriterionVerdict,
  EvidenceGrade,
  EvidenceKind,
  EvidenceRecorder,
  PinnedRequirement,
} from './pieces.constants';

/**
 * Piece state and locking as pure rules (chunk 05, plan.md HP3): code decides each criterion's
 * verdict and whether a piece locks. A model (the grading judge, port chunk 16) only records
 * evidence through the same path a person or a code check does.
 */

// ── Pinning (HP5) ──────────────────────────────────────────────────────────────

export interface MatrixCell {
  pieceId: string;
  requirement: Exclude<ProductHubRequirement, 'not_used'>;
}

export interface PinRow {
  pieceId: string;
  criteriaSetId: string;
  requirement: PinnedRequirement;
  needed: boolean | null;
}

/**
 * Whether a pinned piece is needed for the idea: required pieces are, optional ones aren't,
 * and a `required_if_ui` piece is unknown until a person says whether the idea has screens.
 */
export function neededFor(requirement: PinnedRequirement): boolean | null {
  if (requirement === 'required') return true;
  if (requirement === 'optional') return false;
  return null;
}

/** The pieces an idea pins: every piece its type uses in the matrix, at its current criteria. */
export function planPins(
  cells: MatrixCell[],
  currentSets: { pieceId: string; criteriaSetId: string }[],
  alreadyPinned: Set<string>,
): PinRow[] {
  const sets = new Map(currentSets.map((s) => [s.pieceId, s.criteriaSetId]));
  return cells.flatMap((cell) => {
    const criteriaSetId = sets.get(cell.pieceId);
    if (!criteriaSetId || alreadyPinned.has(cell.pieceId)) return [];
    return [
      {
        pieceId: cell.pieceId,
        criteriaSetId,
        requirement: cell.requirement,
        needed: neededFor(cell.requirement),
      },
    ];
  });
}

// ── Who may answer, who may reopen ─────────────────────────────────────────────

export interface CriterionRule {
  key: string;
  label: string;
  required: boolean;
  evidenceRule: ProductHubEvidenceRule;
  answeredBy: ProductHubAnswerer;
  expertiseTagId: string | null;
}

/**
 * Whether a person's answer counts for a criterion: the idea owner for `idea_owner`; a holder
 * of the criterion's tag for `expertise`; a holder of one of the piece's default tags for
 * `piece_expertise`. Anyone may still record an answer; it just doesn't meet an `answer` rule.
 */
export function answererAllowed(
  criterion: Pick<CriterionRule, 'answeredBy' | 'expertiseTagId'>,
  who: {
    userId: number;
    ideaOwnerId: number;
    userTagIds: ReadonlySet<string>;
    pieceTagIds: readonly string[];
  },
): boolean {
  switch (criterion.answeredBy) {
    case 'idea_owner':
      return who.userId === who.ideaOwnerId;
    case 'expertise':
      return (
        !!criterion.expertiseTagId &&
        who.userTagIds.has(criterion.expertiseTagId)
      );
    case 'piece_expertise':
      return who.pieceTagIds.some((t) => who.userTagIds.has(t));
    default:
      return false;
  }
}

export interface ReopenHolder {
  holderKind: ProductHubHolderKind;
  holderRole: ProductHubDecisionRole | null;
  holderUserId: number | null;
}

/**
 * Whether this person holds the `reopen_piece` decision for this piece (Settings, PRD §7.3).
 * No row reads as the seeded default: the idea owner or the piece's expertise.
 */
export function holdsReopen(
  holder: ReopenHolder | null,
  who: {
    userId: number;
    ideaOwnerId: number;
    productOwnerUserId: number | null;
    userTagIds: ReadonlySet<string>;
    pieceTagIds: readonly string[];
  },
): boolean {
  const h: ReopenHolder = holder ?? {
    holderKind: 'role',
    holderRole: 'idea_owner_or_piece_expertise',
    holderUserId: null,
  };
  if (h.holderKind === 'person') return h.holderUserId === who.userId;
  switch (h.holderRole) {
    case 'product_owner':
      return who.productOwnerUserId === who.userId;
    case 'idea_owner':
      return who.ideaOwnerId === who.userId;
    case 'idea_owner_or_piece_expertise':
      return (
        who.ideaOwnerId === who.userId ||
        who.pieceTagIds.some((t) => who.userTagIds.has(t))
      );
    default:
      return false;
  }
}

// ── Verdicts and the lock rule (HP3) ───────────────────────────────────────────

export interface EvidenceFact {
  id: string;
  criterionKey: string;
  kind: EvidenceKind;
  grade: EvidenceGrade;
  recordedBy: EvidenceRecorder;
  /** False for a person's answer when they weren't allowed to answer that criterion. */
  counts: boolean;
  sourceRef: string | null;
  /** Where it came from, in plain words (for "Backed by: …"). */
  sourceLabel?: string | null;
  linkedIdeaId: string | null;
  quote: string | null;
  withdrawnAt: Date | null;
}

/**
 * How a met `two_sources` check was settled: by evidence ("Backed by: …", each source once), or
 * by a plan for the experiment that will produce it ("Evidence to gather: …"). An Opportunity born
 * on a plan says its evidence is still to come.
 */
export type EvidenceSettlement =
  | { by: 'evidence'; sources: string[] }
  | { by: 'plan'; plan: string };

export interface CriterionOutcome {
  key: string;
  verdict: CriterionVerdict;
  /** What is still needed, in plain words, when it isn't met. */
  shortfall: string | null;
  /** `two_sources` only, when met: which way it was settled. */
  settledBy?: EvidenceSettlement | null;
  /**
   * 12-22, the short interview: the check rests on what the interview's agent wrote (an answer, a
   * question it left open, or a conflict it marked), not on a person's answer.
   */
  written?: AgentPartState | null;
}

const SHORTFALL: Record<ProductHubEvidenceRule, string> = {
  answer: 'Needs an answer from the people who own it.',
  source: 'Needs a source that can be checked.',
  answer_and_source: 'Needs both an answer and a source that can be checked.',
  two_sources:
    "Needs a source that can be checked (a person's answer or a web page alone isn't enough), or a plan for the experiment that will show it.",
};

const normaliseRef = (ref: string) => ref.trim().toLowerCase();

/** Two quotes from one source are one source: a source is its linked note or its reference. */
export function sourceIdOf(e: EvidenceFact): string {
  if (e.kind === 'answer') return `answer:${e.id}`;
  if (e.linkedIdeaId) return `note:${e.linkedIdeaId}`;
  if (e.sourceRef) return `ref:${normaliseRef(e.sourceRef)}`;
  return `evidence:${e.id}`;
}

/**
 * A criterion's verdict from its active evidence:
 * - met: the evidence graded met, counting only answers from people allowed to answer it,
 *   satisfies the criterion's evidence rule;
 * - partly met: some evidence graded met or partly met, but short of the rule;
 * - missing: none. "Missing" means not shown yet, never shown false [FP-0485].
 */
export function criterionVerdict(
  criterion: CriterionRule,
  evidence: EvidenceFact[],
): CriterionOutcome {
  const states = evidence
    .filter((e) => e.criterionKey === criterion.key && !e.withdrawnAt)
    .map(agentWrittenState)
    .filter((s): s is AgentPartState => !!s);
  if (!states.length) return evidenceVerdict(criterion, evidence);
  if (states.includes('conflict')) {
    return {
      key: criterion.key,
      verdict: 'partly_met',
      shortfall: 'Goes against the strategy. The product owner decides.',
      written: 'conflict',
    };
  }
  const own = evidenceVerdict(
    criterion,
    evidence.filter((e) => !agentWrittenState(e)),
  );
  // What a person or a source settled without the agent is theirs.
  if (own.verdict === 'met') return own;
  return {
    ...evidenceVerdict(criterion, evidence),
    written: states.includes('answer') ? 'answer' : 'open',
  };
}

function evidenceVerdict(
  criterion: CriterionRule,
  evidence: EvidenceFact[],
): CriterionOutcome {
  const active = evidence.filter(
    (e) =>
      e.criterionKey === criterion.key &&
      !e.withdrawnAt &&
      e.grade !== 'missing',
  );
  if (!active.length) {
    return { key: criterion.key, verdict: 'missing', shortfall: null };
  }
  // Chunk 10q: once the product owner accepted "Outside the current bets", the owner's answer
  // saying so counts with that decision, even where the grader found it short of a reason.
  const accepted = active.some(
    (e) =>
      e.kind === 'source' &&
      e.grade === 'met' &&
      String(e.sourceRef ?? '').startsWith('bet_decision:'),
  );
  const met = active.filter(
    (e) =>
      e.counts &&
      (e.grade === 'met' ||
        (accepted &&
          e.kind === 'answer' &&
          String(e.quote ?? '')
            .trim()
            .startsWith('Outside the current bets'))),
  );
  const counting: VerifiedEvidence[] = met.map((e) => ({
    sourceId: sourceIdOf(e),
    kind: e.kind,
    label: contextLabel(e.sourceRef) ?? e.sourceLabel ?? '',
    quote: e.quote ?? '',
    sourceClass:
      e.kind === 'source'
        ? sourceClassOf({
            sourceRef: e.sourceRef,
            linkedIdeaId: e.linkedIdeaId,
          })
        : isEvidencePlanRef(e.sourceRef)
          ? EVIDENCE_PLAN_CLASS
          : undefined,
  }));
  if (hubRuleMet(criterion.evidenceRule, counting)) {
    return {
      key: criterion.key,
      verdict: 'met',
      shortfall: null,
      ...(criterion.evidenceRule === 'two_sources'
        ? { settledBy: settlement(counting) }
        : {}),
    };
  }
  const notCounted = active.some((e) => e.kind === 'answer' && !e.counts);
  return {
    key: criterion.key,
    verdict: 'partly_met',
    shortfall:
      notCounted && criterion.evidenceRule !== 'source'
        ? `${SHORTFALL[criterion.evidenceRule]} An answer recorded here came from someone who doesn't answer this check, so it doesn't count yet.`
        : SHORTFALL[criterion.evidenceRule],
  };
}

/** "Backed by: …" (each gathered source once, by its label) or "Evidence to gather: …". */
function settlement(counting: VerifiedEvidence[]): EvidenceSettlement | null {
  const way = twoSourcesWay(counting);
  if (way === 'plan') {
    const plan = counting.find(
      (e) => e.kind === 'answer' && e.sourceClass === EVIDENCE_PLAN_CLASS,
    );
    return { by: 'plan', plan: plan?.quote ?? '' };
  }
  if (way !== 'evidence') return null;
  const seen = new Set<string>();
  const sources: string[] = [];
  for (const e of counting) {
    if (e.kind !== 'source' || seen.has(e.sourceId)) continue;
    seen.add(e.sourceId);
    sources.push(e.label || 'A source');
  }
  return { by: 'evidence', sources };
}

export function pieceOutcomes(
  criteria: CriterionRule[],
  evidence: EvidenceFact[],
): CriterionOutcome[] {
  return criteria.map((c) => criterionVerdict(c, evidence));
}

/**
 * The lock rule: every required criterion is met, or written by the interview's agent (12-22): a
 * question it left open or a conflict it marked goes to the product owner instead of holding the
 * piece. A criteria set always has one required.
 */
export function meetsLock(
  criteria: CriterionRule[],
  outcomes: CriterionOutcome[],
): boolean {
  const byKey = new Map(outcomes.map((o) => [o.key, o]));
  const required = criteria.filter((c) => c.required);
  return (
    required.length > 0 &&
    required.every((c) => {
      const o = byKey.get(c.key);
      return o?.verdict === 'met' || !!o?.written;
    })
  );
}

// ── Quotes from linked notes and judge sources ─────────────────────────────────

/** Whether a quote is word for word in a text (chunk 03's normalisation and minimum length). */
export function quoteIsIn(quote: string, text: string): boolean {
  return !!verifyQuote(quote, 'x', [
    { id: 'x', kind: 'source', label: '', text, pieces: [] },
  ]);
}
