import { Injectable, Optional } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { DataSource, EntityManager, IsNull } from 'typeorm';
import type { QueryDeepPartialEntity } from 'typeorm/query-builder/QueryPartialEntity';
import { Collection } from '../entity/collection.entity';
import { CollectionConstraint } from '../entity/collection-constraint.entity';
import { CollectionField } from '../entity/collection-field.entity';
import {
  CollectionRecord,
  RecordActorRef,
} from '../entity/collection-record.entity';
import { RecordEvent } from '../entity/record-event.entity';
import { RecordLink } from '../entity/record-link.entity';
import { recomputeDerived } from '../tables/derived';
import {
  ListConstraintKind,
  ListFieldType,
  RecordEventOp,
  RecordLinkTargetKind,
} from '../enum/list.enum';
import {
  CONTAINS_TYPES,
  maskValue,
  normaliseValue,
  RANGE_TYPES,
  relationTarget,
  phoneE164,
} from './list-fields';
import { LIMIT_WORDS, LIST_LIMITS } from './list-limits';
import { ListLock, ruleLock, takeLocks, valueLock } from './list-locks';
import { LIST_COPY, ListRefusalException, refuse } from './list-refusals';
import { matchesWhere, Sql, summable, whereSql } from './list-rules';
import {
  LoadedList,
  loadList,
  loadListById,
  TitleResolver,
} from './list-store';
import {
  actorRef,
  CapacityConfig,
  isAgent,
  LimitPerPersonConfig,
  ListActor,
  ListQuery,
  ListQueryResult,
  ListRecordView,
  ListScope,
  ListWriteOptions,
  ListWriteResult,
  RecordCreator,
  TransitionsConfig,
  UniqueConfig,
  WhereClause,
} from './list-types';

type Data = Record<string, unknown>;

interface RecordRow {
  id: string;
  collection_id: string;
  data: Data;
  contact_id: string | null;
  created_by?: RecordActorRef | null;
  version: number;
  deleted_at: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const NO_RECORD = '00000000-0000-0000-0000-000000000000';
const ROLLBACK = Symbol('list-dry-run');
const DEFAULT_LIMIT = 25;
const MAX_LIMIT = 100;
const MAX_ALTERNATIVES = 3;
/** How many of the entries that use a record an `in_use` refusal lists. */
const IN_USE_RECORDS = 50;

const iso = (d: Date | string | null | undefined): string | null =>
  d ? new Date(d).toISOString() : null;

/** Drops empty values: a cleared field is absent from `data`. */
function compact(data: Data): Data {
  return Object.fromEntries(
    Object.entries(data).filter(([, v]) => v !== null && v !== undefined),
  );
}

/** The text cast that orders and compares a field's values by type. */
function cast(field: CollectionField): string {
  switch (field.type) {
    case ListFieldType.NUMBER:
    case ListFieldType.MONEY:
    case ListFieldType.DURATION:
      return '::numeric';
    case ListFieldType.DATE:
      return '::date';
    case ListFieldType.DATETIME:
      return '::timestamptz';
    default:
      return '';
  }
}

/** FX1 N16: the stored creator of an edited example, without the example mark. */
function withoutExample(creator: RecordActorRef): RecordActorRef {
  const rest = { ...creator } as RecordActorRef & { example?: true };
  delete rest.example;
  return rest;
}

/** A template's example stops being one once the owner changes it (T1). */
function unlessChanged(
  creator: RecordCreator | null,
  record: Pick<CollectionRecord, 'version'>,
): RecordCreator | null {
  if (!creator?.example || record.version <= 1) return creator;
  const rest = { ...creator };
  delete rest.example;
  return rest;
}

/**
 * The lists engine (Agents v2, chunk 5a): every read and write of a list's records, for every
 * caller. The owner API, CSV import and the agent's tools (chunk 6) all come through here, so a
 * rule holds whoever writes.
 *
 * A write validates the input for its actor, then, in one transaction, locks the record (an
 * update), takes the rules' advisory locks in a fixed order, checks the rules, and writes the
 * record, its links and an event. A refusal is a `ListRefusalException` carrying
 * `{ code, field?, message, conflict? }`.
 */
/** WA-B §4: emitted after a new entry is committed (never on a dry run or inside an import). */
export const LIST_ENTRY_CREATED = 'list.entry.created';

export interface ListEntryCreatedEvent {
  chatbotId: string;
  listKey: string;
  entryId: string;
  actor: ListActor['kind'];
}

@Injectable()
export class ListRecordsService {
  constructor(
    private readonly dataSource: DataSource,
    @Optional() private readonly events?: EventEmitter2,
  ) {}

  // ---- writes ---------------------------------------------------------------------------------

  async create(
    chatbotId: string,
    listKey: string,
    actor: ListActor,
    input: Data,
    opts: ListWriteOptions = {},
  ): Promise<ListWriteResult> {
    const result = await this.createIn(chatbotId, listKey, actor, input, opts);
    if (!opts.dryRun && !opts.manager && this.events) {
      const entryId = (result.record as { id?: string })?.id;
      if (entryId) {
        const event: ListEntryCreatedEvent = {
          chatbotId,
          listKey,
          entryId,
          actor: actor.kind,
        };
        // After the commit; a listener's failure never touches the write.
        void this.events
          .emitAsync(LIST_ENTRY_CREATED, event)
          .catch(() => undefined);
      }
    }
    return result;
  }

  private createIn(
    chatbotId: string,
    listKey: string,
    actor: ListActor,
    input: Data,
    opts: ListWriteOptions,
  ): Promise<ListWriteResult> {
    return this.run(opts, async (m) => {
      const list = await this.list(
        m,
        chatbotId,
        listKey,
        'share',
        opts.internal,
      );
      const scope = this.scope(list, actor, opts);
      if (scope === null) throw refuse.notFound();
      this.assertAgentWrites(list, actor);
      const values = this.checkInput(list, actor, input, scope);
      await this.phonesInE164(m, chatbotId, list, values);

      const data: Data = {};
      for (const field of list.fields) {
        if (field.default !== null && field.default !== undefined) {
          data[field.key] = field.default;
        }
      }
      Object.assign(data, values);
      if (scope !== undefined) data[list.personField!.key] = scope;
      const record = compact(data);

      this.checkRequired(list, record);
      this.checkSize(record);
      await this.checkRelations(m, chatbotId, list, record);
      await this.checkRecordLimit(m, chatbotId);
      await this.enforceRules(m, chatbotId, list, actor, opts, record, null);

      const saved = await m.save(CollectionRecord, {
        chatbotId,
        collectionId: list.collection.id,
        data: record,
        contactId: this.personOf(list, record),
        createdBy: actorRef(actor),
        version: 1,
      });
      await this.writeLinks(m, list, saved.id, record);
      await this.event(m, saved.id, RecordEventOp.CREATE, null, record, actor);
      await recomputeDerived(m, chatbotId, {
        listKey: list.collection.key,
        recordId: saved.id,
        before: null,
        after: record,
      });
      return { record: await this.view(m, chatbotId, list, actor, saved) };
    });
  }

