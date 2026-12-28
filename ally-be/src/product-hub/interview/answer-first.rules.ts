/**
 * Chunk 10q, "answer first, ask least": pure rules. The interview settles every check it can
 * from the idea's words and research before it asks, proposes answers on every card it does ask,
 * and asks a check two pieces need only once. No I/O: the gateway tools and the service call
 * these, and `answer-first.spec.ts` pins them.
 *
 *  - **Settle plan** (`settlePlan`): for each required check, one logged decision: settled (the
 *    grader met it), held (someone else decides it), confirm (a source, or the answer to its linked
 *    twin, proposes an answer; one tap on "Yes, that's right" is the person's answer) or ask.
 *  - **Threshold**: a research finding below `CONFIRM_CONFIDENCE` proposes nothing; a finding
 *    meets a source-only check alone only at `SETTLE_CONFIDENCE` or above (`belowSettleBar`).
 *  - **Linked checks** (`LINKED_CHECKS`): goal or bet, success signal or measure, scope or
 *    non-goals are asked once, on the Opportunity case; the later piece's twin is confirmed from
 *    that answer, never asked afresh. Code, not the criteria sets in Settings.
 *  - **Cards** (`shapeCard`): options with one recommended answer, its reason and its sources; a
 *    multi card when several fit; free text only with a reason nothing can be proposed. Checks
 *    whose answers the system lists (user groups, strategy bets) get the system's options when the
 *    drafter left them out (`systemOptions`).
 *  - **Batches**: at most `BATCH_QUESTIONS` questions plus `BATCH_CONFIRMS` confirms per round;
 *    a new round starts only when nothing waits (`batchRefusal`).
 *  - **Measure** (`interviewMetrics`): questions asked, the share answered with one tap, checks
 *    settled by research, and the time spent answering.
 */
import type { ResearchFinding } from './interview.rules';
import { saidBy, similarity } from './interview.rules';
import {
  HUB_EVIDENCE_PLAN_FORMAT,
  HUB_OPEN_FORMAT,
} from './interview.constants';
import { refClass } from './research-sources';

export const ANSWER_FIRST = {
  /** A finding at or above this may meet a source-only check without a person. */
  SETTLE_CONFIDENCE: 0.8,
  /** A finding at or above this proposes an answer on a confirm card. */
  CONFIRM_CONFIDENCE: 0.55,
  /** A finding with no confidence (before chunk 10q) is read as this. */
  LEGACY_CONFIDENCE: 0.8,
  /** Questions (not confirms) one round may ask (design: "at most 3"). */
  BATCH_QUESTIONS: 3,
  /** Confirm cards one round may ask beside them. */
  BATCH_CONFIRMS: 3,
  OPTIONS_MIN: 2,
  OPTIONS_MAX: 5,
  OPTION_LABEL_MAX: 120,
  OPTION_DESCRIPTION_MAX: 160,
  OPTION_REASON_MAX: 300,
  SOURCES_PER_OPTION: 3,
  SOURCE_CHIP_MAX: 40,
  NO_OPTIONS_REASON_MAX: 300,
  STATEMENT_MAX: 1000,
  /** Answering time one card may record (longer is someone who walked away). */
  ANSWER_MS_MAX: 30 * 60 * 1000,
} as const;

/** The confirm card's format: "I think … is: <statement>", Yes / Correct it. */
export const HUB_CONFIRM_FORMAT = 'confirm';
export const HUB_PICK_ONE = 'pick_one';
export const HUB_PICK_SEVERAL = 'pick_several';

/** How an answer was given, for the measure (`product_hub_interview_questions.answerVia`). */
export const ANSWER_VIA = ['option', 'confirm', 'own_words', 'mixed'] as const;
export type AnswerVia = (typeof ANSWER_VIA)[number];
export const isAnswerVia = (v: unknown): v is AnswerVia =>
  (ANSWER_VIA as readonly unknown[]).includes(v);
/** Answers given with one tap: a picked option as it was, or a confirm. */
export const ONE_TAP: readonly AnswerVia[] = ['option', 'confirm'];

// ── Linked checks ─────────────────────────────────────────────────────────────

export interface LinkedCheck {
  /** Asked once, here. */
  primary: { piece: string; key: string };
  /** Settled from the primary's answer. */
  twin: { piece: string; key: string };
  /** The rail's note on the primary, e.g. "also Strategy fit". */
  also: string;
}

/**
 * Asked once as / also settles (design §"Check de-duplication across pieces"). Keyed by piece
 * key and criterion key, so a criteria version that renames a check simply drops out of the link.
 */
export const LINKED_CHECKS: readonly LinkedCheck[] = [
  {
    primary: { piece: 'opportunity_case', key: 'strategic_fit' },
    twin: { piece: 'strategy_fit', key: 'names_bet' },
    also: 'also Strategy fit',
  },
  {
    primary: { piece: 'opportunity_case', key: 'success_signal' },
    twin: { piece: 'prd', key: 'success_measure' },
    also: "also the PRD's measure",
  },
  {
    primary: { piece: 'opportunity_case', key: 'scope_boundary' },
    twin: { piece: 'prd', key: 'non_goals' },
    also: "also the PRD's non-goals",
  },
];

export const linkForTwin = (piece: string, key: string): LinkedCheck | null =>
  LINKED_CHECKS.find((l) => l.twin.piece === piece && l.twin.key === key) ??
  null;
export const linkForPrimary = (
  piece: string,
  key: string,
): LinkedCheck | null =>
  LINKED_CHECKS.find(
    (l) => l.primary.piece === piece && l.primary.key === key,
  ) ?? null;

