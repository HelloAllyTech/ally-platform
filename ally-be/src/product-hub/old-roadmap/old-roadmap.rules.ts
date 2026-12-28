import { isManualIdeaStage } from 'src/product-planning/util/plan-stage.util';
import type {
  ProductHubAnswerer,
  ProductHubEvidenceRule,
  ProductHubRequirement,
} from '../constants/product-hub.constants';
import {
  AssessmentSkipReason,
  AssessmentVerdict,
  BUILDING_OR_LATER_PLAN_STAGES,
  BUILT_LANDING_REASONS,
  CLOSED_LANDING_REASONS,
  END_PERSON_SOURCES,
  LEGACY_NOTE_LANDING,
  OLD_ROADMAP_LIMITS,
  OldRoadmapLanding,
  OldRoadmapLandingReason,
} from './old-roadmap.constants';

/**
 * The Old Roadmap dry run's rules, as pure functions (docs/product-hub/chunks/chunk-03.md):
 * where an item lands, what each piece can draw on, which quotes are real, and whether the
 * graded evidence meets each criterion's rule. A model only grades; these decide (CONTEXT.md
 * rule 3).
 */

// ── Landing ────────────────────────────────────────────────────────────────────

/** What the landing rules read about one old item. No text, only facts. */
export interface LandingFacts {
  stage: string;
  planStage: string | null;
  /** The stage a person set by hand on the old Roadmap: its board shows this over every other. */
  stageOverride?: string | null;
  reviewState: string | null;
  hasBrief: boolean;
  /** `prd` on the row, or a Builder PRD document for its session. */
  hasPrd: boolean;
  hasInterviewTranscript: boolean;
  /** Interview notes the item's brief cites. */
  hasInterviewNotes: boolean;
  /** The latest of the row's own update, its newest comment and its session's update. */
  lastTouchedAt: Date;
}

export interface LandingDecision {
  landing: OldRoadmapLanding;
  reason: OldRoadmapLandingReason;
  /**
   * Later rules that would also have matched. The first match wins; these show combinations the
   * rules don't settle cleanly (say, released but declined), for the owner to look at.
   */
  alsoMatched: OldRoadmapLandingReason[];
}

export function isThinAndStale(facts: LandingFacts, now: Date): boolean {
  const thin =
    !facts.hasBrief &&
    !facts.hasPrd &&
    !facts.hasInterviewTranscript &&
    !facts.hasInterviewNotes;
  const staleBefore =
    now.getTime() - OLD_ROADMAP_LIMITS.STALE_DAYS * 24 * 60 * 60 * 1000;
  return thin && facts.lastTouchedAt.getTime() < staleBefore;
}

const quietGroup = (l: OldRoadmapLanding) =>
  l === 'closed' || l === 'not_started' ? 'quiet' : l;

/** Where a hand-set stage lands. One not named here (say, Planning) is still open work. */
const HAND_SET_LANDING: Readonly<
  Record<string, [OldRoadmapLanding, OldRoadmapLandingReason]>
> = {
  released: ['opportunity', 'released'],
  building: ['opportunity', 'building_or_later'],
  not_pursuing: ['closed', 'declined'],
  archived: ['closed', 'archived'],
};

/**
 * The brief's four rules, in order; the first match wins. A stage a person set by hand comes
 * before them, as on the old Roadmap itself: the row's own stage, review and plan say nothing then.
 */
