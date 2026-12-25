import { withDefinitions } from '../decision-rules/definitions.rules';
import { HubDefinitionsService } from '../decision-rules/hub-definitions.service';
import {
  PRD_DOCUMENT_HOOK,
  type PrdDocumentHook,
} from '../prd-document/prd-document.hook';
import { sameModel } from 'src/llm/router/openrouter-model';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { AgentGatewayTokenService } from 'src/agent-gateway/agent-gateway-token.service';
import { FeatureToggleKey } from 'src/authorization/constants/admin-feature-toggle.constants';
import { FeatureToggleService } from 'src/authorization/service/feature-toggle.service';
import { modelPrices } from 'src/debrief/util/debrief-budget.util';
import { LlmTargetResolverService } from 'src/llm/service/llm-target-resolver.service';
import { LoggerService } from 'src/logger/logger.service';
import {
  PRODUCT_HUB_GRADE_PIECE,
  PRODUCT_HUB_INTERVIEW_QUESTIONS,
  PRODUCT_HUB_INTERVIEW_RESEARCHER,
  PRODUCT_HUB_PRD_QUESTIONS,
  PRODUCT_HUB_PRD_RESEARCHER,
  PRODUCT_HUB_STRATEGY_FIT_QUESTIONS,
  PRODUCT_HUB_STRATEGY_FIT_RESEARCHER,
} from 'src/prompt/contracts';
import { PromptSharedService } from 'src/prompt/service/prompt-shared.service';
import { istDayStart } from '../capture/capture.rules';
import { prdSectionLabel } from '../opportunities/opportunities.rules';
import { PieceStateService } from '../pieces/piece-state.service';
import {
  INTERVIEW_AI,
  type InterviewAiPort,
  type InterviewRoleSpec,
  type InterviewRunRequest,
  type InterviewRunResult,
} from './interview-ai.client';
import {
  DEMOTED_CONFIRM_REASON,
  HUB_GATEWAY_AGENT,
  HUB_OPEN_FORMAT,
  HUB_TOOLS,
  INTERVIEW_AGENT_SPECS,
  INTERVIEW_LIMITS,
  INTERVIEW_PIECE_KEY,
  INTERVIEW_TASK_IDS,
  isInterviewAgent,
  type InterviewAgent,
  type InterviewPass,
  type InterviewTrigger,
  RESEARCHER_MAX_STEPS,
} from './interview.constants';
import {
  HUB_ANSWER_FIRST_TOOL_DEFS,
  HUB_RESEARCH_TOOL_DEFS,
  HUB_SOURCE_TOOL_DEFS,
  HUB_STRATEGY_TOOL_DEF,
  HUB_OUTSIDE_FACTS_NOTE,
  HUB_WEB_RESEARCH_NOTE,
} from './interview-gateway-tools.service';
import {
  ANSWER_FIRST,
  checksRail,
  clampAnswerMs,
  interviewMetrics,
  isAnswerVia,
  type AnswerVia,
  type RailPiece,
} from './answer-first.rules';
import {
  HUB_WEB_RESEARCH,
  type HubWebResearchPort,
} from './research-sources.service';
import { WEB_SEARCH_USD } from './research-sources';
import { askedForSearch, WEB_FACTS_PER_RUN } from './web-need.rules';
import {
  HUB_MODEL_DEFAULTS,
  HubModelsService,
  pickHubModel,
} from '../hub-models';
import {
  GRADE_SCHEMA,
  QUESTIONS_SCHEMA,
  RESEARCH_SCHEMA,
  STRATEGY_RESEARCH_SCHEMA,
} from './interview.schemas';
import {
  askAgainSince,
  reopensAsTakeBacks,
  askedEnough,
  compactStepLog,
  cardsOf,
  checkQuestion,
  silentAsks,
  silentQuestion,
  heldByBetDecision,
  heldByConflict,
  isReady,
  nextPiece,
  passedOut,
  stuckChecks,
  foundSince,
  wordsSinceLastRun,
  type PieceTurn,
  type TakeBackFacts,
} from './interview.rules';
import {
  routeCard,
  INTERVIEW_STORE,
  type ConflictRow,
  type InterviewIdea,
  type InterviewStorePort,
  type QuestionRow,
} from './interview.store';
import { trailOf } from './research-steps';
import { STRATEGY_LINK, type StrategyLinkPort } from './strategy-link.service';
import {
  BET_DECISION_STORE,
  type BetDecisionRow,
  type BetDecisionStorePort,
} from './bet-decision.store';

import type { DraftPart } from '../pieces/agent-written.rules';
import { INTERVIEW_WRITER, type InterviewWriterPort } from './interview-writer';
import {
  agentKeysOf,
  checksToWrite,
  INTERVIEW_WRITER_LIMITS,
  readWriter,
  withConflicts,
  writerPrompt,
  writerSources,
} from './short-interview.rules';
import { buildSources } from './interview.rules';
import { canReadIdea } from '../draft-notes/draft-notes.rules';

const NOT_FOUND = "We couldn't find that idea.";

/** The pieces view's shape, as far as the interview reads it. */
export interface PieceView {
  pieces: {
    id: string;
    /** `agent` from chunk 05's view; older fixtures leave it out (the Opportunity case). */
    piece: { key: string; name: string; agent?: string };
    needed?: boolean | null;
    state: 'open' | 'locked';
    criteria: {
      key: string;
      label: string;
      check: string;
      required: boolean;
      evidenceRule: string;
      verdict: 'met' | 'partly_met' | 'missing';
      shortfall: string | null;
      /** 12-22: the interview's agent wrote it. */
      written?: string | null;
      evidence?: {
        quote: string | null;
        grade: string;
        counts: boolean;
        withdrawn: unknown;
        /** Chunk 10q: for source chips and "Not quite". */
        id?: string;
        kind?: string;
        recordedBy?: string;
        sourceLabel?: string | null;
        sourceRef?: string | null;
        linkedNote?: unknown;
      }[];
    }[];
  }[];
}

type ViewPiece = PieceView['pieces'][number];

/** A piece's agent: chunk 05's view names it; a fixture without one is the Opportunity case. */
const agentOf = (p: ViewPiece): string =>
  p.piece.agent ?? (p.piece.key === INTERVIEW_PIECE_KEY ? 'idea' : '');

/** Each agent's prompts (contracts in src/prompt/contracts) and research answer shape. */
const AGENT_PROMPTS: Record<
  InterviewAgent,
  {
    questions: string;
    researcher: string;
    research: { name: string; schema: Record<string, unknown> };
  }
> = {
  idea: {
    questions: PRODUCT_HUB_INTERVIEW_QUESTIONS.code,
    researcher: PRODUCT_HUB_INTERVIEW_RESEARCHER.code,
    research: RESEARCH_SCHEMA,
  },
  strategy: {
    questions: PRODUCT_HUB_STRATEGY_FIT_QUESTIONS.code,
    researcher: PRODUCT_HUB_STRATEGY_FIT_RESEARCHER.code,
    research: STRATEGY_RESEARCH_SCHEMA,
  },
  prd: {
    questions: PRODUCT_HUB_PRD_QUESTIONS.code,
    researcher: PRODUCT_HUB_PRD_RESEARCHER.code,
    research: RESEARCH_SCHEMA,
  },
};

/**
 * A piece's place in the turn order, as the idea page shows it: locked; not needed by the type;
 * not ready (what it builds on isn't locked); the one the page is about; waiting on someone; or
 * next.
 */
export function pieceStatus(p: {
  locked: boolean;
  needed: boolean;
  ready: boolean;
  now: boolean;
  waits: boolean;
}): 'locked' | 'not_needed' | 'later' | 'now' | 'waiting' | 'next' {
  if (p.locked) return 'locked';
  if (!p.needed) return 'not_needed';
  if (!p.ready) return 'later';
  if (p.now) return 'now';
  return p.waits ? 'waiting' : 'next';
}

/**
 * The Opportunity case interview (chunk 06, HP4). ally-be holds every piece of interview state:
 * runs and question cards. Each run of the Idea agent (ally-ai) starts from these tables, so a card
 * can wait days with no graph running. One running run per idea (a unique index), one card waiting
 * per idea. Every run checks the PRODUCT_HUB toggle of the person it runs for, and its spend is
 * capped per run and per person per IST day. Writes go only to the two interview tables (and,
 * through PieceStateService, to the chunk 05 tables).
 */
@Injectable()
export class InterviewService {
  private readonly logger = LoggerService.getInstance(InterviewService.name);

