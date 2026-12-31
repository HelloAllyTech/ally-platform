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
import {
  AGENT_WRITTEN_LABEL,
  agentWrittenState,
} from '../pieces/agent-written.rules';
import {
  ANSWER_FIRST,
  isResearchChip,
  ONE_TAP,
} from '../interview/answer-first.rules';
import {
  HUB_CATALOG_TOOL,
  INTERVIEW_AGENTS,
} from '../interview/interview.constants';
import {
  betNamedIn,
  type StrategyStatement,
} from '../interview/interview.rules';
import {
  contextLabel,
  isEvidencePlanRef,
} from '../old-roadmap/old-roadmap.rules';
import { HUB_AGENT_EDIT_USER_ID } from '../generator/generator.constants';
import { HUB_TIME_ZONE, hubDayLabel } from '../hub-day';
import {
  backsResearch,
  CLAIMS_RESEARCH,
  honestEvidence,
  isTechnical,
  plainSource,
} from './prd-evidence.rules';
import {
  normalisedSentence,
  prdSectionLabel,
} from '../opportunities/opportunities.rules';
import {
  PRD_ALL_SECTIONS,
  PRD_DOC_HEADINGS,
  PRD_DOC_SECTIONS,
  PRD_DOC_SECTIONS_V2,
  PRD_SECTION_OF_CHECK,
  PRD_SECTIONS_BY_AGENT,
  PRD_V2_ONLY_SECTIONS,
  PRD_WRITER_LIMITS,
  PRD_BUILD_PLAN_LIMITS,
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
  | 'finding'
  /** 12-22: a part the interview's agent wrote itself. */
  | 'agent';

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
  /** 12-23: the file or pull request behind a plain label, for whoever builds it. */
  technical?: string | null;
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
  // Chunk 10t: absent on versions written before it.
  /** Who is affected and the situation they are in. */
  users?: { who: DocItem | null; context: DocItem | null } | null;
  /**
   * What the platform already does in this area: what research found (`text`, `items`) and, set
   * by code from the research trail, what it searched (`searched`). Never "nothing exists".
   */
  existing?: {
    text: DocItem | null;
    items: DocItem[];
    searched: string[];
  } | null;
  /** Each requirement with its own acceptance criteria. */
  requirements?: PrdRequirement[] | null;
  /** What the plan takes as true without a checkable source, and how it would be checked. */
  assumptions?: PrdAssumption[] | null;
  // 12-15: the build half, drafted by the build planner (absent on versions before it).
  /** The settings, toggles, roles and permissions it needs. */
  configuration?: DocItem[] | null;
  /** What must exist or be done first. */
  dependsOn?: DocItem[] | null;
  /** Options considered and dropped, and why this approach. */
  alternatives?: DocItem[] | null;
  /** Who and how many it reaches. */
  reach?: DocItem | null;
}

/** Chunk 10t: one requirement, with the acceptance criteria that belong to it. */
export interface PrdRequirement {
  title: string | null;
  text: DocItem | null;
  acceptance: DocItem[];
}

/** Chunk 10t: one assumption: what is taken as true, and how it would be checked. */
export interface PrdAssumption {
  text: DocItem;
  check: DocItem | null;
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
  users: null,
  existing: null,
  requirements: null,
  assumptions: null,
  configuration: null,
  dependsOn: null,
  alternatives: null,
  reach: null,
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
  /**
   * Chunk 10t: 2 once a pass on the new writer answer wrote this version (or one before it):
   * the document then reads in the new section order. Absent on older versions, which render as
   * they always did.
   */
  layout?: 2;
  /**
   * 12-15: sections the build planner drafted rather than the writer joined from settled facts.
   * Shown as proposed by the Hub until a person edits them (an edit wins, as everywhere).
   */
  proposed?: PrdDocSectionKey[];
  /**
   * 12-24: sections of an accepted Hub agent draft with fewer than 2 people or sources behind
   * them: written all the same, and marked until a person edits them.
   */
  needsEvidence?: PrdDocSectionKey[];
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
  /**
   * Revamp R9: an edit the Hub suggested in an Opportunity's chat, as the section's Markdown (like
   * a person's edit). Taking it makes it the section's edit, credited to who told the Hub; `content`
   * is then the section as it stood, so keeping the current text changes nothing.
   */
  markdown?: string;
  from?: 'chat';
  /** Who told the Hub what changed, and the chat turn it came from. */
  by?: { userId: number; name: string | null } | null;
  turnId?: string;
  /** "Also affects Scope: …", the Hub's one line on another section it touches (not applied). */
  note?: string | null;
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
  recordedByCheck?: string | null;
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
  /** Chunk 10q, read by 10t: how it was answered (option, confirm, own_words, mixed). */
  answerVia?: string | null;
  /** The card's source chips ("Analytics", "Your idea"…). */
  cardSources?: string[] | null;
  /** The card's proposed answers, with each one's source chips. */
  options?: { label: string; sources?: string[] }[] | null;
}

