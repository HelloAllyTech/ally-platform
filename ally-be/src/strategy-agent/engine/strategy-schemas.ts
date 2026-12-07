import {
  STRATEGY_FEED,
  STRATEGY_INSIGHT,
  STRATEGY_RUBRIC,
} from '../constants/strategy-agent.constants';
import {
  StrategyElementStatus,
  StrategyIssueSeverity,
  StrategyInsightKind,
  StrategyQuestionFormat,
  StrategyQuestionOrigin,
} from '../enum/strategy-agent.enum';
import type {
  StrategyChangeNote,
  StrategyElementChange,
  StrategyInsight,
  StrategyQuestionDraft,
} from '../type/strategy-agent.type';
import { normaliseDraftFormat } from './strategy-formats';
import type { StrategySubmitTool } from '../service/strategy-llm.service';

/**
 * The submit tools every structured call answers through, and the code that cleans what comes
 * back. Validation is deliberately forgiving about shape (a missing optional field is filled) and
 * strict about anything that would reach the owner or the model half-valid.
 */

const sources = {
  type: 'object',
  properties: {
    answerIds: { type: 'array', items: { type: 'string' } },
    editIds: { type: 'array', items: { type: 'string' } },
    evidenceIds: { type: 'array', items: { type: 'string' } },
  },
};

const change = {
  type: 'object',
  properties: {
    op: { type: 'string', enum: ['add', 'update', 'retire'] },
    elementId: {
      type: 'string',
      description: 'Required for update and retire.',
    },
    sectionKey: { type: 'string' },
    statement: { type: 'string', description: 'One or two plain sentences.' },
    status: { type: 'string', enum: Object.values(StrategyElementStatus) },
    confidence: { type: 'number', minimum: 0, maximum: 1 },
    addSources: sources,
    reason: { type: 'string' },
  },
  required: ['op', 'sectionKey', 'reason'],
};

const changeNote = {
  type: 'object',
  properties: {
    sectionKey: { type: 'string' },
    summary: { type: 'string' },
    answerIds: { type: 'array', items: { type: 'string' } },
    editIds: { type: 'array', items: { type: 'string' } },
    evidenceIds: { type: 'array', items: { type: 'string' } },
  },
  required: ['sectionKey', 'summary'],
};

/** Insights of these kinds are claims about Ally or the world, so they must cite evidence. */
export const SOURCED_INSIGHT_KINDS: ReadonlySet<StrategyInsightKind> = new Set([
  StrategyInsightKind.ALLY,
  StrategyInsightKind.USERS,
  StrategyInsightKind.MARKET,
]);

/**
 * The rules every card's insight follows, sent with each request that drafts cards (chunk 19).
 * The prompt text says how to teach well; these are the parts the code also relies on.
 */
export const INSIGHT_RULES = [
  'Insight rules: every card also teaches the owner one thing, in `insight`. Each question is a chance for them to learn.',
  "- kind: the one that fits best: ai, technology, product, ux, strategy, principle (a best practice or principle), ally, users (Ally's users) or market.",
  '- It helps the owner think about this question. It never says or hints which option to pick, and it does not restate "why".',
  '- Write for a smart founder who is not a specialist in the topic: plain words, and explain any term you use.',
  '- An insight about Ally, its users or its market is built on evidence and cites its ids in insight.evidenceIds. Without evidence, teach a general idea instead.',
  '- Never invent figures, names, quotes or citations. Give a percentage only from cited evidence.',
  '- Teach something not already in <taught>, and vary the kinds across cards.',
].join('\n');

