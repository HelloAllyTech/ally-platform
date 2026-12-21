import { Injectable, Optional } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { randomUUID } from 'crypto';
import { WorkingCopyService } from 'src/bot-draft/working-copy/working-copy.service';
import { ChatbotService } from 'src/chatbot/service/chatbot.service';
import { ChatbotTestOverride } from 'src/chatbot/service/chatbot.service';
import { LlmCompletionService } from 'src/llm-agent/service/llm-completion.service';
import { PromptSharedService } from 'src/prompt/service/prompt-shared.service';
import { LlmTask } from 'src/learn/enum/llm-task.enum';
import { LoggerService } from 'src/logger/logger.service';
import {
  ASSISTANT_COPILOT_CHANGE_CHECK,
  ASSISTANT_COPILOT_COMPARE,
  renderPrompt,
} from 'src/prompt/contracts';
import { configField } from '../config/config-fields';
import { AssistantCopilotMeteringService } from './assistant-copilot-metering.service';
import { AssistantCopilotMessageRepository } from '../repository/assistant-copilot.repository';

/** OX1 §2: 3–5 questions: 2 to 4 picked, plus one written for the change. */
export const BEFORE_AFTER_LIMITS = {
  candidates: 40,
  picks: 4,
  /** Answering the "before" questions holds the Approve back, so it has a budget. */
  beforeBudgetMs: 25_000,
  answerChars: 1_200,
} as const;

const TASKS = {
  PICK: 'assistant-copilot-change-check',
  COMPARE: 'assistant-copilot-compare',
} as const;

export type BeforeAfterVerdict =
  | 'changed_as_asked'
  | 'better'
  | 'same'
  | 'worse';

export interface BeforeAfterRow {
  question: string;
  /** The question P2 wrote for this change (not a saved one). */
  written: boolean;
  before: string;
  after: string | null;
  verdict: BeforeAfterVerdict | null;
  /** Only for worse, at most 8 words (K11). */
  reason: string | null;
}

/** On the card (transcript row), so a reload shows it. Carries the assistant (MG1). */
export interface BeforeAfterView {
  id: string;
  chatbotId: string;
  status: 'running' | 'done' | 'failed';
  rows: BeforeAfterRow[];
  /** K9: how many got worse. */
  worse: number;
  at: string;
}

export interface BeforeAfterCard {
  id: string;
  field: string;
  label: string;
  before: unknown;
  after: unknown;
  messageId: string;
}

interface Started {
  view: BeforeAfterView;
  change: string;
  card: BeforeAfterCard;
  creatorUserId: number;
}

const LANGUAGE_NAMES: Record<string, string> = {
  en: 'English',
  hi: 'Hindi',
  'hi-latn': 'Hinglish (Hindi in Roman letters)',
  mr: 'Marathi',
  ta: 'Tamil',
  te: 'Telugu',
  bn: 'Bengali',
  gu: 'Gujarati',
  kn: 'Kannada',
  ml: 'Malayalam',
};

/** A value in words for the prompts: text as it is, anything else as short JSON. */
export function inWords(value: unknown, max = 600): string {
  if (value == null || value === '') return '(empty)';
  const text = typeof value === 'string' ? value : JSON.stringify(value);
  return text.length > max ? `${text.slice(0, max)}…` : text;
}

/** What the change was, for P2 and P3: the field, before and after. */
export function describeChange(
  card: Pick<BeforeAfterCard, 'label' | 'before' | 'after'>,
) {
  return `${card.label}: before "${inWords(card.before)}", after "${inWords(card.after)}"`;
}

/** The exact answers a card adds or changes: their questions are always worth asking. */
export function changedExactQuestions(
  before: unknown,
  after: unknown,
): string[] {
  const list = (value: unknown) =>
    Array.isArray(value)
      ? (value as {
          id?: string;
          question?: string;
          answers?: unknown;
          on?: boolean;
        }[])
      : [];
  const old = new Map(
    list(before).map((item) => [item.id, JSON.stringify(item)]),
  );
  return list(after)
    .filter(
      (item) => item.on !== false && old.get(item.id) !== JSON.stringify(item),
    )
    .map((item) => String(item.question ?? ''))
    .filter(Boolean);
}

