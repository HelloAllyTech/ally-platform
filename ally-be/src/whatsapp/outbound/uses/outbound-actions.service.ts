import { randomBytes, randomUUID } from 'crypto';
import { Injectable, Optional } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { ActionTokenService } from 'src/chatbot/actions/action-token.service';
import { ReplyLanguage } from 'src/chatbot/engine/reply-language';
import { ListRecordsService } from 'src/chatbot/lists/list-records.service';
import { LoggerService } from 'src/logger/logger.service';
import {
  fillCopy,
  REMINDER_BUTTON_WORDS,
  REMINDER_CONFIRMED_TEXT,
  REMINDER_TAP_TEXT,
} from '../wa-b-copy';
import { CLOSED_STATUSES } from '../contacts/segment.service';
import { EntryFacts, EntryFactsService } from './entry-facts.service';
import { whenText } from './when-text';

/** A reminder button's payload starts with this; anything else is BT1's or the team's. */
export const OUTBOUND_PAYLOAD_PREFIX = 'outbound:';

export type OutboundActionKind = 'confirm' | 'change' | 'cancel';

/** What a tapped reminder button does now. */
export type OutboundTapOutcome =
  /** Answered in code: send this text. */
  | { kind: 'reply'; text: string }
  /** Handled like BT1's Move or Cancel: this token goes on through BT1's tap path. */
  | { kind: 'bt1'; actionId: string }
  /** Used, expired or someone else's: read the button's title as the person's words. */
  | { kind: 'words' };

/** Which of Confirm, Change and Cancel a button is, by its words, else by its place. */
export function buttonKind(
  title: string,
  index: number,
): OutboundActionKind | null {
  const text = title
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  for (const kind of ['confirm', 'change', 'cancel'] as const) {
    if (
      REMINDER_BUTTON_WORDS[kind].some(
        (w) => text === w || text.startsWith(`${w} `),
      )
    )
      return kind;
  }
  return (['confirm', 'change', 'cancel'] as const)[index] ?? null;
}

/**
 * WA-B §4: a reminder's Confirm, Change and Cancel. Each button carries a payload naming a row
 * here, bound to the assistant, the person and the entry, and good until the entry starts (BT1's
 * tokens last 30 minutes and belong to one conversation; a reminder is answered a day later, often
 * in a new one). Single use.
 *
 * Confirm marks the entry confirmed where its list allows it, with no model call. Change and
 * Cancel become BT1's Move and Cancel for that entry, so the person sees the usual card and
 * nothing changes until they say yes; every gate a typed message passes still applies.
 */
@Injectable()
export class OutboundActionsService {
  private readonly logger = LoggerService.getInstance(
    OutboundActionsService.name,
  );

  constructor(
    private readonly dataSource: DataSource,
    private readonly facts: EntryFactsService,
    @Optional() private readonly records?: ListRecordsService,
    @Optional() private readonly tokens?: ActionTokenService,
  ) {}