/** A person's answer to a primary check, as its twin reads it. */
export interface LinkedAnswer {
  /** The twin's criterion key (on this piece). */
  key: string;
  /** The primary check's label, for the card ("Answered once as …"). */
  from: string;
  answer: string;
  questionId: string;
}

/**
 * The answers this piece's twins can be confirmed from: the latest answered card on each primary
 * check (any piece of the idea, any answerer). A twin with none is asked as usual.
 */
export function linkedAnswers(input: {
  pieceKey: string;
  keys: string[];
  questions: {
    id: string;
    criterionKeys: string[];
    status: string;
    answer: string | null;
    ideaPieceId?: string;
  }[];
  /** ideaPieceId → piece key, for the primary's piece. */
  pieceKeyOf: (ideaPieceId: string | undefined) => string | null;
  labelOf: (key: string) => string;
}): LinkedAnswer[] {
  const out: LinkedAnswer[] = [];
  for (const key of input.keys) {
    const link = linkForTwin(input.pieceKey, key);
    if (!link) continue;
    const card = [...input.questions]
      .reverse()
      .find(
        (q) =>
          q.status === 'answered' &&
          !!q.answer &&
          q.criterionKeys.includes(link.primary.key) &&
          input.pieceKeyOf(q.ideaPieceId) === link.primary.piece,
      );
    if (card?.answer) {
      out.push({
        key,
        from: input.labelOf(link.primary.key),
        answer: card.answer,
        questionId: card.id,
      });
    }
  }
  return out;
}

// ── The settle plan ───────────────────────────────────────────────────────────

export type SettleDecision = 'settled' | 'held' | 'confirm' | 'ask' | 'source';

/** Chunk 10q: what a person's earlier words imply for a check (the grader's partly-met quote). */
export interface ImpliedAnswer {
  key: string;
  quote: string;
  /** "Your words, 10 Dec" */
  source: string;
}

/** The lead a confirm card built from the person's own words carries. */
export const TOOK_FROM_YOU = 'I took this from what you said:';

/**
 * Chunk 10q: per open check, the person's own words the grader found bear on it without
 * settling it (partly met, quoting an answer-kind source: the idea, an answer, the composer).
 * Those become a confirm card quoting them, never a fresh question.
 */
export function impliedByWords(
  criteria: {
    key: string;
    verdict: string;
    evidence?: {
      kind?: string | null;
      grade?: string | null;
      quote?: string | null;
      sourceLabel?: string | null;
      withdrawn?: unknown;
    }[];
  }[],
): ImpliedAnswer[] {
  const out: ImpliedAnswer[] = [];
  for (const c of criteria) {
    if (c.verdict === 'met') continue;
    const e = (c.evidence ?? []).find(
      (x) =>
        !x.withdrawn &&
        x.kind === 'answer' &&
        x.grade === 'partly_met' &&
        !!x.quote?.trim() &&
        isOwnWords(x.sourceLabel),
    );
    if (e) {
      out.push({
        key: c.key,
        quote: e.quote!.trim(),
        source: chipForEvidence({ kind: 'answer', sourceLabel: e.sourceLabel }),
      });
    }
  }
  return out;
}

/** Whether a source label is the owner's own words (not a colleague's answer or a plan). */
export const isOwnWords = (label: string | null | undefined): boolean => {
  const l = String(label ?? '');
  return (
    l.startsWith('Your words') ||
    l.startsWith("The idea, in its owner's words") ||
    l.startsWith("Owner's answer")
  );
};

export interface SettleStep {
  key: string;
  decision: SettleDecision;
  /** Why, in a few words (logged, and shown to the drafter). */
  reason: string;
  /** The confidence of the finding it rests on (0–1), when one does. */
  confidence: number | null;
  /** For a confirm: the proposed answer, and where it came from. */
  statement?: string;
  source?: string;
  findingId?: string;
}

export const confidenceOf = (f: Pick<ResearchFinding, 'confidence'>): number =>
  typeof f.confidence === 'number' && Number.isFinite(f.confidence)
    ? Math.max(0, Math.min(1, f.confidence))
    : ANSWER_FIRST.LEGACY_CONFIDENCE;

/** The strongest finding on a check: answered before partly, then by confidence. */
export function bestFinding(
  research: ResearchFinding[],
  key: string,
): ResearchFinding | null {
  const mine = research.filter((r) => r.criterionKey === key);
  if (!mine.length) return null;
  return [...mine].sort(
    (a, b) =>
      (b.outcome === 'answered' ? 1 : 0) - (a.outcome === 'answered' ? 1 : 0) ||
      confidenceOf(b) - confidenceOf(a),
  )[0];
}

/**
 * One decision per required check, in criteria order. Met → settled (by what the grader quoted);
 * held by a conflict or a product-owner decision → held; its linked twin answered → confirm from
 * that answer; a finding at or above the confirm bar → confirm from the finding; otherwise ask.
 * An evidence-plan check (no source at all, `two_sources`) is asked: code writes that card.
 */