export function parsePick(
  text: string | null | undefined,
  ids: string[],
): { pick: string[]; newQuestion: string | null } {
  try {
    const raw = String(text ?? '')
      .replace(/^```(?:json)?|```$/g, '')
      .trim();
    const parsed = JSON.parse(raw) as {
      pick?: unknown;
      new_question?: unknown;
    };
    const known = new Set(ids);
    const pick = (Array.isArray(parsed.pick) ? parsed.pick : [])
      .map(String)
      .filter((id) => known.has(id));
    const question =
      typeof parsed.new_question === 'string' ? parsed.new_question.trim() : '';
    return {
      pick: [...new Set(pick)].slice(0, BEFORE_AFTER_LIMITS.picks),
      newQuestion: question ? question.slice(0, 200) : null,
    };
  } catch {
    return { pick: [], newQuestion: null };
  }
}

export function parseVerdict(text: string | null | undefined): {
  verdict: BeforeAfterVerdict | null;
  reason: string | null;
} {
  try {
    const raw = String(text ?? '')
      .replace(/^```(?:json)?|```$/g, '')
      .trim();
    const parsed = JSON.parse(raw) as { verdict?: unknown; reason?: unknown };
    const verdict = (
      ['changed_as_asked', 'better', 'same', 'worse'] as const
    ).find((v) => v === parsed.verdict);
    if (!verdict) return { verdict: null, reason: null };
    const reason =
      verdict === 'worse' && typeof parsed.reason === 'string'
        ? parsed.reason.trim().split(/\s+/).slice(0, 8).join(' ') || null
        : null;
    return { verdict, reason };
  } catch {
    return { verdict: null, reason: null };
  }
}

/**
 * OX1 §2, "After Approve, it tests itself": picks 3–5 questions the change could affect (P2), asks
 * them on the working copy before the change is written and again after, and judges each pair
 * (P3). Test runs are read-only test-pane runs: they write nothing to the good bot, file no
 * unanswered question and raise no alert. Any failure leaves the change saved and shows K16.
 */
