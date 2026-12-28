import { DataSource } from 'typeorm';
import { log } from '../helpers';

/**
 * FX21 (TA-9): a fresh database answers on WhatsApp. The settings row is created disabled by its
 * migration (production turns it on once a number is set up); locally every number still needs its
 * own connector before anything answers, so the platform-wide switch starts on. Idempotent.
 */
export async function seedAssistantsPlatform(ds: DataSource): Promise<void> {
  const rows: Array<{ id: number }> = await ds.query(
    `UPDATE global_settings
        SET value = jsonb_set(value::jsonb, '{enabled}', 'true'::jsonb), "updatedAt" = now()
      WHERE name = 'whatsapp_bot'
        AND COALESCE((value::jsonb)->>'enabled', 'false') <> 'true'
      RETURNING id`,
  );
  log(
    rows.length
      ? 'assistants: whatsapp_bot.enabled turned on'
      : 'assistants: whatsapp_bot.enabled already on',
  );
}
