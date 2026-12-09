import { Injectable, NotFoundException } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, EntityManager, In, IsNull } from 'typeorm';
import { LoggerService } from 'src/logger/logger.service';
import { AssistantChangeEvent } from '../entity/assistant-change-event.entity';
import {
  ChangeArea,
  ChangeOrigin,
  ChangeState,
} from '../enum/assistant-copilot.enum';
import {
  ASSISTANT_CHANGE,
  ASSISTANT_CHANGES_APPLIED,
  AssistantChangesApplied,
  AssistantChangeInput,
  AssistantChangeView,
} from '../type/change-event.type';
import { CHANGE_HISTORY_RETENTION } from '../constants/assistant-copilot.constants';
import { REGROUP_UNDO_DAYS } from 'src/knowledge-base/book/kb-book-regroup.service';
import { labelNow } from '../config/config-fields';

const HISTORY_PAGE = 100;

/**
 * The unified change history (G4, C7): one store for every change to an assistant's settings
 * and knowledge, whoever made it and wherever. The toast after a change and the History timeline
 * both read it, so a change from the form or the copilot looks the same.
 *
 * The draft's own `events` keep only their latest 200; this keeps everything, pruned by
 * `CHANGE_HISTORY_RETENTION` (`prune`).
 */
@Injectable()
export class ChangeEventService {
  private readonly logger = LoggerService.getInstance(ChangeEventService.name);

  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  private repo(manager?: EntityManager) {
    return (manager ?? this.dataSource.manager).getRepository(
      AssistantChangeEvent,
    );
  }

  async record(
    input: AssistantChangeInput,
    manager?: EntityManager,
  ): Promise<AssistantChangeEvent> {
    const repo = this.repo(manager);
    return repo.save(
      repo.create({
        chatbotId: input.chatbotId,
        area: input.area,
        origin: input.origin,
        actor: input.actor,
        userId: input.userId ?? null,
        field: input.field ?? null,
        label: input.label ?? null,
        before: input.before ?? null,
        after: input.after ?? null,
        summary: input.summary.slice(0, 500),
        reason: input.reason ?? null,
        costNote: input.costNote ?? null,
        state: input.state ?? ChangeState.LIVE,
        operationId: input.operationId ?? null,
        undoes: input.undoes ?? null,
        copilotMessageId: input.copilotMessageId ?? null,
        detail: input.detail ?? null,
      }),
    );
  }

  /**
   * Changes producers outside this module report (the form's hand edits, the working copy, and
   * the knowledge book from P2). A failure loses one History line, never the change itself.
   */
  @OnEvent(ASSISTANT_CHANGE, { async: true })
  async onChange(input: AssistantChangeInput): Promise<void> {
    try {
      const row = await this.record(input);
      // P9: undoing a reorganise (from the History or the Reorganise panel) marks the switch's
      // own History entry undone, so neither place offers its Undo again.
      const undoes = input.detail?.undoes;
      if (
        input.area === ChangeArea.KNOWLEDGE &&
        input.detail?.kind === 'book_regroup_undone' &&
        typeof undoes === 'string'
      ) {
        await this.markOperationUndone(input.chatbotId, undoes, row.id);
      }
    } catch (error) {
      this.logger.warn(
        `Change for ${input.chatbotId} not recorded: ${error instanceof Error ? error.message : 'error'}`,
      );
    }
  }

  /** Apply on a live assistant: the fields' waiting changes become applied. */
  @OnEvent(ASSISTANT_CHANGES_APPLIED, { async: true })
  async onApplied(event: AssistantChangesApplied): Promise<void> {
    try {
      if (event.passages?.length) {
        // Good Bots phase 2: the waiting passages Apply made live.
        await this.repo()
          .createQueryBuilder()
          .update()
          .set({ state: ChangeState.APPLIED })
          .where(
            '"chatbotId" = :chatbotId AND state = :waiting AND area = :area',
            {
              chatbotId: event.chatbotId,
              waiting: ChangeState.WAITING,
              area: ChangeArea.KNOWLEDGE,
            },
          )
          .andWhere(`detail->>'chunkId' IN (:...passages)`, {
            passages: event.passages,
          })
          .execute();
      }
      if (!event.fields.length) return;
      await this.repo().update(
        {
          chatbotId: event.chatbotId,
          field: In(event.fields),
          state: ChangeState.WAITING,
        },
        { state: ChangeState.APPLIED },
      );
    } catch (error) {
      this.logger.warn(
        `Waiting changes for ${event.chatbotId} not marked applied: ${error instanceof Error ? error.message : 'error'}`,
      );
    }
  }

  async get(chatbotId: string, id: string): Promise<AssistantChangeEvent> {
    const event = await this.repo().findOne({ where: { id, chatbotId } });
    if (!event) throw new NotFoundException('That change was not found.');
    return event;
  }

  async markUndone(id: string, undoneBy: string, manager?: EntityManager) {
    await this.repo(manager).update({ id }, { undoneBy });
  }

