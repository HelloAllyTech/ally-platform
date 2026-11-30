import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * WA-B §1: Meta message templates, the only messages WhatsApp lets a business send after the
 * 24-hour window. Templates belong to a WhatsApp Business Account (`waba_id`), so every assistant on
 * a number shares its account's templates; one row per name and language, as Meta keys them.
 *
 * Not `wa_keyword_templates` (keyword auto-replies). `status` follows Meta's review: synced from
 * the list and from the `message_template_status_update` webhook. `variable_map` says which fact
 * fills each `{{n}}` at send time.
 */
export class CreateWaMessageTemplates1991000000000 implements MigrationInterface {
  name = 'CreateWaMessageTemplates1991000000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS wa_message_templates (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        waba_id varchar(64) NOT NULL,
        business_number_id uuid NULL,
        meta_template_id varchar(64) NULL,
        name varchar(512) NOT NULL,
        language varchar(16) NOT NULL,
        category varchar(16) NOT NULL DEFAULT 'UTILITY',
        status varchar(16) NOT NULL DEFAULT 'draft',
        rejected_reason varchar(500) NULL,
        content jsonb NOT NULL,
        variable_map jsonb NOT NULL DEFAULT '{}'::jsonb,
        last_synced_at timestamp NULL,
        status_changed_at timestamp NULL,
        created_by_user_id integer NULL,
        "createdAt" timestamp NOT NULL DEFAULT now(),
        "updatedAt" timestamp NOT NULL DEFAULT now(),
        CONSTRAINT chk_wa_message_templates_category CHECK (category IN ('UTILITY', 'MARKETING')),
        CONSTRAINT chk_wa_message_templates_status
          CHECK (status IN ('draft', 'pending', 'approved', 'rejected', 'paused', 'disabled'))
      )
    `);
    await queryRunner.query(
      `CREATE UNIQUE INDEX IF NOT EXISTS uq_wa_message_templates_name
         ON wa_message_templates (waba_id, name, language)`,
    );
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS idx_wa_message_templates_meta_id
         ON wa_message_templates (meta_template_id)`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS wa_message_templates`);
  }
}
