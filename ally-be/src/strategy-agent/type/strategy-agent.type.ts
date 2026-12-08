import {
  StrategyElementStatus,
  StrategyInsightKind,
  StrategyQuestionFormat,
  StrategyQuestionOrigin,
  StrategyTargetOrgType,
  StrategyTargetRegion,
  StrategyTargetTrains,
} from '../enum/strategy-agent.enum';

/** Where an element's statement comes from: the owner's answers and edits, and evidence. */
export interface StrategySources {
  answerIds: string[];
  editIds: string[];
  evidenceIds: string[];
}

export const emptySources = (): StrategySources => ({
  answerIds: [],
  editIds: [],
  evidenceIds: [],
});

/** Model per role, as the owner set it in Settings; absent = the prompt row, else the tier. */
export type StrategyModelChoices = Partial<
  Record<string, { provider?: string; model: string }>
>;

/** One option on a question card. */
export interface StrategyQuestionOption {
  id: string;
  label: string;
  /** One line: what picking this would mean. */
  consequence?: string;
  evidenceIds?: string[];
  /** The deliberately contrarian option (spec §7.3). */
  contrarian?: boolean;
}

/** Extra settings a format needs (scale labels, how many to pick). */
export interface StrategyFormatConfig {
  min?: number;
  max?: number;
  minLabel?: string;
  maxLabel?: string;
  maxPicks?: number;
}

/** The owner's choice on a card, shaped by its format (validated by the format registry). */
export interface StrategyAnswerChoice {
  optionId?: string;
  optionIds?: string[];
  order?: string[];
  value?: number;
  allocation?: Record<string, number>;
}

/**
 * What the owner can learn from a card (chunk 19): every question also carries a short insight about AI,
 * technology, product, UX, strategy, a principle, Ally, Ally's users or its market. It teaches; it
 * never argues for an option. Insights about Ally, its users or its market cite evidence.
 */
export interface StrategyInsight {
  kind: StrategyInsightKind;
  /** One sentence the owner can take away. */
  takeaway: string;
  /** Two to four sentences: the idea, an example, and how it bears on this question. */
  detail: string;
  /** A well-known name for the idea, if it has one ("Jobs to be done"). */
  concept?: string;
  evidenceIds: string[];
}

/** How a question was scored (spec §7.4). */
export interface StrategyScoreBreakdown {
  impact: number;
  ownerOnly: number;
  readiness: number;
  effort: number;
  diversityPenalty?: number;
  lessonAdjustment?: number;
  total: number;
}

/** A candidate question before it is stored (from the question engine). */
export interface StrategyQuestionDraft {
  text: string;
  why: string;
  topic: string;
  affects: string[];
  format: StrategyQuestionFormat;
  formatConfig?: StrategyFormatConfig;
  options: StrategyQuestionOption[];
  origin: { kind: StrategyQuestionOrigin; refId?: string };
  evidenceIds: string[];
  /** Scores the selector model gave; the ranker combines them. */
  impact: number;
  ownerOnly: number;
  readiness: number;
  effort: number;
  /** Could research answer this? Filled by the pre-check. */
  researchQuery?: string;
  /** What the owner can learn from the card; absent when the draft's insight was unusable. */
  insight?: StrategyInsight;
}

/** One element as prompts and the document see it. */
export interface StrategyElementView {
  id: string;
  sectionKey: string;
  statement: string;
  status: StrategyElementStatus;
  confidence: number;
  sources: StrategySources;
  lastReviewedAt: string | null;
  recheckAfter: string | null;
}

export interface StrategySectionView {
  key: string;
  title: string;
  purpose: string;
  position: number;
  elements: StrategyElementView[];
}

/** The whole model: what a document version snapshots and what every prompt carries. */
export interface StrategyModelSnapshot {
  sections: StrategySectionView[];
}

/** A change to the model proposed by the interpreter, writer or an owner edit. */
export interface StrategyElementChange {
  op: 'add' | 'update' | 'retire';
  elementId?: string;
  sectionKey: string;
  statement?: string;
  status?: StrategyElementStatus;
  confidence?: number;
  addSources?: Partial<StrategySources>;
  reason: string;
}

/** A line of a version's change summary: what changed and which answer or evidence caused it. */
export interface StrategyChangeNote {
  sectionKey: string;
  summary: string;
  answerIds?: string[];
  editIds?: string[];
  evidenceIds?: string[];
}

/** A segment of the target list (chunk 12). Unset fields match every organisation. */
export interface StrategyTargetFocus {
  orgType?: StrategyTargetOrgType;
  region?: StrategyTargetRegion;
  trainsCounsellors?: StrategyTargetTrains;
}

export interface StrategyTargetRecommendation extends StrategyTargetFocus {
  reason: string;
  /** How many organisations on the list the segment holds when it was suggested. */
  count: number;
  at: string;
}

/** Which engine runs a run kind (port chunk 15): in-process (`be`) or LangGraph in ally-ai (`ai`). */
export type StrategyEngine = 'be' | 'ai';
export type StrategyEngines = Partial<Record<string, StrategyEngine>>;