  /**
   * A knowledge operation's rows were undone (P8): every unified row of the operation is marked,
   * so none of them offers Undo again. `undoneBy` is the undoing row's id when known, else the
   * undoing operation's id (its rows arrive through the change event, after this returns).
   */
  async markOperationUndone(
    chatbotId: string,
    operationId: string,
    undoneBy: string,
  ): Promise<void> {
    await this.repo().update(
      { chatbotId, operationId, undoneBy: IsNull() },
      { undoneBy },
    );
  }

  async setState(ids: string[], state: ChangeState): Promise<void> {
    if (!ids.length) return;
    await this.repo().update({ id: In(ids) }, { state });
  }

  /** The newest change to a field that is still in force (not undone, not discarded). */
  async latestFor(
    chatbotId: string,
    field: string,
  ): Promise<AssistantChangeEvent | null> {
    return this.repo().findOne({
      where: {
        chatbotId,
        field,
        undoneBy: IsNull(),
        state: In([ChangeState.LIVE, ChangeState.WAITING, ChangeState.APPLIED]),
      },
      order: { at: 'DESC' },
    });
  }

  /**
   * Good Bots phase 1: the rows of one change to a merged lever, one per part it changed
   * (`detail.group`), oldest first.
   */
  async inGroup(
    chatbotId: string,
    group: string,
  ): Promise<AssistantChangeEvent[]> {
    return this.repo()
      .createQueryBuilder('e')
      .where('e."chatbotId" = :chatbotId', { chatbotId })
      .andWhere(`e.detail ->> 'group' = :group`, { group })
      .orderBy('e.at', 'ASC')
      .getMany();
  }

  /** Good Bots phase 2: the rows of one operation (a batch card's parts), oldest first. */
  async inOperation(
    chatbotId: string,
    operationId: string,
  ): Promise<AssistantChangeEvent[]> {
    return this.repo().find({
      where: { chatbotId, operationId },
      order: { at: 'ASC' },
    });
  }

  /** Changes waiting to go live, newest first: settings, and passages added to a live bot. */
  async waiting(chatbotId: string): Promise<AssistantChangeEvent[]> {
    return this.repo().find({
      where: { chatbotId, state: ChangeState.WAITING, undoneBy: IsNull() },
      order: { at: 'DESC' },
    });
  }

  /** Changes since a moment, for "Since you last looked". */
  async since(chatbotId: string, at: Date): Promise<AssistantChangeEvent[]> {
    return this.repo()
      .createQueryBuilder('e')
      .where('e."chatbotId" = :chatbotId', { chatbotId })
      .andWhere('e.at > :at', { at })
      .orderBy('e.at', 'DESC')
      .limit(HISTORY_PAGE)
      .getMany();
  }

  /** The History timeline, newest first, with who made each change and its one button. */
  async history(
    chatbotId: string,
    filter: { origin?: ChangeOrigin; area?: ChangeArea; limit?: number } = {},
  ): Promise<AssistantChangeView[]> {
    const events = await this.repo().find({
      where: {
        chatbotId,
        ...(filter.origin ? { origin: filter.origin } : {}),
        ...(filter.area ? { area: filter.area } : {}),
      },
      order: { at: 'DESC' },
      take: Math.min(filter.limit ?? HISTORY_PAGE, 500),
    });
    const names = await this.namesOf(events.map((e) => e.userId));
    // The newest change still in force per field gets Undo; older ones get Restore.
    const newest = new Map<string, string>();
    for (const event of events) {
      if (
        event.field &&
        event.area === ChangeArea.SETTING &&
        !event.undoneBy &&
        !newest.has(event.field)
      ) {
        newest.set(event.field, event.id);
      }
    }
    return events.map((event) => toView(event, names, newest));
  }

  async namesOf(
    ids: (number | null | undefined)[],
  ): Promise<Map<number, string>> {
    const unique = [...new Set(ids.filter((id): id is number => !!id))];
    const names = new Map<number, string>();
    if (!unique.length) return names;
    const rows: { id: number; name: string | null }[] =
      await this.dataSource.query(
        `SELECT id, name FROM users WHERE id = ANY($1::int[])`,
        [unique],
      );
    for (const row of rows) if (row.name) names.set(row.id, row.name);
    return names;
  }

  /**
   * The retention rule: keep everything younger than `minDays`; past `maxPerAssistant` rows,
   * delete the oldest beyond it. Returns how many rows went.
   */
  async prune(chatbotId: string, now = new Date()): Promise<number> {
    const cutoff = new Date(
      now.getTime() - CHANGE_HISTORY_RETENTION.minDays * 86_400_000,
    );
    const result = await this.dataSource.query(
      `DELETE FROM assistant_change_events
        WHERE id IN (
          SELECT id FROM assistant_change_events
           WHERE "chatbotId" = $1
           ORDER BY at DESC
          OFFSET $2
        ) AND at < $3`,
      [chatbotId, CHANGE_HISTORY_RETENTION.maxPerAssistant, cutoff],
    );
    return Array.isArray(result) ? Number(result[1] ?? 0) : 0;
  }
}