const insight = {
  type: 'object',
  description:
    'What the owner can learn from this card. Teach an idea that helps them think about the ' +
    'question; never argue for one of the options.',
  properties: {
    kind: {
      type: 'string',
      enum: Object.values(StrategyInsightKind),
      description:
        'ally, users and market are claims about Ally or the world and must cite evidenceIds.',
    },
    takeaway: {
      type: 'string',
      description: `One plain sentence, at most ${STRATEGY_INSIGHT.MAX_TAKEAWAY} characters.`,
    },
    detail: {
      type: 'string',
      description:
        'Two to four sentences: the idea, a concrete example, and how it bears on this question.',
    },
    concept: {
      type: 'string',
      description:
        'The well-known name of the idea, if it has one. Never invent a name or a citation.',
    },
    evidenceIds: { type: 'array', items: { type: 'string' } },
  },
  required: ['kind', 'takeaway', 'detail'],
};

const questionDraft = {
  type: 'object',
  properties: {
    text: { type: 'string', description: 'At most 200 characters.' },
    why: {
      type: 'string',
      description: 'One or two sentences: what it settles and unblocks.',
    },
    topic: { type: 'string' },
    affects: {
      type: 'array',
      items: { type: 'string' },
      description: 'Section keys.',
    },
    format: { type: 'string', enum: Object.values(StrategyQuestionFormat) },
    formatConfig: {
      type: 'object',
      properties: {
        min: { type: 'number' },
        max: { type: 'number' },
        minLabel: { type: 'string' },
        maxLabel: { type: 'string' },
        maxPicks: { type: 'number' },
      },
    },
    options: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          id: { type: 'string' },
          label: { type: 'string' },
          consequence: { type: 'string' },
          evidenceIds: { type: 'array', items: { type: 'string' } },
          contrarian: { type: 'boolean' },
        },
        required: ['id', 'label'],
      },
    },
    origin: {
      type: 'object',
      properties: {
        kind: { type: 'string', enum: Object.values(StrategyQuestionOrigin) },
        refId: { type: 'string' },
      },
      required: ['kind'],
    },
    evidenceIds: { type: 'array', items: { type: 'string' } },
    impact: { type: 'number', minimum: 0, maximum: 1 },
    ownerOnly: { type: 'number', minimum: 0, maximum: 1 },
    readiness: { type: 'number', minimum: 0, maximum: 1 },
    effort: { type: 'number', minimum: 0, maximum: 1 },
    researchQuery: {
      type: 'string',
      description:
        'If part of this could be looked up instead of asked: what to look up.',
    },
    insight,
  },
  required: [
    'text',
    'why',
    'topic',
    'affects',
    'format',
    'options',
    'origin',
    'impact',
    'ownerOnly',
    'readiness',
    'effort',
    'insight',
  ],
};

export const INTERPRET_TOOL: StrategySubmitTool = {
  name: 'submit_interpretation',
  description:
    "Submit the changes the owner's answers make to the strategy model.",
  input_schema: {
    type: 'object',
    properties: {
      changes: { type: 'array', items: change },
      changeSummary: { type: 'array', items: changeNote },
      supersede: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            questionId: { type: 'string' },
            reason: { type: 'string' },
          },
          required: ['questionId', 'reason'],
        },
      },
      followUps: { type: 'array', items: questionDraft, maxItems: 2 },
    },
    required: ['changes', 'changeSummary', 'supersede', 'followUps'],
  },
};

const evidenceItem = {
  type: 'object',
  properties: {
    sourceType: {
      type: 'string',
      enum: [
        'manual',
        'code',
        'analytics',
        'ux',
        'roadmap',
        'interviews',
        'business',
        'context_library',
        'roleplay_themes',
        'web',
      ],
    },
    sourceRef: { type: 'string' },
    claim: { type: 'string' },
    excerpt: { type: 'string' },
    confidence: { type: 'number', minimum: 0, maximum: 1 },
    staleAfterDays: { type: 'number' },
  },
  required: ['sourceType', 'claim', 'confidence'],
};

export const EVIDENCE_TOOL_NAME = 'submit_evidence';

export const EVIDENCE_TOOL = {
  name: EVIDENCE_TOOL_NAME,
  description: 'Submit what you found. Call once, at the end.',
  input_schema: {
    type: 'object',
    properties: {
      evidence: { type: 'array', items: evidenceItem },
      answers: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            question: { type: 'string' },
            answer: { type: 'string' },
            evidenceIndexes: { type: 'array', items: { type: 'number' } },
          },
          required: ['question', 'answer'],
        },
      },
    },
    required: ['evidence'],
  },
};

