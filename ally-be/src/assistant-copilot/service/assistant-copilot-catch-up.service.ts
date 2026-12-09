import { Injectable, Optional } from '@nestjs/common';
import { GoLiveGateService } from 'src/chatbot/safety/go-live-gate.service';
import { versionOf } from 'src/bot-draft/home/home-fields';
import { LlmCompletionService } from 'src/llm-agent/service/llm-completion.service';
import { PromptSharedService } from 'src/prompt/service/prompt-shared.service';
import { LlmTask } from 'src/learn/enum/llm-task.enum';
import { LoggerService } from 'src/logger/logger.service';
import { measureLine } from 'src/bot-draft/scorecard/success-measure';
import { SuccessMeasureService } from 'src/bot-draft/scorecard/success-measure.service';
import {
  ASSISTANT_COPILOT_AI_TASKS,
  ASSISTANT_COPILOT_PROMPTS,
} from '../constants/assistant-copilot.constants';
import { ChangeActor, ChangeArea } from '../enum/assistant-copilot.enum';
import { AssistantCopilotSessionRepository } from '../repository/assistant-copilot.repository';
import { ChangeEventService } from './change-event.service';
import { AssistantCopilotThreadService } from './assistant-copilot-thread.service';
import { AssistantCopilotMeteringService } from './assistant-copilot-metering.service';
import { AssistantCopilotAccessService } from './assistant-copilot-access.service';

/** One line of a catch-up card, with where it came from (every line links to its source). */
export interface CatchUpLine {
  text: string;
  source: { kind: 'note' | 'change' | 'todo'; id: string } | null;
}

export interface CatchUpCard {
  kind: 'catch_up' | 'since_last_visit';
  lines: CatchUpLine[];
  /** True when the stored summary was reused (nothing changed since it was built). */
  reused: boolean;
  builtAt: string | null;
}

const MAX_LINES = 8;

/**
 * "Catch me up" (C12, function only; the card is P6). Built from the decision notes, the change
 * history and the to-do list — never the raw thread or the text of documents (D10), so it cannot
 * quote private material. Stored on the session and rebuilt only when what it is built from
 * changed. "Since you last looked" needs no model: it counts the History since this person's own
 * last visit.
 *
 * Until the interview's to-do list exists (B5, P5), the to-do lines are the go-live checklist's
 * missing steps.
 *
 * Good Bots phase 2: both cards end with the success measure's number when there is one, worked
 * out on each read with no model (`measureLine`), so the stored summary never carries an old one.
 */
@Injectable()
export class AssistantCopilotCatchUpService {
  private readonly logger = LoggerService.getInstance(
    AssistantCopilotCatchUpService.name,
  );

  constructor(
    private readonly sessions: AssistantCopilotSessionRepository,
    private readonly changes: ChangeEventService,
    private readonly thread: AssistantCopilotThreadService,
    private readonly goLive: GoLiveGateService,
    private readonly access: AssistantCopilotAccessService,
    private readonly metering: AssistantCopilotMeteringService,
    private readonly llmCompletion: LlmCompletionService,
    private readonly prompts: PromptSharedService,
    @Optional() private readonly measure?: SuccessMeasureService,
  ) {}

  /** The success measure's number as a line of its own (no source to link), or none. */
  private async measureLines(chatbotId: string): Promise<CatchUpLine[]> {
    const view = await this.measure?.forChatbot(chatbotId).catch(() => null);
    const text = measureLine(view ?? null);
    return text ? [{ text, source: null }] : [];
  }

  /** The route's entry: checks access, then builds or reuses the summary. */
  async forMember(chatbotId: string, userId: number): Promise<CatchUpCard> {
    const reader = await this.access.assertMember(chatbotId, userId);
    return this.catchUp(chatbotId, userId, {
      runId: `catch-up:${chatbotId}:${Date.now()}`,
      creatorUserId: reader.chatbot.createdBy ?? null,
    });
  }

  async catchUp(
    chatbotId: string,
    userId: number,
    run: { runId: string; creatorUserId: number | null },
  ): Promise<CatchUpCard> {
    const session = await this.sessions.ensure(chatbotId, userId);
    const notes = await this.thread.notes(chatbotId);
    const history = (
      await this.changes.history(chatbotId, { limit: 40 })
    ).filter((h) => !h.undone);
    const check = await this.goLive.checklist(chatbotId).catch(() => null);
    const todo = check?.missing ?? [];

    const basis = versionOf({
      notes: notes.map((n) => [n.id, n.text, n.reason]),
      history: history.map((h) => h.id),
      todo: todo.map((t) => t.item),
    });
    if (session.catchUpText && session.catchUpBasis === basis) {
      return {
        kind: 'catch_up',
        lines: [
          ...(JSON.parse(session.catchUpText) as CatchUpLine[]),
          ...(await this.measureLines(chatbotId)),
        ],
        reused: true,
        builtAt: session.catchUpAt
          ? new Date(session.catchUpAt).toISOString()
          : null,
      };
    }

    const sources = [
      ...notes.map((n) => ({
        id: `note:${n.id}`,
        text: `Decision: ${n.text}${n.reason ? ` (because ${n.reason})` : ''}`,
      })),
      ...history.slice(0, 25).map((h) => ({
        id: `change:${h.id}`,
        text: `${h.at.slice(0, 10)} ${h.who ?? (h.actor === ChangeActor.COPILOT ? 'Copilot' : 'Someone')}: ${h.summary}${
          h.badge === 'waiting' ? ' (waiting to go live)' : ''
        }`,
      })),
      ...todo.map((t) => ({
        id: `todo:${t.item}`,
        text: `Still to do: ${t.message}`,
      })),
    ];
    const lines = sources.length
      ? await this.summarise(sources, chatbotId, run)
      : [{ text: 'Nothing has been decided or changed yet.', source: null }];

    session.catchUpText = JSON.stringify(lines);
    session.catchUpBasis = basis;
    session.catchUpAt = new Date();
    await this.sessions.update(
      { id: session.id },
      {
        catchUpText: session.catchUpText,
        catchUpBasis: basis,
        catchUpAt: session.catchUpAt,
      },
    );
    return {
      kind: 'catch_up',
      lines: [...lines, ...(await this.measureLines(chatbotId))],
      reused: false,
      builtAt: session.catchUpAt.toISOString(),
    };
  }

