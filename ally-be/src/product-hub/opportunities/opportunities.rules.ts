import { needsLeader, type HubStage } from './opportunity-stage.rules';
import type {
  ProductHubDecisionRole,
  ProductHubHolderKind,
} from '../constants/product-hub.constants';
import type { IdeaState } from '../capture/capture.constants';
import { addWorkingDays } from '../needs-you/needs-you.rules';
import type {
  CriterionVerdict,
  IdeaPieceState,
} from '../pieces/pieces.constants';
import type { EvidenceSettlement } from '../pieces/pieces.rules';
import {
  OPPORTUNITY_LIMITS,
  type FeedStatus,
  type OpportunityStatus,
} from './opportunities.constants';

/**
 * Pure rules for chunk 08 (rule 3: decided in code, tested). Nothing here reads the database or
 * calls a model.
 */

// ── Generating, in code ─────────────────────────────────────────────────────────

export interface PieceFacts {
  needed: boolean | null;
  state: IdeaPieceState;
  /** The piece's Settings agent (chunk 05's row). Absent: counted, as before. */
  pieceAgent?: string;
  /** The type's requirement for the piece. Absent: counted, as before. */
  requirement?: string;
}

/**
 * Every piece the idea needs is locked: at least one needed piece, none whose need is still
 * unknown (a `required_if_ui` piece nobody answered), and every needed one locked.
 *
 * `interviewed`: the Settings agents that interview a piece today. When given, a piece whose agent
 * isn't among them (Design doc, Engineering doc until chunk 11) is left out: nothing can lock it,
 * so it must not hold the Opportunity back. Without it, every piece counts (chunk 08's rule).
 *
 * A piece the type marks `optional` never counts. It is needed only when a person added it
 * ("Add requirements"), and an added section neither holds an idea back from becoming an
 * Opportunity nor moves an Opportunity back while its interview runs.
 */
export function opportunityReady(
  pieces: PieceFacts[],
  interviewed?: readonly string[],
): boolean {
  const counted = (
    interviewed
      ? pieces.filter(
          (p) =>
            p.pieceAgent === undefined || interviewed.includes(p.pieceAgent),
        )
      : pieces
  ).filter((p) => p.requirement !== 'optional');
  if (counted.some((p) => p.needed === null)) return false;
  const needed = counted.filter((p) => p.needed === true);
  return needed.length > 0 && needed.every((p) => p.state === 'locked');
}

export type OpportunityMove = 'generate' | 'return' | 'move_back' | null;

/**
 * What a write to an idea's pieces does to its Opportunity:
 * - an idea In interview whose needed pieces all lock becomes one (`generate`, or `return` when it
 *   was one before, keeping its code);
 * - an Opportunity whose needed pieces no longer all lock (a person reopened one, or a newer
 *   criteria version asks for more) goes back In interview (`move_back`), as Settings' reopen
 *   rule lets a person do;
 * - anything else (Not started, Closed) is left alone.
 */
export function opportunityMove(input: {
  ideaState: IdeaState;
  ready: boolean;
  hasOpportunity: boolean;
}): OpportunityMove {
  if (input.ideaState === 'in_interview' && input.ready) {
    return input.hasOpportunity ? 'return' : 'generate';
  }
  if (input.ideaState === 'opportunity' && !input.ready) return 'move_back';
  return null;
}

/** The feed's status for a row. */
export function feedStatus(row: {
  status: OpportunityStatus;
  leaderUserId: number | null;
  /** Chunk 10d: Released, Not pursuing and Archived never ask for a leader. */
  stage?: HubStage;
}): FeedStatus {
  if (row.status === 'revisiting') return 'revisiting';
  if (row.leaderUserId) return 'led';
  return row.stage && !needsLeader(row.stage, false)
    ? 'settled'
    : 'needs_leader';
}

// ── Choosing a leader ───────────────────────────────────────────────────────────

export interface HolderFacts {
  kind: ProductHubHolderKind;
  role: ProductHubDecisionRole | null;
  userId: number | null;
}

export type DeciderReason = 'idea_owner' | 'product_owner' | 'person';

export interface LeaderDecider {
  /** Who decides now (null when Settings names nobody who can be found, e.g. no product owner). */
  userId: number | null;
  reason: DeciderReason;
  /** The backup, and from when they may decide too (null when there is none). */
  backupUserId: number | null;
  backupFrom: Date | null;
}

