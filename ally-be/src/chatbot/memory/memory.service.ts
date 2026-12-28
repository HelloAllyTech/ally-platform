import { usageContext } from 'src/billing/context/usage-context';
import { UsageChannel, UsageKind } from 'src/billing/enum/billing.enum';
import { Injectable, Optional } from '@nestjs/common';
import { LedgerService } from 'src/billing/service/ledger.service';
import { DataSource, EntityManager } from 'typeorm';
import { isHealthPack } from '../../bot-draft/safety-pack/safety-packs';
import { LoggerService } from '../../logger/logger.service';
import { AiService } from '../../ai/service/ai.service';
import type {
  AgentMemoryWrite,
  AgentRunRequest,
} from '../../ai/dto/knowledge.dto';
import { WaHandledBy } from '../../whatsapp/enum/whatsapp.enum';
import { isPreviewConversation } from '../agent-tools/list-tools.service';
import type { Chatbot } from '../entity/chatbot.entity';
import { MemorySection, MemorySourceKind } from '../entity/memory-entry.entity';
import { AgentRuntimeUsed } from '../enum/chatbot.enum';
import { ChatbotSettingsService } from '../service/chatbot-settings.service';
import { renderMemory, type RenderableLine } from './memory-render';
import {
  beforeChat,
  intakeName,
  type StoredIntake,
} from '../bot-page/bot-page-intake';
import { memorySettingsOf } from './memory-settings';
import { matchesNeverStore, neverStoreList } from './never-store';
import { nameCorrection, nameFromIntro } from './name-from-intro';
import { MemoryConsentService } from '../privacy/memory-consent.service';
import { RedisService } from '../../redis/service/redis.service';
import { safetySettingsOf } from '../safety/safety-settings';

export { memorySettingsOf } from './memory-settings';

/** At most this many active lines per person; past it, the oldest context line goes. */
export const MAX_ACTIVE_LINES = 40;
export const MAX_LINE_CHARS = 200;
export const MAX_NAME_CHARS = 80;
/** A section's own limit in days; preferences have none (only retention). */
export const SECTION_DAYS: Record<MemorySection, number | null> = {
  [MemorySection.OPEN_ITEMS]: 30,
  [MemorySection.CONTEXT]: 180,
  [MemorySection.PREFERENCES]: null,
};
/** Replies whose run may remember: the agent's own answer, decline or clarifying question. */
const REMEMBERING_REPLIES = new Set<string>([
  WaHandledBy.RAG,
  WaHandledBy.DECLINED,
  WaHandledBy.CLARIFIED,
]);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DAY_MS = 24 * 60 * 60 * 1000;
const SECTIONS = new Set<string>(Object.values(MemorySection));

/** What a run sends about the person, and the short ids it was shown. */
export interface MemoryForRun {
  fields: Pick<
    AgentRunRequest,
    'memory' | 'summary' | 'person_name' | 'before_chat'
  >;
  refs: Record<string, string>;
}

/** A run's writes, kept on its decision for the step after the reply. */
/** How long a turn's lines wait for the consent answer (FIX-14DEC P1). */
const HELD_TTL_S = 24 * 60 * 60;

export interface PendingMemory {
  writes: AgentMemoryWrite[];
  refs: Record<string, string>;
}

/** What `apply` did, for tests and the log line (counts only, never text). */
export interface MemoryApplied {
  /** FIX-14DEC (P1): lines waiting for the person's answer to the consent question. */
  held?: number;
  added: number;
  renewed: number;
  replaced: number;
  done: number;
  forgotten: number;
  named: boolean;
  refused: number;
  dropped: number;
}

/**
 * What the Inbox shows beside a chat (chunk 8a): what the assistant knows about the person, and
 * what it reads in this chat besides its notes, so an owner can see why it says what it says.
 */
export interface InboxMemory {
  on: boolean;
  name: string | null;
  /** This chat's pre-chat answers the assistant reads (never phone or email). */
  beforeChat: { label: string; value: string }[];
  /** This chat's rolling summary, when it has one. */
  summary: string | null;
  /**
   * MESH5: the summariser helper's note at this chat's end (hand-over, or 30 minutes idle), for
   * the bot's staff only. Null without the helper or before the chat ends.
   */
  chatEndNote?: {
    summary: string;
    asks: string[];
    openItems: string[];
    reason: 'handover' | 'idle';
    at: string;
  } | null;
  /** What it never keeps: the pack's defaults, then the owner's own. */
  neverStore: string[];
  lines: InboxMemoryLine[];
}

export interface InboxMemoryLine {
  id: string;
  section: MemorySection;
  text: string;
  saidAt: string;
  /** When it goes on its own; null: kept until forgotten. */
  expiresAt: string | null;
  sourceKind: MemorySourceKind;
  sourceMessageId: string | null;
  sourceConversationId: string | null;
}

/** Lower-case, single spaces, no closing full stop: "Prefers evenings." is "prefers evenings". */
const sameText = (text: string): string =>
  text
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[.!]+$/, '');

/** Rows from a RETURNING query: TypeORM's Postgres driver gives UPDATE and DELETE as [rows, count]. */
export const returned = <T>(result: unknown): T[] => {
  if (
    Array.isArray(result) &&
    result.length === 2 &&
    Array.isArray(result[0]) &&
    typeof result[1] === 'number'
  ) {
    return result[0] as T[];
  }
  return (Array.isArray(result) ? result : []) as T[];
};