  /**
   * "Since you last looked": counted from the History since this person's previous visit,
   * deterministic and free. Null on a first visit (that is the catch-up card's moment).
   */
  async sinceLastVisit(
    chatbotId: string,
    userId: number,
  ): Promise<CatchUpCard | null> {
    await this.access.assertMember(chatbotId, userId);
    const last = await this.thread.lastVisit(chatbotId, userId);
    if (!last) return null;
    const events = (await this.changes.since(chatbotId, last)).filter(
      (e) => e.userId !== userId,
    );
    if (!events.length)
      return {
        kind: 'since_last_visit',
        lines: await this.measureLines(chatbotId),
        reused: false,
        builtAt: null,
      };
    const names = await this.changes.namesOf(events.map((e) => e.userId));
    const byWho = new Map<string, { count: number; firstId: string }>();
    let knowledge = 0;
    let knowledgeId = '';
    for (const event of events) {
      if (event.area === ChangeArea.KNOWLEDGE) {
        knowledge += 1;
        knowledgeId ||= event.id;
        continue;
      }
      const who =
        event.actor === ChangeActor.COPILOT && !event.userId
          ? 'the copilot'
          : (event.userId && names.get(event.userId)) || 'a teammate';
      const entry = byWho.get(who) ?? { count: 0, firstId: event.id };
      entry.count += 1;
      byWho.set(who, entry);
    }
    const lines: CatchUpLine[] = [...byWho.entries()].map(([who, e]) => ({
      text: `${e.count} change${e.count === 1 ? '' : 's'} by ${who}`,
      source: { kind: 'change', id: e.firstId },
    }));
    if (knowledge) {
      lines.push({
        text: `${knowledge} knowledge change${knowledge === 1 ? '' : 's'}`,
        source: { kind: 'change', id: knowledgeId },
      });
    }
    lines.push(...(await this.measureLines(chatbotId)));
    return {
      kind: 'since_last_visit',
      lines,
      reused: false,
      builtAt: new Date().toISOString(),
    };
  }

  private async summarise(
    sources: { id: string; text: string }[],
    chatbotId: string,
    run: { runId: string; creatorUserId: number | null },
  ): Promise<CatchUpLine[]> {
    const template =
      (await this.prompts
        .getPromptByCode(ASSISTANT_COPILOT_PROMPTS.CATCH_UP)
        .catch(() => null)) ??
      'Write at most eight short lines catching a new teammate up on a good bot: what it is ' +
        'for, who it serves, the main decisions, what is live and what is waiting, what is ' +
        'left. Use only the items given. Answer in JSON: {"lines":[{"text":"...","source":"<id>"}]}.';
    try {
      const result = await this.llmCompletion.complete({
        taskId: ASSISTANT_COPILOT_AI_TASKS.CATCH_UP,
        task: LlmTask.ASSISTANT_COPILOT_CATCH_UP,
        promptCode: ASSISTANT_COPILOT_PROMPTS.CATCH_UP,
        system: template,
        prompt: sources.map((s) => `[${s.id}] ${s.text}`).join('\n'),
        maxTokens: 900,
        jsonMode: true,
        usageMetadata: { chatbotId },
      });
      await this.metering.record({
        chatbotId,
        creatorUserId: run.creatorUserId,
        runId: run.runId,
        step: 2_000,
        provider: result.provider,
        model: result.model,
        usage: result.usage,
        taskId: ASSISTANT_COPILOT_AI_TASKS.CATCH_UP,
        llmTask: LlmTask.ASSISTANT_COPILOT_CATCH_UP,
        analyticsRecorded: true,
      });
      const parsed = JSON.parse(result.text) as {
        lines?: { text?: string; source?: string }[];
      };
      const known = new Set(sources.map((s) => s.id));
      const lines = (parsed.lines ?? [])
        .filter((l) => l?.text)
        .slice(0, MAX_LINES)
        .map((l) => ({
          text: String(l.text).slice(0, 240),
          source: sourceOf(l.source, known),
        }));
      if (lines.length) return lines;
    } catch (error) {
      this.logger.warn(
        `Catch-up for ${chatbotId} fell back to the plain list: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
    }
    // Without the model: the newest items as they are, still linked.
    return sources.slice(0, MAX_LINES).map((s) => ({
      text: s.text,
      source: sourceOf(s.id, new Set([s.id])),
    }));
  }
}

function sourceOf(raw: unknown, known: Set<string>): CatchUpLine['source'] {
  const id = String(raw ?? '');
  if (!known.has(id)) return null;
  const [kind, ...rest] = id.split(':');
  return kind === 'note' || kind === 'change' || kind === 'todo'
    ? { kind, id: rest.join(':') }
    : null;
}
