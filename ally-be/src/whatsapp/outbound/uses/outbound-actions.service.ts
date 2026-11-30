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
import { EntryFactsService } from './entry-facts.service';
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