  /**
   * Changes the given fields; `null` clears one. `version` is the version the caller read: a
   * stale one is refused. Left out (CSV import), the record is changed as it is now.
   */
  update(
    chatbotId: string,
    listKey: string,
    actor: ListActor,
    recordId: string,
    patch: Data,
    version: number | undefined,
    opts: ListWriteOptions = {},
  ): Promise<ListWriteResult> {
    return this.run(opts, async (m) => {
      const list = await this.list(
        m,
        chatbotId,
        listKey,
        'share',
        opts.internal,
      );
      const scope = this.scope(list, actor, opts);
      this.assertAgentWrites(list, actor);
      const row = await this.lockRow(
        m,
        chatbotId,
        list,
        recordId,
        scope,
        false,
      );
      if (version !== undefined && row.version !== version) {
        throw refuse.versionConflict();
      }
      const values = this.checkInput(list, actor, patch, scope);
      await this.phonesInE164(m, chatbotId, list, values);
      const record = compact({ ...row.data, ...values });

      this.checkRequired(list, record);
      this.checkSize(record);
      const changed = Object.fromEntries(
        Object.keys(values).map((k) => [k, record[k]]),
      );
      await this.checkRelations(m, chatbotId, list, changed);
      await this.enforceRules(m, chatbotId, list, actor, opts, record, row);

      await m.update(
        CollectionRecord,
        { id: row.id },
        {
          data: record as QueryDeepPartialEntity<Data>,
          contactId: this.personOf(list, record),
          version: row.version + 1,
          // FX1 N16: an edited template example is a real entry, in the data too (the screen
          // dropped "Example", but the checklist still counted it as a sample).
          ...(row.created_by &&
          'example' in row.created_by &&
          row.created_by.example
            ? { createdBy: withoutExample(row.created_by) }
            : {}),
        },
      );
      await this.writeLinks(m, list, row.id, record);
      await this.event(
        m,
        row.id,
        RecordEventOp.UPDATE,
        row.data,
        record,
        actor,
      );
      await recomputeDerived(m, chatbotId, {
        listKey: list.collection.key,
        recordId: row.id,
        before: row.data,
        after: record,
      });
      return {
        record: await this.view(m, chatbotId, list, actor, {
          ...this.entity(row),
          data: record,
          contactId: this.personOf(list, record),
          version: row.version + 1,
          updatedAt: new Date(),
        }),
      };
    });
  }

  delete(
    chatbotId: string,
    listKey: string,
    actor: ListActor,
    recordId: string,
    opts: ListWriteOptions & { version?: number } = {},
  ): Promise<ListWriteResult> {
    return this.run(opts, async (m) => {
      const list = await this.list(
        m,
        chatbotId,
        listKey,
        'share',
        opts.internal,
      );
      const scope = this.scope(list, actor, opts);
      this.assertAgentWrites(list, actor);
      const row = await this.lockRow(
        m,
        chatbotId,
        list,
        recordId,
        scope,
        false,
      );
      if (opts.version !== undefined && row.version !== opts.version) {
        throw refuse.versionConflict();
      }
      await this.assertNotInUse(m, chatbotId, list, row.id);
      const deletedAt = new Date();
      await m.update(
        CollectionRecord,
        { id: row.id },
        { deletedAt, version: row.version + 1 },
      );
      await this.event(m, row.id, RecordEventOp.DELETE, row.data, null, actor);
      await recomputeDerived(m, chatbotId, {
        listKey: list.collection.key,
        recordId: row.id,
        before: row.data,
        after: null,
      });
      return {
        record: await this.view(m, chatbotId, list, actor, {
          ...this.entity(row),
          version: row.version + 1,
          deletedAt,
        }),
      };
    });
  }

  /** Brings a deleted record back, if every rule still holds and its relations are still live. */
  restore(
    chatbotId: string,
    listKey: string,
    actor: ListActor,
    recordId: string,
    opts: ListWriteOptions = {},
  ): Promise<ListWriteResult> {
    return this.run(opts, async (m) => {
      const list = await this.list(
        m,
        chatbotId,
        listKey,
        'share',
        opts.internal,
      );
      const scope = this.scope(list, actor, opts);
      this.assertAgentWrites(list, actor);
      const row = await this.lockRow(m, chatbotId, list, recordId, scope, true);
      const record = compact(row.data);
      this.checkRequired(list, record);
      await this.checkRelations(m, chatbotId, list, record);
      await this.checkRecordLimit(m, chatbotId);
      await this.enforceRules(m, chatbotId, list, actor, opts, record, null, {
        transitions: false,
      });
      await m.update(
        CollectionRecord,
        { id: row.id },
        { deletedAt: null, version: row.version + 1 },
      );
      await this.event(m, row.id, RecordEventOp.RESTORE, null, record, actor);
      await recomputeDerived(m, chatbotId, {
        listKey: list.collection.key,
        recordId: row.id,
        before: null,
        after: record,
      });
      return {
        record: await this.view(m, chatbotId, list, actor, {
          ...this.entity(row),
          version: row.version + 1,
          deletedAt: null,
        }),
      };
    });
  }

  // ---- reads ----------------------------------------------------------------------------------

  async get(
    chatbotId: string,
    listKey: string,
    actor: ListActor,
    recordId: string,
    opts: ListScope = {},
  ): Promise<ListRecordView> {
    const m = this.dataSource.manager;
    const list = await this.list(
      m,
      chatbotId,
      listKey,
      undefined,
      opts.internal,
    );
    this.assertAgentReads(list, actor);
    const scope = this.scope(list, actor, opts);
    const [row]: RecordRow[] = await m.query(
      `SELECT * FROM collection_records
        WHERE id = $1 AND collection_id = $2 AND chatbot_id = $3 AND deleted_at IS NULL`,
      [recordId, list.collection.id, chatbotId],
    );
    if (!row || (scope !== undefined && row.contact_id !== scope)) {
      throw refuse.notFound();
    }
    return this.view(m, chatbotId, list, actor, this.entity(row));
  }

