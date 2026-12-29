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
import {
  byLine,
  describeSummary,
  redactSecrets,
} from '../history/change-sentence';

const HISTORY_PAGE = 100;

/**
 * The unified change history (G4, C7): one store for every change to an assistant's settings
 * and knowledge, whoever made it and wherever. The toast after a change and the History timeline
 * both read it, so a change from the form or the copilot looks the same.
 *
 * The draft's own `events` keep only their latest 200; this keeps everything, pruned by
 * `CHANGE_HISTORY_RETENTION` (`prune`).
 */
/**
 * SV3-29 (E-13): one row for one change. A rename writes Name and the name used in chat as two
 * parts of one lever change, the same before and after, and the Waiting list showed "Name" twice.
 * Discard already takes the whole group, so the second, identical row is left out.
 */
export const oneRowPerSameChange = <
  T extends Pick<AssistantChangeEvent, 'detail' | 'before' | 'after'>,
>(
  rows: T[],
): T[] => {
  const seen = new Set<string>();
  return rows.filter((row) => {
    const group = row.detail?.group;
    if (typeof group !== 'string') return true;
    const key = `${group}|${JSON.stringify(row.before ?? null)}|${JSON.stringify(row.after ?? null)}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
};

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
    const state = input.state ?? ChangeState.LIVE;
    const summary = summaryOfInput(input);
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
        summary: summary.slice(0, 500),
        reason: input.reason ?? null,
        costNote: input.costNote ?? null,
        state,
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

  /**
   * The History timeline, newest first, with who made each change and its one button. `viewerId`
   * is the person reading it, whose own changes say "You".
   */
  async history(
    chatbotId: string,
    filter: { origin?: ChangeOrigin; area?: ChangeArea; limit?: number } = {},
    viewerId?: number | null,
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
    // The newest change per field that people get now: an older one says it went live, not
    // that it is live now.
    const inForce = new Map<string, string>();
    for (const event of events) {
      if (
        event.field &&
        event.area === ChangeArea.SETTING &&
        !event.undoneBy &&
        (event.state === ChangeState.LIVE ||
          event.state === ChangeState.APPLIED) &&
        !inForce.has(event.field)
      ) {
        inForce.set(event.field, event.id);
      }
    }
    const botLive = await this.hasGoneLive(chatbotId);
    return events.map((event) =>
      toView(event, names, newest, { viewerId, botLive, inForce }),
    );
  }

  /** Whether the good bot has gone live (live or paused): a draft's changes are never "Live now". */
  private async hasGoneLive(chatbotId: string): Promise<boolean> {
    try {
      const rows: { status: string }[] = await this.dataSource.query(
        `SELECT status FROM chatbots WHERE id = $1`,
        [chatbotId],
      );
      return rows[0] ? rows[0].status !== 'draft' : true;
    } catch {
      return true;
    }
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

/**
 * History in plain words: the summary a change is stored with, said from its facts or the writer's
 * own headline, ending with its state (`history/change-sentence.ts`). Every row goes through it.
 */
export function summaryOfInput(input: AssistantChangeInput): string {
  return describeSummary({
    area: input.area,
    field: input.field ?? null,
    label: input.label ?? null,
    before: input.before ?? null,
    after: input.after ?? null,
    detail: input.detail ?? null,
    summary: input.summary ?? null,
    prefix: input.prefix ?? null,
    restoredFrom: input.restoredFrom ?? null,
    state: input.state ?? ChangeState.LIVE,
    botLive: input.botLive,
  }).text;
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
 * The summary as the row shows it now, in plain words (`history/change-sentence.ts`): a row written
 * before History said changes in words ("Greeting updated") is said again from its stored before
 * and after, and the state clause follows the row's state now: once Apply makes a waiting change
 * live it no longer says it is waiting.
 */
export function summaryNow(
  event: Pick<AssistantChangeEvent, 'summary' | 'state' | 'area'> &
    Partial<
      Pick<
        AssistantChangeEvent,
        'field' | 'label' | 'before' | 'after' | 'detail'
      >
    >,
  context: { botLive?: boolean; superseded?: boolean } = {},
): string {
  return describeNow(event, context).text;
}

function describeNow(
  event: Pick<AssistantChangeEvent, 'summary' | 'state' | 'area'> &
    Partial<
      Pick<
        AssistantChangeEvent,
        'field' | 'label' | 'before' | 'after' | 'detail'
      >
    >,
  context: { botLive?: boolean; superseded?: boolean },
) {
  return describeSummary({
    area: event.area,
    field: event.field ?? null,
    label: event.label ?? null,
    before: event.before ?? null,
    after: event.after ?? null,
    detail: event.detail ?? null,
    summary: event.summary,
    state: event.state,
    botLive: context.botLive,
    superseded: context.superseded,
  });
}

/** What the reader of a History row is, for "You" and for "Live now". */
export interface ViewContext {
  viewerId?: number | null;
  /** The good bot has gone live (default true). */
  botLive?: boolean;
  /** The newest live change per field (in the page read); an older one "went live". */
  inForce?: Map<string, string>;
}

export function toView(
  event: AssistantChangeEvent,
  names: Map<number, string>,
  newestPerField: Map<string, string>,
  context: ViewContext = {},
): AssistantChangeView {
  const undoable =
    event.area === ChangeArea.SETTING &&
    !!event.field &&
    !event.undoneBy &&
    !event.undoes &&
    event.state !== ChangeState.DISCARDED;
  // A setting row that is no longer what people get: undone, or a newer live change to its field.
  const superseded =
    event.area === ChangeArea.SETTING &&
    (Boolean(event.undoneBy) ||
      Boolean(
        event.field &&
        context.inForce &&
        context.inForce.get(event.field) !== event.id,
      ));
  const base = baseView(event, names, context, superseded);
  if (event.area === ChangeArea.KNOWLEDGE) {
    return { ...base, action: knowledgeUndoable(event) ? 'undo' : null };
  }
  return {
    ...base,
    // Good Bots phase 1: a row on a retired field reads as part of the lever it moved into.
    label: labelNow(event.field ?? null, event.label ?? null),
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
  context: ViewContext,
  superseded: boolean,
): Omit<AssistantChangeView, 'action'> {
  const said = describeNow(event, { botLive: context.botLive, superseded });
  return {
    id: event.id,
    at: new Date(event.at).toISOString(),
    area: event.area,
    origin: event.origin,
    actor: event.actor,
    who: event.userId ? (names.get(event.userId) ?? null) : null,
    by: byLine(event, names, context.viewerId),
    field: event.field ?? null,
    label: event.label ?? null,
    // A secret's value never leaves the server.
    before: redactSecrets(event.field ?? null, event.before ?? null),
    after: redactSecrets(event.field ?? null, event.after ?? null),
    summary: said.text,
    valuesInTitle: said.complete,
    reason: event.reason ?? null,
    costNote: event.costNote ?? null,
    state: event.state,
    badge: badgeOf(event),
    undone: Boolean(event.undoneBy),
  };
}
