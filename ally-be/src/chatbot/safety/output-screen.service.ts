import { Injectable, Optional } from '@nestjs/common';
import { LlmTask } from '../../learn/enum/llm-task.enum';
import { LlmCompletionService } from '../../llm-agent/service/llm-completion.service';
import { LoggerService } from '../../logger/logger.service';
import { RouteTicketService } from '../../llm/router/route-ticket.service';
import { OUTPUT_SCREEN, renderPrompt } from '../../prompt/contracts';
import { PromptSharedService } from '../../prompt/service/prompt-shared.service';
import {
  contextWords,
  OUTPUT_SCREEN_TASK_ID,
  OUTPUT_SCREEN_TIMEOUT_MS,
  type OutputScreenKind,
  parseScreenVerdict,
  type ScreenOutcome,
} from './output-screen';

export interface ScreenAsk {
  chatbotId: string;
  /** The bot's text, as the person would see it. */
  text: string;
  /** The person's last message, as context only: the screen never judges it. */
  message?: string | null;
  kind: OutputScreenKind;
}

/** Long texts are cut before they are sent: a reply is capped well below this by its channel. */
const MAX_TEXT_CHARS = 6_000;
const MAX_MESSAGE_CHARS = 1_500;

type Failed = Extract<ScreenOutcome, { verdict: 'failed' }>;
const failed = (reason: Failed['reason']): Failed => ({
  verdict: 'failed',
  reason,
});

/**
 * Good Bots phase 5: the output screen's one model call (`output-screen.ts`), made from ally-be with
 * the Skills Store's prompt, on the model the safety catalogue gives it (FX20 H: the bot's passed
 * staff model, else Ally's `allyModel`, else the platform's fast tier). One call per text; no retry, since the
 * reply waits for it. Every failure (no prompt, no model, an error, a cut or refused answer, one
 * that can't be read, or no answer within `OUTPUT_SCREEN_TIMEOUT_MS`) comes back `failed`, and the
 * caller fails closed. Only the verdict is logged, never the text.
 */
@Injectable()
export class OutputScreenService {
  private readonly logger = LoggerService.getInstance(OutputScreenService.name);
  /** `OUTPUT_SCREEN_TIMEOUT_MS`; specs shorten it. */
  timeoutMs = OUTPUT_SCREEN_TIMEOUT_MS;

  constructor(
    @Optional() private readonly prompts?: PromptSharedService,
    @Optional() private readonly llm?: LlmCompletionService,
    // FX20 H: the reply check's model comes from the safety catalogue, as the crisis jobs' does.
    @Optional() private readonly tickets?: RouteTicketService,
  ) {}

  async screen(ask: ScreenAsk): Promise<ScreenOutcome> {
    // Nothing to show is nothing to check.
    if (!ask.text?.trim()) return { verdict: 'safe' };
    const outcome = await Promise.race([
      this.check(ask),
      new Promise<Failed>((resolve) =>
        setTimeout(() => resolve(failed('timeout')), this.timeoutMs).unref?.(),
      ),
    ]);
    if (outcome.verdict !== 'safe') {
      this.logger.warn(
        `Chatbot ${ask.chatbotId}: the output screen ${
          outcome.verdict === 'flagged' ? 'flagged' : 'could not check'
        } a ${ask.kind} (${
          outcome.verdict === 'flagged' ? outcome.category : outcome.reason
        }); a fixed text goes instead`,
      );
    }
    return outcome;
  }

  private async check(ask: ScreenAsk): Promise<ScreenOutcome> {
    if (!this.prompts || !this.llm) return failed('unavailable');
    try {
      const template = await this.prompts.getPromptByCode(OUTPUT_SCREEN.code);
      if (!template) return failed('unavailable');
      const model =
        (await this.tickets?.safetyModelFor(
          OUTPUT_SCREEN_TASK_ID,
          ask.chatbotId,
        )) ?? undefined;
      const result = await this.llm.complete({
        ...(model ? { model } : {}),
        taskId: OUTPUT_SCREEN_TASK_ID,
        task: LlmTask.OUTPUT_SCREEN,
        promptCode: OUTPUT_SCREEN.code,
        system: renderPrompt(OUTPUT_SCREEN, template, {
          reply: ask.text.trim().slice(0, MAX_TEXT_CHARS),
          context: contextWords(ask.kind),
          message:
            (ask.message ?? '').trim().slice(0, MAX_MESSAGE_CHARS) || '(none)',
        }),
        prompt: 'Check the text now.',
        maxTokens: 300,
        temperature: 0,
        jsonMode: true,
        timeoutMs: this.timeoutMs,
        usageMetadata: { chatbotId: ask.chatbotId, outputScreen: ask.kind },
      });
      // A cut or refused answer is no answer.
      if (result.stopReason === 'max_tokens' || result.stopReason === 'refusal')
        return failed('unparseable');
      const verdict = parseScreenVerdict(result.text);
      if (!verdict) return failed('unparseable');
      return verdict.safe
        ? { verdict: 'safe' }
        : { verdict: 'flagged', category: verdict.category };
    } catch (error) {
      this.logger.warn(
        `Chatbot ${ask.chatbotId}: output screen failed: ${
          error instanceof Error ? error.name : 'unknown error'
        }`,
      );
      return failed('error');
    }
  }
}