const resolve = (
  holder: HolderFacts | null,
  ctx: { ideaOwnerUserId: number; productOwnerUserId: number | null },
): { userId: number | null; reason: DeciderReason } | null => {
  if (!holder) return null;
  if (holder.kind === 'person') {
    return { userId: holder.userId ?? null, reason: 'person' };
  }
  if (holder.role === 'product_owner') {
    return { userId: ctx.productOwnerUserId, reason: 'product_owner' };
  }
  // `assign_leader` may only name the idea owner or the product owner (Settings checks it).
  return { userId: ctx.ideaOwnerUserId, reason: 'idea_owner' };
};

/**
 * Who chooses an Opportunity's leader. The holder is Settings' `assign_leader` decision as
 * `effectiveHolder()` returns it: while "Product owner picks leaders" (`ownerAssignsLeaders`) is
 * on, that is the product owner, whatever the row says; while it is off, the row's holder (the
 * idea owner by default). The backup may decide too once Settings' reminder delay (working days)
 * has passed since the Opportunity was generated without a leader.
 */
export function leaderDecider(input: {
  holder: HolderFacts;
  backup: HolderFacts | null;
  ideaOwnerUserId: number;
  productOwnerUserId: number | null;
  since: Date;
  backupAfterWorkingDays: number;
}): LeaderDecider {
  const ctx = {
    ideaOwnerUserId: input.ideaOwnerUserId,
    productOwnerUserId: input.productOwnerUserId,
  };
  const main = resolve(input.holder, ctx)!;
  const backup = resolve(input.backup, ctx);
  const backupUserId =
    backup?.userId && backup.userId !== main.userId ? backup.userId : null;
  return {
    userId: main.userId,
    reason: main.reason,
    backupUserId,
    backupFrom: backupUserId
      ? addWorkingDays(input.since, Math.max(1, input.backupAfterWorkingDays))
      : null,
  };
}

/** Whether this person may choose (or change) the leader now. */
export function mayChooseLeader(
  userId: number,
  decider: LeaderDecider,
  now: Date,
): boolean {
  if (decider.userId === userId) return true;
  return (
    decider.backupUserId === userId &&
    !!decider.backupFrom &&
    now.getTime() >= decider.backupFrom.getTime()
  );
}

// ── The case, its evidence and who shaped it ─────────────────────────────────────

export interface CaseCriterion {
  key: string;
  label: string;
  required: boolean;
  position: number;
}

export interface CaseEvidence {
  criterionKey: string;
  kind: 'answer' | 'source';
  grade: 'met' | 'partly_met' | 'missing';
  quote: string | null;
  counts: boolean;
  withdrawn: boolean;
  createdAt: Date;
}

const sentence = (text: string): string => {
  const t = text.replace(/\s+/g, ' ').trim();
  if (!t) return '';
  const first = t[0].toUpperCase() + t.slice(1);
  return /[.!?…]$/.test(first) ? first : `${first}.`;
};

/** One answer in an Opportunity's Decision log. */
export interface LoggedAnswer {
  userId: number | null;
  name: string | null;
  question: string;
  answer: string;
  piece: string | null;
  at: Date;
}

/**
 * The Decision log (audit #7): every answer the case rests on, from the interview's answered
 * questions and from answers recorded as evidence on a check (the rows "Thanks to" and the PRD
 * credit), newest first. An answer that came both ways (the judge quoting an answered question)
 * is listed once: same person, and one text holds the other.
 */
export function decisionLog(
  questions: LoggedAnswer[],
  evidence: LoggedAnswer[],
): LoggedAnswer[] {
  const kept = [...questions];
  for (const e of evidence) {
    const words = normalisedSentence(e.answer);
    if (!words) continue;
    const twice = kept.some((k) => {
      if ((k.userId ?? null) !== (e.userId ?? null)) return false;
      const other = normalisedSentence(k.answer);
      return other.includes(words) || words.includes(other);
    });
    if (!twice) kept.push(e);
  }
  return kept.sort(
    (a, b) => new Date(b.at).getTime() - new Date(a.at).getTime(),
  );
}

/** A sentence's words for comparison: case, punctuation and spacing don't matter. */
export const normalisedSentence = (text: string): string =>
  text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();

