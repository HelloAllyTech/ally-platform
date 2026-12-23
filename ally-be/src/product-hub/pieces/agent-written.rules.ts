/**
 * The short interview (owner, 12-22): a manual Opportunity asks its person only who it affects,
 * the pain or gain, and why it matters. The interview's own agent writes every other part. What it
 * writes is evidence recorded by code under this check, never as the person's words:
 * - `answer`: what it worked out, with the sources it used as source rows beside it;
 * - `open`: it couldn't work it out; the text is the question left open. Never met;
 * - `conflict`: the idea goes against something the strategy decided. Never met, whatever else is
 *   recorded on the check, and it doesn't hold the idea: the product owner sees it marked.
 * A required check with any of the three no longer keeps its piece open (`meetsLock`).
 */
export const INTERVIEW_AGENT_CHECK = 'interview_agent';
export const AGENT_WRITTEN_LABEL = 'Written by the agent';
export const AGENT_PART_STATES = ['answer', 'open', 'conflict'] as const;
export type AgentPartState = (typeof AGENT_PART_STATES)[number];

const PREFIX = 'agent_written:';
export const agentWrittenRef = (state: AgentPartState) => `${PREFIX}${state}`;

/**
 * Which kind of agent-written row this is, or null for anything else. Only code records them, so
 * a person's answer that happens to carry the ref is still theirs.
 */
export function agentWrittenState(e: {
  recordedBy: string;
  sourceRef: string | null;
}): AgentPartState | null {
  const ref = e.sourceRef ?? '';
  if (e.recordedBy !== 'code_check' || !ref.startsWith(PREFIX)) return null;
  const state = ref.slice(PREFIX.length);
  return (AGENT_PART_STATES as readonly string[]).includes(state)
    ? (state as AgentPartState)
    : null;
}

/** Who answers a check: asked of the person, or worked out by the agent. */
export type CheckWho = 'person' | 'agent';

/**
 * Before 12-23, code named the checks only the person can answer, on the Opportunity case. A
 * criteria set from then says nothing about who answers (`who` null), and still means these.
 */
export const PERSON_CHECKS = [
  'who_it_affects',
  'pain_or_gain',
  'clear_why',
] as const;

/** Whether a check is asked of the person (Settings › How things get decided). */
export const byPerson = (
  pieceKey: string,
  c: { key: string; who?: CheckWho | null },
): boolean =>
  c.who
    ? c.who === 'person'
    : pieceKey === 'opportunity_case' &&
      (PERSON_CHECKS as readonly string[]).includes(c.key);

/**
 * Whether the agent writes what the person isn't asked. Always, once the checks say who answers;
 * a criteria set from before that needs one of the person's checks, or every check is asked.
 */
export const agentWrites = (
  criteria: { key: string; who?: CheckWho | null }[],
): boolean => criteria.some((c) => !!c.who || byPerson('opportunity_case', c));

/**
 * The checks of a piece the agent writes: every one but the person's, and but any the person sent
 * back (`sentBack`: "Not quite", or a reopen that withdrew what the agent wrote). Those are asked.
 */
export function agentChecks(
  pieceKey: string,
  criteria: { key: string; who?: CheckWho | null }[],
  sentBack: string[],
): string[] {
  return criteria
    .filter((c) => !byPerson(pieceKey, c) && !sentBack.includes(c.key))
    .map((c) => c.key);
}

/**
 * What a check needs when the person answers it: their own answer counts, whoever the piece's
 * expertise names, and a check that only a source could meet takes their answer instead.
 */
export function asAsked<
  T extends {
    who?: CheckWho | null;
    answeredBy: string;
    expertiseTagId: string | null;
    evidenceRule: string;
  },
>(c: T): T {
  if (c.who !== 'person') return c;
  return {
    ...c,
    answeredBy: 'idea_owner',
    expertiseTagId: null,
    evidenceRule: c.evidenceRule === 'source' ? 'answer' : c.evidenceRule,
  };
}

