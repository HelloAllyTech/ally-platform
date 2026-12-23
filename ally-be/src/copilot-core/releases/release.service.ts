import { parseExactAnswers } from 'src/chatbot/exact-answers/exact-answer';
import { Injectable, Logger, Optional } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, EntityManager } from 'typeorm';
import type { ChatTurn } from 'src/chatbot/engine/chatbot-engine.types';
import { ChatbotSettingsService } from 'src/chatbot/service/chatbot-settings.service';
import { ModelRouterSettingsService } from 'src/llm/router/model-router-settings.service';
import {
  BEHAVIOUR_COLUMNS,
  COLUMN_NAMES,
  type ReleaseConfig,
  type ReleaseContent,
  changedParts,
  contentHash,
  overlay,
  snapshotOf,
} from './release-snapshot';

/** Advisory lock namespace for numbering a bot's releases (debrief 4920, tasks 4919, reports 4921). */
export const RELEASE_LOCK_NS = 4922;

/** A stored release, as the Copilot and the diff read it. */
export interface ReleaseRow {
  id: string;
  chatbotId: string;
  number: number;
  content: ReleaseContent;
  contentHash: string;
  diffId: string | null;
  rollsBackTo: number | null;
  publishedBy: number | null;
  publishedAt: Date;
  /** Code-made: what changed from the release before (RL-2's {what}); empty for the first. */
  changed: string[];
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The behaviour columns stored as jsonb. */
const JSON_COLUMNS = new Set<string>([
  'persona',
  'model',
  'settings',
  'modelChoice',
  'recipe',
  'rules',
]);

/** A release's exact answers for a turn; unreadable ones leave today's list in place. */
function exactAnswersOf(items: unknown): ChatTurn['exactAnswers'] {
  try {
    return parseExactAnswers(items ?? []);
  } catch {
    return undefined;
  }
}

/** The exact answers live inside the stored config, under their own key. */
const EXACT_KEY = '_exactAnswers';

function rowOf(r: Record<string, any>): Omit<ReleaseRow, 'changed'> {
  const { [EXACT_KEY]: exactAnswers, ...config } = (r.config ?? {}) as Record<
    string,
    unknown
  >;
  return {
    id: r.id,
    chatbotId: r.chatbotId,
    number: Number(r.number),
    content: {
      config: config as ReleaseConfig,
      documents: Array.isArray(r.documents) ? r.documents : [],
      exactAnswers: Array.isArray(exactAnswers) ? exactAnswers : [],
    },
    contentHash: r.contentHash,
    diffId: r.diffId ?? null,
    rollsBackTo: r.rollsBackTo == null ? null : Number(r.rollsBackTo),
    publishedBy: r.publishedBy == null ? null : Number(r.publishedBy),
    publishedAt: new Date(r.publishedAt),
  };
}

/** A 32-bit key for the advisory lock. */
export function botLockKey(chatbotId: string): number {
  let h = 0;
  for (let i = 0; i < chatbotId.length; i++)
    h = (Math.imul(31, h) + chatbotId.charCodeAt(i)) | 0;
  return h;
}

/**
 * AF3-L (chunk-af3 §3 AF3-L 3–4): numbered releases that never change, the pin that lets a
 * running conversation finish on the release it started on, and the one-step roll back.
 *
 * - A live bot's first release is the bot as it was when releases began (taken before the first
 *   publish, the first diff or the first list). Every publish then makes the next number, after it
 *   writes, from the bot as people will now meet it.
 * - Releases are written once. The table's trigger refuses an UPDATE.
 * - A conversation is pinned to the newest release on its first message. While a newer one exists,
 *   its turns run on the older release's behaviour, with today's safety (`overlay`).
 * - A roll back writes an older release's behaviour back to the bot (today's safety kept) and saves
 *   it as a new release, so it can be undone the same way.
 */
@Injectable()
export class ReleaseService {
  private readonly logger = new Logger(ReleaseService.name);
  /** Releases never change, so one read per process is enough. */
  private readonly cache = new Map<string, ReleaseRow>();