  constructor(
    @Inject(INTERVIEW_STORE) private readonly store: InterviewStorePort,
    @Inject(INTERVIEW_AI) private readonly ai: InterviewAiPort,
    private readonly pieces: PieceStateService,
    private readonly toggles: FeatureToggleService,
    private readonly tokens: AgentGatewayTokenService,
    private readonly resolver: LlmTargetResolverService,
    private readonly prompts: PromptSharedService,
    @Inject(STRATEGY_LINK) private readonly strategy: StrategyLinkPort,
    /** "Outside the strategy bets" decisions (absent in older specs: none). */
    @Optional()
    @Inject(BET_DECISION_STORE)
    private readonly bets?: BetDecisionStorePort,
    /** Chunk 10o: whether a deep pass may search the web (absent in older specs: never). */
    @Optional()
    @Inject(HUB_WEB_RESEARCH)
    private readonly web?: HubWebResearchPort,
    /** Chunk 10p (12-10): a correction on a locked piece rewrites the PRD from the new words. */
    @Optional()
    @Inject(PRD_DOCUMENT_HOOK)
    private readonly prdDocument?: PrdDocumentHook,
    /** 12-17: Settings › Models (absent in older specs: today's models). */
    @Optional() private readonly models?: HubModelsService,
    /** 12-22: writes what the person isn't asked (absent in older specs: every check is asked). */
    @Optional()
    @Inject(INTERVIEW_WRITER)
    private readonly writer?: InterviewWriterPort,
    /** 12-23: what makes an opportunity good (absent in older specs: the prompts alone). */
    @Optional() private readonly definitions?: HubDefinitionsService,
  ) {}

  // ── Reads ────────────────────────────────────────────────────────────────────

  async view(userId: number, ideaId: string) {
    // Revamp R6: anyone with the Hub reads the interview of an idea In interview or an Opportunity
    // (its draft PRD); every write below still needs its owner.
    const idea = await this.store.idea(ideaId);
    if (!idea || !canReadIdea(idea, userId))
      throw new NotFoundException(NOT_FOUND);
    await this.store.reapStale(
      ideaId,
      new Date(Date.now() - INTERVIEW_LIMITS.STALE_RUN_MS),
    );
    // A conflict card the strategy owner settled meanwhile comes back now, not at the next tick.
    await this.syncConflicts(idea).catch(() => 0);
    const all = await this.allPieces(userId, ideaId);
    const pieces = all.filter((p) => isInterviewAgent(agentOf(p)));
    const [
      questions,
      research,
      runs,
      conflicts,
      decisions,
      takeBacks,
      opportunityReady,
    ] = await Promise.all([
      this.store.questions(ideaId),
      this.store.research(ideaId),
      this.store.runs(ideaId, 5),
      this.store.conflicts(ideaId),
      this.decisions(ideaId),
      this.takeBacks(ideaId),
      this.opportunityPending(ideaId),
    ]);
    const last = runs[0] ?? null;
    // 12-23: a run that asked its question and is still looking things up.
    const looking = runs.find((r) => r.status === 'researching') ?? null;
    // Board I: the running run's steps live; else the latest run's trail that has any.
    const trailRun =
      last?.status === 'running'
        ? last
        : (looking ??
          (await this.store.latestTrail?.(ideaId).catch(() => null)) ??
          null);
    const waitingCard = questions.find((q) => q.status === 'asked');
    // Chunk 10q: the round waiting (up to BATCH_QUESTIONS questions plus confirms).
    const round = questions.filter((q) => q.status === 'asked');
    // Looking things up behind a question keeps nobody waiting; with none, it is the work.
    const working = last?.status === 'running' || (!!looking && !round.length);
    // The piece the page is about: the waiting card's, else the one running or next to run, else
    // the last one that ran, else the Opportunity case.
    const agentKeys = await this.agentKeys(idea, pieces);
    const turns = this.turns(
      pieces,
      questions,
      conflicts,
      decisions,
      takeBacks,
      agentKeys,
    );
    // 12-22: the checks the person is asked, and how many are clear.
    const asked = agentKeys
      ? pieces.flatMap((p) =>
          p.criteria.filter(
            (c) => c.required && !agentKeys.get(p.id)?.includes(c.key),
          ),
        )
      : null;
    const parts = asked ? await this.pieces.draftParts(ideaId) : [];
    const upNext = nextPiece(turns);
    const byId = (id: string | null | undefined) =>
      id ? pieces.find((p) => p.id === id) : undefined;
    const piece =
      byId(waitingCard?.ideaPieceId) ??
      (last?.status === 'running' ? byId(last.ideaPieceId) : undefined) ??
      byId(upNext?.id) ??
      byId(last?.ideaPieceId) ??
      pieces.find((p) => p.piece.key === INTERVIEW_PIECE_KEY) ??
      null;
    const labelOf = new Map(
      all.flatMap((p) => p.criteria.map((c) => [c.key, c.label] as const)),
    );
    // People read each piece by its PRD section name (Settings keeps the piece names).
    const sectionOf = (p: ViewPiece) =>
      prdSectionLabel(agentOf(p), p.piece.name);
    const nameOf = new Map(all.map((p) => [p.id, sectionOf(p)] as const));
    const card = (q: (typeof questions)[number]) => ({
      id: q.id,
      text: q.text,
      why: q.why,
      researchNote: q.researchNote,
      found: q.status === 'asked' ? foundSince(q, research) : null,
      format: q.format,
      options: q.options,
      /** Chunk 10q: pick several; a confirm card's source chips; why a card proposes nothing. */
      multi: q.multi ?? false,
      sources: q.sources ?? [],
      noOptionsReason: q.noOptionsReason ?? null,
      answerVia: q.answerVia ?? null,
      /** Board J (12-11): the pass that asked it, so the page can group a sent round. */
      runId: q.runId ?? null,
      checks: q.criterionKeys.map((k) => ({
        key: k,
        label: labelOf.get(k) ?? k,
      })),
      /** Chunk 09: the piece the card serves. */
      piece: nameOf.get(q.ideaPieceId) ?? null,
      status: q.status,
      answer: q.answer,
      createdAt: q.createdAt,
      answeredAt: q.answeredAt,
      /** Chunk 07: who answered, when it wasn't the owner (the credit the owner sees). */
      answeredBy:
        q.answeredByUserId != null && q.answeredByUserId !== idea.ownerUserId
          ? { userId: q.answeredByUserId, name: q.answeredByName ?? null }
          : null,
    });
    const current = waitingCard;
    // Chunk 10q: every required check of the interviewed pieces, each once (linked twins folded),
    // with how it stands, and the measure.
    const rail = checksRail({
      pieces: pieces.map(
        (p): RailPiece => ({
          id: p.id,
          key: p.piece.key,
          name: sectionOf(p),
          state: p.state,
          needed: p.needed ?? (agentOf(p) === 'idea' ? true : null),
          // 12-22: only what the person is asked is counted; the agent writes the rest.
          criteria: agentKeys
            ? p.criteria.filter((c) => !agentKeys.get(p.id)?.includes(c.key))
            : p.criteria,
        }),
      ),
      waiting: round.map((q) => ({
        criterionKeys: q.criterionKeys,
        ideaPieceId: q.ideaPieceId,
        format: q.format,
      })),
    });
    // Checks asked twice, per piece (each piece's cards count only for its own checks).
    const stuck = pieces
      .filter((p) => p.state === 'open')
      .flatMap((p) => {
        const cards = cardsOf(questions, p.id);
        return this.stuckOf(p, cards, conflicts, decisions, takeBacks).map(
          (k) => ({
            k,
            card: [...cards]
              .reverse()
              .find(
                (q) => q.status !== 'withdrawn' && q.criterionKeys.includes(k),
              ),
          }),
        );
      });
    return {
      ideaId,
      ideaState: idea.state,
      /**
       * Chunk 10s: every needed piece is locked and the idea waits for its owner to make it an
       * Opportunity (In interview, none yet). `canAcceptOpportunity`: the reader is its owner.
       */
      opportunityReady,
      canAcceptOpportunity: opportunityReady && idea.ownerUserId === userId,
      /**
       * 12-22, the short interview: the person is asked only who, the pain or gain, and why
       * (`clear` of `total`), then the agent writes the rest. `parts` is everything written, with
       * who wrote it, once it has. Null: every check is asked (an Opportunity's added section).
       */
      short: asked
        ? {
            clear: asked.filter((c) => c.verdict === 'met').length,
            total: asked.length,
            parts,
          }
        : null,
      /** Revamp R6: the reader owns it and may answer; anyone else reads. */
      mine: idea.ownerUserId === userId,
      piece: piece
        ? {
            id: piece.id,
            key: piece.piece.key,
            name: sectionOf(piece),
            state: piece.state,
            checks: piece.criteria.length,
            met: piece.criteria.filter((c) => c.verdict === 'met').length,
          }
        : null,
      /**
       * Chunk 09: the pieces interviewed, in turn order: locked, the one under way, waiting on
       * the strategy owner, or still to come (after the Opportunity case locks).
       */
      /**
       * The pieces the agents interview, in Settings' order, with whether the idea's type needs
       * them. A piece the type doesn't need (or whose need is still unknown) is `not_needed`, so
       * the page never names it as next. A needed piece no agent interviews yet (Design doc,
       * Engineering doc) isn't listed: it isn't offered, and it doesn't hold up the Opportunity.
       */
      pieces: pieces.map((p) => {
        const turn = turns.find((t) => t.id === p.id)!;
        const needed = p.needed ?? (agentOf(p) === 'idea' ? true : null);
        const waits =
          turn.gaps.length > 0 &&
          turn.gaps.every((k) => turn.blocked.includes(k));
        return {
          id: p.id,
          key: p.piece.key,
          name: sectionOf(p),
          state: p.state,
          needed,
          checks: p.criteria.length,
          met: p.criteria.filter((c) => c.verdict === 'met').length,
          status: pieceStatus({
            locked: p.state === 'locked',
            needed: needed === true,
            ready: isReady(turns, turn),
            now: p.id === piece?.id,
            waits,
          }),
        };
      }),
      /** "Outside the strategy bets" answers the product owner decides, and how they stand. */
      betDecisions: decisions.map((d) => ({
        id: d.id,
        piece: nameOf.get(d.ideaPieceId) ?? null,
        check: labelOf.get(d.criterionKey) ?? d.criterionKey,
        criterionKey: d.criterionKey,
        status: d.status,
        decider: d.deciderName ?? null,
        /** So the page can tell when the decider is the person reading it. */
        deciderUserId: d.deciderUserId ?? null,
        decidedBy: d.decidedByName ?? null,
        reason: d.reason,
        note: d.note,
        createdAt: d.createdAt,
        decidedAt: d.decidedAt,
      })),
      /** Chunk 09: Strategy fit conflicts sent to the strategy owner, and how they stand. */
      conflicts: conflicts.map((c) => ({
        id: c.id,
        piece: nameOf.get(c.ideaPieceId) ?? null,
        check: labelOf.get(c.criterionKey) ?? c.criterionKey,
        criterionKey: c.criterionKey,
        statement: c.statement,
        section: c.sectionTitle || null,
        reason: c.reason,
        status: c.status,
        strategyOwner: c.strategyOwnerName ?? null,
        strategyOwnerUserId: c.strategyOwnerUserId ?? null,
        answer: c.answer,
        createdAt: c.createdAt,
        answeredAt: c.answeredAt,
      })),
      /** start: not started; type: no Opportunity case pinned yet; null: under way. */
      waitingFor:
        idea.state !== 'in_interview' && idea.state !== 'opportunity'
          ? ('start' as const)
          : !piece
            ? ('type' as const)
            : null,
      working,
      /** 12-23: a question waits and the Hub is still looking things up; answer any time. */
      stillLooking: !!looking && !working,
      /**
       * Board I: what research looked at, one plain line per step. Live (`running`) while the
       * run works, with seconds since it started; else the latest finished run's trail. Null
       * when no run has steps (runs from before they were recorded).
       */
      researchSteps: trailRun
        ? {
            runId: trailRun.id,
            running: working,
            elapsedSec: Math.max(
              0,
              Math.round(
                (Date.now() - new Date(trailRun.createdAt).getTime()) / 1000,
              ),
            ),
            lines: trailOf(trailRun.researchSteps, working),
          }
        : null,
      lastRun: last
        ? {
            pass: last.pass,
            status: last.status,
            error: ['running', 'researching'].includes(last.status)
              ? null
              : last.error,
            outcome: last.outcome,
            finishedAt: last.finishedAt,
          }
        : null,
      current: current
        ? {
            ...card(current),
            // Asked before in other words: offer passing it first (chunk 07). Asks before the
            // owner took the check back (chunk 10m) don't count.
            passFirst:
              askedEnough(
                cardsOf(questions, current.ideaPieceId),
                current.criterionKeys,
                askAgainSince(decisions, takeBacks, current.ideaPieceId),
              ).length > 0,
          }
        : null,
      /** Chunk 10q: every card of the round waiting (`current` is its first). */
      batch: round.map(card),
      /** Chunk 10q: "N of M settled · K to confirm · J need you", and each check with its chips. */
      checks: rail,
      /** Chunk 10q: questions asked, the share answered with one tap, settled by research, time. */
      metrics: interviewMetrics({ questions, rail: rail.rows }),
      /** Cards out with someone (chunk 07); `sentBack` when one came back to the owner. */
      passed: questions
        // Audit #6: a card on a piece that has locked is no longer needed (it is withdrawn on
        // the next write), so it isn't shown as out with someone.
        .filter(
          (q) =>
            q.status === 'passed' &&
            all.find((p) => p.id === q.ideaPieceId)?.state !== 'locked',
        )
        .map((q) => ({
          ...card(q),
          holder: {
            userId: q.holderUserId ?? null,
            name: q.holderName ?? null,
          },
          heldSince: q.heldSince ?? null,
          sentBack: q.holderUserId === idea.ownerUserId,
        })),
      /** Checks asked twice that wait for someone who knows: pass their last card (chunk 07). */
      stuck: stuck
        .filter((x) => !!x.card)
        .map((x) => ({
          key: x.k,
          label: labelOf.get(x.k) ?? x.k,
          questionId: x.card!.id,
          text: x.card!.text,
        })),
      history: questions
        .filter((q) => q.status !== 'asked' && q.status !== 'passed')
        .reverse()
        .map(card),
      research: research.map((r) => ({
        piece: r.ideaPieceId ? (nameOf.get(r.ideaPieceId) ?? null) : null,
        criterionKey: r.criterionKey,
        check: labelOf.get(r.criterionKey) ?? r.criterionKey,
        text: r.text,
        sourceLabel: r.sourceLabel,
        sourceRef: r.sourceRef,
        outcome: r.outcome,
      })),
    };
  }