export const REVISION_TOOL: StrategySubmitTool = {
  name: 'submit_revision',
  description: 'Submit the revision of the strategy model.',
  input_schema: {
    type: 'object',
    properties: {
      changes: { type: 'array', items: change },
      newSections: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            key: { type: 'string' },
            title: { type: 'string' },
            purpose: { type: 'string' },
          },
          required: ['key', 'title', 'purpose'],
        },
      },
      reopen: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            elementId: { type: 'string' },
            sectionKey: { type: 'string' },
            reason: { type: 'string' },
            proposal: {
              type: 'string',
              description: 'What you would change it to.',
            },
          },
          required: ['reason'],
        },
      },
      changeSummary: { type: 'array', items: changeNote },
    },
    required: ['changes', 'changeSummary'],
  },
};

export const REVIEW_TOOL: StrategySubmitTool = {
  name: 'submit_review',
  description: 'Submit your review of the strategy.',
  input_schema: {
    type: 'object',
    properties: {
      score: { type: 'number', minimum: 0, maximum: 100 },
      rubric: {
        type: 'object',
        properties: Object.fromEntries(
          STRATEGY_RUBRIC.map((r) => [
            r.key,
            { type: 'number', minimum: 0, maximum: 10 },
          ]),
        ),
      },
      issues: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            criterion: {
              type: 'string',
              enum: STRATEGY_RUBRIC.map((r) => r.key),
            },
            severity: {
              type: 'string',
              enum: Object.values(StrategyIssueSeverity),
            },
            summary: { type: 'string' },
            elementIds: { type: 'array', items: { type: 'string' } },
          },
          required: ['criterion', 'severity', 'summary'],
        },
      },
    },
    required: ['score', 'issues'],
  },
};

export const QUESTIONS_TOOL: StrategySubmitTool = {
  name: 'submit_questions',
  description: 'Submit candidate questions for the feed.',
  input_schema: {
    type: 'object',
    properties: {
      candidates: { type: 'array', items: questionDraft },
      retire: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            questionId: { type: 'string' },
            reason: { type: 'string' },
          },
          required: ['questionId', 'reason'],
        },
      },
    },
    required: ['candidates'],
  },
};

export const DRIFT_TOOL: StrategySubmitTool = {
  name: 'submit_drift',
  description: 'Submit drift items (an empty list when nothing drifted).',
  input_schema: {
    type: 'object',
    properties: {
      drift: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            summary: { type: 'string' },
            severity: {
              type: 'string',
              enum: Object.values(StrategyIssueSeverity),
            },
            elementIds: { type: 'array', items: { type: 'string' } },
            evidenceIds: { type: 'array', items: { type: 'string' } },
          },
          required: ['summary', 'severity'],
        },
      },
    },
    required: ['drift'],
  },
};

export const THEMES_TOOL: StrategySubmitTool = {
  name: 'submit_themes',
  description: 'Submit de-identified themes.',
  input_schema: {
    type: 'object',
    properties: {
      themes: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            theme: { type: 'string' },
            description: { type: 'string' },
            sampleIndexes: { type: 'array', items: { type: 'number' } },
          },
          required: ['theme', 'description', 'sampleIndexes'],
        },
      },
    },
    required: ['themes'],
  },
};

// ---------------------------------------------------------------------------------------------
// Cleaning

const s = (value: unknown, max: number) =>
  String(value ?? '')
    .trim()
    .slice(0, max);
const ids = (value: unknown, max = 20): string[] =>
  Array.isArray(value)
    ? value
        .map((v) => s(v, 100))
        .filter(Boolean)
        .slice(0, max)
    : [];
const num01 = (value: unknown, fallback: number) => {
  const n = Number(value);
  return Number.isFinite(n) ? Math.min(1, Math.max(0, n)) : fallback;
};

