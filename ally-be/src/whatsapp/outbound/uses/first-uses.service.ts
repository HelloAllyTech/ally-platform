import { Injectable } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import { DataSource } from 'typeorm';
import { ReplyLanguage } from 'src/chatbot/engine/reply-language';
import {
  LIST_ENTRY_CREATED,
  ListEntryCreatedEvent,
} from 'src/chatbot/lists/list-records.service';
import { LoggerService } from 'src/logger/logger.service';
import { ConsentLedgerService } from '../contacts/consent-ledger.service';
import { CLOSED_STATUSES } from '../contacts/segment.service';
import { OutboundNumberService } from '../outbound-number.service';
import { SendResult, TRANSACTIONAL_PURPOSES } from '../outbound.types';
import { OutboundSenderService } from '../send/outbound-sender.service';
import {
  HEALTH_PACKS,
  MessageTemplatesService,
  MessageTemplateView,
} from '../templates/message-templates.service';
import {
  isFieldMapping,
  TemplateVariableSource,
} from '../templates/template.types';
import {
  BOOKING_CONFIRMED_TEXT,
  CALLBACK_FOLLOWUP_TEXT,
  fillCopy,
  PERSON_NAME_FALLBACK,
} from '../wa-b-copy';
import { addDays, atLocal, dayIn, parseHhmm } from '../zone-time';
import { EntryFacts, EntryFactsService } from './entry-facts.service';
import { OutboundActionsService } from './outbound-actions.service';
import { dateText, dayText, timeText, whenText } from './when-text';

/** The six templates Shehbaz submitted by hand: the first uses send these by name. */
export const FIRST_USE_TEMPLATES = {
  confirmation: 'booking_confirmed',
  reminder: 'appointment_reminder',
  followUp: 'callback_followup',
} as const;

/** Reminders go out from this time the day before (local), held further by quiet hours. */
export const REMINDER_SEND_FROM = '10:00';

/** A callback request still open this long after the time asked for gets a follow-up. */
export const CALLBACK_GRACE_MS = 2 * 3600_000;

/** The end of each preferred time of day, for a callback request (`callback_requests`). */
const PREFERRED_TIME_ENDS: Record<string, string> = {
  morning: '12:00',
  afternoon: '17:00',
  evening: '21:00',
  'any time': '21:00',
};

/** A booking made in this WhatsApp chat this recently was already confirmed by its done card. */
const SAME_CHAT_MS = 10 * 60_000;

interface OutboundSwitches {
  confirmations?: boolean;
  reminders?: boolean;
  callbackFollowUps?: boolean;
}

interface BotRow {
  id: string;
  name: string;
  safety_pack: string | null;
  settings: { outbound?: OutboundSwitches } | null;
}

/**
 * WA-B §4: the first uses of the send engine, each a switch per assistant, off by default.
 *
 * - Booking confirmation right after a booking: free text inside the window, `booking_confirmed`
 *   outside it. Skipped when the booking was made in this WhatsApp chat just now (its done card
 *   already said so).
 * - Reminder the day before (`appointment_reminder`, with Confirm, Change and Cancel).
 * - Callback follow-up when a callback request is still open after its time (`callback_followup`).
 *
 * A booking counts as the person's opt-in for messages about that entry (decided 30 Nov): it is
 * recorded in the ledger, scoped to the entry, when any first use is on.
 */
@Injectable()
export class FirstUsesService {
  private readonly logger = LoggerService.getInstance(FirstUsesService.name);

  constructor(
    private readonly dataSource: DataSource,
    private readonly facts: EntryFactsService,
    private readonly sender: OutboundSenderService,
    private readonly ledger: ConsentLedgerService,
    private readonly templates: MessageTemplatesService,
    private readonly numbers: OutboundNumberService,
    private readonly actions: OutboundActionsService,
  ) {}