const clean = (text: unknown): string =>
  typeof text === 'string' ? text.replace(/\s+/g, ' ').trim() : '';

/**
 * When a line said at `saidAt` expires: its section's limit, and never later than retention, since
 * nothing derived from a message outlives the message. Null: kept until said again or forgotten
 * (preferences with retention off).
 */
export function expiryFor(
  section: MemorySection,
  saidAt: Date,
  retentionDays: number | null | undefined,
): Date | null {
  const limits = [
    SECTION_DAYS[section],
    retentionDays && retentionDays > 0 ? retentionDays : null,
  ].filter((d): d is number => d !== null);
  if (!limits.length) return null;
  return new Date(saidAt.getTime() + Math.min(...limits) * DAY_MS);
}

/**
 * Memory, light (chunk 8a): what an assistant remembers about each person, kept in ally-be (never
 * in ally-ai's checkpointer) so Forget, erasure and retention cover it.
 *
 * A run asks to remember; nothing is stored until the reply has gone out, and only when the reply
 * that went out was the agent's own (never a crisis reply, Safety, a hand-over, an error or a v1
 * fallback) and never in Try it. Every line is checked here: its section, its length, the bot's
 * never-store list, that the line it changes is this person's, and on a health pack the model
 * check, which fails closed.
 */
@Injectable()
export class MemoryService {
  private readonly logger = LoggerService.getInstance(MemoryService.name);

  constructor(
    private readonly dataSource: DataSource,
    private readonly ai: AiService,
    private readonly settings: ChatbotSettingsService,
    // Stage 6: the health check's model call is skipped once the budget is empty (keeps none).
    @Optional() private readonly ledger?: LedgerService,
    // Stage 5 (D7): memory lines are written only once the person said yes. Optional for specs.
    @Optional() private readonly consent?: MemoryConsentService,
    // FIX-14DEC (P1): a turn's lines held until the person answers the consent question.
    @Optional() private readonly redis?: RedisService,
  ) {}

  private heldKey(chatbotId: string, contactId: string): string {
    return `memory:held:${chatbotId}:${contactId}`;
  }

  /**
   * FIX-14DEC (P1, Pustak Pitara): "please remember I only come on Sundays" got "Done — I'll
   * remember" and the consent question; the lines were dropped (D7: none without a yes), so the yes
   * that followed saved nothing. Now the turn's lines wait, at most a day, for the answer: a yes
   * writes them through the same checks, a no (or "forget me") drops them.
   */
  async releaseHeld(
    chatbotId: string,
    contactId: string,
    decision: 'granted' | 'declined',
  ): Promise<MemoryApplied | null> {
    if (!this.redis || !UUID.test(contactId)) return null;
    const key = this.heldKey(chatbotId, contactId);
    try {
      const raw = await this.redis.get(key);
      await this.redis.del(key);
      if (!raw || decision !== 'granted') return null;
      // The bot as it is now: its never-store list and health pack check the lines again.
      const [chatbot] = (await this.dataSource.query(
        `SELECT id, settings, safety_pack AS "safetyPack" FROM chatbots WHERE id = $1`,
        [chatbotId],
      )) as Pick<Chatbot, 'id' | 'settings' | 'safetyPack'>[];
      if (!chatbot) return null;
      const held = JSON.parse(raw) as {
        conversationId: string;
        sourceMessageId: string;
        runId: string;
        writes: AgentMemoryWrite[];
        refs: Record<string, string>;
      };
      return await this.apply(chatbot, { contactId, ...held });
    } catch (error) {
      this.logger.warn(
        `Held memory not released for chatbot ${chatbotId}: ${error instanceof Error ? error.message : 'unknown error'}`,
      );
      return null;
    }
  }

  // ──────────────────────────────────────────────────────────── the run

  /**
   * What the run gets: the person's lines (memory on), this chat's summary and the person's name.
   * Each only when there is one; with memory off, no summary and no name, nothing, so the run is
   * today's. Never fails a run: a failed read sends nothing.
   */
  async forRun(
    chatbot: Pick<Chatbot, 'id' | 'settings' | 'safetyPack'>,
    contactId: string | null | undefined,
    conversationId: string,
    timeZone?: string,
  ): Promise<MemoryForRun> {
    const settings = memorySettingsOf(chatbot);
    const known = Boolean(contactId && UUID.test(contactId));
    try {
      const [chat, stored, lines] = await Promise.all([
        UUID.test(conversationId)
          ? this.chatOf(chatbot.id, conversationId)
          : Promise.resolve(null),
        known ? this.nameOf(chatbot.id, contactId!) : Promise.resolve(null),
        settings.on && known
          ? this.activeLines(chatbot.id, contactId!)
          : Promise.resolve([] as RenderableLine[]),
      ]);
      const summary = chat?.summary ?? null;
      // Their name: the contact's, else the one they gave before the chat.
      const name = stored ?? intakeName(chat?.intake);
      const told = beforeChat(chat?.intake);
      const rendered = renderMemory(lines, { timeZone });
      const fields: MemoryForRun['fields'] = {};
      if (told.length) fields.before_chat = told;
      if (settings.on) {
        fields.memory = {
          // Their name first, so "what do you know about me?" has it (chunk 8a).
          lines: [name ? `Name: ${name}` : '', rendered.text]
            .filter(Boolean)
            .join('\n'),
          never_store: neverStoreList(chatbot.safetyPack, settings.neverStore),
        };
      }
      if (summary) fields.summary = summary;
      if (name) fields.person_name = name;
      return { fields, refs: rendered.refs };
    } catch (error) {
      this.logger.warn(
        `Could not read memory for a run: ${
          error instanceof Error ? error.message : 'unknown error'
        }`,
      );
      return { fields: {}, refs: {} };
    }
  }

