import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * WA-G: one provider per connected number, and the guided setup's own table. Additive only.
 *
 * - `wa_business_numbers.provider`: 'meta' (every existing row, by default) or 'gupshup'. A
 *   Gupshup number also keeps its app id and the secret Gupshup sends back as a header on every
 *   callback (encrypted, like the access token). `phone_number_id` and `waba_id` stay required: a
 *   Gupshup number gets its row only once both are known.
 * - `wa_number_setups`: a setup while it waits on Meta and Gupshup, sometimes for days. Its
 *   route is empty until the person answers "How would you like to connect?". One step
 *   state each (`steps`), the screen the person was on and their answers, so leaving and coming
 *   back resumes where they were. Its webhook key and secret carry over to the number.
 * - `wa_message_templates.provider_template_id`: Gupshup's own template id (edits go by it);
 *   `meta_template_id` keeps Meta's, which the status webhook names.
 */
export class WhatsAppNumberProvider1992800000000 implements MigrationInterface {
  name = 'WhatsAppNumberProvider1992800000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE wa_business_numbers
        ADD COLUMN IF NOT EXISTS provider varchar(16) NOT NULL DEFAULT 'meta',
        ADD COLUMN IF NOT EXISTS gupshup_app_id varchar(64) NULL,
        ADD COLUMN IF NOT EXISTS webhook_secret_enc text NULL
    `);
    await queryRunner.query(`
      DO $$ BEGIN
        ALTER TABLE wa_business_numbers
          ADD CONSTRAINT chk_wa_business_numbers_provider
          CHECK (provider IN ('meta', 'gupshup')
                 AND (provider = 'meta' OR gupshup_app_id IS NOT NULL));
      EXCEPTION WHEN duplicate_object THEN NULL; END $$
    `);
    await queryRunner.query(
      `CREATE UNIQUE INDEX IF NOT EXISTS uq_wa_business_numbers_gupshup_app
         ON wa_business_numbers (gupshup_app_id)
         WHERE gupshup_app_id IS NOT NULL AND "deletedAt" IS NULL`,
    );

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS wa_number_setups (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        chatbot_id uuid NOT NULL,
        route varchar(16) NULL,
        status varchar(16) NOT NULL DEFAULT 'started',
        screen varchar(32) NULL,
        answers jsonb NOT NULL DEFAULT '{}'::jsonb,
        steps jsonb NOT NULL DEFAULT '{}'::jsonb,
        gupshup_app_id varchar(64) NULL,
        app_token_enc text NULL,
        webhook_key varchar(64) NOT NULL,
        webhook_secret_enc text NULL,
        subscribed_at timestamp NULL,
        embed_link_at timestamp NULL,
        embed_links_made integer NOT NULL DEFAULT 0,
        waba_id varchar(64) NULL,
        display_phone_number varchar(32) NULL,
        verified_name text NULL,
        business_number_id uuid NULL,
        last_event_at timestamp NULL,
        last_error text NULL,
        created_by integer NULL,
        "createdAt" timestamp NOT NULL DEFAULT now(),
        "updatedAt" timestamp NOT NULL DEFAULT now(),
        CONSTRAINT chk_wa_number_setups_route
          CHECK (route IS NULL OR route IN ('gupshup', 'meta_own_app', 'ask_ally')),
        CONSTRAINT chk_wa_number_setups_status
          CHECK (status IN ('started', 'waiting', 'connected', 'cancelled'))
      )
    `);
    // One setup in progress per assistant; finished and cancelled ones stay as history.
    await queryRunner.query(
      `CREATE UNIQUE INDEX IF NOT EXISTS uq_wa_number_setups_open
         ON wa_number_setups (chatbot_id)
         WHERE status IN ('started', 'waiting')`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX IF NOT EXISTS uq_wa_number_setups_webhook_key
         ON wa_number_setups (webhook_key)`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX IF NOT EXISTS uq_wa_number_setups_gupshup_app
         ON wa_number_setups (gupshup_app_id) WHERE gupshup_app_id IS NOT NULL`,
    );

    await queryRunner.query(
      `ALTER TABLE wa_message_templates
         ADD COLUMN IF NOT EXISTS provider_template_id varchar(64) NULL`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE wa_message_templates DROP COLUMN IF EXISTS provider_template_id`,
    );
    await queryRunner.query(`DROP TABLE IF EXISTS wa_number_setups`);
    await queryRunner.query(
      `DROP INDEX IF EXISTS uq_wa_business_numbers_gupshup_app`,
    );
    await queryRunner.query(
      `ALTER TABLE wa_business_numbers
         DROP CONSTRAINT IF EXISTS chk_wa_business_numbers_provider,
         DROP COLUMN IF EXISTS webhook_secret_enc,
         DROP COLUMN IF EXISTS gupshup_app_id,
         DROP COLUMN IF EXISTS provider`,
    );
  }
}