/** A quote split into its sentences (at `.`, `!`, `?` or `…` followed by a space). */
const sentencesOf = (text: string): string[] =>
  text
    .replace(/\s+/g, ' ')
    .trim()
    .split(/(?<=[.!?…])\s+/)
    .map(sentence)
    .filter(Boolean);

/**
 * Whether a sentence repeats one already kept: the same words once normalised, or (for a sentence
 * of four words or more) the same words inside a longer kept sentence, or the reverse.
 */
export function repeatsKept(kept: string[], candidate: string): boolean {
  const c = normalisedSentence(candidate);
  if (!c) return true;
  return kept.some((k) => {
    if (k === c) return true;
    const [short, long] = k.length < c.length ? [k, c] : [c, k];
    return short.split(' ').length >= 4 && ` ${long} `.includes(` ${short} `);
  });
}

/**
 * The case paragraph, assembled in code from the locked Opportunity case: for each required check
 * in Settings' order, the words of the first met evidence that counts (people's answers before
 * sources, rule 6). Each quote's sentences are kept in order, and a sentence that repeats or
 * nearly repeats one already kept (case and punctuation aside) is dropped, keeping the first. Cut
 * at a sentence once it passes `CASE_MAX`. Empty when nothing qualifies (the page then says the
 * case has no words yet).
 */
export function caseParagraph(
  criteria: CaseCriterion[],
  evidence: CaseEvidence[],
): string {
  const ordered = [...criteria]
    .filter((c) => c.required)
    .sort((a, b) => a.position - b.position || a.key.localeCompare(b.key));
  const kept: string[] = [];
  const out: string[] = [];
  let length = 0;
  for (const c of ordered) {
    const pick = evidence
      .filter(
        (e) =>
          e.criterionKey === c.key &&
          !e.withdrawn &&
          e.counts &&
          e.grade === 'met' &&
          !!e.quote?.trim(),
      )
      .sort(
        (a, b) =>
          Number(a.kind !== 'answer') - Number(b.kind !== 'answer') ||
          new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime(),
      )[0];
    if (!pick) continue;
    for (const s of sentencesOf(pick.quote!)) {
      if (repeatsKept(kept, s)) continue;
      if (length > 0 && length + s.length + 1 > OPPORTUNITY_LIMITS.CASE_MAX)
        return withoutBareLeads(out).join(' ');
      kept.push(normalisedSentence(s));
      out.push(s);
      length += s.length + 1;
    }
  }
  return withoutBareLeads(out).join(' ');
}

/** A sentence this short is a bare fragment ("Trainers."), not a sentence of the case. */
const BARE_LEAD_MAX_WORDS = 3;

/**
 * Drops a bare fragment whose words the next sentence already says: a short "who" answer such as
 * "Trainers." before "Trainers can't export quiz scores…" reads as a stutter. The longer sentence
 * keeps the meaning, so the fragment adds nothing.
 */
function withoutBareLeads(sentences: string[]): string[] {
  return sentences.filter((s, i) => {
    const next = sentences[i + 1];
    if (!next) return true;
    const short = normalisedSentence(s);
    if (!short || short.split(' ').length > BARE_LEAD_MAX_WORDS) return true;
    return !` ${normalisedSentence(next)} `.includes(` ${short} `);
  });
}

export interface EvidenceNumber {
  key: 'sources' | 'similar_ideas' | 'people_raised';
  value: number;
  label: string;
}

/**
 * The three evidence numbers, counted in code from Hub rows:
 * - sources behind the case (distinct, active, met sources on any of its checks);
 * - similar ideas linked to it as evidence;
 * - people who raised it on their own (the idea's owner and the owners of linked ideas).
 */
export function evidenceNumbers(input: {
  sourceRefs: string[];
  linkedIdeaOwners: number[];
  ideaOwnerUserId: number;
}): EvidenceNumber[] {
  const sources = new Set(
    input.sourceRefs.map((s) => s.trim().toLowerCase().replace(/\s+/g, ' ')),
  );
  sources.delete('');
  const raised = new Set([input.ideaOwnerUserId, ...input.linkedIdeaOwners]);
  const n = (v: number, one: string, many: string) => (v === 1 ? one : many);
  return [
    {
      key: 'sources',
      value: sources.size,
      label: n(
        sources.size,
        'source behind the case',
        'sources behind the case',
      ),
    },
    {
      key: 'similar_ideas',
      value: input.linkedIdeaOwners.length,
      label: n(
        input.linkedIdeaOwners.length,
        'similar idea linked',
        'similar ideas linked',
      ),
    },
    {
      key: 'people_raised',
      value: raised.size,
      label: n(raised.size, 'person raised it', 'people raised it'),
    },
  ];
}

