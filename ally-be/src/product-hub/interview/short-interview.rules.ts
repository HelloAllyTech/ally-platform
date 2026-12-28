import type { AgentWrittenPart } from '../pieces/piece-state.service';
import { fitRemark } from '../decision-rules/definitions.rules';
import type { JudgeSource } from '../pieces/piece-grading.judge';
import {
  hasRawId,
  numbersIn,
  unknownNumbers,
} from '../prd-document/prd-document.rules';
import {
  agentChecks,
  agentWrites,
  type CheckWho,
  takenFromAgent,
} from '../pieces/agent-written.rules';
import {
  INTERVIEW_AGENT_SPECS,
  INTERVIEW_LIMITS,
  INTERVIEW_PIECE_KEY,
} from './interview.constants';
import type { StrategyStatement } from './interview.rules';

/**
 * The short interview's writer (owner, 12-22), as pure rules: what it reads, and what code keeps
 * of its answer. Every check it is given comes back as exactly one part: written, or left open.
 * It never decides anything: code checks the numbers, the sources and that a conflict is with a
 * decided statement.
 */
export const INTERVIEW_WRITER_LIMITS = {
  /** What one pass may spend, with its one retry. */
  CAP_USD: 0.1,
  MAX_CALLS: 2,
  MAX_OUTPUT_TOKENS: 12_000,
  TIMEOUT_MS: 120_000,
  /** Strategy statements (decided first), and everything else, the writer reads. */
  STATEMENTS: 60,
  SOURCES: 60,
  SOURCE_CHARS: 700,
  SOURCES_PER_PART: 4,
  ANSWER_CHARS: 900,
  CONFLICTS: 3,
} as const;

export interface WriterSource extends Omit<JudgeSource, 'id'> {
  /** `S1`…, as the writer cites it. */
  id: string;
  /** A strategy statement: only a decided one can conflict. */
  strategy?: { status: StrategyStatement['status'] };
}

export interface WriterCheck {
  /** `P1`…: checks on different pieces may share a key. */
  id: string;
  ideaPieceId: string;
  criterionKey: string;
  agent: string;
  label: string;
  check: string;
  evidenceRule: string;
}

export interface ShortPiece {
  id: string;
  piece: { key: string; agent?: string };
  needed?: boolean | null;
  state: 'open' | 'locked';
  criteria: {
    key: string;
    label: string;
    check: string;
    required: boolean;
    evidenceRule: string;
    who?: CheckWho | null;
    verdict: string;
    written?: string | null;
    evidence?: {
      quote: string | null;
      kind?: string;
      grade: string;
      withdrawn: unknown;
      recordedBy?: string;
      sourceRef?: string | null;
    }[];
  }[];
}

/** Whether this idea gets the short interview: being interviewed, and the agent writes the rest. */
export function isShortInterview(
  ideaState: string,
  pieces: ShortPiece[],
): boolean {
  const main = pieces.find((p) => p.piece.key === INTERVIEW_PIECE_KEY);
  return ideaState === 'in_interview' && !!main && agentWrites(main.criteria);
}

/** Checks of this piece the person took from the agent: sent back, or withdrawn by a reopen. */
export function sentBackOf(
  piece: ShortPiece,
  reopened: { ideaPieceId: string; criterionKey: string }[],
): string[] {
  return [
    ...new Set([
      ...reopened
        .filter((r) => r.ideaPieceId === piece.id)
        .map((r) => r.criterionKey),
      ...takenFromAgent(
        piece.criteria.flatMap((c) =>
          (c.evidence ?? []).map((e) => ({
            criterionKey: c.key,
            recordedBy: e.recordedBy ?? '',
            sourceRef: e.sourceRef ?? null,
            withdrawn: !!e.withdrawn,
          })),
        ),
      ),
    ]),
  ];
}

/** Settings › Agent, "Questions per opportunity" (12-25). */
export interface QuestionLimits {
  min: number;
  max: number;
}

/** What the limits are weighed against: the idea's cards, and when its latest run started. */
export interface Asking {
  limits: QuestionLimits;
  questions: {
    status: string;
    criterionKeys: string[];
    ideaPieceId?: string;
    createdAt: Date | string;
    answeredAt?: Date | string | null;
  }[];
  lastRunAt: Date | string | null;
}