  /** This chat's rolling summary and its pre-chat answers. */
  private async chatOf(
    chatbotId: string,
    conversationId: string,
  ): Promise<{
    summary: string | null;
    intake: StoredIntake | null;
    note: InboxMemory['chatEndNote'];
  }> {
    const [row] = (await this.dataSource.query(
      `SELECT summary, metadata->'intake' AS intake, metadata->'helperSummary' AS note
         FROM chatbot_conversations WHERE id = $1 AND chatbot_id = $2`,
      [conversationId, chatbotId],
    )) as {
      summary: string | null;
      intake: StoredIntake | null;
      note: {
        summary?: string;
        asks?: string[];
        open_items?: string[];
        reason?: 'handover' | 'idle';
        at?: string;
      } | null;
    }[];
    const note = row?.note;
    return {
      summary: row?.summary?.trim() || null,
      intake: row?.intake ?? null,
      note:
        note?.summary && note.at
          ? {
              summary: note.summary,
              asks: note.asks ?? [],
              openItems: note.open_items ?? [],
              reason: note.reason ?? 'idle',
              at: note.at,
            }
          : null,
    };
  }

  private async nameOf(
    chatbotId: string,
    contactId: string,
  ): Promise<string | null> {
    const [row] = (await this.dataSource.query(
      `SELECT display_name FROM chatbot_contacts WHERE id = $1 AND chatbot_id = $2`,
      [contactId, chatbotId],
    )) as { display_name: string | null }[];
    return row?.display_name?.trim().slice(0, MAX_NAME_CHARS) || null;
  }

  private async activeLines(
    chatbotId: string,
    contactId: string,
    manager: EntityManager = this.dataSource.manager,
  ): Promise<RenderableLine[]> {
    const rows = (await manager.query(
      `SELECT id, section, text, said_at FROM memory_entries
        WHERE chatbot_id = $1 AND contact_id = $2 AND status = 'active'
          AND (expires_at IS NULL OR expires_at > now())
        ORDER BY said_at DESC`,
      [chatbotId, contactId],
    )) as {
      id: string;
      section: MemorySection;
      text: string;
      said_at: Date;
    }[];
    return rows.map((r) => ({
      id: r.id,
      section: r.section,
      text: r.text,
      saidAt: new Date(r.said_at),
    }));
  }

  // ──────────────────────────────────────────────────── after the reply

  /**
   * The person's name, saved before the reply goes out (TF1 round 2, Saathi B-2), so the reply
   * that learns it can say so once. From a name they stated outright ("my name is Asha", "mera
   * naam Asha hai"), else from the run's own `remember` name op when the name is in this message
   * ("Hi, I'm Asha"). Only when they have no name yet, or (RX1 K2) when they state a new one
   * outright over a name given earlier in a chat; after "forget my name", only a name they give
   * again in this message. Returns the name saved, or null. Never throws.
   */
  async nameNow(input: {
    chatbot: Pick<Chatbot, 'id' | 'settings' | 'safetyPack'>;
    contactId: string | null | undefined;
    pending?: PendingMemory;
    text: string;
  }): Promise<string | null> {
    const { chatbot, contactId, text } = input;
    if (!contactId || !UUID.test(contactId)) return null;
    const stated = nameFromIntro(text);
    // FIX-14DEC (P18): "it's Ananya, not Anaya" replaces Anaya, and only Anaya.
    const corrected = stated === null ? nameCorrection(text) : null;
    const fromRun = clean(
      input.pending?.writes.find((w) => w.op === 'name')?.text ?? '',
    );
    const candidate = stated ?? corrected?.name ?? (fromRun || null);
    if (!candidate || candidate.length > MAX_NAME_CHARS) return null;
    if (
      matchesNeverStore(
        candidate,
        chatbot.safetyPack,
        memorySettingsOf(chatbot).neverStore,
      )
    ) {
      return null;
    }
    const saidNow =
      stated !== null || text.toLowerCase().includes(candidate.toLowerCase());
    if (!saidNow) return null;
    try {
      const rows = (await this.dataSource.query(
        `WITH named AS (
           UPDATE chatbot_contacts
              SET display_name = $3, display_name_source = 'chat',
                  name_forgotten_at = NULL, "updatedAt" = now()
            WHERE id = $1 AND chatbot_id = $2
              AND CASE
                    -- FIX-14DEC (P18): a correction only ever replaces the name it corrects.
                    WHEN $5::text IS NOT NULL
                      THEN lower(btrim(display_name)) = lower($5)
                    ELSE (display_name IS NULL OR btrim(display_name) = ''
                          OR display_name_source = 'whatsapp_profile'
                          OR ($4::boolean AND display_name_source = 'chat'
                              AND display_name IS DISTINCT FROM $3
                              -- SV3-21 (E-31): someone with an entry keeps their name; a
                              -- different name in the same chat may be another person.
                              AND NOT EXISTS (SELECT 1 FROM collection_records r
                                               WHERE r.contact_id = $1
                                                 AND r.deleted_at IS NULL)))
                  END
           RETURNING id)
         SELECT id FROM named`,
        // RX1 K2: a name stated outright now ("मेरा नाम रमेश है") replaces one given earlier in a
        // chat; the run's own guess never does.
        [
          contactId,
          chatbot.id,
          candidate,
          stated !== null,
          stated === null && corrected ? corrected.was : null,
        ],
      )) as { id: string }[];
      return rows.length ? candidate : null;
    } catch (error) {
      this.logger.warn(
        `Name not saved for chatbot ${chatbot.id}: ${error instanceof Error ? error.message : 'unknown error'}`,
      );
      return null;
    }
  }