/** Chunk 10t: one research finding, from an interview run on the idea. */
export interface DocFinding {
  criterionKey: string;
  text: string;
  sourceLabel: string;
  sourceRef: string | null;
  confidence?: number;
  ideaPieceId?: string;
  /** When its run started. */
  at: Date | string;
}

/** Chunk 10t: one line of a run's research trail (`researchSteps`, written by code). */
export interface DocStep {
  tool: string;
  status: string;
  label: string;
  detail: string | null;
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

/** Chunk 10r: a Context Library item (`context:<CODE>`), opened in the admin Context Library by its code. */
export function contextSource(ref: string): DocSource {
  const label = contextLabel(ref);
  const code = label ? label.split(' · ')[1] : '';
  return {
    key: `context:${code || ref}`,
    kind: 'finding',
    label: label ?? 'Context Library',
    href: code ? `${CONTEXT_LIBRARY_HREF}?chunk=${code}` : null,
  };
}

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
  // 12-22: before anything else, so what the agent wrote never reads as the owner's words.
  if (agentWrittenState(e)) {
    return {
      key: `agent:${dayKey(e.createdAt)}`,
      kind: 'agent',
      label: `${AGENT_WRITTEN_LABEL}, ${day}`,
      href: null,
      at: iso(e.createdAt),
    };
  }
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
  if (lower.startsWith('context:')) return contextSource(ref);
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
      label: `Outside Ally · ${readable(e.sourceLabel, 50) || host || 'a web page'}`,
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
  const plain = plainSource(label || url || 'Found by the Hub');
  return {
    key: `finding:${label || ref}`,
    kind: 'finding',
    label: plain.label,
    href: url,
    ...(plain.technical ? { technical: plain.technical } : {}),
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
  // A version written before 12-23 stored the file or pull request as its label.
  return s.kind === 'finding' ? plainSource(s.label).label : s.label;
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
  /**
   * Chunk 10t: taken as true without a checkable source: an answer given with one tap on a card
   * no research backed (`unsourced`), or research that was not sure (`unsure`). Only these can
   * back an assumption. Absent on a fact that has a source.
   */
  assumed?: 'unsourced' | 'unsure' | null;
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
  /**
   * Chunk 10t: what research searched for what already exists, one plain line per source
   * ("Searched the code: 3 files"), from the runs' research trail. Code's words, never a model's.
   */
  searched?: string[];
}

// ── Chunk 10t: what already exists, and what is taken as true ──────────────────

/**
 * The research tools that look at what Ally already has: the code, the catalogue of capabilities
 * and repo maps, the wiki, the Product Manual and the catalog of roles and org types.
 */
export const EXISTING_TOOLS: readonly string[] = [
  'code_knowledge',
  'search_code',
  'wiki_search',
  'manual_search',
  'manual_read',
  HUB_CATALOG_TOOL,
];

/** Refs that are about people's needs, the strategy or a person, not what the product does. */
const NOT_EXISTING_REF =
  /^(?:analytics|web|interviews|bugs|roadmap|context|strategy_element|strategy_answer|strategy|bet_decision|evidence_plan|answer|research|linked|old-roadmap):/i;

/**
 * Whether a finding is about what the product already does: one from the code, the catalogue,
 * the wiki (their refs carry no class) or the Product Manual (`manual:`). Analytics, interviews,
 * bug reports, the old Roadmap, the web, the Context Library and the strategy are not.
 */
export function isExistingFinding(f: {
  sourceRef: string | null;
  sourceLabel: string;
}): boolean {
  const ref = String(f.sourceRef ?? '').trim();
  if (/^manual:/i.test(ref)) return true;
  if (NOT_EXISTING_REF.test(ref)) return false;
  // A web link, or a bare id (a strategy statement's), is not a place in the product.
  if (/^https?:\/\//i.test(ref)) return false;
  if (new RegExp(`^${UUID.source}$`, 'i').test(ref)) return false;
  return !!String(f.sourceLabel ?? '').trim();
}

/**
 * What research searched for what already exists: each finished (or unreachable) lookup of
 * `EXISTING_TOOLS` as its trail line says it, newest first, once each.
 */
export function searchedLines(steps: DocStep[]): string[] {
  const out: string[] = [];
  for (const s of steps) {
    if (!EXISTING_TOOLS.includes(s.tool)) continue;
    if (s.status !== 'done' && s.status !== 'failed') continue;
    const line =
      s.status === 'done' && s.detail?.trim()
        ? `${s.label}: ${s.detail.trim()}`
        : s.label;
    if (!line.trim() || out.includes(line)) continue;
    out.push(line);
    if (out.length >= PRD_WRITER_LIMITS.MAX_SEARCHED_LINES) break;
  }
  return out;
}

/**
 * An answer taken as true without a checkable source: given with one tap (a proposed option or a
 * confirm) on a card whose chips name no research source. An answer in a person's own words is
 * their decision, not an assumption.
 */
export function answerAssumed(a: DocAnswer): boolean {
  if (!a.answerVia || !(ONE_TAP as readonly string[]).includes(a.answerVia))
    return false;
  const picked = (a.options ?? []).filter(
    (o) => !!o?.label?.trim() && a.answer.includes(o.label.trim()),
  );
  const chips = [
    ...(a.cardSources ?? []),
    ...picked.flatMap((o) => o.sources ?? []),
  ];
  return !chips.some((c) => typeof c === 'string' && isResearchChip(c));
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

const lockedNeeded = (pieces: DocPiece[], includeOpen = false) =>
  pieces.filter(
    (p) =>
      p.needed === true &&
      (includeOpen || p.state === 'locked') &&
      (INTERVIEW_AGENTS as readonly string[]).includes(p.pieceAgent),
  );

/**
 * 12-15 (HP11): while an idea is still being interviewed (no Opportunity yet, a needed piece
 * open), the PRD is a draft written from every needed piece's evidence so far, so each
 * answer can update it. True when some needed interviewed piece is still open.
 */
export function isDraftPhase(pieces: DocPiece[]): boolean {
  const needed = lockedNeeded(pieces, true);
  return needed.length > 0 && needed.some((p) => p.state !== 'locked');
}

/**
 * HP11, "the draft PRD is written from research at once": on an open piece the draft also uses
 * what research found only partly (`partly_met`), so the first draft shows before any answer.
 * A locked piece, and the final PRD, use met evidence only.
 */
const draftMaterial = (e: DocEvidence, pieceOpen: boolean) =>
  (e.grade === 'met' ||
    // A question the agent left open, or a conflict it marked, is no fact.
    (pieceOpen && e.grade === 'partly_met' && !agentWrittenState(e))) &&
  e.counts &&
  !e.withdrawnAt &&
  !!e.quote?.trim();

/**
 * The draft's basis: a locked piece by when it locked, an open one by how much met, counting
 * evidence it holds and the newest of it, so a new answer or a correction writes again.
 */
export function draftBasisOf(
  pieces: DocPiece[],
  evidence: DocEvidence[],
): PrdBasis {
  const out: PrdBasis = {};
  for (const p of lockedNeeded(pieces, true)) {
    if (p.state === 'locked') {
      out[p.pieceKey] = iso(p.lockedAt) ?? '';
      continue;
    }
    const met = evidence.filter(
      (e) => e.ideaPieceId === p.id && draftMaterial(e, true),
    );
    const newest = met
      .map((e) => iso(e.createdAt) ?? '')
      .sort()
      .pop();
    out[p.pieceKey] = `draft:${met.length}:${newest ?? ''}`;
  }
  return out;
}

/** A draft basis with nothing met yet on any piece: no draft to write. */
export const draftHasMaterial = (basis: PrdBasis) =>
  Object.values(basis).some((v) => !v.startsWith('draft:0:'));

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
  /**
   * Chunk 10t: the idea's research (findings and the trail of lookups), for What already exists
   * and Assumptions. Absent: neither has research to go on.
   */
  research?: { findings: DocFinding[]; steps: DocStep[] } | null;
  /** 12-15 (HP11): a draft pass, from open pieces' met and partly met evidence too. */
  includeOpen?: boolean;
  /** 12-24: an accepted Hub agent draft's own answers and what they cite. */
  accepted?: {
    facts: Omit<WriterFact, 'id'>[];
    sources: Record<string, DocSource>;
  } | null;
}): WriterInput {
  const locked = lockedNeeded(input.pieces, !!input.includeOpen).sort(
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
        draftMaterial(e, !!input.includeOpen && p.state !== 'locked'),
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
  if (input.accepted) {
    Object.assign(sources, input.accepted.sources);
    candidates.push(...input.accepted.facts);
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
      ...(answerAssumed(a) ? { assumed: 'unsourced' as const } : {}),
    });
  }

