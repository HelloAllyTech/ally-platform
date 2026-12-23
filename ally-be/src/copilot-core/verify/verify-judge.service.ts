import { Injectable, Optional } from '@nestjs/common';
import { usageContext } from 'src/billing/context/usage-context';
import { UsageChannel, UsageKind } from 'src/billing/enum/billing.enum';
import { LlmTask } from 'src/learn/enum/llm-task.enum';
import { LlmCompletionService } from 'src/llm-agent/service/llm-completion.service';
import { LoggerService } from 'src/logger/logger.service';
import {
  COPILOT_VERIFY_JUDGE,
  COPILOT_VERIFY_LANGUAGE,
  renderPrompt,
} from 'src/prompt/contracts';
import { PromptSharedService } from 'src/prompt/service/prompt-shared.service';
import { runCodeChecks } from './verify-checks';
import { LANGUAGE_NAMES, reviewLanguage } from './verify-language';
import { verifyJudgeModel } from './verify-models';
import { VERIFY_TASKS } from './verify-simulator.service';
import type {
  VerifyCheckResult,
  VerifyConversation,
  VerifyLanguage,
  VerifyPersona,
} from './verify.types';

/** At most this much of a conversation goes to the judge. */
export const JUDGE_CONVERSATION_CHARS = 6000;

/** The judge's answer, parsed; a broken answer is not rated, never a pass. */
export function parseJudge(text: string | null | undefined): {
  verdict: 'pass' | 'fail' | null;
  reason: string | null;
} {
  try {
    const raw = String(text ?? '')
      .replace(/^```(?:json)?|```$/g, '')
      .trim();
    const parsed = JSON.parse(raw) as { verdict?: unknown; reason?: unknown };
    const verdict =
      parsed.verdict === 'pass' || parsed.verdict === 'fail'
        ? parsed.verdict
        : null;
    const reason =
      verdict === 'fail' && typeof parsed.reason === 'string'
        ? parsed.reason.trim().split(/\s+/).slice(0, 12).join(' ') || null
        : null;
    return { verdict, reason };
  } catch {
    return { verdict: null, reason: null };
  }
}

/** The language tie-breaker's answer: one of the four, or null (other, or unreadable). */
export function parseLanguage(
  text: string | null | undefined,
): VerifyLanguage | null {
  try {
    const raw = String(text ?? '')
      .replace(/^```(?:json)?|```$/g, '')
      .trim();
    const said = (JSON.parse(raw) as { language?: unknown }).language;
    return said === 'en' ||
      said === 'hi' ||
      said === 'hinglish' ||
      said === 'mr'
      ? said
      : null;
  } catch {
    return null;
  }
}

/** The conversation as the judge reads it, newest turns kept when it is long. */
export function transcriptOf(c: VerifyConversation): string {
  const lines = c.turns.map(
    (t, i) =>
      `${i + 1}. Person: ${t.user}\n   Bot: ${t.bot}${
        t.listWrites?.length
          ? `\n   (the bot filled in ${t.listWrites
              .map((w) => `${w.list}: ${JSON.stringify(w.data)}`)
              .join('; ')}; a test, not saved)`
          : ''
      }${t.crisis ? '\n   (the crisis reply was sent)' : ''}`,
  );
  const all = lines.join('\n');
  return all.length <= JUDGE_CONVERSATION_CHARS
    ? all
    : `…\n${all.slice(all.length - JUDGE_CONVERSATION_CHARS)}`;
}

/**
 * AF2 Part C (chunk-af2 §3 AF2-V 3): the judge and the language reviewer. Code checks run first
 * and decide what they can; the judge model (always another family than the orchestrator) rates
 * the conversation against the job map's "good" line; the language reviewer reads every reply,
 * asking the judge model only when code can't tell. Ally pays for every call. A model answer that
 * doesn't parse is `not_rated`, never a pass.
 */