const standing = (a: Asking) =>
  a.questions.filter((q) => q.status !== 'withdrawn');
const waits = (q: { status: string }) =>
  q.status === 'asked' || q.status === 'passed';

/** Whether this idea has asked as many questions as it may. */
export const askedTheMost = (a: Asking): boolean =>
  standing(a).length >= a.limits.max;

/**
 * Whether the asking is over: as many asked as it may, none still waiting, and a run has started
 * since the last answer, so that answer was graded. Then the agent writes whatever is left, and
 * what it can't work out is an open question in the PRD.
 */
export function askingIsOver(a: Asking): boolean {
  const cards = standing(a);
  if (!askedTheMost(a) || cards.some(waits) || !a.lastRunAt) return false;
  const last = Math.max(
    ...cards.map((q) => new Date(q.answeredAt ?? q.createdAt).getTime()),
  );
  return new Date(a.lastRunAt).getTime() >= last;
}

/**
 * The checks the agent would write that the person is asked instead, to reach the least number of
 * questions: the Opportunity case's, in Settings' order. One already asked stays theirs until it
 * is met or was asked twice. A check only a source settles is never handed over.
 */
function handedToPerson(
  p: ShortPiece,
  agentKeys: string[],
  a: Asking,
): string[] {
  if (p.piece.key !== INTERVIEW_PIECE_KEY || a.limits.min <= 0) return [];
  const cards = standing(a).filter(
    (q) => !q.ideaPieceId || q.ideaPieceId === p.id,
  );
  const cardsOn = (key: string) =>
    cards.filter((q) => q.criterionKeys.includes(key));
  const open = p.criteria.filter(
    (c) => c.required && c.verdict !== 'met' && !c.written,
  );
  const canAsk = open.filter(
    (c) =>
      agentKeys.includes(c.key) &&
      c.evidenceRule !== 'source' &&
      c.evidenceRule !== 'two_sources',
  );
  const under = canAsk.filter((c) => {
    const on = cardsOn(c.key);
    return (
      on.length > 0 &&
      (on.some(waits) || on.length < INTERVIEW_LIMITS.ASKS_PER_CHECK)
    );
  });
  const theirs = open.filter(
    (c) => !agentKeys.includes(c.key) && !cardsOn(c.key).length,
  );
  const short = a.limits.min - standing(a).length - theirs.length;
  const next = canAsk
    .filter((c) => !cardsOn(c.key).length)
    .slice(0, Math.max(0, short));
  return [...under, ...next].map((c) => c.key);
}

/**
 * The checks the agent writes, by piece, or null when every check is asked. `asking` applies
 * Settings' least and most questions; without it nothing is counted.
 */
export function agentKeysOf(
  ideaState: string,
  pieces: ShortPiece[],
  reopened: { ideaPieceId: string; criterionKey: string }[],
  asking?: Asking | null,
): Map<string, string[]> | null {
  if (!isShortInterview(ideaState, pieces)) return null;
  const over = !!asking && askingIsOver(asking);
  return new Map(
    pieces.map((p) => {
      const sentBack = sentBackOf(p, reopened);
      // A part someone sent back is asked whatever the count: they asked for it.
      if (over)
        return [
          p.id,
          p.criteria.map((c) => c.key).filter((k) => !sentBack.includes(k)),
        ];
      const keys = agentChecks(p.piece.key, p.criteria, sentBack);
      const handed = asking ? handedToPerson(p, keys, asking) : [];
      return [p.id, keys.filter((k) => !handed.includes(k))];
    }),
  );
}

/** Every required check still short on a needed, open, interviewed piece, in Settings' order. */
export function checksToWrite(pieces: ShortPiece[]): WriterCheck[] {
  const out: WriterCheck[] = [];
  for (const p of pieces) {
    const agent =
      p.piece.agent ?? (p.piece.key === INTERVIEW_PIECE_KEY ? 'idea' : '');
    if (!(agent in INTERVIEW_AGENT_SPECS) || p.state !== 'open') continue;
    if (agent !== 'idea' && p.needed !== true) continue;
    for (const c of p.criteria) {
      if (!c.required || c.verdict === 'met' || c.written) continue;
      out.push({
        id: `P${out.length + 1}`,
        ideaPieceId: p.id,
        criterionKey: c.key,
        agent,
        label: c.label,
        check: c.check,
        evidenceRule: c.evidenceRule,
      });
    }
  }
  return out;
}

