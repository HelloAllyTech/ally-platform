import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * WA-B §2: contacts the owner can work with, and the opt-in ledger.
 *
 * `chatbot_contacts` gains tags, custom fields and where the contact came from (a chat, an import,
 * added by the owner, a form). The name stays in `display_name`; the channel is already on
 * `chatbot_contact_identities`.
 *
 * `contact_consents` is append-only: each row is one opt-in or opt-out, with when, how (in the
 * chat, a form, an import with the owner's statement of how the people agreed, a booking, STOP or
 * START), and for which purposes (`*` for all). The state for a purpose is its latest row. An
 * entry-scoped row (`entry_id`) covers messages about that one booking or request only. The
 * person-wide STOP stays on `wa_contacts.consent_status`; its rows here are the record.
 */
export class ContactTagsAndConsentLedger1991010000000 implements MigrationInterface {
  name = 'ContactTagsAndConsentLedger1991010000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE chatbot_contacts
        ADD COLUMN IF NOT EXISTS tags text[] NOT NULL DEFAULT '{}',
        ADD COLUMN IF NOT EXISTS custom_fields jsonb NOT NULL DEFAULT '{}'::jsonb,
        ADD COLUMN IF NOT EXISTS source varchar(16) NULL
    `);
    await queryRunner.query(`
      DO $$ BEGIN
        ALTER TABLE chatbot_contacts ADD CONSTRAINT chk_chatbot_contacts_source
          CHECK (source IS NULL OR source IN ('chat', 'import', 'owner', 'form'));
      EXCEPTION WHEN duplicate_object THEN NULL; END $$
    `);
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS idx_chatbot_contacts_tags ON chatbot_contacts USING gin (tags)`,
    );

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS contact_consents (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        chatbot_id uuid NOT NULL,
        contact_id uuid NOT NULL REFERENCES chatbot_contacts(id) ON DELETE CASCADE,
        kind varchar(8) NOT NULL,
        purposes text[] NOT NULL,
        how varchar(16) NOT NULL,
        statement varchar(1000) NULL,
        entry_id uuid NULL,
        recorded_by_user_id integer NULL,
        "createdAt" timestamp NOT NULL DEFAULT clock_timestamp(),
        CONSTRAINT chk_contact_consents_kind CHECK (kind IN ('opt_in', 'opt_out')),
        CONSTRAINT chk_contact_consents_how
          CHECK (how IN ('in_chat', 'form', 'import', 'booking', 'stop_keyword', 'start_keyword', 'owner'))
      )
    `);
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS idx_contact_consents_contact
         ON contact_consents (chatbot_id, contact_id, "createdAt" DESC)`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS contact_consents`);
    await queryRunner.query(`DROP INDEX IF EXISTS idx_chatbot_contacts_tags`);
    await queryRunner.query(`
      ALTER TABLE chatbot_contacts
        DROP CONSTRAINT IF EXISTS chk_chatbot_contacts_source,
        DROP COLUMN IF EXISTS source,
        DROP COLUMN IF EXISTS custom_fields,
        DROP COLUMN IF EXISTS tags
    `);
  }
}