export function settlePlan(input: {
  criteria: {
    key: string;
    required: boolean;
    evidenceRule: string;
    verdict: string;
  }[];
  research: ResearchFinding[];
  held: string[];
  linked: LinkedAnswer[];
  /** How a met check was met ("Your idea", "Analytics" …), when the caller knows. */
  metBy?: (key: string) => string | null;
  /** Chunk 10q: what the person's earlier words imply for an open check. */
  implied?: ImpliedAnswer[];
  /** Chunk 10q: open checks whose confirm card was already answered (a yes that didn't meet it). */
  confirmedOnce?: string[];
}): SettleStep[] {
  const out: SettleStep[] = [];
  for (const c of input.criteria) {
    if (!c.required) continue;
    if (c.verdict === 'met') {
      out.push({
        key: c.key,
        decision: 'settled',
        reason: `met by ${input.metBy?.(c.key) ?? 'its evidence'}`,
        confidence: null,
      });
      continue;
    }
    if (input.held.includes(c.key)) {
      out.push({
        key: c.key,
        decision: 'held',
        reason: 'someone else decides it',
        confidence: null,
      });
      continue;
    }
    // Chunk 10q: a check only a checkable source can meet gets no card: a person's yes can't
    // meet it. Research and the grader settle it (or a conflict goes to the strategy owner).
    if (c.evidenceRule === 'source') {
      out.push({
        key: c.key,
        decision: 'source',
        reason: 'only a checkable source meets it; no card',
        confidence: null,
      });
      continue;
    }
    // A yes already given that didn't meet the check: another confirm can't either (12-10 e2e:
    // acceptance_criteria confirmed twice, never met). Ask for what's missing instead.
    if (input.confirmedOnce?.includes(c.key)) {
      out.push({
        key: c.key,
        decision: 'ask',
        reason: 'a confirm was answered and did not meet it',
        confidence: null,
      });
      continue;
    }
    const said = input.implied?.find((i) => i.key === c.key);
    if (said) {
      out.push({
        key: c.key,
        decision: 'confirm',
        reason: 'implied by your earlier words',
        confidence: null,
        statement: `${TOOK_FROM_YOU} "${said.quote}"`.slice(
          0,
          ANSWER_FIRST.STATEMENT_MAX,
        ),
        source: said.source,
      });
      continue;
    }
    const link = input.linked.find((l) => l.key === c.key);
    if (link) {
      out.push({
        key: c.key,
        decision: 'confirm',
        reason: `answered once as "${link.from}"`,
        confidence: null,
        statement: link.answer.slice(0, ANSWER_FIRST.STATEMENT_MAX),
        source: 'Your answer',
      });
      continue;
    }
    const f = bestFinding(input.research, c.key);
    const conf = f ? confidenceOf(f) : null;
    if (f && conf !== null && conf >= ANSWER_FIRST.CONFIRM_CONFIDENCE) {
      out.push({
        key: c.key,
        decision: 'confirm',
        reason: `research found a candidate (${f.outcome}, ${conf.toFixed(2)})`,
        confidence: conf,
        statement: f.text.slice(0, ANSWER_FIRST.STATEMENT_MAX),
        source: chipForRef(f.sourceRef, f.sourceLabel),
        findingId: f.id,
      });
      continue;
    }
    out.push({
      key: c.key,
      decision: 'ask',
      reason: f
        ? `research below the confirm bar (${(conf ?? 0).toFixed(2)})`
        : 'nothing found to propose',
      confidence: conf,
    });
  }
  return out;
}

/** Keys whose plan is a confirm: a confirm card may serve them (and a plain question may not). */
export const confirmKeys = (plan: SettleStep[]): string[] =>
  plan.filter((s) => s.decision === 'confirm').map((s) => s.key);

/** One log line per decision (never the idea's words or the statement). */
export const planLog = (plan: SettleStep[]): string =>
  plan
    .map(
      (s) =>
        `${s.key}=${s.decision}${s.confidence !== null ? `@${s.confidence.toFixed(2)}` : ''}`,
    )
    .join(',');

/**
 * The threshold on grading: a `met` verdict resting only on research findings below the settle
 * bar is graded partly met instead, whatever the check's rule (an `answer` check met by research
 * alone is research settling it, so the same bar holds). Returns the criteria to downgrade. A
 * verdict quoting a person's answer, the idea's words or a non-research source is left alone.
 */
/**
 * Chunk 10q: an answer of "Outside the current bets" is never borne out by a strategy statement
 * (12-10 e2e: the grader paired it with an unrelated decided bet, so names_bet settled and the
 * product owner never saw it). Drops strategy sources from such a verdict, so code sends it to the
 * product owner as before. Returns the checks it changed.
 */
export function dropStrategyForOutside(
  verdicts: {
    criterion: string;
    evidence: { source: string; quote?: string }[];
  }[],
): string[] {
  const out: string[] = [];
  for (const v of verdicts) {
    const outside = v.evidence.some(
      (e) =>
        OWN_WORDS_IDS.some((p) => e.source.startsWith(p)) &&
        String(e.quote ?? '')
          .trim()
          .startsWith(OUTSIDE_BETS_OPTION),
    );
    if (!outside) continue;
    const kept = v.evidence.filter((e) => !e.source.startsWith('strategy:'));
    if (kept.length !== v.evidence.length) {
      v.evidence = kept;
      out.push(v.criterion);
    }
  }
  return out;
}

/** Rules a checkable source must meet (a person's words alone never do). */
// (two_sources keeps its own rule: an evidence plan may meet it.)
const NEEDS_SOURCE = ['source', 'answer_and_source'];
/** Grader source ids that are a person's words, not a source (`buildSources`). */
const OWN_WORDS_IDS = ['idea:', 'answer:', 'words:'];