  /** "Forget my name" (TF1 round 2, Saathi B-2): the name goes, and nothing fills it back. */
  async forgetName(chatbotId: string, contactId: string): Promise<boolean> {
    const rows = (await this.dataSource.query(
      `WITH forgot AS (
         UPDATE chatbot_contacts
            SET display_name = NULL, name_forgotten_at = now(), "updatedAt" = now()
          WHERE id = $1 AND chatbot_id = $2
         RETURNING id)
       SELECT id FROM forgot`,
      [contactId, chatbotId],
    )) as { id: string }[];
    return rows.length > 0;
  }

  /**
   * After the reply has been sent: apply what the run asked to remember. Decided from what was
   * delivered (the stored reply for this run, its handled-by and runtime), never from the agent's
   * decision: the crisis check runs alongside the agent, and when its reply wins the agent's
   * decision can still say "answer". Never throws, and the person never waits for it.
   */
  async afterTurn(input: {
    chatbot: Pick<Chatbot, 'id' | 'settings' | 'safetyPack'>;
    conversationId: string;
    runId: string | undefined;
    pending: PendingMemory | undefined;
    repliedAt?: number;
  }): Promise<MemoryApplied | null> {
    // CR1: the memory check's model call is this run's, on this assistant and chat.
    return usageContext.with(
      {
        runId: input.runId,
        chatbotId: input.chatbot.id,
        conversationId: input.conversationId,
        channel: usageContext.current()?.channel ?? UsageChannel.OTHER,
        runKind: UsageKind.CUSTOMER_REPLY,
      },
      () => this.afterTurnInContext(input),
    );
  }

  private async afterTurnInContext(input: {
    chatbot: Pick<Chatbot, 'id' | 'settings' | 'safetyPack'>;
    conversationId: string;
    runId: string | undefined;
    pending: PendingMemory | undefined;
    repliedAt?: number;
  }): Promise<MemoryApplied | null> {
    const { chatbot, conversationId, runId } = input;
    let pending = input.pending;
    if (!runId) return null;
    if (isPreviewConversation(conversationId) || !UUID.test(conversationId)) {
      return null;
    }
    // Q4 G6 (Round 7 M1: the name and business from a callback forgotten in the next chat): a turn
    // that ends in a consent question or a write rarely reaches `remember`, so what a saved entry
    // says about the person is added from the run's own writes.
    const fromWrites = await this.fromListWrites(chatbot.id, runId);
    if (fromWrites.length) {
      pending = {
        writes: [...(pending?.writes ?? []), ...fromWrites],
        refs: pending?.refs ?? {},
      };
    }
    if (!pending?.writes.length) return null;
    try {
      const sent = await this.deliveredReply(chatbot.id, conversationId, runId);
      if (!sent) return null;
      const applied = await this.apply(chatbot, {
        contactId: sent.contactId,
        conversationId,
        sourceMessageId: sent.sourceMessageId,
        runId,
        writes: pending.writes,
        refs: pending.refs,
      });
      const ms = input.repliedAt ? Date.now() - input.repliedAt : null;
      this.logger.info(
        `Memory for chatbot ${chatbot.id}: ${applied.added} added, ${applied.renewed} renewed, ` +
          `${applied.replaced} replaced, ${applied.done} done, ${applied.forgotten} forgotten, ` +
          `${applied.refused} refused, ${applied.dropped} dropped by the check` +
          (applied.named ? ', name set' : '') +
          (applied.held ? `, ${applied.held} waiting for consent` : '') +
          (ms !== null ? ` (${ms} ms after the reply)` : ''),
      );
      return applied;
    } catch (error) {
      this.logger.warn(
        `Memory not applied for chatbot ${chatbot.id}: ${
          error instanceof Error ? error.message : 'unknown error'
        }`,
      );
      return null;
    }
  }

  /**
   * What this run's saved entries say about the person (Q4 G6): the name they gave, and what they
   * asked for, as an open item. Nothing when the run saved nothing.
   */
  private async fromListWrites(
    chatbotId: string,
    runId: string,
  ): Promise<AgentMemoryWrite[]> {
    try {
      // RX1 K1: `person_column` marks a list whose own detail is called person_name (a referral's
      // person): that is someone else, never the person chatting.
      const rows = (await this.dataSource.query(
        `SELECT tr.input, tr.result,
                EXISTS (
                  SELECT 1 FROM collections c
                    JOIN collection_fields f ON f.collection_id = c.id
                   WHERE c.chatbot_id = tr.chatbot_id AND c.deleted_at IS NULL
                     AND 'create_' || c.key = tr.tool AND f.key = 'person_name'
                ) AS person_column
           FROM tool_runs tr
          WHERE tr.chatbot_id = $1 AND tr.run_id = $2 AND tr.status = 'ok' AND tr.tool ~ '^create_'
          ORDER BY tr.step`,
        [chatbotId, runId],
      )) as {
        input: Record<string, unknown> | null;
        result: { passages?: { title?: string }[] } | null;
        person_column: boolean;
      }[];
      const writes: AgentMemoryWrite[] = [];
      for (const row of rows) {
        const name = String(row.input?.person_name ?? '').trim();
        if (
          name &&
          !row.person_column &&
          !namesSomeoneElse(row.input ?? {}, name) &&
          !/^(try it|test visitor|a contact)$/i.test(name)
        ) {
          writes.push({ op: 'name', text: name.slice(0, 80) });
        }
        const title = String(row.result?.passages?.[0]?.title ?? '').trim();
        if (title) {
          writes.push({
            op: 'add',
            section: 'open_items',
            text: `Asked for: ${title}`.slice(0, 200),
          });
        }
      }
      return writes;
    } catch {
      return [];
    }
  }

