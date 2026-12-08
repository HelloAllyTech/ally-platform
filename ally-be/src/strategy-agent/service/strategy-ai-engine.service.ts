import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import axios, { AxiosError } from 'axios';
import { In, Repository } from 'typeorm';
import { AgentGatewayTokenService } from 'src/agent-gateway/agent-gateway-token.service';
import { AppConfigService } from 'src/config/config.service';
import { modelPrices } from 'src/debrief/util/debrief-budget.util';
import { LoggerService } from 'src/logger/logger.service';
import {
  STRATEGY_BUDGET,
  STRATEGY_FEED,
  STRATEGY_RUNTIME,
  STRATEGY_TASK_IDS,
} from '../constants/strategy-agent.constants';
import {
  EVIDENCE_TOOL,
  INTERPRET_TOOL,
  QUESTIONS_TOOL,
  REVIEW_TOOL,
  REVISION_TOOL,
} from '../engine/strategy-schemas';
import {
  StrategyAnswerKind,
  StrategyJobClass,
  StrategyModelRole,
} from '../enum/strategy-agent.enum';
import { StrategyAnswer } from '../entity/strategy-answer.entity';
import {
  STRATEGY_FAST_WRITE_TOOLS,
  STRATEGY_GATEWAY_AGENT,
  strategyAiDeepTools,
} from '../tools/strategy-gateway-tools.service';
import { StrategyToolsService } from '../tools/strategy-tools.service';
import { jobAllowed, useCheaperModels } from '../util/strategy-budget.util';
import { StrategyAgentSettingsService } from './strategy-agent-settings.service';
import { StrategyFeedService } from './strategy-feed.service';
import { StrategyLlmService } from './strategy-llm.service';
import { StrategyModelService } from './strategy-model.service';
import { StrategyPassesService } from './strategy-passes.service';
import {
  StrategyBudgetStop,
  StrategyRunContext,
  StrategyRunInterrupted,
} from './strategy-run.service';

/** The tools an `ai` fast pass may call: its writes, publishing and progress. Nothing else. */
export const STRATEGY_AI_FAST_TOOLS = [
  ...STRATEGY_FAST_WRITE_TOOLS,
  'publish_version',
  'report_progress',
] as const;

/** One synchronous call per run; ally-ai's own node timeouts sit well inside this. */
const AI_RUN_TIMEOUT_MS = 15 * 60 * 1000;
/** A deep pass or discovery runs longer (research, write, critique, questions); it renews its token. */
const AI_DEEP_RUN_TIMEOUT_MS = 60 * 60 * 1000;

interface AiRunResult {
  status: 'finished' | 'budget_spent' | 'failed';
  steps: Array<Record<string, unknown>>;
  estimated_cost_usd: number;
  refusals: Array<Record<string, unknown>>;
  error?: string | null;
  resumed?: boolean;
}

/**
 * The `ai` engine (LangGraph port chunk 15): runs a kind's graph in ally-ai. ally-be still picks
 * the batch, renders the inputs and finishes the answers, with the same code as the in-process
 * engine, so the two engines differ only in where the model call and its writes run. Every write
 * comes back through the agent gateway with the run's token.
 */
@Injectable()
export class StrategyAiEngineService {
  private readonly logger = LoggerService.getInstance(
    StrategyAiEngineService.name,
  );

  constructor(
    private readonly config: AppConfigService,
    private readonly tokens: AgentGatewayTokenService,
    private readonly settings: StrategyAgentSettingsService,
    private readonly feed: StrategyFeedService,
    private readonly model: StrategyModelService,
    private readonly llm: StrategyLlmService,
    private readonly passes: StrategyPassesService,
    private readonly tools: StrategyToolsService,
    @InjectRepository(StrategyAnswer)
    private readonly answerRows: Repository<StrategyAnswer>,
  ) {}