  // ── Writes ───────────────────────────────────────────────────────────────────

  /** "Start the interview" (or "Try again"): a deep pass, research first. */
  async start(
    userId: number,
    ideaId: string,
    trigger: InterviewTrigger = 'start',
  ) {
    const idea = await this.ownIdea(userId, ideaId);
    await this.begin(userId, idea, 'deep', trigger, true);
    return this.view(userId, ideaId);
  }

  /**
   * After chunk 04's "Start the interview" pinned the pieces: starts the Opportunity case
   * interview when it can, and says nothing when it can't (no type yet, already running, the
   * day's budget spent). The interview page offers Start again.
   */
  async startIfReady(userId: number, ideaId: string): Promise<void> {
    try {
      const idea = await this.ownIdea(userId, ideaId);
      await this.begin(userId, idea, 'deep', 'start', false);
    } catch (e) {
      this.logger.warn(
        `[PRODUCT_HUB_INTERVIEW] not started idea=${ideaId}: ${(e as Error)?.message}`,
      );
    }
  }

  /**
   * "Add requirements" on the PRD: the section becomes needed (who may add it is checked in
   * PieceStateService), then its interview starts on the idea page through the normal start, as
   * the idea's owner, whose interview it is. Says nothing when it can't start now (already
   * running, the day's budget spent): the idea page offers Start again.
   */
  async addSection(userId: number, ideaId: string, ideaPieceId: string) {
    const out = await this.pieces.addSection(userId, ideaId, ideaPieceId);
    let started = false;
    if (out.added) {
      try {
        const idea = await this.ownIdea(out.ownerUserId, ideaId);
        started = !!(await this.begin(
          out.ownerUserId,
          idea,
          'deep',
          'start',
          false,
          ideaPieceId,
        ));
      } catch (e) {
        this.logger.warn(
          `[PRODUCT_HUB_INTERVIEW] added section not started idea=${ideaId}: ${(e as Error)?.message}`,
        );
      }
    }
    return { added: out.added, started, pieceKey: out.pieceKey };
  }

  async answer(
    userId: number,
    ideaId: string,
    questionId: string,
    words: unknown,
    how: { via?: unknown; ms?: unknown } = {},
  ) {
    const answer = typeof words === 'string' ? words.trim() : '';
    if (!answer) throw new BadRequestException('Write your answer first.');
    return this.settle(
      userId,
      ideaId,
      questionId,
      'answered',
      answer.slice(0, INTERVIEW_LIMITS.ANSWER_MAX),
      'answer',
      {
        via: isAnswerVia(how.via) ? how.via : 'own_words',
        ms: clampAnswerMs(how.ms),
      },
    );
  }

  /**
   * Chunk 10q, "Send N answers": the round's answers at once. Each is kept as the person's words
   * (with how it was given); one fast pass then grades them all and asks the next round.
   */
  async answerMany(
    userId: number,
    ideaId: string,
    answers: {
      questionId: string;
      answer: unknown;
      via?: unknown;
      ms?: unknown;
    }[],
  ) {
    const idea = await this.ownIdea(userId, ideaId);
    const list = (Array.isArray(answers) ? answers : [])
      .slice(0, ANSWER_FIRST.BATCH_QUESTIONS + ANSWER_FIRST.BATCH_CONFIRMS)
      .map((a) => ({
        questionId: String(a?.questionId ?? ''),
        answer: typeof a?.answer === 'string' ? a.answer.trim() : '',
        via: (isAnswerVia(a?.via) ? a.via : 'own_words') as AnswerVia,
        ms: clampAnswerMs(a?.ms),
      }))
      .filter((a) => a.questionId && a.answer);
    if (!list.length)
      throw new BadRequestException('Write your answers first.');
    const cards = await this.store.questions(ideaId);
    let kept = 0;
    let pieceId: string | undefined;
    for (const a of list) {
      const ok = await this.store.settleQuestion(
        ideaId,
        a.questionId,
        'answered',
        a.answer.slice(0, INTERVIEW_LIMITS.ANSWER_MAX),
        userId,
        { via: a.via, ms: a.ms },
      );
      if (ok) {
        kept += 1;
        pieceId ??= cards.find((q) => q.id === a.questionId)?.ideaPieceId;
      }
    }
    if (!kept) {
      throw new ConflictException(
        'These questions were already answered or put away. Refresh to see the latest.',
      );
    }
    this.logger.info(
      `[PRODUCT_HUB_INTERVIEW] round answered idea=${ideaId} n=${kept} via=${list.map((a) => a.via).join(',')}`,
    );
    await this.afterRound(userId, idea, 'answer', pieceId);
    return this.view(userId, ideaId);
  }