export function decideLanding(facts: LandingFacts, now: Date): LandingDecision {
  const matches: Array<[OldRoadmapLanding, OldRoadmapLandingReason]> = [];
  const handSet = isManualIdeaStage(facts.stageOverride)
    ? facts.stageOverride
    : null;
  if (handSet) {
    if (HAND_SET_LANDING[handSet]) matches.push(HAND_SET_LANDING[handSet]);
    else facts = { ...facts, stage: '', planStage: null, reviewState: null };
  }
  if (facts.stage === 'archived') matches.push(['closed', 'archived']);
  if (facts.reviewState === 'declined') matches.push(['closed', 'declined']);
  if (facts.stage === 'released') matches.push(['opportunity', 'released']);
  if (
    facts.planStage &&
    BUILDING_OR_LATER_PLAN_STAGES.includes(facts.planStage)
  ) {
    matches.push(['opportunity', 'building_or_later']);
  }
  if (isThinAndStale(facts, now)) {
    matches.push(['not_started', 'thin_and_stale']);
  }
  matches.push(['idea', 'everything_else']);

  const [landing, reason] = matches[0];
  return {
    landing,
    reason,
    // A later rule landing the item the same way is no conflict; only report different landings.
    // Closed and Not started are both ideas nobody pursues (they were one landing before HP10),
    // so an archived item that is also stale is no conflict either.
    alsoMatched: matches
      .slice(1, -1)
      .filter(([other]) => quietGroup(other) !== quietGroup(landing))
      .map(([, r]) => r),
  };
}

/**
 * A stored landing as the Hub names it now (HP10). Runs from before HP10 stored `note`: archived or
 * declined items read as Closed ideas, the rest (thin and stale, or an owner's override) as Not
 * started ideas. Nothing is re-run or rewritten.
 */
export function publicLanding(
  stored: string | null,
  reason: string,
): OldRoadmapLanding | null {
  if (stored == null) return null;
  if (stored !== LEGACY_NOTE_LANDING) return stored as OldRoadmapLanding;
  return CLOSED_LANDING_REASONS.includes(reason) ? 'closed' : 'not_started';
}

/** The same renaming for a stored skip reason. */
export function publicSkipReason(
  stored: string | null,
  reason: string,
): AssessmentSkipReason | null {
  if (stored !== LEGACY_NOTE_LANDING) return stored as AssessmentSkipReason;
  return CLOSED_LANDING_REASONS.includes(reason) ? 'closed' : 'not_started';
}

/** `publicLanding` in SQL, for filters and counts over stored rows. */
export function publicLandingSql(column: string): string {
  const closed = CLOSED_LANDING_REASONS.map((r) => `'${r}'`).join(', ');
  return `CASE WHEN ${column} = '${LEGACY_NOTE_LANDING}' THEN (CASE WHEN "landingReason" IN (${closed}) THEN 'closed' ELSE 'not_started' END) ELSE ${column} END`;
}

/** Why an item is not sent to the model, or null when it is graded. */
export function skipReason(
  decision: Pick<LandingDecision, 'landing' | 'reason'>,
  source: string | null,
): AssessmentSkipReason | null {
  if (decision.landing === 'closed') return 'closed';
  if (decision.landing === 'not_started') return 'not_started';
  if (BUILT_LANDING_REASONS.includes(decision.reason)) return 'built';
  if (source && END_PERSON_SOURCES.includes(source)) return 'end_person_text';
  return null;
}

/** The Hub type an old item would take. The old Roadmap knows only idea and bug. */
export function hubTypeKey(oldType: string): string {
  return oldType === 'bug' ? 'bug' : 'feature';
}

// ── Sources ────────────────────────────────────────────────────────────────────

/**
 * `answer`: what the item's people wrote as their case (description, interview, brief, PRD,
 * design). `source`: something that can be checked on its own (cited evidence, interview notes,
 * plan checks, PRs, releases, outcome reviews).
 */
export type SourceKind = 'answer' | 'source';

export interface ItemSource {
  /** Stable within an item: what a quote names. */
  id: string;
  kind: SourceKind;
  /** Where it came from, in plain words, for the review screen. */
  label: string;
  text: string;
  /** Piece keys this source may feed. Empty means every piece. */
  pieces: string[];
}

