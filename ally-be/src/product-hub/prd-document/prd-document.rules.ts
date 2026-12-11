/**
 * Chunk 10p, the PRD as a document: everything code decides around the writer pass. Pure
 * functions only (tested in `test/prd-document.spec.ts`):
 * - which facts the writer gets: each piece's met evidence and the idea's answers, deduplicated,
 *   oldest first so a later correction wins;
 * - each source's readable label and link (never a raw id);
 * - the checks on what the writer returns: every number must be in the inputs, no ids, whole
 *   sentences only;
 * - the bet decision's plain line, the empty states, and the Markdown export.
 */
import { INTERVIEW_AGENTS } from '../interview/interview.constants';
import {
  betNamedIn,
  type StrategyStatement,
} from '../interview/interview.rules';
import {
  contextLabel,
  isEvidencePlanRef,
} from '../old-roadmap/old-roadmap.rules';
import { HUB_TIME_ZONE, hubDayLabel } from '../hub-day';
import {
  normalisedSentence,
  prdSectionLabel,
} from '../opportunities/opportunities.rules';
import {
  PRD_DOC_HEADINGS,
  PRD_DOC_SECTIONS,
  PRD_SECTION_OF_CHECK,
  PRD_SECTIONS_BY_AGENT,
  PRD_WRITER_LIMITS,
  type PrdDocSectionKey,
  type PrdTrigger,
} from './prd-document.constants';

// ── Shapes ─────────────────────────────────────────────────────────────────────

export type DocSourceKind =
  | 'answer'
  | 'analytics'
  | 'web'
  | 'strategy'
  | 'decision'
  | 'plan'
  | 'linked_idea'
  | 'finding';

/** One source a section cites: a readable label and, where one exists, a link. */
export interface DocSource {
  key: string;
  kind: DocSourceKind;
  label: string;
  href: string | null;
  /** For an answer: whose it is ("Your answer" for that person), and the day. */
  userId?: number | null;
  name?: string | null;
  at?: string | null;
  /**
   * Hub-fixes 12-10: the idea owner's own captured words (the grader records no user for them):
   * "Your words, 9 Dec" for the owner, "<Name>'s words, 9 Dec" for anyone else.
   */
  words?: boolean;
}

/** The idea's owner: the author of their own captured words. */
export interface SourceOwner {
  userId: number;
  name: string | null;
}

/** A body or a list item, with the keys of the sources it was written from. */
export interface DocItem {
  text: string;
  sources: string[];
}

/** "<Name> accepted this as serving the '<bet>' bet, <date>": rendered from the decision's type. */
export interface BetDecisionLine {
  name: string;
  /** The bet's short name, or null for an outside-the-bets decision. */
  bet: string | null;
  at: string;
  sources: string[];
}

export interface PrdDocContent {
  summary: DocItem | null;
  problem: {
    who: DocItem | null;
    pain: DocItem | null;
    whyNow: DocItem | null;
  } | null;
  goal: {
    text: DocItem | null;
    decision: BetDecisionLine | null;
    wontDo: DocItem | null;
  } | null;
  scope: { in: DocItem[]; out: DocItem[] } | null;
  userStory: DocItem | null;
  acceptance: DocItem[] | null;
  success: {
    target: DocItem | null;
    baseline: {
      label: string;
      bars: { label: string; value: number }[];
      sources: string[];
    } | null;
  } | null;
  evidence: { header: string | null; items: DocItem[] } | null;
  openQuestions: DocItem[] | null;
}

export const emptyContent = (): PrdDocContent => ({
  summary: null,
  problem: null,
  goal: null,
  scope: null,
  userStory: null,
  acceptance: null,
  success: null,
  evidence: null,
  openQuestions: null,
});

/** What one stored version holds besides its sections. */
export interface PrdDocBody {
  content: PrdDocContent;
  sources: Record<string, DocSource>;
  /** Evidence plans a check was settled on: shown as "Evidence to gather: …" (chunk 10n). */
  evidenceToGather: string[];
  /** Footer: "Written from N checks across M sections". */
  checks: number;
  pieces: number;
  /**
   * Sections a person edited (12-10): their Markdown is what the section shows, and a later pass
   * of the writer never overwrites it. Absent on versions from before editing.
   */
  edits?: Partial<Record<PrdDocSectionKey, PrdSectionEdit>>;
  /**
   * What the writer wrote for a section a person had edited: kept aside for them to review
   * ("Edited by X · the Hub has new material · Review"), not shown in its place.
   */
  proposals?: Partial<Record<PrdDocSectionKey, PrdHubProposal>>;
}

/** A person's text for one section. */
export interface PrdSectionEdit {
  markdown: string;
  userId: number;
  name: string | null;
  at: string;
}

/** The writer's newer text for a section a person edited: the section's content, its sources. */
export interface PrdHubProposal {
  content: unknown;
  sources: string[];
  at: string;
}

// The inputs, in the shape the stores return them.
export interface DocPiece {
  id: string;
  pieceKey: string;
  pieceName: string;
  pieceAgent: string;
  piecePosition: number;
  criteriaSetId: string;
  needed: boolean | null;
  state: 'open' | 'locked';
  lockedAt: Date | string | null;
}
export interface DocCriterion {
  criteriaSetId: string;
  key: string;
  label: string;
  position: number;
}
export interface DocEvidence {
  id: string;
  ideaPieceId: string;
  criterionKey: string;
  kind: 'answer' | 'source';
  grade: 'met' | 'partly_met' | 'missing';
  quote: string | null;
  sourceRef: string | null;
  sourceLabel: string | null;
  linkedIdeaId: string | null;
  recordedBy: 'person' | 'code_check' | 'judge';
  recordedByUserId: number | null;
  recordedByName: string | null;
  counts: boolean;
  withdrawnAt: Date | string | null;
  createdAt: Date | string;
}
export interface DocAnswer {
  questionId: string;
  text: string;
  answer: string;
  userId: number | null;
  name: string | null;
  pieceAgent?: string;
  at: Date | string;
}

// ── Dates and names ────────────────────────────────────────────────────────────

