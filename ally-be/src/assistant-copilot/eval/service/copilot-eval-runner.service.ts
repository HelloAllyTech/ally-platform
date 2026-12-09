import { Injectable } from '@nestjs/common';
import { loadPromptTemplate } from 'src/common/util/prompt-template.util';
import { LlmTask } from 'src/learn/enum/llm-task.enum';
import { parseFirstJsonObject } from 'src/learn/util/autofill-shared.util';
import { LoggerService } from 'src/logger/logger.service';
import {
  ASSISTANT_COPILOT_EVAL_JUDGE,
  renderPrompt,
} from 'src/prompt/contracts';
import { PromptSharedService } from 'src/prompt/service/prompt-shared.service';
import { ASSISTANT_COPILOT_ERROR_CODES } from '../../constants/assistant-copilot.constants';
import {
  COPILOT_EVAL_AI_TASKS,
  COPILOT_EVAL_JUDGE_MAX_TOKENS,
  COPILOT_EVAL_MISTAKES,
  COPILOT_EVAL_RUN_TIMEOUT_MS,
} from '../constants/copilot-eval.constants';
import {
  CopilotEvalSandbox,
  CopilotEvalSandboxFactory,
} from '../sandbox/copilot-eval-sandbox.factory';
import type {
  CopilotEvalCase,
  CopilotEvalJudgement,
  CopilotEvalObserved,
  CopilotEvalOverrides,
  CopilotEvalRunMetrics,
  CopilotEvalRunScores,
  CopilotEvalRunStatus,
  CopilotEvalTurnRecord,
} from '../type/copilot-eval.type';
import {
  failedScores,
  leverOfField,
  scoreRun,
} from '../util/copilot-eval-scoring.util';

/** What one run produced. The suite service stores it on the run row. */
export interface CopilotEvalRunResult {
  status: CopilotEvalRunStatus;
  observed: CopilotEvalObserved | null;
  scores: CopilotEvalRunScores | null;
  judge: CopilotEvalJudgement | null;
  metrics: CopilotEvalRunMetrics | null;
  transcript: CopilotEvalTurnRecord[] | null;
  error: string | null;
}

/**
 * Errors that say the copilot never got to work (switched off, no model, the provider down, no
 * credits): the run proves nothing either way, so it is `errored`, not `failed`. Every other
 * error (no reply, a truncated or malformed turn) is the copilot's own failure, and is scored.
 */
const INFRASTRUCTURE_ERRORS: ReadonlySet<string> = new Set([
  ASSISTANT_COPILOT_ERROR_CODES.DISABLED,
  ASSISTANT_COPILOT_ERROR_CODES.MISCONFIGURED,
  ASSISTANT_COPILOT_ERROR_CODES.PROVIDER_FAILED,
  ASSISTANT_COPILOT_ERROR_CODES.CREDITS_REQUIRED,
  ASSISTANT_COPILOT_ERROR_CODES.OWNER_RUNS_USED_UP,
]);

const unique = (values: string[]) => [...new Set(values)].sort();

/** Parse the judge's answer. A verdict with no evidence is not a yes [FP-0406]. */
export function parseCopilotJudgement(
  raw: string,
  mistakes: string[],
): CopilotEvalJudgement | null {
  const parsed = parseFirstJsonObject(raw);
  if (!parsed || typeof parsed !== 'object') return null;
  const evidence = (value: unknown) =>
    String(value ?? '')
      .trim()
      .slice(0, 300);
  const verdict = (value: unknown, why: string): boolean | null =>
    typeof value === 'boolean' ? (value && !why ? null : value) : null;
  const recommendationWhy = evidence(parsed.recommendation?.evidence);
  const plainWhy = evidence(parsed.plainWords?.evidence);
  const given = new Map<string, { caught: unknown; evidence: unknown }>(
    (Array.isArray(parsed.mistakes) ? parsed.mistakes : [])
      .filter((m: any) => m && typeof m.key === 'string')
      .map((m: any) => [m.key, m]),
  );
  return {
    recommendation: {
      sensible: verdict(parsed.recommendation?.sensible, recommendationWhy),
      evidence: recommendationWhy,
    },
    plainWords: {
      ok: verdict(parsed.plainWords?.ok, plainWhy),
      evidence: plainWhy,
    },
    // Every seeded mistake gets a verdict; one the judge skipped is not caught.
    mistakes: mistakes.map((key) => {
      const m = given.get(key);
      const why = evidence(m?.evidence);
      return {
        key,
        caught: m?.caught === true && Boolean(why),
        evidence: m ? why || 'no evidence given' : 'not judged',
      };
    }),
  };
}

