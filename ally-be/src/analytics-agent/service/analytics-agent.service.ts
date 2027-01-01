import { BadRequestException, Injectable } from '@nestjs/common';
import axios from 'axios';
import { AppConfigService } from '../../config/config.service';
import { AiService } from '../../ai/service/ai.service';
import { AuditLoggerService } from '../../audit/service/audit-logger.service';
import { LoggerService } from '../../logger/logger.service';
import {
  AGENT_LIMITS,
  DENIED_COLUMNS,
} from '../constants/analytics-agent.constants';
import {
  AnalyticsAgentCatalogResponseDto,
  AnalyticsAgentChartDto,
  AnalyticsAgentChartType,
  AnalyticsAgentOutcome,
  AnalyticsAgentTurnDto,
  AskAnalyticsAgentDto,
  AskAnalyticsAgentResponseDto,
} from '../dto/analytics-agent.dto';
import {
  guardSelectQuery,
  quoteMixedCaseColumns,
} from '../util/sql-guard.util';
import {
  checkTotalsQuery,
  checkTotalsResult,
  TOTALS_ONLY,
  TOTALS_ONLY_RULES,
  totalsLines,
} from '../util/totals-only.util';
import { priceModelCall } from 'src/llm/util/call-price.util';
import { resultFieldsFromRun } from '../util/analytics-agent-result.util';
import { invokeAnalyticalAgent } from './new-analytical-agent.service';
import { SchemaCatalogService } from './schema-catalog.service';
import { SqlExecutorService } from './sql-executor.service';

/**
 * The Skills Store prompts each ally-ai call renders. Sent with the request so
 * ally-ai runs their live versions (text and model) rather than its own files.
 */
export const ANALYTICS_AGENT_PLAN_PROMPT_CODES = [
  'ally_ai_analytics_planner',
] as const;
export const ANALYTICS_AGENT_ANSWER_PROMPT_CODES = [
  'ally_ai_analytics_answer',
] as const;

/** What another agent gets back from a totals-only question. */
export type AnalyticsTotalsAnswer =
  | { ok: true; lines: string[]; sql: string }
  | { ok: false; reason: string };

/** What `askTotalsInDepth` gives: the agent's words about figures checked in code. */
export type AnalyticsDepthAnswer = { costUsd?: number } & (
  | { ok: true; text: string }
  | { ok: false; reason: string }
);

/** The longest one question may take; most take one to two minutes. */
const IN_DEPTH_TIMEOUT_MS = 5 * 60_000;

/** ally-ai's planning response. */
interface AiPlanResponse {
  planner_model: string;
  prompt_version: string;
  plan: {
    intent: 'sql' | 'clarify' | 'refuse';
    sql: string;
    rationale: string;
    message: string;
  };
}

/** ally-ai's narration response. */
interface AiAnswerResponse {
  answer_model: string;
  prompt_version: string;
  result: {
    answer: string;
    chart: {
      type: string;
      x: string;
      y: string;
      group: string;
      x_label: string;
      y_label: string;
      title: string;
    };
    caveats: string[];
    follow_ups: string[];
  };
}

/**
 * The Analytics Agent: one English question in, one answered (or honestly
 * unanswered) turn out.
 *
 * The pipeline is deliberately four separable steps, and this service owns the
 * three that involve the database:
 *
 *   question -> [ally-ai plans] -> [guard] -> [read-only execute] -> [ally-ai narrates]
 *
 * ally-ai never sees a connection string and never chooses what is readable; it
 * sees a catalogue this service rendered and rows this service decided to send.
 * That split is what makes the feature auditable: everything that could expose
 * data is in ally-be, in three files, and the LLM half can be re-prompted or
 * swapped without reopening the security question.
 */
@Injectable()
export class AnalyticsAgentService {
  private readonly logger = LoggerService.getInstance(
    AnalyticsAgentService.name,
  );
  private readonly auditLogger = AuditLoggerService.getInstance();

  constructor(
    private readonly schemaCatalog: SchemaCatalogService,
    private readonly executor: SqlExecutorService,
    private readonly config: AppConfigService,
    private readonly aiService: AiService,
  ) {}