  /**
   * Chunk 10q, "Not quite" on a check the interview worked out: its evidence on this piece is
   * withdrawn (chunk 05), the check is marked sent back so research alone can't settle it again,
   * and a fast pass asks it, with options. Open pieces only.
   */
  async notQuite(
    userId: number,
    ideaId: string,
    ideaPieceId: string,
    criterionKey: unknown,
  ) {
    if (!(await this.hasToggle(userId))) {
      throw new ForbiddenException('The Product Hub is not on for you.');
    }
    const idea = await this.ownIdea(userId, ideaId);
    if (!this.store.recordReopen) throw new NotFoundException(NOT_FOUND);
    const key = typeof criterionKey === 'string' ? criterionKey.trim() : '';
    const piece = (await this.interviewPieces(userId, ideaId)).find(
      (p) => p.id === ideaPieceId,
    );
    const criterion = piece?.criteria.find((c) => c.key === key);
    if (!piece || !criterion || piece.state !== 'open') {
      throw new ConflictException(
        "That check can't be changed now. Refresh to see the latest.",
      );
    }
    const ids = (criterion.evidence ?? [])
      .filter((e) => !e.withdrawn && e.id)
      .map((e) => e.id!);
    const withdrawn = ids.length
      ? await this.pieces.withdrawFromCheck(
          ideaId,
          piece.id,
          ids,
          userId,
          'Not quite: the owner sent this check back.',
        )
      : 0;
    await this.store.recordReopen({
      ideaId,
      ideaPieceId: piece.id,
      criterionKey: key,
      userId,
    });
    this.logger.info(
      `[PRODUCT_HUB_INTERVIEW] not quite idea=${ideaId} piece=${piece.piece.key} check=${key} withdrawn=${withdrawn}`,
    );
    await this.afterRound(userId, idea, 'answer', piece.id);
    return this.view(userId, ideaId);
  }

  async notSure(
    userId: number,
    ideaId: string,
    questionId: string,
    note?: unknown,
  ) {
    const words = typeof note === 'string' ? note.trim() : '';
    return this.settle(
      userId,
      ideaId,
      questionId,
      'not_sure',
      words ? words.slice(0, INTERVIEW_LIMITS.ANSWER_MAX) : null,
      'not_sure',
    );
  }

  async skip(userId: number, ideaId: string, questionId: string) {
    return this.settle(userId, ideaId, questionId, 'skipped', null, 'skip');
  }

  /**
   * Chunk 10m, "Answer it myself": the idea's owner takes back a check that was asked twice and
   * still waits for someone who knows (often because nobody else can see the Hub yet). Only a
   * check that is stuck now, on the card the page showed for it. Asks before this don't count
   * any more, so the interview asks it again (up to ASKS_PER_CHECK more times) and the owner
   * answers in the chat as for any question. The ask limit and the judge are unchanged.
   */
  async takeBack(
    userId: number,
    ideaId: string,
    questionId: string,
    criterionKey: unknown,
  ) {
    // The route needs the toggle; the service checks again before writing anything (rule 8).
    if (!(await this.hasToggle(userId))) {
      throw new ForbiddenException('The Product Hub is not on for you.');
    }
    const idea = await this.ownIdea(userId, ideaId);
    if (!this.store.insertTakeBack) throw new NotFoundException(NOT_FOUND);
    const key = typeof criterionKey === 'string' ? criterionKey.trim() : '';
    const [questions, conflicts, decisions, takeBacks, pieces] =
      await Promise.all([
        this.store.questions(ideaId),
        this.store.conflicts(ideaId),
        this.decisions(ideaId),
        this.takeBacks(ideaId),
        this.interviewPieces(userId, ideaId),
      ]);
    const card = questions.find((q) => q.id === questionId);
    const piece = card
      ? pieces.find((p) => p.id === card.ideaPieceId)
      : undefined;
    const stuck =
      card && piece && piece.state === 'open'
        ? this.stuckOf(
            piece,
            cardsOf(questions, piece.id),
            conflicts,
            decisions,
            takeBacks,
          )
        : [];
    if (!card || !card.criterionKeys.includes(key) || !stuck.includes(key)) {
      throw new ConflictException(
        "That check isn't waiting on anyone now. Refresh to see the latest.",
      );
    }
    await this.store.insertTakeBack({
      ideaId,
      questionId: card.id,
      criterionKey: key,
      userId,
    });
    this.logger.info(
      `[PRODUCT_HUB_INTERVIEW] taken back idea=${ideaId} question=${card.id} check=${key}`,
    );
    // Its next question comes now, as Start again would bring it. When a run can't start
    // (already running, the day's budget spent) the check stays askable and Start again works.
    await this.begin(userId, idea, 'deep', 'start', false, card.ideaPieceId);
    return this.view(userId, ideaId);
  }

  /**
   * Chunk 10f: the person changes an earlier answer in their own words (the composer agent's
   * correction). The answer is replaced, then a fast pass re-grades what it settled.
   */
  async correct(
    userId: number,
    ideaId: string,
    questionId: string,
    words: unknown,
  ) {
    const answer = typeof words === 'string' ? words.trim() : '';
    if (!answer) throw new BadRequestException('Write the corrected answer.');
    const idea = await this.ownIdea(userId, ideaId);
    const card = (await this.store.questions(ideaId)).find(
      (q) => q.id === questionId,
    );
    const ok = await this.store.correctAnswer(
      ideaId,
      questionId,
      answer.slice(0, INTERVIEW_LIMITS.ANSWER_MAX),
      userId,
    );
    if (!ok) {
      throw new ConflictException(
        "That answer can't be changed here. Refresh to see the latest.",
      );
    }
    this.prdDocument?.afterCorrection?.(ideaId, userId);
    await this.begin(
      userId,
      idea,
      'fast',
      'answer',
      false,
      card?.ideaPieceId,
    ).catch((e) =>
      this.logger.warn(
        `[PRODUCT_HUB_INTERVIEW] correction kept, no run idea=${ideaId}: ${(e as Error)?.message}`,
      ),
    );
    return this.view(userId, ideaId);
  }

  /** The answer is kept first; then a fast pass grades it and asks the next card. */
  private async settle(
    userId: number,
    ideaId: string,
    questionId: string,
    status: 'answered' | 'not_sure' | 'skipped',
    answer: string | null,
    trigger: InterviewTrigger,
    how: { via?: AnswerVia | null; ms?: number | null } = {},
  ) {
    const idea = await this.ownIdea(userId, ideaId);
    const card = (await this.store.questions(ideaId)).find(
      (q) => q.id === questionId,
    );
    const ok = await this.store.settleQuestion(
      ideaId,
      questionId,
      status,
      answer,
      userId,
      how,
    );
    if (!ok) {
      throw new ConflictException(
        'This question was already answered or put away. Refresh to see the latest.',
      );
    }
    await this.afterRound(userId, idea, trigger, card?.ideaPieceId);
    return this.view(userId, ideaId);
  }

  /**
   * Chunk 10q: a fast pass once the round is done. While another card of the round still waits
   * ("Answer one at a time"), nothing runs: the pass grades the whole round together.
   */
  private async afterRound(
    userId: number,
    idea: InterviewIdea,
    trigger: InterviewTrigger,
    ideaPieceId?: string,
  ) {
    const left = (await this.store.questions(idea.id)).filter(
      (q) => q.status === 'asked',
    ).length;
    if (left > 0) return;
    await this.begin(userId, idea, 'fast', trigger, false, ideaPieceId).catch(
      (e) =>
        this.logger.warn(
          `[PRODUCT_HUB_INTERVIEW] answer kept, no run idea=${idea.id}: ${(e as Error)?.message}`,
        ),
    );
  }

  /**
   * Chunk 07: after a card left the owner (passed) or came back answered from someone it was
   * passed to, a quick pass grades and asks the owner's next card. It runs for the idea's owner
   * (their toggle, their budget) and says nothing when it can't start.
   */
  async continueFor(
    ownerUserId: number,
    ideaId: string,
    trigger: InterviewTrigger,
    preferPieceId?: string | null,
  ): Promise<void> {
    try {
      const idea = await this.ownIdea(ownerUserId, ideaId);
      await this.begin(
        ownerUserId,
        idea,
        'fast',
        trigger,
        false,
        preferPieceId,
      );
    } catch (e) {
      this.logger.warn(
        `[PRODUCT_HUB_INTERVIEW] no quick pass idea=${ideaId} trigger=${trigger}: ${(e as Error)?.message}`,
      );
    }
  }

