import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * WA-G2: numbers on an organisation's own Gupshup account (`gupshup_own`). Additive only.
 *
 * - `wa_business_numbers.provider` and `wa_number_setups.route` gain 'gupshup_own'.
 * - How Ally signs in to that account (`gupshup_auth`): the account's static API key, or its
 *   Customer Secret, which mints 24-hour tokens (cached encrypted in `gupshup_token_enc` until
 *   `gupshup_token_expires_at`). The key or secret itself is in the existing encrypted column
 *   (`access_token_enc` on a number, `app_token_enc` on a setup). The secret's expiry date, as the
 *   owner typed it from Gupshup, drives Ally admins' alert (`gupshup_secret_alert` says which alert
 *   was sent, so each is sent once).
 * - `gupshup_subscription_id`: Ally's own webhook subscription on the app, on both Gupshup routes,
 *   so a disconnect removes exactly that one and nothing else on the app.
 * - `webhook_header_seen_at`: on `gupshup_own`, set the first time Gupshup sends Ally's secret
 *   header; from then on the header is required.
 * - `subscribe_mode` (setups): 'api' when Ally added its subscription, 'manual' when the owner
 *   pasted the URL into Gupshup.
 */
export class WhatsAppGupshupOwn1993720000000 implements MigrationInterface {
  name = 'WhatsAppGupshupOwn1993720000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE wa_business_numbers
        ADD COLUMN IF NOT EXISTS gupshup_auth varchar(16) NULL,
        ADD COLUMN IF NOT EXISTS gupshup_secret_expires_at timestamp NULL,
        ADD COLUMN IF NOT EXISTS gupshup_secret_alert varchar(16) NULL,
        ADD COLUMN IF NOT EXISTS gupshup_token_enc text NULL,
        ADD COLUMN IF NOT EXISTS gupshup_token_expires_at timestamp NULL,
        ADD COLUMN IF NOT EXISTS gupshup_subscription_id varchar(64) NULL,
        ADD COLUMN IF NOT EXISTS webhook_header_seen_at timestamp NULL
    `);
    await queryRunner.query(
      `ALTER TABLE wa_business_numbers DROP CONSTRAINT IF EXISTS chk_wa_business_numbers_provider`,
    );
    await queryRunner.query(`
      ALTER TABLE wa_business_numbers
        ADD CONSTRAINT chk_wa_business_numbers_provider
        CHECK (provider IN ('meta', 'gupshup', 'gupshup_own')
               AND (provider = 'meta' OR gupshup_app_id IS NOT NULL)
               AND (provider <> 'gupshup_own'
                    OR gupshup_auth IN ('api_key', 'customer_secret')))
    `);

    await queryRunner.query(`
      ALTER TABLE wa_number_setups
        ADD COLUMN IF NOT EXISTS gupshup_auth varchar(16) NULL,
        ADD COLUMN IF NOT EXISTS gupshup_secret_expires_at timestamp NULL,
        ADD COLUMN IF NOT EXISTS gupshup_token_enc text NULL,
        ADD COLUMN IF NOT EXISTS gupshup_token_expires_at timestamp NULL,
        ADD COLUMN IF NOT EXISTS gupshup_subscription_id varchar(64) NULL,
        ADD COLUMN IF NOT EXISTS subscribe_mode varchar(16) NULL
    `);
    await queryRunner.query(
      `ALTER TABLE wa_number_setups DROP CONSTRAINT IF EXISTS chk_wa_number_setups_route`,
    );
    await queryRunner.query(`
      ALTER TABLE wa_number_setups
        ADD CONSTRAINT chk_wa_number_setups_route
        CHECK (route IS NULL
               OR route IN ('gupshup', 'gupshup_own', 'meta_own_app', 'ask_ally'))
    `);
    // A Gupshup app belongs to one setup at a time; a stopped or finished setup lets go of it, so
    // an organisation can connect the same app again after stopping halfway.
    await queryRunner.query(
      `DROP INDEX IF EXISTS uq_wa_number_setups_gupshup_app`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX IF NOT EXISTS uq_wa_number_setups_gupshup_app
         ON wa_number_setups (gupshup_app_id)
         WHERE gupshup_app_id IS NOT NULL AND status IN ('started', 'waiting')`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DROP INDEX IF EXISTS uq_wa_number_setups_gupshup_app`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX IF NOT EXISTS uq_wa_number_setups_gupshup_app
         ON wa_number_setups (gupshup_app_id) WHERE gupshup_app_id IS NOT NULL`,
    );
    await queryRunner.query(
      `ALTER TABLE wa_number_setups DROP CONSTRAINT IF EXISTS chk_wa_number_setups_route`,
    );
    await queryRunner.query(`
      ALTER TABLE wa_number_setups
        ADD CONSTRAINT chk_wa_number_setups_route
        CHECK (route IS NULL OR route IN ('gupshup', 'meta_own_app', 'ask_ally'))
    `);
    await queryRunner.query(`
      ALTER TABLE wa_number_setups
        DROP COLUMN IF EXISTS subscribe_mode,
        DROP COLUMN IF EXISTS gupshup_subscription_id,
        DROP COLUMN IF EXISTS gupshup_token_expires_at,
        DROP COLUMN IF EXISTS gupshup_token_enc,
        DROP COLUMN IF EXISTS gupshup_secret_expires_at,
        DROP COLUMN IF EXISTS gupshup_auth
    `);
    await queryRunner.query(
      `ALTER TABLE wa_business_numbers DROP CONSTRAINT IF EXISTS chk_wa_business_numbers_provider`,
    );
    await queryRunner.query(`
      ALTER TABLE wa_business_numbers
        ADD CONSTRAINT chk_wa_business_numbers_provider
        CHECK (provider IN ('meta', 'gupshup')
               AND (provider = 'meta' OR gupshup_app_id IS NOT NULL))
    `);
    await queryRunner.query(`
      ALTER TABLE wa_business_numbers
        DROP COLUMN IF EXISTS webhook_header_seen_at,
        DROP COLUMN IF EXISTS gupshup_subscription_id,
        DROP COLUMN IF EXISTS gupshup_token_expires_at,
        DROP COLUMN IF EXISTS gupshup_token_enc,
        DROP COLUMN IF EXISTS gupshup_secret_alert,
        DROP COLUMN IF EXISTS gupshup_secret_expires_at,
        DROP COLUMN IF EXISTS gupshup_auth
    `);
  }
}