  constructor(
    @InjectDataSource() private readonly db: DataSource,
    @Optional() private readonly settings?: ChatbotSettingsService,
    @Optional() private readonly router?: ModelRouterSettingsService,
  ) {}

  /** The bot's behaviour as people meet it now. */
  async content(
    chatbotId: string,
    manager: EntityManager = this.db.manager,
  ): Promise<ReleaseContent> {
    const [bot] = await manager.query(
      `SELECT name, description, answer_mode AS "answerMode", knowledge_source AS "knowledgeSource",
              persona, model, settings, privacy_level AS "privacyLevel", model_choice AS "modelChoice",
              recipe, rules, purpose, purpose_note AS "purposeNote", knowledge_book AS "knowledgeBook"
         FROM chatbots WHERE id = $1`,
      [chatbotId],
    );
    if (!bot) throw new Error(`release: no chatbot ${chatbotId}`);
    const docs: { id: string }[] = await manager.query(
      `SELECT document_id AS id FROM chatbot_documents WHERE chatbot_id = $1`,
      [chatbotId],
    );
    const [exact] = await manager.query(
      `SELECT items FROM chatbot_exact_answers WHERE chatbot_id = $1`,
      [chatbotId],
    );
    return snapshotOf(
      bot,
      docs.map((d) => d.id),
      exact?.items ?? [],
    );
  }

  async list(chatbotId: string, limit = 20): Promise<ReleaseRow[]> {
    const rows: Record<string, any>[] = await this.db.query(
      `SELECT * FROM chatbot_releases WHERE "chatbotId" = $1 ORDER BY number DESC LIMIT $2`,
      [chatbotId, limit + 1],
    );
    const parsed = rows.map(rowOf);
    return parsed.slice(0, limit).map((r, i) => ({
      ...r,
      changed: changedParts(parsed[i + 1]?.content ?? null, r.content),
    }));
  }

  async latest(chatbotId: string): Promise<ReleaseRow | null> {
    const [row] = await this.list(chatbotId, 1);
    return row ?? null;
  }

  async get(chatbotId: string, number: number): Promise<ReleaseRow | null> {
    const key = `${chatbotId}:${number}`;
    const hit = this.cache.get(key);
    if (hit) return hit;
    const [row] = await this.db.query(
      `SELECT * FROM chatbot_releases WHERE "chatbotId" = $1 AND number = $2`,
      [chatbotId, number],
    );
    if (!row) return null;
    const out = { ...rowOf(row), changed: [] };
    this.cache.set(key, out);
    return out;
  }

  /** The bot's first release, the bot as it is now, when it has none. */
  async ensureBaseline(chatbotId: string): Promise<ReleaseRow> {
    const have = await this.latest(chatbotId);
    if (have) return have;
    await this.db.transaction(async (manager) => {
      await manager.query(`SELECT pg_advisory_xact_lock($1, $2)`, [
        RELEASE_LOCK_NS,
        botLockKey(chatbotId),
      ]);
      const [n] = await manager.query(
        `SELECT count(*)::int AS n FROM chatbot_releases WHERE "chatbotId" = $1`,
        [chatbotId],
      );
      if (Number(n?.n ?? 0) === 0)
        await this.insert(
          manager,
          chatbotId,
          1,
          await this.content(chatbotId, manager),
          {
            userId: null,
            diffId: null,
            rollsBackTo: null,
          },
        );
    });
    return (await this.latest(chatbotId))!;
  }