export function cleanChanges(raw: unknown): StrategyElementChange[] {
  if (!Array.isArray(raw)) return [];
  const out: StrategyElementChange[] = [];
  for (const c of raw.slice(0, 60)) {
    const op = c?.op;
    if (op !== 'add' && op !== 'update' && op !== 'retire') continue;
    const sectionKey = s(c.sectionKey, 60);
    if (!sectionKey) continue;
    if ((op === 'update' || op === 'retire') && !s(c.elementId, 100)) continue;
    if (op === 'add' && !s(c.statement, 1000)) continue;
    const status = (Object.values(StrategyElementStatus) as string[]).includes(
      c.status,
    )
      ? (c.status as StrategyElementStatus)
      : undefined;
    out.push({
      op,
      ...(c.elementId ? { elementId: s(c.elementId, 100) } : {}),
      sectionKey,
      ...(c.statement ? { statement: s(c.statement, 1000) } : {}),
      ...(status ? { status } : {}),
      ...(c.confidence !== undefined
        ? { confidence: num01(c.confidence, 0.5) }
        : {}),
      addSources: {
        answerIds: ids(c.addSources?.answerIds),
        editIds: ids(c.addSources?.editIds),
        evidenceIds: ids(c.addSources?.evidenceIds),
      },
      reason: s(c.reason, 300) || 'Revised.',
    });
  }
  return out;
}

export function cleanChangeNotes(raw: unknown): StrategyChangeNote[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .slice(0, 30)
    .map((n) => ({
      sectionKey: s(n?.sectionKey, 60),
      summary: s(n?.summary, 400),
      ...(n?.answerIds ? { answerIds: ids(n.answerIds) } : {}),
      ...(n?.editIds ? { editIds: ids(n.editIds) } : {}),
      ...(n?.evidenceIds ? { evidenceIds: ids(n.evidenceIds) } : {}),
    }))
    .filter((n) => n.sectionKey && n.summary);
}

/** A percentage in an insight that cites nothing is most likely made up. */
const UNSOURCED_FIGURE = /\d\s?%|\bper ?cent\b/i;

/**
 * A card's insight made safe to show (chunk 19), or null. Code holds the two rules a prompt can't:
 * an insight about Ally, its users or its market cites evidence that exists (rule 5), and an insight
 * that cites nothing carries no percentages. A null insight leaves the question itself untouched.
 */
export function cleanInsight(
  raw: any,
  knownEvidenceIds: Set<string>,
): StrategyInsight | null {
  if (!raw || typeof raw !== 'object') return null;
  if (!(Object.values(StrategyInsightKind) as string[]).includes(raw.kind))
    return null;
  const kind = raw.kind as StrategyInsightKind;
  const takeaway = s(raw.takeaway, STRATEGY_INSIGHT.MAX_TAKEAWAY);
  if (takeaway.length < STRATEGY_INSIGHT.MIN_TAKEAWAY) return null;
  const detail = s(raw.detail, STRATEGY_INSIGHT.MAX_DETAIL);
  const concept = s(raw.concept, STRATEGY_INSIGHT.MAX_CONCEPT);
  const evidenceIds = ids(
    raw.evidenceIds,
    STRATEGY_INSIGHT.MAX_EVIDENCE,
  ).filter((id) => knownEvidenceIds.has(id));
  if (SOURCED_INSIGHT_KINDS.has(kind) && !evidenceIds.length) return null;
  if (!evidenceIds.length && UNSOURCED_FIGURE.test(`${takeaway} ${detail}`))
    return null;
  return {
    kind,
    takeaway,
    detail,
    ...(concept ? { concept } : {}),
    evidenceIds,
  };
}

/**
 * A drafted question made safe to store: known format, valid options, scores clamped, ids it
 * cites limited to what exists. Returns null for a draft that cannot be shown. Its insight is
 * cleaned on its own: an unusable insight is dropped, never the question.
 */