  /**
   * Filters (equals, contains, ranges), a sort, a cursor and a limit, with the count of matching
   * records or a sum over them. The agent sees only fields it may read, masked where set, and may
   * not filter or sort on a masked field (that would reveal it a guess at a time).
   */
  async query(
    chatbotId: string,
    listKey: string,
    actor: ListActor,
    q: ListQuery = {},
    opts: ListScope = {},
    manager: EntityManager = this.dataSource.manager,
  ): Promise<ListQueryResult> {
    const list = await this.list(
      manager,
      chatbotId,
      listKey,
      undefined,
      opts.internal,
    );
    this.assertAgentReads(list, actor);
    const scope = this.scope(list, actor, opts);
    const limit = Math.min(
      Math.max(Math.trunc(q.limit ?? DEFAULT_LIMIT), 1),
      MAX_LIMIT,
    );
    if (scope === null) return { records: [], total: 0, next_cursor: null };

    const usable = (key: string): CollectionField => {
      const field = list.field(key);
      if (
        !field ||
        (isAgent(actor) &&
          (!this.agentReads(list, field) || field.privacy?.masked))
      ) {
        throw refuse.invalidValue(
          key,
          key,
          "it isn't a field you can use here",
        );
      }
      return field;
    };

    const sql = new Sql();
    const where: string[] = [
      `r.collection_id = ${sql.p(list.collection.id)}`,
      `r.chatbot_id = ${sql.p(chatbotId)}`,
    ];
    if (!(q.includeDeleted && !isAgent(actor)))
      where.push('r.deleted_at IS NULL');
    if (scope !== undefined) where.push(`r.contact_id = ${sql.p(scope)}`);
    // TF1 F6: a template's example entry (an example shift) is the owner's to replace, never
    // something the assistant offers or books. It stops being one once the owner changes it.
    if (isAgent(actor)) {
      where.push(
        `NOT (COALESCE(r.created_by, '{}'::jsonb) @> '{"example": true}'::jsonb AND r.version <= 1)`,
      );
    }

    for (const filter of q.filters ?? []) {
      const field = usable(filter.field);
      if (filter.op === 'eq') {
        const value = normaliseValue(field, filter.value);
        where.push(
          value === null
            ? `${sql.text(field.key, 'r.')} IS NULL`
            : `r.data @> ${sql.p(JSON.stringify({ [field.key]: value }))}::jsonb`,
        );
      } else if (filter.op === 'contains') {
        if (
          !CONTAINS_TYPES.has(field.type) ||
          typeof filter.value !== 'string'
        ) {
          throw refuse.invalidValue(
            field.key,
            field.label,
            "it can't be searched as text",
          );
        }
        const escaped = filter.value.replace(/[\\%_]/g, (c) => `\\${c}`);
        where.push(
          `${sql.text(field.key, 'r.')} ILIKE ${sql.p(`%${escaped}%`)} ESCAPE '\\'`,
        );
      } else if (filter.op === 'from' || filter.op === 'to') {
        if (!RANGE_TYPES.has(field.type)) {
          throw refuse.invalidValue(
            field.key,
            field.label,
            "it can't be filtered by a range",
          );
        }
        const value = normaliseValue(field, filter.value);
        if (value === null) continue;
        const c = cast(field);
        where.push(
          `${sql.text(field.key, 'r.')}${c} ${filter.op === 'from' ? '>=' : '<='} ${sql.p(value)}${c}`,
        );
      } else {
        throw refuse.invalidValue(
          undefined,
          'The filter',
          'use eq, contains, from or to',
        );
      }
    }

    // Search (chunk 5b, people only): any text field contains it.
    const term = typeof q.search === 'string' ? q.search.trim() : '';
    if (term && !isAgent(actor)) {
      const escaped = term.replace(/[\\%_]/g, (c) => `\\${c}`);
      const pattern = sql.p(`%${escaped}%`);
      const searched = list.fields
        .filter((f) => CONTAINS_TYPES.has(f.type))
        .map((f) => `${sql.text(f.key, 'r.')} ILIKE ${pattern} ESCAPE '\\'`);
      where.push(searched.length ? `(${searched.join(' OR ')})` : 'FALSE');
    }

    // The count and sum run over the filters alone, with only their parameters.
    const filterParams = sql.params.length;
    const filterWhere = [...where];

    // The sort: a field (typed), or when the record was made; the id breaks ties.
    const spec = q.sort ?? list.collection.settings?.default_sort ?? '';
    const desc = spec.startsWith('-');
    const sortField = spec ? usable(spec.replace(/^-/, '')) : undefined;
    const sortExpr = sortField
      ? `${sql.text(sortField.key, 'r.')}${cast(sortField)}`
      : 'r."createdAt"';
    const sortCast = sortField ? cast(sortField) : '::timestamp';

    if (q.cursor) {
      let cursor: [string | null, string, string];
      try {
        cursor = JSON.parse(
          Buffer.from(q.cursor, 'base64url').toString('utf8'),
        );
      } catch {
        cursor = [null, '', ''];
      }
      if (
        !Array.isArray(cursor) ||
        cursor[2] !== spec ||
        typeof cursor[1] !== 'string'
      ) {
        throw refuse.invalidValue(
          undefined,
          'The cursor',
          'it belongs to another query',
        );
      }
      const [value, id] = cursor;
      const idParam = sql.p(id);
      if (value === null) {
        where.push(`(${sortExpr} IS NULL AND r.id > ${idParam}::uuid)`);
      } else {
        const v = `${sql.p(value)}${sortCast}`;
        where.push(
          `((${sortExpr} ${desc ? '<' : '>'} ${v}) OR (${sortExpr} = ${v} AND r.id > ${idParam}::uuid) OR ${sortExpr} IS NULL)`,
        );
      }
    }

    const rows: (RecordRow & { sort_value: string | null })[] =
      await manager.query(
        `SELECT r.*, (${sortExpr})::text AS sort_value FROM collection_records r
        WHERE ${where.join(' AND ')}
        ORDER BY ${sortExpr} ${desc ? 'DESC' : 'ASC'} NULLS LAST, r.id ASC
        LIMIT ${limit + 1}`,
        sql.params,
      );
    const page = rows.slice(0, limit);
    const last = page[page.length - 1];
    const next_cursor =
      rows.length > limit && last
        ? Buffer.from(
            JSON.stringify([last.sort_value, last.id, spec]),
          ).toString('base64url')
        : null;

    const countParams = sql.params.slice(0, filterParams);
    let aggregate: ListQueryResult['aggregate'];
    let total: number;
    if (q.aggregate && q.aggregate !== 'count') {
      const key = q.aggregate.replace(/^sum:/, '');
      const field = usable(key);
      if (!q.aggregate.startsWith('sum:') || !summable(field)) {
        throw refuse.invalidValue(key, field.label, "it can't be added up");
      }
      countParams.push(field.key);
      const [row] = await manager.query(
        `SELECT count(*)::int AS total,
                COALESCE(SUM((r.data->>$${countParams.length})::numeric), 0)::float AS sum
           FROM collection_records r WHERE ${filterWhere.join(' AND ')}`,
        countParams,
      );
      total = row.total;
      aggregate = { kind: q.aggregate, value: row.sum };
    } else {
      const [row] = await manager.query(
        `SELECT count(*)::int AS total FROM collection_records r WHERE ${filterWhere.join(' AND ')}`,
        countParams,
      );
      total = row.total;
      if (q.aggregate === 'count') aggregate = { kind: 'count', value: total };
    }

    const records = await this.views(
      manager,
      chatbotId,
      list,
      actor,
      page.map((r) => this.entity(r)),
    );
    return { records, total, next_cursor, ...(aggregate ? { aggregate } : {}) };
  }

