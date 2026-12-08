import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { AgentGatewayTokenService } from 'src/agent-gateway/agent-gateway-token.service';
import { FeatureToggleKey } from 'src/authorization/constants/admin-feature-toggle.constants';
import { FeatureToggleService } from 'src/authorization/service/feature-toggle.service';
import { modelPrices } from 'src/debrief/util/debrief-budget.util';
import { LlmModelTier } from 'src/llm/constants/llm-tier.constants';
import { LlmTargetResolverService } from 'src/llm/service/llm-target-resolver.service';
import { providerForModel } from 'src/llm-agent/service/agent-llm.factory';
import { LoggerService } from 'src/logger/logger.service';
import {
  PRODUCT_HUB_GRADE_PIECE,
  PRODUCT_HUB_INTERVIEW_QUESTIONS,
  PRODUCT_HUB_INTERVIEW_RESEARCHER,
} from 'src/prompt/contracts';
import { PromptSharedService } from 'src/prompt/service/prompt-shared.service';
import { istDayStart } from '../capture/capture.rules';
import { PieceStateService } from '../pieces/piece-state.service';
import {
  INTERVIEW_AI,
  type InterviewAiPort,
  type InterviewRoleSpec,
  type InterviewRunRequest,
  type InterviewRunResult,
} from './interview-ai.client';
import {
  HUB_GATEWAY_AGENT,
  HUB_TOOLS,
  INTERVIEW_LIMITS,
  INTERVIEW_PIECE_KEY,
  INTERVIEW_TASK_IDS,
  type InterviewPass,
  type InterviewTrigger,
} from './interview.constants';
import { HUB_RESEARCH_TOOL_DEFS } from './interview-gateway-tools.service';
import {
  GRADE_SCHEMA,
  QUESTIONS_SCHEMA,
  RESEARCH_SCHEMA,
} from './interview.schemas';
import { askedEnough, passedOut } from './interview.rules';
import {
  INTERVIEW_STORE,
  type InterviewIdea,
  type InterviewStorePort,
} from './interview.store';

const NOT_FOUND = "We couldn't find that idea.";

/** The pieces view's shape, as far as the interview reads it. */
export interface PieceView {
  pieces: {
    id: string;
    piece: { key: string; name: string };
    state: 'open' | 'locked';
    criteria: {
      key: string;
      label: string;
      check: string;
      required: boolean;
      evidenceRule: string;
      verdict: 'met' | 'partly_met' | 'missing';
      shortfall: string | null;
    }[];
  }[];
}