export function badgeOf(
  event: Pick<AssistantChangeEvent, 'area' | 'state'>,
): AssistantChangeView['badge'] {
  if (event.state === ChangeState.WAITING) return 'waiting';
  // Good Bots phase 2: a passage can wait for Apply too; one applied or discarded is not "Live now".
  if (event.area === ChangeArea.KNOWLEDGE && event.state === ChangeState.LIVE) {
    return 'live_now';
  }
  return null;
}

/** The knowledge operations whose Undo the book service can run (P8): passages, not sources. */
export const UNDOABLE_KNOWLEDGE_KINDS = new Set([
  'chunk_added',
  'chunk_edited',
  'chunk_deleted',
  'chunk_moved',
]);

/**
 * P9: the switch to a reorganised book. The History offers its Undo for as long as the Reorganise
 * panel does (`REGROUP_UNDO_DAYS`); the regroup service runs it (`KbBookRegroupService.undoByOperation`).
 */
export const REGROUP_KNOWLEDGE_KIND = 'book_regrouped';

/**
 * A knowledge row the History offers Undo on: a passage operation, or a reorganise switch inside
 * its 7 days; not undone, not an undo. Whether the knowledge changed since is asked on Undo.
 */
/** OX1: the History row of a fact correction (its page sentence was rewritten at once). */
export const FACT_CORRECTION_KIND = 'fact_correction';

export function knowledgeUndoable(
  event: Pick<
    AssistantChangeEvent,
    'area' | 'operationId' | 'undoneBy' | 'undoes' | 'detail'
  > & { at?: Date | string },
  now: Date = new Date(),
): boolean {
  // OX1: a fact correction rewrites its page at once, so History offers its Undo (no operation).
  if (
    event.area === ChangeArea.KNOWLEDGE &&
    event.detail?.kind === FACT_CORRECTION_KIND
  ) {
    return !event.undoneBy && !event.undoes;
  }
  if (
    event.area !== ChangeArea.KNOWLEDGE ||
    !event.operationId ||
    event.undoneBy ||
    event.undoes
  ) {
    return false;
  }
  const kind = String(event.detail?.kind ?? '');
  if (kind === REGROUP_KNOWLEDGE_KIND) {
    if (!event.at) return false;
    return (
      now.getTime() - new Date(event.at).getTime() <
      REGROUP_UNDO_DAYS * 86_400_000
    );
  }
  return UNDOABLE_KNOWLEDGE_KINDS.has(kind);
}

/**
 * The summary as the row shows it now. A held change is recorded as "… changed, waiting to go
 * live"; once applied that would mislead, so the History says it was applied instead.
 */
export function summaryNow(
  event: Pick<AssistantChangeEvent, 'summary' | 'state'>,
): string {
  if (event.state === ChangeState.APPLIED) {
    // COPY: needs approval
    return event.summary.replace(/,? waiting to go live$/i, ', now live');
  }
  return event.summary;
}

export function toView(
  event: AssistantChangeEvent,
  names: Map<number, string>,
  newestPerField: Map<string, string>,
): AssistantChangeView {
  const undoable =
    event.area === ChangeArea.SETTING &&
    !!event.field &&
    !event.undoneBy &&
    !event.undoes &&
    event.state !== ChangeState.DISCARDED;
  if (event.area === ChangeArea.KNOWLEDGE) {
    return {
      ...baseView(event, names),
      action: knowledgeUndoable(event) ? 'undo' : null,
    };
  }
  return {
    id: event.id,
    at: new Date(event.at).toISOString(),
    area: event.area,
    origin: event.origin,
    actor: event.actor,
    who: event.userId ? (names.get(event.userId) ?? null) : null,
    field: event.field ?? null,
    // Good Bots phase 1: a row on a retired field reads as part of the lever it moved into.
    label: labelNow(event.field ?? null, event.label ?? null),
    before: event.before ?? null,
    after: event.after ?? null,
    summary: summaryNow(event),
    reason: event.reason ?? null,
    costNote: event.costNote ?? null,
    state: event.state,
    badge: badgeOf(event),
    undone: Boolean(event.undoneBy),
    action: !undoable
      ? event.area === ChangeArea.SETTING && event.field && !event.undoneBy
        ? 'restore'
        : null
      : newestPerField.get(event.field!) === event.id
        ? 'undo'
        : 'restore',
  };
}

function baseView(
  event: AssistantChangeEvent,
  names: Map<number, string>,
): Omit<AssistantChangeView, 'action'> {
  return {
    id: event.id,
    at: new Date(event.at).toISOString(),
    area: event.area,
    origin: event.origin,
    actor: event.actor,
    who: event.userId ? (names.get(event.userId) ?? null) : null,
    field: event.field ?? null,
    label: event.label ?? null,
    before: event.before ?? null,
    after: event.after ?? null,
    summary: summaryNow(event),
    reason: event.reason ?? null,
    costNote: event.costNote ?? null,
    state: event.state,
    badge: badgeOf(event),
    undone: Boolean(event.undoneBy),
  };
}