export function cleanQuestionDraft(
  raw: any,
  known: { sectionKeys: Set<string>; evidenceIds: Set<string> },
): StrategyQuestionDraft | null {
  const text = s(raw?.text, STRATEGY_FEED.MAX_TEXT);
  const why = s(raw?.why, 600);
  if (text.length < 8 || !why) return null;
  const format = normaliseDraftFormat({
    format: raw?.format,
    options: raw?.options,
    formatConfig: raw?.formatConfig,
  });
  if (!format.ok) return null;
  const originKind = (
    Object.values(StrategyQuestionOrigin) as string[]
  ).includes(raw?.origin?.kind)
    ? (raw.origin.kind as StrategyQuestionOrigin)
    : StrategyQuestionOrigin.UNKNOWN;
  const affects = ids(raw?.affects, 12).filter((k) => known.sectionKeys.has(k));
  const keepEvidence = (list: unknown) =>
    ids(list, 8).filter((id) => known.evidenceIds.has(id));
  const insight = cleanInsight(raw?.insight, known.evidenceIds);
  return {
    text,
    why,
    topic: s(raw?.topic, 80).toLowerCase() || 'general',
    affects,
    format: format.format,
    ...(format.formatConfig ? { formatConfig: format.formatConfig } : {}),
    options: format.options.map((o) => ({
      ...o,
      ...(o.evidenceIds ? { evidenceIds: keepEvidence(o.evidenceIds) } : {}),
    })),
    origin: {
      kind: originKind,
      ...(raw?.origin?.refId ? { refId: s(raw.origin.refId, 100) } : {}),
    },
    evidenceIds: keepEvidence(raw?.evidenceIds),
    impact: num01(raw?.impact, 0.5),
    ownerOnly: num01(raw?.ownerOnly, 0.7),
    readiness: num01(raw?.readiness, 0.7),
    effort: num01(raw?.effort, 0.4),
    ...(raw?.researchQuery ? { researchQuery: s(raw.researchQuery, 300) } : {}),
    ...(insight ? { insight } : {}),
  };
}

export interface CleanIssue {
  criterion: string;
  severity: StrategyIssueSeverity;
  summary: string;
  elementIds: string[];
}

export function cleanIssues(
  raw: unknown,
  elementIds: Set<string>,
): CleanIssue[] {
  if (!Array.isArray(raw)) return [];
  const rubric = new Set(STRATEGY_RUBRIC.map((r) => r.key));
  const seen = new Set<string>();
  const out: CleanIssue[] = [];
  for (const i of raw.slice(0, 25)) {
    const criterion = rubric.has(i?.criterion)
      ? String(i.criterion)
      : 'structure';
    const severity = (
      Object.values(StrategyIssueSeverity) as string[]
    ).includes(i?.severity)
      ? (i.severity as StrategyIssueSeverity)
      : StrategyIssueSeverity.MEDIUM;
    const summary = s(i?.summary, 400);
    if (!summary) continue;
    const key = summary
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, ' ')
      .trim();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({
      criterion,
      severity,
      summary,
      elementIds: ids(i?.elementIds).filter((id) => elementIds.has(id)),
    });
  }
  return out;
}

export interface CleanEvidence {
  sourceType: string;
  sourceRef: string;
  claim: string;
  excerpt: string;
  confidence: number;
  staleAfterDays: number;
  /** Position in the model's list, for answers that cite evidence by index. */
  rawIndex: number;
}

export function cleanEvidence(
  raw: unknown,
  sourceFallback: string,
): CleanEvidence[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .slice(0, 40)
    .map((e, rawIndex) => ({
      rawIndex,
      sourceType: s(e?.sourceType, 40) || sourceFallback,
      sourceRef: s(e?.sourceRef, 500),
      claim: s(e?.claim, 1500),
      excerpt: s(e?.excerpt, 2000),
      confidence: num01(e?.confidence, 0.6),
      staleAfterDays: Math.min(
        365,
        Math.max(7, Number(e?.staleAfterDays) || 60),
      ),
    }))
    .filter((e) => e.claim.length > 5);
}