  async ask(
    dto: AskAnalyticsAgentDto,
    userId?: number,
  ): Promise<AskAnalyticsAgentResponseDto> {
    const question = (dto.question ?? '').trim();
    if (!question) throw new BadRequestException('question is required');

    const catalog = await this.schemaCatalog.render();
    // Oldest turns are dropped rather than refused: a long thread should get
    // shallower context, not an error at turn nine.
    const history = (dto.history ?? []).slice(-AGENT_LIMITS.MAX_HISTORY_TURNS);

    const planned = await this.planWithOneRetry(question, catalog, history);
    const { plan, plannerModel, promptVersion } = planned;

    if (plan.intent !== 'sql') {
      return this.emptyResponse({
        question,
        outcome:
          plan.intent === 'clarify'
            ? AnalyticsAgentOutcome.CLARIFY
            : AnalyticsAgentOutcome.REFUSED,
        message: plan.message,
        plannerModel,
        promptVersion,
      });
    }

    const columnNames = (await this.schemaCatalog.getCatalog()).flatMap(
      (table) => table.columns.map((column) => column.name),
    );
    plan.sql = quoteMixedCaseColumns(plan.sql, columnNames);

    const guard = guardSelectQuery(plan.sql);
    if (!guard.ok) {
      // Logged at warn: a rejection is either a prompt that needs tightening or
      // someone probing the boundary, and both are worth seeing in the logs.
      this.logger.warn(
        `analytics agent rejected generated SQL: ${guard.reason} | question="${question}"`,
      );
      void this.audit(userId, {
        outcome: AnalyticsAgentOutcome.REJECTED,
        question,
        sql: plan.sql,
        reason: guard.reason,
      });
      return this.emptyResponse({
        question,
        outcome: AnalyticsAgentOutcome.REJECTED,
        message: `I could not run that safely: ${guard.reason}.`,
        sql: plan.sql,
        rationale: plan.rationale,
        plannerModel,
        promptVersion,
      });
    }

    let result;
    try {
      result = await this.executor.run(guard.sql);
    } catch (error) {
      const detail = this.summariseDbError(error);
      this.logger.error(
        `analytics agent query failed: ${detail} | sql=${guard.sql.replace(/\s+/g, ' ')}`,
      );
      void this.audit(userId, {
        outcome: AnalyticsAgentOutcome.FAILED,
        question,
        sql: guard.sql,
        reason: detail,
      });
      return this.emptyResponse({
        question,
        outcome: AnalyticsAgentOutcome.FAILED,
        message: `The query failed to run: ${detail}`,
        sql: guard.sql,
        rationale: plan.rationale,
        plannerModel,
        promptVersion,
      });
    }

    void this.audit(userId, {
      outcome: AnalyticsAgentOutcome.ANSWER,
      question,
      sql: guard.sql,
      rowCount: result.rows.length,
      durationMs: result.durationMs,
    });

    const narration = await this.narrate({
      question,
      sql: guard.sql,
      columns: result.columns,
      // Only a sample reaches the LLM. The reader gets every capped row in the
      // table; the narrator gets as many as are useful to describe them.
      rows: result.rows.slice(0, AGENT_LIMITS.NARRATION_ROW_LIMIT),
      rowCount: result.rows.length,
      truncated:
        result.truncated ||
        result.rows.length > AGENT_LIMITS.NARRATION_ROW_LIMIT,
      history,
    });

    return {
      outcome: AnalyticsAgentOutcome.ANSWER,
      question,
      message: '',
      answer: narration.result.answer,
      sql: guard.sql,
      rationale: plan.rationale,
      columns: result.columns,
      rows: result.rows,
      rowCount: result.rows.length,
      truncated: result.truncated,
      chart: this.toChartDto(narration.result.chart),
      caveats: narration.result.caveats ?? [],
      followUps: narration.result.follow_ups ?? [],
      durationMs: result.durationMs,
      provenance: {
        plannerModel,
        answerModel: narration.answer_model,
        promptVersion,
      },
    };
  }