  @OnEvent(LIST_ENTRY_CREATED, { async: true })
  async onEntryCreated(
    event: ListEntryCreatedEvent,
  ): Promise<SendResult | null> {
    try {
      const bot = await this.bot(event.chatbotId);
      const on = bot?.settings?.outbound ?? {};
      if (!bot || !(on.confirmations || on.reminders || on.callbackFollowUps))
        return null;
      const facts = await this.facts.factsFor(event.chatbotId, event.entryId);
      if (!facts?.contactId) return null;
      const isBooking = !!facts.startsAt;
      const isCallback = facts.collectionKey === 'callback_requests';
      if (!isBooking && !isCallback) return null;
      await this.ensureBookingConsent(facts);
      if (!on.confirmations || !isBooking) return null;

      const lastInbound = await this.lastInbound(
        facts.chatbotId,
        facts.contactId,
      );
      if (
        event.actor === 'agent' &&
        lastInbound &&
        Date.now() - lastInbound.getTime() < SAME_CHAT_MS
      ) {
        return this.record(facts, 'confirmation', 'confirmed_in_chat');
      }
      const language = await this.languageOf(facts.chatbotId, facts.contactId);
      return this.sendAbout(bot, facts, {
        purpose: 'confirmation',
        templateName: FIRST_USE_TEMPLATES.confirmation,
        text: fillCopy(BOOKING_CONFIRMED_TEXT[language], {
          when: whenText(facts, language),
        }),
        language,
        key: `confirmation:${facts.entryId}`,
      });
    } catch (error) {
      this.logger.warn(
        `[WA-B] confirmation not sent: ${error instanceof Error ? error.message : error}`,
      );
      return null;
    }
  }

  /** The 15-minute job: tomorrow's reminders, then open callback requests past their time. */
  async runReminders(now = new Date()): Promise<number> {
    const rows: { id: string; chatbot_id: string }[] =
      await this.dataSource.query(
        `SELECT r.id, r.chatbot_id
         FROM collection_records r
         JOIN collections l ON l.id = r.collection_id AND l.deleted_at IS NULL
         JOIN chatbots b ON b.id = r.chatbot_id
        WHERE (b.settings->'outbound'->>'reminders') = 'true'
          AND r.deleted_at IS NULL AND r.contact_id IS NOT NULL
          AND l.key <> 'callback_requests'
          AND COALESCE(r.data->>'status', '') <> ALL($1::text[])
          AND r."createdAt" > $2`,
        [CLOSED_STATUSES, new Date(now.getTime() - 180 * 86400_000)],
      );
    let queued = 0;
    for (const row of rows) {
      try {
        const facts = await this.facts.factsFor(row.chatbot_id, row.id);
        if (!facts?.startsAt || !facts.contactId) continue;
        const tomorrow = addDays(dayIn(facts.timeZone, now), 1);
        if (facts.startsOnLocal !== tomorrow) continue;
        const bot = await this.bot(row.chatbot_id);
        if (!bot) continue;
        await this.ensureBookingConsent(facts);
        const key = `reminder:${facts.entryId}:${facts.startsAt.toISOString()}`;
        // A reminder queued for an earlier time of this entry is dropped.
        await this.dataSource.query(
          `UPDATE wa_outbound_sends
              SET status = 'skipped', skip_reason = 'entry_changed', "updatedAt" = now()
            WHERE status = 'queued' AND purpose = 'reminder' AND entry_id = $1
              AND idempotency_key <> $2`,
          [facts.entryId, key],
        );
        const already = await this.dataSource.query(
          `SELECT 1 FROM wa_outbound_sends WHERE idempotency_key = $1`,
          [key],
        );
        if (already.length) continue;
        const from = atLocal(
          facts.timeZone,
          dayIn(facts.timeZone, now),
          parseHhmm(REMINDER_SEND_FROM)!,
        );
        const language = await this.languageOf(
          facts.chatbotId,
          facts.contactId,
        );
        await this.sendAbout(bot, facts, {
          purpose: 'reminder',
          templateName: FIRST_USE_TEMPLATES.reminder,
          language,
          key,
          notBefore: from > now ? from : undefined,
          withButtons: true,
        });
        queued += 1;
      } catch (error) {
        this.logger.warn(
          `[WA-B] reminder not queued: ${error instanceof Error ? error.message : error}`,
        );
      }
    }
    return queued;
  }

  async runCallbackFollowUps(now = new Date()): Promise<number> {
    const rows: { id: string; chatbot_id: string; created: Date }[] =
      await this.dataSource.query(
        `SELECT r.id, r.chatbot_id, r."createdAt" AS created
         FROM collection_records r
         JOIN collections l ON l.id = r.collection_id AND l.deleted_at IS NULL
         JOIN chatbots b ON b.id = r.chatbot_id
        WHERE (b.settings->'outbound'->>'callbackFollowUps') = 'true'
          AND l.key = 'callback_requests'
          AND r.deleted_at IS NULL AND r.contact_id IS NOT NULL
          AND r.data->>'status' = 'requested'
          AND r."createdAt" > $1
          AND NOT EXISTS (SELECT 1 FROM wa_outbound_sends s
                           WHERE s.idempotency_key = 'callback:' || r.id::text)`,
        [new Date(now.getTime() - 14 * 86400_000)],
      );
    let queued = 0;
    for (const row of rows) {
      try {
        const facts = await this.facts.factsFor(row.chatbot_id, row.id);
        if (!facts?.contactId) continue;
        if (
          now.getTime() < callbackDueAt(facts, new Date(row.created)).getTime()
        )
          continue;
        const bot = await this.bot(row.chatbot_id);
        if (!bot) continue;
        await this.ensureBookingConsent(facts);
        const language = await this.languageOf(
          facts.chatbotId,
          facts.contactId,
        );
        await this.sendAbout(bot, facts, {
          purpose: 'follow_up',
          templateName: FIRST_USE_TEMPLATES.followUp,
          text: CALLBACK_FOLLOWUP_TEXT[language],
          language,
          key: `callback:${facts.entryId}`,
        });
        queued += 1;
      } catch (error) {
        this.logger.warn(
          `[WA-B] follow-up not queued: ${error instanceof Error ? error.message : error}`,
        );
      }
    }
    return queued;
  }

