import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import type { ColumnKind, Dataset, DatasetColumn } from './analyze.types';

/** The most rows one dataset holds; a run's whole input is capped again by AnalyzeService. */
export const DATASET_ROW_CAP = 20_000;
/** How far back the activity datasets reach. */
export const DATASET_DAYS = 180;

/** What the Copilot is told about a dataset before it writes code: never a value. */
export interface DatasetInfo {
  name: string;
  rows: number;
  columns: Array<{ key: string; kind: ColumnKind }>;
  about: string;
}

const col = (key: string, kind: ColumnKind = 'keep'): DatasetColumn => ({
  key,
  kind,
});

/** The fixed datasets, in the order they are listed to the Copilot. */
export const BASE_DATASETS = [
  'conversations',
  'replies',
  'sessions',
  'usage',
] as const;

const ABOUT: Record<string, string> = {
  conversations:
    'One row per conversation: bot, day, channel, language, turns (visitor messages), crisis (true/false), crisis_level, handed_over, waiting (needs a person now), person (a token: the same person has the same token).',
  replies:
    "One row per reply sent: bot, day, kind (rag = from knowledge, declined, clarified, crisis, handover, human = a person's reply), language, latency_ms.",
  sessions:
    'Guided-session counts per day: bot, session, day, metric (started, reached, finished, stopped), step, count.',
  usage:
    'Spend per model call: bot, day, kind, task, cost_usd (the creator only).',
};

/** A list field's treatment in the sandbox (chunk-af3 §3 AF3-X 3). */
export function listColumnKind(
  field: {
    key: string;
    type: string;
    options?: Record<string, unknown> | null;
    privacy?: { never_store?: boolean; masked?: boolean } | null;
  },
  peopleList: boolean,
): ColumnKind {
  if (field.privacy?.never_store || field.privacy?.masked) return 'drop';
  switch (field.type) {
    case 'phone':
      return 'phone';
    case 'email':
      return 'email';
    case 'relation':
      return (field.options as { to?: string } | null)?.to === 'contact'
        ? 'name'
        : 'id';
    case 'long_text':
      return 'text';
    case 'text':
      // On a list of people (it links to a contact), a text field is what a person wrote.
      return peopleList ? 'text' : 'keep';
    default:
      return 'keep';
  }
}

/**
 * AF3-X: the tables `analyze` runs over, read by Ally's code for bots whose access the caller has
 * already checked, all from one org. No message text, summary or contact detail is read at all;
 * lists' person fields are masked by the column kinds here, and every kept cell is scanned again
 * by the masker.
 */
@Injectable()
export class AnalyzeDatasetsService {
  constructor(private readonly db: DataSource) {}

  /** The one org these bots belong to, or null when they span orgs or none is known. */
  async orgOf(chatbotIds: string[]): Promise<string | null> {
    if (!chatbotIds.length) return null;
    const rows: Array<{ org: string | null }> = await this.db.query(
      `SELECT DISTINCT COALESCE(d.tenant_id::text, u.tenant_id::text) AS org
         FROM chatbots c
         LEFT JOIN bot_drafts d ON d.chatbot_id = c.id
         LEFT JOIN users u ON u.id = c.created_by
        WHERE c.id = ANY($1::uuid[])`,
      [chatbotIds],
    );
    const orgs = new Set(rows.map((r) => r.org));
    if (orgs.size !== 1 || orgs.has(null)) return null;
    return [...orgs][0];
  }

  /** Every dataset these bots have, read in full (`names` narrows it). */
  async read(
    chatbotIds: string[],
    opts: { usageBots: string[]; names?: string[] },
  ): Promise<Dataset[]> {
    const want = (n: string) => !opts.names?.length || opts.names.includes(n);
    const out: Dataset[] = [];
    if (want('conversations')) out.push(await this.conversations(chatbotIds));
    if (want('replies')) out.push(await this.replies(chatbotIds));
    if (want('sessions')) out.push(await this.sessions(chatbotIds));
    // Spend only for the bots the person made (get_usage's rule), never the rest of the scope.
    const usageBots = chatbotIds.filter((id) => opts.usageBots.includes(id));
    if (usageBots.length && want('usage'))
      out.push(await this.usage(usageBots));
    for (const ds of await this.lists(chatbotIds))
      if (want(ds.name)) out.push(ds);
    return out;
  }

