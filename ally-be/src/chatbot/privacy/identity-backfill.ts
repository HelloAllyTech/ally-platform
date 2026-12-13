import type { DataSource } from 'typeorm';
import { maskIdentityNumbers } from './identity-mask';

/**
 * RX1 G1, condition 7: mask the identity numbers already stored before masking at write
 * (`ConversationService.appendMessage`). A dry run counts and writes nothing. `apply` first copies
 * every row it will change into a backup table, then masks it, a batch per transaction. Nothing
 * here prints or returns message text: only counts.
 */

/** Where visitor text is kept: the table, its key and its text column. */
export const MASKED_COLUMNS = [
  { table: 'chatbot_messages', key: 'id', column: 'text' },
  { table: 'wa_unanswered_questions', key: 'id', column: 'question_text' },
] as const;

/** Only rows that could hold an ID number or a date: four digits in a row, or a date. */
const MAY_HOLD = `~ '[0-9]{4}|[0-9]{1,2}[/.-][0-9]{1,2}[/.-][0-9]{2}'`;

const BATCH = 500;

export interface BackfillCounts {
  table: string;
  scanned: number;
  toMask: number;
}

export interface BackfillReport {
  apply: boolean;
  backupTable: string | null;
  counts: BackfillCounts[];
}

export async function backfillIdentityMasks(
  dataSource: DataSource,
  {
    apply = false,
    backupTable = null,
    now = new Date(),
  }: { apply?: boolean; backupTable?: string | null; now?: Date } = {},
): Promise<BackfillReport> {
  if (apply && !backupTable) {
    throw new Error('Applying needs a backup table: pass --backup <name>.');
  }
  if (backupTable && !/^[a-z_][a-z0-9_]{0,62}$/.test(backupTable)) {
    throw new Error(
      'The backup table name must be lower-case letters, digits and _.',
    );
  }
  if (apply) {
    await dataSource.query(
      `CREATE TABLE IF NOT EXISTS "${backupTable}" (
         source_table text NOT NULL, row_id text NOT NULL, original text,
         backed_up_at timestamptz NOT NULL DEFAULT now(),
         PRIMARY KEY (source_table, row_id))`,
    );
  }
  const counts: BackfillCounts[] = [];
  for (const { table, key, column } of MASKED_COLUMNS) {
    let after = '';
    let scanned = 0;
    let toMask = 0;
    for (;;) {
      const rows = (await dataSource.query(
        `SELECT "${key}"::text AS id, "${column}" AS text FROM "${table}"
          WHERE "${column}" ${MAY_HOLD} AND "${key}"::text > $1
          ORDER BY "${key}"::text LIMIT ${BATCH}`,
        [after],
      )) as { id: string; text: string }[];
      if (!rows.length) break;
      after = rows[rows.length - 1].id;
      scanned += rows.length;
      const changed = rows
        .map((r) => ({ ...r, masked: maskIdentityNumbers(r.text, now) }))
        .filter((r) => r.masked !== r.text);
      toMask += changed.length;
      if (apply && changed.length) {
        await dataSource.transaction(async (tx) => {
          for (const r of changed) {
            await tx.query(
              `INSERT INTO "${backupTable}" (source_table, row_id, original)
               VALUES ($1, $2, $3) ON CONFLICT DO NOTHING`,
              [table, r.id, r.text],
            );
            await tx.query(
              `UPDATE "${table}" SET "${column}" = $2 WHERE "${key}"::text = $1`,
              [r.id, r.masked],
            );
          }
        });
      }
    }
    counts.push({ table, scanned, toMask });
  }
  return { apply, backupTable: apply ? backupTable : null, counts };
}