  /** After a publish wrote the bot: the next release, from the bot as it is now. */
  async record(
    chatbotId: string,
    by: { userId: number | null; diffId: string | null },
  ): Promise<ReleaseRow> {
    await this.db.transaction(async (manager) => {
      await manager.query(`SELECT pg_advisory_xact_lock($1, $2)`, [
        RELEASE_LOCK_NS,
        botLockKey(chatbotId),
      ]);
      const [m] = await manager.query(
        `SELECT coalesce(max(number), 0)::int AS n FROM chatbot_releases WHERE "chatbotId" = $1`,
        [chatbotId],
      );
      await this.insert(
        manager,
        chatbotId,
        Number(m?.n ?? 0) + 1,
        await this.content(chatbotId, manager),
        { ...by, rollsBackTo: null },
      );
    });
    return (await this.latest(chatbotId))!;
  }

  private async insert(
    manager: EntityManager,
    chatbotId: string,
    number: number,
    content: ReleaseContent,
    by: {
      userId: number | null;
      diffId: string | null;
      rollsBackTo: number | null;
    },
  ) {
    await manager.query(
      `INSERT INTO chatbot_releases
              ("chatbotId", number, config, documents, "contentHash", "diffId", "rollsBackTo", "publishedBy")
       VALUES ($1, $2, $3::jsonb, $4::jsonb, $5, $6, $7, $8)`,
      [
        chatbotId,
        number,
        JSON.stringify({
          ...content.config,
          [EXACT_KEY]: content.exactAnswers,
        }),
        JSON.stringify(content.documents),
        contentHash(content),
        by.diffId,
        by.rollsBackTo,
        by.userId,
      ],
    );
  }

  /**
   * Go back to release `number`: its behaviour, today's safety. Written in one transaction with
   * the new release it makes. Documents that no longer exist can't come back and are named.
   */
  async rollBack(
    chatbotId: string,
    number: number,
    userId: number,
  ): Promise<{
    release: ReleaseRow;
    from: number;
    same: boolean;
    missingDocuments: string[];
  }> {
    const target = await this.get(chatbotId, number);
    if (!target) throw new Error(`release #${number} not found`);
    const current = await this.ensureBaseline(chatbotId);
    let missing: string[] = [];
    await this.db.transaction(async (manager) => {
      await manager.query(`SELECT pg_advisory_xact_lock($1, $2)`, [
        RELEASE_LOCK_NS,
        botLockKey(chatbotId),
      ]);
      const [row] = await manager.query(
        `SELECT settings, rules FROM chatbots WHERE id = $1 FOR UPDATE`,
        [chatbotId],
      );
      const next = overlay(
        { settings: row?.settings ?? {}, rules: row?.rules ?? {} },
        target.content.config,
      ) as Record<string, unknown>;
      // Every behaviour column is in a snapshot (null when the bot had none).
      const sets: string[] = [];
      const values: unknown[] = [chatbotId];
      for (const column of BEHAVIOUR_COLUMNS) {
        const value = next[column] ?? null;
        values.push(
          JSON_COLUMNS.has(column) && value !== null
            ? JSON.stringify(value)
            : value,
        );
        sets.push(`"${COLUMN_NAMES[column]}" = $${values.length}`);
      }
      values.push(userId);
      await manager.query(
        `UPDATE chatbots SET ${sets.join(', ')}, updated_by = $${values.length}, "updatedAt" = now() WHERE id = $1`,
        values,
      );
      // Knowledge: the release's documents attached, others detached; a document gone is named.
      const want = target.content.documents;
      const existing: { id: string }[] = want.length
        ? await manager.query(
            `SELECT id FROM kb_documents WHERE id = ANY($1::uuid[]) AND archived_at IS NULL`,
            [want],
          )
        : [];
      const keep = existing.map((d) => d.id);
      missing = want.filter((id) => !keep.includes(id));
      await manager.query(
        `DELETE FROM chatbot_documents WHERE chatbot_id = $1 AND NOT (document_id = ANY($2::uuid[]))`,
        [chatbotId, keep],
      );
      if (keep.length)
        await manager.query(
          `INSERT INTO chatbot_documents (chatbot_id, document_id, created_by)
           SELECT $1, d, $3 FROM unnest($2::uuid[]) AS d
            WHERE NOT EXISTS (SELECT 1 FROM chatbot_documents c WHERE c.chatbot_id = $1 AND c.document_id = d)`,
          [chatbotId, keep, userId],
        );
      await manager.query(
        `INSERT INTO chatbot_exact_answers (chatbot_id, items, updated_by, updated_at)
         VALUES ($1, $2::jsonb, $3, now())
         ON CONFLICT (chatbot_id) DO UPDATE
           SET items = EXCLUDED.items, updated_by = EXCLUDED.updated_by, updated_at = now()`,
        [chatbotId, JSON.stringify(target.content.exactAnswers), userId],
      );
      const [m] = await manager.query(
        `SELECT coalesce(max(number), 0)::int AS n FROM chatbot_releases WHERE "chatbotId" = $1`,
        [chatbotId],
      );
      await this.insert(
        manager,
        chatbotId,
        Number(m?.n ?? 0) + 1,
        await this.content(chatbotId, manager),
        { userId, diffId: null, rollsBackTo: number },
      );
    });
    this.router?.forget(chatbotId);
    const release = (await this.latest(chatbotId))!;
    return {
      release,
      from: current.number,
      same: release.contentHash === target.contentHash,
      missingDocuments: missing,
    };
  }

