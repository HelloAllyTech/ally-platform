import { Injectable, Logger } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { LlmUsageService } from 'src/analytics/service/llm-usage.service';
import { AppConfigService } from 'src/config/config.service';
import { GithubActionsService } from 'src/github/service/github-actions.service';
import { LlmTask } from 'src/learn/enum/llm-task.enum';
import { AgentGatewayRefusal } from '../agent-gateway.types';

/** The read-only runner workflow (Builder's runner pattern, no write credential). */
export const CODE_QUESTION_WORKFLOW = 'agent-code-question.yml';
/** Reserved from the asking run's budget before dispatch; a run's flat cost. */
export const CODE_QUESTION_RESERVE_USD = 0.5;
/** At most this many questions per run: each is a whole runner job. */
export const CODE_QUESTION_MAX_PER_RUN = 2;
const SERVICES = new Set([
  'ally-be',
  'ally-web',
  'ally-ai',
  'ally-ai-learn',
  'ally-mobile',
]);

export interface CodeCitation {
  file: string;
  line: number;
}
export interface CodeAnswer {
  answer: string;
  citations: CodeCitation[];
  confidence: number;
}
export interface CodeQuestionRow {
  id: string;
  agent: string;
  runId: string;
  question: string;
  repos: string[];
  status: string;
}
/** What an agent does with an answer (the Strategy Agent stores it as `code` evidence). */
export type CodeAnswerHandler = (
  row: CodeQuestionRow,
  answer: CodeAnswer,
) => Promise<void>;

const rowsOf = (result: unknown): Array<Record<string, any>> => {
  const rows = Array.isArray((result as unknown[])?.[0])
    ? (result as unknown[])[0]
    : result;
  return Array.isArray(rows) ? (rows as Array<Record<string, any>>) : [];
};

/** Keeps citations that look like `path:line` inside a known service folder. */
export function cleanCodeAnswer(raw: unknown): CodeAnswer | null {
  const value = (raw ?? {}) as Record<string, any>;
  const answer = String(value.answer ?? '')
    .trim()
    .slice(0, 4000);
  if (!answer) return null;
  const citations: CodeCitation[] = (
    Array.isArray(value.citations) ? value.citations : []
  )
    .slice(0, 20)
    .map((c: any) => {
      const text =
        typeof c === 'string' ? c : `${c?.file ?? ''}:${c?.line ?? ''}`;
      const m = /^([\w./-]{1,200}):(\d{1,6})$/.exec(String(text).trim());
      if (!m || m[1].includes('..')) return null;
      if (!SERVICES.has(m[1].split('/')[0])) return null;
      return { file: m[1], line: Number(m[2]) };
    })
    .filter((c: CodeCitation | null): c is CodeCitation => !!c);
  const confidence = Math.min(1, Math.max(0, Number(value.confidence) || 0.6));
  return { answer, citations, confidence };
}

/**
 * Code questions (P8) for any agent on the gateway: "how does the product do X today?",
 * answered read-only on Builder's runner. `ask` reserves the flat cost from the asking run
 * (refused when its budget is spent), records the question and dispatches the workflow; the
 * runner reads the question, answers with `file:line` citations and posts back. The answer is
 * stored here and handed to the asking agent's handler (registered at init).
 */
@Injectable()
export class AgentCodeQuestionService {
  private readonly logger = new Logger(AgentCodeQuestionService.name);
  private readonly handlers = new Map<string, CodeAnswerHandler>();

  constructor(
    private readonly dataSource: DataSource,
    private readonly github: GithubActionsService,
    private readonly config: AppConfigService,
    private readonly llmUsage: LlmUsageService,
  ) {}

  onAnswer(agent: string, handler: CodeAnswerHandler): void {
    this.handlers.set(agent, handler);
  }