/** What the reader loads for one item. Only staff-written text; never `reporterContext`. */
export interface OldItemMaterial {
  description: string;
  /** The filer's own turns of the filing interview, in order (agent turns are left out). */
  interviewTurns: string[];
  ideaChecks: { id: string; met: boolean; note?: string | null }[];
  brief: {
    strategicFit?: { goal: string; why: string }[];
    reach?: { howMany: string | null; howOften: string | null };
    evidence?: { source: string; claim: string; ref: string | null }[];
    successMetric?: string | null;
    assumptions?: string[];
    alternativesDropped?: string[];
  } | null;
  interviewNotes: { title: string; summary: string }[];
  prd: string | null;
  planPrd: {
    summary?: string;
    problem?: string;
    usersAndContext?: string;
    existingBehaviour?: string;
    goals?: string;
    nonGoals?: string;
    requirements?: {
      title: string;
      description?: string;
      details?: string;
      acceptanceCriteria?: string[];
    }[];
    assumptions?: { text?: string }[];
    openQuestions?: { text?: string }[];
  } | null;
  successMeasure: unknown;
  planChecks: { kind: string; status: string; findings: number }[];
  technicalDesign: {
    designMd?: string;
    compatibilityMd?: string;
    openDecisions?: string[];
    status?: string;
  } | null;
  linkedPrs: {
    repo: string;
    prNumber: number;
    title: string | null;
    state: string;
  }[];
  releases: { service: string; tag: string | null; state: string }[];
  outcomeReviews: { verdict: string; observed: string }[];
}

const clip = (text: string, max: number) =>
  text.length > max ? `${text.slice(0, max)}…` : text;
const nonEmpty = (text: string | null | undefined): text is string =>
  !!text && text.trim().length > 0;

/**
 * Maps an item's fields onto pieces (brief §1, the table). Pure: what reaches the model is
 * exactly this list.
 */