  /** What `read` would give, without the rows. */
  static infoOf(datasets: Dataset[]): DatasetInfo[] {
    return datasets.map((d) => ({
      name: d.name,
      rows: d.rows.length,
      columns: d.columns
        .filter((c) => c.kind !== 'drop')
        .map((c) => ({ key: c.key, kind: c.kind })),
      about:
        ABOUT[d.name] ??
        "One row per entry of the bot's list (id is the entry; a person is a token).",
    }));
  }

  private async conversations(ids: string[]): Promise<Dataset> {
    const rows = await this.db.query(
      `SELECT b.name AS bot,
              to_char(c.started_at, 'YYYY-MM-DD') AS day,
              c.channel,
              (SELECT m.language FROM chatbot_messages m
                WHERE m.conversation_id = c.id AND m.direction = 'inbound'
                  AND m.language IS NOT NULL
                ORDER BY m."createdAt" LIMIT 1) AS language,
              (SELECT count(*)::int FROM chatbot_messages m
                WHERE m.conversation_id = c.id AND m.direction = 'inbound') AS turns,
              (c.safety_first_at IS NOT NULL) AS crisis,
              c.safety_level AS crisis_level,
              (c.needs_person_since IS NOT NULL OR c.handled_by_user_id IS NOT NULL
                OR c.handled_since IS NOT NULL) AS handed_over,
              (c.needs_person_since IS NOT NULL AND c.handled_by_user_id IS NULL) AS waiting,
              c.contact_id AS person
         FROM chatbot_conversations c
         JOIN chatbots b ON b.id = c.chatbot_id
        WHERE c.chatbot_id = ANY($1::uuid[])
          AND c.started_at > now() - ($2 || ' days')::interval
        ORDER BY c.started_at
        LIMIT $3`,
      [ids, String(DATASET_DAYS), DATASET_ROW_CAP],
    );
    return {
      name: 'conversations',
      columns: [
        col('bot'),
        col('day'),
        col('channel'),
        col('language'),
        col('turns'),
        col('crisis'),
        col('crisis_level'),
        col('handed_over'),
        col('waiting'),
        col('person', 'name'),
      ],
      rows,
    };
  }

  private async replies(ids: string[]): Promise<Dataset> {
    const rows = await this.db.query(
      `SELECT b.name AS bot,
              to_char(m."createdAt", 'YYYY-MM-DD') AS day,
              m.handled_by AS kind,
              m.language,
              m.latency_ms
         FROM chatbot_messages m
         JOIN chatbot_conversations c ON c.id = m.conversation_id
         JOIN chatbots b ON b.id = c.chatbot_id
        WHERE c.chatbot_id = ANY($1::uuid[])
          AND m.direction = 'outbound'
          AND m."createdAt" > now() - ($2 || ' days')::interval
        ORDER BY m."createdAt"
        LIMIT $3`,
      [ids, String(DATASET_DAYS), DATASET_ROW_CAP],
    );
    return {
      name: 'replies',
      columns: [
        col('bot'),
        col('day'),
        col('kind'),
        col('language'),
        col('latency_ms'),
      ],
      rows,
    };
  }