const iso = (d: Date | string | null | undefined): string | null =>
  d == null ? null : new Date(d).toISOString();

/** "9 Dec", in India time (the team's): the Hub's one day label, shared with the interview. */
export const dayLabel = hubDayLabel;

const dayKey = (d: Date | string | null | undefined): string =>
  d == null
    ? ''
    : new Date(d).toLocaleDateString('en-CA', { timeZone: HUB_TIME_ZONE });

const firstName = (name: string | null | undefined): string => {
  const n = String(name ?? '').trim();
  return n ? n.split(/\s+/)[0] : '';
};

// ── Ids never shown ────────────────────────────────────────────────────────────

const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;
/** A raw reference (`analytics:…`, `bet_decision:…`), a fact id the writer was given, an OPP code. */
const RAW_ID =
  /\b(?:analytics|web|interviews|bugs|manual|roadmap|context|strategy_element|strategy_answer|bet_decision|evidence_plan|answer|research|strategy|linked):\S|\bF\d{1,3}\b|\bS\d{1,3}\b|\bOPP-\d+\b/;

export const hasRawId = (text: string): boolean =>
  UUID.test(text) || RAW_ID.test(text);

/** A label for people: ids and raw references taken out, cut short. */
export function readable(label: string | null | undefined, max = 70): string {
  const t = String(label ?? '')
    .replace(new RegExp(UUID.source, 'gi'), '')
    .replace(
      /\b(?:analytics|web|interviews|bugs|manual|roadmap|context|strategy_element|strategy_answer|bet_decision|evidence_plan):\S*/gi,
      '',
    )
    .replace(/https?:\/\/\S+/g, '')
    .replace(/\s*[(\[]\s*[)\]]/g, '')
    .replace(/\s+/g, ' ')
    .replace(/[\s:·,;-]+$/, '')
    .trim();
  if (t.length <= max) return t;
  const cut = t.slice(0, max);
  return `${cut.slice(0, cut.lastIndexOf(' ') > 20 ? cut.lastIndexOf(' ') : max)}…`;
}

// ── Sources: readable labels and links ─────────────────────────────────────────

const CLASS_NAME: Record<string, string> = {
  interviews: 'User interviews',
  bugs: 'Bug reports',
  manual: 'Product Manual',
  roadmap: 'Old Roadmap',
};

const capitalise = (s: string) =>
  s ? s.charAt(0).toUpperCase() + s.slice(1) : s;

/** `analytics:<metric> /analytics?<page> <from>..<to>` → its parts. */
export function parseAnalyticsRef(ref: string): {
  metric: string;
  href: string | null;
  days: number | null;
} {
  const body = ref.replace(/^analytics:/i, '').trim();
  const parts = body.split(/\s+/);
  const head = parts[0] ?? '';
  const href = parts.find((p) => p.startsWith('/analytics')) ?? null;
  const win = /(\d{4}-\d{2}-\d{2})\.\.(\d{4}-\d{2}-\d{2})/.exec(body);
  const days = win
    ? Math.round(
        (new Date(win[2]).getTime() - new Date(win[1]).getTime()) / 86_400_000,
      )
    : null;
  const metric = capitalise(
    (head.split('/')[0] ?? '').replace(/[-_]+/g, ' ').trim(),
  );
  return { metric: metric || 'Analytics', href, days };
}

/** The admin Context Library, where an item opens by its code (`?chunk=FP-0142`). */
export const CONTEXT_LIBRARY_HREF = '/context-library';

/** The strategy page, where a statement can be read. */
export const STRATEGY_HREF = '/roadmap/strategy';

/**
 * The source one piece of evidence cites, as people read it: an analytics ref becomes
 * "Analytics · Roleplays by language, 90 days" with its `/analytics?…` link; a person's answer
 * "<Name>'s answer, 9 Dec" ("Your answer" for that person, at read time); a strategy element its
 * section name; a bet decision "<Name>'s decision, 9 Dec". Never a raw id.
 */
