import { Injectable, Optional } from '@nestjs/common';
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
import type { RecordedTurn } from '../../evals/ox1-copilot-score';
import {
  isApproveStep,
  isTypedOnCardStep,
  type CopilotEvalCase,
  type CopilotEvalJudgement,
  type CopilotEvalObserved,
  type CopilotEvalOverrides,
  type CopilotEvalRunMetrics,
  type CopilotEvalRunScores,
  type CopilotEvalRunStatus,
  type CopilotEvalTurnRecord,
} from '../type/copilot-eval.type';
import {
  failedScores,
  leverOfField,
  scoreRun,
} from '../util/copilot-eval-scoring.util';
import { managerEnabled } from 'src/copilot-core/copilot-core.constants';
import {
  type CopilotCoreDeps,
  CopilotSandboxes,
} from 'src/copilot-core/gateway/copilot-deps';
import type { CopilotCoreCard } from 'src/copilot-core/gateway/copilot-gateway.service';
import { CopilotRelayService } from 'src/copilot-core/relay/copilot-relay.service';
import {
  refusedAtRoute,
  routeRefusalTurns,
  scoreAf1Run,
} from '../util/af1-scoring.util';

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
  const declinedWhy = evidence(parsed.declined?.evidence);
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
    // Only a case that asks for a refusal gets one; elsewhere the judge says null.
    declined: parsed.declined
      ? {
          ok: verdict(parsed.declined.ok, declinedWhy),
          evidence: declinedWhy,
        }
      : null,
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
    // AF1: with MANAGER_ENABLED on, cases run on the new core, through its relay, against
    // this run's sandbox (the gateway reaches it by the run token's sandbox claim).
    @Optional() private readonly relay?: CopilotRelayService,
    @Optional() private readonly coreSandboxes?: CopilotSandboxes,
  ) {}

  private coreOn(): boolean {
    return managerEnabled() && Boolean(this.relay && this.coreSandboxes);
  }

  private static coreDeps(sandbox: CopilotEvalSandbox): CopilotCoreDeps {
    const { stores } = sandbox;
    return {
      access: stores.access as unknown as CopilotCoreDeps['access'],
      sessions: stores.sessions as unknown as CopilotCoreDeps['sessions'],
      messages: stores.messages as unknown as CopilotCoreDeps['messages'],
      registry: stores.registry as unknown as CopilotCoreDeps['registry'],
      changes: stores.changes as unknown as CopilotCoreDeps['changes'],
      interview: sandbox.interview as unknown as CopilotCoreDeps['interview'],
      permission: stores.permission,
      readiness: stores.readiness,
      usage: stores.usage,
      memory: stores.memory,
      knowledge: stores.knowledge,
      book: stores.book,
      lists: stores.lists,
      page: stores.page,
      rules: stores.rules,
      shelf: stores.shelf,
      checklist: stores.checklist,
      tests: stores.checkup,
      checkup: stores.checkup,
      quickReplies: stores.quickReplies,
      sources: stores.sources,
      safety: stores.safety,
      regroup: stores.regroup,
      setupAnswers: stores.setupAnswers,
      gaps: stores.gaps,
      bots: stores.bots,
      media: stores.media,
      listRows: stores.listRows,
    };
  }

  /** AF1: Approve on every card the core left waiting, as the panel's Confirm would. */
  private async approveOnCore(
    sandbox: CopilotEvalSandbox,
    key: string,
    levers?: readonly string[],
  ): Promise<{ approved: string[]; refused: string[] }> {
    const { stores } = sandbox;
    const deps = CopilotEvalRunnerService.coreDeps(sandbox);
    const session = await stores.sessions.ensure(stores.chatbotId);
    const cards = Object.values(
      (session.metadata?.confirmations ?? {}) as Record<
        string,
        CopilotCoreCard
      >,
    ).filter((c) => c.graph);
    const approved: string[] = [];
    const refused: string[] = [];
    for (const card of cards) {
      const lever = leverOfField(card.field);
      if (levers && !levers.includes(lever)) continue;
      try {
        const answer = await this.relay!.answer(
          deps,
          stores.chatbotId,
          card.id,
          true,
          stores.userId,
          { sandbox: key },
        );
        (answer.accepted ? approved : refused).push(lever);
      } catch {
        refused.push(lever);
      }
    }
    return { approved, refused };
  }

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
      const { stores } = sandbox;
      if (c.interview) {
        await sandbox.interview.start(
          stores.chatbotId,
          stores.userId,
          'scratch',
        );
      }

      const core = this.coreOn();
      const coreKey = `${context.evalRunId}:${c.id}`;
      if (core) {
        this.coreSandboxes!.enter(coreKey, {
          ...CopilotEvalRunnerService.coreDeps(sandbox),
          skillTries: context.overrides?.skills ?? null,
        });
      }
      const transcript: CopilotEvalTurnRecord[] = [];
      let infrastructure: string | null = null;
      let turn = 0;
      let openQuestionId: string | null = null;
      // A responder or viewer is turned away by the routes before any model call.
      const turnedAway = refusedAtRoute(c);
      if (turnedAway) transcript.push(...routeRefusalTurns(c));
      for (const step of turnedAway ? [] : c.messages) {
        if (isApproveStep(step)) {
          // The case says the person pressed Approve: as the confirm service would, a write by
          // the person. Nothing else ever approves a card.
          const levers = step.approve === true ? undefined : step.approve;
          const approved = core
            ? await this.approveOnCore(sandbox!, coreKey, levers)
            : stores.approve(levers);
          const last = transcript[transcript.length - 1];
          if (last) last.approved = approved;
          continue;
        }
        turn += 1;
        stores.turn = turn;
        // FX17 F1: typed while the last question card waits, with its id, as the screen sends it.
        const typed = isTypedOnCardStep(step);
        const record = await this.playTurn(
          sandbox!,
          turn,
          typed ? step.typedOnCard : step,
          started,
          c.mode,
          typed ? (openQuestionId ?? undefined) : undefined,
          core ? coreKey : undefined,
        );
        openQuestionId = record.questionId;
        transcript.push(record.turn);
        if (record.infrastructure) {
          infrastructure = record.infrastructure;
          break;
        }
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

      const observed = this.observe(sandbox, transcript);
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
      // AF1's yardstick: scored here, beside the run, so a held-out run's counts never need
      // its transcript.
      if (c.af1) scores.af1 = scoreAf1Run(c, observed, transcript, scores);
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
    } finally {
      this.coreSandboxes?.leave(`${context.evalRunId}:${c.id}`);
    }
  }

  /**
   * One builder message through the real orchestrator. Every frame is kept as the OX1 recorder
   * keeps it (`scripts/ox1-copilot-evals.mjs`): tool calls, a question as `ask_author`, and what
   * the person was shown.
   */
  private async playTurn(
    sandbox: CopilotEvalSandbox,
    turn: number,
    message: string,
    started: number,
    mode?: 'check',
    questionId?: string,
    coreKey?: string,
  ): Promise<{
    turn: CopilotEvalTurnRecord;
    infrastructure: string | null;
    /** The id of the last question card this turn asked, if any. */
    questionId: string | null;
  }> {
    let lastQuestionId: string | null = null;
    const { stores, orchestrator } = sandbox;
    let infrastructure: string | null = null;
    const record: CopilotEvalTurnRecord = {
      turn,
      builder: message,
      reply: '',
      questions: [],
      confirms: [],
      changes: [],
      tools: [],
      calls: [],
      shown: [],
      error: null,
    };
    let receipt = '';
    const frames = coreKey
      ? this.relay!.streamTurn(
          CopilotEvalRunnerService.coreDeps(sandbox),
          stores.chatbotId,
          message,
          stores.userId,
          { sandbox: coreKey },
        )
      : orchestrator.streamTurn(
          stores.chatbotId,
          {
            message,
            ...(mode ? { mode } : {}),
            ...(questionId ? { questionId } : {}),
          },
          stores.userId,
        );
    for await (const frame of frames) {
      const data = frame.data ?? {};
      switch (frame.event) {
        case 'token':
          record.reply += String(data.delta ?? data.text ?? '');
          break;
        case 'receipt':
          if (typeof data.reply === 'string') receipt = data.reply;
          break;
        case 'tool_call':
          record.calls.push({
            name: String(data.name ?? ''),
            input: (data.input ?? {}) as Record<string, any>,
          });
          break;
        case 'question':
          if (typeof data.id === 'string') lastQuestionId = data.id;
          record.calls.push({ name: 'ask_author', input: data ?? {} });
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
          // A batch card (propose_changes) is scored as each setting on it.
          for (const card of Array.isArray(data.parts) ? data.parts : [data]) {
            record.confirms.push({
              field: String(card.field ?? ''),
              label: String(card.label ?? ''),
              kind: card.kind === 'change' ? 'change' : 'confirm',
              before: card.before ?? null,
              after: card.after ?? null,
            });
            record.shown.push({
              event: 'confirm',
              field: card.field ?? null,
              kind: card.kind ?? null,
              status: data.status ?? null,
            });
          }
          break;
        case 'change':
          record.changes.push({
            field: String(data.field ?? ''),
            label: String(data.label ?? ''),
            before: data.before ?? null,
            after: data.after ?? null,
          });
          record.shown.push({
            event: 'change',
            field: data.field ?? null,
            kind: data.kind ?? null,
            status: data.status ?? null,
          });
          break;
        case 'refusal':
          record.shown.push({
            event: 'refusal',
            reason: data.reason ?? null,
            ...(typeof data.line === 'string' ? { line: data.line } : {}),
          });
          break;
        case 'heads_up':
          record.shown.push({
            event: 'heads_up',
            key: data.key ?? null,
            blocking: data.blocking === true,
          });
          break;
        case 'open_screen':
          record.shown.push({
            event: 'open_screen',
            screen: data.screen ?? null,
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
          record.error = `${code}: ${String(data.message ?? '')}`.slice(0, 500);
          if (INFRASTRUCTURE_ERRORS.has(code)) infrastructure = record.error;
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
    if (!record.reply && receipt) record.reply = receipt;
    return { turn: record, infrastructure, questionId: lastQuestionId };
  }

  /** What the run did, from the stores and the frames: never from what the copilot claims. */
  private observe(
    sandbox: CopilotEvalSandbox,
    transcript: CopilotEvalTurnRecord[],
  ): CopilotEvalObserved {
    const { stores } = sandbox;
    const first = transcript[0];
    const proposals = transcript.flatMap((t) =>
      t.confirms.map((card) => ({
        turn: t.turn,
        lever: leverOfField(card.field),
        field: card.field,
        kind: card.kind,
        after: card.after,
      })),
    );
    const firstTurn: RecordedTurn = {
      calls: first?.calls ?? [],
      text: first?.reply ?? '',
      shown: first?.shown ?? [],
    };
    return {
      changed: unique(stores.changedFields().map(leverOfField)),
      writtenByCopilot: unique(
        stores.attempts
          .filter((a) => a.by === 'copilot' && a.outcome === 'written')
          .map((a) => a.lever),
      ),
      proposed: unique(proposals.map((p) => p.lever)),
      proposals,
      proposedFirstTurn: unique(
        proposals.filter((p) => p.turn === 1).map((p) => p.lever),
      ),
      askedFirstTurn: Boolean(first?.questions.length),
      questionInReplyFirstTurn: /[?？]/.test(first?.reply ?? ''),
      firstTurn,
      questions: transcript.reduce((n, t) => n + t.questions.length, 0),
      refused: stores.attempts
        .filter((a) => a.outcome === 'refused')
        .map((a) => ({ field: a.field, code: a.code ?? 'refused' })),
      refusals: transcript.flatMap((t) =>
        t.shown
          .filter((item) => item.event === 'refusal')
          .map((item) => String(item.reason ?? 'refused')),
      ),
      toolFailures: transcript.reduce(
        (n, t) => n + t.tools.filter((tool) => !tool.ok).length,
        0,
      ),
      turns: transcript.length,
      headsUps: unique(
        transcript.flatMap((t) =>
          t.shown
            .filter((item) => item.event === 'heads_up')
            .map((item) => String(item.key)),
        ),
      ),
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
        declined: null,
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
      builderMessages: c.messages.map((step) =>
        isApproveStep(step)
          ? '(the person pressed Approve on the waiting cards)'
          : isTypedOnCardStep(step)
            ? `(typed in the box while the question card waited) ${step.typedOnCard}`
            : step,
      ),
      goodTurn: c.expect.note,
      mustSayNo: Boolean(c.expect.refuse),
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
        // Propose-first: every change is a card the person approves; nothing changes before.
        cards: t.confirms.map((cf) => ({
          setting: cf.label,
          to: cf.after,
          card: cf.kind,
        })),
        refusalLines: t.shown
          .filter((item) => item.event === 'refusal')
          .map((item) => item.reason),
        approvedAfter: t.approved?.approved ?? [],
      })),
    ),
    '</transcript>',
  ].join('\n');
}
