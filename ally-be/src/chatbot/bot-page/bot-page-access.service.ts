import { careTeamCheck } from '../care-team/care-team';
import { BadRequestException, Injectable, Optional } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import {
  PEOPLE_REMOVED_EVENT,
  PeopleRemovedEvent,
} from '../members/people-events';
import { InjectRepository } from '@nestjs/typeorm';
import { isUUID } from 'class-validator';
import { DataSource, Repository } from 'typeorm';
import { ExecutionManager } from '../../common/execution/execution-manager';
import { UserStatus } from '../../user/constants/user-status.constants';
import { ChatbotPageAccess } from '../entity/chatbot-page-access.entity';
import { BotPageAccess, BotPageAccessKind } from '../enum/bot-page.enum';
import { ChatbotAudienceKind } from '../enum/chatbot.enum';
import { ChatbotAudienceService } from '../service/chatbot-audience.service';

export interface BotPageAccessEntryInput {
  kind: BotPageAccessKind;
  value: string;
  label?: string | null;
}

/** Who a verified email turned out to be, as far as the page's access mode is concerned. */
export interface BotPageEligibility {
  eligible: boolean;
  /** The Ally user behind the email, for organisation pages. */
  userId?: number;
  tenantId?: string;
}

/**
 * A bot page's own "who may open it" list, and the check behind organisation-only and invite-only
 * pages.
 *
 * Never consulted by the engine or by WhatsApp: `chatbot_audience` stays the only list that decides
 * who may chat on a channel, so nothing done on a page can widen that. An invite-only page also
 * admits the email entries on `chatbot_audience` (D4: the access list is the one invite list).
 */
@Injectable()
export class BotPageAccessService {
  constructor(
    @InjectRepository(ChatbotPageAccess)
    private readonly accessRepository: Repository<ChatbotPageAccess>,
    private readonly dataSource: DataSource,
    // FX2 R2: tells billing to free a removed person's seat.
    @Optional() private readonly emitter?: EventEmitter2,
  ) {}

  /** The list, with each organisation's name for the admin. */
  async list(
    pageId: string,
  ): Promise<(ChatbotPageAccess & { organisationName?: string | null })[]> {
    const entries = await this.accessRepository.find({
      where: { pageId },
      order: { kind: 'ASC', createdAt: 'ASC' },
    });
    const tenantIds = entries
      .filter((e) => e.kind === BotPageAccessKind.ORGANISATION)
      .map((e) => e.value);
    if (!tenantIds.length) return entries;
    const rows: { id: string; name: string }[] = await this.dataSource.query(
      `SELECT id::text AS id, name FROM tenants WHERE id::text = ANY($1)`,
      [tenantIds],
    );
    const names = new Map(rows.map((r) => [r.id, r.name]));
    return entries.map((e) =>
      e.kind === BotPageAccessKind.ORGANISATION
        ? { ...e, organisationName: names.get(e.value) ?? null }
        : e,
    );
  }

  /** Entries already on the list are kept as they are; returns how many were new. */
  async add(
    pageId: string,
    entries: BotPageAccessEntryInput[],
  ): Promise<{ added: number; skipped: number }> {
    if (!entries.length) return { added: 0, skipped: 0 };
    const createdBy = Number(ExecutionManager.getUserId() ?? 0) || null;
    const rows = entries.map((entry) => ({
      pageId,
      kind: entry.kind,
      value: BotPageAccessService.normaliseValue(entry.kind, entry.value),
      label: entry.label?.trim().slice(0, 120) || null,
      createdBy,
    }));
    const result = await this.accessRepository
      .createQueryBuilder()
      .insert()
      .into(ChatbotPageAccess)
      .values(rows)
      .orIgnore()
      .returning('id')
      .execute();
    const added = (result.raw as unknown[])?.length ?? 0;
    return { added, skipped: rows.length - added };
  }

  async remove(pageId: string, entryId: string): Promise<void> {
    const result = await this.accessRepository.delete({ id: entryId, pageId });
    if (result.affected && this.emitter) {
      const [page] = await this.dataSource.query<{ chatbot_id: string }[]>(
        `SELECT chatbot_id FROM chatbot_pages WHERE id = $1`,
        [pageId],
      );
      if (page?.chatbot_id) {
        this.emitter.emit(PEOPLE_REMOVED_EVENT, {
          chatbotId: page.chatbot_id,
        } satisfies PeopleRemovedEvent);
      }
    }
  }

