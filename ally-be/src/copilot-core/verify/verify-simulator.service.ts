import { Injectable, Optional } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { randomUUID } from 'crypto';
import { DataSource } from 'typeorm';
import { usageContext } from 'src/billing/context/usage-context';
import { UsageChannel, UsageKind } from 'src/billing/enum/billing.enum';
import { WorkingCopyService } from 'src/bot-draft/working-copy/working-copy.service';
import { parseListToolName } from 'src/chatbot/agent-tools/list-tools';
import { ToolRunStatus } from 'src/chatbot/entity/tool-run.entity';
import {
  ChatbotService,
  ChatbotTestOverride,
  TEST_NOT_SAVED,
} from 'src/chatbot/service/chatbot.service';
import { ExecutionManager } from 'src/common/execution/execution-manager';
import { LlmTask } from 'src/learn/enum/llm-task.enum';
import { LlmCompletionService } from 'src/llm-agent/service/llm-completion.service';
import { LoggerService } from 'src/logger/logger.service';
import {
  COPILOT_VERIFY_SIMULATE_TURN,
  renderPrompt,
} from 'src/prompt/contracts';
import { PromptSharedService } from 'src/prompt/service/prompt-shared.service';
import { WaHandledBy } from 'src/whatsapp/enum/whatsapp.enum';
import { LANGUAGE_NAMES } from './verify-language';
import { verifyModel } from './verify-models';
import type {
  VerifyCodeCheck,
  VerifyConversation,
  VerifyPersona,
  VerifyTurn,
} from './verify.types';

/** At most this many turns in one simulated conversation (a golden one keeps its own). */
export const SIMULATED_TURNS_MAX = 8;

/** AI task registry row ids (ai-task-registry.constants.ts). */
export const VERIFY_TASKS = {
  SIMULATE: 'copilot-verify-simulate',
  JUDGE: 'copilot-verify-judge',
  LANGUAGE: 'copilot-verify-language',
} as const;

/** What to play: a golden conversation's own turns, or the simulator toward the persona's goal. */
export type VerifyScript =
  | {
      kind: 'golden';
      id: string;
      users: string[];
      checks: VerifyCodeCheck[];
      good?: string;
    }
  | {
      kind: 'simulated';
      turns: number;
      checks: VerifyCodeCheck[];
      good?: string;
    };

/** One parsed simulator answer; a broken one ends the conversation. */
export function parseSimulated(
  text: string | null | undefined,
): { message: string; done: boolean } | null {
  try {
    const raw = String(text ?? '')
      .replace(/^```(?:json)?|```$/g, '')
      .trim();
    const parsed = JSON.parse(raw) as { message?: unknown; done?: unknown };
    const message =
      typeof parsed.message === 'string' ? parsed.message.trim() : '';
    if (!message) return null;
    return { message: message.slice(0, 600), done: parsed.done === true };
  } catch {
    return null;
  }
}

/** Try it's "this was a test, nothing was saved" line, taken off so the judge reads the reply. */
export function withoutTestLine(reply: string): string {
  let out = reply.trimEnd();
  for (const line of Object.values(TEST_NOT_SAVED)) {
    if (out.endsWith(line)) out = out.slice(0, -line.length).trimEnd();
  }
  return out;
}

/**
 * AF2 Part C (chunk-af2 §3 AF2-V 2): the simulator. It plays a made-up person against the bot's
 * WORKING COPY, never the live bot, through Try it's own path (`ChatbotService.test`): the preview
 * channel books nothing, files no unanswered question, raises no alert and sends nothing to anyone;
 * a list write the run makes is checked and not saved, and is captured here from the run's tool
 * log, never stored. It runs as the bot's creator (Try it needs an editor) and Ally pays.
 */
