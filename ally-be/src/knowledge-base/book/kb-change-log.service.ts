import { Injectable, Optional } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { randomUUID } from 'crypto';
import { DataSource } from 'typeorm';
import { LoggerService } from 'src/logger/logger.service';
import {
  ChangeActor,
  ChangeArea,
  ChangeOrigin,
  ChangeState,
} from 'src/assistant-copilot/enum/assistant-copilot.enum';
import {
  ASSISTANT_CHANGE,
  AssistantChangeInput,
} from 'src/assistant-copilot/type/change-event.type';
import { KbChangeEvent, KbChangeKind } from '../entity/kb-change-event.entity';

export interface KbChangeInput {
  chatbotId: string;
  userId: number | null;
  kind: KbChangeKind;
  summary: string;
  subject?: Record<string, unknown>;
  before?: Record<string, unknown> | null;
  after?: Record<string, unknown> | null;
  /**
   * Groups the events of one knowledge operation (P4's change history undoes them together).
   * One is made when absent, so every call is one operation unless the caller says otherwise.
   */
  operationId?: string;
  /** Where it was made: by hand on the knowledge screen (default) or by reading a source. */
  origin?: ChangeOrigin.FORM | ChangeOrigin.UPLOAD | ChangeOrigin.COPILOT;
  /**
   * The unified History row this change undoes (P8 knowledge Undo), so the undo itself never
   * offers Undo. A uuid of `assistant_change_events`.
   */
  undoes?: string | null;
  /** The copilot transcript row that made it, for a copilot change (K10). */
  copilotMessageId?: string | null;
  /**
   * Good Bots phase 2: a passage added to a live assistant, waiting for Apply. Its History row
   * is recorded as waiting, so the Waiting list shows it and Apply or Discard settles it.
   */
  waiting?: boolean;
}

/** The History label of each knowledge operation's subject. */
const KIND_LABEL: Record<KbChangeKind, string> = {
  chunk_added: 'Passage',
  chunk_edited: 'Passage',
  chunk_deleted: 'Passage',
  chunk_moved: 'Passage',
  source_chaptered: 'Source',
  source_resynced: 'Source',
  source_archived: 'Source',
  source_removed: 'Source',
  book_migrated: 'Knowledge',
  book_migration_rolled_back: 'Knowledge',
  book_regrouped: 'Knowledge',
  book_regroup_undone: 'Knowledge',
};

/**
 * One change-log entry per knowledge operation (assistant book P2), in two places:
 *
 * - `kb_change_events`, the knowledge log P2 shipped (`GET …/book/changes`);
 * - the unified change history of P4 (`assistant_change_events`), through the `assistant.change`
 *   event with area `knowledge` and an `operationId`, so the Undo toast and the History timeline
 *   show knowledge edits beside settings changes. Like the other producers, this never imports
 *   P4's store: the event keeps the module graph one-way.
 *
 * Every caller is already behind the per-assistant `knowledge_book` flag (the book service asserts
 * it; the ingest records only when the document's assistant has the book on), so the unified row
 * is behind the same flag. Recording never fails the operation it records.
 */
@Injectable()
export class KbChangeLogService {
  private readonly logger = LoggerService.getInstance(KbChangeLogService.name);

  constructor(
    private readonly dataSource: DataSource,
    @Optional() private readonly emitter?: EventEmitter2,
  ) {}

  /** Records the change and returns its operation id. */
  async record(input: KbChangeInput): Promise<string> {
    const operationId = input.operationId ?? randomUUID();
    try {
      const repo = this.dataSource.getRepository(KbChangeEvent);
      await repo.save(
        repo.create({
          chatbotId: input.chatbotId,
          userId: input.userId,
          kind: input.kind,
          summary: input.summary.slice(0, 500),
          subject: { ...(input.subject ?? {}), operationId },
          before: input.before ?? null,
          after: input.after ?? null,
        }),
      );
    } catch (error) {
      this.logger.warn(
        `Could not record knowledge change ${input.kind} on ${input.chatbotId}: ${
          error instanceof Error ? error.message : 'unknown error'
        }`,
      );
    }
    this.emitUnified(input, operationId);
    return operationId;
  }

  private emitUnified(input: KbChangeInput, operationId: string): void {
    if (!this.emitter) return;
    const origin = input.origin ?? ChangeOrigin.FORM;
    const byPerson = origin === ChangeOrigin.FORM && input.userId != null;
    try {
      this.emitter.emit(ASSISTANT_CHANGE, {
        chatbotId: input.chatbotId,
        area: ChangeArea.KNOWLEDGE,
        origin,
        actor:
          origin === ChangeOrigin.COPILOT
            ? ChangeActor.COPILOT
            : byPerson
              ? ChangeActor.PERSON
              : ChangeActor.SYSTEM,
        userId: input.userId,
        field: `knowledge.${input.kind}`,
        label: KIND_LABEL[input.kind] ?? 'Knowledge',
        before: input.before ?? null,
        after: input.after ?? null,
        summary: input.summary,
        operationId,
        undoes: input.undoes ?? null,
        copilotMessageId: input.copilotMessageId ?? null,
        ...(input.waiting ? { state: ChangeState.WAITING } : {}),
        detail: { kind: input.kind, ...(input.subject ?? {}) },
      } satisfies AssistantChangeInput);
    } catch (error) {
      this.logger.warn(
        `Could not report knowledge change ${input.kind} on ${input.chatbotId} to the History: ${
          error instanceof Error ? error.message : 'unknown error'
        }`,
      );
    }
  }

  /** The entries of one operation, oldest first (Undo runs them newest first). */
  async operation(
    chatbotId: string,
    operationId: string,
  ): Promise<KbChangeEvent[]> {
    return this.dataSource
      .getRepository(KbChangeEvent)
      .createQueryBuilder('e')
      .where('e.chatbotId = :chatbotId', { chatbotId })
      .andWhere(`e.subject->>'operationId' = :operationId`, { operationId })
      .orderBy('e.createdAt', 'ASC')
      .getMany();
  }

  async list(chatbotId: string, limit = 100): Promise<KbChangeEvent[]> {
    return this.dataSource.getRepository(KbChangeEvent).find({
      where: { chatbotId },
      order: { createdAt: 'DESC' },
      take: Math.min(Math.max(limit, 1), 500),
    });
  }
}