  /** The payloads for a template's buttons, in order ('' for a button that isn't one of the three). */
  async payloadsFor(input: {
    chatbotId: string;
    contactId: string;
    entryId: string;
    buttons: string[];
    expiresAt: Date;
  }): Promise<string[]> {
    const payloads: string[] = [];
    for (const [index, title] of input.buttons.entries()) {
      const kind = buttonKind(title, index);
      if (!kind) {
        payloads.push('');
        continue;
      }
      const id = randomBytes(15).toString('base64url');
      await this.dataSource.query(
        `INSERT INTO outbound_actions (id, chatbot_id, contact_id, entry_id, kind, expires_at)
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [
          id,
          input.chatbotId,
          input.contactId,
          input.entryId,
          kind,
          input.expiresAt,
        ],
      );
      payloads.push(`${OUTBOUND_PAYLOAD_PREFIX}${id}`);
    }
    return payloads;
  }

  async tap(
    payload: string,
    where: {
      chatbotId: string;
      conversationId: string;
      contactId: string | null;
      language: ReplyLanguage;
    },
  ): Promise<OutboundTapOutcome> {
    const id = payload.slice(OUTBOUND_PAYLOAD_PREFIX.length);
    if (!where.contactId || !/^[A-Za-z0-9_-]{10,40}$/.test(id))
      return { kind: 'words' };
    const result: unknown = await this.dataSource.query(
      `UPDATE outbound_actions SET used_at = now()
        WHERE id = $1 AND chatbot_id = $2 AND contact_id = $3
          AND used_at IS NULL AND expires_at > now()
        RETURNING kind, entry_id`,
      [id, where.chatbotId, where.contactId],
    );
    const rows = (
      Array.isArray(result) && Array.isArray(result[0]) ? result[0] : result
    ) as {
      kind: OutboundActionKind;
      entry_id: string | null;
    }[];
    const action = rows?.[0];
    if (!action?.entry_id) return { kind: 'words' };

    const facts = await this.facts.factsFor(where.chatbotId, action.entry_id);
    if (!facts) return { kind: 'words' };
    const when = whenText(facts, where.language);

    if (action.kind === 'confirm') {
      await this.confirmEntry(
        where.chatbotId,
        facts.collectionKey,
        action.entry_id,
        where.contactId,
      );
      return { kind: 'reply', text: REMINDER_CONFIRMED_TEXT[where.language] };
    }
    if (!this.tokens) return { kind: 'words' };
    const token = await this.tokens.issue({
      kind: action.kind === 'cancel' ? 'cancel' : 'move',
      chatbotId: where.chatbotId,
      conversationId: where.conversationId,
      contactId: where.contactId,
      text: fillCopy(REMINDER_TAP_TEXT[action.kind][where.language], { when }),
      entryId: action.entry_id,
    });
    return token ? { kind: 'bt1', actionId: token } : { kind: 'words' };
  }

  /**
   * A typed "cancel" (`CANCEL_PHRASES`): the booking it means, as a BT1 Cancel token for it, or
   * null when there's none (the words then opt out, like STOP).
   *
   * The booking is the one a reminder or confirmation was sent about in the last 48 hours, newest
   * first, while it still stands; else their next booking still to come. BT1's card names it and
   * asks before anything changes, so a wrong guess costs one "no".
   */
  async typedCancel(
    where: {
      chatbotId: string;
      conversationId: string;
      contactId: string | null;
      language: ReplyLanguage;
    },
    now = new Date(),
  ): Promise<string | null> {
    if (!where.contactId || !this.tokens) return null;
    const stands = (f: EntryFacts | null): f is EntryFacts =>
      !!f &&
      f.contactId === where.contactId &&
      !CLOSED_STATUSES.includes(String(f.status ?? '')) &&
      (!f.startsAt || f.startsAt > now);

    let target: EntryFacts | null = null;
    const recent: { entry_id: string }[] = await this.dataSource.query(
      `SELECT entry_id FROM wa_outbound_sends
        WHERE chatbot_id = $1 AND contact_id = $2 AND entry_id IS NOT NULL
          AND purpose IN ('reminder', 'confirmation') AND status = 'sent'
          AND sent_at > $3
        ORDER BY sent_at DESC
        LIMIT 5`,
      [
        where.chatbotId,
        where.contactId,
        new Date(now.getTime() - 48 * 3600_000),
      ],
    );
    for (const row of recent) {
      const facts = await this.facts.factsFor(where.chatbotId, row.entry_id);
      if (stands(facts)) {
        target = facts;
        break;
      }
    }

    if (!target) {
      const entries: { id: string }[] = await this.dataSource.query(
        `SELECT r.id
           FROM collection_records r
           JOIN collections l ON l.id = r.collection_id AND l.deleted_at IS NULL
          WHERE r.chatbot_id = $1 AND r.contact_id = $2 AND r.deleted_at IS NULL
            AND l.key <> 'callback_requests'
            AND COALESCE(r.data->>'status', '') <> ALL($3::text[])
          ORDER BY r."createdAt" DESC
          LIMIT 50`,
        [where.chatbotId, where.contactId, CLOSED_STATUSES],
      );
      for (const row of entries) {
        const facts = await this.facts.factsFor(where.chatbotId, row.id);
        // Only a booking: an entry with a start still to come, the soonest first.
        if (!stands(facts) || !facts.startsAt) continue;
        if (!target || facts.startsAt < target.startsAt!) target = facts;
      }
    }
    if (!target) return null;

    const token = await this.tokens.issue({
      kind: 'cancel',
      chatbotId: where.chatbotId,
      conversationId: where.conversationId,
      contactId: where.contactId,
      text: fillCopy(REMINDER_TAP_TEXT.cancel[where.language], {
        when: whenText(target, where.language),
      }),
      entryId: target.entryId,
    });
    return token || null;
  }

  /** booked → confirmed, as the person, where the list's rules allow it; otherwise nothing changes. */
  private async confirmEntry(
    chatbotId: string,
    listKey: string,
    entryId: string,
    contactId: string,
  ): Promise<void> {
    if (!this.records) return;
    try {
      await this.records.update(
        chatbotId,
        listKey,
        { kind: 'agent', runId: randomUUID() },
        entryId,
        { status: 'confirmed' },
        undefined,
        { contactId },
      );
    } catch (error) {
      // A list without "confirmed", or an entry already past it: the thank-you still goes.
      this.logger.info(
        `[WA-B] reminder confirm left the entry as it was: ${error instanceof Error ? error.message : error}`,
      );
    }
  }
}