/** A critic model on another provider than the drafter's (CONTEXT rule 10 of the port). */
const OTHER_PROVIDER_CRITIC: Record<string, string> = {
  openai: 'gemini-2.5-flash',
  gemini: 'gpt-4.1-mini',
  anthropic: 'gpt-4.1-mini',
};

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
  ) {}

  // ── Reads ────────────────────────────────────────────────────────────────────

  async view(userId: number, ideaId: string) {
    const idea = await this.ownIdea(userId, ideaId);
    await this.store.reapStale(
      ideaId,
      new Date(Date.now() - INTERVIEW_LIMITS.STALE_RUN_MS),
    );
    const piece = await this.piece(userId, ideaId);
    const [questions, research, runs] = await Promise.all([
      this.store.questions(ideaId),
      this.store.research(ideaId),
      this.store.runs(ideaId, 1),
    ]);
    const last = runs[0] ?? null;
    const labelOf = new Map(
      (piece?.criteria ?? []).map((c) => [c.key, c.label] as const),
    );
    const card = (q: (typeof questions)[number]) => ({
      id: q.id,
      text: q.text,
      why: q.why,
      researchNote: q.researchNote,
      format: q.format,
      options: q.options,
      checks: q.criterionKeys.map((k) => ({
        key: k,
        label: labelOf.get(k) ?? k,
      })),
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
    const current = questions.find((q) => q.status === 'asked');
    const gaps = (piece?.criteria ?? [])
      .filter((c) => c.required && c.verdict !== 'met')
      .map((c) => c.key);
    const out = passedOut(questions);
    const enough = askedEnough(questions, gaps).filter((k) => !out.includes(k));
    const lastOn = (k: string) =>
      [...questions]
        .reverse()
        .find((q) => q.status !== 'withdrawn' && q.criterionKeys.includes(k));
    return {
      ideaId,
      ideaState: idea.state,
      piece: piece
        ? {
            id: piece.id,
            name: piece.piece.name,
            state: piece.state,
            checks: piece.criteria.length,
            met: piece.criteria.filter((c) => c.verdict === 'met').length,
          }
        : null,
      /** start: not started; type: no Opportunity case pinned yet; null: under way. */
      waitingFor:
        idea.state !== 'in_interview' && idea.state !== 'opportunity'
          ? ('start' as const)
          : !piece
            ? ('type' as const)
            : null,
      working: last?.status === 'running',
      lastRun: last
        ? {
            pass: last.pass,
            status: last.status,
            error: last.status === 'running' ? null : last.error,
            outcome: last.outcome,
            finishedAt: last.finishedAt,
          }
        : null,
      current: current
        ? {
            ...card(current),
            // Asked before in other words: offer passing it first (chunk 07).
            passFirst: current.criterionKeys.some(
              (k) =>
                questions.filter(
                  (q) =>
                    q.status !== 'withdrawn' && q.criterionKeys.includes(k),
                ).length >= INTERVIEW_LIMITS.ASKS_PER_CHECK,
            ),
          }
        : null,
      /** Cards out with someone (chunk 07); `sentBack` when one came back to the owner. */
      passed: questions
        .filter((q) => q.status === 'passed')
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
      stuck: enough
        .map((k) => ({ key: k, label: labelOf.get(k) ?? k, card: lastOn(k) }))
        .filter((x) => !!x.card)
        .map((x) => ({
          key: x.key,
          label: x.label,
          questionId: x.card!.id,
          text: x.card!.text,
        })),
      history: questions
        .filter((q) => q.status !== 'asked' && q.status !== 'passed')
        .reverse()
        .map(card),
      research: research.map((r) => ({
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

  async answer(
    userId: number,
    ideaId: string,
    questionId: string,
    words: unknown,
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
    );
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

  /** The answer is kept first; then a fast pass grades it and asks the next card. */
  private async settle(
    userId: number,
    ideaId: string,
    questionId: string,
    status: 'answered' | 'not_sure' | 'skipped',
    answer: string | null,
    trigger: InterviewTrigger,
  ) {
    const idea = await this.ownIdea(userId, ideaId);
    const ok = await this.store.settleQuestion(
      ideaId,
      questionId,
      status,
      answer,
      userId,
    );
    if (!ok) {
      throw new ConflictException(
        'This question was already answered or put away. Refresh to see the latest.',
      );
    }
    await this.begin(userId, idea, 'fast', trigger, false).catch((e) =>
      this.logger.warn(
        `[PRODUCT_HUB_INTERVIEW] answer kept, no run idea=${ideaId}: ${(e as Error)?.message}`,
      ),
    );
    return this.view(userId, ideaId);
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
  ): Promise<void> {
    try {
      const idea = await this.ownIdea(ownerUserId, ideaId);
      await this.begin(ownerUserId, idea, 'fast', trigger, false);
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
  ): Promise<string | null> {
    const refuse = (message: string) => {
      if (strict) throw new ConflictException(message);
      return null;
    };
    // Every run checks the toggle (rule 8), even when a route already did.
    if (!(await this.hasToggle(userId))) {
      throw new ForbiddenException('The Product Hub is not on for you.');
    }
    if (idea.state !== 'in_interview') {
      return refuse('Start the interview first.');
    }
    const piece = await this.piece(userId, idea.id);
    if (!piece) {
      return refuse(
        'This idea has no Opportunity case yet. Pick a type first.',
      );
    }
    if (piece.state === 'locked') {
      return refuse(
        'The Opportunity case is locked. There is nothing left to ask.',
      );
    }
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
      body = await this.request(runId, pass, cap);
    } catch (e) {
      await this.finish(runId, null, (e as Error)?.message ?? 'failed');
      return refuse("The agent couldn't start. Try again in a minute.");
    }
    // In the background: the person sees "researching" and the card appears when it is ready.
    void this.ai
      .run(body)
      .then((res) => this.finish(runId, res, null))
      .catch((e) =>
        this.finish(runId, null, (e as Error)?.message ?? 'failed'),
      );
    this.logger.info(
      `[PRODUCT_HUB_INTERVIEW] run=${runId} idea=${idea.id} pass=${pass} trigger=${trigger}`,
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

  /** The run request: prompts, models, prices, token. Throws when a prompt is missing. */
  private async request(
    runId: string,
    pass: InterviewPass,
    capUsd: number,
  ): Promise<InterviewRunRequest> {
    const questions = await this.role(
      INTERVIEW_TASK_IDS.QUESTIONS,
      PRODUCT_HUB_INTERVIEW_QUESTIONS.code,
      QUESTIONS_SCHEMA.name,
      QUESTIONS_SCHEMA.schema,
      4000,
    );
    const researcher = await this.role(
      INTERVIEW_TASK_IDS.RESEARCHER,
      PRODUCT_HUB_INTERVIEW_RESEARCHER.code,
      RESEARCH_SCHEMA.name,
      RESEARCH_SCHEMA.schema,
      3000,
    );
    const critic = await this.role(
      INTERVIEW_TASK_IDS.CRITIC,
      PRODUCT_HUB_GRADE_PIECE.code,
      GRADE_SCHEMA.name,
      GRADE_SCHEMA.schema,
      4000,
    );
    const writerProvider = providerForModel(questions.model);
    if (writerProvider && providerForModel(critic.model) === writerProvider) {
      critic.model = OTHER_PROVIDER_CRITIC[writerProvider] ?? critic.model;
      critic.backup_model = null;
    }
    return {
      run_id: runId,
      pass,
      gateway_url: this.tokens.gatewayUrl(),
      token: this.tokens.sign({
        agent: HUB_GATEWAY_AGENT,
        runId,
        tools: HUB_TOOLS,
      }),
      cap_usd: capUsd,
      prices: modelPrices([
        questions.model,
        questions.backup_model,
        researcher.model,
        researcher.backup_model,
        critic.model,
        critic.backup_model,
      ]),
      roles: { questions, researcher, critic },
      research_tools: HUB_RESEARCH_TOOL_DEFS.map((t) => ({ ...t })),
      settings: {
        writer_provider: writerProvider ?? null,
        researcher_max_steps: 8,
        precheck_max_steps: 5,
        precheck_top: pass === 'deep' ? 4 : 2,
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
    const target = await this.resolver.resolve({
      taskId,
      tier: LlmModelTier.FAST,
      promptCode,
    });
    const backup =
      target.tierModel && target.tierModel !== target.model
        ? target.tierModel
        : null;
    return {
      task_id: taskId,
      prompt_code: promptCode,
      system,
      schema_name: schemaName,
      answer_schema: schema,
      model: target.model,
      backup_model: backup,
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

  private async piece(userId: number, ideaId: string) {
    const view = (await this.pieces.view(
      userId,
      ideaId,
    )) as unknown as PieceView;
    return view.pieces.find((p) => p.piece.key === INTERVIEW_PIECE_KEY) ?? null;
  }
}