  async fastPass(ctx: StrategyRunContext): Promise<void> {
    const settings = await this.settings.get();
    const saved = (ctx.run.checkpoint ?? {}) as Record<string, any>;
    let answers: StrategyAnswer[];
    let questionIds: string[];
    let shown: Awaited<ReturnType<StrategyFeedService['live']>>;
    if (saved.aiFast?.allAnswerIds) {
      // A resumed run keeps its batch: ally-ai continues the same thread with it.
      answers = await this.answerRows.find({
        where: { id: In(saved.aiFast.allAnswerIds as string[]) },
      });
      questionIds = saved.aiFast.questionIds ?? [];
      const [live, bench] = await Promise.all([
        this.feed.live(),
        this.feed.bench(20),
      ]);
      shown = [...live, ...bench].filter((q) => questionIds.includes(q.id));
    } else {
      answers = await this.feed.unprocessedAnswers(20);
      if (!answers.length) return;
      const [live, bench] = await Promise.all([
        this.feed.live(),
        this.feed.bench(20),
      ]);
      shown = [...live, ...bench];
      questionIds = shown.map((q) => q.id);
      await ctx.checkpoint({
        engine: 'ai',
        aiFast: {
          answerIds: answers
            .filter((a) => a.kind !== StrategyAnswerKind.SKIP)
            .map((a) => a.id),
          allAnswerIds: answers.map((a) => a.id),
          questionIds,
        },
      });
    }
    const decisive = answers.filter((a) => a.kind !== StrategyAnswerKind.SKIP);

    if (decisive.length) {
      const promptCode = 'strategy_agent_interpreter';
      const target = await this.llm.resolveTarget({
        role: StrategyModelRole.INTERPRETER,
        taskId: STRATEGY_TASK_IDS.INTERPRETER,
        promptCode,
        choices: settings.models,
        cheaper: useCheaperModels(ctx.level),
      });
      const body = {
        run_id: ctx.run.id,
        kind: 'fast',
        gateway_url: this.tokens.gatewayUrl(),
        token: this.tokens.sign({
          agent: 'strategy_agent',
          runId: ctx.run.id,
          tools: STRATEGY_AI_FAST_TOOLS,
        }),
        cap_usd: Math.max(0, ctx.ledger.remainingUsd),
        prices: modelPrices([target.model, target.fallback?.model]),
        roles: {
          interpreter: {
            task_id: STRATEGY_TASK_IDS.INTERPRETER,
            prompt_code: promptCode,
            system: await this.llm.loadPrompt(promptCode),
            schema_name: INTERPRET_TOOL.name,
            answer_schema: INTERPRET_TOOL.input_schema,
            model: target.model,
            backup_model: target.fallback?.model ?? null,
            max_tokens: 6000,
          },
        },
        settings: { recheck_days: settings.recheckDays },
        fast: {
          user: await this.passes.interpreterInput(
            await this.model.snapshot(),
            decisive,
            shown,
          ),
          answer_ids: decisive.map((a) => a.id),
          question_ids: questionIds,
        },
      };
      const result = await ctx.step('ai_fast_pass', async (log) => {
        const res = await this.post(body);
        // Booked from the result even when it stopped: ally-ai spent it.
        ctx.ledger.bookModelSpend(Number(res.estimated_cost_usd) || 0);
        log({
          engine: 'ai',
          status: res.status,
          costUsd: res.estimated_cost_usd,
          resumed: !!res.resumed,
          steps: (res.steps ?? []).map((s) => ({
            name: s.name,
            status: s.status,
            ms: s.ms,
            costUsd: s.cost_usd,
            model: s.model,
          })),
          refusals: (res.refusals ?? []).slice(0, 10),
        });
        return res;
      });
      if (result.status === 'budget_spent') throw new StrategyBudgetStop();
      if (result.status === 'failed') {
        throw new Error(`ai engine: ${result.error ?? 'failed'}`);
      }
    }

    await this.passes.finishAnswers(answers, settings.recheckDays);
  }