export function belowSettleBar(input: {
  verdicts: {
    criterion: string;
    verdict: string;
    evidence: { source: string }[];
  }[];
  rules: Record<string, string>;
  research: ResearchFinding[];
}): string[] {
  const out: string[] = [];
  for (const v of input.verdicts) {
    if (v.verdict !== 'met') continue;
    if (!(v.criterion in input.rules)) continue;
    const ids = v.evidence.map((e) => e.source);
    if (!ids.length) continue;
    const confOf = (id: string) => {
      const f = input.research.find((r) => `research:${r.id}` === id);
      return f ? confidenceOf(f) : 0;
    };
    // Chunk 10q: researcher prose isn't a source. A finding under the settle bar is the
    // researcher's own sentence (not in the source's words, or only likely), so a check that
    // needs a checkable source needs one besides it: a strategy statement, a linked idea or a
    // finding at the bar.
    if (NEEDS_SOURCE.includes(input.rules[v.criterion])) {
      const real = ids.filter(
        (id) =>
          !OWN_WORDS_IDS.some((p) => id.startsWith(p)) &&
          (!id.startsWith('research:') ||
            confOf(id) >= ANSWER_FIRST.SETTLE_CONFIDENCE),
      );
      // (With no research quoted at all, code's own rule decides: an answer alone stays short,
      // and "outside the bets" goes to the product owner.)
      if (!real.length && ids.some((id) => id.startsWith('research:'))) {
        out.push(v.criterion);
      }
      continue;
    }
    if (!ids.every((id) => id.startsWith('research:'))) continue;
    if (Math.max(...ids.map(confOf)) < ANSWER_FIRST.SETTLE_CONFIDENCE) {
      out.push(v.criterion);
    }
  }
  return out;
}

// ── Cards ─────────────────────────────────────────────────────────────────────

export interface HubOption {
  label: string;
  /** One line under the label (Builder's `ask_admin` description). */
  description?: string;
  /** Kept for cards drafted before 10q. */
  consequence?: string;
  recommended?: boolean;
  /** Why it's recommended (only on the recommended option). */
  reason?: string;
  /** Source chips: "Your idea", "Strategy page", "Analytics" … */
  sources?: string[];
}

const str = (v: unknown, max: number): string =>
  typeof v === 'string' ? v.trim().replace(/\s+/g, ' ').slice(0, max) : '';

const chips = (v: unknown): string[] =>
  [
    ...new Set(
      (Array.isArray(v) ? v : [])
        .map((x) => str(x, ANSWER_FIRST.SOURCE_CHIP_MAX))
        .filter(Boolean),
    ),
  ].slice(0, ANSWER_FIRST.SOURCES_PER_OPTION);

/**
 * The drafter's options, cleaned: distinct labels, at most five, and exactly one recommended (the
 * drafter's first pick; when it picked none, the one closest to the idea's words, so a card with
 * options always has a preselected answer with a reason and a source).
 */
export function cleanOptions(raw: unknown, ideaWords: string): HubOption[] {
  const seen = new Set<string>();
  const out: HubOption[] = [];
  for (const o of Array.isArray(raw) ? raw : []) {
    const x = (o ?? {}) as Record<string, unknown>;
    const label = str(x.label, ANSWER_FIRST.OPTION_LABEL_MAX);
    const key = label.toLowerCase();
    if (!label || seen.has(key)) continue;
    seen.add(key);
    const description = str(
      x.description ?? x.consequence,
      ANSWER_FIRST.OPTION_DESCRIPTION_MAX,
    );
    out.push({
      label,
      ...(description ? { description } : {}),
      ...(x.recommended === true ? { recommended: true } : {}),
      ...(str(x.reason, ANSWER_FIRST.OPTION_REASON_MAX)
        ? { reason: str(x.reason, ANSWER_FIRST.OPTION_REASON_MAX) }
        : {}),
      ...(chips(x.sources).length ? { sources: chips(x.sources) } : {}),
    });
    if (out.length >= ANSWER_FIRST.OPTIONS_MAX) break;
  }
  return recommendOne(out, ideaWords);
}

/**
 * 12-23 (owner): the page picks an answer for the person when its source is their own words, so a
 * drafter's "Your idea" (or "Your words") stands only when the words are really theirs.
 */
const provenChips = (sources: string[], text: string, ideaWords: string) =>
  sources.filter(
    (s) =>
      !(s === 'Your idea' || s.startsWith('Your words')) ||
      saidBy(text, ideaWords),
  );

/** Exactly one recommended option, with a reason. */
export function recommendOne(
  options: HubOption[],
  ideaWords: string,
): HubOption[] {
  if (!options.length) return options;
  let pick = options.findIndex((o) => o.recommended);
  const picked = pick >= 0;
  if (!picked) {
    // The option closest to the person's own words; ties go to the drafter's order.
    const scores = options.map((o) =>
      similarity(`${o.label} ${o.description ?? ''}`, ideaWords),
    );
    pick = scores.indexOf(Math.max(...scores));
  }
  return options.map((o, i) => {
    if (i !== pick) {
      const rest = { ...o };
      delete rest.recommended;
      delete rest.reason;
      return rest;
    }
    return {
      ...o,
      recommended: true,
      reason:
        o.reason ||
        (picked
          ? 'The best fit for what you described.'
          : 'Closest to your own words.'),
      sources: provenChips(
        o.sources?.length ? o.sources : ['Your idea'],
        o.label,
        ideaWords,
      ),
    };
  });
}

/** What the system can list as answers for a check (by criterion key; code, not Settings). */
export const CHECK_OPTION_KINDS: Record<string, 'audience' | 'bets'> = {
  who_it_affects: 'audience',
  strategic_fit: 'bets',
  names_bet: 'bets',
};

export interface OptionCatalog {
  /** Ally's roles (names only). */
  roles: string[];
  /** Organisation types Ally serves (names only). */
  orgTypes: string[];
  /** The strategy's bets (decided first). */
  bets: { text: string; decided: boolean }[];
  /** Chunk 10q: the strategy and product goals (names), for a fit outside the bets. */
  goals?: string[];
}