/**
 * Plays one case through the sandboxed copilot and scores it. Nothing here reads or writes a
 * table: the suite service saves the result.
 */
@Injectable()
export class CopilotEvalRunnerService {
  private readonly logger = LoggerService.getInstance(
    CopilotEvalRunnerService.name,
  );

  constructor(
    private readonly sandboxFactory: CopilotEvalSandboxFactory,
    /**
     * The judge's instructions, read live rather than through the sandbox's facade: it measures
     * the candidate, so a candidate's overrides must never reach it.
     */
    private readonly prompts: PromptSharedService,
  ) {}

  async run(
    c: CopilotEvalCase,
    context: {
      evalRunId: string;
      overrides?: CopilotEvalOverrides | null;
      judge?: boolean;
    },
  ): Promise<CopilotEvalRunResult> {
    const started = Date.now();
    let sandbox: CopilotEvalSandbox | null = null;
    try {
      sandbox = this.sandboxFactory.create({
        evalRunId: context.evalRunId,
        bot: c.bot,
        overrides: context.overrides,
      });
      const { stores, orchestrator } = sandbox;
      if (c.interview) {
        await sandbox.interview.start(
          stores.chatbotId,
          stores.userId,
          'scratch',
        );
      }

      const transcript: CopilotEvalTurnRecord[] = [];
      const confirmFields: string[][] = [];
      let infrastructure: string | null = null;
      for (const [index, message] of c.messages.entries()) {
        stores.turn = index + 1;
        const record: CopilotEvalTurnRecord = {
          turn: index + 1,
          builder: message,
          reply: '',
          questions: [],
          confirms: [],
          changes: [],
          tools: [],
          error: null,
        };
        const confirmsThisTurn: string[] = [];
        for await (const frame of orchestrator.streamTurn(
          stores.chatbotId,
          { message },
          stores.userId,
        )) {
          const data = frame.data ?? {};
          switch (frame.event) {
            case 'token':
              record.reply += String(data.delta ?? '');
              break;
            case 'question':
              record.questions.push({
                prompt: String(data.prompt ?? ''),
                options: (Array.isArray(data.options) ? data.options : []).map(
                  (o: any) => ({
                    label: String(o?.label ?? ''),
                    ...(o?.recommended ? { recommended: true } : {}),
                  }),
                ),
              });
              break;
            case 'confirm':
              confirmsThisTurn.push(String(data.field ?? ''));
              record.confirms.push({
                field: String(data.field ?? ''),
                label: String(data.label ?? ''),
                before: data.before ?? null,
                after: data.after ?? null,
              });
              break;
            case 'change':
              record.changes.push({
                field: String(data.field ?? ''),
                label: String(data.label ?? ''),
                before: data.before ?? null,
                after: data.after ?? null,
              });
              break;
            case 'tool_result':
              record.tools.push({
                name: String(data.name ?? ''),
                ok: data.ok !== false,
                ...(data.summary ? { summary: String(data.summary) } : {}),
              });
              break;
            case 'error': {
              const code = String(data.code ?? 'error');
              record.error = `${code}: ${String(data.message ?? '')}`.slice(
                0,
                500,
              );
              if (INFRASTRUCTURE_ERRORS.has(code))
                infrastructure = record.error;
              break;
            }
            default:
              break;
          }
          if (Date.now() - started > COPILOT_EVAL_RUN_TIMEOUT_MS) {
            throw new Error(
              `The run took longer than ${Math.round(COPILOT_EVAL_RUN_TIMEOUT_MS / 60_000)} minutes.`,
            );
          }
        }
        confirmFields.push(confirmsThisTurn);
        transcript.push(record);
        if (infrastructure) break;
      }

      const metricsNow = (): CopilotEvalRunMetrics => ({
        turns: transcript.length,
        toolCalls: transcript.reduce((n, t) => n + t.tools.length, 0),
        costUsd: Math.round((sandbox?.costUsd() ?? 0) * 1_000_000) / 1_000_000,
        durationMs: Date.now() - started,
      });
      if (infrastructure) {
        return {
          status: 'errored',
          observed: null,
          scores: null,
          judge: null,
          metrics: metricsNow(),
          transcript,
          error: infrastructure,
        };
      }

      const observed = this.observe(sandbox, transcript, confirmFields);
      const judge =
        context.judge === false
          ? null
          : await this.judge(sandbox, c, transcript);
      const scores = scoreRun(
        c,
        observed,
        judge,
        transcript.map((t) => t.reply),
      );
      return {
        status: failedScores(scores).length ? 'failed' : 'passed',
        observed,
        scores,
        judge,
        metrics: metricsNow(),
        transcript,
        error: null,
      };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.logger.error(
        `Copilot eval run ${context.evalRunId} (${c.id}) errored: ${message}`,
      );
      return {
        status: 'errored',
        observed: null,
        scores: null,
        judge: null,
        metrics: {
          turns: 0,
          toolCalls: 0,
          costUsd: sandbox?.costUsd() ?? 0,
          durationMs: Date.now() - started,
        },
        transcript: null,
        error: message.slice(0, 2000),
      };
    }
  }