/** The judge's sources, then what research looked up, each once, numbered for the writer. */
export function writerSources(
  sources: JudgeSource[],
  lookedUp: { source: string; text: string; ref?: string }[],
  statements: StrategyStatement[],
): WriterSource[] {
  const status = new Map(
    statements.map((s) => [`strategy_element:${s.id}`, s.status]),
  );
  const seen = new Set<string>();
  const all: JudgeSource[] = [
    ...sources,
    ...lookedUp.map((h) => ({
      id: '',
      kind: 'source' as const,
      label: h.source,
      text: h.text,
      sourceRef: h.ref ?? h.source,
    })),
  ];
  const unique = all.filter((s) => {
    const k = `${s.sourceRef ?? s.label}|${s.text.slice(0, 200)}`;
    if (!s.text.trim() || seen.has(k)) return false;
    seen.add(k);
    return true;
  });
  const isStrategy = (s: JudgeSource) => status.has(s.sourceRef ?? '');
  const decided = (s: JudgeSource) =>
    status.get(s.sourceRef ?? '') === 'decided' ? 0 : 1;
  // The person's words first; what was looked up fills what is left.
  return [
    ...unique
      .filter((s) => !isStrategy(s))
      .sort((a, b) => Number(b.kind === 'answer') - Number(a.kind === 'answer'))
      .slice(0, INTERVIEW_WRITER_LIMITS.SOURCES),
    ...unique
      .filter(isStrategy)
      .sort((a, b) => decided(a) - decided(b))
      .slice(0, INTERVIEW_WRITER_LIMITS.STATEMENTS),
  ].map((s, i) => {
    const st = status.get(s.sourceRef ?? '');
    return {
      ...s,
      id: `S${i + 1}`,
      text: s.text.slice(0, INTERVIEW_WRITER_LIMITS.SOURCE_CHARS),
      ...(st ? { strategy: { status: st } } : {}),
    };
  });
}

export function writerPrompt(input: {
  title: string;
  checks: WriterCheck[];
  pieces: ShortPiece[];
  sources: WriterSource[];
}): { title: string; parts: string; settled: string; sources: string } {
  const settled = input.pieces.flatMap((p) =>
    p.criteria
      .filter((c) => c.verdict === 'met')
      .map((c) => {
        const quote = (c.evidence ?? []).find(
          (e) => !e.withdrawn && e.grade === 'met' && e.quote,
        )?.quote;
        return `- ${c.label}${quote ? `: "${quote}"` : ''}`;
      }),
  );
  return {
    title: input.title,
    parts: input.checks
      .map((c) => `- ${c.id}: ${c.label}. ${c.check}`)
      .join('\n'),
    settled: settled.join('\n') || '- Nothing yet',
    sources: input.sources
      .map((s) => {
        const kind = s.strategy
          ? `strategy, ${s.strategy.status}`
          : s.kind === 'answer'
            ? "the person's words"
            : 'looked up';
        return `${s.id} [${kind}] ${s.label}: ${s.text.replace(/\s+/g, ' ').trim()}`;
      })
      .join('\n'),
  };
}

const str = (v: unknown, max: number): string =>
  typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '';

const parse = (text: string): Record<string, unknown> | null => {
  const from = text.indexOf('{');
  const to = text.lastIndexOf('}');
  if (from < 0 || to <= from) return null;
  try {
    const v = JSON.parse(text.slice(from, to + 1));
    return v && typeof v === 'object' ? v : null;
  } catch {
    return null;
  }
};

/** What a check left open says when the writer gave no question of its own. */
export const leftOpen = (label: string) =>
  `Not worked out yet: ${label.replace(/[.\s]+$/, '')}.`;

/**
 * What code keeps of the writer's answer. Null when it isn't JSON with parts (the call is tried
 * again, then the run fails and is restarted like any other). `problems` are for the one retry.
 */