/** "Outside the current bets" (names_bet then needs the product owner's OK, as today). */
export const OUTSIDE_BETS_OPTION = 'Outside the current bets';

/**
 * Chunk 10q: a bet fits an idea clearly when they share at least BET_FIT_MIN_WORDS content words
 * (words a strategy sentence uses whatever it is about don't count). Measured on the local
 * strategy: the owner's Skills Store idea shares none with any bet; an idea about actors breaking
 * character shares 5 with the actor-realism bet, an enterprise-trial idea 6 with the trial bet.
 */
export const BET_FIT_MIN_WORDS = 2;
const BET_STOP_WORDS = new Set([
  'this',
  'that',
  'these',
  'those',
  'their',
  'there',
  'they',
  'them',
  'with',
  'from',
  'will',
  'have',
  'which',
  'into',
  'over',
  'until',
  'than',
  'then',
  'when',
  'what',
  'would',
  'could',
  'should',
  'each',
  'some',
  'more',
  'most',
  'also',
  'only',
  'very',
  'product',
  'products',
  'focus',
  'focusing',
  'effort',
  'prioritise',
  'priority',
  'quarter',
  'commit',
  'offering',
  'ally',
  'users',
  'user',
  'make',
  'better',
  'great',
  'need',
  'needs',
]);
const fitWords = (t: string): Set<string> =>
  new Set(
    String(t ?? '')
      .toLowerCase()
      .replace(/[^a-z0-9 ]+/g, ' ')
      .split(/\s+/)
      .filter((w) => w.length > 3 && !BET_STOP_WORDS.has(w))
      .map((w) => (w.length > 4 && w.endsWith('s') ? w.slice(0, -1) : w)),
  );

/** How many content words a bet shares with the idea's words. */
export function betFit(bet: string, ideaWords: string): number {
  const idea = fitWords(ideaWords);
  return [...fitWords(bet)].filter((w) => idea.has(w)).length;
}

/** Bet checks on this card while no bet in the strategy fits the idea clearly. */
export function noBetFits(
  keys: string[],
  catalog: OptionCatalog,
  ideaWords: string,
): boolean {
  return (
    keys.some((k) => CHECK_OPTION_KINDS[k] === 'bets') &&
    catalog.bets.length > 0 &&
    !catalog.bets.some((b) => betFit(b.text, ideaWords) >= BET_FIT_MIN_WORDS)
  );
}

/**
 * The system's options for a check the drafter gave none for (user groups from the roles and
 * org types; goals and bets from the strategy), with one recommended (closest to the idea's
 * words). Empty when the system lists nothing for it.
 */
export function systemOptions(
  key: string,
  catalog: OptionCatalog,
  ideaWords: string,
): { options: HubOption[]; multi: boolean } {
  const kind = CHECK_OPTION_KINDS[key];
  if (kind === 'audience') {
    const options = [
      ...catalog.roles.map((label) => ({
        label,
        description: "One of Ally's roles",
        sources: ["Ally's roles"],
      })),
      ...catalog.orgTypes.map((label) => ({
        label,
        description: 'A kind of organisation Ally serves',
        sources: ['Org types'],
      })),
    ];
    return {
      options: recommendOne(
        rankByWords(options, ideaWords).slice(0, ANSWER_FIRST.OPTIONS_MAX),
        ideaWords,
      ),
      multi: true,
    };
  }
  if (kind === 'bets' && !catalog.bets.length && catalog.goals?.length) {
    // Chunk 10q: outside the bets already chosen; which goal it serves is what's left to say.
    return {
      options: recommendOne(
        rankByWords(
          catalog.goals.map((g) => ({
            label: g.slice(0, ANSWER_FIRST.OPTION_LABEL_MAX),
            description: 'A goal in the strategy',
            sources: ['Strategy page'],
          })),
          ideaWords,
        ).slice(0, ANSWER_FIRST.OPTIONS_MAX),
        ideaWords,
      ),
      multi: false,
    };
  }
  if (kind === 'bets') {
    const bets = [...catalog.bets]
      .map((b) => ({ ...b, fit: betFit(b.text, ideaWords) }))
      .sort((a, b) => b.fit - a.fit || Number(b.decided) - Number(a.decided))
      .map((b) => ({
        label: b.text.slice(0, ANSWER_FIRST.OPTION_LABEL_MAX),
        description: b.decided ? 'Decided bet' : 'Working bet',
        sources: ['Strategy page'],
        fit: b.fit,
      }));
    const top = bets.slice(0, ANSWER_FIRST.OPTIONS_MAX - 1);
    if (!top.length) return { options: [], multi: false };
    // Recommend a bet only when it clearly fits; otherwise "Outside the current bets", saying why.
    const best = top[0];
    const fits = best.fit >= BET_FIT_MIN_WORDS;
    const options: HubOption[] = [
      ...top.map((b, i): HubOption => {
        const o = {
          label: b.label,
          description: b.description,
          sources: b.sources,
        };
        return fits && i === 0
          ? {
              ...o,
              recommended: true,
              reason: 'It names what your idea is about.',
            }
          : o;
      }),
      {
        label: OUTSIDE_BETS_OPTION,
        description: "Needs a product owner's OK",
        sources: ['Strategy page'],
        ...(fits
          ? {}
          : {
              recommended: true,
              reason: `No current bet is about what this idea changes; the nearest is "${best.label.slice(0, 80)}".`,
            }),
      },
    ];
    return { options: recommendOne(options, ideaWords), multi: false };
  }
  return { options: [], multi: false };
}

