import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * WA-C: WhatsApp campaigns.
 *
 * `wa_campaigns` is one broadcast: an assistant, an audience (a WA-B segment), an approved
 * template with its details, and now or a scheduled time. `preview` keeps the counts, skips and
 * cost the owner saw before pressing Send. A paused campaign keeps its reason until Resume.
 *
 * `wa_campaign_recipients` is who it covers, written once when it starts: each row is fed to WA-B's
 * send engine at most once (`campaign:<campaign>:<contact>` is the send's idempotency key), so a
 * retried campaign never messages anyone twice. Results are read through `send_id` from
 * `wa_outbound_sends` and, by Meta's message id, from WA-A's `wa_message_statuses`.
 *
 * Additive: an index on `wa_outbound_sends.campaign_id`, which WA-B created without one.
 */
export class CreateWaCampaigns1992300000000 implements MigrationInterface {
  name = 'CreateWaCampaigns1992300000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS wa_campaigns (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        chatbot_id uuid NOT NULL REFERENCES chatbots(id) ON DELETE CASCADE,
        name varchar(120) NOT NULL,
        status varchar(16) NOT NULL DEFAULT 'draft',
        audience jsonb NOT NULL DEFAULT '{}'::jsonb,
        template_name varchar(512) NULL,
        template_language varchar(16) NULL,
        template_id uuid NULL,
        variables jsonb NOT NULL DEFAULT '{}'::jsonb,
        scheduled_at timestamptz NULL,
        started_at timestamptz NULL,
        finished_at timestamptz NULL,
        paused_at timestamptz NULL,
        paused_reason varchar(32) NULL,
        preview jsonb NULL,
        parent_campaign_id uuid NULL REFERENCES wa_campaigns(id) ON DELETE SET NULL,
        drafted_from text NULL,
        created_by integer NULL,
        "createdAt" timestamptz NOT NULL DEFAULT now(),
        "updatedAt" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT chk_wa_campaigns_status
          CHECK (status IN ('draft', 'scheduled', 'sending', 'paused', 'done', 'cancelled'))
      )
    `);
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS idx_wa_campaigns_chatbot ON wa_campaigns (chatbot_id, "createdAt" DESC)`,
    );
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS idx_wa_campaigns_due ON wa_campaigns (scheduled_at)
        WHERE status IN ('scheduled', 'sending')`,
    );

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS wa_campaign_recipients (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        campaign_id uuid NOT NULL REFERENCES wa_campaigns(id) ON DELETE CASCADE,
        contact_id uuid NOT NULL,
        status varchar(16) NOT NULL DEFAULT 'pending',
        skip_reason varchar(32) NULL,
        send_id uuid NULL,
        "createdAt" timestamptz NOT NULL DEFAULT now(),
        "updatedAt" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT uq_wa_campaign_recipients UNIQUE (campaign_id, contact_id),
        CONSTRAINT chk_wa_campaign_recipients_status
          CHECK (status IN ('pending', 'enqueued', 'skipped'))
      )
    `);
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS idx_wa_campaign_recipients_pending
         ON wa_campaign_recipients (campaign_id) WHERE status = 'pending'`,
    );
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS idx_wa_outbound_sends_campaign
         ON wa_outbound_sends (campaign_id) WHERE campaign_id IS NOT NULL`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DROP INDEX IF EXISTS idx_wa_outbound_sends_campaign`,
    );
    await queryRunner.query(`DROP TABLE IF EXISTS wa_campaign_recipients`);
    await queryRunner.query(`DROP TABLE IF EXISTS wa_campaigns`);
  }
}