  /**
   * Which of these entries of `listKey` are no longer free (Q3-fast Part 0b, C19): another list of
   * this bot books into it through a relation guarded by a one-per rule (`unique` on that relation
   * alone) or a `capacity` rule, and its live bookings under the rule's `where` already fill it. The
   * same counts the rules make on a create, so a find never offers what a booking would refuse.
   */
  async takenOf(
    chatbotId: string,
    listKey: string,
    ids: string[],
    manager: EntityManager = this.dataSource.manager,
  ): Promise<Set<string>> {
    const taken = new Set<string>();
    for (const [id, { booked, max }] of await this.bookedOf(
      chatbotId,
      listKey,
      ids,
      manager,
    )) {
      if (booked >= max) taken.add(id);
    }
    return taken;
  }

  /**
   * FX1 N19: how many live bookings each of these entries has, and how many it takes, under the
   * same rules as `takenOf` (the tightest rule wins). Only entries with at least one booking. A
   * find shows the places left from it, so the agent never reads "2 places" as "full".
   */
  async bookedOf(
    chatbotId: string,
    listKey: string,
    ids: string[],
    manager: EntityManager = this.dataSource.manager,
  ): Promise<Map<string, { booked: number; max: number; capacity: boolean }>> {
    const out = new Map<
      string,
      { booked: number; max: number; capacity: boolean }
    >();
    if (!ids.length) return out;
    const collections = await manager.find(Collection, {
      where: { chatbotId, deletedAt: IsNull() },
    });
    for (const collection of collections) {
      const booking = await loadListById(manager, chatbotId, collection.id);
      if (!booking) continue;
      for (const rule of booking.rules) {
        let key: string | undefined;
        let capacity: CapacityConfig | undefined;
        let where: WhereClause | undefined;
        if (rule.kind === ListConstraintKind.UNIQUE) {
          const config = rule.config as unknown as UniqueConfig;
          if (config.fields.length !== 1) continue;
          [key] = config.fields;
          where = config.where;
        } else if (rule.kind === ListConstraintKind.CAPACITY) {
          capacity = rule.config as unknown as CapacityConfig;
          key = capacity.field;
          where = capacity.where;
        } else {
          continue;
        }
        const field = booking.field(key);
        if (
          !key ||
          field?.type !== ListFieldType.RELATION ||
          relationTarget(field) !== listKey
        ) {
          continue;
        }
        const sql = new Sql();
        const rows: { target: string; n: number }[] = await manager.query(
          `SELECT data->>${sql.p(key)} AS target, count(*)::int AS n
             FROM collection_records
            WHERE collection_id = ${sql.p(collection.id)} AND deleted_at IS NULL
              AND data->>${sql.p(key)} = ANY(${sql.p(ids)}::text[])
              AND ${whereSql(sql, where)}
            GROUP BY 1`,
          sql.params,
        );
        for (const row of rows) {
          const max = capacity
            ? await this.capacityOf(manager, chatbotId, capacity, row.target)
            : 1;
          const seen = out.get(row.target);
          // The rule with the fewest places left decides.
          if (!seen || max - row.n < seen.max - seen.booked) {
            out.set(row.target, {
              booked: row.n,
              max,
              capacity: Boolean(capacity),
            });
          }
        }
      }
    }
    return out;
  }

  // ---- the parts of a write -------------------------------------------------------------------

  /**
   * FX1 P11: every phone detail in E.164 where its country is certain, whoever writes it (the
   * web, WhatsApp, the owner). The region is the assistant's: India unless its time zone says
   * otherwise (the pilots are in India, as `assistantZone` assumes).
   */
  private async phonesInE164(
    m: EntityManager,
    chatbotId: string,
    list: { fields: { key: string; type: string }[] },
    values: Record<string, unknown>,
  ): Promise<void> {
    const phones = list.fields.filter(
      (f) =>
        f.type === ListFieldType.PHONE && typeof values[f.key] === 'string',
    );
    if (!phones.length) return;
    const [bot] = (await m.query(
      `SELECT settings->>'timeZone' AS zone,
              settings->'handover'->'hours'->>'timeZone' AS hours
         FROM chatbots WHERE id = $1`,
      [chatbotId],
    )) as { zone: string | null; hours: string | null }[];
    const zone = bot?.zone || bot?.hours || 'Asia/Kolkata';
    const india = zone === 'Asia/Kolkata' || zone === 'Asia/Calcutta';
    for (const f of phones) {
      values[f.key] = phoneE164(String(values[f.key]), india);
    }
  }

  private async run<T extends object>(
    opts: ListWriteOptions,
    work: (m: EntityManager) => Promise<T>,
  ): Promise<T & { dry_run?: true }> {
    if (opts.manager) {
      const out = await work(opts.manager);
      return opts.dryRun ? { ...out, dry_run: true as const } : out;
    }
    if (!opts.dryRun) return this.dataSource.transaction(work);
    let out: T | undefined;
    try {
      await this.dataSource.transaction(async (m) => {
        out = await work(m);
        throw ROLLBACK;
      });
    } catch (err) {
      if (err !== ROLLBACK) throw err;
    }
    return { ...(out as T), dry_run: true as const };
  }

  private async list(
    m: EntityManager,
    chatbotId: string,
    key: string,
    lock?: 'share',
    internal = false,
  ): Promise<LoadedList> {
    const list = await loadList(m, chatbotId, key, lock, { internal });
    if (!list) throw refuse.notFound();
    return list;
  }

  /**
   * The person a call is scoped to, on a list with a person field: a contact id, `null` (no one,
   * so nothing), or `undefined` (not scoped). The agent is always scoped there.
   */
  private scope(
    list: LoadedList,
    actor: ListActor,
    opts: ListScope,
  ): string | null | undefined {
    if (!list.personField) return undefined;
    if (opts.contactId !== undefined) return opts.contactId;
    return isAgent(actor) ? null : undefined;
  }