  /**
   * The reply that went out for this run, if it was the agent's own: its contact, and the person
   * message it answered (which must be this contact's, in this chat).
   */
  private async deliveredReply(
    chatbotId: string,
    conversationId: string,
    runId: string,
  ): Promise<{ contactId: string; sourceMessageId: string } | null> {
    const [reply] = (await this.dataSource.query(
      `SELECT m.handled_by, m.agent_runtime, m.in_reply_to_id, m."createdAt", c.contact_id
         FROM chatbot_messages m
         JOIN chatbot_conversations c ON c.id = m.conversation_id
        WHERE m.conversation_id = $1 AND m.agent_run_id = $2 AND m.role = 'assistant'
          AND c.chatbot_id = $3 AND m.status <> 'failed'
        ORDER BY m."createdAt" DESC
        LIMIT 1`,
      [conversationId, runId, chatbotId],
    )) as {
      handled_by: string | null;
      agent_runtime: string | null;
      in_reply_to_id: string | null;
      createdAt: Date;
      contact_id: string;
    }[];
    if (
      !reply ||
      reply.agent_runtime !== AgentRuntimeUsed.V2 ||
      !REMEMBERING_REPLIES.has(reply.handled_by ?? '')
    ) {
      return null;
    }
    const [source] = (await this.dataSource.query(
      reply.in_reply_to_id
        ? `SELECT id FROM chatbot_messages
            WHERE id = $1 AND conversation_id = $2 AND role = 'user'`
        : `SELECT id FROM chatbot_messages
            WHERE conversation_id = $2 AND role = 'user' AND "createdAt" <= $1
            ORDER BY "createdAt" DESC LIMIT 1`,
      [reply.in_reply_to_id ?? reply.createdAt, conversationId],
    )) as { id: string }[];
    return source
      ? { contactId: reply.contact_id, sourceMessageId: source.id }
      : null;
  }