  // ── Runs ─────────────────────────────────────────────────────────────────────

  /**
   * Claims the idea (one running run), checks the toggle and the budget, and calls ally-ai in
   * the background. `strict` throws a person-readable reason when it can't start.
   */
  private async begin(
    userId: number,
    idea: InterviewIdea,
    pass: InterviewPass,
    trigger: InterviewTrigger,
    strict: boolean,
    /** The piece an answer was for (it grades first); otherwise code picks the next piece. */
    preferPieceId?: string | null,
  ): Promise<string | null> {
    const refuse = (message: string) => {
      if (strict) throw new ConflictException(message);
      return null;
    };
    // Every run checks the toggle (rule 8), even when a route already did.
    if (!(await this.hasToggle(userId))) {
      throw new ForbiddenException('The Product Hub is not on for you.');
    }
    // An Opportunity's interview runs only for a section someone added (nothing else is open).
    if (idea.state !== 'in_interview' && idea.state !== 'opportunity') {
      return refuse('Start the interview first.');
    }
    const pieces = await this.interviewPieces(userId, idea.id);
    const opportunityCase = pieces.find((p) => agentOf(p) === 'idea');
    if (!opportunityCase) {
      return refuse(
        'This idea has no Opportunity case yet. Pick a type first.',
      );
    }
    const [questions, conflicts, decisions, takeBacks] = await Promise.all([
      this.store.questions(idea.id),
      this.store.conflicts(idea.id),
      this.decisions(idea.id),
      this.takeBacks(idea.id),
    ]);
    const agentKeys = await this.agentKeys(idea, pieces);
    if (agentKeys && this.personDone(pieces, agentKeys)) {
      const run = await this.writeRest(userId, idea, pieces, trigger, refuse);
      if (run !== undefined) return run;
    }
    const turn = nextPiece(
      this.turns(pieces, questions, conflicts, decisions, takeBacks, agentKeys),
      preferPieceId,
    );
    const piece = turn ? pieces.find((p) => p.id === turn.id) : undefined;
    if (!piece) {
      // Nothing left to ask: what is left may be pieces no agent writes yet, so the idea may be
      // an Opportunity already (no piece write will come to say so).
      if (await this.settleOpportunity(idea.id)) return null;
      // Chunk 10s: every needed piece is agreed; it waits for its owner to accept in the chat.
      if (await this.opportunityPending(idea.id)) {
        return refuse(
          'Everything this idea needs is agreed. It is with the product owner, who decides.',
        );
      }
      return refuse(
        opportunityCase.state === 'locked'
          ? 'Every piece the agents interview is locked or waiting. There is nothing left to ask.'
          : 'The Opportunity case is locked. There is nothing left to ask.',
      );
    }
    const agent = agentOf(piece) as InterviewAgent;
    await this.store.reapStale(
      idea.id,
      new Date(Date.now() - INTERVIEW_LIMITS.STALE_RUN_MS),
    );
    const cap =
      pass === 'deep'
        ? INTERVIEW_LIMITS.DEEP_CAP_USD
        : INTERVIEW_LIMITS.FAST_CAP_USD;
    const spent = await this.store.spentSince(userId, istDayStart(new Date()));
    if (spent + cap > INTERVIEW_LIMITS.DAILY_CAP_USD) {
      return refuse(
        "Today's interview budget is spent. Your answers are kept; the agent carries on tomorrow.",
      );
    }
    const runId = await this.store.insertRun({
      ideaId: idea.id,
      ideaPieceId: piece.id,
      pass,
      trigger,
      startedByUserId: userId,
      capUsd: cap,
    });
    if (!runId) return refuse('The agent is already working on this idea.');

    let body: InterviewRunRequest;
    try {
      body = await this.request(runId, pass, cap, agent, idea, {
        // 12-23: the short interview reads the person's words and asks first; research follows.
        askFirst: agent === 'idea' && !!agentKeys?.get(piece.id),
        researchUnderWay: await this.lookingUp(idea.id),
        searchAsked: !!askedForSearch(
          await wordsSinceLastRun(this.store, idea, {
            id: runId,
            createdAt: new Date(),
          }),
        ),
      });
    } catch (e) {
      await this.finish(runId, null, (e as Error)?.message ?? 'failed');
      return refuse("The agent couldn't start. Try again in a minute.");
    }
    // In the background: the person sees "researching" and the card appears when it is ready.
    void this.ai
      .run(body)
      .then(async (res) => {
        await this.finish(runId, res, null);
        await this.askWhenSilent(userId, idea.id, piece.id, runId, res);
      })
      .catch((e) => this.finish(runId, null, (e as Error)?.message ?? 'failed'))
      .then(() => this.carryOn(userId, idea.id, piece.id, runId));
    this.logger.info(
      `[PRODUCT_HUB_INTERVIEW] run=${runId} idea=${idea.id} piece=${piece.piece.key} pass=${pass} trigger=${trigger}`,
    );
    return runId;
  }

  private async finish(
    runId: string,
    res: InterviewRunResult | null,
    error: string | null,
  ): Promise<void> {
    try {
      await this.store.finishRun(runId, {
        status: res?.status ?? 'failed',
        costUsd: Number(res?.estimated_cost_usd) || 0,
        steps: (res?.steps ?? []).slice(0, 40).map((s) => ({
          name: s.name,
          status: s.status,
          ms: s.ms,
          costUsd: s.cost_usd,
          model: s.model,
          error: s.error ?? null,
          log: compactStepLog(s.log),
        })),
        outcome: res?.outcome ?? null,
        error: (error ?? res?.error ?? null)?.slice(0, 1000) ?? null,
      });
    } catch (e) {
      this.logger.error(
        `[PRODUCT_HUB_INTERVIEW] could not finish run=${runId}: ${(e as Error)?.message}`,
      );
    }
  }

  /**
   * 12-11 prod: a run whose plan meant to ask an open check but asked nothing (the question
   * drafter failed, or every draft was refused) leaves the owner a plain card in code's words, so
   * an open check is never stranded with nothing to answer. It passes the same checks as any card
   * (checkQuestion: never past ASKS_PER_CHECK, never a near-repeat). Says nothing when it can't.
   */
  private async askWhenSilent(
    userId: number,
    ideaId: string,
    pieceId: string,
    runId: string,
    res: InterviewRunResult | null,
  ): Promise<void> {
    try {
      const keys = silentAsks(res);
      if (!keys.length) return;
      const questions = await this.store.questions(ideaId);
      if (questions.some((q) => q.status === 'asked')) return;
      const piece = (await this.interviewPieces(userId, ideaId)).find(
        (p) => p.id === pieceId,
      );
      if (!piece || piece.state !== 'open') return;
      const idea = await this.ownIdea(userId, ideaId);
      const agentKeys = await this.agentKeys(idea, [piece]);
      for (const key of keys) {
        if (agentKeys?.get(pieceId)?.includes(key)) continue;
        const c = piece.criteria.find(
          (x) => x.key === key && x.required && x.verdict !== 'met',
        );
        if (!c) continue;
        const checked = checkQuestion(
          {
            criterionKeys: [key],
            text: silentQuestion(c.label),
            why: `${c.check} ${DEMOTED_CONFIRM_REASON}`.trim(),
            format: HUB_OPEN_FORMAT,
          },
          [key],
          cardsOf(questions, pieceId),
        );
        if (!checked.ok) continue;
        const { to } = await routeCard(this.store, (x) => this.hasToggle(x), {
          ideaPieceId: pieceId,
          ownerUserId: idea.ownerUserId,
          keys: [key],
        });
        const id = await this.store.insertQuestion({
          ideaId,
          ideaPieceId: pieceId,
          runId,
          criterionKeys: checked.question.criterionKeys,
          text: checked.question.text,
          why: checked.question.why,
          researchNote: null,
          format: HUB_OPEN_FORMAT,
          options: [],
          multi: false,
          sources: [],
          noOptionsReason: DEMOTED_CONFIRM_REASON,
          passTo: to,
        });
        if (!id) return;
        this.logger.info(
          `[PRODUCT_HUB_INTERVIEW] asked by code run=${runId} idea=${ideaId} checks=${key} (the run asked nothing)`,
        );
        return;
      }
    } catch (e) {
      this.logger.warn(
        `[PRODUCT_HUB_INTERVIEW] no fallback card idea=${ideaId}: ${(e as Error)?.message}`,
      );
    }
  }

