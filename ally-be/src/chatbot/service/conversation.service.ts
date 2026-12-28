import { Injectable, Optional } from '@nestjs/common';
import { STATE_EXPIRES_MS, type RiskState } from '../safety/risk/risk-policy';
import { RedisService } from '../../redis/service/redis.service';
import { maskIdentityNumbers } from '../privacy/identity-mask';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import { DataSource, EntityManager, In, Repository } from 'typeorm';
import { ChatbotContactIdentity } from '../entity/chatbot-contact-identity.entity';
import { ChatbotContact } from '../entity/chatbot-contact.entity';
import { ChatbotConversation } from '../entity/chatbot-conversation.entity';
import { ChatbotMessage } from '../entity/chatbot-message.entity';
import { MAX_HISTORY_MESSAGES } from '../engine/knowledge-request';
import {
  ConversationChannel,
  ConversationMessageRole,
  ConversationStatus,
} from '../enum/conversation.enum';

/** The scope a contact belongs to: one bot. */
export interface ContactScope {
  chatbotId: string;
}

/** A message to store. The id and `createdAt` are passed when copying from another store. */
export type AppendMessageInput = Pick<
  ChatbotMessage,
  'channel' | 'direction' | 'role' | 'text' | 'status'
> &
  Partial<
    Pick<
      ChatbotMessage,
      | 'id'
      | 'createdAt'
      | 'attachments'
      | 'handledBy'
      | 'citations'
      | 'retrievalMeta'
      | 'agentRunId'
      | 'agentRuntime'
      | 'providerMessageId'
      | 'language'
      | 'templateId'
      | 'latencyMs'
      | 'errorMessage'
      | 'inReplyToId'
      | 'sentByUserId'
    >
  >;

/** What can change on a stored message: its delivery, and blanking. */
export type MessagePatch = Partial<
  Pick<
    ChatbotMessage,
    | 'status'
    | 'providerMessageId'
    | 'handledBy'
    | 'errorMessage'
    | 'text'
    | 'citations'
    | 'retrievalMeta'
  >
>;

/** Rows blanked per pass by `blankBefore`, as in the WhatsApp retention sweep. */
const BLANK_BATCH_SIZE = 500;

/** FX21 TA-7: set on a flagged thread the visitor left with "New chat" (see `leaveForNewChat`). */
export const VISITOR_LEFT_AT = 'visitorLeftAt';
/** SQL: the thread waits for a person, or a person holds it. */
const FLAGGED_FOR_PERSON =
  '(needs_person_since IS NOT NULL OR handled_by_user_id IS NOT NULL)';

/**
 * The one way to read and write conversations on any channel (Agents v2, chunk 12).
 *
 * Contacts are scoped per bot and recognised through `chatbot_contact_identities`; threads follow
 * WhatsApp's rules (one bot, one contact, one channel, open while messages keep arriving within the
 * idle window); messages are deduped on (channel, provider id). WhatsApp writes here through
 * WaSharedStoreWriter while `wa_*` stays its source of truth; the bot page (12b) writes here only.
 */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const riskStateKey = (conversationId: string) => `rx1:risk:${conversationId}`;

