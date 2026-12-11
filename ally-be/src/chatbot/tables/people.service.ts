import { Injectable, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DataSource, EntityManager, IsNull } from 'typeorm';
import { Collection } from '../entity/collection.entity';
import { ListConstraintKind, ListFieldType } from '../enum/list.enum';
import { ListDefinitionsService } from '../lists/list-definitions.service';
import { CONTACT_SELECT, loadList } from '../lists/list-store';
import { ListRecordsService } from '../lists/list-records.service';
import type { ListActor } from '../lists/list-types';
import { OPT_IN_SWITCHES, optInSwitchOn } from '../safety/switches';
import { PEOPLE_KEY } from './lists-only';

/** Read through from the person's contact; never stored in the People row. */
export interface PersonFixed {
  name: string | null;
  whatsapp: string | null;
  last_message_at: string | null;
}

export interface PersonRow {
  fixed: PersonFixed;
  /** The template's own columns, as stored. Empty when the person has no row yet. */
  values: Record<string, unknown>;
}

/** Ally's own writes to People are recorded as the template's, never as an example. */
/** The inbox's contact columns, plus when the person last wrote. */
const PERSON_SELECT = CONTACT_SELECT.replace(
  /\s*FROM chatbot_contacts c\s*$/,
  `,
    (SELECT max(v.last_message_at) FROM chatbot_conversations v
      WHERE v.contact_id = c.id) AS last_message_at
  FROM chatbot_contacts c`,
);

const ALLY: ListActor = {
  kind: 'template',
  templateId: 'people',
  example: false,
};

/**
 * TE1 (ENGINE-SPEC §3.3, changed by PLAN-TE1-PHASE1 §3.3): one People table per bot, created the
 * first time something needs it (a rule or column that reads or writes a person's row, or the
 * owner opening People), never by a migration. Its key `_people` and kind `people` keep it out of
 * every list screen and agent tool. A contact with no row reads as the fixed columns alone.
 *
 * A person only ever reaches their own row: every read and write here is scoped to one contact.
 * Conversation writes wait for `ASSISTANT_SENTENCES_ENABLED` (off in production).
 */
@Injectable()
export class PeopleService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly definitions: ListDefinitionsService,
    private readonly records: ListRecordsService,
    @Optional() private readonly config?: ConfigService,
  ) {}

  /** Whether conversations may write People rows (addendum A.3). */
  conversationsMayWrite(): boolean {
    return optInSwitchOn(this.config, OPT_IN_SWITCHES.sentences);
  }

  /** The bot's People table, created on first need. Safe to call concurrently. */
  async ensure(
    chatbotId: string,
    m: EntityManager = this.dataSource.manager,
  ): Promise<Collection> {
    const existing = await m.findOne(Collection, {
      where: { chatbotId, key: PEOPLE_KEY, deletedAt: IsNull() },
    });
    if (existing) return existing;
    return m.transaction(async (tx) => {
      await tx.query('SELECT pg_advisory_xact_lock(hashtext($1))', [
        `lists-bot:${chatbotId}`,
      ]);
      const again = await tx.findOne(Collection, {
        where: { chatbotId, key: PEOPLE_KEY, deletedAt: IsNull() },
      });
      if (again) return again;
      const people = await tx.save(Collection, {
        chatbotId,
        key: PEOPLE_KEY,
        name: 'People',
        kind: 'people' as const,
        settings: { person_field: 'contact' },
        agentRead: false,
        agentWrite: false,
      });
      await tx.query(
        `INSERT INTO collection_fields
           (collection_id, key, label, type, options, required, privacy, agent_read, agent_write, position)
         VALUES ($1, 'contact', 'Person', $2, '{"to":"contact"}', true, '{}', false, false, 0)`,
        [people.id, ListFieldType.RELATION],
      );
      await tx.query(
        `INSERT INTO collection_constraints (collection_id, kind, config)
         VALUES ($1, $2, '{"fields":["contact"]}')`,
        [people.id, ListConstraintKind.UNIQUE],
      );
      return people;
    });
  }

  /** Adds one of the template's own columns (a choice, a time…) to People. */
  async addColumn(
    chatbotId: string,
    field: {
      key: string;
      label: string;
      type: ListFieldType;
      options?: Record<string, unknown>;
    },
  ): Promise<void> {
    await this.ensure(chatbotId);
    await this.definitions.addField(
      chatbotId,
      PEOPLE_KEY,
      {
        key: field.key,
        label: field.label,
        type: field.type,
        options: field.options ?? {},
        agent_read: false,
        agent_write: false,
      },
      { internal: true },
    );
  }

  /** One person's row: their fixed details read through, and their own values. Never another's. */
  async rowOf(chatbotId: string, contactId: string): Promise<PersonRow | null> {
    const [contact] = await this.dataSource.query(
      `${PERSON_SELECT} WHERE c.id = $1 AND c.chatbot_id = $2`,
      [contactId, chatbotId],
    );
    if (!contact) return null;
    const fixed: PersonFixed = {
      name: contact.display_name ?? null,
      whatsapp: contact.whatsapp ?? null,
      last_message_at: contact.last_message_at
        ? new Date(contact.last_message_at).toISOString()
        : null,
    };
    const list = await loadList(
      this.dataSource.manager,
      chatbotId,
      PEOPLE_KEY,
      undefined,
      {
        internal: true,
      },
    );
    if (!list) return { fixed, values: {} };
    const { records } = await this.records.query(
      chatbotId,
      PEOPLE_KEY,
      ALLY,
      { limit: 1 },
      { contactId, internal: true },
    );
    const values = {
      ...((records[0] as { data?: Record<string, unknown> })?.data ?? {}),
    };
    delete values.contact;
    return { fixed, values };
  }

  /**
   * Sets values on one person's row, creating People and the row when first needed. From a
   * conversation this waits for the switch; the owner's screens may always write.
   */
  async setFor(
    chatbotId: string,
    contactId: string,
    values: Record<string, unknown>,
    from: 'conversation' | 'owner',
  ): Promise<'saved' | 'switched_off'> {
    if (from === 'conversation' && !this.conversationsMayWrite())
      return 'switched_off';
    await this.ensure(chatbotId);
    const { records } = await this.records.query(
      chatbotId,
      PEOPLE_KEY,
      ALLY,
      { limit: 1 },
      { contactId, internal: true },
    );
    const existing = records[0] as { id: string; version: number } | undefined;
    if (existing) {
      await this.records.update(
        chatbotId,
        PEOPLE_KEY,
        ALLY,
        existing.id,
        values,
        undefined,
        { contactId, internal: true },
      );
    } else {
      await this.records.create(chatbotId, PEOPLE_KEY, ALLY, values, {
        contactId,
        internal: true,
      });
    }
    return 'saved';
  }
}