  /**
   * Chunk 09: after a run, when it left nothing waiting for the owner (its piece locked, or every
   * open check waits on someone), the next piece's interview starts with a deep pass. Only a
   * different piece: a piece never chains to itself. Says nothing when it can't.
   */
  private async carryOn(
    userId: number,
    ideaId: string,
    lastPieceId: string,
    runId?: string,
  ): Promise<void> {
    try {
      const idea = await this.ownIdea(userId, ideaId);
      if (idea.state !== 'in_interview' && idea.state !== 'opportunity') return;
      const [questions, conflicts, pieces, decisions, takeBacks] =
        await Promise.all([
          this.store.questions(ideaId),
          this.store.conflicts(ideaId),
          this.interviewPieces(userId, ideaId),
          this.decisions(ideaId),
          this.takeBacks(ideaId),
        ]);
      const agentKeys = await this.agentKeys(idea, pieces);
      if (agentKeys && this.personDone(pieces, agentKeys)) {
        if (checksToWrite(pieces).length) {
          await this.begin(userId, idea, 'fast', 'start', false);
          return;
        }
      }
      if (questions.some((q) => q.status === 'asked')) return;
      const turns = this.turns(
        pieces,
        questions,
        conflicts,
        decisions,
        takeBacks,
        agentKeys,
      );
      const last = turns.find((t) => t.id === lastPieceId);
      const lastStillAsks =
        last?.state === 'open' &&
        last.gaps.some((k) => !last.blocked.includes(k));
      if (lastStillAsks) {
        // 12-25: what it asked went to someone Settings names, so the owner's own checks go on.
        if (questions.some((q) => q.runId === runId && q.status === 'passed'))
          await this.begin(userId, idea, 'fast', 'pass', false, lastPieceId);
        return;
      }
      const next = nextPiece(turns);
      if (!next) {
        await this.settleOpportunity(ideaId);
        return;
      }
      if (next.id === lastPieceId) return;
      if (!next.gaps.some((k) => !next.blocked.includes(k))) return;
      await this.begin(userId, idea, 'deep', 'start', false, next.id);
    } catch (e) {
      this.logger.warn(
        `[PRODUCT_HUB_INTERVIEW] no next piece idea=${ideaId}: ${(e as Error)?.message}`,
      );
    }
  }

  // ── 12-22: the short interview ───────────────────────────────────────────────

  /**
   * The checks the agent writes, by piece, when this idea gets the short interview; else null
   * (no writer bound, an Opportunity's added section, or a case without the person's checks).
   */
  private async agentKeys(
    idea: InterviewIdea,
    pieces: ViewPiece[],
  ): Promise<Map<string, string[]> | null> {
    if (!this.writer) return null;
    const [reopened, limits, questions, runs] = await Promise.all([
      this.store.reopens?.(idea.id).catch(() => []) ?? [],
      this.store.questionLimits?.() ?? null,
      this.store.questions(idea.id),
      this.store.runs(idea.id, 1),
    ]);
    return agentKeysOf(
      idea.state,
      pieces,
      reopened,
      limits && { limits, questions, lastRunAt: runs[0]?.createdAt ?? null },
    );
  }

  /** Every check the person is asked is clear, on every open piece the idea needs. */
  private personDone(
    pieces: ViewPiece[],
    agentKeys: Map<string, string[]>,
  ): boolean {
    return pieces
      .filter(
        (p) =>
          p.state === 'open' && (agentOf(p) === 'idea' || p.needed === true),
      )
      .every((p) =>
        p.criteria.every(
          (c) =>
            !c.required ||
            c.verdict === 'met' ||
            !!agentKeys.get(p.id)?.includes(c.key),
        ),
      );
  }

  /**
   * The Hub's tick: an interview whose person's checks are clear but whose rest was never written
   * (one under way before 12-22, or cut by a release). A failed one is `restartFailedRuns`' job.
   */
  private async writeRestIfDue(
    ownerUserId: number,
    ideaId: string,
  ): Promise<boolean> {
    if (!this.writer) return false;
    try {
      const idea = await this.ownIdea(ownerUserId, ideaId);
      const [last] = await this.store.runs(ideaId, 1);
      if (!last || last.status !== 'finished') return false;
      const pieces = await this.interviewPieces(ownerUserId, ideaId);
      const agentKeys = await this.agentKeys(idea, pieces);
      if (
        !agentKeys ||
        !this.personDone(pieces, agentKeys) ||
        !checksToWrite(pieces).length
      )
        return false;
      return !!(await this.begin(ownerUserId, idea, 'fast', 'start', false));
    } catch (e) {
      this.logger.warn(
        `[PRODUCT_HUB_INTERVIEW] rest not written idea=${ideaId}: ${(e as Error)?.message}`,
      );
      return false;
    }
  }

  /**
   * The person's checks are clear: the agent writes every other part, in the background. It holds
   * the idea as any run does (one at a time, the day's budget, restarted when it fails). Undefined
   * when there is nothing left to write.
   */
  private async writeRest(
    userId: number,
    idea: InterviewIdea,
    pieces: ViewPiece[],
    trigger: InterviewTrigger,
    refuse: (message: string) => null,
  ): Promise<string | null | undefined> {
    if (!checksToWrite(pieces).length) return undefined;
    await this.store.reapStale(
      idea.id,
      new Date(Date.now() - INTERVIEW_LIMITS.STALE_RUN_MS),
    );
    // 12-23: the parts are written from what research finds, so they wait for it. Its end starts
    // them (`carryOn`), or the Hub's tick does.
    if (await this.lookingUp(idea.id)) {
      return refuse(
        'The agent is still looking things up. It writes the rest when that is done.',
      );
    }
    const cap = INTERVIEW_WRITER_LIMITS.CAP_USD;
    const spent = await this.store.spentSince(userId, istDayStart(new Date()));
    if (spent + cap > INTERVIEW_LIMITS.DAILY_CAP_USD) {
      return refuse(
        "Today's interview budget is spent. Your answers are kept; the agent carries on tomorrow.",
      );
    }
    const runId = await this.store.insertRun({
      ideaId: idea.id,
      ideaPieceId: pieces.find((p) => p.piece.key === INTERVIEW_PIECE_KEY)!.id,
      pass: 'fast',
      trigger,
      startedByUserId: userId,
      capUsd: cap,
    });
    if (!runId) return refuse('The agent is already working on this idea.');
    void this.runWriter(runId, idea, pieces)
      .then((res) => this.finish(runId, res, null))
      .catch((e) => this.finish(runId, null, (e as Error)?.message ?? 'failed'))
      .then(() => this.settleOpportunity(idea.id))
      .catch(() => undefined);
    return runId;
  }

  /** Whether a run is still looking things up behind a question it asked. */
  private async lookingUp(ideaId: string): Promise<boolean> {
    return (await this.store.runs(ideaId, 5)).some(
      (r) => r.status === 'researching',
    );
  }

  private async runWriter(
    runId: string,
    idea: InterviewIdea,
    pieces: ViewPiece[],
  ): Promise<InterviewRunResult> {
    const started = Date.now();
    // Cards asked before 12-22 about what the agent now writes are put away.
    await this.store.withdrawAsked(idea.id);
    const checks = checksToWrite(pieces);
    const [linked, questions, research, conflicts, composer, strategy, runs] =
      await Promise.all([
        this.store.linked(idea.id),
        this.store.questions(idea.id),
        this.store.research(idea.id),
        this.store.conflicts(idea.id),
        this.store.composerWords?.(idea.id, idea.ownerUserId).catch(() => []) ??
          [],
        // The strategy is what a conflict is found in: without it the pass fails and is retried.
        this.strategy.statements(),
        this.store.runs(idea.id, 10),
      ]);
    const looked = (
      await Promise.all(
        runs
          .filter((r) => r.pass === 'deep')
          .slice(0, 2)
          .map((r) => this.store.seenSources(r.id).catch(() => [])),
      )
    ).flat();
    const sources = writerSources(
      buildSources({
        idea,
        composer,
        linked,
        questions,
        research,
        ownerUserId: idea.ownerUserId,
        strategy: strategy.statements,
        conflicts,
      }),
      looked,
      strategy.statements,
    );
    const prompt = writerPrompt({ title: idea.title, checks, pieces, sources });
    const definitions = await this.definitions?.forIdea(idea.id, 'opportunity');
    let cost = 0;
    let model: string | null = null;
    let best: ReturnType<typeof readWriter> = null;
    for (let n = 0; n < INTERVIEW_WRITER_LIMITS.MAX_CALLS; n++) {
      // The retry only when what is left of the cap covers another call like the first.
      if (n > 0 && cost * 2 > INTERVIEW_WRITER_LIMITS.CAP_USD) break;
      const out = await this.writer!.write({
        ...prompt,
        ideaId: idea.id,
        definitions: definitions?.text,
        ...(n > 0
          ? {
              feedback:
                best?.problems.join('\n') || 'The answer was not valid JSON.',
            }
          : {}),
      });
      cost += out.costUsd;
      model = out.model;
      const read = readWriter(out.text, checks, sources);
      if (read && (!best || read.problems.length < best.problems.length))
        best = read;
      if (best && !best.problems.length) break;
    }
    if (!best) throw new Error('The writer did not answer in JSON.');
    // Conflicts an earlier interview raised with the strategy owner, still undecided, are marked too.
    const parts = withConflicts(
      best.parts,
      best.parts.some((p) => p.state === 'conflict')
        ? []
        : conflicts
            .filter((c) =>
              ['open', 'not_filed', 'not_sure', 'skipped'].includes(c.status),
            )
            .map((c) => ({ statement: c.statement, reason: c.reason })),
      checks,
    );
    if (definitions) await this.store.setFitRemark?.(idea.id, best.remark);
    const kept = await this.pieces.recordAgentWritten(idea.id, parts);
    const count = (state: string) =>
      parts.filter((p) => p.state === state).length;
    this.logger.info(
      `[PRODUCT_HUB_INTERVIEW] rest written run=${runId} idea=${idea.id} kept=${kept} open=${count('open')} conflicts=${count('conflict')} dropped=${best.problems.length} cost=${cost.toFixed(4)}`,
    );
    return {
      status: 'finished',
      estimated_cost_usd: cost,
      steps: [
        {
          name: 'write_rest',
          status: 'done',
          ms: Date.now() - started,
          cost_usd: cost,
          model,
          log: [
            {
              kept,
              open: count('open'),
              conflicts: count('conflict'),
              dropped: best.problems.length,
              definitions: definitions?.version ?? null,
              fits: !best.remark,
            },
          ],
        },
      ],
      outcome: { written: kept, open: count('open') },
    } as InterviewRunResult;
  }