  private async sessions(ids: string[]): Promise<Dataset> {
    const rows = await this.db.query(
      `SELECT b.name AS bot, r.session_key AS session,
              to_char(r.day, 'YYYY-MM-DD') AS day, r.metric,
              r.bucket AS step, r.count
         FROM chatbot_session_results r
         JOIN chatbots b ON b.id = r.chatbot_id
        WHERE r.chatbot_id = ANY($1::uuid[])
          AND r.day > (now() - ($2 || ' days')::interval)::date
        ORDER BY r.day
        LIMIT $3`,
      [ids, String(DATASET_DAYS), DATASET_ROW_CAP],
    );
    return {
      name: 'sessions',
      columns: ['bot', 'session', 'day', 'metric', 'step', 'count'].map((k) =>
        col(k),
      ),
      rows,
    };
  }

  private async usage(ids: string[]): Promise<Dataset> {
    const rows = await this.db.query(
      `SELECT b.name AS bot,
              to_char(e."recordedAt", 'YYYY-MM-DD') AS day,
              e.kind, e.task,
              round(e."costMicros" / 1000000.0, 6)::float AS cost_usd
         FROM usage_events e
         JOIN chatbots b ON b.id = e."chatbotId"
        WHERE e."chatbotId" = ANY($1::uuid[])
          AND e."recordedAt" > now() - ($2 || ' days')::interval
        ORDER BY e."recordedAt"
        LIMIT $3`,
      [ids, String(DATASET_DAYS), DATASET_ROW_CAP],
    );
    return {
      name: 'usage',
      columns: ['bot', 'day', 'kind', 'task', 'cost_usd'].map((k) => col(k)),
      rows,
    };
  }

  /**
   * One dataset per list key (`list_<key>`), rows of every asked bot with that list together.
   * Each field's kind comes from `listColumnKind`; the entry's own id is an `id` token so a
   * relation to it (another list's `event`) joins.
   */
  private async lists(ids: string[]): Promise<Dataset[]> {
    const fields: Array<{
      list: string;
      key: string;
      type: string;
      options: Record<string, unknown> | null;
      privacy: { never_store?: boolean; masked?: boolean } | null;
    }> = await this.db.query(
      `SELECT c.key AS list, f.key, f.type, f.options, f.privacy
         FROM collection_fields f
         JOIN collections c ON c.id = f.collection_id
        WHERE c.chatbot_id = ANY($1::uuid[]) AND c.deleted_at IS NULL
          AND f.archived_at IS NULL
        ORDER BY c.key, f.position`,
      [ids],
    );
    const byList = new Map<string, typeof fields>();
    for (const f of fields) {
      const got = byList.get(f.list) ?? [];
      if (!got.some((g) => g.key === f.key)) got.push(f);
      byList.set(f.list, got);
    }
    const out: Dataset[] = [];
    for (const [list, fs] of byList) {
      const name = `list_${list}`.replace(/[^a-z0-9_]/g, '_').slice(0, 41);
      const people = fs.some(
        (f) =>
          f.type === 'relation' &&
          (f.options as { to?: string } | null)?.to === 'contact',
      );
      const columns: DatasetColumn[] = [
        col('bot'),
        col('id', 'id'),
        col('added'),
        ...fs.map((f) => col(f.key, listColumnKind(f, people))),
      ];
      const records: Array<{
        bot: string;
        id: string;
        added: string;
        data: Record<string, unknown>;
      }> = await this.db.query(
        `SELECT b.name AS bot, r.id, to_char(r."createdAt", 'YYYY-MM-DD') AS added,
                r.data
           FROM collection_records r
           JOIN collections c ON c.id = r.collection_id
           JOIN chatbots b ON b.id = r.chatbot_id
          WHERE r.chatbot_id = ANY($1::uuid[]) AND c.key = $2
            AND r.deleted_at IS NULL AND c.deleted_at IS NULL
          ORDER BY r."createdAt"
          LIMIT $3`,
        [ids, list, DATASET_ROW_CAP],
      );
      const rows = records.map((r) => {
        const row: Record<string, unknown> = {
          bot: r.bot,
          id: r.id,
          added: r.added,
        };
        for (const f of fs) row[f.key] = (r.data ?? {})[f.key] ?? null;
        return row;
      });
      out.push({ name, columns, rows });
    }
    return out;
  }
}
