import type { EntityManager } from 'typeorm';
import type { PackChange } from '../../chatbot/entity/chatbot.entity';
import { packFor } from './safety-packs';
import { syncDraftPack } from './sync-draft-pack';

type Manager = Pick<EntityManager, 'query'>;

/**
 * FX17 B: the bot's own row is the one home for its safety pack. Every pack choice (setup's
 * classification, the owner's correction in setup or Settings, a template's stricter pack, a
 * release's fix) writes `chatbots.safety_pack` here, at the moment it is chosen, never only at
 * publish. The row's trigger (`chatbots_privacy_follows_pack`) then sets the privacy default
 * (Strict for health packs) unless someone has changed it.
 *
 * `packChange` is kept on the bot's rules when given (who moved it, and the reason when less
 * strict). A routes spec (`bot-pack.writers.spec.ts`) fails when anything else writes the pack.
 */
export async function writeBotPack(
  manager: Manager,
  chatbotId: string,
  packId: string,
  change?: PackChange | null,
  userId?: number | null,
): Promise<void> {
  const pack = packFor(packId);
  if (!pack) throw new Error(`Unknown safety pack ${packId}`);
  await manager.query(
    `UPDATE chatbots
        SET safety_pack = $2,
            safety_pack_version = $3,
            rules = CASE WHEN $4::jsonb IS NULL THEN rules
                         ELSE jsonb_set(COALESCE(rules, '{"never":[]}'::jsonb), '{packChange}', $4::jsonb) END,
            updated_by = COALESCE($5, updated_by),
            "updatedAt" = now()
      WHERE id = $1`,
    [
      chatbotId,
      pack.id,
      pack.version,
      change ? JSON.stringify(change) : null,
      userId ?? null,
    ],
  );
}

/**
 * A pack chosen on the bot (Settings, a template, a release): the bot's row, and its working
 * copy in step, in the caller's transaction. Publishing writes the working copy's pack, so
 * without the second write the next Go live put the old pack back (TF1 S3).
 */
export async function setBotPack(
  manager: Manager,
  chatbotId: string,
  packId: string,
  change: PackChange | null,
  userId?: number | null,
): Promise<void> {
  await writeBotPack(manager, chatbotId, packId, change, userId);
  await syncDraftPack(manager, chatbotId, packId, change);
}