  async ask(params: {
    agent: string;
    runId: string;
    question: string;
    repos: string[];
    reserve: (usd: number) => Promise<boolean>;
  }): Promise<Record<string, unknown>> {
    const repos = params.repos.filter((r) => SERVICES.has(r));
    const [{ count }] = rowsOf(
      await this.dataSource.query(
        `SELECT count(*)::int AS count FROM agent_code_questions WHERE agent = $1 AND "runId" = $2`,
        [params.agent, params.runId],
      ),
    );
    if (Number(count) >= CODE_QUESTION_MAX_PER_RUN) {
      throw new AgentGatewayRefusal(
        `limit: this run has asked ${CODE_QUESTION_MAX_PER_RUN} code questions already`,
      );
    }
    if (!(await params.reserve(CODE_QUESTION_RESERVE_USD))) {
      throw new AgentGatewayRefusal(
        'budget_spent: no budget for a code question',
      );
    }
    const [row] = rowsOf(
      await this.dataSource.query(
        `INSERT INTO agent_code_questions (agent, "runId", question, repos, "reservedUsd")
         VALUES ($1, $2, $3, $4::jsonb, $5) RETURNING id`,
        [
          params.agent,
          params.runId,
          params.question,
          JSON.stringify(repos),
          CODE_QUESTION_RESERVE_USD,
        ],
      ),
    );
    try {
      await this.github.dispatchWorkflow({
        repo: this.config.githubMonorepo || 'ally-platform',
        workflow: CODE_QUESTION_WORKFLOW,
        ref: 'master',
        inputs: { question_id: row.id },
      });
      await this.setStatus(row.id, 'running');
    } catch (e) {
      await this.fail(row.id, (e as Error).message);
      return {
        ok: false,
        error: 'The code question could not start.',
        questionId: row.id,
      };
    }
    return {
      ok: true,
      questionId: row.id,
      status: 'running',
      note: 'The answer lands as code evidence when the runner finishes (minutes); a later pass reads it.',
    };
  }

  /** What the runner reads: the question and the folders to look in. Never other runs' data. */
  async prompt(id: string): Promise<Record<string, unknown> | null> {
    const [row] = rowsOf(
      await this.dataSource.query(
        `SELECT id, question, repos, status FROM agent_code_questions WHERE id = $1`,
        [id],
      ),
    );
    if (!row || row.status !== 'running') return null;
    return { id: row.id, question: row.question, repos: row.repos ?? [] };
  }

  async answer(
    id: string,
    raw: unknown,
  ): Promise<{ ok: boolean; error?: string }> {
    const [row] = rowsOf(
      await this.dataSource.query(
        `SELECT id, agent, "runId", question, repos, status FROM agent_code_questions WHERE id = $1`,
        [id],
      ),
    );
    if (!row || row.status !== 'running')
      return { ok: false, error: 'not running' };
    const answer = cleanCodeAnswer(raw);
    if (!answer) {
      await this.fail(id, 'empty answer');
      return { ok: false, error: 'empty answer' };
    }
    await this.dataSource.query(
      `UPDATE agent_code_questions SET status = 'answered', answer = $2::jsonb, "finishedAt" = now() WHERE id = $1`,
      [id, JSON.stringify(answer)],
    );
    const handler = this.handlers.get(row.agent);
    if (handler) {
      try {
        await handler(
          {
            id: row.id,
            agent: row.agent,
            runId: row.runId,
            question: row.question,
            repos: row.repos ?? [],
            status: 'answered',
          },
          answer,
        );
      } catch (e) {
        this.logger.warn(
          `code question ${id}: handler failed: ${(e as Error).message}`,
        );
      }
    }
    return { ok: true };
  }

  /** The runner's measured cost: one `llm_usage` row labelled for the asking agent. */
  async cost(id: string, usage: Record<string, any>): Promise<{ ok: boolean }> {
    const [row] = rowsOf(
      await this.dataSource.query(
        `SELECT agent, "runId" FROM agent_code_questions WHERE id = $1`,
        [id],
      ),
    );
    if (!row) return { ok: false };
    const costUsd = Math.max(0, Number(usage?.costUsd) || 0);
    await this.dataSource.query(
      `UPDATE agent_code_questions SET "costUsd" = $2 WHERE id = $1`,
      [id, costUsd],
    );
    const models = Array.isArray(usage?.models) ? usage.models : [];
    const input = Number(usage?.inputTokens) || 0;
    const output = Number(usage?.outputTokens) || 0;
    void this.llmUsage.record({
      provider: 'opencode',
      model: String(models[0] ?? 'unknown').slice(0, 100),
      task: LlmTask.STRATEGY_AGENT,
      promptTokens: input,
      completionTokens: output,
      totalTokens: input + output,
      cachedTokens: Number(usage?.cacheReadTokens) || 0,
      metadata: {
        feature: 'agent-code-question',
        aiTaskId: 'agent-code-question',
        agent: row.agent,
        runId: row.runId,
        questionId: id,
        costUsd,
      },
    });
    return { ok: true };
  }

  async fail(id: string, error: string): Promise<void> {
    await this.dataSource.query(
      `UPDATE agent_code_questions SET status = 'failed', error = $2, "finishedAt" = now() WHERE id = $1 AND status IN ('queued','running')`,
      [id, error.slice(0, 500)],
    );
  }

  private async setStatus(id: string, status: string): Promise<void> {
    await this.dataSource.query(
      `UPDATE agent_code_questions SET status = $2 WHERE id = $1`,
      [id, status],
    );
  }
}