/** Checks where a person withdrew what the agent wrote, and nothing it wrote stands now. */
export function takenFromAgent(
  evidence: {
    criterionKey: string;
    recordedBy: string;
    sourceRef: string | null;
    withdrawn: boolean;
  }[],
): string[] {
  const agent = evidence.filter((e) => agentWrittenState(e));
  const standing = new Set(
    agent.filter((e) => !e.withdrawn).map((e) => e.criterionKey),
  );
  return [
    ...new Set(
      agent
        .filter((e) => e.withdrawn && !standing.has(e.criterionKey))
        .map((e) => e.criterionKey),
    ),
  ];
}

/** One part of the draft, as its person reviews it and the product owner reads it. */
export interface DraftPart {
  pieceId: string;
  key: string;
  label: string;
  by: 'person' | 'agent';
  /** `remark` (12-23): how the idea doesn't fit the definitions. Not a check, so nobody answers it. */
  state: AgentPartState | 'remark';
  text: string;
  sources: string[];
}

/** The remark's place in the list: a key no check can have. */
export const FIT_PART = {
  key: '-fit-',
  label: 'Is it a good opportunity?',
  by: 'agent',
  state: 'remark',
  sources: [],
} satisfies Partial<DraftPart>;

/** A place in the code reads as "the code", never as a path; every other label is plain already. */
const plainSource = (label: string): string =>
  /^[\w-]+:\S*\/\S*$/.test(label.trim()) ? 'the code' : label;

interface PartEvidence {
  ideaPieceId: string;
  criterionKey: string;
  kind: string;
  grade: string;
  quote: string | null;
  sourceRef: string | null;
  sourceLabel: string | null;
  recordedBy: string;
  recordedByCheck: string | null;
  withdrawnAt: Date | string | null;
}

/**
 * Every required check of the needed pieces with something written, in Settings' order: conflicts
 * first, then what is open, then the rest. Empty when the agent wrote nothing (an interview from
 * before 12-22, or one still being asked).
 */
export function draftParts(input: {
  pieces: {
    id: string;
    criteriaSetId: string;
    needed: boolean | null;
    pieceAgent?: string;
  }[];
  criteria: {
    criteriaSetId: string;
    key: string;
    label: string;
    required: boolean;
  }[];
  evidence: PartEvidence[];
}): DraftPart[] {
  const parts: DraftPart[] = [];
  let agentWrote = false;
  for (const p of input.pieces) {
    if (p.needed === false) continue;
    for (const c of input.criteria) {
      if (c.criteriaSetId !== p.criteriaSetId || !c.required) continue;
      const rows = input.evidence.filter(
        (e) =>
          e.ideaPieceId === p.id &&
          e.criterionKey === c.key &&
          !e.withdrawnAt &&
          !!e.quote?.trim(),
      );
      const written = rows
        .map((e) => ({ e, state: agentWrittenState(e) }))
        .filter((x) => x.state);
      agentWrote = agentWrote || written.length > 0;
      const base = { pieceId: p.id, key: c.key, label: c.label };
      const conflicts = written.filter((x) => x.state === 'conflict');
      if (conflicts.length) {
        parts.push({
          ...base,
          by: 'agent',
          state: 'conflict',
          text: conflicts.map((x) => x.e.quote!.trim()).join('\n'),
          sources: [],
        });
        continue;
      }
      const person = rows.filter(
        (e) => e.kind === 'answer' && !agentWrittenState(e),
      );
      const theirs =
        person.filter((e) => e.recordedBy === 'person').pop() ??
        person.filter((e) => e.grade === 'met').pop();
      const agent = written[written.length - 1];
      // Settled by research alone: the finding is the agent's words, and the person checks it too.
      const found = rows.filter(
        (e) => e.kind === 'source' && e.grade === 'met',
      );
      const shown = theirs ?? agent?.e ?? found[found.length - 1];
      if (!shown) continue;
      parts.push({
        ...base,
        by: theirs ? 'person' : 'agent',
        state: theirs ? 'answer' : (agent?.state ?? 'answer'),
        text: shown.quote!.trim(),
        sources: theirs
          ? []
          : [
              ...new Set(
                rows
                  .filter((e) => e.kind === 'source' && e.sourceLabel)
                  .map((e) => plainSource(e.sourceLabel!)),
              ),
            ],
      });
    }
  }
  if (!agentWrote) return [];
  const rank = { remark: 0, conflict: 0, open: 1, answer: 2 } as const;
  return parts.sort((a, b) => rank[a.state] - rank[b.state]);
}