  private agentReads(list: LoadedList, field: CollectionField): boolean {
    return (
      list.collection.agentRead &&
      field.agentRead &&
      !field.privacy?.never_store
    );
  }

  private agentWrites(list: LoadedList, field: CollectionField): boolean {
    return (
      list.collection.agentWrite &&
      field.agentWrite &&
      !field.privacy?.never_store &&
      field.key !== list.personField?.key
    );
  }

  private assertAgentReads(list: LoadedList, actor: ListActor): void {
    if (isAgent(actor) && !list.collection.agentRead) throw refuse.notFound();
  }

  private assertAgentWrites(list: LoadedList, actor: ListActor): void {
    if (isAgent(actor) && !list.collection.agentWrite) {
      throw refuse.notWritable(undefined, list.collection.name);
    }
  }

  /** The input's values, checked for this actor and normalised. Unknown keys are refused. */
  private checkInput(
    list: LoadedList,
    actor: ListActor,
    input: Data,
    scope: string | null | undefined,
  ): Data {
    if (!input || typeof input !== 'object' || Array.isArray(input)) {
      throw refuse.invalidValue(
        undefined,
        'The entry',
        'it should be an object of fields',
      );
    }
    const out: Data = {};
    for (const [key, raw] of Object.entries(input)) {
      const field = list.field(key);
      if (!field) {
        throw refuse.invalidValue(key, key, "it isn't a field of this list");
      }
      // TE1: worked-out and counted columns are Ally's; an import skips them (they're worked out).
      if (field.formula || field.summary) {
        if (actor.kind === 'import') continue;
        throw refuse.derivedField(field.key, field.label);
      }
      const person = field.key === list.personField?.key;
      if (isAgent(actor) && !this.agentWrites(list, field)) {
        throw refuse.notWritable(field.key, field.label);
      }
      const value = normaliseValue(field, raw);
      if (person && scope !== undefined && value !== scope) {
        throw refuse.notWritable(field.key, field.label);
      }
      out[key] = value;
    }
    return out;
  }

  private checkRequired(list: LoadedList, data: Data): void {
    for (const field of list.fields) {
      if (
        field.required &&
        (data[field.key] === undefined || data[field.key] === null)
      ) {
        throw refuse.requiredMissing(field.key, field.label);
      }
    }
  }

  private checkSize(data: Data): void {
    if (
      Buffer.byteLength(JSON.stringify(data)) > LIST_LIMITS.dataBytesPerRecord
    ) {
      throw refuse.limitExceeded(LIMIT_WORDS.dataBytesPerRecord);
    }
  }

  /**
   * Every relation value points at a live record of the named list, or a contact, of this bot.
   *
   * Each target is locked `FOR SHARE` until the write commits (chunk 6b, the `in_use` race): a
   * delete of that slot takes `FOR UPDATE` (`lockRow`), so it waits for this booking and is then
   * refused as in use; and a booking that comes second waits for the delete, then finds the slot
   * gone. Before, both could commit and leave a booking pointing at a deleted slot.
   */
  private async checkRelations(
    m: EntityManager,
    chatbotId: string,
    list: LoadedList,
    data: Data,
  ): Promise<void> {
    for (const field of list.fields) {
      const value = data[field.key];
      if (field.type !== ListFieldType.RELATION || typeof value !== 'string')
        continue;
      const to = relationTarget(field);
      const found: unknown[] =
        to === 'contact'
          ? await m.query(
              `SELECT 1 FROM chatbot_contacts WHERE id = $1 AND chatbot_id = $2 FOR SHARE`,
              [value, chatbotId],
            )
          : await m.query(
              `SELECT 1 FROM collection_records r
                 JOIN collections c ON c.id = r.collection_id
                WHERE r.id = $1 AND r.chatbot_id = $2 AND r.deleted_at IS NULL
                  AND c.chatbot_id = $2 AND c.key = $3 AND c.deleted_at IS NULL
                  FOR SHARE OF r`,
              [value, chatbotId, to],
            );
      if (!found.length) {
        throw refuse.invalidValue(
          field.key,
          field.label,
          "that entry doesn't exist",
        );
      }
    }
  }

  /** Counted, not serialised per bot: two writes at once can go one over. */
  private async checkRecordLimit(
    m: EntityManager,
    chatbotId: string,
  ): Promise<void> {
    const [row] = await m.query(
      `SELECT count(*)::int AS n FROM collection_records WHERE chatbot_id = $1 AND deleted_at IS NULL`,
      [chatbotId],
    );
    if (row.n >= LIST_LIMITS.recordsPerBot) {
      throw refuse.limitExceeded(LIMIT_WORDS.recordsPerBot);
    }
  }

  private async lockRow(
    m: EntityManager,
    chatbotId: string,
    list: LoadedList,
    recordId: string,
    scope: string | null | undefined,
    deleted: boolean,
  ): Promise<RecordRow> {
    if (scope === null || !/^[0-9a-f-]{36}$/i.test(recordId))
      throw refuse.notFound();
    const [row]: RecordRow[] = await m.query(
      `SELECT * FROM collection_records
        WHERE id = $1 AND collection_id = $2 AND chatbot_id = $3
          AND deleted_at IS ${deleted ? 'NOT NULL' : 'NULL'}
        FOR UPDATE`,
      [recordId, list.collection.id, chatbotId],
    );
    if (!row || (scope !== undefined && row.contact_id !== scope)) {
      throw refuse.notFound();
    }
    return row;
  }

  /**
   * Takes the rules' locks, then checks each rule against the record as it will be. `before` is
   * the stored record on an update (`null` on a create or restore).
   */
  private async enforceRules(
    m: EntityManager,
    chatbotId: string,
    list: LoadedList,
    actor: ListActor,
    opts: ListWriteOptions,
    data: Data,
    before: RecordRow | null,
    { transitions = true } = {},
  ): Promise<void> {
    const recordId = before?.id ?? NO_RECORD;
    const guarded = list.rules.filter(
      (r) => r.kind !== ListConstraintKind.TRANSITIONS,
    );
    const locks: ListLock[] = [];
    for (const rule of guarded) {
      if (opts.lockMode === 'list') {
        locks.push({ key: ruleLock(rule.id), shared: false });
        continue;
      }
      const value = this.guardedValue(rule, data);
      if (value === undefined) continue;
      locks.push({ key: ruleLock(rule.id), shared: true });
      locks.push({ key: valueLock(rule.id, value), shared: false });
    }
    await takeLocks(m, locks);

    for (const rule of list.rules) {
      switch (rule.kind) {
        case ListConstraintKind.UNIQUE:
          await this.checkUnique(
            m,
            chatbotId,
            list,
            actor,
            rule,
            data,
            recordId,
          );
          break;
        case ListConstraintKind.CAPACITY:
          await this.checkCapacity(
            m,
            chatbotId,
            list,
            actor,
            rule,
            data,
            recordId,
          );
          break;
        case ListConstraintKind.LIMIT_PER_PERSON:
          await this.checkLimitPerPerson(m, list, rule, data, recordId);
          break;
        case ListConstraintKind.TRANSITIONS:
          if (transitions) this.checkTransition(list, rule, data, before);
          break;
      }
    }
  }