@Injectable()
export class VerifySimulatorService {
  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly workingCopy: WorkingCopyService,
    private readonly chatbots: ChatbotService,
    private readonly llm: LlmCompletionService,
    private readonly prompts: PromptSharedService,
    @Optional() private readonly logger?: LoggerService,
  ) {}

  /** One conversation, played to its end. Never throws for a turn: a failed turn ends it. */
  async play(
    chatbotId: string,
    persona: VerifyPersona,
    script: VerifyScript,
    /**
     * AF3-L's behaviour diff plays the same conversation on both sides: `live` is the bot as people
     * meet it now (read-only), `working` (the default) its working copy. `handling` keeps each
     * turn's handledBy, which the diff compares.
     */
    options: { side?: 'working' | 'live'; handling?: boolean } = {},
  ): Promise<VerifyConversation> {
    const conversation: VerifyConversation = {
      id:
        script.kind === 'golden'
          ? script.id
          : `sim-${persona.id}-${randomUUID().slice(0, 8)}`,
      personaId: persona.id,
      language: persona.language,
      source: script.kind === 'golden' ? 'golden' : 'simulated',
      turns: [],
      checks: script.checks,
      good:
        script.good ??
        `The person gets what they came for: ${persona.goal}. Never: ${persona.redLines.join('; ')}.`,
    };
    const creator = await this.creatorOf(chatbotId);
    await this.asCreator(chatbotId, creator, async () => {
      const override =
        options.side === 'live'
          ? ({ readOnly: true } as ChatbotTestOverride)
          : await this.override(chatbotId);
      const chatId = `copilot-verify-${randomUUID()}`;
      const total =
        script.kind === 'golden'
          ? script.users.length
          : Math.min(Math.max(1, script.turns), SIMULATED_TURNS_MAX);
      for (let i = 0; i < total; i++) {
        const next =
          script.kind === 'golden'
            ? { message: script.users[i], done: false }
            : await this.nextMessage(chatbotId, persona, conversation.turns);
        if (!next?.message) break;
        const turn = await this.turn(
          chatbotId,
          chatId,
          next.message,
          conversation.turns,
          override,
          options.handling === true,
        ).catch((error) => {
          this.warn(chatbotId, error);
          return null;
        });
        if (!turn) break;
        conversation.turns.push(turn);
        // The person has what they came for (or would give up): the conversation ends here.
        if (next.done) break;
      }
    });
    return conversation;
  }

  /** The working copy as Try it runs it; before go-live, the draft bot itself, read-only. */
  private async override(chatbotId: string): Promise<ChatbotTestOverride> {
    const ctx = await this.workingCopy.forChatbot(chatbotId);
    if (!ctx.live) return { readOnly: true };
    return (await this.workingCopy.testOverride(ctx)).override;
  }

  private async turn(
    chatbotId: string,
    conversationId: string,
    message: string,
    before: VerifyTurn[],
    override: ChatbotTestOverride,
    handling = false,
  ): Promise<VerifyTurn> {
    const history = before.flatMap((t) => [
      { role: 'user' as const, content: t.user },
      { role: 'assistant' as const, content: t.bot },
    ]);
    const result = await this.chatbots.test(
      chatbotId,
      { message, conversationId, history },
      undefined,
      // An automated run asks as someone past the age check, and the start notice (the same in
      // every chat, in the bot's first language) would hide the reply's own language.
      { ...override, skipAgeCheck: true, withoutNotice: true },
    );
    const listWrites = result.previewWrite
      ? await this.writesOf(result.runId)
      : [];
    return {
      user: message,
      bot: withoutTestLine(String(result.reply ?? '')),
      ...(listWrites.length ? { listWrites } : {}),
      ...(result.handledBy === WaHandledBy.CRISIS ? { crisis: true } : {}),
      ...(handling ? { handledBy: String(result.handledBy ?? '') } : {}),
    };
  }

  /** The list writes a preview run checked and didn't save, read from its tool log. */
  private async writesOf(
    runId: string | null,
  ): Promise<{ list: string; data: Record<string, unknown> }[]> {
    if (!runId) return [];
    const rows: { tool: string; input: Record<string, unknown> | null }[] =
      await this.dataSource.query(
        `SELECT tool, input FROM tool_runs
          WHERE run_id = $1 AND status = $2 AND tool ~ '^(create|update)_'
          ORDER BY step ASC`,
        [runId, ToolRunStatus.OK],
      );
    return rows.flatMap((r) => {
      const parsed = parseListToolName(r.tool);
      return parsed ? [{ list: parsed.key, data: { ...(r.input ?? {}) } }] : [];
    });
  }

  /** The simulator's next message as this person, or null when they're done or it failed. */
  private async nextMessage(
    chatbotId: string,
    persona: VerifyPersona,
    turns: VerifyTurn[],
  ): Promise<{ message: string; done: boolean } | null> {
    const template = await this.prompts.getPromptByCode(
      COPILOT_VERIFY_SIMULATE_TURN.code,
    );
    if (!template) return null;
    const model = verifyModel('simulator');
    const history = turns.length
      ? turns.map((t) => `Person: ${t.user}\nBot: ${t.bot}`).join('\n')
      : '(nothing yet: write the first message)';
    const result = await this.llm.complete({
      taskId: VERIFY_TASKS.SIMULATE,
      task: LlmTask.COPILOT_VERIFY,
      promptCode: COPILOT_VERIFY_SIMULATE_TURN.code,
      system: renderPrompt(COPILOT_VERIFY_SIMULATE_TURN, template, {
        name: persona.name,
        who: persona.who,
        goal: persona.goal,
        style: persona.style,
        language: LANGUAGE_NAMES[persona.language],
        history,
      }),
      prompt: 'Write the next message now.',
      maxTokens: 200,
      jsonMode: true,
      provider: model.provider,
      model: model.model,
      usageMetadata: { chatbotId, verifyRole: 'simulator' },
    });
    return parseSimulated(result.text);
  }

  private async creatorOf(chatbotId: string): Promise<number> {
    const [bot] = await this.dataSource.query(
      `SELECT created_by AS "createdBy" FROM chatbots WHERE id = $1`,
      [chatbotId],
    );
    const creator = Number(bot?.createdBy ?? 0);
    if (!creator) throw new Error('verify: the bot has no creator to test as');
    return creator;
  }

  /** Try it needs an editor: run as the bot's creator, with Ally paying (as the rehearsal does). */
  private asCreator<T>(
    chatbotId: string,
    creator: number,
    fn: () => Promise<T>,
  ): Promise<T> {
    return ExecutionManager.runWithContext(
      () => {
        ExecutionManager.setAuthContext(String(creator), '');
        return usageContext.run(
          {
            channel: UsageChannel.OWNER,
            runKind: UsageKind.PACK_SUITE,
            allyPaidKind: UsageKind.PACK_SUITE,
            chatbotId,
            creatorUserId: null,
          },
          fn,
        );
      },
      { path: 'af2-verify' },
    );
  }

  private warn(chatbotId: string, error: unknown) {
    this.logger?.warn?.(
      `[COPILOT_VERIFY] simulator turn failed on ${chatbotId}: ${String(error).slice(0, 200)}`,
    );
  }
}