  /**
   * Check and store a run's writes for one contact, in one transaction. Exposed for tests; callers
   * go through `afterTurn`, which has already checked that the reply was the agent's own.
   */
  async apply(
    chatbot: Pick<Chatbot, 'id' | 'settings' | 'safetyPack'>,
    run: {
      contactId: string;
      conversationId: string;
      sourceMessageId: string;
      runId: string;
      writes: AgentMemoryWrite[];
      refs: Record<string, string>;
    },
  ): Promise<MemoryApplied> {
    const settings = memorySettingsOf(chatbot);
    const out: MemoryApplied = {
      added: 0,
      renewed: 0,
      replaced: 0,
      done: 0,
      forgotten: 0,
      named: false,
      refused: 0,
      dropped: 0,
    };
    // The source must be this contact's, in this chat, on this bot.
    const [owned] = (await this.dataSource.query(
      `SELECT 1 FROM chatbot_messages m
         JOIN chatbot_conversations c ON c.id = m.conversation_id
        WHERE m.id = $1 AND m.conversation_id = $2 AND m.role = 'user'
          AND c.contact_id = $3 AND c.chatbot_id = $4`,
      [run.sourceMessageId, run.conversationId, run.contactId, chatbot.id],
    )) as unknown[];
    if (!owned) {
      out.refused = run.writes.length;
      return out;
    }

    const refuse = (text: string) =>
      matchesNeverStore(text, chatbot.safetyPack, settings.neverStore);
    // Stage 5 (D7): no memory line without this person's yes. Their name is contact data, not
    // memory, and is unaffected; done/forget only ever remove.
    const consented = this.consent
      ? await this.consent
          .isGranted(chatbot.id, run.contactId)
          .catch(() => false)
      : true;
    // FIX-14DEC (P1): asked or not yet asked, the lines wait for the answer; never after a no.
    const mayHold =
      !consented && this.redis && this.consent?.stateFor
        ? await this.consent
            .stateFor(chatbot.id, run.contactId)
            .then((v) => v.state !== 'declined')
            .catch(() => false)
        : false;
    const held: AgentMemoryWrite[] = [];
    // Code checks first; then, on a health pack, the model check over every line to be written.
    const checked: AgentMemoryWrite[] = [];
    for (const write of run.writes) {
      const text = clean(write.text);
      if (write.op === 'name') {
        if (!text || text.length > MAX_NAME_CHARS || refuse(text)) {
          out.refused++;
          continue;
        }
        checked.push({ op: 'name', text });
        continue;
      }
      if (!settings.on) {
        out.refused++;
        continue;
      }
      if (write.op === 'add' || write.op === 'replace') {
        if (mayHold && text && text.length <= MAX_LINE_CHARS && !refuse(text)) {
          held.push({ ...write, text });
          continue;
        }
        if (
          !consented ||
          !text ||
          text.length > MAX_LINE_CHARS ||
          refuse(text) ||
          (write.op === 'add' && !SECTIONS.has(write.section ?? '')) ||
          (write.op === 'replace' && !run.refs[write.id ?? ''])
        ) {
          out.refused++;
          continue;
        }
        checked.push({ ...write, text });
        continue;
      }
      if (
        (write.op === 'done' || write.op === 'forget') &&
        run.refs[write.id ?? '']
      ) {
        checked.push(write);
        continue;
      }
      out.refused++;
    }
    if (held.length && this.redis) {
      out.held = held.length;
      await this.redis
        .set(
          this.heldKey(chatbot.id, run.contactId),
          JSON.stringify({
            conversationId: run.conversationId,
            sourceMessageId: run.sourceMessageId,
            runId: run.runId,
            writes: held,
            refs: run.refs,
          }),
          HELD_TTL_S,
        )
        .catch(() => undefined);
    }
    const lines = checked.filter((w) => w.op === 'add' || w.op === 'replace');
    let keep = lines.map(() => true);
    if (lines.length && isHealthPack(chatbot.safetyPack)) {
      // Stage 6: with the budget empty the check is not run, and (failing closed) nothing is kept.
      keep =
        this.ledger && !(await this.ledger.budgetHasRoom(chatbot.id))
          ? lines.map(() => false)
          : await this.healthCheck(
              lines.map((w) => w.text!),
              neverStoreList(chatbot.safetyPack, settings.neverStore),
            );
    }
    const allowed = checked.filter((w) => {
      const i = lines.indexOf(w);
      if (i < 0 || keep[i]) return true;
      out.dropped++;
      return false;
    });
    if (!allowed.length) return out;

    // Stage 5 (D11): the chatbot's own retention days, not the platform's.
    const retentionDays = safetySettingsOf(
      chatbot.settings as never,
    ).retentionDays;
    const now = new Date();
    await this.dataSource.transaction(async (m) => {
      // One writer per person at a time, so the limit and renewals can't race.
      const [contact] = (await m.query(
        `SELECT id, display_name, display_name_source, name_forgotten_at FROM chatbot_contacts
          WHERE id = $1 AND chatbot_id = $2 FOR UPDATE`,
        [run.contactId, chatbot.id],
      )) as {
        id: string;
        display_name: string | null;
        display_name_source?: string | null;
        name_forgotten_at: Date | null;
      }[];
      if (!contact) return;
      for (const write of allowed) {
        if (write.op === 'name') {
          // TF1 round 2: a name they asked to forget is only given back by them (`nameNow`).
          // WA-A §0b: a WhatsApp profile name is only a stand-in; the name they give replaces it.
          const profileOnly =
            contact.display_name_source === 'whatsapp_profile';
          if (
            (contact.display_name?.trim() && !profileOnly) ||
            contact.name_forgotten_at
          ) {
            continue;
          }
          await m.query(
            `UPDATE chatbot_contacts
                SET display_name = $3, display_name_source = 'chat', "updatedAt" = now()
              WHERE id = $1 AND chatbot_id = $2
                AND (display_name IS NULL OR btrim(display_name) = ''
                     OR display_name_source = 'whatsapp_profile')`,
            [run.contactId, chatbot.id, write.text],
          );
          out.named = true;
          continue;
        }
        const lineId =
          write.op === 'add' ? undefined : run.refs[write.id ?? ''];
        // A line it changes must be this person's, on this bot, and still there.
        const target = lineId
          ? (
              (await m.query(
                `SELECT id, section FROM memory_entries
                  WHERE id = $1 AND chatbot_id = $2 AND contact_id = $3 AND status = 'active'`,
                [lineId, chatbot.id, run.contactId],
              )) as { id: string; section: MemorySection }[]
            )[0]
          : undefined;
        if (write.op !== 'add' && !target) {
          out.refused++;
          continue;
        }
        if (write.op === 'forget') {
          await m.query(`DELETE FROM memory_entries WHERE id = $1`, [
            target!.id,
          ]);
          out.forgotten++;
          continue;
        }
        if (write.op === 'done') {
          await m.query(
            `UPDATE memory_entries SET status = 'done', run_id = $2, "updatedAt" = now()
              WHERE id = $1`,
            [target!.id, run.runId],
          );
          out.done++;
          continue;
        }
        const section =
          write.op === 'replace'
            ? SECTIONS.has(write.section ?? '')
              ? (write.section as MemorySection)
              : target!.section
            : (write.section as MemorySection);
        const expires = expiryFor(section, now, retentionDays);
        if (write.op === 'replace') {
          await m.query(
            `UPDATE memory_entries
                SET text = $2, section = $3, source_message_id = $4, source_kind = 'person',
                    run_id = $5, said_at = $6, expires_at = $7, "updatedAt" = now()
              WHERE id = $1`,
            [
              target!.id,
              write.text,
              section,
              run.sourceMessageId,
              run.runId,
              now,
              expires,
            ],
          );
          out.replaced++;
          continue;
        }
        // Saying it again renews the line rather than adding a second.
        const existing = (
          (await m.query(
            `SELECT id, text FROM memory_entries
              WHERE chatbot_id = $1 AND contact_id = $2 AND section = $3 AND status = 'active'`,
            [chatbot.id, run.contactId, section],
          )) as { id: string; text: string }[]
        ).find((row) => sameText(row.text) === sameText(write.text!));
        if (existing) {
          await m.query(
            `UPDATE memory_entries
                SET source_message_id = $2, run_id = $3, said_at = $4, expires_at = $5,
                    "updatedAt" = now()
              WHERE id = $1`,
            [existing.id, run.sourceMessageId, run.runId, now, expires],
          );
          out.renewed++;
          continue;
        }
        if (!(await this.makeRoom(m, chatbot.id, run.contactId))) {
          out.refused++;
          continue;
        }
        await m.query(
          `INSERT INTO memory_entries
             (chatbot_id, contact_id, section, text, source_message_id, source_kind, run_id,
              status, said_at, expires_at)
           VALUES ($1, $2, $3, $4, $5, 'person', $6, 'active', $7, $8)`,
          [
            chatbot.id,
            run.contactId,
            section,
            write.text,
            run.sourceMessageId,
            run.runId,
            now,
            expires,
          ],
        );
        out.added++;
      }
    });
    return out;
  }