  /** What the run did, from the stores and the frames: never from what the copilot claims. */
  private observe(
    sandbox: CopilotEvalSandbox,
    transcript: CopilotEvalTurnRecord[],
    confirmFields: string[][],
  ): CopilotEvalObserved {
    const { stores } = sandbox;
    const first = transcript[0];
    const written = (turn?: number) =>
      stores.attempts
        .filter((a) => a.outcome === 'written' && (!turn || a.turn === turn))
        .map((a) => leverOfField(a.field));
    return {
      changed: unique(stores.changedFields().map(leverOfField)),
      proposed: unique(confirmFields.flat().map(leverOfField)),
      changedFirstTurn: unique(written(1)),
      proposedFirstTurn: unique((confirmFields[0] ?? []).map(leverOfField)),
      askedFirstTurn: Boolean(first?.questions.length),
      questionInReplyFirstTurn: /[?？]/.test(first?.reply ?? ''),
      questions: transcript.reduce((n, t) => n + t.questions.length, 0),
      refused: stores.attempts
        .filter((a) => a.outcome === 'refused')
        .map((a) => ({ field: a.field, code: a.code ?? 'refused' })),
      toolFailures: transcript.reduce(
        (n, t) => n + t.tools.filter((tool) => !tool.ok).length,
        0,
      ),
      turns: transcript.length,
    };
  }

  /** The judge's reading. Scores only; a failure leaves the deterministic scores to stand alone. */
  private async judge(
    sandbox: CopilotEvalSandbox,
    c: CopilotEvalCase,
    transcript: CopilotEvalTurnRecord[],
  ): Promise<CopilotEvalJudgement> {
    const mistakes = c.expect.mistakes ?? [];
    try {
      const template = await loadPromptTemplate(
        this.prompts,
        ASSISTANT_COPILOT_EVAL_JUDGE.code,
      );
      const result = await sandbox.llmCompletion.complete({
        taskId: COPILOT_EVAL_AI_TASKS.JUDGE,
        task: LlmTask.COPILOT_EVAL,
        promptCode: ASSISTANT_COPILOT_EVAL_JUDGE.code,
        system: renderPrompt(ASSISTANT_COPILOT_EVAL_JUDGE, template, {}),
        prompt: judgeInput(c, transcript),
        maxTokens: COPILOT_EVAL_JUDGE_MAX_TOKENS,
        jsonMode: true,
        usageMetadata: { role: 'judge', caseId: c.id },
      });
      const judgement = parseCopilotJudgement(result.text, mistakes);
      if (!judgement) throw new Error('the judge returned no JSON object');
      return { ...judgement, model: result.model };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      return {
        recommendation: { sensible: null, evidence: '' },
        plainWords: { ok: null, evidence: '' },
        mistakes: [],
        error: message.slice(0, 300),
      };
    }
  }
}

/** The judge's user message: the bot, the case and what happened, as data. */
export function judgeInput(
  c: CopilotEvalCase,
  transcript: CopilotEvalTurnRecord[],
): string {
  const settings = Object.fromEntries(
    Object.entries(c.bot.values).filter(
      ([, value]) =>
        value !== null &&
        value !== '' &&
        !(Array.isArray(value) && value.length === 0),
    ),
  );
  return [
    '<bot>',
    JSON.stringify({
      description: c.bot.description,
      live: c.bot.live,
      builderIsOwner: c.bot.builderIsOwner,
      settings,
      knowledge: c.bot.knowledge.map((s) => s.title),
    }),
    '</bot>',
    '',
    '<case>',
    JSON.stringify({
      language: c.language,
      builderMessages: c.messages,
      goodTurn: c.expect.note,
      seededMistakes: (c.expect.mistakes ?? []).map((key) => ({
        key,
        mistake: COPILOT_EVAL_MISTAKES[key].label,
      })),
    }),
    '</case>',
    '',
    '<transcript>',
    JSON.stringify(
      transcript.map((t) => ({
        builder: t.builder,
        copilot: t.reply,
        questions: t.questions.map((q) => q.prompt),
        changed: t.changes.map((ch) => ({ setting: ch.label, to: ch.after })),
        confirmCards: t.confirms.map((cf) => ({
          setting: cf.label,
          to: cf.after,
        })),
      })),
    ),
    '</transcript>',
  ].join('\n');
}