  /**
   * A question another agent asks (the Hub's, 12-23): figures about groups, never about a person.
   * The same planner, catalogue, guard and read-only run as `ask`, with the totals-only rules on
   * the query and again on its rows (`totals-only.util.ts`), and another try when the plan breaks one or asks back.
   * No narration: the rows are written out in code, so no model reads them before the checks.
   */
  async askTotals(rawQuestion: string): Promise<AnalyticsTotalsAnswer> {
    const question = (rawQuestion ?? '').trim();
    if (!question) return { ok: false, reason: 'Ask a question first.' };
    const catalog = await this.schemaCatalog.render();
    const columnNames = (await this.schemaCatalog.getCatalog()).flatMap(
      (table) => table.columns.map((column) => column.name),
    );
    const asked = `${question}\n\n${TOTALS_ONLY_RULES}`;
    const history: AnalyticsAgentTurnDto[] = [];
    const refuse = (reason: string, sql?: string): AnalyticsTotalsAnswer => {
      void this.audit(undefined, {
        outcome: AnalyticsAgentOutcome.REJECTED,
        caller: 'agent',
        question,
        sql,
        reason,
      });
      return { ok: false, reason };
    };
    let last = '';
    let sql = '';
    for (let attempt = 0; attempt < TOTALS_ONLY.ATTEMPTS; attempt++) {
      const { plan } = await this.planViaAi(asked, catalog, history);
      if (plan.intent === 'clarify') {
        // Another agent asks: nobody is there to answer, and the question went unanswered.
        last = plan.message || 'The question can be read in several ways.';
        history.push({
          question: asked,
          sql: '',
          answer: `Nobody can answer you. Take the most usual meaning, and name the columns by what they count. You asked: ${last}`,
        });
        continue;
      }
      if (plan.intent !== 'sql')
        return refuse(plan.message || 'Analytics cannot answer that.');
      sql = quoteMixedCaseColumns(plan.sql, columnNames);
      const guard = guardSelectQuery(sql);
      const check = guard.ok ? checkTotalsQuery(guard.sql) : guard;
      last = check.ok ? '' : check.reason;
      if (guard.ok && check.ok) {
        const result = await this.executor
          .run(guard.sql)
          .catch((e) => ({ error: this.summariseDbError(e) }));
        if ('error' in result) last = result.error;
        else {
          const rows = checkTotalsResult(result.columns, result.rows);
          if (rows.ok) {
            void this.audit(undefined, {
              outcome: AnalyticsAgentOutcome.ANSWER,
              caller: 'agent',
              question,
              sql: guard.sql,
              rowCount: result.rows.length,
              durationMs: result.durationMs,
            });
            return {
              ok: true,
              lines: totalsLines(result.columns, result.rows),
              sql: guard.sql,
            };
          }
          last = rows.reason;
        }
      }
      history.push({
        question: asked,
        sql: plan.sql,
        answer: `REJECTED: ${last}. Write a query that avoids this, or return intent="refuse".`,
      });
    }
    return refuse(last, sql);
  }

  /**
   * The same kind of question, put to the analytical agent the dashboard uses (01-01). It reads what
   * the data means before it queries the warehouse and may take several queries and a minute or two;
   * `askTotals` turns a question into one query at once. Totals only all the same: every query and
   * every result is checked in code (`totals-only-guard.util.ts`) before a model reads it.
   */
  async askTotalsInDepth(rawQuestion: string): Promise<AnalyticsDepthAnswer> {
    const question = (rawQuestion ?? '').trim();
    if (!question) return { ok: false, reason: 'Ask a question first.' };
    const stop = new AbortController();
    const timer = setTimeout(() => stop.abort(), IN_DEPTH_TIMEOUT_MS);
    try {
      const run = await invokeAnalyticalAgent(
        question,
        [],
        undefined,
        undefined,
        { totalsOnly: true, signal: stop.signal },
      );
      const fields = resultFieldsFromRun(run);
      const tokens = run.config.tokens;
      const costUsd =
        priceModelCall({
          model: run.config.model,
          inputTokens: tokens?.inputTokens,
          outputTokens: tokens?.outputTokens,
          cachedTokens: tokens?.cachedInputTokens,
        }).usd ?? 0;
      // Without a query that ran, its words are about the data, and no figure of it.
      const ok =
        fields.outcome === AnalyticsAgentOutcome.ANSWER &&
        run.sqlQueries.some((q) => q.status === 'success') &&
        !run.response.needsUserInput;
      void this.audit(undefined, {
        outcome: ok
          ? AnalyticsAgentOutcome.ANSWER
          : AnalyticsAgentOutcome.REJECTED,
        caller: 'agent',
        question,
        sql: run.queries
          .map((q) => q.sql)
          .filter(Boolean)
          .join('\n\n'),
        durationMs: run.durationMs,
      });
      return ok
        ? { ok, text: run.response.response, costUsd }
        : { ok: false, reason: run.response.response, costUsd };
    } finally {
      clearTimeout(timer);
    }
  }

