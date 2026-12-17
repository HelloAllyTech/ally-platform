import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * FX17 B2 (M12-1): before FX17, setup kept a bot's safety pack on its draft and only publish
 * copied it to `chatbots.safety_pack`, so a bot still in setup (or staged, never live) had no
 * pack on its own row and the row's privacy default never fired: a new mental-health bot ran at
 * Standard, not Strict.
 *
 * For every bot whose row has no pack and whose open draft has one, this copies the draft's pack
 * to the row. The row's trigger (`chatbots_privacy_follows_pack`) then moves privacy to the pack's
 * default, which it does only while privacy is still at the no-pack default (Standard). A bot whose
 * privacy a builder set by hand (an `ai_settings` row in `billing_audit`) keeps it: its privacy is
 * put back after the copy.
 *
 * Every bot it changes is printed (id, pack, privacy before and after), so the run lists what it
 * changed. Versions are the packs' versions when this was written (frozen here, as migrations are).
 */
const PACK_VERSIONS: Record<string, number> = {
  mental_health: 2,
  medical: 4,
  pharmacy: 2,
  minors: 2,
  legal_financial: 2,
  care_team_internal: 1,
  standard: 1,
};

export class BackfillBotSafetyPack1996130000000 implements MigrationInterface {
  name = 'BackfillBotSafetyPack1996130000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    const versions = JSON.stringify(PACK_VERSIONS);
    const rows: {
      id: string;
      pack: string;
      before: string;
      after: string;
      kept: boolean;
    }[] = await queryRunner.query(
      `WITH chosen AS (
         SELECT DISTINCT ON (d.chatbot_id)
                d.chatbot_id,
                COALESCE(d.draft_config->>'safetyPackId', d.safety_pack) AS pack
           FROM bot_drafts d
          WHERE d.chatbot_id IS NOT NULL
            AND d.status <> 'abandoned'
            AND COALESCE(d.draft_config->>'safetyPackId', d.safety_pack) IS NOT NULL
          ORDER BY d.chatbot_id, d."updatedAt" DESC
       ),
       target AS (
         SELECT c.id, ch.pack, c.privacy_level AS before,
                EXISTS (
                  SELECT 1 FROM billing_audit a
                   WHERE a."subjectType" = 'chatbot'
                     AND a."subjectId" = c.id::text
                     AND a.action = 'ai_settings'
                ) AS kept
           FROM chatbots c
           JOIN chosen ch ON ch.chatbot_id = c.id
          WHERE c.safety_pack IS NULL
            AND ($1::jsonb ? ch.pack)
            FOR UPDATE OF c
       ),
       moved AS (
         UPDATE chatbots c
            SET safety_pack = t.pack,
                safety_pack_version = ($1::jsonb ->> t.pack)::int
           FROM target t
          WHERE c.id = t.id
         RETURNING c.id, c.privacy_level AS after
       )
       SELECT t.id, t.pack, t.before, m.after, t.kept
         FROM target t JOIN moved m ON m.id = t.id
        ORDER BY t.id`,
      [versions],
    );
    for (const row of rows.filter((r) => r.kept && r.after !== r.before)) {
      // Not a pack write: the builder's own privacy, put back (the trigger fires only on the pack).
      await queryRunner.query(
        `UPDATE chatbots SET privacy_level = $2 WHERE id = $1`,
        [row.id, row.before],
      );
      row.after = row.before;
    }
    console.log(
      `BackfillBotSafetyPack: ${rows.length} bot(s) given their draft's pack`,
    );
    for (const row of rows) {
      console.log(
        `  ${row.id}  ${row.pack}  privacy ${row.before} -> ${row.after}${row.kept ? ' (kept: set by a builder)' : ''}`,
      );
    }
  }

  public async down(): Promise<void> {
    // Nothing to undo safely: the pack is the bot's own from here on, and FX17's code writes it
    // there. Rolling back the code leaves these packs correct for publish to write again.
  }
}