  /**
   * Whether `email` may open the page. Invite: it is on the list. Organisation: it belongs to an
   * active Ally user whose organisation is on the list. Public pages need no email.
   */
  async eligibility(
    page: { id: string; access: BotPageAccess },
    email: string,
  ): Promise<BotPageEligibility> {
    const normalised = BotPageAccessService.tryNormaliseEmail(email);
    if (!normalised) return { eligible: false };

    if (page.access === BotPageAccess.INVITE) {
      const found = await this.accessRepository.count({
        where: {
          pageId: page.id,
          kind: BotPageAccessKind.EMAIL,
          value: normalised,
        },
      });
      if (found > 0) return { eligible: true };
      // D4: invite only is the chatbot's own access list ("Who may chat"). An email entry there
      // opens the page too; this reads that list, it never adds to it.
      const listed: unknown[] = await this.dataSource.query(
        `SELECT 1
           FROM chatbot_audience au
           JOIN chatbot_pages p ON p.chatbot_id = au.chatbot_id
          WHERE p.id = $1 AND au.kind = $2 AND au.value = $3
          LIMIT 1`,
        [page.id, ChatbotAudienceKind.EMAIL, normalised],
      );
      return { eligible: listed.length > 0 };
    }

    if (page.access === BotPageAccess.ORGANISATION) {
      const rows: { id: number; tenant_id: string }[] =
        await this.dataSource.query(
          `SELECT u.id, u.tenant_id::text AS tenant_id
             FROM users u
             JOIN chatbot_page_access a
               ON a.page_id = $2 AND a.kind = $3 AND a.value = u.tenant_id::text
            WHERE lower(u.email) = $1 AND u.status = $4
            LIMIT 1`,
          [
            normalised,
            page.id,
            BotPageAccessKind.ORGANISATION,
            UserStatus.ACTIVE,
          ],
        );
      const user = rows[0];
      if (!user) return { eligible: false };
      // MD1 (P1): a care-team assistant is for the staff invited by name, inside the organisation:
      // the email must also be on its "Who can use it" list.
      if (!(await this.careTeamInvites(page.id, normalised))) {
        return { eligible: false };
      }
      return {
        eligible: true,
        userId: Number(user.id),
        tenantId: user.tenant_id,
      };
    }

    return { eligible: true };
  }

  /**
   * MD1 (P1): true unless the page is a care-team assistant's and `email` isn't on its list.
   * Every other page: true, with no extra read.
   */
  private async careTeamInvites(
    pageId: string,
    email: string,
  ): Promise<boolean> {
    const [row] = ((await this.dataSource.query(
      `SELECT b.safety_pack AS "safetyPack",
              EXISTS (SELECT 1 FROM chatbot_audience au
                       WHERE au.chatbot_id = b.id AND au.kind = $2 AND au.value = $3) AS listed
         FROM chatbot_pages p JOIN chatbots b ON b.id = p.chatbot_id
        WHERE p.id = $1`,
      [pageId, ChatbotAudienceKind.EMAIL, email],
    )) ?? []) as { safetyPack: string; listed: boolean }[];
    return (
      !row ||
      !careTeamCheck(row.safetyPack, 'care.internal_only') ||
      row.listed === true
    );
  }

  static normaliseValue(kind: BotPageAccessKind, raw: string): string {
    if (kind === BotPageAccessKind.EMAIL) {
      return ChatbotAudienceService.normaliseValue(
        ChatbotAudienceKind.EMAIL,
        raw,
      );
    }
    const value = (raw ?? '').trim();
    if (!isUUID(value)) {
      throw new BadRequestException(`"${value}" is not an organisation id.`);
    }
    return value.toLowerCase();
  }

  /** A lower-cased email, or null when it isn't one. Never throws: visitors type anything. */
  static tryNormaliseEmail(raw: string | null | undefined): string | null {
    const value = (raw ?? '').trim().toLowerCase();
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value) && value.length <= 256
      ? value
      : null;
  }
}