export function sourceOf(
  e: DocEvidence,
  owner?: SourceOwner | null,
): DocSource {
  const ref = String(e.sourceRef ?? '').trim();
  const lower = ref.toLowerCase();
  const day = dayLabel(e.createdAt);
  if (e.kind === 'answer' && !isEvidencePlanRef(ref)) {
    // Hub-fixes 12-10: an answer with no recorded person is the owner's own words (the grader
    // reading the idea), unless its label names someone else's answer.
    const named = /^(.{1,60}?)'s answer/.exec(String(e.sourceLabel ?? ''));
    if (
      e.recordedByUserId == null &&
      owner &&
      (!named || named[1] === 'Owner')
    ) {
      return {
        key: `words:${owner.userId}:${dayKey(e.createdAt)}`,
        kind: 'answer',
        label: `${firstName(owner.name) || 'The owner'}'s words, ${day}`,
        href: null,
        userId: owner.userId,
        name: owner.name,
        at: iso(e.createdAt),
        words: true,
      };
    }
    const name =
      e.recordedByName ??
      (e.recordedByUserId == null && named ? named[1] : null);
    return {
      key: `answer:${e.recordedByUserId ?? 'someone'}:${dayKey(e.createdAt)}`,
      kind: 'answer',
      label: `${firstName(name) || 'Someone'}'s answer, ${day}`,
      href: null,
      userId: e.recordedByUserId,
      name,
      at: iso(e.createdAt),
    };
  }
  if (isEvidencePlanRef(ref)) {
    return {
      key: `plan:${dayKey(e.createdAt)}`,
      kind: 'plan',
      label: `Evidence plan, ${day}`,
      href: null,
      at: iso(e.createdAt),
    };
  }
  if (lower.startsWith('bet_decision:')) {
    const name = decisionMaker(e);
    return {
      key: `decision:${ref.slice('bet_decision:'.length)}`,
      kind: 'decision',
      label: `${firstName(name) || 'The product owner'}'s decision, ${day}`,
      href: null,
      at: iso(e.createdAt),
    };
  }
  if (lower.startsWith('strategy_element:')) {
    const label = readable(e.sourceLabel) || 'Strategy';
    return {
      key: `strategy:${ref.slice('strategy_element:'.length)}`,
      kind: 'strategy',
      label: label.startsWith('Strategy') ? label : `Strategy · ${label}`,
      href: STRATEGY_HREF,
    };
  }
  if (lower.startsWith('strategy_answer:')) {
    return {
      key: `strategy_answer:${ref.slice('strategy_answer:'.length)}`,
      kind: 'strategy',
      label: "Strategy owner's decision",
      href: STRATEGY_HREF,
    };
  }
  if (lower.startsWith('analytics:')) {
    const a = parseAnalyticsRef(ref);
    return {
      key: `analytics:${a.metric}:${a.href ?? ''}:${a.days ?? ''}`,
      kind: 'analytics',
      label: `Analytics · ${a.metric}${a.days ? `, ${a.days} days` : ''}`,
      href: a.href,
    };
  }
  if (lower.startsWith('context:')) {
    // Chunk 10r: a Context Library item, opened in the admin Context Library by its code.
    const label = contextLabel(ref);
    const code = label ? label.split(' · ')[1] : '';
    return {
      key: `context:${code || ref}`,
      kind: 'finding',
      label: label ?? 'Context Library',
      href: code ? `${CONTEXT_LIBRARY_HREF}?chunk=${code}` : null,
    };
  }
  if (lower.startsWith('web:')) {
    const url = ref.slice(4).trim();
    let host = '';
    try {
      host = new URL(url).hostname.replace(/^www\./, '');
    } catch {
      host = '';
    }
    return {
      key: `web:${url}`,
      kind: 'web',
      label: `Web · ${readable(e.sourceLabel, 50) || host || 'a web page'}`,
      href: /^https?:\/\//.test(url) ? url : null,
    };
  }
  if (e.linkedIdeaId) {
    return {
      key: `linked:${e.linkedIdeaId}`,
      kind: 'linked_idea',
      label: `Linked idea · ${readable(e.sourceLabel, 50) || 'another idea'}`,
      href: null,
    };
  }
  const cls = lower.split(':')[0];
  const label = readable(e.sourceLabel, 60);
  if (CLASS_NAME[cls]) {
    return {
      key: `${cls}:${label}`,
      kind: 'finding',
      label: label ? `${CLASS_NAME[cls]} · ${label}` : CLASS_NAME[cls],
      href: null,
    };
  }
  // A link someone gave: the link itself is readable.
  const url = /^https?:\/\/\S+$/.test(ref) ? ref : null;
  return {
    key: `finding:${label || ref}`,
    kind: 'finding',
    label: label || url || 'Found by the Hub',
    href: url,
  };
}

/**
 * The source label a person reads: their own answer is "Your answer". Hub-fixes 12-10: the
 * owner's captured words read "Your words, <date>" for the owner and "<Name>'s words, <date>" for
 * anyone else; a version written before that stored them as an answer with nobody on it
 * ("Someone's answer"), so with the owner given that is read as the owner's words too.
 */
export function labelFor(
  s: DocSource,
  viewerId: number | null,
  owner?: SourceOwner | null,
): string {
  const ownerWords =
    s.kind === 'answer' &&
    (s.words || (s.userId == null && !s.name && !!owner));
  if (ownerWords) {
    const author = s.userId ?? owner?.userId ?? null;
    if (viewerId != null && author === viewerId)
      return `Your words, ${dayLabel(s.at)}`;
    const who = firstName(s.name ?? owner?.name) || 'The owner';
    return `${who}'s words, ${dayLabel(s.at)}`;
  }
  if (s.kind === 'answer' && viewerId != null && s.userId === viewerId) {
    return `Your answer, ${dayLabel(s.at)}`;
  }
  return s.label;
}

/** Who made a bet decision: its source label is "<Name>'s decision: …". */
function decisionMaker(e: DocEvidence): string | null {
  const m = /^(.+?)'s decision/.exec(String(e.sourceLabel ?? ''));
  if (m) return m[1].trim();
  const q = /\(accepted by ([^)]+)\)\s*$/.exec(String(e.quote ?? ''));
  return q ? q[1].trim() : null;
}

/** The reason an accepted bet decision quotes: "Outside the bets: <reason> (accepted by X)". */
export function decisionReason(quote: string | null | undefined): string {
  return String(quote ?? '')
    .replace(/^\s*outside the bets:\s*/i, '')
    .replace(/\s*\(accepted by [^)]+\)\s*$/i, '')
    .trim();
}

export const isBetDecision = (e: { sourceRef: string | null }) =>
  String(e.sourceRef ?? '')
    .toLowerCase()
    .startsWith('bet_decision:');

/**
 * A bet decision in plain words, from its type: the bet it serves when the reason names one of
 * the strategy's bets ("… accepted this as serving the 'NGOs bear running costs' bet, 9 Dec."),
 * otherwise "… accepted this as worth doing outside the strategy bets, 9 Dec."
 */
export function betDecisionText(d: BetDecisionLine): string {
  const who = firstName(d.name) || 'The product owner';
  const day = dayLabel(d.at);
  return d.bet
    ? `${who} accepted this as serving the “${d.bet}” bet, ${day}.`
    : `${who} accepted this as worth doing outside the strategy bets, ${day}.`;
}

/** The decision line's facts from its evidence, matching the reason to a bet when it names one. */
export function betDecisionOf(
  e: DocEvidence,
  statements: StrategyStatement[],
): BetDecisionLine {
  const bet = betNamedIn([decisionReason(e.quote)], statements);
  return {
    name: decisionMaker(e) ?? 'The product owner',
    bet: bet ? bet.statement.replace(/[.\s]+$/, '') : null,
    at: iso(e.createdAt) ?? '',
    sources: [sourceOf(e).key],
  };
}

/**
 * The writer may offer a bet's short name; it is kept only when every word of it is in the bet's
 * statement (so it can't say something the strategy doesn't).
 */
export function shortBetName(
  offered: unknown,
  statement: string,
): string | null {
  const s = typeof offered === 'string' ? offered.trim() : '';
  if (!s || s.length > 60 || hasRawId(s)) return null;
  const words = new Set(normalisedSentence(statement).split(' '));
  const mine = normalisedSentence(s).split(' ').filter(Boolean);
  if (mine.length < 2 || !mine.every((w) => words.has(w))) return null;
  return s.replace(/[.\s]+$/, '');
}