export interface Shaping {
  /** The idea's owner first ("raised it"), then everyone else who answered, by name. */
  people: { userId: number; name: string | null; raisedIt: boolean }[];
  answers: number;
  /** Whole days from the idea's first message to its case locking; null until the case locks. */
  days: number | null;
}

/**
 * "Shaped by … · N answers · N days from first message to locked case", from Hub rows: the
 * answered question cards (whoever answered) and the answers people recorded as evidence.
 */
export function shaping(input: {
  ideaOwnerUserId: number;
  firstMessageAt: Date;
  caseLockedAt: Date | null;
  answers: { userId: number | null }[];
  names: Map<number, string | null>;
}): Shaping {
  const others: number[] = [];
  for (const a of input.answers) {
    if (
      a.userId != null &&
      a.userId !== input.ideaOwnerUserId &&
      !others.includes(a.userId)
    ) {
      others.push(a.userId);
    }
  }
  others.sort((a, b) =>
    (input.names.get(a) ?? '').localeCompare(input.names.get(b) ?? ''),
  );
  return {
    people: [
      {
        userId: input.ideaOwnerUserId,
        name: input.names.get(input.ideaOwnerUserId) ?? null,
        raisedIt: true,
      },
      ...others.map((userId) => ({
        userId,
        name: input.names.get(userId) ?? null,
        raisedIt: false,
      })),
    ],
    answers: input.answers.length,
    days: input.caseLockedAt
      ? Math.max(
          0,
          Math.round(
            (new Date(input.caseLockedAt).getTime() -
              new Date(input.firstMessageAt).getTime()) /
              86_400_000,
          ),
        )
      : null,
  };
}

// ── Documents ───────────────────────────────────────────────────────────────────

export interface DocEvidence {
  kind: 'answer' | 'source';
  grade: 'met' | 'partly_met' | 'missing';
  text: string | null;
  sourceLabel: string | null;
  sourceRef: string | null;
  /** Chunk 10p: the source as people read it (label and link); null for a person's answer. */
  source?: { label: string; href: string | null } | null;
  by: string | null;
  at: Date;
  counts: boolean;
}

export interface DocSection {
  key: string;
  label: string;
  check: string;
  required: boolean;
  verdict: CriterionVerdict;
  /**
   * A met `two_sources` check: "Backed by: …" or, when a plan settled it, "Evidence to gather:
   * <the experiment>" (owner, 12-09). Null otherwise.
   */
  settledBy?: EvidenceSettlement | null;
  evidence: DocEvidence[];
}

/** The line that says how a `two_sources` check was settled; a plan never reads as evidence. */
export function settledLine(
  s: EvidenceSettlement | null | undefined,
): string | null {
  if (!s) return null;
  if (s.by === 'plan') {
    return `Evidence to gather: ${s.plan.replace(/\s+/g, ' ').trim()}`;
  }
  return s.sources.length ? `Backed by: ${s.sources.join('; ')}` : null;
}

export interface HubDocument {
  code: string;
  title: string;
  pieceKey: string;
  pieceName: string;
  state: IdeaPieceState;
  lockedAt: Date | null;
  criteriaVersion: number;
  met: number;
  total: number;
  sections: DocSection[];
}

const day = (d: Date): string => new Date(d).toISOString().slice(0, 10);

/** One document's checks and evidence as Markdown, under `###` headings (shared by both exports). */
function sectionLines(doc: HubDocument, heading: string): string[] {
  const lines: string[] = [];
  for (const s of doc.sections) {
    lines.push(`${heading} ${s.label}${s.required ? '' : ' (optional)'}`, '');
    lines.push(`_Check: ${s.check}_ · ${verdictWord(s.verdict)}`, '');
    const settled = settledLine(s.settledBy);
    if (settled) lines.push(`**${settled}**`, '');
    const shown = s.evidence.filter((e) => e.counts && e.grade !== 'missing');
    if (!shown.length) lines.push('Nothing recorded yet.', '');
    for (const e of shown) {
      const source =
        e.source !== undefined
          ? (e.source?.label ?? '')
          : [e.sourceLabel, e.sourceRef].filter(Boolean).join(', ');
      const who = [e.by, day(e.at)].filter(Boolean).join(', ');
      const body = e.text ? e.text.replace(/\s+/g, ' ').trim() : source;
      const tail = [e.kind === 'source' && e.text ? source : null, who]
        .filter(Boolean)
        .join(' · ');
      lines.push(`- ${body}${tail ? ` (${tail})` : ''}`);
    }
    if (shown.length) lines.push('');
  }
  return lines;
}