  /** The owner puts a part the agent wrote in their own words. */
  async correctWritten(
    userId: number,
    ideaId: string,
    ideaPieceId: string,
    criterionKey: string,
    words: unknown,
  ): Promise<{ parts: DraftPart[] }> {
    if (!(await this.hasToggle(userId))) {
      throw new ForbiddenException('The Product Hub is not on for you.');
    }
    await this.ownIdea(userId, ideaId);
    return {
      parts: await this.pieces.correctAgentWritten(
        userId,
        ideaId,
        ideaPieceId,
        criterionKey,
        words,
      ),
    };
  }

  // ── Chunk 09: conflicts with the strategy ────────────────────────────────────

  /**
   * Copies back what the strategy owner did with this idea's conflict cards. An answer becomes
   * evidence (a source the critic may quote) and starts a quick pass on Strategy fit. Not sure and
   * Skip keep the check waiting (no decision yet); a card the Strategy Agent retired releases it.
   * The conflict is never raised twice for the same statement.
   */
  async syncConflicts(idea: InterviewIdea): Promise<number> {
    const open = (await this.store.conflicts(idea.id)).filter(
      (c) => c.status === 'open' && c.strategyQuestionId,
    );
    let settled = 0;
    let pieceId: string | null = null;
    for (const c of open) {
      const out = await this.strategy.cardOutcome(c.strategyQuestionId!);
      if (!out || out.status === 'bench' || out.status === 'live') continue;
      const status =
        out.status === 'superseded'
          ? ('withdrawn' as const)
          : out.status === 'answered'
            ? ('answered' as const)
            : out.status;
      await this.store.updateConflict(c.id, {
        status,
        answer: out.answer,
        answerId: out.answerId,
        answeredAt: out.at ?? new Date(),
      });
      settled += 1;
      pieceId = c.ideaPieceId;
    }
    if (settled) {
      this.logger.info(
        `[PRODUCT_HUB_INTERVIEW] conflicts settled idea=${idea.id} n=${settled}`,
      );
      await this.continueFor(idea.ownerUserId, idea.id, 'answer', pieceId);
    }
    return settled;
  }

  /**
   * The Hub's 15-minute tick: ideas In interview with no run running, whose owner holds
   * PRODUCT_HUB, return to being an Opportunity when nothing they need is left to write (one a
   * reopen moved back). Chunk 10s: it never makes a new one; an idea whose needed pieces are all
   * locked waits for its owner to accept in the chat. Code only, no model call.
   */
  async settleAllOpportunities(): Promise<number> {
    let n = 0;
    for (const {
      ideaId,
      ownerUserId,
    } of (await this.store.idleInterviewIdeas?.()) ?? []) {
      if (!(await this.hasToggle(ownerUserId))) continue;
      if (await this.writeRestIfDue(ownerUserId, ideaId)) continue;
      if (await this.settleOpportunity(ideaId)) n += 1;
    }
    if (n) {
      this.logger.info(`[PRODUCT_HUB_INTERVIEW] opportunities settled n=${n}`);
    }
    return n;
  }

  /**
   * The Hub's 15-minute tick: a run that errored, or that a release cut (`reapStale` marks it
   * failed), leaves the idea with no next question. Restart it with a deep pass when its owner
   * holds PRODUCT_HUB and a piece still has a check that can be asked. At most two restarts in a
   * row (`FAILED_RUNS_BEFORE_GIVING_UP`); after that the idea page's Start again is the way.
   */
  async restartFailedRuns(): Promise<number> {
    await this.store.reapAllStale?.(
      new Date(Date.now() - INTERVIEW_LIMITS.STALE_RUN_MS),
    );
    let n = 0;
    for (const {
      ideaId,
      ownerUserId,
      failedInRow,
    } of (await this.store.failedLastRunIdeas?.()) ?? []) {
      if (failedInRow >= INTERVIEW_LIMITS.FAILED_RUNS_BEFORE_GIVING_UP)
        continue;
      if (!(await this.hasToggle(ownerUserId))) continue;
      try {
        const idea = await this.ownIdea(ownerUserId, ideaId);
        const [questions, conflicts, pieces, decisions, takeBacks] =
          await Promise.all([
            this.store.questions(ideaId),
            this.store.conflicts(ideaId),
            this.interviewPieces(ownerUserId, ideaId),
            this.decisions(ideaId),
            this.takeBacks(ideaId),
          ]);
        const agentKeys = await this.agentKeys(idea, pieces);
        const next = nextPiece(
          this.turns(
            pieces,
            questions,
            conflicts,
            decisions,
            takeBacks,
            agentKeys,
          ),
        );
        const writes =
          !!agentKeys &&
          this.personDone(pieces, agentKeys) &&
          checksToWrite(pieces).length > 0;
        if (
          !next ||
          (!writes && !next.gaps.some((k) => !next.blocked.includes(k)))
        )
          continue;
        const runId = await this.begin(
          ownerUserId,
          idea,
          'deep',
          'retry',
          false,
          next.id,
        );
        if (runId) {
          n += 1;
          this.logger.info(
            `[PRODUCT_HUB_INTERVIEW] restarted failed run idea=${ideaId} run=${runId} failedInRow=${failedInRow}`,
          );
        }
      } catch (e) {
        this.logger.warn(
          `[PRODUCT_HUB_INTERVIEW] failed run not restarted idea=${ideaId}: ${(e as Error)?.message}`,
        );
      }
    }
    return n;
  }

  /** Chunk 10s: ready, waiting for its owner to accept. False when it can't be read. */
  private async opportunityPending(ideaId: string): Promise<boolean> {
    try {
      return (await this.pieces.opportunityPending?.(ideaId)) ?? false;
    } catch {
      return false;
    }
  }

  private async settleOpportunity(ideaId: string): Promise<boolean> {
    try {
      return await this.pieces.settleOpportunity(ideaId);
    } catch (e) {
      this.logger.warn(
        `[PRODUCT_HUB_INTERVIEW] opportunity not settled idea=${ideaId}: ${(e as Error)?.message}`,
      );
      return false;
    }
  }

  /** The Hub's 15-minute tick: every idea with a conflict card still out. */
  async syncAllConflicts(): Promise<number> {
    let n = 0;
    for (const {
      ideaId,
      ownerUserId,
    } of await this.store.ideasWithOpenConflicts()) {
      // Nothing runs for anyone without the toggle (rule 9).
      if (!(await this.hasToggle(ownerUserId))) continue;
      const idea = await this.store.idea(ideaId);
      if (idea) n += await this.syncConflicts(idea).catch(() => 0);
    }
    return n;
  }