const rankByWords = <T extends { label: string }>(
  xs: T[],
  words: string,
): T[] =>
  xs
    .map((x, i) => ({ x, i, s: similarity(x.label, words) }))
    .sort((a, b) => b.s - a.s || a.i - b.i)
    .map((r) => r.x);

export interface ShapedCard {
  format: string;
  options: HubOption[];
  multi: boolean;
  noOptionsReason: string | null;
  /** A confirm card's proposed answer (shown as "I think … is:"). */
  researchNote: string | null;
  /** A confirm card's source chips. */
  sources: string[];
}

export type ShapeResult =
  | { ok: true; card: ShapedCard }
  | { ok: false; refused: string; detail?: string };

/**
 * A card as the person sees it (after `checkQuestion` accepted its checks and words):
 *  - an evidence-plan card stays as code wrote it;
 *  - a confirm card carries a statement (the drafter's researchNote, else the plan's) and its
 *    source chips;
 *  - otherwise options are required: the drafter's, else the system's for the check; a card with
 *    neither must say why nothing can be proposed (`noOptionsReason`), or it is refused.
 */
export function shapeCard(input: {
  raw: Record<string, unknown>;
  checked: {
    criterionKeys: string[];
    confirms?: boolean;
    format: string;
    researchNote: string | null;
  };
  plan: SettleStep[];
  catalog: OptionCatalog;
  ideaWords: string;
  /** Chunk 10q: the owner already answered "Outside the current bets" on this card's check. */
  outsideChosen?: boolean;
}): ShapeResult {
  const { raw, checked } = input;
  // Never the same bets card twice: once outside is chosen, the card offers the goals instead.
  const catalog: OptionCatalog = input.outsideChosen
    ? { ...input.catalog, bets: [] }
    : input.catalog;
  input = { ...input, catalog };
  if (checked.format === HUB_EVIDENCE_PLAN_FORMAT) {
    return {
      ok: true,
      card: {
        format: checked.format,
        options: [],
        multi: false,
        noOptionsReason: null,
        researchNote: checked.researchNote,
        sources: [],
      },
    };
  }
  // Chunk 10q: a bet nothing in the strategy clearly fits is never proposed as "I think it serves
  // <bet>": the card lists the bets with "Outside the current bets" recommended.
  const betsUnclear = noBetFits(
    checked.criterionKeys,
    input.catalog,
    input.ideaWords,
  );
  if (betsUnclear) {
    for (const key of checked.criterionKeys) {
      const sys = systemOptions(key, input.catalog, input.ideaWords);
      if (sys.options.length >= ANSWER_FIRST.OPTIONS_MIN) {
        return {
          ok: true,
          card: {
            format: HUB_PICK_ONE,
            options: sys.options,
            multi: false,
            noOptionsReason: null,
            researchNote: null,
            sources: [],
          },
        };
      }
    }
  }
  if (checked.confirms) {
    const step = input.plan.find(
      (s) => s.decision === 'confirm' && checked.criterionKeys.includes(s.key),
    );
    // A confirm from the person's own words keeps code's wording and its "Your words" chip.
    const fromWords = !!step?.statement?.startsWith(TOOK_FROM_YOU);
    const statement = fromWords
      ? step!.statement!
      : checked.researchNote ||
        str(raw.statement, ANSWER_FIRST.STATEMENT_MAX) ||
        step?.statement ||
        '';
    if (!statement) return { ok: false, refused: 'confirm_needs_finding' };
    // Only code's plan quotes the person's earlier words: a drafter's own "I took this from what
    // you said" (12-10 e2e: names_bet, quoting an answer already on file) is refused.
    if (!fromWords && statement.startsWith(TOOK_FROM_YOU)) {
      return { ok: false, refused: 'confirm_needs_finding' };
    }
    const sources = fromWords
      ? []
      : provenChips(chips(raw.sources), statement, input.ideaWords);
    return {
      ok: true,
      card: {
        format: HUB_CONFIRM_FORMAT,
        options: quickFixes(raw, checked.criterionKeys, statement, input),
        multi: false,
        noOptionsReason: null,
        researchNote: statement,
        sources: sources.length ? sources : step?.source ? [step.source] : [],
      },
    };
  }
  let multi = raw.multi === true || raw.format === HUB_PICK_SEVERAL;
  let options = cleanOptions(raw.options, input.ideaWords);
  if (options.length < ANSWER_FIRST.OPTIONS_MIN) {
    for (const key of checked.criterionKeys) {
      const sys = systemOptions(key, input.catalog, input.ideaWords);
      if (sys.options.length >= ANSWER_FIRST.OPTIONS_MIN) {
        options = sys.options;
        multi = sys.multi;
        break;
      }
    }
  }
  if (options.length >= ANSWER_FIRST.OPTIONS_MIN) {
    return {
      ok: true,
      card: {
        format: multi ? HUB_PICK_SEVERAL : HUB_PICK_ONE,
        options,
        multi,
        noOptionsReason: null,
        researchNote: checked.researchNote,
        sources: [],
      },
    };
  }
  const why = str(raw.noOptionsReason, ANSWER_FIRST.NO_OPTIONS_REASON_MAX);
  if (!why) {
    return {
      ok: false,
      refused: 'needs_options',
      detail:
        'Propose 2 to 5 answers with one recommended, or say in noOptionsReason why nothing can be proposed.',
    };
  }
  return {
    ok: true,
    card: {
      format: HUB_OPEN_FORMAT,
      options: [],
      multi: false,
      noOptionsReason: why,
      researchNote: checked.researchNote,
      sources: [],
    },
  };
}