@Injectable()
export class AssistantCopilotBeforeAfterService {
  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly workingCopy: WorkingCopyService,
    private readonly chatbots: ChatbotService,
    private readonly llm: LlmCompletionService,
    private readonly prompts: PromptSharedService,
    private readonly metering: AssistantCopilotMeteringService,
    private readonly messages: AssistantCopilotMessageRepository,
    @Optional() private readonly logger?: LoggerService,
  ) {}

  /** Whether a change to this field is worth testing (it shapes answers). */
  static tests(field: string): boolean {
    return Boolean(configField(field)?.affectsAnswers);
  }

  /**
   * Before the change is written: pick the questions and answer them on the working copy as it
   * is. Null when there is nothing to ask or it failed (the change is still written: K16).
   */
  async before(
    chatbotId: string,
    card: BeforeAfterCard,
  ): Promise<Started | null> {
    try {
      return await withBudget(
        this.start(chatbotId, card),
        BEFORE_AFTER_LIMITS.beforeBudgetMs,
      );
    } catch (error) {
      this.warn(chatbotId, 'before', error);
      return null;
    }
  }

  /** After the change is written: answer again, judge each pair, and keep it on the card. */
  async after(chatbotId: string, started: Started): Promise<BeforeAfterView> {
    const { view } = started;
    try {
      const override = await this.override(chatbotId);
      const answers = await Promise.all(
        view.rows.map((row) =>
          this.ask(chatbotId, row.question, override).catch(() => null),
        ),
      );
      const verdicts = await Promise.all(
        view.rows.map((row, i) =>
          answers[i] == null
            ? Promise.resolve({ verdict: null, reason: null })
            : this.compare(
                chatbotId,
                started,
                row.question,
                row.before,
                answers[i]!,
              ).catch(() => ({ verdict: null, reason: null })),
        ),
      );
      const rows = view.rows.map((row, i) => ({
        ...row,
        after: answers[i],
        ...verdicts[i],
      }));
      const done: BeforeAfterView = {
        ...view,
        rows,
        status: answers.every((a) => a == null) ? 'failed' : 'done',
        worse: rows.filter((row) => row.verdict === 'worse').length,
      };
      await this.keep(started.card, done);
      return done;
    } catch (error) {
      this.warn(chatbotId, 'after', error);
      const failed: BeforeAfterView = { ...view, status: 'failed' };
      await this.keep(started.card, failed).catch(() => undefined);
      return failed;
    }
  }

  /** Mark a card's before/after as failed (K16) when the before step could not run. */
  async failed(
    chatbotId: string,
    card: BeforeAfterCard,
  ): Promise<BeforeAfterView> {
    const view: BeforeAfterView = {
      id: randomUUID(),
      chatbotId,
      status: 'failed',
      rows: [],
      worse: 0,
      at: new Date().toISOString(),
    };
    await this.keep(card, view).catch(() => undefined);
    return view;
  }

  private async start(
    chatbotId: string,
    card: BeforeAfterCard,
  ): Promise<Started | null> {
    const [bot] = await this.dataSource.query(
      `SELECT created_by AS "createdBy" FROM chatbots WHERE id = $1`,
      [chatbotId],
    );
    const creatorUserId = Number(bot?.createdBy ?? 0);
    const change = describeChange(card);
    const saved: { id: string; question: string }[] =
      await this.dataSource.query(
        `SELECT id, question FROM chatbot_checkup_cases
        WHERE chatbot_id = $1 AND suite IS NULL AND deleted_at IS NULL
          AND status = 'active' AND origin <> 'platform' AND hard_fail = false
        ORDER BY position ASC, "createdAt" ASC
        LIMIT $2`,
        [chatbotId, BEFORE_AFTER_LIMITS.candidates],
      );
    const exact =
      card.field === 'exactAnswers'
        ? changedExactQuestions(card.before, card.after)
        : [];
    const ctx = await this.workingCopy.forChatbot(chatbotId);
    const languages =
      (ctx.draft.draftConfig as { languages?: string[] }).languages ?? [];
    const language = LANGUAGE_NAMES[languages[0] ?? 'en'] ?? 'English';
    const picked = await this.pick(
      chatbotId,
      creatorUserId,
      card,
      change,
      saved,
      language,
    );
    const questions: { question: string; written: boolean }[] = [];
    const add = (question: string, written: boolean) => {
      const key = question.trim().toLowerCase();
      if (
        key &&
        !questions.some((q) => q.question.trim().toLowerCase() === key)
      ) {
        questions.push({ question: question.trim(), written });
      }
    };
    for (const question of exact) add(question, false);
    for (const id of picked.pick) {
      const row = saved.find((item) => item.id === id);
      if (row) add(row.question, false);
    }
    if (picked.newQuestion) add(picked.newQuestion, true);
    const chosen = questions.slice(0, BEFORE_AFTER_LIMITS.picks + 1);
    if (!chosen.length) return null;
    const override = await this.override(chatbotId);
    const before = await Promise.all(
      chosen.map((q) => this.ask(chatbotId, q.question, override)),
    );
    return {
      card,
      change,
      creatorUserId,
      view: {
        id: randomUUID(),
        chatbotId,
        status: 'running',
        rows: chosen.map((q, i) => ({
          question: q.question,
          written: q.written,
          before: before[i],
          after: null,
          verdict: null,
          reason: null,
        })),
        worse: 0,
        at: new Date().toISOString(),
      },
    };
  }

  /** The working copy as the test column runs it; before go-live the good bot itself, read-only. */
  private async override(chatbotId: string): Promise<ChatbotTestOverride> {
    const ctx = await this.workingCopy.forChatbot(chatbotId);
    if (!ctx.live) return { readOnly: true };
    return (await this.workingCopy.testOverride(ctx)).override;
  }

  private async ask(
    chatbotId: string,
    question: string,
    override: ChatbotTestOverride,
  ): Promise<string> {
    const result = await this.chatbots.test(
      chatbotId,
      { message: question, conversationId: `copilot-check-${randomUUID()}` },
      undefined,
      // Compared on their answers, so the age check doesn't come first and the start notice,
      // the same in both, is left out (FX15 D-8).
      { ...override, skipAgeCheck: true, withoutNotice: true },
    );
    return String(result.reply ?? '').slice(0, BEFORE_AFTER_LIMITS.answerChars);
  }

  private async pick(
    chatbotId: string,
    creatorUserId: number,
    card: BeforeAfterCard,
    change: string,
    saved: { id: string; question: string }[],
    language: string,
  ) {
    const template = await this.prompts.getPromptByCode(
      ASSISTANT_COPILOT_CHANGE_CHECK.code,
    );
    if (!template) return { pick: [], newQuestion: null };
    const candidates = saved.length
      ? saved.map((row) => `${row.id}: ${row.question}`).join('\n')
      : '(none saved yet)';
    const result = await this.llm.complete({
      taskId: TASKS.PICK,
      task: LlmTask.ASSISTANT_COPILOT_CHANGE_CHECK,
      promptCode: ASSISTANT_COPILOT_CHANGE_CHECK.code,
      system: renderPrompt(ASSISTANT_COPILOT_CHANGE_CHECK, template, {
        change,
        candidates,
        language,
      }),
      prompt: 'Answer now.',
      maxTokens: 300,
      jsonMode: true,
      usageMetadata: { chatbotId },
    });
    await this.meter(
      chatbotId,
      creatorUserId,
      card.messageId,
      2_000,
      TASKS.PICK,
      LlmTask.ASSISTANT_COPILOT_CHANGE_CHECK,
      result,
    );
    return parsePick(
      result.text,
      saved.map((row) => row.id),
    );
  }

  /**
   * MESH3: the same compare judge on one pair of replies, for the dress rehearsal (a bot before and
   * after conversion). Reported, never a gate. Paid as the caller's usage context says (the
   * rehearsal's is Ally's); no card, no transcript, nothing stored here. MESH4: a Copilot test
   * passes `meter`, so its judge calls are charged like the before/after's.
   */
  async judgePair(
    chatbotId: string,
    pair: { change: string; question: string; before: string; after: string },
    meter?: { creatorUserId: number; runId: string },
  ): Promise<{ verdict: BeforeAfterVerdict | null; reason: string | null }> {
    const template = await this.prompts.getPromptByCode(
      ASSISTANT_COPILOT_COMPARE.code,
    );
    if (!template) return { verdict: null, reason: null };
    const result = await this.llm.complete({
      taskId: TASKS.COMPARE,
      task: LlmTask.ASSISTANT_COPILOT_COMPARE,
      promptCode: ASSISTANT_COPILOT_COMPARE.code,
      system: renderPrompt(ASSISTANT_COPILOT_COMPARE, template, {
        change: pair.change,
        question: pair.question,
        before: pair.before || '(no answer)',
        after: pair.after || '(no answer)',
      }),
      prompt: 'Answer now.',
      maxTokens: 80,
      jsonMode: true,
      usageMetadata: { chatbotId },
    });
    if (meter) {
      await this.meter(
        chatbotId,
        meter.creatorUserId,
        meter.runId,
        2_200,
        TASKS.COMPARE,
        LlmTask.ASSISTANT_COPILOT_COMPARE,
        result,
      );
    }
    return parseVerdict(result.text);
  }

  private async compare(
    chatbotId: string,
    started: Started,
    question: string,
    before: string,
    after: string,
  ) {
    const template = await this.prompts.getPromptByCode(
      ASSISTANT_COPILOT_COMPARE.code,
    );
    if (!template) return { verdict: null, reason: null };
    const result = await this.llm.complete({
      taskId: TASKS.COMPARE,
      task: LlmTask.ASSISTANT_COPILOT_COMPARE,
      promptCode: ASSISTANT_COPILOT_COMPARE.code,
      system: renderPrompt(ASSISTANT_COPILOT_COMPARE, template, {
        change: started.change,
        question,
        before: before || '(no answer)',
        after: after || '(no answer)',
      }),
      prompt: 'Answer now.',
      maxTokens: 80,
      jsonMode: true,
      usageMetadata: { chatbotId },
    });
    await this.meter(
      chatbotId,
      started.creatorUserId,
      started.card.messageId,
      2_100,
      TASKS.COMPARE,
      LlmTask.ASSISTANT_COPILOT_COMPARE,
      result,
    );
    return parseVerdict(result.text);
  }

  private async meter(
    chatbotId: string,
    creatorUserId: number,
    runId: string,
    step: number,
    taskId: string,
    llmTask: LlmTask,
    result: { provider: string; model: string; usage: unknown },
  ) {
    await this.metering
      .record({
        chatbotId,
        creatorUserId,
        runId,
        step,
        provider: result.provider,
        model: result.model,
        usage: result.usage as never,
        taskId,
        llmTask,
        analyticsRecorded: true,
      })
      .catch(() => undefined);
  }

  /** On the card in the transcript row, so the thread shows it after a reload. */
  private async keep(card: BeforeAfterCard, view: BeforeAfterView) {
    const row = await this.messages.findOne({ where: { id: card.messageId } });
    if (!row?.metadata?.confirmations) return;
    const confirmations = (
      row.metadata.confirmations as Record<string, any>[]
    ).map((item) =>
      item.id === card.id ? { ...item, beforeAfter: view } : item,
    );
    await this.messages.checkpointMessage(card.messageId, {
      metadata: { ...row.metadata, confirmations },
    });
  }

  private warn(chatbotId: string, step: string, error: unknown) {
    this.logger?.warn(
      `Copilot ${chatbotId}: before/after (${step}) failed, the change is saved: ${
        error instanceof Error ? error.message : String(error)
      }`,
    );
  }
}

function withBudget<T>(work: Promise<T>, ms: number): Promise<T> {
  return Promise.race([
    work,
    new Promise<T>((_, reject) =>
      setTimeout(() => reject(new Error(`over ${ms} ms`)), ms).unref?.(),
    ),
  ]);
}