  /** Runs a query `askTotals` answered with again, through the same checks; no model is asked. */
  async repeatTotals(sql: string): Promise<AnalyticsTotalsAnswer> {
    const guard = guardSelectQuery(sql);
    const check = guard.ok ? checkTotalsQuery(guard.sql) : guard;
    if (!guard.ok || !check.ok)
      return { ok: false, reason: check.ok ? '' : check.reason };
    const result = await this.executor
      .run(guard.sql)
      .catch((e) => ({ error: this.summariseDbError(e) }));
    if ('error' in result) return { ok: false, reason: result.error };
    const rows = checkTotalsResult(result.columns, result.rows);
    if (!rows.ok) return { ok: false, reason: rows.reason };
    void this.audit(undefined, {
      outcome: AnalyticsAgentOutcome.ANSWER,
      caller: 'agent',
      question: 'The same figure again',
      sql: guard.sql,
      rowCount: result.rows.length,
      durationMs: result.durationMs,
    });
    return {
      ok: true,
      lines: totalsLines(result.columns, result.rows),
      sql: guard.sql,
    };
  }

  /** The readable catalogue, for the "what can I ask about?" panel. */
  async getCatalog(): Promise<AnalyticsAgentCatalogResponseDto> {
    const tables = await this.schemaCatalog.getCatalog();
    return {
      tables: tables.map((table) => ({
        name: table.name,
        purpose: table.purpose,
        columns: table.columns.map((column) => column.name),
      })),
      deniedColumns: [...DENIED_COLUMNS],
      rowLimit: AGENT_LIMITS.ROW_LIMIT,
    };
  }

  /**
   * Plan, and if the guard refuses the result, plan once more with the refusal
   * as context.
   *
   * One retry, not a loop. Most rejections are a single fixable slip — a denied
   * column used in a COUNT, a trailing second statement — and telling the planner
   * what was wrong fixes them. A loop, by contrast, spends a reader's minute and
   * two more model calls converging on the same refusal, and hides the fact that
   * the question needs rephrasing. The refusal is fed back through the existing
   * history field rather than a new one, so ally-ai's contract stays unchanged.
   */
  private async planWithOneRetry(
    question: string,
    catalog: string,
    history: AnalyticsAgentTurnDto[],
  ): Promise<{
    plan: AiPlanResponse['plan'];
    plannerModel: string;
    promptVersion: string;
  }> {
    const first = await this.planViaAi(question, catalog, history);
    if (first.plan.intent !== 'sql') return this.planResult(first);

    const guard = guardSelectQuery(first.plan.sql);
    if (guard.ok) return this.planResult(first);

    this.logger.debug(
      `analytics agent re-planning after rejection: ${guard.reason}`,
    );
    const retryHistory: AnalyticsAgentTurnDto[] = [
      ...history,
      {
        question,
        sql: first.plan.sql,
        answer:
          `REJECTED by the query guard: ${guard.reason}. ` +
          'Write a query that avoids this, or return intent="refuse" if the ' +
          'question cannot be answered within the rules.',
      },
    ];
    const second = await this.planViaAi(question, catalog, retryHistory);
    return this.planResult(second);
  }

  private planResult(response: AiPlanResponse) {
    return {
      plan: response.plan,
      plannerModel: response.planner_model,
      promptVersion: response.prompt_version,
    };
  }

  private async planViaAi(
    question: string,
    catalog: string,
    history: AnalyticsAgentTurnDto[],
  ): Promise<AiPlanResponse> {
    const { apiUrl, outboundApiKey } = this.config.ai;
    const res = await axios.post(
      `${apiUrl}/api/v1/analytics-agent/plan`,
      {
        question,
        schema_catalog: catalog,
        // ally-be's date, so "last 30 days" is anchored to the server that runs
        // the query rather than to the model's idea of today.
        today: new Date().toISOString().slice(0, 10),
        row_limit: AGENT_LIMITS.ROW_LIMIT,
        history: history.map((turn) => ({
          question: turn.question,
          sql: turn.sql ?? '',
          answer: turn.answer ?? '',
        })),
        // Throws rather than return an empty map when the store can't be read,
        // so the question fails visibly instead of running ally-ai's defaults.
        prompts: await this.aiService.getPromptOverrides(
          ANALYTICS_AGENT_PLAN_PROMPT_CODES,
        ),
      },
      {
        headers: { 'x-api-key': outboundApiKey },
        timeout: AGENT_LIMITS.AI_TIMEOUT_MS,
      },
    );
    return res.data as AiPlanResponse;
  }