/**
 * Chunk 10q, "Quick fixes" (board: Confirm card, after Correct it): up to QUICK_FIXES other
 * answers for a confirm card, from the same option set a question on the check would offer (the
 * drafter's options, else the system's). None is recommended: the statement is the proposal.
 */
export const QUICK_FIXES = 3;
function quickFixes(
  raw: Record<string, unknown>,
  keys: string[],
  statement: string,
  input: { catalog: OptionCatalog; ideaWords: string },
): HubOption[] {
  let pool = cleanOptions(raw.options, input.ideaWords);
  if (!pool.length) {
    for (const key of keys) {
      pool = systemOptions(key, input.catalog, input.ideaWords).options;
      if (pool.length) break;
    }
  }
  const said = statement.toLowerCase();
  return pool
    .filter((o) => o.label && !said.includes(o.label.toLowerCase()))
    .slice(0, QUICK_FIXES)
    .map((o) => ({
      label: o.label,
      ...(o.description ? { description: o.description } : {}),
    }));
}

/**
 * Whether a card may join the waiting round. A round is the cards one run asked: a new round
 * starts only when nothing waits (no drip of single questions), the round stays on one piece, and
 * it holds at most BATCH_QUESTIONS questions and BATCH_CONFIRMS confirms, one card per check.
 */
export function batchRefusal(input: {
  waiting: {
    runId: string | null;
    ideaPieceId: string;
    format: string;
    criterionKeys: string[];
  }[];
  runId: string;
  ideaPieceId: string;
  confirms: boolean;
  criterionKeys: string[];
}): string | null {
  if (!input.waiting.length) return null;
  if (
    input.waiting.some(
      (q) => q.runId !== input.runId || q.ideaPieceId !== input.ideaPieceId,
    )
  ) {
    return 'question_waiting';
  }
  if (
    input.waiting.some((q) =>
      q.criterionKeys.some((k) => input.criterionKeys.includes(k)),
    )
  ) {
    return 'check_waiting';
  }
  const confirms = input.waiting.filter(
    (q) => q.format === HUB_CONFIRM_FORMAT,
  ).length;
  const questions = input.waiting.length - confirms;
  if (input.confirms && confirms >= ANSWER_FIRST.BATCH_CONFIRMS)
    return 'batch_full';
  if (!input.confirms && questions >= ANSWER_FIRST.BATCH_QUESTIONS)
    return 'batch_full';
  return null;
}

// ── Source chips ──────────────────────────────────────────────────────────────

const CLASS_CHIP: Record<string, string> = {
  analytics: 'Analytics',
  web: 'Web',
  interviews: 'User interviews',
  bugs: 'Bug reports',
  manual: 'Product Manual',
  roadmap: 'Roadmap search',
};