export function readWriter(
  text: string,
  checks: WriterCheck[],
  sources: WriterSource[],
): {
  parts: AgentWrittenPart[];
  problems: string[];
  /** 12-23: how the idea doesn't fit the definitions, for its product owner. */
  remark: string | null;
} | null {
  const raw = parse(text);
  if (!raw || !Array.isArray(raw.parts)) return null;
  const byId = new Map(sources.map((s) => [s.id, s]));
  const known = new Set(
    sources.flatMap((s) => numbersIn(`${s.label} ${s.text}`)),
  );
  const problems: string[] = [];
  const rows = (raw.parts as unknown[]).filter(
    (p): p is Record<string, unknown> => !!p && typeof p === 'object',
  );
  const parts = checks.map((c): AgentWrittenPart => {
    const row = rows.find((r) => str(r.key, 20) === c.id) ?? {};
    const answer = str(row.answer, INTERVIEW_WRITER_LIMITS.ANSWER_CHARS);
    const question = str(row.openQuestion, 400);
    const base = { ideaPieceId: c.ideaPieceId, criterionKey: c.criterionKey };
    const open = (): AgentWrittenPart => ({
      ...base,
      state: 'open',
      text: question && !hasRawId(question) ? question : leftOpen(c.label),
      sources: [],
    });
    if (!answer) return open();
    const numbers = unknownNumbers(answer, known);
    if (numbers.length) {
      problems.push(`${c.id}: no source has ${numbers.join(', ')}`);
      return open();
    }
    if (hasRawId(answer) || /\bS\d+\b/.test(answer)) {
      problems.push(`${c.id}: an id or a source number was in the text`);
      return open();
    }
    const cited = [
      ...new Set((Array.isArray(row.sources) ? row.sources : []).map(String)),
    ]
      .map((id) => byId.get(id))
      // The person's own words aren't a source that can be checked.
      .filter((s): s is WriterSource => s?.kind === 'source')
      .slice(0, INTERVIEW_WRITER_LIMITS.SOURCES_PER_PART);
    // Evidence that people need it is a source or nothing: never the agent's say-so.
    if (c.evidenceRule === 'two_sources' && !cited.length) return open();
    return {
      ...base,
      state: 'answer',
      text: answer,
      sources: cited.map((s) => ({
        quote: s.text,
        sourceRef: s.sourceRef ?? null,
        sourceLabel: s.label,
        linkedIdeaId: s.linkedIdeaId ?? null,
      })),
    };
  });
  const conflicts = (Array.isArray(raw.conflicts) ? raw.conflicts : [])
    .map((c: Record<string, unknown>) => ({
      source: byId.get(String(c?.source ?? '')),
      reason: str(c?.reason, 600),
    }))
    .filter((c) => c.source?.strategy?.status === 'decided' && c.reason)
    .slice(0, INTERVIEW_WRITER_LIMITS.CONFLICTS)
    .map((c) => ({ statement: c.source!.text, reason: c.reason }));
  return {
    parts: withConflicts(parts, conflicts, checks),
    problems,
    remark: fitRemark(raw.fit, raw.fitWhy),
  };
}

/**
 * Conflicts, marked on the check that looks at what we won't do (Strategy fit's source check),
 * else on another strategy check, else on the first the agent writes, so one is never lost.
 */
export function withConflicts(
  parts: AgentWrittenPart[],
  conflicts: { statement: string; reason: string }[],
  checks: WriterCheck[],
): AgentWrittenPart[] {
  if (!conflicts.length) return parts;
  const on =
    checks.find((c) => c.agent === 'strategy' && c.evidenceRule === 'source') ??
    checks.find((c) => c.agent === 'strategy') ??
    checks.find((c) => c.criterionKey === 'strategic_fit') ??
    checks[0];
  if (!on) return parts;
  return [
    ...parts.filter(
      (p) =>
        p.ideaPieceId !== on.ideaPieceId || p.criterionKey !== on.criterionKey,
    ),
    {
      ideaPieceId: on.ideaPieceId,
      criterionKey: on.criterionKey,
      state: 'conflict',
      text: conflicts
        .map((c) => `"${c.statement.replace(/\s+/g, ' ').trim()}" ${c.reason}`)
        .join('\n'),
      sources: [],
    },
  ];
}