  // ─────────────────────────────────────────────────────────── sending

  private async sendAbout(
    bot: BotRow,
    facts: EntryFacts,
    options: {
      purpose: 'confirmation' | 'reminder' | 'follow_up';
      templateName: string;
      text?: string;
      language: ReplyLanguage;
      key: string;
      notBefore?: Date;
      withButtons?: boolean;
    },
  ): Promise<SendResult> {
    const number = await this.numbers.forChatbot(bot.id);
    const templateLanguage = options.language === 'hi' ? 'hi' : 'en';
    const template = number
      ? await this.templates.findApproved(number.wabaId, {
          name: options.templateName,
          language: templateLanguage,
        })
      : null;
    const variables = template
      ? await this.variablesFor(bot, facts, template)
      : {};
    const buttonPayloads =
      template && options.withButtons && template.content.buttons?.length
        ? await this.actions.payloadsFor({
            chatbotId: bot.id,
            contactId: facts.contactId!,
            entryId: facts.entryId,
            buttons: template.content.buttons,
            expiresAt: facts.startsAt ?? new Date(Date.now() + 7 * 86400_000),
          })
        : undefined;
    return this.sender.send({
      chatbotId: bot.id,
      contactId: facts.contactId!,
      purpose: options.purpose,
      template: {
        name: options.templateName,
        language: template?.language ?? templateLanguage,
        ...(template ? { id: template.id } : {}),
      },
      ...(options.text ? { text: options.text } : {}),
      variables,
      ...(buttonPayloads ? { buttonPayloads } : {}),
      idempotencyKey: options.key,
      entryId: facts.entryId,
      ...(options.notBefore ? { notBefore: options.notBefore } : {}),
    });
  }

  /** Each `{{n}}` filled from the fact its mapping names; a health assistant never says the title. */
  async variablesFor(
    bot: BotRow,
    facts: EntryFacts,
    template: MessageTemplateView,
  ): Promise<Record<string, string>> {
    const language = template.language.startsWith('hi') ? 'hi' : 'en';
    const health = HEALTH_PACKS.has(String(bot.safety_pack ?? ''));
    const [contact]: { display_name: string | null }[] =
      await this.dataSource.query(
        `SELECT display_name FROM chatbot_contacts WHERE id = $1`,
        [facts.contactId],
      );
    const value = (source: TemplateVariableSource): string | null => {
      switch (source) {
        case 'person_name':
          return (
            contact?.display_name?.trim() || PERSON_NAME_FALLBACK[language]
          );
        case 'assistant_name':
        case 'organisation_name':
          return bot.name;
        case 'entry_date':
          return facts.startsAt
            ? dateText(facts.startsAt, facts.timeZone, language)
            : facts.day
              ? dayText(facts.day, language)
              : null;
        case 'entry_time':
          return facts.startsAt
            ? timeText(facts.startsAt, facts.timeZone, language)
            : null;
        case 'entry_place':
          return facts.place;
        case 'entry_title':
          return health ? null : facts.title;
        default:
          return null;
      }
    };
    const out: Record<string, string> = {};
    for (const [n, mapping] of Object.entries(template.variableMap ?? {})) {
      const v = isFieldMapping(mapping)
        ? // A health assistant's details never come from a list field (checked on save too).
          ((health
            ? null
            : await this.fieldText(
                facts,
                mapping.list,
                mapping.field,
                language,
              )) ?? (mapping.fallback ? value(mapping.fallback) : null))
        : value(mapping);
      if (v) out[n] = v;
    }
    return out;
  }

