import type {
  GoalOpportunity,
  manageInput,
  StrategyPage,
} from './manage.rules';
import type { PastBet } from '../outcomes/bet-result.rules';
import type { OnePage } from '../shelf/one-page.rules';
import type { MiniPrd } from './mini-prd.rules';
import { Injectable } from '@nestjs/common';
import type { PackedSignal } from './signal-connectors';
import axios, { AxiosError } from 'axios';
import { AppConfigService } from 'src/config/config.service';
import { HubPrivacyFence } from '../privacy/hub-privacy-fence';
import { GENERATOR_LIMITS } from './generator.constants';
import type { PackedOpportunity } from './generator.store';
import type { LessonOutcome } from './agent-lessons.rules';
import type { OwnerSaid } from '../prd-questions/prd-questions.rules';
import type { AskKind, LessonFrom } from './ask.constants';

/**
 * Chunk 13g: what ally-be posts to ally-ai to start a generator run (the brief's contract,
 * camelCase, plus `gatewayUrl`). ally-ai answers at once and runs in the background; it finishes
 * with exactly one `submit_drafts` call on the gateway.
 */
export interface GenerationRunRequest {
  runId: string;
  runToken: string;
  gatewayUrl: string;
  budgetUsd: number;
  maxDrafts: number;
  /** 12-25: how many questions one draft asks people. An older ally-ai ignores it. */
  questionLimits?: { min: number; max: number };
  explorationShare: number;
  evidenceBar: { minSignals: number; minPersonNotes: number };
  sources: string[];
  /** The read tools the researcher may call (never the submit or renew tools). */
  tools: {
    name: string;
    description: string;
    input_schema: Record<string, unknown>;
  }[];
  notes: {
    id: string;
    source: string;
    authorUserId: number | null;
    authorName: string | null;
    body: string;
    createdAt: string;
    /** 12-23: a plan saved from Claude Code: it meets the evidence bar by itself. */
    plan?: true;
    /** 12-25: what a person said when asked whether it is a bug. */
    bugAnswer?: 'bug' | 'not_bug';
    /** 12-25: already a bug report or in a live proposal: not read for being a bug on its own. */
    takenUp?: true;
  }[];
  /** Piece 7 (12-18): signals from every other source, in one shape. */
  signals?: PackedSignal[];
  feedback: {
    decisionId: string;
    origin: string;
    ideaId: string | null;
    generatedDraftId: string | null;
    feedback: string;
    decidedAt: string;
    /** What was turned down, and the PRD the product owner read then. */
    title?: string | null;
    prd?: string | null;
  }[];
  opportunities: PackedOpportunity[];
  people: { userId: number; name: string; expertise: string[] }[];
  strategy: {
    goals: { id: string; statement: string }[];
  } & Partial<StrategyPage>;
  /** 01-01, in `candidates`: start from the strategy and its goals, not from the notes. */
  manage?: ReturnType<typeof manageInput>;
  prdSections: string[];
  /** 12-23: what the Hub's words mean and what makes an opportunity good, for every role. */
  definitions?: string;
  /** 12-25: the same words one by one: what the bug check asks. An older ally-ai ignores it. */
  definitionWords?: Record<string, { is: string; isNot: string }>;
  /** Piece 12: the Opportunity case's criteria; drafts answer these in place of prdSections. */
  caseCriteria?: {
    key: string;
    label: string;
    check: string;
    required: boolean;
  }[];
  /** Piece 12: Settings' idea types; a draft picks one. */
  types?: { key: string; name: string }[];
  /** Run now: look at every input again, even with nothing new since the last run. */
  freshLook?: boolean;
  /**
   * 12-17: each generator role's model and its one retry (Settings › Models, or the role's prompt
   * in the Skills Store). Absent: ally-ai's own defaults.
   */
  roles?: Record<string, { model: string; backupModel: string | null }>;
  /** 12-17: the price of every model in `roles`, so the run guard never meets an unpriced one. */
  prices?: Record<string, { input_per_m: number; output_per_m: number }>;
  /**
   * Pieces 8-9 (12-18): `candidates` proposes one-card candidates by bucket; `draft_candidates`
   * drafts the 👍 ones in `candidates`; `drafts` (absent) writes drafts as before.
   */
  mode?: 'drafts' | 'candidates' | 'draft_candidates';
  /** Piece 8: lanes (decided bets, measures, the aspiration) and the decided non-goals. */
  goalSpec?: {
    lanes: { id: string; statement: string; kind: string; status: string }[];
    nonGoals: { id: string; statement: string }[];
  };
  /**
   * 12-29: the metrics a PRD may promise to move. With them every draft carries a one page and is
   * read by a critic; absent, drafts are written as before.
   */
  metrics?: {
    id: string;
    name: string;
    unit: string;
    value: number | null;
    measuredAt: string | null;
    direction: 'up' | 'down';
    how: string;
    goalId: string | null;
    /** What today's value is made of, in words; '' when there is nothing to add. */
    madeOf: string;
  }[];
  /** With `metrics`: a bet promises the number its own work moves, and only names the metric. */
  directResult?: boolean;
  /** With `metrics`: what waits already, so one root cause gets one PRD. */
  waitingPrds?: { title: string; summary: string }[];
  /** 12-30: with `metrics`, what became of earlier released PRDs, newest first. */
  pastBets?: PastBet[];
  /** 12-30: what the product owner answered about no one PRD, newest first. */
  ownerSaid?: OwnerSaid[];
  maxCandidates?: number;
  bucketShares?: { lane: number; emerging: number; wildcard: number };
  sourceWeights?: Record<string, number>;
  themeBuckets?: Record<string, string>;
  /** 12-24: in `draft_candidates`, whether a person chose them (false: the agent's own pick). */
  ownerChosen?: boolean;
  /**
   * 12-25: how many questions it may ask before dropping. Absent: it never asks.
   */
  askLimits?: { perIdea: number; perRun: number };
  /** 12-25: whether the writing steps read the lessons and examples (Settings › Agent). */
  useLessons?: boolean;
  /** 12-25: what the drafter learned, a person's lessons first. */
  lessons?: {
    id: string;
    text: string;
    from: LessonFrom;
    /** A person put it back: read, never changed. */
    pinned?: boolean;
    /** Not compared with the others yet. */
    unchecked?: boolean;
    /** What came of the proposals written with it, once enough were decided. */
    outcomes?: Pick<LessonOutcome, 'feedback' | 'edited'>[];
  }[];
  /** 12-25: lessons a person removed; never learned again. */
  removedLessons?: string[];
  /** 12-25: a few accepted proposals, unchanged ones first. */
  examples?: {
    title: string;
    summary: string;
    prd: Record<string, string>;
    /** What people changed before accepting, by section. */
    edited: { section: string; before: string; after: string }[];
  }[];
  candidates?: {
    draftId: string;
    themeKey: string;
    title: string;
    problem: string;
    bucket: string;
    laneId: string | null;
    /** 12-25: a person picked it, or (01-01) the product manager's run did; not the ranking. */
    picked: boolean;
    opportunity?: GoalOpportunity;
    /** 12-29: proposed before and written again on purpose; `draft` is that version. */
    again?: true;
    /** 12-29: what the product owner said when they sent it back. */
    ownerComment?: string;
    /** 12-25: what people answered while it waited, each an answer from that person. */
    answers?: {
      questionId: string;
      kind: AskKind;
      question: string;
      answer: string;
      userId: number;
      name: string | null;
      at: string;
      /** They wrote one of the notes it rests on: not a second source. */
      ownNote: boolean;
    }[];
    /** 12-25: what was written before it asked, to go on from. */
    draft?: {
      summary: string;
      prd: Record<string, string>;
      claims: { section: string; text: string; signalRefs: string[] }[];
      /** 12-29: the rest of the page, when it is written again. */
      miniPrd?: MiniPrd;
      onePage?: OnePage;
    };
    signals: {
      ref: string;
      source: string;
      sourceRef: string;
      noteId: string | null;
      seenAt: string;
      quote: string | null;
      authorUserId: number | null;
      /** 12-25: a saved plan: it meets the evidence bar by itself. */
      plan?: true;
    }[];
  }[];
}

export interface GeneratorAiPort {
  /** Starts the run; throws when ally-ai did not take it. */
  start(body: GenerationRunRequest): Promise<void>;
}

export const GENERATOR_AI = Symbol('GENERATOR_AI');

@Injectable()
export class GeneratorAiClient implements GeneratorAiPort {
  constructor(
    private readonly config: AppConfigService,
    private readonly privacy: HubPrivacyFence,
  ) {}

  async start(body: GenerationRunRequest): Promise<void> {
    // No end user's personal data reaches a model (owner, 12-16).
    const safe = await this.privacy.scrubBody(body);
    const { apiUrl, outboundApiKey } = this.config.ai;
    try {
      await axios.post(`${apiUrl}/api/v1/product-hub/generation-runs`, safe, {
        headers: { 'x-api-key': outboundApiKey },
        timeout: GENERATOR_LIMITS.START_TIMEOUT_MS,
      });
    } catch (thrown) {
      const status = (thrown as AxiosError)?.response?.status;
      throw Object.assign(
        new Error(
          `ally-ai did not start the Hub agent run (${status ?? (thrown as Error)?.message})`,
        ),
        // It read the request and won't take it: trying again changes nothing.
        { refused: status === 400 || status === 422 },
      );
    }
  }
}