  private async narrate(input: {
    question: string;
    sql: string;
    columns: string[];
    rows: Record<string, unknown>[];
    rowCount: number;
    truncated: boolean;
    history: AnalyticsAgentTurnDto[];
  }): Promise<AiAnswerResponse> {
    const { apiUrl, outboundApiKey } = this.config.ai;
    const res = await axios.post(
      `${apiUrl}/api/v1/analytics-agent/answer`,
      {
        question: input.question,
        sql: input.sql,
        columns: input.columns,
        rows: input.rows,
        row_count: input.rowCount,
        truncated: input.truncated,
        history: input.history.map((turn) => ({
          question: turn.question,
          sql: turn.sql ?? '',
          answer: turn.answer ?? '',
        })),
        prompts: await this.aiService.getPromptOverrides(
          ANALYTICS_AGENT_ANSWER_PROMPT_CODES,
        ),
      },
      {
        headers: { 'x-api-key': outboundApiKey },
        timeout: AGENT_LIMITS.AI_TIMEOUT_MS,
      },
    );
    return res.data as AiAnswerResponse;
  }

  private toChartDto(
    chart: AiAnswerResponse['result']['chart'],
  ): AnalyticsAgentChartDto | null {
    if (!chart || !chart.type || chart.type === 'none') return null;
    const type = Object.values(AnalyticsAgentChartType).find(
      (value) => value === chart.type,
    );
    // An unrecognised chart type is dropped rather than passed through: the
    // client would have no renderer for it, and an empty panel reads as broken.
    if (!type || type === AnalyticsAgentChartType.NONE) return null;
    return {
      type,
      x: chart.x ?? '',
      y: chart.y ?? '',
      group: chart.group ?? '',
      xLabel: chart.x_label ?? '',
      yLabel: chart.y_label ?? '',
      title: chart.title ?? '',
    };
  }

  /**
   * A one-line, safe summary of a database error.
   *
   * Postgres error text can quote the offending row, so the raw message is not
   * something to hand to a browser. Timeouts get their own sentence because they
   * are the one failure the reader can act on — a narrower question will run.
   */
  private summariseDbError(error: unknown): string {
    const message = error instanceof Error ? error.message : String(error);
    if (/statement timeout|canceling statement/i.test(message)) {
      return `it took longer than ${AGENT_LIMITS.STATEMENT_TIMEOUT_MS / 1000}s. Try narrowing the period or the grouping.`;
    }
    if (/column .* does not exist/i.test(message)) {
      return 'it referenced a column that does not exist. Try rephrasing the question.';
    }
    if (/relation .* does not exist/i.test(message)) {
      return 'it referenced a table that is not readable. Try rephrasing the question.';
    }
    if (/read-only transaction/i.test(message)) {
      return 'it tried to modify data, which is never allowed.';
    }
    if (/syntax error/i.test(message)) {
      return 'the generated SQL was not valid. Try rephrasing the question.';
    }
    return 'the database refused it. Try rephrasing the question.';
  }

  /**
   * Audit every question that reached the database, plus every refusal.
   *
   * A surface that can read platform-wide data on a free-text prompt needs a
   * record of what was actually read, not just that someone opened the tab.
   * Fire-and-forget so auditing never delays or fails an answer.
   */
  private async audit(
    userId: number | undefined,
    details: Record<string, unknown>,
  ): Promise<void> {
    await this.auditLogger.log({
      eventType: 'ANALYTICS_AGENT_QUERY',
      userId,
      details,
    });
  }

  private emptyResponse(input: {
    question: string;
    outcome: AnalyticsAgentOutcome;
    message: string;
    sql?: string;
    rationale?: string;
    plannerModel: string;
    promptVersion: string;
  }): AskAnalyticsAgentResponseDto {
    return {
      outcome: input.outcome,
      question: input.question,
      message: input.message,
      answer: '',
      sql: input.sql ?? '',
      rationale: input.rationale ?? '',
      columns: [],
      rows: [],
      rowCount: 0,
      truncated: false,
      chart: null,
      caveats: [],
      followUps: [],
      durationMs: 0,
      provenance: {
        plannerModel: input.plannerModel,
        // No narration ran, and saying so is more useful than naming a model
        // that had no part in this response.
        answerModel: '',
        promptVersion: input.promptVersion,
      },
    };
  }
}
