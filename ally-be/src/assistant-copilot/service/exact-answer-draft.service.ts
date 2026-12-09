import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { ChatbotAccessService } from 'src/chatbot/service/chatbot-access.service';
import { ChatbotCapability } from 'src/chatbot/enum/chatbot.enum';
import { LlmCompletionService } from 'src/llm-agent/service/llm-completion.service';
import { PromptSharedService } from 'src/prompt/service/prompt-shared.service';
import { LlmTask } from 'src/learn/enum/llm-task.enum';
import {
  ASSISTANT_COPILOT_EXACT_ANSWER_DRAFT,
  renderPrompt,
} from 'src/prompt/contracts';
import {
  ExactAnswer,
  factsDiffer,
  factsOf,
  normalise,
} from 'src/chatbot/exact-answers/exact-answer';
import { AssistantCopilotMeteringService } from './assistant-copilot-metering.service';

export type DraftNeed = 'wordings' | 'hi' | 'hinglish';

export interface ExactAnswerDraft {
  wordings: string[];
  answers: { hi?: string; 'hi-latn'?: string };
  /** Drafts the facts check dropped (a number, day or name changed), for the log and evals. */
  dropped: number;
}

const TASK_ID = 'assistant-copilot-exact-answer-draft';
const LANGUAGE_NAMES: Record<string, string> = {
  en: 'English',
  hi: 'Hindi',
  'hi-latn': 'Hinglish',
};

/** "1,200" and "1200" are the same number. */
const plain = (text: string) => text.replace(/(\d),(?=\d)/g, '$1');

const same = (a: Set<string>, b: Set<string>) =>
  a.size === b.size && [...a].every((x) => b.has(x));

/**
 * A translation keeps every number and day of the answer, and adds none. A Hinglish one also keeps
 * the names (a Devanagari one spells them in its own script, so names are not compared there).
 */
export function keepsFacts(
  answer: string,
  draft: string,
  script: 'devanagari' | 'roman',
): boolean {
  const a = factsOf(plain(answer));
  const d = factsOf(plain(draft));
  if (!same(a.numbers, d.numbers) || !same(a.days, d.days)) return false;
  if (!same(a.months, d.months)) return false;
  if (script === 'roman') {
    const draftWords = new Set(normalise(draft).split(' '));
    if ([...a.names].some((name) => !draftWords.has(name))) return false;
  }
  return true;
}

/** Parse P4 and keep only drafts that pass the facts check. */
export function parseDraft(
  text: string | null | undefined,
  input: { question: string; answer: string; need: DraftNeed[] },
): ExactAnswerDraft {
  let parsed: { wordings?: unknown; answers?: Record<string, unknown> } = {};
  try {
    parsed = JSON.parse(
      String(text ?? '')
        .replace(/^```(?:json)?|```$/g, '')
        .trim(),
    );
  } catch {
    return { wordings: [], answers: {}, dropped: 0 };
  }
  let dropped = 0;
  const item: ExactAnswer = {
    id: 'draft',
    question: input.question,
    wordings: [],
    answers: { en: input.answer },
    on: true,
  } as ExactAnswer;
  const seen = new Set([normalise(input.question)]);
  const wordings: string[] = [];
  if (input.need.includes('wordings') && Array.isArray(parsed.wordings)) {
    for (const raw of parsed.wordings) {
      const wording = String(raw ?? '')
        .trim()
        .slice(0, 200);
      const key = normalise(wording);
      if (!wording || seen.has(key)) continue;
      // Same meaning only: a wording with another day, date, number or name is a different question.
      if (factsDiffer(wording, item)) {
        dropped += 1;
        continue;
      }
      seen.add(key);
      wordings.push(wording);
      if (wordings.length >= 5) break;
    }
  }
  const answers: ExactAnswerDraft['answers'] = {};
  const hi = String(parsed.answers?.hi ?? '').trim();
  if (input.need.includes('hi') && hi) {
    if (keepsFacts(input.answer, hi, 'devanagari'))
      answers.hi = hi.slice(0, 2_000);
    else dropped += 1;
  }
  const hinglish = String(parsed.answers?.hinglish ?? '').trim();
  if (input.need.includes('hinglish') && hinglish) {
    if (keepsFacts(input.answer, hinglish, 'roman')) {
      answers['hi-latn'] = hinglish.slice(0, 2_000);
    } else dropped += 1;
  }
  return { wordings, answers, dropped };
}

/**
 * OX1 P4 (E6, E8): drafts other ways to ask an exact answer's question and its Hindi and Hinglish
 * answers. Writes nothing: the drafts fill the form, and they reach people only once an Author or
 * Editor saves them (E9). Only those who can build may ask, as it runs the model on the creator's
 * account.
 */
@Injectable()
export class ExactAnswerDraftService {
  constructor(
    private readonly access: ChatbotAccessService,
    private readonly llm: LlmCompletionService,
    private readonly prompts: PromptSharedService,
    private readonly metering: AssistantCopilotMeteringService,
  ) {}

  async draft(
    chatbotId: string,
    userId: number,
    input: {
      question: string;
      answer: string;
      answerLanguage?: string | null;
      need: DraftNeed[];
    },
  ): Promise<ExactAnswerDraft> {
    const { chatbot } = await this.access.assertCan(
      chatbotId,
      ChatbotCapability.BUILD,
      userId,
    );
    const need = [...new Set(input.need)];
    const template = await this.prompts.getPromptByCode(
      ASSISTANT_COPILOT_EXACT_ANSWER_DRAFT.code,
    );
    if (!template) {
      throw new ServiceUnavailableException({
        errorCode: 'draft_unavailable',
        message: 'Suggestions are not available right now.',
      });
    }
    const result = await this.llm.complete({
      taskId: TASK_ID,
      task: LlmTask.ASSISTANT_COPILOT_EXACT_ANSWER_DRAFT,
      promptCode: ASSISTANT_COPILOT_EXACT_ANSWER_DRAFT.code,
      system: renderPrompt(ASSISTANT_COPILOT_EXACT_ANSWER_DRAFT, template, {
        question: input.question.slice(0, 300),
        answer: input.answer.slice(0, 1_500),
        answer_language:
          LANGUAGE_NAMES[input.answerLanguage ?? 'en'] ?? 'English',
        need: need.join(', '),
      }),
      prompt: 'Answer now.',
      maxTokens: 900,
      jsonMode: true,
      usageMetadata: { chatbotId },
    });
    await this.metering
      .record({
        chatbotId,
        creatorUserId: Number(chatbot.createdBy ?? 0),
        runId: `exact-answer-draft-${Date.now()}`,
        step: 3_000,
        provider: result.provider,
        model: result.model,
        usage: result.usage,
        taskId: TASK_ID,
        llmTask: LlmTask.ASSISTANT_COPILOT_EXACT_ANSWER_DRAFT,
        analyticsRecorded: true,
      })
      .catch(() => undefined);
    return parseDraft(result.text, { ...input, need });
  }
}