const stateLine = (doc: HubDocument): string =>
  doc.state === 'locked' && doc.lockedAt
    ? `Locked ${day(doc.lockedAt)} · ${doc.met} of ${doc.total} checks met · criteria version ${doc.criteriaVersion}`
    : `Open · ${doc.met} of ${doc.total} checks met · criteria version ${doc.criteriaVersion}`;

/** Markdown for download and Claude Code. Every line is Hub content assembled in code. */
export function documentMarkdown(doc: HubDocument): string {
  const lines: string[] = [
    `# ${doc.code} · ${doc.title}`,
    '',
    `## ${doc.pieceName}`,
    '',
    stateLine(doc),
    '',
    ...sectionLines(doc, '###'),
  ];
  return `${lines.join('\n').trimEnd()}\n`;
}

// ── The PRD ─────────────────────────────────────────────────────────────────────

/** The one document the interview pieces make. */
export const PRD_TITLE = 'PRD';

/**
 * Each interviewed agent's piece is one section of the PRD, by the name people read everywhere in
 * the Hub (Settings keeps the piece names). A piece of an agent added later and missing here
 * shows under its piece name.
 */
export const PRD_SECTION_LABELS: Readonly<Record<string, string>> = {
  idea: 'Problem & evidence',
  strategy: 'Strategy fit',
  prd: 'Requirements & scope',
};

export const prdSectionLabel = (agent: string, pieceName: string): string =>
  PRD_SECTION_LABELS[agent] ?? pieceName;

/** "Add requirements": the section's name as a verb's object. */
export const addSectionLabel = (label: string): string =>
  `Add ${label.charAt(0).toLowerCase()}${label.slice(1)}`;

/**
 * Whether a section may be added: an interviewed piece the type marks optional that nobody has
 * added yet, on an idea under way (In interview or an Opportunity).
 */
export function sectionAddable(input: {
  agent: string;
  requirement: string;
  needed: boolean | null;
  ideaState: string;
  interviewed: readonly string[];
}): boolean {
  return (
    input.interviewed.includes(input.agent) &&
    input.requirement === 'optional' &&
    input.needed !== true &&
    (input.ideaState === 'in_interview' || input.ideaState === 'opportunity')
  );
}

/**
 * Who may add a section: the idea's owner, its Opportunity's leader and the product owner
 * (Settings). The server decides; the page only hides the button.
 */
export function mayAddSection(
  userId: number,
  who: {
    ownerUserId: number;
    leaderUserId: number | null;
    productOwnerUserId: number | null;
  },
): boolean {
  return (
    userId === Number(who.ownerUserId) ||
    (who.leaderUserId != null && userId === Number(who.leaderUserId)) ||
    (who.productOwnerUserId != null &&
      userId === Number(who.productOwnerUserId))
  );
}

export interface PrdDocument {
  code: string;
  title: string;
  /** One per needed interviewed piece, in Settings' order, each under its section name. */
  sections: (HubDocument & { label: string })[];
}

/** The whole PRD as Markdown, each section under its heading, for download and Claude Code. */
export function prdMarkdown(prd: PrdDocument): string {
  const lines: string[] = [
    `# ${prd.code} · ${prd.title}`,
    '',
    `## ${PRD_TITLE}`,
    '',
  ];
  if (!prd.sections.length) lines.push('Nothing written yet.', '');
  for (const doc of prd.sections) {
    lines.push(`### ${doc.label}`, '', stateLine(doc), '');
    lines.push(...sectionLines(doc, '####'));
  }
  return `${lines.join('\n').trimEnd()}\n`;
}

const verdictWord = (v: CriterionVerdict): string =>
  v === 'met' ? 'Met' : v === 'partly_met' ? 'Partly met' : 'Missing';

/** A safe file name for a downloaded document: `OPP-0142-engineering-doc.md`. */
export function documentFileName(code: string, pieceName: string): string {
  const slug = pieceName
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return `${code}-${slug || 'document'}.md`;
}