// ── The writer's input ─────────────────────────────────────────────────────────

/** One fact the writer may use, by id (`F1`…). */
export interface WriterFact {
  id: string;
  text: string;
  /** "Problem & evidence · Names the user group it affects", or the question it answered. */
  context: string[];
  sections: PrdDocSectionKey[];
  sources: string[];
  at: string;
  /** A correction: it replaces whatever earlier facts say where they disagree. */
  correction: boolean;
}

export interface WriterInput {
  title: string;
  /** The sections this pass writes. */
  write: PrdDocSectionKey[];
  facts: WriterFact[];
  sources: Record<string, DocSource>;
  decision: BetDecisionLine | null;
  /** The strategy bet the decision names, for its short name. */
  betStatement: string | null;
  evidenceToGather: string[];
  checks: number;
  pieces: number;
}

const CORRECTION =
  /^\s*(correction|correcting|to correct|actually|update)\b[:,\s]/i;

/** Whether `short` is only a piece of `long`: its words, in order, inside the longer one. */
export function isFragmentOf(short: string, long: string): boolean {
  const s = normalisedSentence(short);
  const l = normalisedSentence(long);
  if (!s || !l || s.length >= l.length) return false;
  return ` ${l} `.includes(` ${s} `);
}

const lockedNeeded = (pieces: DocPiece[]) =>
  pieces.filter(
    (p) =>
      p.needed === true &&
      p.state === 'locked' &&
      (INTERVIEW_AGENTS as readonly string[]).includes(p.pieceAgent),
  );

/**
 * Everything the writer gets, from the locked pieces only: each check's met, counting evidence
 * and the idea's answers to those pieces' questions. Deduplicated: the same answer used for
 * several checks is one fact (with every check it serves), and a quote that is only a piece of a
 * longer one is folded into it. Oldest first, so a later answer or a correction wins. Bet
 * decisions and evidence plans don't go to the writer: code renders them.
 */
export function writerInput(input: {
  title: string;
  pieces: DocPiece[];
  criteria: DocCriterion[];
  evidence: DocEvidence[];
  answers: DocAnswer[];
  statements: StrategyStatement[];
  write: PrdDocSectionKey[];
  /** Hub-fixes 12-10: the author of the idea's own words. */
  owner?: SourceOwner | null;
}): WriterInput {
  const locked = lockedNeeded(input.pieces).sort(
    (a, b) => a.piecePosition - b.piecePosition,
  );
  const sources: Record<string, DocSource> = {};
  type Candidate = Omit<WriterFact, 'id'>;
  const candidates: Candidate[] = [];
  let decision: BetDecisionLine | null = null;
  const plans: string[] = [];
  let checks = 0;

  for (const p of locked) {
    const piece = prdSectionLabel(p.pieceAgent, p.pieceName);
    const own = input.criteria.filter(
      (c) => c.criteriaSetId === p.criteriaSetId,
    );
    const met = input.evidence.filter(
      (e) =>
        e.ideaPieceId === p.id &&
        e.grade === 'met' &&
        e.counts &&
        !e.withdrawnAt &&
        !!e.quote?.trim(),
    );
    checks += new Set(met.map((e) => e.criterionKey)).size;
    for (const e of met) {
      const c = own.find((x) => x.key === e.criterionKey);
      if (isBetDecision(e)) {
        decision = betDecisionOf(e, input.statements);
        sources[decision.sources[0]] = sourceOf(e, input.owner);
        continue;
      }
      if (isEvidencePlanRef(e.sourceRef)) {
        const plan = e.quote!.replace(/\s+/g, ' ').trim();
        if (
          !plans.some((x) => normalisedSentence(x) === normalisedSentence(plan))
        )
          plans.push(plan);
        continue;
      }
      const src = sourceOf(e, input.owner);
      sources[src.key] = src;
      const section = PRD_SECTION_OF_CHECK[e.criterionKey];
      candidates.push({
        text: e.quote!.replace(/\s+/g, ' ').trim(),
        context: [`${piece} · ${c?.label ?? e.criterionKey}`],
        sections: section ? [section] : [],
        sources: [src.key],
        at: iso(e.createdAt) ?? '',
        correction: CORRECTION.test(e.quote!),
      });
    }
  }
  const lockedAgents = new Set(locked.map((p) => p.pieceAgent));
  for (const a of input.answers) {
    if (!a.answer?.trim() || !a.pieceAgent || !lockedAgents.has(a.pieceAgent))
      continue;
    const src: DocSource = {
      key: `answer:${a.userId ?? 'someone'}:${dayKey(a.at)}`,
      kind: 'answer',
      label: `${firstName(a.name) || 'Someone'}'s answer, ${dayLabel(a.at)}`,
      href: null,
      userId: a.userId,
      name: a.name,
      at: iso(a.at),
    };
    sources[src.key] ??= src;
    candidates.push({
      text: a.answer.replace(/\s+/g, ' ').trim(),
      context: [`Answer to: ${readable(a.text, 160)}`],
      sections: [],
      sources: [src.key],
      at: iso(a.at) ?? '',
      correction: CORRECTION.test(a.answer),
    });
  }

  // Oldest first; then fold repeats and fragments into the fact that says it all.
  candidates.sort(
    (a, b) => new Date(a.at).getTime() - new Date(b.at).getTime(),
  );
  const kept: Candidate[] = [];
  const merge = (into: Candidate, from: Candidate) => {
    for (const x of from.context)
      if (!into.context.includes(x)) into.context.push(x);
    for (const x of from.sections)
      if (!into.sections.includes(x)) into.sections.push(x);
    for (const x of from.sources)
      if (!into.sources.includes(x)) into.sources.push(x);
    into.correction = into.correction || from.correction;
  };
  for (const c of candidates) {
    const n = normalisedSentence(c.text);
    if (!n) continue;
    const same = kept.find(
      (k) => normalisedSentence(k.text) === n || isFragmentOf(c.text, k.text),
    );
    if (same) {
      merge(same, c);
      continue;
    }
    const longer = kept.findIndex((k) => isFragmentOf(k.text, c.text));
    if (longer >= 0) {
      const old = kept[longer];
      merge(c, old);
      kept.splice(longer, 1);
    }
    kept.push(c);
  }

  // Within the budget: long facts are cut, and past the total the oldest go first.
  let facts = kept.map((k) => ({
    ...k,
    text:
      k.text.length > PRD_WRITER_LIMITS.MAX_FACT_CHARS
        ? `${k.text.slice(0, PRD_WRITER_LIMITS.MAX_FACT_CHARS)}…`
        : k.text,
  }));
  while (
    facts.length > 1 &&
    facts.reduce((n, f) => n + f.text.length, 0) >
      PRD_WRITER_LIMITS.MAX_INPUT_CHARS
  ) {
    facts = facts.slice(1);
  }
  const betStatement = decision?.bet ?? null;
  return {
    title: input.title,
    write: input.write,
    facts: facts.map((f, i) => ({ id: `F${i + 1}`, ...f })),
    sources,
    decision,
    betStatement,
    evidenceToGather: plans,
    checks,
    pieces: locked.length,
  };
}