export function buildSources(material: OldItemMaterial): ItemSource[] {
  const max = OLD_ROADMAP_LIMITS.SOURCE_CHARS_MAX;
  const out: ItemSource[] = [];
  const add = (s: ItemSource) => {
    if (nonEmpty(s.text)) out.push({ ...s, text: clip(s.text.trim(), max) });
  };
  const OC = 'opportunity_case';
  const SF = 'strategy_fit';

  add({
    id: 'description',
    kind: 'answer',
    label: 'Description',
    text: material.description,
    pieces: [OC],
  });
  add({
    id: 'interview',
    kind: 'answer',
    label: 'Filing interview (the filer’s answers)',
    text: material.interviewTurns.join('\n---\n'),
    pieces: [OC],
  });
  for (const check of material.ideaChecks) {
    if (!check.met || !nonEmpty(check.note)) continue;
    add({
      id: `idea_check:${check.id}`,
      kind: 'answer',
      label: `Old idea check: ${check.id}`,
      text: check.note,
      pieces: [OC],
    });
  }
  material.interviewNotes.forEach((note, i) =>
    add({
      id: `interview_note:${i + 1}`,
      kind: 'source',
      label: `User interview note: ${note.title}`,
      text: note.summary,
      pieces: [OC],
    }),
  );

  const brief = material.brief;
  if (brief) {
    add({
      id: 'brief.fit',
      kind: 'answer',
      label: 'Brief: strategic fit',
      text: (brief.strategicFit ?? [])
        .map((f) => `${f.goal}: ${f.why}`)
        .join('\n'),
      pieces: [SF, OC],
    });
    add({
      id: 'brief.reach',
      kind: 'answer',
      label: 'Brief: reach',
      text: [brief.reach?.howMany, brief.reach?.howOften]
        .filter(nonEmpty)
        .join('\n'),
      pieces: [OC],
    });
    (brief.evidence ?? []).forEach((e, i) =>
      add({
        id: `brief.evidence:${i + 1}`,
        // A claim with nowhere to check it is the filer's word, not a source.
        kind: nonEmpty(e.ref) ? 'source' : 'answer',
        label: `Brief evidence (${e.source}${nonEmpty(e.ref) ? `, ${e.ref}` : ''})`,
        text: e.claim,
        pieces: [SF, OC, 'prd'],
      }),
    );
    add({
      id: 'brief.success_metric',
      kind: 'answer',
      label: 'Brief: success metric',
      text: brief.successMetric ?? '',
      pieces: [OC, 'prd'],
    });
    add({
      id: 'brief.assumptions',
      kind: 'answer',
      label: 'Brief: assumptions',
      text: (brief.assumptions ?? []).join('\n'),
      pieces: [OC, SF],
    });
    add({
      id: 'brief.alternatives',
      kind: 'answer',
      label: 'Brief: options dropped',
      text: (brief.alternativesDropped ?? []).join('\n'),
      pieces: [OC, SF],
    });
  }

  add({
    id: 'prd',
    kind: 'answer',
    label: 'PRD (on the Roadmap item)',
    text: material.prd ?? '',
    pieces: ['prd'],
  });
  const plan = material.planPrd;
  if (plan) {
    add({
      id: 'plan_prd',
      kind: 'answer',
      label: 'PRD (the plan’s)',
      text: [
        plan.problem && `Problem: ${plan.problem}`,
        plan.usersAndContext && `Users: ${plan.usersAndContext}`,
        plan.goals && `Goals: ${plan.goals}`,
        plan.nonGoals && `Non-goals: ${plan.nonGoals}`,
        ...(plan.requirements ?? []).map(
          (r) =>
            `Requirement: ${r.title}${(r.acceptanceCriteria ?? []).length ? `\n  Acceptance: ${(r.acceptanceCriteria ?? []).join('; ')}` : ''}`,
        ),
      ]
        .filter(nonEmpty)
        .join('\n'),
      pieces: ['prd'],
    });
  }
  if (material.successMeasure) {
    add({
      id: 'success_measure',
      kind: 'answer',
      label: 'Plan: success measure',
      text: JSON.stringify(material.successMeasure),
      pieces: ['prd'],
    });
  }
  for (const check of material.planChecks) {
    add({
      id: `plan_check:${check.kind}`,
      kind: 'source',
      label: `Plan ${check.kind.replace('_', ' ')} check`,
      text: `The ${check.kind.replace('_', ' ')} check ran: ${check.status}, ${check.findings} finding(s).`,
      pieces: ['prd'],
    });
  }
  const design = material.technicalDesign;
  if (design) {
    add({
      id: 'technical_design',
      kind: 'answer',
      label: `Builder technical design${design.status ? ` (${design.status})` : ''}`,
      text: [
        design.designMd,
        design.compatibilityMd && `Compatibility: ${design.compatibilityMd}`,
        (design.openDecisions ?? []).length &&
          `Open decisions: ${(design.openDecisions ?? []).join('; ')}`,
      ]
        .filter((t): t is string => nonEmpty(t as string))
        .join('\n'),
      pieces: ['engineering_doc'],
    });
  }
  add({
    id: 'linked_prs',
    kind: 'source',
    label: 'Linked pull requests',
    text: material.linkedPrs
      .map((p) => `${p.repo}#${p.prNumber} ${p.title ?? ''} (${p.state})`)
      .join('\n'),
    pieces: [],
  });
  add({
    id: 'releases',
    kind: 'source',
    label: 'Releases',
    text: material.releases
      .map((r) => `${r.service} ${r.tag ?? ''} (${r.state})`)
      .join('\n'),
    pieces: [],
  });
  material.outcomeReviews.forEach((r, i) =>
    add({
      id: `outcome_review:${i + 1}`,
      kind: 'source',
      label: 'Outcome review',
      text: `${r.verdict}: ${r.observed}`,
      pieces: [],
    }),
  );

  // Keep the whole item under the cap, dropping the last sources first.
  let total = 0;
  return out.filter((s) => {
    total += s.text.length;
    return total <= OLD_ROADMAP_LIMITS.ITEM_CHARS_MAX;
  });
}