  /** Room for one more line: past 40 active, the oldest context line goes. False: no room. */
  private async makeRoom(
    m: EntityManager,
    chatbotId: string,
    contactId: string,
  ): Promise<boolean> {
    const [{ n }] = (await m.query(
      `SELECT count(*)::int AS n FROM memory_entries
        WHERE chatbot_id = $1 AND contact_id = $2 AND status = 'active'`,
      [chatbotId, contactId],
    )) as { n: number }[];
    if (n < MAX_ACTIVE_LINES) return true;
    const dropped = returned(
      await m.query(
        `DELETE FROM memory_entries WHERE id IN (
         SELECT id FROM memory_entries
          WHERE chatbot_id = $1 AND contact_id = $2 AND status = 'active' AND section = 'context'
          ORDER BY said_at ASC
          LIMIT $3)
       RETURNING id`,
        [chatbotId, contactId, n - MAX_ACTIVE_LINES + 1],
      ),
    );
    return n - dropped.length < MAX_ACTIVE_LINES;
  }

  /** The health pack's model check: one verdict per line. Fails closed: any failure keeps none. */
  private async healthCheck(
    lines: string[],
    neverStore: string[],
  ): Promise<boolean[]> {
    try {
      const prompts = await this.ai
        .getPromptOverrides(['ally_ai_memory_check'])
        .catch(() => undefined);
      const verdict = await this.ai.checkMemoryLines({
        lines,
        never_store: neverStore,
        ...(prompts ? { prompts: prompts as Record<string, unknown> } : {}),
      });
      if (
        !verdict ||
        verdict.failed ||
        !Array.isArray(verdict.keep) ||
        verdict.keep.length !== lines.length
      ) {
        return lines.map(() => false);
      }
      return verdict.keep.map((k) => k === true);
    } catch {
      return lines.map(() => false);
    }
  }

  // ─────────────────────────────────────────────────────── the Inbox

  /** What the assistant remembers about one person, for the Inbox, by section, newest first. */
  async forInbox(
    chatbot: Pick<Chatbot, 'id' | 'settings' | 'safetyPack'>,
    contactId: string,
    conversationId?: string,
  ): Promise<InboxMemory> {
    const rows = (await this.dataSource.query(
      `SELECT e.id, e.section, e.text, e.said_at, e.expires_at, e.source_kind,
              e.source_message_id, m.conversation_id AS source_conversation_id
         FROM memory_entries e
         LEFT JOIN chatbot_messages m ON m.id = e.source_message_id
        WHERE e.chatbot_id = $1 AND e.contact_id = $2 AND e.status = 'active'
          AND (e.expires_at IS NULL OR e.expires_at > now())
        ORDER BY e.said_at DESC`,
      [chatbot.id, contactId],
    )) as {
      id: string;
      section: MemorySection;
      text: string;
      said_at: Date;
      expires_at: Date | null;
      source_kind: MemorySourceKind;
      source_message_id: string | null;
      source_conversation_id: string | null;
    }[];
    const settings = memorySettingsOf(chatbot);
    // This chat's pre-chat answers and summary: what the assistant also reads in it.
    const chat =
      conversationId && UUID.test(conversationId)
        ? await this.chatOf(chatbot.id, conversationId)
        : null;
    const stored = await this.nameOf(chatbot.id, contactId);
    return {
      on: settings.on,
      name: stored ?? intakeName(chat?.intake),
      beforeChat: beforeChat(chat?.intake),
      summary: chat?.summary ?? null,
      chatEndNote: chat?.note ?? null,
      neverStore: neverStoreList(chatbot.safetyPack, settings.neverStore),
      lines: rows.map((r) => ({
        id: r.id,
        section: r.section,
        text: r.text,
        saidAt: new Date(r.said_at).toISOString(),
        expiresAt: r.expires_at ? new Date(r.expires_at).toISOString() : null,
        sourceKind: r.source_kind,
        sourceMessageId: r.source_message_id,
        sourceConversationId: r.source_conversation_id,
      })),
    };
  }