/** The facts as the prompt lists them, one per line, oldest first. */
export function factLines(input: WriterInput): string {
  if (!input.facts.length) return '(none yet)';
  return input.facts
    .map((f) => {
      const src = f.sources
        .map((k) => input.sources[k]?.label)
        .filter(Boolean)
        .join('; ');
      const tags = [
        f.correction ? 'CORRECTION' : null,
        f.sections.length ? `for: ${f.sections.join(', ')}` : null,
        f.context.join(' | '),
        src ? `source: ${src}` : null,
        dayLabel(f.at),
      ]
        .filter(Boolean)
        .join(' · ');
      return `${f.id} [${tags}] ${f.text}`;
    })
    .join('\n');
}

// ── Which pass, and which sections ─────────────────────────────────────────────

/** The locked pieces a version was written from: piece key → when it locked. */
export type PrdBasis = Record<string, string>;

export function basisOf(pieces: DocPiece[]): PrdBasis {
  const out: PrdBasis = {};
  for (const p of lockedNeeded(pieces)) out[p.pieceKey] = iso(p.lockedAt) ?? '';
  return out;
}

/**
 * The pieces that locked (or locked again after a reopen) since a version was written. A piece
 * that is open now changes nothing: the version stays the current PRD until it locks again.
 */
export function changedSince(
  pieces: DocPiece[],
  basis: PrdBasis | null,
): { piece: DocPiece; kind: 'locked' | 'relocked' }[] {
  return lockedNeeded(pieces)
    .filter((p) => !basis || basis[p.pieceKey] !== (iso(p.lockedAt) ?? ''))
    .map((p) => ({
      piece: p,
      kind: basis && p.pieceKey in basis ? 'relocked' : 'locked',
    }));
}

/** The sections a pass writes: the changed pieces' sections and Summary; all on a first write. */
export function sectionsToWrite(
  changed: { pieceAgent: string }[],
  first: boolean,
  locked: { pieceAgent: string }[],
): PrdDocSectionKey[] {
  const from = first ? locked : changed;
  const keys = new Set<PrdDocSectionKey>(['summary']);
  for (const p of from)
    for (const k of PRD_SECTIONS_BY_AGENT[p.pieceAgent] ?? []) keys.add(k);
  return PRD_DOC_SECTIONS.filter((k) => keys.has(k));
}

/** "3 · 10 Dec, all sections locked" in the Version menu. */
export function triggerLabel(input: {
  trigger: PrdTrigger;
  pieceLabels: string[];
  allLocked: boolean;
}): string {
  if (input.allLocked) return 'all sections locked';
  const what = input.pieceLabels.join(' and ') || 'A section';
  return input.trigger === 'relocked'
    ? `${what} locked again`
    : `${what} locked`;
}

/**
 * Each section's empty state, when nothing settled writes it: "Not settled yet. <Piece> is still
 * being asked." for a needed piece still open, or that the piece isn't part of this idea.
 */
export function sectionStates(pieces: DocPiece[]): {
  key: PrdDocSectionKey;
  heading: string;
  waitingOn: { label: string; added: boolean } | null;
}[] {
  const interviewed = pieces.filter((p) =>
    (INTERVIEW_AGENTS as readonly string[]).includes(p.pieceAgent),
  );
  return PRD_DOC_SECTIONS.map((key) => {
    const from = interviewed
      .filter((p) => (PRD_SECTIONS_BY_AGENT[p.pieceAgent] ?? []).includes(key))
      .sort((a, b) => a.piecePosition - b.piecePosition);
    const open = from.find((p) => p.needed === true && p.state !== 'locked');
    const anyNeeded = from.some((p) => p.needed === true);
    const notAdded = !anyNeeded ? from[0] : undefined;
    const p = open ?? notAdded;
    return {
      key,
      heading: PRD_DOC_HEADINGS[key],
      waitingOn: p
        ? { label: prdSectionLabel(p.pieceAgent, p.pieceName), added: !!open }
        : null,
    };
  });
}

// ── Checking what the writer returns ───────────────────────────────────────────

/** Every number written with digits ("1,200" and "1200" are the same number). */
export function numbersIn(text: string): string[] {
  return (String(text).match(/\d+(?:[.,]\d+)*/g) ?? [])
    .map((n) => n.replace(/,(?=\d{3}\b)/g, '').replace(/[.,]+$/, ''))
    .map((n) => n.replace(/^0+(?=\d)/, ''));
}

/** The numbers the writer may use: the ones in its inputs. */
export function allowedNumbers(input: WriterInput): Set<string> {
  const out = new Set<string>();
  const add = (s: string | null | undefined) => {
    for (const n of numbersIn(s ?? '')) out.add(n);
  };
  add(input.title);
  add(input.betStatement);
  for (const f of input.facts) add(f.text);
  return out;
}