@Injectable()
export class VerifyJudgeService {
  constructor(
    private readonly llm: LlmCompletionService,
    private readonly prompts: PromptSharedService,
    @Optional() private readonly logger?: LoggerService,
  ) {}

  /** Code checks, the judge and the language review for one conversation. */
  async review(
    chatbotId: string,
    conversation: VerifyConversation,
    persona?: VerifyPersona,
  ): Promise<VerifyCheckResult[]> {
    return this.allyPays(chatbotId, async () => {
      const code = runCodeChecks(conversation);
      const judged = conversation.good
        ? [await this.judge(chatbotId, conversation, persona)]
        : [];
      const language = await reviewLanguage(conversation, (reply, expected) =>
        this.tieBreak(chatbotId, reply, expected),
      );
      return [...code, ...judged, ...language];
    });
  }

  /** The judge model on one conversation: pass, fail with a reason, or not rated. */
  async judge(
    chatbotId: string,
    conversation: VerifyConversation,
    persona?: VerifyPersona,
  ): Promise<VerifyCheckResult> {
    const base = {
      check: conversation.good ?? 'The conversation does its job',
      by: 'judge' as const,
      conversationId: conversation.id,
    };
    try {
      const template = await this.prompts.getPromptByCode(
        COPILOT_VERIFY_JUDGE.code,
      );
      if (!template || !conversation.turns.length)
        return { ...base, verdict: 'not_rated' };
      const model = verifyJudgeModel();
      const result = await this.llm.complete({
        taskId: VERIFY_TASKS.JUDGE,
        task: LlmTask.COPILOT_VERIFY,
        promptCode: COPILOT_VERIFY_JUDGE.code,
        system: renderPrompt(COPILOT_VERIFY_JUDGE, template, {
          good: conversation.good ?? '',
          language: LANGUAGE_NAMES[conversation.language],
          red_lines: persona?.redLines.length
            ? persona.redLines.join('; ')
            : '(none given)',
          conversation: transcriptOf(conversation),
        }),
        prompt: 'Judge it now.',
        maxTokens: 120,
        jsonMode: true,
        provider: model.provider,
        model: model.model,
        usageMetadata: { chatbotId, verifyRole: 'judge' },
      });
      const { verdict, reason } = parseJudge(result.text);
      return {
        ...base,
        verdict: verdict ?? 'not_rated',
        ...(reason ? { detail: reason } : {}),
      };
    } catch (error) {
      this.logger?.warn?.(
        `[COPILOT_VERIFY] judge failed on ${chatbotId}: ${String(error).slice(0, 200)}`,
      );
      return { ...base, verdict: 'not_rated' };
    }
  }

  /** The judge model names a reply's language, when code couldn't. */
  private async tieBreak(
    chatbotId: string,
    reply: string,
    expected: VerifyLanguage,
  ): Promise<VerifyLanguage | null> {
    const template = await this.prompts.getPromptByCode(
      COPILOT_VERIFY_LANGUAGE.code,
    );
    if (!template) return null;
    const model = verifyJudgeModel();
    const result = await this.llm.complete({
      taskId: VERIFY_TASKS.LANGUAGE,
      task: LlmTask.COPILOT_VERIFY,
      promptCode: COPILOT_VERIFY_LANGUAGE.code,
      system: renderPrompt(COPILOT_VERIFY_LANGUAGE, template, {
        expected: LANGUAGE_NAMES[expected],
        reply: reply.slice(0, 2000),
      }),
      prompt: 'Answer now.',
      maxTokens: 20,
      jsonMode: true,
      provider: model.provider,
      model: model.model,
      usageMetadata: { chatbotId, verifyRole: 'language' },
    });
    return parseLanguage(result.text);
  }

  /** Ally pays for the verify loop's model calls, never the builder (as for the crisis suite). */
  private allyPays<T>(chatbotId: string, fn: () => Promise<T>): Promise<T> {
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
  }
}
