import { BadRequestException, Injectable, Optional } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import {
  PEOPLE_REMOVED_EVENT,
  PeopleRemovedEvent,
} from '../members/people-events';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { ExecutionManager } from '../../common/execution/execution-manager';
import { isSamePhone, phoneDigits } from '../../whatsapp/util/phone';
import { ChatbotAudience } from '../entity/chatbot-audience.entity';
import { Chatbot } from '../entity/chatbot.entity';
import { ChatbotAccessMode, ChatbotAudienceKind } from '../enum/chatbot.enum';
import type { ChatSender } from '../engine/chatbot-engine.types';
import { ConversationChannel } from '../enum/conversation.enum';
import { BotPageAccess, BotPageAccessKind } from '../enum/bot-page.enum';
import { UserStatus } from '../../user/constants/user-status.constants';

// COPY: approved (FX1 Stop 2), the brief's wording; "Only people I add" is the mode's label.
export const OUTSIDE_ORGANISATION_REFUSAL =
  "Only people in your organisation can use it. Switch to 'Only people I add' to invite outside people.";

export interface AudienceEntryInput {
  kind: ChatbotAudienceKind;
  value: string;
  label?: string | null;
}

/**
 * A bot's "who can chat" list, and the check every message goes through.
 *
 * The check is deliberately channel-neutral: it compares what the channel could tell about the
 * sender (a user, their organisation, a phone, an email) against the list, so a new channel only
 * has to fill in the sender — it never needs its own access logic.
 */
/**
 * Good Bots phase 1: the access mode a channel checks. WhatsApp has its own (`whatsappAccess`), and
 * falls back to the bot's when it is unset; every other channel reads the bot's.
 */
export function accessModeFor(
  chatbot: Pick<Chatbot, 'accessMode'> &
    Partial<Pick<Chatbot, 'whatsappAccess'>>,
  channel?: string | null,
): ChatbotAccessMode {
  return channel === 'whatsapp'
    ? (chatbot.whatsappAccess ?? chatbot.accessMode)
    : chatbot.accessMode;
}

@Injectable()
export class ChatbotAudienceService {
  constructor(
    @InjectRepository(ChatbotAudience)
    private readonly audienceRepository: Repository<ChatbotAudience>,
    // FX2 R2: tells billing to free a removed person's seat.
    @Optional() private readonly emitter?: EventEmitter2,
  ) {}

  async canChat(
    chatbot: Pick<Chatbot, 'id' | 'accessMode'> &
      Partial<Pick<Chatbot, 'whatsappAccess'>>,
    sender: ChatSender,
    channel?: string | null,
  ): Promise<boolean> {
    switch (accessModeFor(chatbot, channel)) {
      case ChatbotAccessMode.ANYONE:
        return true;
      case ChatbotAccessMode.RECOGNISED:
        return Boolean(sender.userId || sender.tenantId);
      case ChatbotAccessMode.LISTED: {
        const entries = await this.audienceRepository.find({
          where: { chatbotId: chatbot.id },
        });
        return entries.some((entry) =>
          ChatbotAudienceService.matches(entry, sender),
        );
      }
      default:
        return false;
    }
  }

  static matches(
    entry: Pick<ChatbotAudience, 'kind' | 'value'>,
    sender: ChatSender,
  ): boolean {
    switch (entry.kind) {
      case ChatbotAudienceKind.USER:
        return sender.userId != null && String(sender.userId) === entry.value;
      case ChatbotAudienceKind.ORGANISATION:
        return (
          Boolean(sender.tenantId) && String(sender.tenantId) === entry.value
        );
      case ChatbotAudienceKind.PHONE:
        return Boolean(sender.phone) && isSamePhone(sender.phone, entry.value);
      case ChatbotAudienceKind.EMAIL:
        return (
          Boolean(sender.email) &&
          sender.email!.trim().toLowerCase() === entry.value
        );
      default:
        return false;
    }
  }

  /**
   * The list, each phone and email entry with `everMatched`: whether someone has proved that
   * address to this assistant (a code entered on the page, or WhatsApp delivering from that
   * number). Users and organisations have no identity to check, so they carry none.
   */
  async list(chatbotId: string): Promise<
    (ChatbotAudience & {
      everMatched?: boolean;
      outsideOrganisation?: boolean;
    })[]
  > {
    const entries = await this.audienceRepository.find({
      where: { chatbotId },
      order: { kind: 'ASC', createdAt: 'ASC' },
    });
    const checkable = entries.filter(
      (e) =>
        e.kind === ChatbotAudienceKind.EMAIL ||
        e.kind === ChatbotAudienceKind.PHONE,
    );
    if (!checkable.length) return entries;
    const rows = (await this.audienceRepository.manager.query(
      `SELECT CASE WHEN i.channel = $2 THEN lower(i.external_id)
                   ELSE '+' || regexp_replace(i.external_id, '[^0-9]', '', 'g') END AS value
         FROM chatbot_contact_identities i
        WHERE i.chatbot_id = $1 AND i.channel = ANY($3::text[])
          -- An email counts once its code was entered; WhatsApp itself vouches for the number.
          AND (i.verified = true OR i.channel <> $2)`,
      [
        chatbotId,
        ConversationChannel.EMAIL,
        [ConversationChannel.EMAIL, ConversationChannel.WHATSAPP],
      ],
    )) as { value: string }[];
    const proven = new Set(rows.map((r) => r.value));
    // FX1 N4: on an organisation-only page an email outside it can't chat, and the list says so.
    const pageId = await this.organisationOnlyPage(chatbotId);
    const outside = pageId
      ? new Set(
          await this.outsideOrganisation(
            pageId,
            entries
              .filter((e) => e.kind === ChatbotAudienceKind.EMAIL)
              .map((e) => e.value),
          ),
        )
      : new Set<string>();
    return entries.map((e) =>
      e.kind === ChatbotAudienceKind.EMAIL ||
      e.kind === ChatbotAudienceKind.PHONE
        ? Object.assign(
            e,
            { everMatched: proven.has(e.value) },
            outside.has(e.value) ? { outsideOrganisation: true } : {},
          )
        : e,
    );
  }

