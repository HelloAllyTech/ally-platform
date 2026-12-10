import { BaseWithoutTenantEntity } from '../../common/entity/base-without-tenant.entity';
import { Column, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';

/**
 * A person who chats with a bot, on any channel (Agents v2, chunk 12).
 *
 * Scoped to one bot: the same phone writing to two bots is two contacts, as a web visitor on two
 * bots' pages will be. How the contact is recognised on each channel is in
 * `chatbot_contact_identities`. Profile fields, relations and memory are chunks 7–8; WhatsApp
 * consent, blocking and the organisation link stay on `wa_contacts`.
 *
 * Copied from WhatsApp, the id is the `wa_contacts.id` it came from wherever that number has
 * written to one bot only (see `contactIdFor`).
 */
@Entity('chatbot_contacts')
export class ChatbotContact extends BaseWithoutTenantEntity {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Index('idx_chatbot_contacts_chatbot')
  @Column({ type: 'uuid', name: 'chatbot_id' })
  chatbotId!: string;

  /** What to call them. Null on WhatsApp, which records only the number today. */
  @Column({ type: 'text', name: 'display_name', nullable: true })
  displayName?: string | null;

  /**
   * When the person asked the assistant to forget their name (TF1 round 2, Saathi B-2). While set,
   * nothing fills the name for them (the WhatsApp profile, a list entry); it clears when they give
   * their name again.
   */
  @Column({ type: 'timestamp', name: 'name_forgotten_at', nullable: true })
  nameForgottenAt?: Date | null;

  /**
   * Where `display_name` came from (WA-A §0b): `whatsapp_profile` (filled from the WhatsApp
   * profile, so a name given in the chat replaces it) or `chat` (the person gave it). Null for
   * names set before the column, which are kept as given.
   */
  @Column({
    type: 'varchar',
    length: 16,
    name: 'display_name_source',
    nullable: true,
  })
  displayNameSource?: 'whatsapp_profile' | 'chat' | null;

  /**
   * Good Bots phase 5: where they are in the bot's age check (`chatbot/age-check/age-check.ts`):
   * when they were asked, and the first age they gave, which stands. Null: never asked. Read and
   * written only by `AgeCheckService`; cleared when the contact is erased.
   */
  @Column({ type: 'jsonb', name: 'age_check', nullable: true })
  ageCheck?: import('../age-check/age-check').AgeCheckRecord | null;
}
