import type { EntityManager } from 'typeorm';
import {
  type Formula,
  type LinkedRows,
  type Summary,
  count,
  linksOf,
  workOut,
} from './formula';

/**
 * TE1 (ENGINE-SPEC §3.1): after a write, inside the same transaction, work out again
 *  - the written row's own worked-out and counted columns, and
 *  - those of every row it points at (or pointed at before) whose columns count this list.
 *
 * Values go into the row's data under the column's key, without a new version or record event:
 * they are Ally's, not a person's change. A bot with no such column pays one small query.
 * Time functions (`days_since`…) are worked out again on clock ticks from phase 3.
 */

interface DerivedField {
  list: string;
  list_id: string;
  key: string;
  formula: Formula | null;
  summary: Summary | null;
}

type Data = Record<string, unknown>;

export interface WrittenRow {
  listKey: string;
  recordId: string;
  before: Data | null;
  after: Data | null;
}

export async function recomputeDerived(
  m: EntityManager,
  chatbotId: string,
  written: WrittenRow,
  now: Date = new Date(),
  zone?: string,
): Promise<void> {
  const derived: DerivedField[] = await m.query(
    `SELECT c.key AS list, c.id AS list_id, f.key, f.formula, f.summary
       FROM collection_fields f JOIN collections c ON c.id = f.collection_id
      WHERE c.chatbot_id = $1 AND c.deleted_at IS NULL AND f.archived_at IS NULL
        AND (f.formula IS NOT NULL OR f.summary IS NOT NULL)`,
    [chatbotId],
  );
  if (!Array.isArray(derived) || !derived.length) return;

  const targets = new Map<string, string>(); // record id → list key
  if (derived.some((d) => d.list === written.listKey)) {
    targets.set(written.recordId, written.listKey);
  }
  for (const d of derived) {
    const def = d.formula ?? d.summary;
    for (const of of def ? linksOf(def) : []) {
      if (of.list !== written.listKey) continue;
      for (const row of [written.before, written.after]) {
        const id = row?.[of.via];
        if (typeof id === 'string') targets.set(id, d.list);
      }
    }
  }

  for (const [recordId, listKey] of targets) {
    const [row]: { id: string; data: Data }[] = await m.query(
      `SELECT r.id, r.data FROM collection_records r
         JOIN collections c ON c.id = r.collection_id
        WHERE r.id = $1 AND c.chatbot_id = $2 AND c.key = $3 AND r.deleted_at IS NULL`,
      [recordId, chatbotId, listKey],
    );
    if (!row) continue;
    const cache = new Map<string, Data[]>();
    const linked = (of: LinkedRows): Data[] =>
      cache.get(`${of.list}.${of.via}`) ?? [];
    for (const d of derived.filter((x) => x.list === listKey)) {
      for (const of of linksOf((d.formula ?? d.summary)!)) {
        const k = `${of.list}.${of.via}`;
        if (cache.has(k)) continue;
        const rows: { data: Data }[] = await m.query(
          `SELECT r.data FROM collection_records r
             JOIN collections c ON c.id = r.collection_id
             JOIN record_links l ON l.record_id = r.id
            WHERE c.chatbot_id = $1 AND c.key = $2 AND c.deleted_at IS NULL
              AND r.deleted_at IS NULL AND l.field_key = $3 AND l.target_id = $4`,
          [chatbotId, of.list, of.via, recordId],
        );
        cache.set(
          k,
          rows.map((r) => r.data),
        );
      }
    }
    const values: Data = {};
    const ctx = { now, zone, row: row.data, linked };
    for (const d of derived.filter((x) => x.list === listKey)) {
      values[d.key] = d.formula
        ? workOut(d.formula, ctx).value
        : count(d.summary!, ctx);
    }
    const changed = Object.entries(values).some(
      ([k, v]) => JSON.stringify(row.data[k] ?? null) !== JSON.stringify(v),
    );
    if (changed) {
      await m.query(
        `UPDATE collection_records SET data = data || $2::jsonb WHERE id = $1`,
        [recordId, JSON.stringify(values)],
      );
    }
  }
}