  /** The chatbot's page id when the page is organisation-only (FX1 N4), else null. */
  private async organisationOnlyPage(
    chatbotId: string,
  ): Promise<string | null> {
    const rows = (await this.audienceRepository.manager.query(
      `SELECT id::text AS id FROM chatbot_pages WHERE chatbot_id = $1 AND access = $2 LIMIT 1`,
      [chatbotId, BotPageAccess.ORGANISATION],
    )) as { id: string }[];
    return rows?.[0]?.id ?? null;
  }

  /**
   * The emails that don't belong to an active user of an organisation on the page's list: the same
   * rule as `BotPageAccessService.eligibility`, which decides whether a code is sent.
   */
  private async outsideOrganisation(
    pageId: string,
    emails: string[],
  ): Promise<string[]> {
    if (!emails.length) return [];
    const rows = (await this.audienceRepository.manager.query(
      `SELECT DISTINCT lower(u.email) AS email
         FROM users u
         JOIN chatbot_page_access a
           ON a.page_id = $2 AND a.kind = $3 AND a.value = u.tenant_id::text
        WHERE lower(u.email) = ANY($1::text[]) AND u.status = $4`,
      [emails, pageId, BotPageAccessKind.ORGANISATION, UserStatus.ACTIVE],
    )) as { email: string }[];
    const inside = new Set((rows ?? []).map((r) => r.email));
    return emails.filter((email) => !inside.has(email));
  }

  /**
   * Add entries; ones already on the list are kept as they are. Returns how many were new, so a
   * pasted list of 200 numbers reports what actually changed.
   */
  async add(
    chatbotId: string,
    entries: AudienceEntryInput[],
  ): Promise<{ added: number; skipped: number }> {
    const userId = Number(ExecutionManager.getUserId() ?? 0);
    const rows = entries.map((entry) => ({
      chatbotId,
      kind: entry.kind,
      value: ChatbotAudienceService.normaliseValue(entry.kind, entry.value),
      label: entry.label?.trim() || null,
      createdBy: userId,
    }));
    // FX1 N4 (TF2: an outside email said "Can chat" and never got a code): on an organisation-only
    // page, an email outside the organisation is refused, and nothing is added.
    const emails = rows
      .filter((r) => r.kind === ChatbotAudienceKind.EMAIL)
      .map((r) => r.value);
    if (emails.length) {
      const pageId = await this.organisationOnlyPage(chatbotId);
      if (pageId && (await this.outsideOrganisation(pageId, emails)).length) {
        throw new BadRequestException(OUTSIDE_ORGANISATION_REFUSAL);
      }
    }
    const result = await this.audienceRepository
      .createQueryBuilder()
      .insert()
      .into(ChatbotAudience)
      .values(rows)
      .orIgnore()
      .returning('id')
      .execute();
    const added = (result.raw as unknown[])?.length ?? 0;
    return { added, skipped: rows.length - added };
  }

  async remove(chatbotId: string, entryId: string): Promise<void> {
    const result = await this.audienceRepository.delete({
      id: entryId,
      chatbotId,
    });
    if (result.affected) {
      this.emitter?.emit(PEOPLE_REMOVED_EVENT, {
        chatbotId,
      } satisfies PeopleRemovedEvent);
    }
  }

  static normaliseValue(kind: ChatbotAudienceKind, raw: string): string {
    const value = (raw ?? '').trim();
    if (!value) throw new BadRequestException('An entry needs a value.');
    switch (kind) {
      case ChatbotAudienceKind.PHONE: {
        const digits = phoneDigits(value);
        if (digits.length < 7) {
          throw new BadRequestException(`"${value}" is not a phone number.`);
        }
        return `+${digits}`;
      }
      case ChatbotAudienceKind.EMAIL:
        if (!/^[^\s@]+@[^\s@]+$/.test(value)) {
          throw new BadRequestException(`"${value}" is not an email address.`);
        }
        return value.toLowerCase();
      case ChatbotAudienceKind.USER:
        if (!/^\d+$/.test(value)) {
          throw new BadRequestException('A user entry needs a user id.');
        }
        return value;
      case ChatbotAudienceKind.ORGANISATION:
        return value;
      default:
        throw new BadRequestException(`Unknown entry kind "${kind}".`);
    }
  }
}