  // Chunk 10t: what research found the product already does, on the locked pieces that write
  // What already exists (the Opportunity case and the PRD), the newest kept.
  const existingPieces = new Map(
    locked
      .filter((p) =>
        (PRD_SECTIONS_BY_AGENT[p.pieceAgent] ?? []).includes('existing'),
      )
      .map((p) => [p.id, p]),
  );
  const existing = (input.research?.findings ?? [])
    .filter(
      (f) =>
        !!f?.text?.trim() &&
        (f.ideaPieceId
          ? existingPieces.has(f.ideaPieceId)
          : [...existingPieces.values()].some(
              (p) => p.pieceAgent === 'idea',
            )) &&
        isExistingFinding(f),
    )
    .sort((a, b) => new Date(b.at).getTime() - new Date(a.at).getTime())
    .slice(0, PRD_WRITER_LIMITS.MAX_EXISTING_FINDINGS);
  for (const f of existing) {
    const src = sourceOf(
      {
        id: '',
        ideaPieceId: f.ideaPieceId ?? '',
        criterionKey: f.criterionKey,
        kind: 'source',
        grade: 'met',
        quote: f.text,
        sourceRef: f.sourceRef,
        sourceLabel: f.sourceLabel,
        linkedIdeaId: null,
        recordedBy: 'judge',
        recordedByUserId: null,
        recordedByName: null,
        counts: true,
        withdrawnAt: null,
        createdAt: f.at,
      },
      input.owner,
    );
    sources[src.key] ??= src;
    const conf =
      typeof f.confidence === 'number'
        ? f.confidence
        : ANSWER_FIRST.LEGACY_CONFIDENCE;
    candidates.push({
      text: f.text.replace(/\s+/g, ' ').trim(),
      context: ['What research found the product already has'],
      sections: ['existing'],
      sources: [src.key],
      at: iso(f.at) ?? '',
      correction: false,
      ...(conf < ANSWER_FIRST.SETTLE_CONFIDENCE
        ? { assumed: 'unsure' as const }
        : {}),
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
    into.assumed = into.assumed ?? from.assumed ?? null;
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
    searched: searchedLines(input.research?.steps ?? []),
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
        f.assumed === 'unsourced'
          ? 'TAKEN AS TRUE: no checkable source'
          : f.assumed === 'unsure'
            ? 'TAKEN AS TRUE: research was not sure'
            : null,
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
  return PRD_ALL_SECTIONS.filter((k) => keys.has(k));
}

/**
 * The sections a version shows, in reading order (chunk 10t). A version in the new layout reads
 * Summary, Problem, Users and context, What already exists, Goal, Scope, User story,
 * Requirements, Assumptions, How we'll know, Evidence, Open questions; an idea-wide Acceptance
 * criteria list shows there only while it holds one. Every other version keeps its old sections.
 */
export function docSectionsOf(
  body: Pick<PrdDocBody, 'layout' | 'content' | 'edits'> | null | undefined,
): readonly PrdDocSectionKey[] {
  if (body?.layout !== 2) return PRD_DOC_SECTIONS;
  return PRD_DOC_SECTIONS_V2.filter((k) => {
    if (k === 'acceptance')
      return !!body.content?.acceptance?.length || !!body.edits?.acceptance;
    // 12-15: the build planner's own sections show once drafted (or edited); older versions and
    // a pass with nothing to draft read as before.
    if (BUILD_ONLY.includes(k)) {
      const v = (
        body.content as unknown as Record<string, unknown> | undefined
      )?.[k];
      return (Array.isArray(v) ? v.length > 0 : !!v) || !!body.edits?.[k];
    }
    return true;
  });
}

/** The sections only the build planner writes (requirements are the writer's too). */
const BUILD_ONLY: readonly PrdDocSectionKey[] = [
  'configuration',
  'dependsOn',
  'alternatives',
  'reach',
];

/** 12-24: the line under a section too few people or sources back. */
export const NEEDS_EVIDENCE_LINE =
  'Needs evidence: fewer than 2 people or sources back this so far.';

/** 12-15: the line under a section the build planner drafted (Markdown and the page). */
export const PROPOSED_LINE =
  'Proposed by the Hub from the PRD and what research found. Check it before building.';

/** "3 · 10 Dec, all sections locked" in the Version menu. */
export function triggerLabel(input: {
  trigger: PrdTrigger;
  pieceLabels: string[];
  allLocked: boolean;
}): string {
  if (input.allLocked) return 'all sections agreed';
  const what = input.pieceLabels.join(' and ') || 'A section';
  return input.trigger === 'relocked'
    ? `${what} agreed again`
    : `${what} agreed`;
}

/**
 * Each section's empty state, when nothing settled writes it: "Not settled yet. <Piece> is still
 * being asked." for a needed piece still open, or that the piece isn't part of this idea.
 */
export function sectionStates(
  pieces: DocPiece[],
  keys: readonly PrdDocSectionKey[] = PRD_DOC_SECTIONS,
): {
  key: PrdDocSectionKey;
  heading: string;
  waitingOn: { label: string; added: boolean } | null;
}[] {
  const interviewed = pieces.filter((p) =>
    (INTERVIEW_AGENTS as readonly string[]).includes(p.pieceAgent),
  );
  return keys.map((key) => {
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

/**
 * A claim that nothing exists (chunk 10t). Builder once specified a feature that had shipped,
 * because finding nothing read as proof nothing was there: What already exists says what was
 * searched instead, so code drops such a sentence there.
 */
export const NOTHING_EXISTS =
  /\b(?:does not|doesn't|do not|don't|did not|didn't)\s+(?:yet\s+|currently\s+)?exist\b|\b(?:nothing|none)\b[^.]{0,60}?\b(?:exists|is built|has been built|is there|was there|was found)\b|\bno\b[^.,;]{0,50}?\b(?:exists|is built|has been built|is available)\b|\bno\s+(?:existing\s+)?(?:feature|screen|capability|functionality|support|code|page)\b[^.]*\b(?:today|currently|yet)\b|\bnot\s+(?:yet\s+)?(?:built|supported|implemented)\b/i;

/** A short label (a requirement's title): no id, no unknown number, not too long. */
function checkLabel(
  raw: unknown,
  allowed: Set<string>,
  where: string,
  problems: string[],
): string | null {
  if (typeof raw !== 'string') return null;
  const t = raw
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[.:;,\s]+$/, '');
  if (!t) return null;
  if (hasRawId(t)) {
    problems.push(`${where}: an id or a reference was written into the title`);
    return null;
  }
  const unknown = unknownNumbers(t, allowed);
  if (unknown.length) {
    problems.push(`${where}: ${unknown.join(', ')} is not in the facts`);
    return null;
  }
  if (t.length > PRD_WRITER_LIMITS.MAX_TITLE_CHARS) {
    problems.push(`${where}: the title is longer than a short label`);
    return null;
  }
  return t;
}

/** The writer's answer, read and checked: content to keep, and what was dropped and why. */
export function readWriterOutput(
  raw: string,
  input: WriterInput,
): {
  content: PrdDocContent;
  betShortName: string | null;
  problems: string[];
  /** Chunk 10t: 2 when the answer is in the new shape (any of the sections only it has). */
  layout: 2 | null;
} {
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
      layout: null,
    };
  }
  // Chunk 10t: the new prompt answers with the new sections; the old one never names them.
  const layout = PRD_V2_ONLY_SECTIONS.some((k) =>
    Object.prototype.hasOwnProperty.call(parsed, k),
  )
    ? 2
    : null;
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
    if (!c.text) return null;
    const sources = factSources(o.facts, input);
    // 12-23: "data shows" needs data behind it, and a file path is not for a reader.
    const backed = backsResearch(sources.map((k) => input.sources[k]));
    const text = sentencesOf(c.text)
      .filter((s) => {
        if (isTechnical(s)) {
          problems.push(
            `${where}: names a file or a pull request; say in plain words what Ally does`,
          );
          return false;
        }
        if (!backed && CLAIMS_RESEARCH.test(s)) {
          // The evidence section puts the person's own words in its place: nothing to retry.
          if (!where.startsWith('evidence'))
            problems.push(
              `${where}: says research or data shows it, but cites none; say who said it`,
            );
          return false;
        }
        return true;
      })
      .join(' ');
    return text ? { text, sources } : null;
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
    // Read one by one: an item code drops must not shift the facts the next one cites. A claim
    // of research over a person's words comes back as their words, quoted.
    const read = (Array.isArray(e.items) ? e.items : [])
      .slice(0, PRD_WRITER_LIMITS.MAX_LIST_ITEMS)
      .map((v, i) => {
        const ids = asObj(v).facts;
        return {
          item: item(v, `evidence ${i + 1}`) ?? {
            text: '',
            sources: factSources(ids, input),
          },
          ids: (Array.isArray(ids) ? ids : []).map((x) => String(x).trim()),
        };
      });
    const honest = honestEvidence({
      header: header.text,
      items: read.map((r) => r.item),
      sources: input.sources,
      factsOf: (n) => input.facts.filter((f) => read[n].ids.includes(f.id)),
    });
    content.evidence = input.facts.length ? honest : null;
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

  // ── Chunk 10t: the new sections, read only from an answer in the new shape ──
  if (layout === 2) {
    const ids = (v: unknown): string[] => {
      const o = asObj(v);
      return (Array.isArray(o.facts) ? o.facts : []).map((x) =>
        String(x).trim(),
      );
    };
    if (writes.has('users')) {
      const u = asObj(parsed.users);
      const out = {
        who: item(u.who, 'users.who'),
        context: item(u.context, 'users.context'),
      };
      content.users = out.who || out.context ? out : null;
    }
    if (writes.has('existing')) {
      const e = asObj(parsed.existing);
      // "Nothing exists" is never said: the section says what was searched instead.
      const plain = (v: unknown, where: string): unknown => {
        const o = asObj(v);
        const text = typeof v === 'string' ? v : o.text;
        if (typeof text !== 'string') return v;
        const kept = sentencesOf(text).filter((s) => {
          if (!NOTHING_EXISTS.test(s)) return true;
          problems.push(
            `${where}: says nothing exists; say what was found, or leave it out`,
          );
          return false;
        });
        return { ...o, text: kept.join(' ') };
      };
      const items = (Array.isArray(e.items) ? e.items : []).map((x, i) =>
        plain(x, `existing ${i + 1}`),
      );
      // Always there in the new layout: what research searched is code's, even when it found
      // nothing to say.
      content.existing = {
        text: item(plain(e.text, 'existing.text'), 'existing.text'),
        items: list(items, 'existing'),
        searched: [...(input.searched ?? [])],
      };
    }
    if (writes.has('requirements')) {
      const reqs: PrdRequirement[] = [];
      const raw = Array.isArray(parsed.requirements) ? parsed.requirements : [];
      for (const [i, r] of raw
        .slice(0, PRD_WRITER_LIMITS.MAX_REQUIREMENTS)
        .entries()) {
        const o = asObj(r);
        const where = `requirements ${i + 1}`;
        const title = checkLabel(o.title, allowed, `${where}.title`, problems);
        const text = item(o.text, where);
        const acceptance = list(
          (Array.isArray(o.acceptance) ? o.acceptance : []).slice(
            0,
            PRD_WRITER_LIMITS.MAX_CRITERIA_PER_REQUIREMENT,
          ),
          `${where}.acceptance`,
        );
        if (title || text || acceptance.length)
          reqs.push({ title, text, acceptance });
      }
      content.requirements = reqs.length ? reqs : null;
      // Each criterion sits under its requirement: no idea-wide list beside them.
      if (reqs.length) content.acceptance = null;
    }
    if (writes.has('assumptions')) {
      const assumed = new Set(
        input.facts.filter((f) => !!f.assumed).map((f) => f.id),
      );
      const out: PrdAssumption[] = [];
      const raw = Array.isArray(parsed.assumptions) ? parsed.assumptions : [];
      for (const [i, a] of raw
        .slice(0, PRD_WRITER_LIMITS.MAX_LIST_ITEMS)
        .entries()) {
        const o = asObj(a);
        const where = `assumptions ${i + 1}`;
        // Only what is taken as true without a checkable source is an assumption.
        if (!ids(o.text).some((id) => assumed.has(id))) {
          problems.push(
            `${where}: cites no fact marked TAKEN AS TRUE; a fact with a source is not an assumption`,
          );
          continue;
        }
        const text = item(o.text, where);
        if (!text) continue;
        out.push({ text, check: item(o.check, `${where}.check`) });
      }
      content.assumptions = out.length ? out : null;
    }
  }
  const betShortName = input.betStatement
    ? shortBetName(parsed.betShortName, input.betStatement)
    : null;
  return { content, betShortName, problems, layout };
}

/**
 * The new version's content: the sections this pass wrote, and the rest carried over from the
 * version before. The bet decision line is code's, from the decision itself.
 */
/**
 * 12-15: the build planner's answer, read and checked like the writer's (whole sentences, no id,
 * no number outside the facts). Requirements only when `withRequirements` (the writer wrote
 * none). Returns the sections it wrote, for the version's `sectionsWritten` and `proposed`.
 */
export function readBuildPlan(
  raw: string,
  input: WriterInput,
  withRequirements: boolean,
): {
  content: Partial<PrdDocContent>;
  wrote: PrdDocSectionKey[];
  problems: string[];
} {
  let parsed: Record<string, unknown>;
  try {
    parsed = asObj(
      JSON.parse(
        raw
          .trim()
          .replace(/^```(?:json)?\s*/i, '')
          .replace(/\s*```$/, ''),
      ),
    );
  } catch {
    return { content: {}, wrote: [], problems: ['the answer was not JSON'] };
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
  const list = (v: unknown, where: string, max: number): DocItem[] =>
    (Array.isArray(v) ? v : [])
      .slice(0, max)
      .map((x, i) => item(x, `${where} ${i + 1}`))
      .filter((x): x is DocItem => !!x);
  const L = PRD_BUILD_PLAN_LIMITS;
  const content: Partial<PrdDocContent> = {};
  const wrote: PrdDocSectionKey[] = [];
  if (withRequirements) {
    const reqs: PrdRequirement[] = [];
    const raws = Array.isArray(parsed.requirements) ? parsed.requirements : [];
    for (const [i, r] of raws.slice(0, L.MAX_REQUIREMENTS).entries()) {
      const o = asObj(r);
      const where = `requirements ${i + 1}`;
      const title = checkLabel(o.title, allowed, `${where}.title`, problems);
      const text = item(o.text, where);
      const acceptance = list(
        o.acceptance,
        `${where}.acceptance`,
        L.MAX_CRITERIA_PER_REQUIREMENT,
      );
      if (title || text || acceptance.length)
        reqs.push({ title, text, acceptance });
    }
    if (reqs.length) {
      content.requirements = reqs;
      wrote.push('requirements');
    }
  }
  for (const k of ['configuration', 'dependsOn', 'alternatives'] as const) {
    const items = list(parsed[k], k, L.MAX_ITEMS);
    if (items.length) {
      content[k] = items;
      wrote.push(k);
    }
  }
  const reach = item(parsed.reach, 'reach');
  if (reach) {
    content.reach = reach;
    wrote.push('reach');
  }
  return { content, wrote, problems };
}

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

/**
 * 12-22: what the interview's agent left open or marked as going against the strategy, listed
 * first under Open questions, by code: the writer can't drop or soften it.
 */
export function withAgentOpen(
  content: PrdDocContent,
  evidence: DocEvidence[],
  sources: Record<string, DocSource>,
): PrdDocContent {
  const rows = evidence.filter((e) => {
    const state = agentWrittenState(e);
    return (
      !e.withdrawnAt && (state === 'open' || state === 'conflict') && !!e.quote
    );
  });
  if (!rows.length) return content;
  const items = rows.map((e): DocItem => {
    const src = sourceOf(e);
    sources[src.key] ??= src;
    const text = e.quote!.replace(/\s+/g, ' ').trim();
    return {
      text:
        agentWrittenState(e) === 'conflict'
          ? `Goes against the strategy: ${text}`
          : text,
      sources: [src.key],
    };
  });
  const said = new Set(items.map((i) => normalisedSentence(i.text)));
  return {
    ...content,
    openQuestions: [
      ...items,
      ...(content.openQuestions ?? []).filter(
        (i) => !said.has(normalisedSentence(i.text)),
      ),
    ],
  };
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
  } else if (key === 'users') {
    const u = s as NonNullable<PrdDocContent['users']>;
    items.push(u.who, u.context);
  } else if (key === 'existing') {
    const e = s as NonNullable<PrdDocContent['existing']>;
    items.push(e.text, ...(e.items ?? []));
  } else if (key === 'requirements') {
    for (const r of s as PrdRequirement[])
      items.push(r.text, ...(r.acceptance ?? []));
  } else if (key === 'assumptions') {
    for (const a of s as PrdAssumption[]) items.push(a.text, a.check);
  } else if (
    key === 'configuration' ||
    key === 'dependsOn' ||
    key === 'alternatives'
  ) {
    items.push(...(s as DocItem[]));
  } else if (key === 'reach') {
    items.push(s as DocItem);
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
    case 'users':
      return c.users
        ? [
            ...(c.users.who
              ? [`**Who is affected.** ${c.users.who.text}`, '']
              : []),
            ...(c.users.context
              ? [`**Their situation.** ${c.users.context.text}`, '']
              : []),
          ]
        : [];
    case 'existing':
      return c.existing ? existingLines(c.existing) : [];
    case 'requirements':
      return c.requirements?.length
        ? c.requirements.flatMap((r, n) => [
            `**${n + 1}. ${r.title ?? `Requirement ${n + 1}`}**`,
            '',
            ...para(r.text),
            ...(r.acceptance.length
              ? [
                  'Acceptance criteria:',
                  '',
                  ...r.acceptance.map((a) => `- ${a.text}`),
                  '',
                ]
              : []),
          ])
        : [];
    case 'assumptions':
      return c.assumptions?.length
        ? [
            ...c.assumptions.map(
              (a) =>
                `- ${a.text.text}${a.check ? ` How to check: ${a.check.text}` : ''}`,
            ),
            '',
          ]
        : [];
    case 'configuration':
    case 'dependsOn':
    case 'alternatives': {
      const items = c[key];
      return items?.length ? [...items.map((i) => `- ${i.text}`), ''] : [];
    }
    case 'reach':
      return para(c.reach);
  }
  return [];
}

/** Markdown words for What already exists (chunk 10t). */
export const EXISTING_WORDS = {
  searched: 'What the Hub searched',
  foundNothing:
    'Research found nothing about this in the places below. That is not proof nothing is there: check before building.',
  notSearched:
    'The Hub has not searched the code, the wiki, the catalogue or the Product Manual for this yet.',
} as const;

/** What already exists, as Markdown: what was found, then what was searched. */
function existingLines(e: NonNullable<PrdDocContent['existing']>): string[] {
  const found = !!e.text || !!e.items?.length;
  const searched = e.searched ?? [];
  return [
    ...(e.text ? [e.text.text, ''] : []),
    ...(e.items?.length ? [...e.items.map((i) => `- ${i.text}`), ''] : []),
    ...(!found
      ? [
          searched.length
            ? EXISTING_WORDS.foundNothing
            : EXISTING_WORDS.notSearched,
          '',
        ]
      : []),
    ...(searched.length
      ? [
          `**${EXISTING_WORDS.searched}**`,
          '',
          ...searched.map((s) => `- ${s}`),
          '',
        ]
      : []),
  ];
}

/** A section holding the Hub agent's draft text, which no person wrote or edited. */
export const isAgentText = (e: PrdSectionEdit | null | undefined): boolean =>
  !!e && e.userId === HUB_AGENT_EDIT_USER_ID;

/** Whether a section's content says anything (a section can be there with only empty parts). */
const hasText = (v: unknown): boolean => {
  if (typeof v === 'string') return !!v.trim();
  if (Array.isArray(v)) return v.some(hasText);
  if (!v || typeof v !== 'object') return false;
  return Object.entries(v).some(([k, x]) => k !== 'sources' && hasText(x));
};

/** The sections shown as needing evidence: a person's edit settles a section, the agent's doesn't. */
export const needsEvidenceOf = (
  body: Pick<PrdDocBody, 'needsEvidence' | 'edits'>,
): PrdDocSectionKey[] =>
  (body.needsEvidence ?? []).filter(
    (k) => !body.edits?.[k] || isAgentText(body.edits[k]),
  );

/** The edits still standing once `written` replaces the Hub agent's own text. */
export function standingEdits(
  edits: PrdDocBody['edits'],
  written: PrdDocContent,
): PrdDocBody['edits'] {
  return Object.fromEntries(
    Object.entries(edits ?? {}).filter(
      ([k, e]) =>
        !isAgentText(e) ||
        !hasText((written as unknown as Record<string, unknown>)[k]),
    ),
  );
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
    // 12-24: the Hub agent's draft text is the Hub's own, not a person's: the writer replaces
    // it, and it stays only where the writer had nothing to say.
    if (isAgentText(edits[k])) {
      if (hasText((written as unknown as Record<string, unknown>)[k])) {
        delete edits[k];
        delete proposals[k];
      }
      continue;
    }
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
  // Revamp R9: a suggestion from the chat becomes the section's edit, as a person's would.
  if (proposal.markdown)
    return {
      ...body,
      edits: {
        ...(body.edits ?? {}),
        [key]: {
          markdown: proposal.markdown,
          userId: proposal.by?.userId ?? 0,
          name: proposal.by?.name ?? null,
          at: new Date().toISOString(),
        },
      },
      proposals,
    };
  const edits = { ...(body.edits ?? {}) };
  delete edits[key];
  const content = {
    ...body.content,
    [key]: proposal.content,
  } as unknown as PrdDocContent;
  return { ...body, content, edits, proposals };
}

/** 12-23: the files and pull requests the shown sections were written from, once each. */
export function technicalSources(body: PrdDocBody): string[] {
  const out: string[] = [];
  for (const key of docSectionsOf(body))
    for (const k of sectionSources(body.content, key)) {
      const s = body.sources[k];
      const t = s?.technical ?? (s ? plainSource(s.label).technical : null);
      if (t && !out.includes(t)) out.push(t);
    }
  return out;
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
  for (const key of docSectionsOf(input.body)) {
    const edit = input.body.edits?.[key];
    const body = edit
      ? [edit.markdown.trim(), '']
      : hubSectionLines(input.body, key, input.viewerId, input.owner);
    if (!body.length || !body.join('').trim()) continue;
    lines.push(`## ${PRD_DOC_HEADINGS[key]}`, '', ...body);
    if (!edit && input.body.proposed?.includes(key))
      lines.push(`_${PROPOSED_LINE}_`, '');
    if (needsEvidenceOf(input.body).includes(key))
      lines.push(`_${NEEDS_EVIDENCE_LINE}_`, '');
    if (edit)
      lines.push(
        `_Edited by ${edit.name ?? 'a person'}, ${dayLabel(edit.at)}._`,
        '',
      );
    const s = src(sectionSources(c, key));
    if (s.length) lines.push(`Sources: ${[...new Set(s)].join('; ')}`, '');
  }
  const technical = technicalSources(input.body);
  if (technical.length)
    lines.push(
      '## For whoever builds it',
      '',
      'Files and pull requests research read for this:',
      '',
      ...technical.map((t) => `- ${t}`),
      '',
    );
  if (input.body.checks)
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
  const isPerson =
    e.kind === 'answer' &&
    !isEvidencePlanRef(e.sourceRef) &&
    !agentWrittenState(e);
  const s = sourceOf(e);
  return {
    text: e.quote,
    // A person's answer is credited beside it already ("by … · date").
    source: isPerson ? null : { label: s.label, href: s.href },
  };
}