export const sourcesForPiece = (sources: ItemSource[], pieceKey: string) =>
  sources.filter((s) => !s.pieces.length || s.pieces.includes(pieceKey));

// ── Quotes and evidence rules ──────────────────────────────────────────────────

const normalise = (text: string) =>
  text
    .toLowerCase()
    .replace(/[‘’“”"'`]/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();

/**
 * A quote counts only if it is really in the source it names. The model's word alone never
 * marks a criterion met (rule 3), and a made-up quote is the word alone.
 */
export function verifyQuote(
  quote: string,
  sourceId: string,
  sources: ItemSource[],
): ItemSource | null {
  const source = sources.find((s) => s.id === sourceId);
  if (!source) return null;
  const q = normalise(quote ?? '');
  if (q.length < OLD_ROADMAP_LIMITS.QUOTE_MIN_CHARS) return null;
  return normalise(source.text).includes(q) ? source : null;
}

export interface VerifiedEvidence {
  sourceId: string;
  kind: SourceKind;
  label: string;
  quote: string;
  /**
   * What class of source it is (`sourceClassOf`), for `two_sources` (a web source alone doesn't
   * meet it). Absent: worked out from `sourceId`.
   */
  sourceClass?: string;
}

// ── Source classes (`two_sources`) ─────────────────────────────────────────────

/**
 * Prefixes a Hub research finding's `sourceRef` starts with when its class is known: what the
 * product does (`analytics:`), the outside world (`web:`), user interviews, bug reports, the
 * Product Manual, the Roadmap, and (chunk 10r) the Context Library's general guidance
 * (`context:<CODE>`).
 */
export const SOURCE_CLASS_PREFIXES = [
  'analytics',
  'web',
  'interviews',
  'bugs',
  'manual',
  'roadmap',
  'context',
] as const;

/**
 * Classes that are valid but weak: outside facts, never evidence on their own that Ally's users
 * need something. Web sources alone, with or without a person's answer, don't meet `two_sources`.
 * Chunk 10r: nor do Context Library items (`context:`), which are general best practice: they
 * may shape how something is done, never show that Ally's users need it.
 */
export const WEAK_SOURCE_CLASSES: readonly string[] = ['web', 'context'];

/**
 * Chunk 10r: a Context Library source reads "Context Library · FP-0142" wherever "Backed by"
 * lists it, whatever label the researcher gave it.
 */
export function contextLabel(ref: string | null | undefined): string | null {
  const m = /^context:\s*([A-Za-z]{2,4}-\d{1,6})\s*$/i.exec(
    String(ref ?? '').trim(),
  );
  return m ? `Context Library · ${m[1].toUpperCase()}` : null;
}

const STRATEGY_REF = /^(strategy_element|strategy_answer|bet_decision):/;
const WIKI_REF = /(^|[/.])wiki([/.:]|$)|tech\.helloally\.ai/;
const CODE_REF =
  /github\.com|^(ally-[a-z0-9-]+|src|app|apps|libs|tests?|scripts|infra)\/|^[\w.-]+(\/[\w.-]+)+\.[a-z0-9]{1,6}(#.*|:\d+.*)?$/;

/**
 * An old Roadmap item's sources: interview notes, code (PRs, releases), plan checks, outcome
 * reviews. A brief's cited evidence names no class code can trust, so each counts as its own; the
 * rest is the people's own case on the Roadmap.
 */
function oldRoadmapClass(sourceId: string): string {
  const family = sourceId.split(/[.:]/)[0];
  if (family === 'interview_note') return 'interviews';
  if (family === 'linked_prs' || family === 'releases') return 'code';
  if (family === 'plan_check' || family === 'outcome_review') return family;
  if (sourceId.startsWith('brief.evidence:')) return sourceId;
  return 'roadmap';
}

/**
 * The class of a gathered source: it tells a web source (weak) from an Ally-internal one. In order:
 * - a linked Hub idea or note: `linked`;
 * - a `sourceRef` with a class prefix (`analytics:`, `web:`, `interviews:`, `bugs:`, `manual:`,
 *   `roadmap:`, `context:`): that class;
 * - the Strategy Agent's statements, its owner's decisions and bet decisions: `strategy`;
 * - evidence copied from the old Roadmap (`old-roadmap:<code>:<id>`): by the old source's id;
 * - research from before the prefixes: `wiki` for a wiki page, `code` for a code path or link;
 * - anything else (a link or document a person typed): its own reference. It counts as a
 *   checkable source, not a web one.
 */
export function sourceClassOf(source: {
  sourceId?: string | null;
  sourceRef?: string | null;
  linkedIdeaId?: string | null;
}): string {
  const id = (source.sourceId ?? '').trim();
  const ref = (source.sourceRef ?? '').trim().toLowerCase();
  if (source.linkedIdeaId || id.startsWith('linked:')) return 'linked';
  const prefix = ref.split(':')[0];
  if (
    ref.includes(':') &&
    (SOURCE_CLASS_PREFIXES as readonly string[]).includes(prefix)
  ) {
    return prefix;
  }
  if (
    STRATEGY_REF.test(ref) ||
    id.startsWith('strategy:') ||
    id.startsWith('strategy_answer:')
  ) {
    return 'strategy';
  }
  const old = /^old-roadmap:[^:]+:(.+)$/.exec(ref);
  if (old) return oldRoadmapClass(old[1]);
  if (ref) {
    if (WIKI_REF.test(ref)) return 'wiki';
    if (CODE_REF.test(ref)) return 'code';
    return `ref:${ref.replace(/\s+/g, ' ')}`;
  }
  if (id.startsWith('research:')) return 'research';
  // An old Roadmap item's own sources (`brief.evidence:1`, `linked_prs`, …).
  return id ? oldRoadmapClass(id) : 'unknown';
}

/**
 * `sourceRef` of a person's answer to the evidence-plan card (`evidence_plan:<card id>`): the
 * experiment that will produce the evidence. Its class is `evidence_plan`.
 */
export const EVIDENCE_PLAN_REF = 'evidence_plan';
export const EVIDENCE_PLAN_CLASS = 'evidence_plan';

export const isEvidencePlanRef = (ref: string | null | undefined): boolean =>
  !!ref && ref.trim().toLowerCase().startsWith(`${EVIDENCE_PLAN_REF}:`);

/**
 * How `two_sources` ("Backed by evidence, or a plan to gather it") is settled, or null when it
 * isn't (owner, 12-10: any checkable source or an evidence plan; no 2-source count):
 * - `evidence`: at least one gathered source of an Ally-internal class (analytics, interviews,
 *   bugs, Manual, Roadmap, code, wiki, a linked idea, strategy), alone or with a person's answer;
 * - `plan`: no evidence yet, but a person's answer to the evidence-plan card names the experiment
 *   that will produce it (owner, 12-09: some ideas need a real experiment for their evidence, so
 *   a lack of evidence never blocks one). Evidence wins when both are there.
 * A person's answer alone, web or Context Library sources alone, or the two together never meet it.
 */
export function twoSourcesWay(
  evidence: VerifiedEvidence[],
): 'evidence' | 'plan' | null {
  const internal = evidence.some(
    (e) =>
      e.kind === 'source' &&
      !WEAK_SOURCE_CLASSES.includes(
        e.sourceClass ?? sourceClassOf({ sourceId: e.sourceId }),
      ),
  );
  if (internal) return 'evidence';
  if (
    evidence.some(
      (e) => e.kind === 'answer' && e.sourceClass === EVIDENCE_PLAN_CLASS,
    )
  ) {
    return 'plan';
  }
  return null;
}

/** Whether verified evidence meets a criterion's rule (chunk 01's four rules). */
export function ruleMet(
  rule: ProductHubEvidenceRule,
  evidence: VerifiedEvidence[],
): boolean {
  const ids = (kind: SourceKind) =>
    new Set(evidence.filter((e) => e.kind === kind).map((e) => e.sourceId));
  const answers = ids('answer').size;
  const sources = ids('source').size;
  switch (rule) {
    case 'answer':
      return answers >= 1;
    case 'source':
      return sources >= 1;
    case 'answer_and_source':
      return answers >= 1 && sources >= 1;
    case 'two_sources':
      return twoSourcesWay(evidence) !== null;
    default:
      return false;
  }
}

/**
 * The criterion's verdict, decided in code from the model's grade and the quotes that check out:
 * - met: the model says met and the verified evidence meets the rule;
 * - partly met: some verified evidence, but not enough for the rule (or the model said partly);
 * - missing: no verified evidence, whatever the model said.
 */
export function decideVerdict(
  modelVerdict: string,
  rule: ProductHubEvidenceRule,
  evidence: VerifiedEvidence[],
): { verdict: AssessmentVerdict; note: string | null } {
  if (!evidence.length) {
    return {
      verdict: 'missing',
      note:
        modelVerdict === 'met' || modelVerdict === 'partly_met'
          ? 'No quote checked out in the item, so it counts as missing.'
          : null,
    };
  }
  if (modelVerdict === 'met' && ruleMet(rule, evidence)) {
    return { verdict: 'met', note: null };
  }
  if (modelVerdict === 'met') {
    return {
      verdict: 'partly_met',
      note: RULE_SHORTFALL[rule],
    };
  }
  return { verdict: 'partly_met', note: null };
}

const RULE_SHORTFALL: Record<ProductHubEvidenceRule, string> = {
  answer: 'Needs an answer from the people who own it.',
  source: 'Needs a source that can be checked.',
  answer_and_source: 'Needs both an answer and a source that can be checked.',
  two_sources:
    "Needs a source that can be checked (a person's answer or a web page alone isn't enough), or a plan for the experiment that will show it.",
};

// ── Grading output ─────────────────────────────────────────────────────────────

/** One graded criterion, in the critic's shape (verdict + evidence + reason). */
export interface ModelVerdict {
  criterion: string;
  verdict: 'met' | 'partly_met' | 'missing';
  evidence: { source: string; quote: string }[];
  reason: string;
}

/** Parses the model's JSON. Anything off-shape is dropped, never guessed. */
export function parseModelVerdicts(text: string): ModelVerdict[] | null {
  let parsed: unknown;
  try {
    const start = text.indexOf('{');
    const end = text.lastIndexOf('}');
    if (start < 0 || end < start) return null;
    parsed = JSON.parse(text.slice(start, end + 1));
  } catch {
    return null;
  }
  const list = (parsed as { verdicts?: unknown })?.verdicts;
  if (!Array.isArray(list)) return null;
  const out: ModelVerdict[] = [];
  for (const raw of list) {
    const v = raw as Record<string, unknown>;
    if (typeof v?.criterion !== 'string') continue;
    const verdict = ['met', 'partly_met', 'missing'].includes(
      v.verdict as string,
    )
      ? (v.verdict as ModelVerdict['verdict'])
      : 'missing';
    const evidence = Array.isArray(v.evidence)
      ? (v.evidence as Record<string, unknown>[])
          .filter(
            (e) =>
              typeof e?.source === 'string' && typeof e?.quote === 'string',
          )
          .map((e) => ({
            source: e.source as string,
            quote: (e.quote as string).slice(
              0,
              OLD_ROADMAP_LIMITS.QUOTE_MAX_CHARS,
            ),
          }))
      : [];
    out.push({
      criterion: v.criterion,
      verdict,
      evidence,
      reason: typeof v.reason === 'string' ? v.reason.slice(0, 500) : '',
    });
  }
  return out;
}

// ── Pieces, verdicts and questions ─────────────────────────────────────────────

export interface CriterionDef {
  key: string;
  label: string;
  check: string;
  answeredBy: ProductHubAnswerer;
  evidenceRule: ProductHubEvidenceRule;
  required: boolean;
}

export interface PieceDef {
  key: string;
  name: string;
  /** The roles that answer for the piece, by name. */
  expertiseNames: string[];
  criteria: CriterionDef[];
}

export interface StoredVerdict {
  pieceKey: string;
  criterionKey: string;
  verdict: AssessmentVerdict;
  /** The model's own grade, kept beside the code's verdict. */
  modelVerdict: string | null;
  evidence: VerifiedEvidence[];
  reason: string | null;
  note: string | null;
}

/**
 * Applies code to the model's grades for one item. A criterion whose piece has no source gets
 * `missing` without a model call.
 */
export function applyGrades(
  pieces: PieceDef[],
  sources: ItemSource[],
  modelVerdicts: ModelVerdict[],
): StoredVerdict[] {
  const out: StoredVerdict[] = [];
  for (const piece of pieces) {
    const allowed = sourcesForPiece(sources, piece.key);
    for (const c of piece.criteria) {
      const graded = modelVerdicts.find(
        (v) => v.criterion === `${piece.key}.${c.key}`,
      );
      const evidence: VerifiedEvidence[] = [];
      for (const e of graded?.evidence ?? []) {
        const source = verifyQuote(e.quote, e.source, allowed);
        if (!source) continue;
        if (
          evidence.some((x) => x.sourceId === source.id && x.quote === e.quote)
        )
          continue;
        evidence.push({
          sourceId: source.id,
          kind: source.kind,
          label: source.label,
          quote: e.quote.trim(),
        });
      }
      const { verdict, note } = decideVerdict(
        graded?.verdict ?? 'missing',
        c.evidenceRule,
        evidence,
      );
      out.push({
        pieceKey: piece.key,
        criterionKey: c.key,
        verdict,
        modelVerdict: graded?.verdict ?? null,
        evidence,
        reason: graded?.reason || null,
        note,
      });
    }
  }
  return out;
}

export interface PendingQuestion {
  pieceKey: string;
  criterionKey: string;
  label: string;
  to:
    | { kind: 'person'; userId: number | null; name: string | null }
    | { kind: 'expertise'; tags: string[] };
}

/**
 * The questions an idea would raise: every required criterion not met, on each piece its type
 * needs. `required_if_ui` pieces raise none yet: whether an old item has screens is unknown
 * until its owner says (chunk 04's "what I understood" step). Opportunities and notes raise none.
 */
export function pendingQuestions(
  landing: OldRoadmapLanding,
  pieces: PieceDef[],
  requirements: Record<string, ProductHubRequirement>,
  verdicts: StoredVerdict[],
  owner: { userId: number | null; name: string | null },
): PendingQuestion[] {
  if (landing !== 'idea') return [];
  const out: PendingQuestion[] = [];
  for (const piece of pieces) {
    if (requirements[piece.key] !== 'required') continue;
    for (const c of piece.criteria) {
      if (!c.required) continue;
      const v = verdicts.find(
        (x) => x.pieceKey === piece.key && x.criterionKey === c.key,
      );
      if (v?.verdict === 'met') continue;
      out.push({
        pieceKey: piece.key,
        criterionKey: c.key,
        label: c.label,
        to:
          c.answeredBy === 'idea_owner'
            ? { kind: 'person', ...owner }
            : {
                kind: 'expertise',
                tags: piece.expertiseNames,
              },
      });
    }
  }
  return out;
}

/** The pieces an item is graded on: every piece its type uses (any cell but `not_used`). */
export function piecesToGrade(
  pieces: PieceDef[],
  requirements: Record<string, ProductHubRequirement>,
): PieceDef[] {
  return pieces.filter(
    (p) => requirements[p.key] && requirements[p.key] !== 'not_used',
  );
}
