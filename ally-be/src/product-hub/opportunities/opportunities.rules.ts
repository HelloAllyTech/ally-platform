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
}

/**
 * Every piece the idea needs is locked: at least one needed piece, none whose need is still
 * unknown (a `required_if_ui` piece nobody answered), and every needed one locked.
 *
 * `interviewed`: the Settings agents that interview a piece today. When given, a piece whose agent
 * isn't among them (Design doc, Engineering doc until chunk 11) is left out: nothing can lock it,
 * so it must not hold the Opportunity back. Without it, every piece counts (chunk 08's rule).
 */
export function opportunityReady(
  pieces: PieceFacts[],
  interviewed?: readonly string[],
): boolean {
  const counted = interviewed
    ? pieces.filter(
        (p) => p.pieceAgent === undefined || interviewed.includes(p.pieceAgent),
      )
    : pieces;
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
}): FeedStatus {
  if (row.status === 'revisiting') return 'revisiting';
  return row.leaderUserId ? 'led' : 'needs_leader';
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

/**
 * The case paragraph, assembled in code from the locked Opportunity case: for each required check
 * in Settings' order, the words of the first met evidence that counts (people's answers before
 * sources, rule 6), one sentence each, without repeats. Cut at a sentence once it passes
 * `CASE_MAX`. Empty when nothing qualifies (the page then says the case has no words yet).
 */
export function caseParagraph(
  criteria: CaseCriterion[],
  evidence: CaseEvidence[],
): string {
  const ordered = [...criteria]
    .filter((c) => c.required)
    .sort((a, b) => a.position - b.position || a.key.localeCompare(b.key));
  const seen = new Set<string>();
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
    const s = sentence(pick.quote!);
    const key = s.toLowerCase();
    if (!s || seen.has(key)) continue;
    if (length > 0 && length + s.length + 1 > OPPORTUNITY_LIMITS.CASE_MAX)
      break;
    seen.add(key);
    out.push(s);
    length += s.length + 1;
  }
  return out.join(' ');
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
  evidence: DocEvidence[];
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

/** Markdown for download and Claude Code. Every line is Hub content assembled in code. */
export function documentMarkdown(doc: HubDocument): string {
  const lines: string[] = [
    `# ${doc.code} · ${doc.title}`,
    '',
    `## ${doc.pieceName}`,
    '',
    doc.state === 'locked' && doc.lockedAt
      ? `Locked ${day(doc.lockedAt)} · ${doc.met} of ${doc.total} checks met · criteria version ${doc.criteriaVersion}`
      : `Open · ${doc.met} of ${doc.total} checks met · criteria version ${doc.criteriaVersion}`,
    '',
  ];
  for (const s of doc.sections) {
    lines.push(`### ${s.label}${s.required ? '' : ' (optional)'}`, '');
    lines.push(`_Check: ${s.check}_ · ${verdictWord(s.verdict)}`, '');
    const shown = s.evidence.filter((e) => e.counts && e.grade !== 'missing');
    if (!shown.length) lines.push('Nothing recorded yet.', '');
    for (const e of shown) {
      const source = [e.sourceLabel, e.sourceRef].filter(Boolean).join(', ');
      const who = [e.by, day(e.at)].filter(Boolean).join(', ');
      const body = e.text ? e.text.replace(/\s+/g, ' ').trim() : source;
      const tail = [e.kind === 'source' && e.text ? source : null, who]
        .filter(Boolean)
        .join(' · ');
      lines.push(`- ${body}${tail ? ` (${tail})` : ''}`);
    }
    if (shown.length) lines.push('');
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