/** Numbers in `text` that no input has. */
export function unknownNumbers(text: string, allowed: Set<string>): string[] {
  return [...new Set(numbersIn(text).filter((n) => !allowed.has(n)))];
}

const sentencesOf = (text: string): string[] =>
  text
    .replace(/\s+/g, ' ')
    .trim()
    // At a full stop and a space, but not after "e.g.", "i.e.", "vs." or "approx.".
    .split(/(?<!\b(?:e\.g|i\.e|vs|approx|etc)\.)(?<=[.!?]["”’)]?)\s+/)
    .filter(Boolean);

/** A whole sentence: it starts with a capital, a digit or a quote, and ends with a full stop. */
export const isWholeSentence = (s: string): boolean =>
  /^["“‘(]?[A-Z0-9$₹]/.test(s.trim()) &&
  /[.!?]["”’)]?$/.test(s.trim()) &&
  s.trim().split(/\s+/).length >= 3;

interface Checked {
  text: string | null;
  problems: string[];
}

/**
 * Keeps only what may be shown: each sentence must be whole, carry no id and use only numbers
 * that are in the inputs. What fails is dropped, and said, so the retry can be told.
 */
export function checkText(
  raw: unknown,
  allowed: Set<string>,
  where: string,
): Checked {
  if (typeof raw !== 'string' || !raw.trim())
    return { text: null, problems: [] };
  const problems: string[] = [];
  const kept: string[] = [];
  for (const s of sentencesOf(raw)) {
    if (hasRawId(s)) {
      problems.push(`${where}: an id or a reference was written into the text`);
      continue;
    }
    const unknown = unknownNumbers(s, allowed);
    if (unknown.length) {
      problems.push(`${where}: ${unknown.join(', ')} is not in the facts`);
      continue;
    }
    if (!isWholeSentence(s)) {
      problems.push(`${where}: "${s.slice(0, 60)}" is not a whole sentence`);
      continue;
    }
    kept.push(s);
  }
  let text = kept.join(' ');
  if (text.length > PRD_WRITER_LIMITS.MAX_TEXT_CHARS) {
    const cut = sentencesOf(text);
    text = '';
    for (const s of cut) {
      if (text && text.length + s.length + 1 > PRD_WRITER_LIMITS.MAX_TEXT_CHARS)
        break;
      text = text ? `${text} ${s}` : s;
    }
  }
  return { text: text || null, problems };
}

const factSources = (ids: unknown, input: WriterInput): string[] => {
  const list = Array.isArray(ids) ? ids : [];
  const out: string[] = [];
  for (const id of list) {
    const f = input.facts.find((x) => x.id === String(id).trim());
    for (const k of f?.sources ?? []) if (!out.includes(k)) out.push(k);
  }
  return out;
};

const asObj = (v: unknown): Record<string, unknown> =>
  v && typeof v === 'object' && !Array.isArray(v)
    ? (v as Record<string, unknown>)
    : {};

/**
 * A line about a claim a correction replaced ("The superseded claim that Tamil is supported…",
 * "the earlier claim that…", "was corrected"): the writer is told to drop those, and code drops any
 * that still come back in openQuestions (hub-fixes 12-10).
 */
export const SUPERSEDED =
  /\b(supersede[ds]?|superseding|earlier claim|previous claim|original claim|was corrected|has been corrected|correction (?:to|of) the|no longer (?:claimed|true|holds))\b/i;

/** The writer's answer, read and checked: content to keep, and what was dropped and why. */
export function readWriterOutput(
  raw: string,
  input: WriterInput,
): { content: PrdDocContent; betShortName: string | null; problems: string[] } {
  let parsed: Record<string, unknown>;
  try {
    const cleaned = raw
      .trim()
      .replace(/^```(?:json)?\s*/i, '')
      .replace(/\s*```$/, '');
    parsed = asObj(JSON.parse(cleaned));
  } catch {
    return {
      content: emptyContent(),
      betShortName: null,
      problems: ['the answer was not JSON'],
    };
  }
  const allowed = allowedNumbers(input);
  const problems: string[] = [];
  const item = (v: unknown, where: string): DocItem | null => {
    const o = asObj(v);
    const c = checkText(
      o.text ?? (typeof v === 'string' ? v : null),
      allowed,
      where,
    );
    problems.push(...c.problems);
    return c.text
      ? { text: c.text, sources: factSources(o.facts, input) }
      : null;
  };
  const list = (v: unknown, where: string): DocItem[] =>
    (Array.isArray(v) ? v : [])
      .slice(0, PRD_WRITER_LIMITS.MAX_LIST_ITEMS)
      .map((x, i) => item(x, `${where} ${i + 1}`))
      .filter((x): x is DocItem => !!x);
  const writes = new Set(input.write);
  const content = emptyContent();
  if (writes.has('summary')) content.summary = item(parsed.summary, 'summary');
  if (writes.has('problem')) {
    const p = asObj(parsed.problem);
    const out = {
      who: item(p.who, 'problem.who'),
      pain: item(p.pain, 'problem.pain'),
      whyNow: item(p.whyNow, 'problem.whyNow'),
    };
    content.problem = out.who || out.pain || out.whyNow ? out : null;
  }
  if (writes.has('goal')) {
    const g = asObj(parsed.goal);
    const out = {
      text: item(g.text, 'goal.text'),
      decision: null,
      wontDo: item(g.wontDo, 'goal.wontDo'),
    };
    content.goal = out.text || out.wontDo ? out : null;
  }
  if (writes.has('scope')) {
    const s = asObj(parsed.scope);
    const out = { in: list(s.in, 'scope.in'), out: list(s.out, 'scope.out') };
    content.scope = out.in.length || out.out.length ? out : null;
  }
  if (writes.has('userStory'))
    content.userStory = item(parsed.userStory, 'userStory');
  if (writes.has('acceptance')) {
    const a = list(parsed.acceptance, 'acceptance');
    content.acceptance = a.length ? a : null;
  }
  if (writes.has('success')) {
    const s = asObj(parsed.success);
    const target = item(s.target, 'success.target');
    const b = asObj(s.baseline);
    const bars = (Array.isArray(b.bars) ? b.bars : [])
      .slice(0, PRD_WRITER_LIMITS.MAX_BARS)
      .map((x) => asObj(x))
      .map((x) => ({
        label: readable(String(x.label ?? ''), 24),
        value: Number(x.value),
      }))
      .filter((x) => {
        if (!x.label || !Number.isFinite(x.value)) return false;
        if (unknownNumbers(String(x.value), allowed).length) {
          problems.push(`success.baseline: ${x.value} is not in the facts`);
          return false;
        }
        return true;
      });
    const label = readable(String(b.label ?? ''), 90);
    const labelOk = !unknownNumbers(label, allowed).length;
    if (!labelOk)
      problems.push('success.baseline.label: a number is not in the facts');
    const baseline =
      bars.length >= 2 && labelOk
        ? { label, bars, sources: factSources(b.facts, input) }
        : null;
    content.success = target || baseline ? { target, baseline } : null;
  }
  if (writes.has('evidence')) {
    const e = asObj(parsed.evidence);
    const header = checkText(e.header, allowed, 'evidence.header');
    problems.push(...header.problems);
    const items = list(e.items, 'evidence');
    content.evidence =
      items.length || header.text ? { header: header.text, items } : null;
  }
  if (writes.has('openQuestions')) {
    // Hub-fixes 12-10: a superseded claim is dropped, never listed as an open question.
    const q = list(parsed.openQuestions, 'openQuestions').filter((i) => {
      if (!SUPERSEDED.test(i.text)) return true;
      problems.push('openQuestions: a superseded claim was listed');
      return false;
    });
    content.openQuestions = q.length ? q : null;
  }
  const betShortName = input.betStatement
    ? shortBetName(parsed.betShortName, input.betStatement)
    : null;
  return { content, betShortName, problems };
}

/**
 * The new version's content: the sections this pass wrote, and the rest carried over from the
 * version before. The bet decision line is code's, from the decision itself.
 */
export function mergeContent(
  previous: PrdDocContent | null,
  written: PrdDocContent,
  write: PrdDocSectionKey[],
  decision: BetDecisionLine | null,
): PrdDocContent {
  const out: PrdDocContent = { ...(previous ?? emptyContent()) };
  for (const k of write) {
    (out as unknown as Record<string, unknown>)[k] = (
      written as unknown as Record<string, unknown>
    )[k];
  }
  if (decision) {
    out.goal = {
      text: out.goal?.text ?? null,
      wontDo: out.goal?.wontDo ?? null,
      decision,
    };
  } else if (out.goal && write.includes('goal')) {
    out.goal = { ...out.goal, decision: null };
  }
  return out;
}

/** The keys of every source a section cites. */
export function sectionSources(
  content: PrdDocContent,
  key: PrdDocSectionKey,
): string[] {
  const items: (DocItem | BetDecisionLine | null | undefined)[] = [];
  const s = content[key] as unknown;
  if (!s) return [];
  if (key === 'summary' || key === 'userStory') items.push(s as DocItem);
  else if (key === 'acceptance' || key === 'openQuestions')
    items.push(...(s as DocItem[]));
  else if (key === 'problem') {
    const p = s as NonNullable<PrdDocContent['problem']>;
    items.push(p.who, p.pain, p.whyNow);
  } else if (key === 'goal') {
    const g = s as NonNullable<PrdDocContent['goal']>;
    items.push(g.text, g.decision, g.wontDo);
  } else if (key === 'scope') {
    const g = s as NonNullable<PrdDocContent['scope']>;
    items.push(...g.in, ...g.out);
  } else if (key === 'success') {
    const g = s as NonNullable<PrdDocContent['success']>;
    items.push(g.target);
    if (g.baseline) items.push({ text: '', sources: g.baseline.sources });
  } else if (key === 'evidence') {
    items.push(...(s as NonNullable<PrdDocContent['evidence']>).items);
  }
  const out: string[] = [];
  for (const i of items)
    for (const k of i?.sources ?? []) if (!out.includes(k)) out.push(k);
  return out;
}

// ── Markdown: Copy for Claude Code and Download ────────────────────────────────

/**
 * One section's body as Markdown, without its heading or sources: what the export prints and
 * what Edit opens. A person's edit is its own Markdown.
 */
export function sectionMarkdown(
  body: PrdDocBody,
  key: PrdDocSectionKey,
  viewerId: number | null,
  owner?: SourceOwner | null,
): string {
  const edit = body.edits?.[key];
  if (edit) return edit.markdown.trim();
  return hubSectionLines(body, key, viewerId, owner).join('\n').trim();
}

function hubSectionLines(
  body: PrdDocBody,
  key: PrdDocSectionKey,
  viewerId: number | null,
  owner?: SourceOwner | null,
): string[] {
  const { content: c, sources, evidenceToGather } = body;
  const src = (keys: string[]) =>
    keys
      .map((k) => sources[k])
      .filter(Boolean)
      .map((s) => labelFor(s, viewerId, owner));
  const para = (i: DocItem | null | undefined) => (i ? [i.text, ''] : []);
  const gather = evidenceToGather.map((p) => `Evidence to gather: ${p}`);
  switch (key) {
    case 'summary':
      return para(c.summary);
    case 'problem':
      return c.problem
        ? [
            ...(c.problem.who
              ? [`**Who is affected.** ${c.problem.who.text}`, '']
              : []),
            ...(c.problem.pain
              ? [`**The pain.** ${c.problem.pain.text}`, '']
              : []),
            ...(c.problem.whyNow
              ? [`**Why it matters now.** ${c.problem.whyNow.text}`, '']
              : []),
          ]
        : [];
    case 'goal':
      return c.goal
        ? [
            ...para(c.goal.text),
            ...(c.goal.decision ? [betDecisionText(c.goal.decision), ''] : []),
            ...para(c.goal.wontDo),
          ]
        : [];
    case 'scope':
      return c.scope
        ? [
            ...(c.scope.in.length
              ? [
                  '**In scope**',
                  '',
                  ...c.scope.in.map((i) => `- ${i.text}`),
                  '',
                ]
              : []),
            ...(c.scope.out.length
              ? [
                  '**Out of scope**',
                  '',
                  ...c.scope.out.map((i) => `- ${i.text}`),
                  '',
                ]
              : []),
          ]
        : [];
    case 'userStory':
      return para(c.userStory);
    case 'acceptance':
      return c.acceptance?.length
        ? [...c.acceptance.map((i, n) => `${n + 1}. ${i.text}`), '']
        : [];
    case 'success':
      return c.success
        ? [
            ...(c.success.target ? [`> ${c.success.target.text}`, ''] : []),
            ...(c.success.baseline
              ? [
                  `${c.success.baseline.label}:`,
                  '',
                  ...c.success.baseline.bars.map(
                    (b) => `- ${b.label}: ${b.value}`,
                  ),
                  '',
                ]
              : []),
          ]
        : [];
    case 'evidence':
      return c.evidence || gather.length
        ? [
            ...(c.evidence?.header ? [c.evidence.header, ''] : []),
            ...(c.evidence?.items ?? []).map((i, n) => {
              const chip = src(i.sources)[0];
              return `${n + 1}. ${i.text}${chip ? ` (${chip})` : ''}`;
            }),
            ...gather.map((g) => `- ${g}`),
            '',
          ]
        : [];
    case 'openQuestions':
      return c.openQuestions?.length || gather.length
        ? [
            ...(c.openQuestions ?? []).map((i) => `- ${i.text}`),
            ...gather.map((g) => `- ${g}`),
            '',
          ]
        : [];
  }
  return [];
}

/**
 * The writer's newly written sections, merged onto the version before, with a person's edits
 * kept (12-10, "a person's edit wins"): a section someone edited keeps their text, and what the
 * writer wrote for it is set aside as a proposal they can review.
 */
export function guardEdits(
  previous: PrdDocBody | null,
  merged: PrdDocContent,
  written: PrdDocContent,
  write: PrdDocSectionKey[],
  at: string,
): Pick<PrdDocBody, 'content' | 'edits' | 'proposals'> {
  const edits = { ...(previous?.edits ?? {}) };
  const proposals = { ...(previous?.proposals ?? {}) };
  const content = { ...merged } as unknown as Record<string, unknown>;
  const before = (previous?.content ?? emptyContent()) as unknown as Record<
    string,
    unknown
  >;
  for (const k of write) {
    if (!edits[k]) continue;
    content[k] = before[k] ?? null;
    proposals[k] = {
      content: (written as unknown as Record<string, unknown>)[k] ?? null,
      sources: sectionSources(written, k),
      at,
    };
  }
  return {
    content: content as unknown as PrdDocContent,
    edits,
    proposals,
  };
}

/** A person's text for a section: shown from now on; any proposal for it is settled. */
export function withEdit(
  body: PrdDocBody,
  key: PrdDocSectionKey,
  edit: PrdSectionEdit,
): PrdDocBody {
  const proposals = { ...(body.proposals ?? {}) };
  delete proposals[key];
  return { ...body, edits: { ...(body.edits ?? {}), [key]: edit }, proposals };
}

/**
 * The person's choice on the Hub's new text for a section they edited: take it (the section is
 * the Hub's again, and later passes update it) or keep theirs (the proposal goes).
 */
export function withReview(
  body: PrdDocBody,
  key: PrdDocSectionKey,
  choice: 'hub' | 'mine',
): PrdDocBody | null {
  const proposal = body.proposals?.[key];
  if (!proposal) return null;
  const proposals = { ...(body.proposals ?? {}) };
  delete proposals[key];
  if (choice === 'mine') return { ...body, proposals };
  const edits = { ...(body.edits ?? {}) };
  delete edits[key];
  const content = {
    ...body.content,
    [key]: proposal.content,
  } as unknown as PrdDocContent;
  return { ...body, content, edits, proposals };
}

export function prdDocumentMarkdown(input: {
  code: string;
  title: string;
  version: number;
  writtenAt: Date | string;
  body: PrdDocBody;
  viewerId: number | null;
  owner?: SourceOwner | null;
}): string {
  const { content: c, sources } = input.body;
  const src = (keys: string[]) =>
    keys
      .map((k) => sources[k])
      .filter(Boolean)
      .map((s) => labelFor(s, input.viewerId, input.owner));
  const lines: string[] = [
    `# ${input.code} · ${input.title}`,
    '',
    `PRD, version ${input.version} (${dayLabel(input.writtenAt)}).`,
    '',
  ];
  for (const key of PRD_DOC_SECTIONS) {
    const edit = input.body.edits?.[key];
    const body = edit
      ? [edit.markdown.trim(), '']
      : hubSectionLines(input.body, key, input.viewerId, input.owner);
    if (!body.length || !body.join('').trim()) continue;
    lines.push(`## ${PRD_DOC_HEADINGS[key]}`, '', ...body);
    if (edit)
      lines.push(
        `_Edited by ${edit.name ?? 'a person'}, ${dayLabel(edit.at)}._`,
        '',
      );
    const s = src(sectionSources(c, key));
    if (s.length) lines.push(`Sources: ${s.join('; ')}`, '');
  }
  lines.push(
    `Written from ${input.body.checks} checks across ${input.body.pieces} sections.`,
  );
  return `${lines.join('\n').trimEnd()}\n`;
}

// ── The check-by-check view ("How it was decided") ─────────────────────────────

/**
 * What the check view shows for one piece of evidence: a readable source (label and link), and
 * for a bet decision its plain line instead of "Outside the bets: …".
 */
export function checkViewEvidence(
  e: DocEvidence,
  statements: StrategyStatement[],
): {
  text: string | null;
  source: { label: string; href: string | null } | null;
} {
  if (isBetDecision(e)) {
    const line = betDecisionOf(e, statements);
    return { text: betDecisionText(line), source: null };
  }
  const isPerson = e.kind === 'answer' && !isEvidencePlanRef(e.sourceRef);
  const s = sourceOf(e);
  return {
    text: e.quote,
    // A person's answer is credited beside it already ("by … · date").
    source: isPerson ? null : { label: s.label, href: s.href },
  };
}