@Injectable()
export class ConversationService {
  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    @InjectRepository(ChatbotConversation)
    private readonly conversationRepository: Repository<ChatbotConversation>,
    @InjectRepository(ChatbotMessage)
    private readonly messageRepository: Repository<ChatbotMessage>,
    @Optional() private readonly redis?: RedisService,
  ) {}

  /**
   * The contact this identity belongs to, created with the identity when it is new.
   *
   * `preferredIds` are tried in order for a new contact, and the first one no contact holds yet is
   * used — how a copy from WhatsApp keeps the `wa_contacts.id` (see `contactIdFor`). Two writers
   * racing to create the same identity both end up with the winner's contact.
   */
  async resolveContact(
    scope: ContactScope,
    channel: ConversationChannel,
    externalId: string,
    options: {
      verified?: boolean;
      verifiedAt?: Date | null;
      displayName?: string | null;
      preferredIds?: string[];
    } = {},
  ): Promise<ChatbotContact> {
    const existing = await this.contactFor(
      this.dataSource.manager,
      scope,
      channel,
      externalId,
    );
    if (existing) return existing;

    try {
      return await this.dataSource.transaction(async (manager) => {
        const id = await this.freeContactId(manager, options.preferredIds);
        const contact = await manager.save(
          manager.create(ChatbotContact, {
            ...(id ? { id } : {}),
            chatbotId: scope.chatbotId,
            displayName: options.displayName ?? null,
          }),
        );
        await manager.insert(ChatbotContactIdentity, {
          contactId: contact.id,
          chatbotId: scope.chatbotId,
          channel,
          externalId,
          verified: options.verified ?? false,
          verifiedAt: options.verified
            ? (options.verifiedAt ?? new Date())
            : null,
        });
        return contact;
      });
    } catch (error) {
      // The identity's unique index: someone else created it between the read and the insert,
      // and this transaction (contact included) rolled back. Theirs is the contact.
      const winner = await this.contactFor(
        this.dataSource.manager,
        scope,
        channel,
        externalId,
      );
      if (winner) return winner;
      throw error;
    }
  }

  /**
   * The open thread between this contact and bot on this channel, or a new one.
   *
   * WhatsApp's rules, generalised: a thread belongs to the bot that started it, and stays open while
   * the next message arrives within `idleWindowMinutes` of the last; reusing it moves
   * `last_message_at` to now. Replies do not move it — as on WhatsApp, the window runs from the
   * person's last message.
   *
   * With `id`, the caller has already decided the thread (WhatsApp, whose `wa_conversations` row is
   * the source of truth): that row is created or brought up to date instead.
   */
  async openConversation(
    chatbotId: string,
    contactId: string,
    channel: ConversationChannel,
    options: {
      /** Required unless `id` is given. */
      idleWindowMinutes?: number;
      connectorId?: string | null;
      now?: Date;
      id?: string;
      startedAt?: Date;
    },
  ): Promise<ChatbotConversation> {
    const now = options.now ?? new Date();
    if (options.id) {
      return this.upsertConversation({
        id: options.id,
        chatbotId,
        contactId,
        channel,
        connectorId: options.connectorId ?? null,
        startedAt: options.startedAt ?? now,
        lastMessageAt: now,
      });
    }

    if (options.idleWindowMinutes === undefined) {
      throw new Error('openConversation needs an idle window or an id');
    }
    const cutoff = new Date(now.getTime() - options.idleWindowMinutes * 60_000);
    const open = await this.conversationRepository
      .createQueryBuilder('c')
      .where('c.contactId = :contactId', { contactId })
      .andWhere('c.chatbotId = :chatbotId', { chatbotId })
      .andWhere('c.channel = :channel', { channel })
      // Only the bot page closes a thread ("New chat"); WhatsApp threads are always open.
      .andWhere('c.status = :open', { open: ConversationStatus.OPEN })
      // FX21 TA-7: a flagged chat the visitor left with "New chat" stays open for the team, but
      // the visitor's next message starts a new one.
      .andWhere(`(c.metadata->>'${VISITOR_LEFT_AT}') IS NULL`)
      .andWhere('c.lastMessageAt >= :cutoff', { cutoff })
      .orderBy('c.lastMessageAt', 'DESC')
      .getOne();

    if (open) {
      await this.conversationRepository.update(
        { id: open.id },
        { lastMessageAt: now },
      );
      return { ...open, lastMessageAt: now };
    }

    return this.conversationRepository.save(
      this.conversationRepository.create({
        chatbotId,
        contactId,
        channel,
        connectorId: options.connectorId ?? null,
        startedAt: now,
        lastMessageAt: now,
      }),
    );
  }

  /**
   * The thread a contact would continue right now, without touching it: open, on this channel, and
   * within the idle window. What the bot page shows when a visitor reloads.
   */
  async currentConversation(
    chatbotId: string,
    contactId: string,
    channel: ConversationChannel,
    idleWindowMinutes: number,
    now = new Date(),
  ): Promise<ChatbotConversation | null> {
    const cutoff = new Date(now.getTime() - idleWindowMinutes * 60_000);
    return this.conversationRepository
      .createQueryBuilder('c')
      .where('c.contactId = :contactId', { contactId })
      .andWhere('c.chatbotId = :chatbotId', { chatbotId })
      .andWhere('c.channel = :channel', { channel })
      .andWhere('c.status = :open', { open: ConversationStatus.OPEN })
      .andWhere(`(c.metadata->>'${VISITOR_LEFT_AT}') IS NULL`)
      .andWhere('c.lastMessageAt >= :cutoff', { cutoff })
      .orderBy('c.lastMessageAt', 'DESC')
      .getOne();
  }

  /**
   * FX21 TA-7: the visitor's "New chat". A chat that waits for a person or that a person holds
   * (a crisis among them) stays open until a team member hands it back; it is only set aside for
   * the visitor (`metadata.visitorLeftAt`), so their next message starts a new thread. Any other
   * thread is closed, as before. One statement, so a flag raised meanwhile is never lost. The
   * crisis record (reason, holder, risk state, alert time) is left exactly as it is.
   */
  async leaveForNewChat(id: string): Promise<'closed' | 'set_aside'> {
    const rows = (await this.dataSource.query(
      `UPDATE chatbot_conversations
          SET status = CASE WHEN ${FLAGGED_FOR_PERSON} THEN status ELSE $2 END,
              metadata = CASE WHEN ${FLAGGED_FOR_PERSON}
                              THEN metadata || jsonb_build_object('${VISITOR_LEFT_AT}', now())
                              ELSE metadata END,
              "updatedAt" = now()
        WHERE id = $1
        RETURNING status`,
      [id, ConversationStatus.CLOSED],
    )) as unknown;
    // `UPDATE … RETURNING` answers [rows, count] through TypeORM's postgres driver.
    const list = (
      Array.isArray(rows) && Array.isArray(rows[0]) ? rows[0] : rows
    ) as { status?: string }[];
    return list?.[0]?.status === ConversationStatus.CLOSED
      ? 'closed'
      : 'set_aside';
  }

  /** Close a thread, so the contact's next message starts a new one (the bot page's "New chat"). */
  async closeConversation(id: string): Promise<void> {
    await this.conversationRepository.update(
      { id },
      { status: ConversationStatus.CLOSED },
    );
  }

  /** The newest messages of a thread, oldest first, for a visitor resuming it. */
  async recentMessages(
    conversationId: string,
    limit: number,
  ): Promise<ChatbotMessage[]> {
    const rows = await this.messageRepository.find({
      where: { conversationId },
      order: { createdAt: 'DESC' },
      take: limit,
    });
    return rows.reverse();
  }

  /**
   * The contact behind a verified identity (an email), reached from a device identity (a bot page
   * visitor id). A person who verifies the same email on a second device continues as the same
   * contact; a device that verifies a different email moves to that email's contact.
   *
   * Race-safe through the identity's unique index: the email identity is inserted only if absent,
   * and the device identity is upserted onto whichever contact holds the email.
   */
  async resolveVerifiedContact(
    scope: ContactScope,
    verified: { channel: ConversationChannel; externalId: string },
    device: { channel: ConversationChannel; externalId: string },
    now = new Date(),
  ): Promise<ChatbotContact> {
    let contact = await this.contactFor(
      this.dataSource.manager,
      scope,
      verified.channel,
      verified.externalId,
    );
    if (!contact) {
      // First time this email is seen: it joins the device's contact (or a new one).
      const base = await this.resolveContact(
        scope,
        device.channel,
        device.externalId,
      );
      await this.dataSource.query(
        `INSERT INTO chatbot_contact_identities
                (contact_id, chatbot_id, channel, external_id, verified, verified_at)
         VALUES ($1, $2, $3, $4, true, $5)
         ON CONFLICT (channel, external_id, chatbot_id) DO NOTHING`,
        [base.id, scope.chatbotId, verified.channel, verified.externalId, now],
      );
      contact = await this.contactFor(
        this.dataSource.manager,
        scope,
        verified.channel,
        verified.externalId,
      );
      if (!contact) throw new Error('Verified identity was not stored');
    }
    await this.dataSource.query(
      `UPDATE chatbot_contact_identities
          SET verified = true, verified_at = $4, "updatedAt" = now()
        WHERE channel = $1 AND external_id = $2 AND chatbot_id = $3`,
      [verified.channel, verified.externalId, scope.chatbotId, now],
    );
    await this.dataSource.query(
      `INSERT INTO chatbot_contact_identities
              (contact_id, chatbot_id, channel, external_id, verified, verified_at)
       VALUES ($1, $2, $3, $4, true, $5)
       ON CONFLICT (channel, external_id, chatbot_id)
       DO UPDATE SET contact_id = EXCLUDED.contact_id, verified = true,
                     verified_at = EXCLUDED.verified_at, "updatedAt" = now()`,
      [contact.id, scope.chatbotId, device.channel, device.externalId, now],
    );
    return contact;
  }

  /** The contact an identity belongs to, without creating one. */
  contactByIdentity(
    scope: ContactScope,
    channel: ConversationChannel,
    externalId: string,
  ): Promise<ChatbotContact | null> {
    return this.contactFor(this.dataSource.manager, scope, channel, externalId);
  }

  /** The newest value of one metadata key across a contact's threads on a channel. */
  async latestMetadata(
    contactId: string,
    channel: ConversationChannel,
    key: string,
  ): Promise<unknown> {
    const rows: { value: unknown }[] = await this.dataSource.query(
      `SELECT metadata -> $3 AS value
         FROM chatbot_conversations
        WHERE contact_id = $1 AND channel = $2 AND metadata ? $3
        ORDER BY last_message_at DESC
        LIMIT 1`,
      [contactId, channel, key],
    );
    return rows[0]?.value ?? null;
  }

  /** A contact's identity on one channel, such as the email a bot page visitor verified. */
  async identityOf(
    contactId: string,
    channel: ConversationChannel,
  ): Promise<ChatbotContactIdentity | null> {
    return this.dataSource.manager.findOne(ChatbotContactIdentity, {
      where: { contactId, channel },
      order: { updatedAt: 'DESC' },
    });
  }

  /**
   * Store a message once. Idempotent on its id and on (channel, provider id): a repeat returns the
   * stored row unchanged — use `updateMessage` for what changes after a send.
   */
  async appendMessage(
    conversationId: string,
    message: AppendMessageInput,
  ): Promise<ChatbotMessage> {
    const inserted = await this.messageRepository
      .createQueryBuilder()
      .insert()
      .into(ChatbotMessage)
      // RX1 G1: identity numbers and dates of birth are never stored, on any pack or channel.
      // Phones and emails are kept (callbacks, bookings, the Inbox). The turn being answered still
      // reads the person's own words; only what is kept is masked.
      .values({
        ...message,
        text:
          message.text == null
            ? message.text
            : maskIdentityNumbers(message.text),
        conversationId,
      })
      // No conflict target: both the primary key and the provider-id index make it a repeat.
      .orIgnore()
      .returning('id')
      .execute();
    const insertedId: string | undefined = inserted.raw?.[0]?.id;

    const stored = await this.messageRepository.findOne({
      where: insertedId
        ? { id: insertedId }
        : message.id
          ? { id: message.id }
          : {
              channel: message.channel,
              providerMessageId: message.providerMessageId ?? undefined,
            },
    });
    if (!stored) {
      throw new Error(
        `Message ${message.id ?? message.providerMessageId} was neither stored nor found`,
      );
    }
    return stored;
  }

  /** Record what changed on a stored message: its delivery status, provider id or blanking. */
  async updateMessage(id: string, patch: MessagePatch): Promise<void> {
    if (!Object.keys(patch).length) return;
    await this.messageRepository.update({ id }, patch);
  }

  /**
   * The last `n` messages of a thread, oldest first, as the engine takes them — the same as
   * WhatsApp's `recentHistory` today, quirks included: the message being answered is already
   * stored, so it is the last turn; blank messages are left out after the `n` are taken.
   */
  async recentHistory(
    conversationId: string,
    n: number = MAX_HISTORY_MESSAGES,
  ): Promise<{ role: string; content: string }[]> {
    const rows = await this.messageRepository.find({
      where: { conversationId },
      order: { createdAt: 'DESC' },
      take: n,
      select: ['role', 'text', 'createdAt'],
    });
    return rows
      .reverse()
      .map((row) => ({
        role: row.role === ConversationMessageRole.USER ? 'user' : 'assistant',
        content: row.text,
      }))
      .filter((turn) => turn.content?.trim());
  }

  /**
   * Who is handling a chat (chunk 11a): the team member's id, or null for the assistant. A
   * Preview turn's made-up id (not a uuid) is never stored, so it's never held.
   */
  async holderOf(conversationId: string | undefined): Promise<number | null> {
    if (!conversationId || !UUID.test(conversationId)) return null;
    const [row] = (await this.dataSource.query(
      `SELECT handled_by_user_id FROM chatbot_conversations WHERE id = $1`,
      [conversationId],
    )) as { handled_by_user_id: number | null }[];
    return row?.handled_by_user_id ?? null;
  }

  /**
   * RX1: the conversation's risk state, or null ("none"). FX15 N1: a Try it thread (no row) keeps
   * its state in Redis, as its session progress does, so every channel runs the same state machine.
   * Before, Try it guessed the state from the last reply's text: the guess had no `family` (so the
   * no-repeat rule never fired) and read any follow-up naming 14416 and 112 as a fresh crisis reply.
   */
  async riskStateOf(
    conversationId: string | undefined,
  ): Promise<RiskState | null> {
    if (!conversationId) return null;
    if (!UUID.test(conversationId)) {
      const raw = await this.redis?.get(riskStateKey(conversationId));
      return raw ? (JSON.parse(String(raw)) as RiskState) : null;
    }
    const [row] = (await this.dataSource.query(
      `SELECT risk_state FROM chatbot_conversations WHERE id = $1`,
      [conversationId],
    )) as { risk_state: RiskState | null }[];
    return row?.risk_state ?? null;
  }

  /** RX1: store the risk state the policy decided; a Try it thread's in Redis (FX15 N1). */
  async setRiskState(
    conversationId: string | undefined,
    state: RiskState,
  ): Promise<void> {
    if (!conversationId) return;
    if (!UUID.test(conversationId)) {
      // Kept as long as the state itself lives (`STATE_EXPIRES_MS`): after that it reads as none.
      await this.redis?.set(
        riskStateKey(conversationId),
        JSON.stringify(state),
        Math.ceil(STATE_EXPIRES_MS / 1000),
      );
      return;
    }
    await this.dataSource.query(
      `UPDATE chatbot_conversations SET risk_state = $2::jsonb WHERE id = $1`,
      [conversationId, JSON.stringify(state)],
    );
  }

  /** Merge keys into a thread's metadata (the bot page's pre-chat answers, chunk 12b). */
  async setMetadata(
    conversationId: string,
    patch: Record<string, unknown>,
  ): Promise<void> {
    await this.dataSource.query(
      `UPDATE chatbot_conversations
          SET metadata = metadata || $2::jsonb, "updatedAt" = now()
        WHERE id = $1`,
      [conversationId, JSON.stringify(patch)],
    );
  }

  // ──────────────────────────────────────────────────── retention and erasure

  /**
   * Blank one person's messages and identity, for a right-to-erasure request.
   *
   * Takes the threads rather than a contact because WhatsApp erases by its own contact, whose
   * threads may belong to several shared contacts (one per bot). Each of those contacts loses the
   * identity on `channel`, replaced by `<erasedPrefix><contact id>`.
   */
  async eraseConversations(
    conversationIds: string[],
    channel: ConversationChannel,
    placeholders: { text: string; erasedPrefix: string },
  ): Promise<void> {
    if (!conversationIds.length) return;
    await this.messageRepository.update(
      { conversationId: In(conversationIds) },
      { text: placeholders.text, citations: null },
    );
    await this.dropIntake(conversationIds);
    await this.dropToolRuns(conversationIds);
    const contactIds = (
      await this.conversationRepository.find({
        where: { id: In(conversationIds) },
        select: ['contactId'],
      })
    ).map((row) => row.contactId);
    // What the assistant remembered about them, and their chats' summaries (chunk 8a).
    await this.dropMemory([...new Set(contactIds)], conversationIds);
    // Their entries in the bot's lists (chunk 6b).
    await this.dropListEntries([...new Set(contactIds)]);
    await this.eraseIdentities([...new Set(contactIds)], channel, placeholders);
  }

  /**
   * Erase everything about one contact: the text of every thread, their pre-chat answers, their
   * display name, and every identity on every channel. For channels this store owns (the bot page),
   * where there is no `wa_contacts` row to erase from.
   */
  async eraseContact(
    contactId: string,
    placeholders: { text: string; erasedPrefix: string },
  ): Promise<{ conversationIds: string[] }> {
    const conversationIds = (
      await this.conversationRepository.find({
        where: { contactId },
        select: ['id'],
      })
    ).map((row) => row.id);
    if (conversationIds.length) {
      await this.messageRepository.update(
        { conversationId: In(conversationIds) },
        { text: placeholders.text, citations: null, retrievalMeta: null },
      );
      await this.dropIntake(conversationIds);
      await this.dropToolRuns(conversationIds);
    }
    await this.dropMemory([contactId], conversationIds);
    // Their entries in the bot's lists (chunk 6b).
    await this.dropListEntries([contactId]);
    // Good Bots phase 5: the age they gave goes too; asked again, they are a new person.
    await this.dataSource.query(
      `UPDATE chatbot_contacts SET display_name = NULL, age_check = NULL, "updatedAt" = now() WHERE id = $1`,
      [contactId],
    );
    await this.eraseIdentities([contactId], null, placeholders);
    return { conversationIds };
  }

  /**
   * The retention sweep over this store: blank message text older than `cutoff`, and the
   * identities of contacts whose latest thread is older than it. The same rules as the WhatsApp
   * sweep, run on this store's own rows, so a pass that fails is finished by the next one.
   */
  async blankBefore(
    cutoff: Date,
    placeholders: { text: string; erasedPrefix: string },
  ): Promise<{ messages: number; identities: number }> {
    let messages = 0;
    for (;;) {
      const batch: { id: string }[] = await this.dataSource.query(
        `SELECT id FROM chatbot_messages
          WHERE "createdAt" < $1 AND text <> $2
          LIMIT ${BLANK_BATCH_SIZE}`,
        [cutoff, placeholders.text],
      );
      if (!batch.length) break;
      await this.messageRepository.update(
        { id: In(batch.map((row) => row.id)) },
        { text: placeholders.text, citations: null, retrievalMeta: null },
      );
      messages += batch.length;
      if (batch.length < BLANK_BATCH_SIZE) break;
    }

    // Pre-chat answers, and the assistant's hand-over summary (chunk 3b), are as personal as the
    // messages: they go with the thread's last message.
    await this.dataSource.query(
      `UPDATE chatbot_conversations
          SET metadata = metadata - 'intake' - 'handover', "updatedAt" = now()
        WHERE last_message_at < $1 AND (metadata ? 'intake' OR metadata ? 'handover')`,
      [cutoff],
    );
    // The agent's tool calls hold what people said in their inputs: gone at the messages' cutoff.
    await this.dataSource.query(
      `DELETE FROM tool_runs WHERE "createdAt" < $1`,
      [cutoff],
    );
    // Memory (chunk 8a): nothing derived from a message outlives it. A line goes once it was last
    // said before the cutoff; a chat's summary once its last message is.
    await this.dataSource.query(
      `DELETE FROM memory_entries WHERE said_at < $1`,
      [cutoff],
    );
    await this.dataSource.query(
      `UPDATE chatbot_conversations
          SET summary = NULL, metadata = metadata - 'summaryUpto', "updatedAt" = now()
        WHERE last_message_at < $1 AND (summary IS NOT NULL OR metadata ? 'summaryUpto')`,
      [cutoff],
    );

    const stale: { contact_id: string }[] = await this.dataSource.query(
      `SELECT c.contact_id
         FROM chatbot_conversations c
        GROUP BY c.contact_id
       HAVING MAX(c.last_message_at) < $1`,
      [cutoff],
    );
    if (stale.length) {
      await this.dataSource.query(
        `UPDATE chatbot_contacts SET display_name = NULL, age_check = NULL, "updatedAt" = now()
          WHERE id = ANY($1::uuid[]) AND (display_name IS NOT NULL OR age_check IS NOT NULL)`,
        [stale.map((row) => row.contact_id)],
      );
    }
    const identities = await this.eraseIdentities(
      stale.map((row) => row.contact_id),
      null,
      placeholders,
    );
    return { messages, identities };
  }

  /**
   * Memory lines past their expiry, and any left forgotten (chunk 8a): deleted, not blanked, since
   * they're derived data. Run by the hourly sweep even with retention off. Returns how many went.
   */
  async sweepMemory(now: Date = new Date()): Promise<number> {
    const result: unknown = await this.dataSource.query(
      `DELETE FROM memory_entries
        WHERE status = 'forgotten' OR (expires_at IS NOT NULL AND expires_at <= $1)`,
      [now],
    );
    return Array.isArray(result) ? Number(result[1] ?? 0) : 0;
  }

  /** Replace identities' values with `<erasedPrefix><contact id>`; already-erased ones are skipped. */
  private async eraseIdentities(
    contactIds: string[],
    channel: ConversationChannel | null,
    placeholders: { erasedPrefix: string },
  ): Promise<number> {
    if (!contactIds.length) return 0;
    const result: [unknown[], number] = await this.dataSource.query(
      `UPDATE chatbot_contact_identities
          SET external_id = $2 || contact_id::text, verified = false, "updatedAt" = now()
        WHERE contact_id = ANY($1::uuid[])
          AND external_id NOT LIKE $2 || '%'
          ${channel ? 'AND channel = $3' : ''}`,
      channel
        ? [contactIds, placeholders.erasedPrefix, channel]
        : [contactIds, placeholders.erasedPrefix],
    );
    return Array.isArray(result) ? Number(result[1] ?? 0) : 0;
  }

  // ──────────────────────────────────────────────────────────────── plumbing

  /**
   * A person's entries in the bot's lists, on erasure (chunk 6b, item 13): every entry of a list
   * whose person field is them is deleted, with its history; any other relation-to-contact field
   * that points at them is blanked, in the entry and in its history. Only on an explicit erase,
   * never from the retention sweep (`blankBefore`): entries are business data with no retention.
   * One transaction, so an entry is never left half-erased.
   */
  private async dropListEntries(contactIds: string[]): Promise<void> {
    if (!contactIds.length) return;
    await this.dataSource.transaction(async (m) => {
      const owned: { id: string }[] = await m.query(
        `SELECT id FROM collection_records WHERE contact_id = ANY($1::uuid[]) FOR UPDATE`,
        [contactIds],
      );
      const ownedIds = owned.map((r) => r.id);
      if (ownedIds.length) {
        await m.query(
          `DELETE FROM record_events WHERE record_id = ANY($1::uuid[])`,
          [ownedIds],
        );
        // record_links go with their record (ON DELETE CASCADE).
        await m.query(
          `DELETE FROM collection_records WHERE id = ANY($1::uuid[])`,
          [ownedIds],
        );
      }
      const pointing: {
        record_id: string;
        field_key: string;
        target_id: string;
      }[] = await m.query(
        `SELECT record_id, field_key, target_id::text AS target_id FROM record_links
            WHERE target_kind = 'contact' AND target_id = ANY($1::uuid[])`,
        [contactIds],
      );
      for (const link of pointing) {
        await m.query(
          `UPDATE collection_records
              SET data = data - $2::text, "updatedAt" = now()
            WHERE id = $1 AND data->>$2::text = $3`,
          [link.record_id, link.field_key, link.target_id],
        );
        await m.query(
          `UPDATE record_events
              SET before = CASE WHEN before->>$2::text = $3 THEN before - $2::text ELSE before END,
                  after  = CASE WHEN after->>$2::text  = $3 THEN after  - $2::text ELSE after  END
            WHERE record_id = $1`,
          [link.record_id, link.field_key, link.target_id],
        );
      }
      await m.query(
        `DELETE FROM record_links WHERE target_kind = 'contact' AND target_id = ANY($1::uuid[])`,
        [contactIds],
      );
    });
  }

  /** A person's memory lines and their chats' rolling summaries (chunk 8a), on erasure. */
  private async dropMemory(
    contactIds: string[],
    conversationIds: string[],
  ): Promise<void> {
    if (contactIds.length) {
      await this.dataSource.query(
        `DELETE FROM memory_entries WHERE contact_id = ANY($1::uuid[])`,
        [contactIds],
      );
    }
    if (conversationIds.length) {
      await this.dataSource.query(
        `UPDATE chatbot_conversations
            SET summary = NULL, metadata = metadata - 'summaryUpto', "updatedAt" = now()
          WHERE id = ANY($1::uuid[])`,
        [conversationIds],
      );
    }
  }

  /** The pre-chat answers and the assistant's hand-over summary (chunk 3b): both personal. */
  private async dropIntake(conversationIds: string[]): Promise<void> {
    await this.dataSource.query(
      `UPDATE chatbot_conversations
          SET metadata = metadata - 'intake' - 'handover', "updatedAt" = now()
        WHERE id = ANY($1::uuid[]) AND (metadata ? 'intake' OR metadata ? 'handover')`,
      [conversationIds],
    );
  }

  /** The agent's tool calls in these threads (chunk 3b): their inputs hold what people said. */
  private async dropToolRuns(conversationIds: string[]): Promise<void> {
    await this.dataSource.query(
      `DELETE FROM tool_runs WHERE conversation_id = ANY($1::text[])`,
      [conversationIds],
    );
  }

  private async contactFor(
    manager: EntityManager,
    scope: ContactScope,
    channel: ConversationChannel,
    externalId: string,
  ): Promise<ChatbotContact | null> {
    const identity = await manager.findOne(ChatbotContactIdentity, {
      where: { channel, externalId, chatbotId: scope.chatbotId },
    });
    if (!identity) return null;
    return manager.findOne(ChatbotContact, {
      where: { id: identity.contactId },
    });
  }

  private async freeContactId(
    manager: EntityManager,
    candidates: string[] | undefined,
  ): Promise<string | null> {
    for (const id of candidates ?? []) {
      const taken = await manager.exists(ChatbotContact, { where: { id } });
      if (!taken) return id;
    }
    return null;
  }

  /**
   * Create the thread with the caller's id, or bring it up to date. `last_message_at` only moves
   * forward, so a late or repeated copy never winds it back.
   */
  private async upsertConversation(
    row: Pick<
      ChatbotConversation,
      | 'id'
      | 'chatbotId'
      | 'contactId'
      | 'channel'
      | 'connectorId'
      | 'startedAt'
      | 'lastMessageAt'
    >,
  ): Promise<ChatbotConversation> {
    await this.dataSource.query(
      `INSERT INTO chatbot_conversations
              (id, chatbot_id, contact_id, channel, connector_id, started_at, last_message_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       ON CONFLICT (id) DO UPDATE
          SET last_message_at = GREATEST(chatbot_conversations.last_message_at, EXCLUDED.last_message_at),
              "updatedAt" = now()`,
      [
        row.id,
        row.chatbotId,
        row.contactId,
        row.channel,
        row.connectorId ?? null,
        row.startedAt,
        row.lastMessageAt,
      ],
    );
    const stored = await this.conversationRepository.findOne({
      where: { id: row.id },
    });
    if (!stored) throw new Error(`Conversation ${row.id} was not stored`);
    return stored;
  }
}