/** A finding's or evidence's source as a short chip. */
export function chipForRef(
  ref: string | null | undefined,
  label: string | null | undefined,
): string {
  const r = String(ref ?? '');
  if (r.startsWith('strategy_element:') || r.startsWith('strategy_answer:'))
    return 'Strategy page';
  const cls = refClass(r);
  if (cls) return CLASS_CHIP[cls] ?? cls;
  const l = String(label ?? '');
  if (/^strategy\b/i.test(l)) return 'Strategy page';
  if (/\.(ts|tsx|py|md)\b|\/src\//.test(r) || /^code\b/i.test(l)) return 'Code';
  return l.slice(0, ANSWER_FIRST.SOURCE_CHIP_MAX) || 'Research';
}

/** Evidence as a chip: the idea's own words, an answer, or a source. */
export function chipForEvidence(e: {
  kind?: string | null;
  sourceLabel?: string | null;
  sourceRef?: string | null;
  linkedNote?: unknown;
}): string {
  const label = String(e.sourceLabel ?? '');
  if (label.startsWith('Your words')) return label.split(':')[0];
  if (label.startsWith("The idea, in its owner's words")) return 'Your idea';
  if (e.kind === 'answer') {
    if (label.startsWith('Evidence plan')) return 'Evidence plan';
    if (label.startsWith("Owner's answer")) return 'Your answer';
    const who = label.match(/^(.{1,40}?)'s answer/);
    return who ? `${who[1]}'s answer` : 'Your answer';
  }
  if (e.linkedNote || label.startsWith('Linked idea')) return 'Linked idea';
  return chipForRef(e.sourceRef, label);
}

/** Whether met evidence came from research (not the idea's words, an answer or a linked idea). */
export const isResearchChip = (chip: string): boolean =>
  !['Your idea', 'Your answer', 'Evidence plan', 'Linked idea'].includes(
    chip,
  ) &&
  !chip.endsWith("'s answer") &&
  !chip.startsWith('Your words');

// ── The checks rail and "what I worked out" ───────────────────────────────────

export interface RailPiece {
  id: string;
  key: string;
  name: string;
  state: 'open' | 'locked';
  needed: boolean | null;
  criteria: {
    key: string;
    label: string;
    required: boolean;
    verdict: 'met' | 'partly_met' | 'missing';
    evidence?: {
      kind?: string | null;
      grade?: string;
      quote?: string | null;
      sourceLabel?: string | null;
      sourceRef?: string | null;
      counts?: boolean;
      withdrawn?: unknown;
      linkedNote?: unknown;
    }[];
  }[];
}

export type RailStatus =
  | 'settled'
  | 'confirm'
  | 'needs_you'
  | 'open'
  | 'partly';

export interface RailRow {
  pieceId: string;
  piece: string;
  key: string;
  label: string;
  /** "also Strategy fit" on a primary whose twin it settles. */
  also: string | null;
  status: RailStatus;
  /** The quote it rests on and its source chips, when settled. */
  quote: string | null;
  chips: string[];
  /** Whether "Not quite" may send it back (its piece is still open). */
  canReopen: boolean;
}

/**
 * Every required check of the interviewed pieces, each once: a linked twin is folded into its
 * primary ("also …"). Status: settled (met), confirm or needs you (a waiting card serves it),
 * partly, or open. The count reads "N of M settled · K to confirm · J need you".
 */
export function checksRail(input: {
  pieces: RailPiece[];
  waiting: { criterionKeys: string[]; ideaPieceId: string; format: string }[];
}): {
  rows: RailRow[];
  settled: number;
  total: number;
  toConfirm: number;
  needYou: number;
} {
  const shown = input.pieces.filter(
    (p) =>
      p.needed !== false && (p.key === 'opportunity_case' || p.needed === true),
  );
  const hasPiece = (key: string) => shown.some((p) => p.key === key);
  const rows: RailRow[] = [];
  for (const p of shown) {
    for (const c of p.criteria) {
      if (!c.required) continue;
      const twinLink = linkForTwin(p.key, c.key);
      if (twinLink && hasPiece(twinLink.primary.piece)) continue;
      const primaryLink = linkForPrimary(p.key, c.key);
      // The row stands for its folded twin too (12-11: scope settled on the Opportunity case
      // while the PRD's non-goals stayed unmet read "12 of 12 settled" with nothing to answer).
      // It is settled only when both are met; else it shows the one still open.
      const twinPiece = primaryLink
        ? shown.find((x) => x.key === primaryLink.twin.piece)
        : undefined;
      const twin = twinPiece?.criteria.find(
        (x) => x.key === primaryLink!.twin.key && x.required,
      );
      const openOne =
        c.verdict === 'met' && twin && twin.verdict !== 'met'
          ? { piece: twinPiece!, criterion: twin }
          : { piece: p, criterion: c };
      const card = input.waiting.find(
        (q) =>
          q.ideaPieceId === openOne.piece.id &&
          q.criterionKeys.includes(openOne.criterion.key),
      );
      const met = (c.evidence ?? []).filter(
        (e) =>
          !e.withdrawn && e.counts !== false && e.grade === 'met' && e.quote,
      );
      const status: RailStatus =
        openOne.criterion.verdict === 'met'
          ? 'settled'
          : card
            ? card.format === HUB_CONFIRM_FORMAT
              ? 'confirm'
              : 'needs_you'
            : openOne.criterion.verdict === 'partly_met'
              ? 'partly'
              : 'open';
      rows.push({
        pieceId: p.id,
        piece: p.name,
        key: c.key,
        label: c.label,
        also:
          primaryLink && hasPiece(primaryLink.twin.piece)
            ? primaryLink.also
            : null,
        status,
        quote: status === 'settled' ? (met[0]?.quote ?? null) : null,
        chips:
          status === 'settled'
            ? [...new Set(met.map((e) => chipForEvidence(e)))].slice(0, 3)
            : [],
        canReopen: status === 'settled' && p.state === 'open',
      });
    }
  }
  return {
    rows,
    settled: rows.filter((r) => r.status === 'settled').length,
    total: rows.length,
    toConfirm: rows.filter((r) => r.status === 'confirm').length,
    needYou: rows.filter((r) => r.status === 'needs_you').length,
  };
}

// ── Measure ───────────────────────────────────────────────────────────────────

export interface InterviewMetrics {
  /** Cards shown to a person (withdrawn ones the agent put away before anyone saw them aside). */
  questionsAsked: number;
  answered: number;
  /** Answered with one tap: an option as proposed, or a confirm. */
  oneTap: number;
  /** oneTap / answered, 0–1 (null before any answer). */
  oneTapShare: number | null;
  /** Cards that offered options or a confirm, of those asked (0–1). */
  withOptionsShare: number | null;
  /** Checks met with no person's answer and no idea words: research settled them. */
  settledByResearch: number;
  /** Time spent answering, summed over cards (ms). */
  answeringMs: number;
}

export function interviewMetrics(input: {
  questions: {
    status: string;
    format: string;
    options?: unknown[];
    answerVia?: string | null;
    answerMs?: number | null;
  }[];
  rail: RailRow[];
}): InterviewMetrics {
  const asked = input.questions.filter((q) => q.status !== 'withdrawn');
  const answered = asked.filter((q) => q.status === 'answered');
  const oneTap = answered.filter((q) =>
    (ONE_TAP as readonly string[]).includes(String(q.answerVia ?? '')),
  ).length;
  const proposed = asked.filter(
    (q) => q.format === HUB_CONFIRM_FORMAT || (q.options?.length ?? 0) > 0,
  ).length;
  return {
    questionsAsked: asked.length,
    answered: answered.length,
    oneTap,
    oneTapShare: answered.length ? oneTap / answered.length : null,
    withOptionsShare: asked.length ? proposed / asked.length : null,
    settledByResearch: input.rail.filter(
      (r) =>
        r.status === 'settled' &&
        r.chips.length > 0 &&
        r.chips.every(isResearchChip),
    ).length,
    answeringMs: asked.reduce(
      (n, q) =>
        n +
        Math.max(
          0,
          Math.min(ANSWER_FIRST.ANSWER_MS_MAX, Number(q.answerMs) || 0),
        ),
      0,
    ),
  };
}

/** The answering time a client reports, clamped (null when it sent none). */
export const clampAnswerMs = (v: unknown): number | null => {
  const n = Number(v);
  if (!Number.isFinite(n) || n <= 0) return null;
  return Math.round(Math.min(ANSWER_FIRST.ANSWER_MS_MAX, n));
};