  /** The value a rule guards in this record, or `undefined` when the rule doesn't apply to it. */
  private guardedValue(rule: CollectionConstraint, data: Data): unknown {
    const config = rule.config as { where?: UniqueConfig['where'] };
    if (!matchesWhere(config.where, data)) return undefined;
    if (rule.kind === ListConstraintKind.UNIQUE) {
      const values = (rule.config as unknown as UniqueConfig).fields.map(
        (f) => data[f],
      );
      return values.some((v) => v === undefined || v === null)
        ? undefined
        : values;
    }
    const value = data[(rule.config as { field: string }).field];
    return value === undefined || value === null ? undefined : value;
  }

  /** Live records other than this one with these values, under the rule's `where`. */
  /**
   * FX15 D-12: a template's untouched example ("Cheque") held its one-per value, so the owner's own
   * "Cheque" was refused as already taken. Like the find (TF1 F6), an example is the owner's to
   * replace: it never holds a value against them.
   */
  private async countOthers(
    m: EntityManager,
    collectionId: string,
    values: Data,
    where: UniqueConfig['where'],
    recordId: string,
  ): Promise<number> {
    const sql = new Sql();
    const [row] = await m.query(
      `SELECT count(*)::int AS n FROM collection_records
        WHERE collection_id = ${sql.p(collectionId)} AND deleted_at IS NULL
          AND id <> ${sql.p(recordId)}::uuid
          AND data @> ${sql.p(JSON.stringify(values))}::jsonb
          AND NOT (COALESCE(created_by, '{}'::jsonb) @> '{"example": true}'::jsonb AND version <= 1)
          AND ${whereSql(sql, where)}`,
      sql.params,
    );
    return row.n;
  }

  private async checkUnique(
    m: EntityManager,
    chatbotId: string,
    list: LoadedList,
    actor: ListActor,
    rule: CollectionConstraint,
    data: Data,
    recordId: string,
  ): Promise<void> {
    const config = rule.config as unknown as UniqueConfig;
    const values = this.guardedValue(rule, data) as unknown[] | undefined;
    if (!values) return;
    const match = Object.fromEntries(
      config.fields.map((f, i) => [f, values[i]]),
    );
    if (
      !(await this.countOthers(
        m,
        list.collection.id,
        match,
        config.where,
        recordId,
      ))
    ) {
      return;
    }
    const field = list.field(config.fields[0])!;
    const alternatives =
      config.fields.length === 1
        ? await this.alternatives(
            m,
            chatbotId,
            list,
            actor,
            field,
            String(values[0]),
            async (id) =>
              !(await this.countOthers(
                m,
                list.collection.id,
                { [field.key]: id },
                config.where,
                recordId,
              )),
          )
        : undefined;
    throw new ListRefusalException({
      code: 'unique_taken',
      field: field.key,
      message: LIST_COPY.unique_taken(field.label),
      ...(alternatives ? { conflict: { alternatives } } : {}),
    });
  }

  private async capacityOf(
    m: EntityManager,
    chatbotId: string,
    config: CapacityConfig,
    target: unknown,
  ): Promise<number> {
    if (config.max !== undefined) return config.max;
    const [row] = await m.query(
      `SELECT data->>$2 AS max FROM collection_records
        WHERE id = $1 AND chatbot_id = $3 AND deleted_at IS NULL`,
      [target, config.max_from, chatbotId],
    );
    const max = Number(row?.max);
    return Number.isFinite(max) ? max : 0;
  }

  private async checkCapacity(
    m: EntityManager,
    chatbotId: string,
    list: LoadedList,
    actor: ListActor,
    rule: CollectionConstraint,
    data: Data,
    recordId: string,
  ): Promise<void> {
    const config = rule.config as unknown as CapacityConfig;
    const value = this.guardedValue(rule, data);
    if (value === undefined) return;
    const taken = await this.countOthers(
      m,
      list.collection.id,
      { [config.field]: value },
      config.where,
      recordId,
    );
    if (taken < (await this.capacityOf(m, chatbotId, config, value))) return;

    const field = list.field(config.field)!;
    const titles = new TitleResolver(m, chatbotId, isAgent(actor));
    await titles.preload(list, [{ data }]);
    const target = await titles.display(field, value);
    const alternatives = await this.alternatives(
      m,
      chatbotId,
      list,
      actor,
      field,
      String(value),
      async (id) => {
        const others = await this.countOthers(
          m,
          list.collection.id,
          { [config.field]: id },
          config.where,
          recordId,
        );
        return others < (await this.capacityOf(m, chatbotId, config, id));
      },
    );
    throw new ListRefusalException({
      code: 'capacity_full',
      field: field.key,
      message: LIST_COPY.capacity_full(target),
      ...(alternatives ? { conflict: { alternatives } } : {}),
    });
  }

  private async checkLimitPerPerson(
    m: EntityManager,
    list: LoadedList,
    rule: CollectionConstraint,
    data: Data,
    recordId: string,
  ): Promise<void> {
    const config = rule.config as unknown as LimitPerPersonConfig;
    const value = this.guardedValue(rule, data);
    if (value === undefined) return;
    const others = await this.countOthers(
      m,
      list.collection.id,
      { [config.field]: value },
      config.where,
      recordId,
    );
    if (others < config.max) return;
    throw new ListRefusalException({
      code: 'limit_reached',
      field: config.field,
      message: LIST_COPY.limit_reached(config.max, list.collection.name),
    });
  }

  /** A create starts in an `initial` value; an update moves only along `allowed`. */
  private checkTransition(
    list: LoadedList,
    rule: CollectionConstraint,
    data: Data,
    before: RecordRow | null,
  ): void {
    const config = rule.config as unknown as TransitionsConfig;
    const to = data[config.field] as string | undefined;
    const field = list.field(config.field);
    if (!before) {
      if (to !== undefined && config.initial.includes(to)) return;
      throw new ListRefusalException({
        code: 'transition_not_allowed',
        field: config.field,
        message: LIST_COPY.transition_not_allowed(
          list.collection.name,
          'new',
          to ?? `no ${field?.label.toLowerCase() ?? config.field}`,
        ),
      });
    }
    const from = before.data[config.field] as string | undefined;
    if (from === to) return;
    if (
      from !== undefined &&
      to !== undefined &&
      config.allowed[from]?.includes(to)
    )
      return;
    throw new ListRefusalException({
      code: 'transition_not_allowed',
      field: config.field,
      message: LIST_COPY.transition_not_allowed(
        list.collection.name,
        from ?? 'nothing',
        to ?? 'nothing',
      ),
    });
  }