  /** The run request: prompts, models, prices, token. Throws when a prompt is missing. */
  private async request(
    runId: string,
    pass: InterviewPass,
    capUsd: number,
    agent: InterviewAgent,
    idea: InterviewIdea,
    how: { askFirst: boolean; researchUnderWay: boolean; searchAsked: boolean },
  ): Promise<InterviewRunRequest> {
    // 12-23: every role reads the definitions the idea started with.
    const definitions = await this.definitions?.forIdea(idea.id, 'opportunity');
    const spec = INTERVIEW_AGENT_SPECS[agent];
    const prompts = AGENT_PROMPTS[agent];
    const questions = await this.role(
      spec.questionsTaskId,
      prompts.questions,
      QUESTIONS_SCHEMA.name,
      QUESTIONS_SCHEMA.schema,
      // Chunk 10q: Gemini 3's thinking counts in the cap; 4000 cut a fast pass's cards off (12-10).
      8000,
    );
    const researcher = await this.role(
      spec.researcherTaskId,
      prompts.researcher,
      prompts.research.name,
      prompts.research.schema,
      3000,
    );
    const critic = await this.role(
      INTERVIEW_TASK_IDS.CRITIC,
      PRODUCT_HUB_GRADE_PIECE.code,
      GRADE_SCHEMA.name,
      GRADE_SCHEMA.schema,
      8000,
    );
    // Grading stays independent of writing by model (ally-ai's `critic_independence: model`):
    // when the critic resolved to the drafter's model (a prompt's own model can do that), it takes
    // the next Hub role model that differs, and gets no backup.
    for (const role of [questions, researcher, critic])
      role.system = withDefinitions(definitions?.text ?? null, role.system);
    if (sameModel(critic.model, questions.model)) {
      const roles = this.models
        ? await this.models.roles()
        : HUB_MODEL_DEFAULTS;
      critic.model =
        [roles.critic, roles.drafter, roles.backup].find(
          (m) => !sameModel(m, questions.model),
        ) ?? critic.model;
      critic.backup_model = null;
    }
    // Chunk 10o: a deep pass may search the web (one search per fact `web-need.rules` lets through;
    // 12-23: so may any pass when the person asked for a search), on the
    // researcher's own prompt and answer schema, on the Gemini model the Strategy Agent's web
    // researcher uses. Off with the Hub setting, or where no Gemini key exists.
    const webTarget =
      (pass === 'deep' || how.searchAsked) && this.web
        ? await this.web.target().catch(() => null)
        : null;
    const webResearcher: InterviewRoleSpec | null = webTarget
      ? {
          ...researcher,
          task_id: INTERVIEW_TASK_IDS.WEB_RESEARCHER,
          model: webTarget.model,
          backup_model: null,
        }
      : null;
    // Only a run that can search is asked what to search for.
    if (webResearcher)
      researcher.system = `${researcher.system}\n\n${HUB_OUTSIDE_FACTS_NOTE}`;
    return {
      run_id: runId,
      pass,
      gateway_url: this.tokens.gatewayUrl(),
      token: this.tokens.sign({
        agent: HUB_GATEWAY_AGENT,
        runId,
        tools: [...HUB_TOOLS, ...spec.extraTools],
      }),
      cap_usd: capUsd,
      prices: modelPrices([
        questions.model,
        questions.backup_model,
        researcher.model,
        researcher.backup_model,
        critic.model,
        critic.backup_model,
        ...(webResearcher ? [webResearcher.model] : []),
      ]),
      roles: {
        questions,
        researcher,
        critic,
        ...(webResearcher ? { web_researcher: webResearcher } : {}),
      },
      research_tools: [
        ...(agent === 'strategy' || agent === 'idea'
          ? [HUB_STRATEGY_TOOL_DEF]
          : []),
        ...HUB_ANSWER_FIRST_TOOL_DEFS,
        ...HUB_RESEARCH_TOOL_DEFS,
        ...HUB_SOURCE_TOOL_DEFS,
      ].map((t) => ({ ...t })),
      settings: {
        agent,
        usage_task: spec.usageTask,
        // 12-17: the critic is independent by model (ally-ai `critic_independence`), whichever
        // providers Settings › Models picks.
        writer_provider: null,
        critic_independence: 'model',
        // 12-15: more room to look further than the sweep (was 8).
        researcher_max_steps: RESEARCHER_MAX_STEPS,
        precheck_max_steps: 5,
        precheck_top: pass === 'deep' ? 4 : 2,
        // Chunk 10q, answer first: every pass researches what is still unresearched (fewer steps
        // on a fast pass), every candidate with a lookup is prechecked, and one round asks up to
        // BATCH_QUESTIONS questions and BATCH_CONFIRMS confirms.
        research_every_pass: true,
        ask_first: how.askFirst,
        research_under_way: how.researchUnderWay,
        fast_researcher_max_steps: 4,
        precheck_owner_only_below: 1.01,
        batch_questions: ANSWER_FIRST.BATCH_QUESTIONS,
        batch_confirms: ANSWER_FIRST.BATCH_CONFIRMS,
        ...(webResearcher
          ? {
              web_searches: WEB_FACTS_PER_RUN,
              web_search_usd: WEB_SEARCH_USD,
              web_note: HUB_WEB_RESEARCH_NOTE,
            }
          : {}),
      },
    };
  }

  private async role(
    taskId: string,
    promptCode: string,
    schemaName: string,
    schema: Record<string, unknown>,
    maxTokens: number,
  ): Promise<InterviewRoleSpec> {
    const system = (await this.prompts.getPromptByCode(promptCode)) ?? '';
    if (!system.trim()) throw new Error(`No text for prompt ${promptCode}.`);
    // Chunk 10q, Google models only: every Hub interview role names its Gemini model, which beats
    // a prompt row's model (the resolver's REQUEST layer). The critic names its own.
    // 12-17: the prompt's model, else Settings › Models' role, else today's; the backup from
    // Settings › Models (none when it is the same model).
    const target = await pickHubModel(this.models, {
      taskId,
      role: taskId === INTERVIEW_TASK_IDS.CRITIC ? 'critic' : 'drafter',
      promptCode,
    });
    return {
      task_id: taskId,
      prompt_code: promptCode,
      system,
      schema_name: schemaName,
      answer_schema: schema,
      model: target.model,
      backup_model: target.backup,
      max_tokens: maxTokens,
    };
  }

  // ── Helpers ──────────────────────────────────────────────────────────────────

  private async hasToggle(userId: number): Promise<boolean> {
    return this.toggles
      .hasToggle(userId, FeatureToggleKey.PRODUCT_HUB)
      .catch(() => false);
  }

  private async ownIdea(
    userId: number,
    ideaId: string,
  ): Promise<InterviewIdea> {
    const idea = await this.store.idea(ideaId);
    if (!idea || idea.ownerUserId !== userId)
      throw new NotFoundException(NOT_FOUND);
    return idea;
  }

  /** Every pinned piece of the idea, in Settings' order. */
  private async allPieces(
    userId: number,
    ideaId: string,
  ): Promise<ViewPiece[]> {
    const view = (await this.pieces.view(
      userId,
      ideaId,
    )) as unknown as PieceView;
    return view.pieces;
  }

  /** The idea's pieces an agent of chunks 06 and 09 interviews, in Settings' order. */
  private async interviewPieces(
    userId: number,
    ideaId: string,
  ): Promise<ViewPiece[]> {
    return (await this.allPieces(userId, ideaId)).filter((p) =>
      isInterviewAgent(agentOf(p)),
    );
  }

  private async decisions(ideaId: string): Promise<BetDecisionRow[]> {
    return this.bets ? this.bets.forIdea(ideaId) : [];
  }

  /** Chunk 10m: checks the owner took back (an older in-memory store has none). */
  private async takeBacks(ideaId: string): Promise<TakeBackFacts[]> {
    // A "Not quite" restarts the check's asks too (prod 12-11).
    const [backs, reopens] = await Promise.all([
      this.store.takeBacks?.(ideaId) ?? Promise.resolve([]),
      this.store.reopens?.(ideaId).catch(() => []) ?? Promise.resolve([]),
    ]);
    return [...(backs ?? []), ...reopensAsTakeBacks(reopens ?? [])];
  }

  /** A piece's checks asked enough that wait for someone who knows (pass or take back). */
  private stuckOf(
    p: ViewPiece,
    cards: QuestionRow[],
    conflicts: ConflictRow[],
    decisions: BetDecisionRow[],
    takeBacks: TakeBackFacts[],
  ): string[] {
    return stuckChecks({
      cards,
      gaps: p.criteria
        .filter((c) => c.required && c.verdict !== 'met')
        .map((c) => c.key),
      since: askAgainSince(decisions, takeBacks, p.id),
      held: [
        ...heldByConflict(conflicts, p.id),
        ...heldByBetDecision(decisions, p.id),
      ],
    });
  }

  /** Each piece as the runner weighs it: its gaps, and which of them can't be asked now. */
  private turns(
    pieces: ViewPiece[],
    questions: QuestionRow[],
    conflicts: ConflictRow[],
    decisions: BetDecisionRow[] = [],
    takeBacks: TakeBackFacts[] = [],
    agentKeys: Map<string, string[]> | null = null,
  ): PieceTurn[] {
    return pieces.map((p) => {
      const cards = cardsOf(questions, p.id);
      const gaps = p.criteria
        .filter((c) => c.required && c.verdict !== 'met')
        .map((c) => c.key);
      return {
        id: p.id,
        agent: agentOf(p),
        needed: p.needed ?? (agentOf(p) === 'idea' ? true : null),
        state: p.state,
        gaps,
        blocked: [
          ...new Set([
            ...askedEnough(
              cards,
              gaps,
              askAgainSince(decisions, takeBacks, p.id),
            ),
            ...passedOut(cards),
            ...heldByConflict(conflicts, p.id),
            ...heldByBetDecision(decisions, p.id),
            // 12-22: never asked; the agent writes them once the person's are clear.
            ...(agentKeys?.get(p.id) ?? []).filter((k) => gaps.includes(k)),
          ]),
        ],
      };
    });
  }
}