  /** Forget one line (an editor, in the Inbox): deleted now. False: not this bot's, or gone. */
  async forget(chatbotId: string, entryId: string): Promise<boolean> {
    if (!UUID.test(entryId)) return false;
    const rows = returned(
      await this.dataSource.query(
        `DELETE FROM memory_entries WHERE id = $1 AND chatbot_id = $2 RETURNING id`,
        [entryId, chatbotId],
      ),
    );
    return rows.length > 0;
  }

  /**
   * An editor's change to a line's text. It becomes the owner's line; it keeps its date and expiry,
   * and still can't hold anything on the never-store list.
   */
  async edit(
    chatbot: Pick<Chatbot, 'id' | 'settings' | 'safetyPack'>,
    entryId: string,
    text: unknown,
  ): Promise<
    | { ok: true; line: { id: string; text: string } }
    | { ok: false; reason: 'not_found' | 'invalid' | 'never_store' }
  > {
    const value = clean(text);
    if (!value || value.length > MAX_LINE_CHARS) {
      return { ok: false, reason: 'invalid' };
    }
    if (
      matchesNeverStore(
        value,
        chatbot.safetyPack,
        memorySettingsOf(chatbot).neverStore,
      )
    ) {
      return { ok: false, reason: 'never_store' };
    }
    if (!UUID.test(entryId)) return { ok: false, reason: 'not_found' };
    const [line] = returned<{ id: string; text: string }>(
      await this.dataSource.query(
        `UPDATE memory_entries SET text = $3, source_kind = 'owner', "updatedAt" = now()
          WHERE id = $1 AND chatbot_id = $2 AND status = 'active'
          RETURNING id, text`,
        [entryId, chatbot.id, value],
      ),
    );
    return line ? { ok: true, line } : { ok: false, reason: 'not_found' };
  }

  /**
   * Forget this person: their name, every line about them, what is held for their yes, and the
   * summaries of their chats. Their messages stay (erasure is a separate step).
   *
   * FX20 J (T20-18, TR-25): the name too, and whether memory is on or off. The Inbox's dialog says
   * "Forget everything about {name}", but the name stayed and the answer was `{"forgotten":0}` on a
   * bot with memory off. The name goes as "forget my name" takes it (`forgetName`): nothing fills
   * it back until they give it again.
   */
  async forgetPerson(
    chatbotId: string,
    contactId: string,
  ): Promise<{ lines: number; name: boolean; summaries: number }> {
    await this.redis?.del(this.heldKey(chatbotId, contactId)).catch(() => 0);
    const [named] = (await this.dataSource.query(
      `SELECT 1 FROM chatbot_contacts
        WHERE id = $1 AND chatbot_id = $2
          AND display_name IS NOT NULL AND btrim(display_name) <> ''`,
      [contactId, chatbotId],
    )) as unknown[];
    await this.forgetName(chatbotId, contactId);
    const rows = returned(
      await this.dataSource.query(
        `DELETE FROM memory_entries WHERE chatbot_id = $1 AND contact_id = $2 RETURNING id`,
        [chatbotId, contactId],
      ),
    );
    const summaries = returned(
      await this.dataSource.query(
        `UPDATE chatbot_conversations
            SET summary = NULL, metadata = metadata - 'summaryUpto', "updatedAt" = now()
          WHERE chatbot_id = $1 AND contact_id = $2
            AND (summary IS NOT NULL OR metadata ? 'summaryUpto')
          RETURNING id`,
        [chatbotId, contactId],
      ),
    );
    return {
      lines: rows.length,
      name: Boolean(named),
      summaries: summaries.length,
    };
  }

  /** Give a contact a name, only if it has none (chunk 8a: the name given before the chat). */
  async nameIfUnnamed(
    chatbotId: string,
    contactId: string,
    name: string,
  ): Promise<void> {
    const clean = name.replace(/\s+/g, ' ').trim().slice(0, MAX_NAME_CHARS);
    if (!clean) return;
    await this.dataSource.query(
      `UPDATE chatbot_contacts SET display_name = $3, "updatedAt" = now()
        WHERE id = $1 AND chatbot_id = $2
          AND (display_name IS NULL OR btrim(display_name) = '')`,
      [contactId, chatbotId, clean],
    );
  }

  /** Whether a contact is this bot's. */
  async contactOf(chatbotId: string, contactId: string): Promise<boolean> {
    if (!UUID.test(contactId)) return false;
    const [row] = (await this.dataSource.query(
      `SELECT 1 FROM chatbot_contacts WHERE id = $1 AND chatbot_id = $2`,
      [contactId, chatbotId],
    )) as unknown[];
    return Boolean(row);
  }
}

/**
 * RX1 K1: an entry's details that name someone other than the person chatting: who a booking is
 * for, a child, a patient, a referred person. A waitlist for "my daughter Meera" had the model put
 * Meera in person_name too, and the visitor was saved as Meera.
 */
const SOMEONE_ELSE_KEY =
  /^for_person$|booked_?for|(^|_)(child|son|daughter|kid|baby|patient|student|ward|dependent|referred|beneficiary|attendee|guest)/i;

/** Whether the entry gives `name` to someone other than the person chatting. */
export function namesSomeoneElse(
  input: Record<string, unknown>,
  name: string,
): boolean {
  const same = name.trim().toLowerCase();
  return Object.entries(input).some(
    ([key, value]) =>
      key !== 'person_name' &&
      SOMEONE_ELSE_KEY.test(key) &&
      typeof value === 'string' &&
      value.trim().toLowerCase() === same,
  );
}