  /** A list field's value as a message says it: dates and times in the assistant's time zone. */
  private async fieldText(
    facts: EntryFacts,
    list: string,
    field: string,
    language: 'en' | 'hi',
  ): Promise<string | null> {
    const found = await this.facts.fieldValue(
      facts.chatbotId,
      facts.entryId,
      list,
      field,
    );
    if (!found) return null;
    const { type, value } = found;
    if (type === 'datetime') {
      const at = new Date(String(value));
      return Number.isNaN(at.getTime())
        ? null
        : `${dateText(at, facts.timeZone, language)}, ${timeText(at, facts.timeZone, language)}`;
    }
    if (type === 'date') return dayText(String(value).slice(0, 10), language);
    const text = String(value).trim();
    return text ? text.slice(0, 200) : null;
  }

  // ─────────────────────────────────────────────────────────── helpers

  /** The booking is the person's opt-in for messages about it (once per entry). */
  private async ensureBookingConsent(facts: EntryFacts): Promise<void> {
    const rows = await this.dataSource.query(
      `SELECT 1 FROM contact_consents WHERE entry_id = $1 AND how = 'booking' LIMIT 1`,
      [facts.entryId],
    );
    if (rows.length) return;
    await this.ledger.record({
      chatbotId: facts.chatbotId,
      contactId: facts.contactId!,
      kind: 'opt_in',
      purposes: [...TRANSACTIONAL_PURPOSES],
      how: 'booking',
      entryId: facts.entryId,
    });
  }

  /** A skip recorded without a send (the done card already confirmed it). */
  private async record(
    facts: EntryFacts,
    purpose: 'confirmation',
    reason: 'confirmed_in_chat',
  ): Promise<SendResult> {
    const [row]: { id: string }[] = await this.dataSource.query(
      `INSERT INTO wa_outbound_sends
         (idempotency_key, chatbot_id, contact_id, purpose, entry_id, status, skip_reason)
       VALUES ($1, $2, $3, $4, $5, 'skipped', $6)
       ON CONFLICT (idempotency_key) DO UPDATE SET "updatedAt" = now()
       RETURNING id`,
      [
        `${purpose}:${facts.entryId}`,
        facts.chatbotId,
        facts.contactId,
        purpose,
        facts.entryId,
        reason,
      ],
    );
    return { status: 'skipped', reason, sendId: row.id };
  }

  private async bot(chatbotId: string): Promise<BotRow | null> {
    const [bot]: BotRow[] = await this.dataSource.query(
      `SELECT id, name, safety_pack, settings FROM chatbots WHERE id = $1 AND archived_at IS NULL`,
      [chatbotId],
    );
    return bot ?? null;
  }

  private async lastInbound(
    chatbotId: string,
    contactId: string,
  ): Promise<Date | null> {
    const [row]: { at: Date | null }[] = await this.dataSource.query(
      `SELECT max(m."createdAt") AS at
         FROM chatbot_messages m JOIN chatbot_conversations c ON c.id = m.conversation_id
        WHERE c.chatbot_id = $1 AND c.contact_id = $2
          AND m.channel = 'whatsapp' AND m.direction = 'inbound'`,
      [chatbotId, contactId],
    );
    return row?.at ? new Date(row.at) : null;
  }

  /** The person's language in their latest WhatsApp chat with this assistant: Hindi, Hinglish or English. */
  private async languageOf(
    chatbotId: string,
    contactId: string,
  ): Promise<ReplyLanguage> {
    const [row]: { language: string | null }[] = await this.dataSource.query(
      `SELECT m.language
         FROM chatbot_messages m JOIN chatbot_conversations c ON c.id = m.conversation_id
        WHERE c.chatbot_id = $1 AND c.contact_id = $2 AND m.direction = 'inbound'
          AND m.language IS NOT NULL
        ORDER BY m."createdAt" DESC LIMIT 1`,
      [chatbotId, contactId],
    );
    const language = String(row?.language ?? '').toLowerCase();
    if (language === 'hi-latn') return 'hi-latn';
    if (language.startsWith('hi')) return 'hi';
    return 'en';
  }
}

/**
 * When an open callback request gets its follow-up: the end of the day and time the person asked
 * for, plus two hours; without a day, a day after the request (plus the same two hours).
 */
export function callbackDueAt(facts: EntryFacts, createdAt: Date): Date {
  if (facts.day) {
    const preferred = String(
      facts.data.preferred_time ?? 'any time',
    ).toLowerCase();
    const end = parseHhmm(PREFERRED_TIME_ENDS[preferred] ?? '21:00')!;
    return new Date(
      atLocal(facts.timeZone, facts.day, end).getTime() + CALLBACK_GRACE_MS,
    );
  }
  return new Date(createdAt.getTime() + 24 * 3600_000 + CALLBACK_GRACE_MS);
}