  /**
   * Up to 3 records of the list a relation points at that would pass the rule: from now onwards
   * (by the target list's first date or date-and-time field), in its default sort. Only fields
   * the actor may read are included. The agent gets none from a list it can't read or a list that
   * belongs to people.
   */
  private async alternatives(
    m: EntityManager,
    chatbotId: string,
    list: LoadedList,
    actor: ListActor,
    field: CollectionField,
    /** The target that was asked for (the taken slot, the full class): alternatives near it first. */
    requested: string,
    passes: (targetId: string) => Promise<boolean>,
  ): Promise<ListRecordView[] | undefined> {
    const to = relationTarget(field);
    if (field.type !== ListFieldType.RELATION || to === 'contact')
      return undefined;
    const target = await loadList(m, chatbotId, to);
    if (!target) return undefined;
    if (
      isAgent(actor) &&
      (!target.collection.agentRead || target.personField)
    ) {
      return [];
    }
    const dateField = target.fields.find(
      (f) => f.type === ListFieldType.DATE || f.type === ListFieldType.DATETIME,
    );
    const sql = new Sql();
    const where = [
      `collection_id = ${sql.p(target.collection.id)}`,
      `chatbot_id = ${sql.p(chatbotId)}`,
      'deleted_at IS NULL',
    ];
    if (dateField) {
      where.push(
        dateField.type === ListFieldType.DATE
          ? `${sql.text(dateField.key)}::date >= current_date`
          : `${sql.text(dateField.key)}::timestamptz >= now()`,
      );
    }
    const spec =
      target.collection.settings?.default_sort ??
      (dateField ? dateField.key : '');
    const sortField = target.field(spec.replace(/^-/, ''));
    // Nearest to what was asked for (chunk 6): the same day first, then the nearest days, each by
    // how close its time of day is. Days are compared as written, in each value's own wall time, so
    // "Thursday" is the business's Thursday. Without a date field, or a requested value, the
    // list's own order.
    const asked = dateField
      ? await this.dateOf(m, target.collection.id, dateField.key, requested)
      : null;
    let order: string;
    if (dateField && asked) {
      const value = sql.text(dateField.key);
      const day = `abs(left(${value}, 10)::date - left(${sql.p(asked)}::text, 10)::date)`;
      order =
        dateField.type === ListFieldType.DATE
          ? `${day}, id`
          : // Then the time of day nearest the one asked for, in wall time ("HH:MM").
            `${day}, abs(extract(epoch FROM left(substr(${value}, 12), 5)::time - left(substr(${sql.p(asked)}::text, 12), 5)::time)), id`;
    } else {
      // Built only when used: each key is a bind parameter, and an unused one fails the query.
      order = sortField
        ? `${sql.text(sortField.key)}${cast(sortField)} ${spec.startsWith('-') ? 'DESC' : 'ASC'} NULLS LAST, id`
        : '"createdAt", id';
    }

    const found: RecordRow[] = [];
    const pageSize = 30;
    for (let page = 0; page < 4 && found.length < MAX_ALTERNATIVES; page++) {
      const rows: RecordRow[] = await m.query(
        `SELECT * FROM collection_records WHERE ${where.join(' AND ')}
          ORDER BY ${order} LIMIT ${pageSize} OFFSET ${page * pageSize}`,
        sql.params,
      );
      for (const row of rows) {
        if (found.length >= MAX_ALTERNATIVES) break;
        if (await passes(row.id)) found.push(row);
      }
      if (rows.length < pageSize) break;
    }
    return this.views(
      m,
      chatbotId,
      target,
      actor,
      found.map((r) => this.entity(r)),
    );
  }

  /** A record's date or date-time value as written, or null (a deleted or unknown record). */
  private async dateOf(
    m: EntityManager,
    collectionId: string,
    key: string,
    recordId: string,
  ): Promise<string | null> {
    if (!/^[0-9a-f-]{36}$/i.test(recordId)) return null;
    const [row] = (await m.query(
      `SELECT data->>$1 AS value FROM collection_records WHERE id = $2 AND collection_id = $3`,
      [key, recordId, collectionId],
    )) as { value: string | null }[];
    return row?.value ?? null;
  }

  private personOf(list: LoadedList, data: Data): string | null {
    const key = list.personField?.key;
    const value = key ? data[key] : null;
    return typeof value === 'string' ? value : null;
  }

  private async writeLinks(
    m: EntityManager,
    list: LoadedList,
    recordId: string,
    data: Data,
  ): Promise<void> {
    await m.delete(RecordLink, { recordId });
    const links = list.fields
      .filter(
        (f) =>
          f.type === ListFieldType.RELATION && typeof data[f.key] === 'string',
      )
      .map((f) => ({
        recordId,
        fieldKey: f.key,
        targetKind:
          relationTarget(f) === 'contact'
            ? RecordLinkTargetKind.CONTACT
            : RecordLinkTargetKind.RECORD,
        targetId: data[f.key] as string,
      }));
    if (links.length) await m.insert(RecordLink, links);
  }

  private async event(
    m: EntityManager,
    recordId: string,
    op: RecordEventOp,
    before: Data | null,
    after: Data | null,
    actor: ListActor,
  ): Promise<void> {
    await m.insert(RecordEvent, {
      recordId,
      op,
      before: before as QueryDeepPartialEntity<Data> | null,
      after: after as QueryDeepPartialEntity<Data> | null,
      actor: actorRef(actor),
      runId: isAgent(actor) ? actor.runId : null,
    });
  }

  // ---- views ----------------------------------------------------------------------------------

