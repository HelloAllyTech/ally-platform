import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DataSource } from 'typeorm';
import { ConversationChannel } from 'src/chatbot/enum/conversation.enum';
import { ConversationService } from 'src/chatbot/service/conversation.service';
import { lastFourOf } from '../../util/wa-address';
import { contactIdsFor } from '../../shared-store/wa-shared-store.mapper';
import { OutboundNumberService } from '../outbound-number.service';
import { OUTBOUND_PURPOSES, OutboundPurpose, Segment } from '../outbound.types';
import {
  ConsentHow,
  ConsentKind,
  ConsentLedgerService,
  ConsentRow,
  ConsentState,
} from './consent-ledger.service';
import {
  CONTACT_IMPORT_LIMITS,
  ContactColumnMapping,
  ContactCsvPreview,
  previewContactCsv,
  splitTags,
} from './contact-csv';
import { SegmentService } from './segment.service';

/** One contact in the list. The number is shown by its last 4 only, as in the Inbox. */
export interface ContactListItem {
  id: string;
  name: string | null;
  /** The last 4 of their WhatsApp number or ID; null for a contact not on WhatsApp. */
  whatsappLast4: string | null;
  onWhatsApp: boolean;
  tags: string[];
  source: string | null;
  lastChatAt: Date | null;
  /** Each purpose's state, from the ledger. */
  consent: Record<OutboundPurpose, ConsentState>;
  createdAt: Date;
}

export interface ContactDetail extends ContactListItem {
  customFields: Record<string, string>;
  consentHistory: ConsentRow[];
}

export interface ContactListQuery extends Segment {
  search?: string;
  limit?: number;
  offset?: number;
}

/** What an import did. */
export interface ContactImportResult {
  created: number;
  updated: number;
  /** Already opted out: kept, and still opted out. */
  keptOptedOut: number;
  problems: ContactCsvPreview['problems'];
}

/** An owner's own record of someone agreeing (a paper form, a call) or asking to stop. */
const OWNER_HOWS: ConsentHow[] = ['form', 'owner', 'in_chat'];

export const MIN_STATEMENT_LENGTH = 10;

/**
 * WA-B §2: an assistant's contacts for the owner: names, tags, custom fields, the opt-in ledger,
 * and CSV import. An import needs the owner's statement of how these people agreed to be
 * messaged (whether that's enough is the owner's decision), and never opts anyone back in who
 * opted out.
 */
