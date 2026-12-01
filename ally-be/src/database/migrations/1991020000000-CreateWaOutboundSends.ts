import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * WA-B §3: every business-initiated WhatsApp message, as a queue and a record.
 *
 * One row per idempotency key, ever: a second request with the same key gets the first one's
 * result, so a retry never sends twice. A row is claimed (`sending`, with a lease) before Meta is
 * called; a row whose lease runs out while `sending` is marked `uncertain` and never sent again,
 * because Meta takes no idempotency key and the first call may have gone. Each skip and deferral
 * is kept with its reason.
 *
 * `outbound_actions` holds the payloads of a reminder's buttons (Confirm, Change, Cancel): they
 * must work for a day or more and in a later conversation, which BT1's 30-minute tokens don't.
 */
export class CreateWaOutboundSends1991020000000 implements MigrationInterface {
  name = 'CreateWaOutboundSends1991020000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS wa_outbound_sends (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        idempotency_key varchar(200) NOT NULL,
        chatbot_id uuid NOT NULL REFERENCES chatbots(id) ON DELETE CASCADE,
        contact_id uuid NOT NULL,
        purpose varchar(16) NOT NULL,
        entry_id uuid NULL,
        campaign_id uuid NULL,
        template_name varchar(512) NULL,
        template_language varchar(16) NULL,
        template_id uuid NULL,
        text text NULL,
        variables jsonb NOT NULL DEFAULT '{}'::jsonb,
        buttons jsonb NULL,
        button_payloads jsonb NULL,
        not_before timestamp NOT NULL DEFAULT now(),
        status varchar(16) NOT NULL DEFAULT 'queued',
        skip_reason varchar(32) NULL,
        deferred_for varchar(32) NULL,
        failure_code integer NULL,
        failure_reason varchar(500) NULL,
        attempts integer NOT NULL DEFAULT 0,
        lease_until timestamp NULL,
        business_number_id uuid NULL,
        used_template boolean NULL,
        category varchar(16) NULL,
        cost_estimate_micros integer NULL,
        provider_message_id varchar(128) NULL,
        wa_message_id uuid NULL,
        sent_at timestamp NULL,
        "createdAt" timestamp NOT NULL DEFAULT now(),
        "updatedAt" timestamp NOT NULL DEFAULT now(),
        CONSTRAINT chk_wa_outbound_sends_purpose
          CHECK (purpose IN ('reminder', 'confirmation', 'follow_up', 'campaign')),
        CONSTRAINT chk_wa_outbound_sends_status
          CHECK (status IN ('queued', 'sending', 'sent', 'skipped', 'failed', 'uncertain'))
      )
    `);
    await queryRunner.query(
      `CREATE UNIQUE INDEX IF NOT EXISTS uq_wa_outbound_sends_key ON wa_outbound_sends (idempotency_key)`,
    );
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS idx_wa_outbound_sends_due
         ON wa_outbound_sends (not_before) WHERE status = 'queued'`,
    );
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS idx_wa_outbound_sends_number_sent
         ON wa_outbound_sends (business_number_id, sent_at) WHERE status = 'sent'`,
    );
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS idx_wa_outbound_sends_chatbot
         ON wa_outbound_sends (chatbot_id, "createdAt" DESC)`,
    );
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS idx_wa_outbound_sends_provider
         ON wa_outbound_sends (provider_message_id) WHERE provider_message_id IS NOT NULL`,
    );

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS outbound_actions (
        id varchar(40) PRIMARY KEY,
        chatbot_id uuid NOT NULL REFERENCES chatbots(id) ON DELETE CASCADE,
        contact_id uuid NOT NULL,
        entry_id uuid NULL,
        kind varchar(16) NOT NULL,
        send_id uuid NULL,
        expires_at timestamp NOT NULL,
        used_at timestamp NULL,
        "createdAt" timestamp NOT NULL DEFAULT now(),
        CONSTRAINT chk_outbound_actions_kind CHECK (kind IN ('confirm', 'change', 'cancel'))
      )
    `);
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS idx_outbound_actions_expires ON outbound_actions (expires_at)`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS outbound_actions`);
    await queryRunner.query(`DROP TABLE IF EXISTS wa_outbound_sends`);
  }
}
