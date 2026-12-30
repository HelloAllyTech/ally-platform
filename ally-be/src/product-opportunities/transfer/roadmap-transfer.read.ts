import type { DataSource } from 'typeorm';
import { firstLine } from '../util/roadmap-first-line.util';
import { titleOf } from '../item/roadmap-item-query.util';
import type {
  TransferPerson,
  TransferRow,
  TransferSubject,
  TransferView,
} from './roadmap-transfer.types';

/**
 * Reading `roadmap_transfers`, as plain functions over a DataSource so the read model and the draft
 * service can show a row's pending transfer without another injected dependency.
 */

export const TRANSFER_COLUMNS = `id, subject, "opportunityId", "sessionId", code, kind,
  "fromUserId", "toUserId", "requestedBy", "recipientId", status, "createdAt",
  "decidedAt", "decidedBy"`;

/** The rows a query returned, whichever shape the driver used (UPDATE … RETURNING is [rows, n]). */
export function returnedRows(result: unknown): TransferRow[] {
  const rows =
    Array.isArray(result) && Array.isArray(result[0]) ? result[0] : result;
  if (!Array.isArray(rows)) return [];
  return rows.filter(
    (r): r is TransferRow =>
      !!r &&
      typeof r === 'object' &&
      !Array.isArray(r) &&
      typeof (r as TransferRow).id === 'string' &&
      typeof (r as TransferRow).code === 'string' &&
      typeof (r as TransferRow).status === 'string',
  );
}

const iso = (value: Date | string | null | undefined): string | null => {
  if (value === null || value === undefined) return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
};

const userId = (value: unknown): number | null => {
  const n = Number(value);
  return value !== null && value !== undefined && Number.isFinite(n) && n > 0
    ? n
    : null;
};

/** Each row as the API shows it, with names and titles in three queries at most. */
export async function transferViews(
  dataSource: DataSource,
  rows: TransferRow[],
): Promise<TransferView[]> {
  if (!rows.length) return [];
  const ids = new Set<number>();
  for (const r of rows) {
    for (const id of [r.fromUserId, r.toUserId, r.requestedBy, r.recipientId]) {
      const n = userId(id);
      if (n) ids.add(n);
    }
  }
  const cardIds = [
    ...new Set(
      rows
        .filter((r) => r.subject === 'card' && r.opportunityId)
        .map((r) => String(r.opportunityId)),
    ),
  ];
  const draftIds = [
    ...new Set(
      rows
        .filter((r) => r.subject === 'draft' && r.sessionId)
        .map((r) => String(r.sessionId)),
    ),
  ];
  const [users, cards, drafts] = await Promise.all([
    ids.size
      ? (dataSource.query(
          `SELECT id, name FROM "users" WHERE id = ANY($1::int[])`,
          [[...ids]],
        ) as Promise<{ id: number; name: string | null }[]>)
      : Promise.resolve([]),
    cardIds.length
      ? (dataSource.query(
          `SELECT id, description FROM "roadmap_opportunities" WHERE id = ANY($1::uuid[])`,
          [cardIds],
        ) as Promise<{ id: string; description: string | null }[]>)
      : Promise.resolve([]),
    draftIds.length
      ? (dataSource.query(
          `SELECT id, title, plan->>'draftText' AS "draftText"
             FROM "builder_sessions" WHERE id = ANY($1::uuid[])`,
          [draftIds],
        ) as Promise<
          { id: string; title: string | null; draftText: string | null }[]
        >)
      : Promise.resolve([]),
  ]);
  const names = new Map(
    (Array.isArray(users) ? users : []).map((u) => [
      Number(u.id),
      (u.name ?? '').trim(),
    ]),
  );
  const cardTitles = new Map(
    (Array.isArray(cards) ? cards : []).map((c) => [
      String(c.id),
      titleOf(c.description),
    ]),
  );
  const draftTitles = new Map(
    (Array.isArray(drafts) ? drafts : []).map((d) => [
      String(d.id),
      firstLine(d.draftText ?? d.title ?? ''),
    ]),
  );
  // A removed account keeps its history: a placeholder, never a bare id (as the read model does).
  const person = (id: number): TransferPerson => ({
    id,
    name: names.get(id) || 'Former member',
  });
  const maybe = (value: unknown): TransferPerson | null => {
    const id = userId(value);
    return id ? person(id) : null;
  };
  return rows.map((r) => ({
    id: r.id,
    subject: r.subject,
    code: r.code,
    title:
      (r.subject === 'card'
        ? cardTitles.get(String(r.opportunityId))
        : draftTitles.get(String(r.sessionId))) ?? r.code,
    kind: r.kind,
    from: maybe(r.fromUserId),
    to: person(Number(r.toUserId)),
    requestedBy: person(Number(r.requestedBy)),
    recipient: maybe(r.recipientId),
    status: r.status,
    createdAt: iso(r.createdAt) ?? new Date(0).toISOString(),
    decidedAt: iso(r.decidedAt),
  }));
}

/**
 * The pending transfer of each of these cards or drafts, by code, in one query (plus names and
 * titles). Never fails the caller: a list or page reads as having none if this cannot load.
 */
export async function pendingTransfers(
  dataSource: DataSource,
  subject: TransferSubject,
  codes: (string | null | undefined)[],
): Promise<Map<string, TransferView>> {
  const unique = [
    ...new Set(codes.filter((c): c is string => typeof c === 'string' && !!c)),
  ];
  if (!unique.length) return new Map();
  try {
    const rows = returnedRows(
      await dataSource.query(
        `SELECT ${TRANSFER_COLUMNS} FROM "roadmap_transfers"
          WHERE subject = $1 AND status = 'pending' AND code = ANY($2::varchar[])`,
        [subject, unique],
      ),
    );
    const views = await transferViews(dataSource, rows);
    return new Map(views.map((v) => [v.code, v]));
  } catch {
    return new Map();
  }
}