@Injectable()
export class ContactsService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly ledger: ConsentLedgerService,
    private readonly segments: SegmentService,
    private readonly numbers: OutboundNumberService,
    private readonly conversations: ConversationService,
  ) {}

  async list(
    chatbotId: string,
    query: ContactListQuery = {},
  ): Promise<{ items: ContactListItem[]; total: number }> {
    const segmented =
      query.tags?.length ||
      query.listEntries ||
      query.lastChatWithinDays ||
      query.optedInFor;
    const ids = segmented
      ? await this.segments.contactIds(chatbotId, query)
      : null;
    if (ids && !ids.length) return { items: [], total: 0 };

    const params: unknown[] = [chatbotId];
    const where = ['c.chatbot_id = $1'];
    if (ids) {
      params.push(ids);
      where.push(`c.id = ANY($${params.length}::uuid[])`);
    }
    const search = query.search?.trim();
    if (search) {
      params.push(`%${search.replace(/[%_\\]/g, (m) => `\\${m}`)}%`);
      where.push(
        `(c.display_name ILIKE $${params.length}
          OR EXISTS (SELECT 1 FROM chatbot_contact_identities i
                      WHERE i.contact_id = c.id AND i.external_id LIKE $${params.length}))`,
      );
    }
    const [{ count }]: { count: string }[] = await this.dataSource.query(
      `SELECT count(*) FROM chatbot_contacts c WHERE ${where.join(' AND ')}`,
      params,
    );
    const limit = Math.min(Math.max(query.limit ?? 50, 1), 200);
    const offset = Math.max(query.offset ?? 0, 0);
    const rows = await this.rows(where, params, limit, offset);
    return {
      items: await Promise.all(rows.map((r) => this.toItem(chatbotId, r))),
      total: Number(count),
    };
  }

  async get(chatbotId: string, contactId: string): Promise<ContactDetail> {
    const [row] = await this.rows(
      ['c.chatbot_id = $1', 'c.id = $2'],
      [chatbotId, contactId],
      1,
      0,
    );
    if (!row) throw new NotFoundException('Contact not found');
    return {
      ...(await this.toItem(chatbotId, row)),
      customFields: row.custom_fields ?? {},
      consentHistory: await this.ledger.history(chatbotId, contactId),
    };
  }

  async update(
    chatbotId: string,
    contactId: string,
    change: {
      name?: string | null;
      tags?: string[];
      customFields?: Record<string, string>;
    },
  ): Promise<ContactDetail> {
    await this.assertContact(chatbotId, contactId);
    const sets: string[] = [];
    const params: unknown[] = [contactId];
    if (change.name !== undefined) {
      const name =
        change.name?.trim().slice(0, CONTACT_IMPORT_LIMITS.nameMax) || null;
      params.push(name);
      // The owner's name for them is kept like one they gave: the WhatsApp profile won't replace it.
      sets.push(
        `display_name = $${params.length}`,
        `display_name_source = 'chat'`,
        `name_forgotten_at = NULL`,
      );
    }
    if (change.tags !== undefined) {
      params.push(splitTags(change.tags.join(';')));
      sets.push(`tags = $${params.length}`);
    }
    if (change.customFields !== undefined) {
      params.push(JSON.stringify(cleanFields(change.customFields)));
      sets.push(`custom_fields = $${params.length}::jsonb`);
    }
    if (sets.length) {
      await this.dataSource.query(
        `UPDATE chatbot_contacts SET ${sets.join(', ')}, "updatedAt" = now() WHERE id = $1`,
        params,
      );
    }
    return this.get(chatbotId, contactId);
  }

  /** The owner records that someone agreed (a form, a call, in a chat) or asked to stop. */
  async recordConsent(
    chatbotId: string,
    contactId: string,
    input: {
      kind: ConsentKind;
      purposes: OutboundPurpose[];
      how: ConsentHow;
      statement?: string;
    },
    userId?: number,
  ): Promise<ContactDetail> {
    await this.assertContact(chatbotId, contactId);
    if (!OWNER_HOWS.includes(input.how)) {
      throw new BadRequestException({
        errorCode: 'consent_how_invalid',
        message: 'Choose how they agreed.',
      });
    }
    const purposes = validPurposes(input.purposes);
    const statement = input.statement?.trim() ?? '';
    if (input.kind === 'opt_in' && statement.length < MIN_STATEMENT_LENGTH) {
      throw new BadRequestException({
        errorCode: 'statement_required',
        message: 'Say how they agreed to be messaged.',
      });
    }
    await this.ledger.record({
      chatbotId,
      contactId,
      kind: input.kind,
      purposes,
      how: input.how,
      statement: statement || null,
      recordedByUserId: userId ?? null,
    });
    return this.get(chatbotId, contactId);
  }

  /** Every tag in use, with how many contacts carry it. */
  async tags(chatbotId: string): Promise<{ tag: string; count: number }[]> {
    const rows: { tag: string; count: string }[] = await this.dataSource.query(
      `SELECT t AS tag, count(*) AS count
         FROM chatbot_contacts c, unnest(c.tags) t
        WHERE c.chatbot_id = $1
        GROUP BY t ORDER BY count(*) DESC, t LIMIT 200`,
      [chatbotId],
    );
    return rows.map((r) => ({ tag: r.tag, count: Number(r.count) }));
  }

  /** Read the CSV with the mapping: what would be imported, and each bad row's problem. */
  async importPreview(
    chatbotId: string,
    input: {
      csv: string;
      mapping: ContactColumnMapping;
      defaultCountryCode?: string;
      hasHeader?: boolean;
    },
  ): Promise<ContactCsvPreview & { existing: number; optedOut: number }> {
    const preview = this.read(input);
    const number = await this.numbers.forChatbot(chatbotId);
    const phones = preview.rows.map((r) => r.phoneE164);
    if (!phones.length || !number)
      return { ...preview, existing: 0, optedOut: 0 };
    const [counts]: { existing: string; opted_out: string }[] =
      await this.dataSource.query(
        `SELECT count(*) AS existing,
              count(*) FILTER (WHERE consent_status = 'opted_out') AS opted_out
         FROM wa_contacts
        WHERE phone_e164 = ANY($1::varchar[])
          AND business_number_id IS NOT DISTINCT FROM $2`,
        [phones, number.businessNumberId],
      );
    return {
      ...preview,
      existing: Number(counts.existing),
      optedOut: Number(counts.opted_out),
    };
  }

  /**
   * Import the rows: each becomes (or updates) a contact on the assistant's WhatsApp number, with
   * the mapped name (only where none is set), tags and fields added, and an opt-in for the chosen
   * purposes recorded with the owner's statement. A number that opted out stays opted out.
   */
  async importContacts(
    chatbotId: string,
    input: {
      csv: string;
      mapping: ContactColumnMapping;
      defaultCountryCode?: string;
      hasHeader?: boolean;
      statement: string;
      purposes: OutboundPurpose[];
      tags?: string[];
    },
    userId?: number,
  ): Promise<ContactImportResult> {
    const statement = input.statement?.trim() ?? '';
    if (statement.length < MIN_STATEMENT_LENGTH) {
      throw new BadRequestException({
        errorCode: 'statement_required',
        message: 'Say how these people agreed to be messaged.',
      });
    }
    const purposes = validPurposes(input.purposes);
    const number = await this.numbers.forChatbot(chatbotId);
    if (!number) {
      throw new BadRequestException({
        errorCode: 'no_whatsapp_number',
        message: 'This assistant has no WhatsApp number connected.',
      });
    }
    const preview = this.read(input);
    const extraTags = splitTags((input.tags ?? []).join(';'));
    const result: ContactImportResult = {
      created: 0,
      updated: 0,
      keptOptedOut: 0,
      problems: preview.problems,
    };

    for (const row of preview.rows) {
      await this.dataSource.transaction(async (manager) => {
        const [found]: { id: string; consent_status: string }[] =
          await manager.query(
            `SELECT id, consent_status FROM wa_contacts
            WHERE phone_e164 = $1 AND business_number_id IS NOT DISTINCT FROM $2
            FOR UPDATE`,
            [row.phoneE164, number.businessNumberId],
          );
        let waId = found?.id;
        if (!waId) {
          const [inserted]: { id: string }[] = await manager.query(
            `INSERT INTO wa_contacts (phone_e164, phone_last4, business_number_id)
             VALUES ($1, $2, $3) RETURNING id`,
            [row.phoneE164, lastFourOf(row.phoneE164), number.businessNumberId],
          );
          waId = inserted.id;
        }
        const existing = await this.identityContact(chatbotId, row.phoneE164);
        const contact = existing
          ? { id: existing }
          : await this.conversations.resolveContact(
              { chatbotId },
              ConversationChannel.WHATSAPP,
              row.phoneE164,
              {
                preferredIds: contactIdsFor(waId, chatbotId),
                displayName: row.name,
              },
            );
        if (existing) result.updated += 1;
        else result.created += 1;

        await manager.query(
          `UPDATE chatbot_contacts
              SET display_name = CASE WHEN display_name IS NULL AND name_forgotten_at IS NULL
                                      THEN COALESCE($2, display_name) ELSE display_name END,
                  display_name_source = CASE WHEN display_name IS NULL AND $2::text IS NOT NULL
                                             THEN 'chat' ELSE display_name_source END,
                  tags = (SELECT COALESCE(array_agg(DISTINCT t), '{}')
                            FROM unnest(tags || $3::text[]) t),
                  custom_fields = custom_fields || $4::jsonb,
                  source = COALESCE(source, 'import'),
                  "updatedAt" = now()
            WHERE id = $1`,
          [
            contact.id,
            row.name,
            [...row.tags, ...extraTags],
            JSON.stringify(row.fields),
          ],
        );
        if (found?.consent_status === 'opted_out') {
          result.keptOptedOut += 1;
          return;
        }
        await this.ledger.record(
          {
            chatbotId,
            contactId: contact.id,
            kind: 'opt_in',
            purposes,
            how: 'import',
            statement,
            recordedByUserId: userId ?? null,
          },
          manager,
        );
      });
    }
    return result;
  }

  /**
   * WA-C: one phone as a contact on the assistant's WhatsApp number (created if new), for the
   * owner's own test send. Records no consent: the caller does, with the owner's words.
   */
  async ensureContact(
    chatbotId: string,
    phoneE164: string,
    name?: string | null,
  ): Promise<{ contactId: string; optedOut: boolean } | null> {
    const number = await this.numbers.forChatbot(chatbotId);
    if (!number) return null;
    const [found]: { id: string; consent_status: string }[] =
      await this.dataSource.query(
        `SELECT id, consent_status FROM wa_contacts
          WHERE phone_e164 = $1 AND business_number_id IS NOT DISTINCT FROM $2`,
        [phoneE164, number.businessNumberId],
      );
    let waId = found?.id;
    if (!waId) {
      const [inserted]: { id: string }[] = await this.dataSource.query(
        `INSERT INTO wa_contacts (phone_e164, phone_last4, business_number_id)
         VALUES ($1, $2, $3) RETURNING id`,
        [phoneE164, lastFourOf(phoneE164), number.businessNumberId],
      );
      waId = inserted.id;
    }
    const existing = await this.identityContact(chatbotId, phoneE164);
    const contactId =
      existing ??
      (
        await this.conversations.resolveContact(
          { chatbotId },
          ConversationChannel.WHATSAPP,
          phoneE164,
          {
            preferredIds: contactIdsFor(waId, chatbotId),
            ...(name ? { displayName: name } : {}),
          },
        )
      ).id;
    return { contactId, optedOut: found?.consent_status === 'opted_out' };
  }

  private read(input: {
    csv: string;
    mapping: ContactColumnMapping;
    defaultCountryCode?: string;
    hasHeader?: boolean;
  }): ContactCsvPreview {
    if ((input.csv ?? '').length > CONTACT_IMPORT_LIMITS.maxBytes) {
      throw new BadRequestException({
        errorCode: 'file_too_large',
        message: 'The file is too large.',
      });
    }
    if (!Number.isInteger(input.mapping?.phone) || input.mapping.phone < 0) {
      throw new BadRequestException({
        errorCode: 'phone_column_required',
        message: 'Choose the phone column.',
      });
    }
    return previewContactCsv(input.csv, input.mapping, {
      defaultCountryCode: /^\d{1,3}$/.test(input.defaultCountryCode ?? '')
        ? input.defaultCountryCode
        : undefined,
      hasHeader: input.hasHeader,
    });
  }

  private async identityContact(
    chatbotId: string,
    externalId: string,
  ): Promise<string | null> {
    const [row]: { contact_id: string }[] = await this.dataSource.query(
      `SELECT contact_id FROM chatbot_contact_identities
        WHERE chatbot_id = $1 AND channel = 'whatsapp' AND external_id = $2`,
      [chatbotId, externalId],
    );
    return row?.contact_id ?? null;
  }

  private async assertContact(
    chatbotId: string,
    contactId: string,
  ): Promise<void> {
    const rows = await this.dataSource.query(
      `SELECT 1 FROM chatbot_contacts WHERE id = $1 AND chatbot_id = $2`,
      [contactId, chatbotId],
    );
    if (!rows.length) throw new NotFoundException('Contact not found');
  }

  private rows(
    where: string[],
    params: unknown[],
    limit: number,
    offset: number,
  ) {
    return this.dataSource.query(
      `SELECT c.id, c.display_name, c.tags, c.custom_fields, c.source, c."createdAt",
              (SELECT i.external_id FROM chatbot_contact_identities i
                WHERE i.contact_id = c.id AND i.channel = 'whatsapp' LIMIT 1) AS wa_address,
              (SELECT max(v.last_message_at) FROM chatbot_conversations v
                WHERE v.contact_id = c.id) AS last_chat_at
         FROM chatbot_contacts c
        WHERE ${where.join(' AND ')}
        ORDER BY last_chat_at DESC NULLS LAST, c."createdAt" DESC
        LIMIT ${limit} OFFSET ${offset}`,
      params,
    ) as Promise<
      {
        id: string;
        display_name: string | null;
        tags: string[];
        custom_fields: Record<string, string>;
        source: string | null;
        createdAt: Date;
        wa_address: string | null;
        last_chat_at: Date | null;
      }[]
    >;
  }

  private async toItem(
    chatbotId: string,
    row: Awaited<ReturnType<ContactsService['rows']>>[number],
  ): Promise<ContactListItem> {
    const consent = {} as Record<OutboundPurpose, ConsentState>;
    for (const purpose of OUTBOUND_PURPOSES) {
      consent[purpose] = await this.ledger.stateFor(chatbotId, row.id, purpose);
    }
    return {
      id: row.id,
      name: row.display_name,
      whatsappLast4: row.wa_address ? lastFourOf(row.wa_address) : null,
      onWhatsApp: !!row.wa_address,
      tags: row.tags ?? [],
      source: row.source,
      lastChatAt: row.last_chat_at,
      consent,
      createdAt: row.createdAt,
    };
  }
}

function validPurposes(
  purposes: OutboundPurpose[] | undefined,
): OutboundPurpose[] {
  const valid = [
    ...new Set((purposes ?? []).filter((p) => OUTBOUND_PURPOSES.includes(p))),
  ];
  if (!valid.length) {
    throw new BadRequestException({
      errorCode: 'purposes_required',
      message: 'Choose what they agreed to receive.',
    });
  }
  return valid;
}

function cleanFields(fields: Record<string, string>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(fields ?? {}).slice(
    0,
    CONTACT_IMPORT_LIMITS.maxFields,
  )) {
    const key = k.trim().slice(0, CONTACT_IMPORT_LIMITS.fieldKeyMax);
    const value = String(v ?? '')
      .trim()
      .slice(0, CONTACT_IMPORT_LIMITS.fieldValueMax);
    if (key && value) out[key] = value;
  }
  return out;
}