  /**
   * A deep pass or discovery on the `ai` engine (chunk 16). ally-ai runs research → write →
   * critique → questions; each phase asks ally-be for its text (`strategy_context`) and writes
   * through the gateway, so the rules stay in ally-be's code. ally-be resolves the models (the
   * critic on a different provider from the writer, rule 10) and does what the in-process pass
   * does around it: the answers counter, the bench refill, re-check postponement, discovery done.
   */
  async deepPass(
    ctx: StrategyRunContext,
    options: { discovery: boolean },
  ): Promise<void> {
    const settings = await this.settings.get();
    const saved = (ctx.run.checkpoint ?? {}) as Record<string, any>;
    const cheaper = saved.aiDeep?.cheaper ?? useCheaperModels(ctx.level);
    if (!saved.aiDeep) {
      if (!options.discovery)
        await this.settings.patchInternal({ answersSinceDeepPass: 0 });
      await ctx.checkpoint({ engine: 'ai', aiDeep: { cheaper } });
    }
    const resolve = (
      role: StrategyModelRole,
      taskId: string,
      promptCode: string,
      avoidProvider?: string,
    ) =>
      this.llm.resolveTarget({
        role,
        taskId,
        promptCode,
        choices: settings.models,
        cheaper,
        avoidProvider,
      });
    const researcher = await resolve(
      StrategyModelRole.RESEARCHER,
      STRATEGY_TASK_IDS.RESEARCHER,
      'strategy_agent_researcher',
    );
    const writer = await resolve(
      StrategyModelRole.WRITER,
      STRATEGY_TASK_IDS.WRITER,
      'strategy_agent_writer',
    );
    const critic = await resolve(
      StrategyModelRole.CRITIC,
      STRATEGY_TASK_IDS.CRITIC,
      'strategy_agent_critic',
      writer.provider,
    );
    const selector = await resolve(
      StrategyModelRole.SELECTOR,
      STRATEGY_TASK_IDS.QUESTIONS,
      'strategy_agent_questions',
    );
    const web = this.llm.webResearchTarget(settings.models, cheaper);

    const role = async (
      taskId: string,
      promptCode: string,
      tool: { name: string; input_schema: Record<string, any> },
      target: { model: string; fallback?: { model: string } | null },
      maxTokens: number,
    ) => ({
      task_id: taskId,
      prompt_code: promptCode,
      system: await this.llm.loadPrompt(promptCode),
      schema_name: tool.name,
      answer_schema: tool.input_schema,
      model: target.model,
      backup_model: target.fallback?.model ?? null,
      max_tokens: maxTokens,
    });
    const roles: Record<string, unknown> = {
      researcher: await role(
        STRATEGY_TASK_IDS.RESEARCHER,
        'strategy_agent_researcher',
        EVIDENCE_TOOL,
        researcher,
        6000,
      ),
      writer: await role(
        STRATEGY_TASK_IDS.WRITER,
        'strategy_agent_writer',
        REVISION_TOOL,
        writer,
        8000,
      ),
      critic: await role(
        STRATEGY_TASK_IDS.CRITIC,
        'strategy_agent_critic',
        REVIEW_TOOL,
        critic,
        8000,
      ),
      selector: await role(
        STRATEGY_TASK_IDS.QUESTIONS,
        'strategy_agent_questions',
        QUESTIONS_TOOL,
        selector,
        STRATEGY_RUNTIME.QUESTIONS_MAX_TOKENS,
      ),
    };
    if (web) {
      roles.web_researcher = await role(
        STRATEGY_TASK_IDS.WEB_RESEARCHER,
        'strategy_agent_web_researcher',
        EVIDENCE_TOOL,
        web,
        6000,
      );
    }
    const models = [researcher, writer, critic, selector, web].flatMap(
      (t: any) => (t ? [t.model, t.fallback?.model] : []),
    );
    const body = {
      run_id: ctx.run.id,
      kind: options.discovery ? 'discovery' : 'deep',
      gateway_url: this.tokens.gatewayUrl(),
      token: this.tokens.sign({
        agent: STRATEGY_GATEWAY_AGENT,
        runId: ctx.run.id,
        tools: strategyAiDeepTools(),
      }),
      cap_usd: Math.max(0, ctx.ledger.remainingUsd),
      prices: modelPrices(models),
      roles,
      settings: { recheck_days: settings.recheckDays },
      deep: {
        research_tools: this.tools.definitions().map((d) => ({
          name: d.name,
          description: d.description,
          input_schema: d.input_schema,
        })),
        research_allowed: jobAllowed(ctx.level, StrategyJobClass.RESEARCH),
        researcher_max_steps: options.discovery
          ? 14
          : STRATEGY_RUNTIME.RESEARCHER_MAX_ITERATIONS,
        precheck_max_steps: 6,
        precheck_top: STRATEGY_FEED.RESEARCH_PRECHECK_TOP,
        web_searches: 5,
        web_search_usd: STRATEGY_BUDGET.WEB_SEARCH_USD,
      },
    };
    const result = await this.runStep(
      ctx,
      'ai_deep_pass',
      body,
      AI_DEEP_RUN_TIMEOUT_MS,
    );
    if (result.status === 'budget_spent') throw new StrategyBudgetStop();
    if (result.status === 'failed') {
      throw new Error(`ai engine: ${result.error ?? 'failed'}`);
    }
    await this.feed.refill();
    await this.passes.postponeAskedRechecks(ctx.run.id);
    if (options.discovery) {
      await this.settings.patchInternal({ discoveryCompletedAt: new Date() });
    }
  }

  private async runStep(
    ctx: StrategyRunContext,
    name: string,
    body: unknown,
    timeoutMs: number,
  ): Promise<AiRunResult> {
    return ctx.step(name, async (log) => {
      const res = await this.post(body, timeoutMs);
      // Booked from the result even when it stopped: ally-ai spent it.
      ctx.ledger.bookModelSpend(Number(res.estimated_cost_usd) || 0);
      log({
        engine: 'ai',
        status: res.status,
        costUsd: res.estimated_cost_usd,
        resumed: !!res.resumed,
        steps: (res.steps ?? []).map((s) => ({
          name: s.name,
          status: s.status,
          ms: s.ms,
          costUsd: s.cost_usd,
          model: s.model,
        })),
        refusals: (res.refusals ?? []).slice(0, 10),
      });
      return res;
    });
  }

  /** A transport failure (ally-ai down, a timeout, a 5xx) interrupts; the reaper resumes. */
  private async post(
    body: unknown,
    timeoutMs = AI_RUN_TIMEOUT_MS,
  ): Promise<AiRunResult> {
    const { apiUrl, outboundApiKey } = this.config.ai;
    try {
      const res = await axios.post<AiRunResult>(
        `${apiUrl}/api/v1/strategy-agent/runs`,
        body,
        {
          headers: { 'x-api-key': outboundApiKey },
          timeout: timeoutMs,
        },
      );
      return res.data;
    } catch (thrown) {
      const status = (thrown as AxiosError)?.response?.status;
      if (status === undefined || status >= 500) {
        throw new StrategyRunInterrupted(
          `ally-ai unreachable (${status ?? (thrown as Error)?.message})`,
        );
      }
      throw new Error(`ally-ai refused the run (${status})`);
    }
  }
}
