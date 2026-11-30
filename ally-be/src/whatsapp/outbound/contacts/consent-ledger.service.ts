import { Injectable } from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';
import { OutboundPurpose } from '../outbound.types';

export type ConsentKind = 'opt_in' | 'opt_out';

/** How a person agreed, or stopped. */
export type ConsentHow =
  | 'in_chat'
  | 'form'
  | 'import'
  | 'booking'
  | 'stop_keyword'
  | 'start_keyword'
  | 'owner';

export const CONSENT_HOWS: readonly ConsentHow[] = [
  'in_chat',
  'form',
  'import',
  'booking',
  'stop_keyword',
  'start_keyword',
  'owner',
];

/** Every purpose. */
export const ALL_PURPOSES = '*';

export interface ConsentRecord {
  chatbotId: string;
  contactId: string;
  kind: ConsentKind;
  /** The purposes it covers, or `['*']` for all. An empty list only records the event. */
  purposes: (OutboundPurpose | typeof ALL_PURPOSES)[];
  how: ConsentHow;
  /** The owner's words for how people agreed (required for an import). */
  statement?: string | null;
  /** Only messages about this entry (a booking's own confirmation and reminder). */
  entryId?: string | null;
  recordedByUserId?: number | null;
}

export interface ConsentRow {
  id: string;
  kind: ConsentKind;
  purposes: string[];
  how: ConsentHow;
  statement: string | null;
  entryId: string | null;
  recordedByUserId: number | null;
  createdAt: Date;
}

/** Where a person stands for one purpose. */
export type ConsentState = 'opted_in' | 'opted_out' | 'no_opt_in';

/**
 * WA-B §2: the opt-in ledger. Append-only; the latest row covering a purpose decides it. An
 * opt-out for all purposes (STOP) overrides every earlier opt-in, and START lifts only the
 * person-wide stop: it opts back in to nothing, so each purpose needs a new opt-in (a new booking,
 * a form, an owner's statement).
 */
@Injectable()
export class ConsentLedgerService {
  constructor(private readonly dataSource: DataSource) {}

  async record(
    record: ConsentRecord,
    manager: EntityManager = this.dataSource.manager,
  ): Promise<void> {
    await manager.query(
      `INSERT INTO contact_consents
         (chatbot_id, contact_id, kind, purposes, how, statement, entry_id, recorded_by_user_id)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
      [
        record.chatbotId,
        record.contactId,
        record.kind,
        record.purposes,
        record.how,
        record.statement?.trim() || null,
        record.entryId ?? null,
        record.recordedByUserId ?? null,
      ],
    );
  }

  /** One contact's state for a purpose; for a message about an entry, its own booking counts. */
  async stateFor(
    chatbotId: string,
    contactId: string,
    purpose: OutboundPurpose,
    entryId?: string | null,
  ): Promise<ConsentState> {
    const rows: { kind: ConsentKind }[] = await this.dataSource.query(
      `SELECT kind FROM contact_consents
        WHERE chatbot_id = $1 AND contact_id = $2
          AND ($3 = ANY(purposes) OR '*' = ANY(purposes))
          AND (entry_id IS NULL OR entry_id = $4)
        ORDER BY "createdAt" DESC, id DESC
        LIMIT 1`,
      [chatbotId, contactId, purpose, entryId ?? null],
    );
    if (!rows[0]) return 'no_opt_in';
    return rows[0].kind === 'opt_in' ? 'opted_in' : 'opted_out';
  }

  /** Newest first. */
  async history(chatbotId: string, contactId: string): Promise<ConsentRow[]> {
    const rows: {
      id: string;
      kind: ConsentKind;
      purposes: string[];
      how: ConsentHow;
      statement: string | null;
      entry_id: string | null;
      recorded_by_user_id: number | null;
      createdAt: Date;
    }[] = await this.dataSource.query(
      `SELECT id, kind, purposes, how, statement, entry_id, recorded_by_user_id, "createdAt"
         FROM contact_consents
        WHERE chatbot_id = $1 AND contact_id = $2
        ORDER BY "createdAt" DESC, id DESC
        LIMIT 200`,
      [chatbotId, contactId],
    );
    return rows.map((r) => ({
      id: r.id,
      kind: r.kind,
      purposes: r.purposes,
      how: r.how,
      statement: r.statement,
      entryId: r.entry_id,
      recordedByUserId: r.recorded_by_user_id,
      createdAt: r.createdAt,
    }));
  }

  /**
   * STOP and START, for every assistant this WhatsApp contact chats with: the ledger records what
   * `wa_contacts.consent_status` already enforces. Best effort: the opt-out itself never waits
   * on this.
   */
  async recordKeyword(waContactId: string, kind: ConsentKind): Promise<void> {
    const contacts: { contact_id: string; chatbot_id: string }[] =
      await this.dataSource.query(
        `SELECT DISTINCT i.contact_id, i.chatbot_id
           FROM wa_contacts w
           JOIN chatbot_contact_identities i
             ON i.channel = 'whatsapp' AND i.external_id = COALESCE(w.phone_e164, w.bsuid)
          WHERE w.id = $1`,
        [waContactId],
      );
    for (const c of contacts) {
      await this.record({
        chatbotId: c.chatbot_id,
        contactId: c.contact_id,
        kind,
        purposes: kind === 'opt_out' ? [ALL_PURPOSES] : [],
        how: kind === 'opt_out' ? 'stop_keyword' : 'start_keyword',
      });
    }
  }
}