  /**
   * The engine's hook: a conversation is pinned to the newest release on its first message; while
   * it lasts on an older one, its turns run on that release's behaviour with today's safety. A
   * preview, a test or any failure answers as the bot is now.
   */
  async pin(
    turn: ChatTurn,
  ): Promise<Pick<
    ChatTurn,
    'chatbot' | 'settings' | 'exactAnswers' | 'documentIds'
  > | null> {
    const id = turn.conversationId;
    if (!id || !UUID.test(id) || turn.channel?.type === 'test') return null;
    const [row] = await this.db.query(
      `WITH newest AS (
         SELECT max(number) AS n FROM chatbot_releases WHERE "chatbotId" = $2
       ), stamped AS (
         UPDATE chatbot_conversations c SET release_number = (SELECT n FROM newest)
          WHERE c.id = $1 AND c.chatbot_id = $2 AND c.release_number IS NULL
            AND (SELECT n FROM newest) IS NOT NULL
         RETURNING c.release_number
       )
       SELECT coalesce((SELECT release_number FROM stamped),
                       (SELECT release_number FROM chatbot_conversations WHERE id = $1)) AS pinned,
              (SELECT n FROM newest) AS newest`,
      [id, turn.chatbot.id],
    );
    const pinned = row?.pinned == null ? null : Number(row.pinned);
    const newest = row?.newest == null ? null : Number(row.newest);
    if (pinned == null || newest == null || pinned >= newest) return null;
    const release = await this.get(turn.chatbot.id, pinned);
    if (!release || !this.settings) return null;
    const chatbot = overlay(turn.chatbot, release.content.config);
    this.logger.log(
      `conversation ${id.slice(0, 8)} runs on release #${pinned} (newest #${newest})`,
    );
    // The release's sources, less any removed from the library since.
    const docs: { id: string }[] = release.content.documents.length
      ? await this.db.query(
          `SELECT id FROM kb_documents WHERE id = ANY($1::uuid[]) AND archived_at IS NULL`,
          [release.content.documents],
        )
      : [];
    return {
      chatbot,
      settings: await this.settings.getForChatbot(chatbot),
      documentIds: docs.map((d) => d.id),
      // The exact answers live in their own table: the release's list, not today's.
      exactAnswers: exactAnswersOf(release.content.exactAnswers),
    };
  }

  /** For the engine: never throws, never slows a reply by more than one query on a new chat. */
  pinSafe = (turn: ChatTurn) =>
    this.pin(turn).catch((error) => {
      this.logger.warn(`release pin skipped: ${String(error)}`);
      return null;
    });
}