  /**
   * An entry that live entries in another list point at, through a required relation, can't be
   * deleted (chunk 5b): the bookings would keep a slot that's gone. Counted as each list's unique
   * or capacity rule on that relation counts them (a cancelled booking doesn't count), else every
   * live entry.
   */
  private async assertNotInUse(
    m: EntityManager,
    chatbotId: string,
    list: LoadedList,
    recordId: string,
  ): Promise<void> {
    const refs: { collection_id: string; field_key: string }[] = await m.query(
      `SELECT c.id AS collection_id, f.key AS field_key
         FROM collection_fields f
         JOIN collections c ON c.id = f.collection_id
        WHERE c.chatbot_id = $1 AND c.deleted_at IS NULL AND f.archived_at IS NULL
          AND f.type = $2 AND f.required AND f.options->>'to' = $3
        ORDER BY c."createdAt", f.position`,
      [chatbotId, ListFieldType.RELATION, list.collection.key],
    );
    if (!refs.length) return;
    let total = 0;
    const names: string[] = [];
    const records: { id: string; title: string }[] = [];
    const titles = new TitleResolver(m, chatbotId);
    for (const ref of refs) {
      const other = await loadListById(m, chatbotId, ref.collection_id);
      if (!other) continue;
      const counted = other.rules.find(
        (rule) =>
          (rule.kind === ListConstraintKind.UNIQUE &&
            ((rule.config as unknown as UniqueConfig).fields ?? []).includes(
              ref.field_key,
            )) ||
          (rule.kind === ListConstraintKind.CAPACITY &&
            (rule.config as unknown as CapacityConfig).field === ref.field_key),
      );
      const where = (counted?.config as { where?: WhereClause } | undefined)
        ?.where;
      const sql = new Sql();
      const rows: { id: string; data: Data; n: number }[] = await m.query(
        `SELECT id, data, count(*) OVER ()::int AS n FROM collection_records
          WHERE collection_id = ${sql.p(other.collection.id)} AND deleted_at IS NULL
            AND data @> ${sql.p(JSON.stringify({ [ref.field_key]: recordId }))}::jsonb
            AND ${whereSql(sql, where)}
          ORDER BY "createdAt", id
          LIMIT ${sql.p(IN_USE_RECORDS)}`,
        sql.params,
      );
      if (!rows.length) continue;
      total += rows[0].n;
      if (!names.includes(other.collection.name)) {
        names.push(other.collection.name);
      }
      await titles.preload(other, rows);
      for (const row of rows) {
        if (records.length >= IN_USE_RECORDS) break;
        records.push({
          id: row.id,
          title: await titles.title(other, row.data),
        });
      }
    }
    if (total) {
      throw refuse.inUse(total, names.join(' and '), records);
    }
  }

  /**
   * Who made each record, for people (chunk 5b's "Created by"): a user by name ("You" is the
   * reader), the assistant with its conversation, or an import. Never shown to the agent.
   */
  private async creators(
    m: EntityManager,
    chatbotId: string,
    actor: ListActor,
    records: CollectionRecord[],
  ): Promise<(ref: RecordActorRef | undefined) => RecordCreator | null> {
    const runIds = new Set<string>();
    const userIds = new Set<number>();
    for (const r of records) {
      const ref = r.createdBy;
      if (ref?.kind === 'agent' && ref.run_id) runIds.add(ref.run_id);
      if (
        ref &&
        (ref.kind === 'user' || ref.kind === 'import') &&
        typeof ref.user_id === 'number'
      ) {
        userIds.add(ref.user_id);
      }
    }
    const conversations = new Map<string, string>();
    if (runIds.size) {
      const rows: { run_id: string; conversation_id: string }[] = await m.query(
        `SELECT DISTINCT run_id, conversation_id FROM tool_runs
            WHERE chatbot_id = $1 AND run_id = ANY($2::text[])`,
        [chatbotId, [...runIds]],
      );
      for (const row of rows) {
        conversations.set(row.run_id, row.conversation_id);
      }
    }
    const names = new Map<number, string>();
    if (userIds.size) {
      const rows: { id: number; name: string | null }[] = await m.query(
        `SELECT id, name FROM users WHERE id = ANY($1::int[])`,
        [[...userIds]],
      );
      for (const row of rows) {
        if (row.name) names.set(Number(row.id), row.name);
      }
    }
    const me = actor.kind === 'user' ? actor.userId : null;
    return (ref) => {
      if (!ref?.kind) return null;
      if (ref.kind === 'agent') {
        const conversation = conversations.get(ref.run_id);
        return {
          kind: 'agent',
          ...(conversation ? { conversation_id: conversation } : {}),
        };
      }
      if (ref.kind === 'template') {
        return { kind: 'template', ...(ref.example ? { example: true } : {}) };
      }
      const name =
        typeof ref.user_id === 'number' ? names.get(ref.user_id) : undefined;
      return {
        kind: ref.kind,
        ...(name ? { name } : {}),
        ...(ref.kind === 'user' && me !== null && ref.user_id === me
          ? { you: true as const }
          : {}),
      };
    };
  }

  private entity(row: RecordRow): CollectionRecord {
    return {
      id: row.id,
      chatbotId: '',
      collectionId: row.collection_id,
      data: row.data,
      contactId: row.contact_id,
      createdBy: row.created_by ?? { kind: 'import', user_id: null },
      version: row.version,
      deletedAt: row.deleted_at,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    };
  }

  private async view(
    m: EntityManager,
    chatbotId: string,
    list: LoadedList,
    actor: ListActor,
    record: CollectionRecord,
  ): Promise<ListRecordView> {
    const [view] = await this.views(m, chatbotId, list, actor, [record]);
    return view;
  }

  /** Records as the actor may see them, with titles and display values. */
  async views(
    m: EntityManager,
    chatbotId: string,
    list: LoadedList,
    actor: ListActor,
    records: CollectionRecord[],
  ): Promise<ListRecordView[]> {
    const agent = isAgent(actor);
    const titles = new TitleResolver(m, chatbotId, agent);
    const visible = list.fields.filter((f) => titles.canSee(list, f));
    await titles.preload(
      list,
      records.map((r) => ({
        data: Object.fromEntries(visible.map((f) => [f.key, r.data?.[f.key]])),
      })),
    );
    const creators = agent
      ? null
      : await this.creators(m, chatbotId, actor, records);
    const out: ListRecordView[] = [];
    for (const record of records) {
      const data: Data = {};
      const display: Record<string, string> = {};
      for (const field of visible) {
        const value = record.data?.[field.key];
        if (value === undefined || value === null) continue;
        if (agent && field.privacy?.masked) {
          data[field.key] = maskValue(value);
          display[field.key] = maskValue(value)!;
        } else {
          data[field.key] = value;
          display[field.key] = await titles.display(field, value);
        }
      }
      out.push({
        id: record.id,
        version: record.version,
        title: await titles.title(list, record.data ?? {}),
        data,
        display,
        contact_id: record.contactId ?? null,
        created_at: iso(record.createdAt)!,
        updated_at: iso(record.updatedAt)!,
        ...(creators
          ? { created_by: unlessChanged(creators(record.createdBy), record) }
          : {}),
        ...(record.deletedAt !== undefined
          ? { deleted_at: iso(record.deletedAt) }
          : {}),
      });
    }
    return out;
  }
}
