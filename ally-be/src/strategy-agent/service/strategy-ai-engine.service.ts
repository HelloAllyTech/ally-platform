import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import axios, { AxiosError } from 'axios';
import { In, Repository } from 'typeorm';
import { AgentGatewayTokenService } from 'src/agent-gateway/agent-gateway-token.service';
import { AppConfigService } from 'src/config/config.service';
import { modelPrices } from 'src/debrief/util/debrief-budget.util';
import { LoggerService } from 'src/logger/logger.service';
import { STRATEGY_TASK_IDS } from '../constants/strategy-agent.constants';
import { INTERPRET_TOOL } from '../engine/strategy-schemas';
import {
  StrategyAnswerKind,
  StrategyModelRole,
} from '../enum/strategy-agent.enum';
import { StrategyAnswer } from '../entity/strategy-answer.entity';
import { STRATEGY_FAST_WRITE_TOOLS } from '../tools/strategy-gateway-tools.service';
import { useCheaperModels } from '../util/strategy-budget.util';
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

  /** A transport failure (ally-ai down, a timeout, a 5xx) interrupts; the reaper resumes. */
  private async post(body: unknown): Promise<AiRunResult> {
    const { apiUrl, outboundApiKey } = this.config.ai;
    try {
      const res = await axios.post<AiRunResult>(
        `${apiUrl}/api/v1/strategy-agent/runs`,
        body,
        {
          headers: { 'x-api-key': outboundApiKey },
          timeout: AI_RUN_TIMEOUT_MS,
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
