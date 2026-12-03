import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * The PM Agent files its recommendations to the Roadmap on creation (docs/pm-agent.md,
 * "Filing to the roadmap"): they no longer wait in the agent's "Suggested drafts" feed for a
 * person to accept them. New cards are filed by the persister; this files the ones already
 * waiting, once.
 *
 * Data only, no schema change:
 *  - every `open` recommendation with a roadmap entry (`payload.opportunity`) becomes `queued`,
 *    with a `pm_agent_card_events` row for the move, as every transition writes one;
 *  - each gets its `file_roadmap` outbox row, due now, created by 0 (PM_PLATFORM_USER_ID: no
 *    person accepted it). The running outbox worker (every 30 s) files it after deploy, the same
 *    way it files a card the persister wrote, and the reconcile then learns from the Owner's
 *    review of the idea instead of from an accept.
 *
 * `decidedBy` stays NULL: that is how the worker tells an auto-filed card from an accepted one.
 * An open recommendation with no roadmap entry cannot be filed and is left as it is (migration
 * 1982100000100 already expired those). Questions stay open for a person to answer.
 *
 * Idempotent: a second run finds no open recommendation to move. A card with an outbox row left
 * over from an earlier accept that was undone has that row reset to pending (as the repository's
 * Retry does), never a second row: UNIQUE ("cardId", "action") holds.
 */
export class PmAgentAutoFileOpenCards1992400000000 implements MigrationInterface {
  name = 'PmAgentAutoFileOpenCards1992400000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `WITH moved AS (
         SELECT id, version FROM "pm_agent_cards"
          WHERE "status" = 'open' AND "kind" = 'recommendation' AND "payload" ? 'opportunity'
          FOR UPDATE
       ), updated AS (
         UPDATE "pm_agent_cards" c
            SET "status" = 'queued', "undoUntil" = NULL, "updatedAt" = now()
           FROM moved
          WHERE c.id = moved.id AND c."status" = 'open'
         RETURNING c.id, c.version
       ), events AS (
         INSERT INTO "pm_agent_card_events"
                ("cardId", "type", "fromStatus", "toStatus", "cardVersion", "actorUserId", "detail")
         SELECT updated.id, 'auto_filed', 'open', 'queued', updated.version, NULL,
                jsonb_build_object(
                  'reason', 'Recommendations are filed to the Roadmap without waiting for an accept.'::text,
                  'autoFiled', true,
                  'migration', '1992400000000'
                )
           FROM updated
       )
       INSERT INTO "pm_agent_outbox"
              ("cardId", "action", "status", "step", "dueAt", "attempts", "createdBy")
       SELECT updated.id, 'file_roadmap', 'pending', 'file_roadmap', now(), 0, 0
         FROM updated
       ON CONFLICT ("cardId", "action") DO UPDATE
         SET "status" = 'pending', "step" = 'file_roadmap', "dueAt" = now(), "attempts" = 0,
             "lastError" = NULL, "lockedUntil" = NULL, "createdBy" = 0, "updatedAt" = now()`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    // Best effort: a card already filed is on the Roadmap and stays there. One this migration
    // moved that the worker has not yet taken goes back to the feed, and its row is removed.
    await queryRunner.query(
      `WITH back AS (
         SELECT c.id FROM "pm_agent_cards" c
           JOIN "pm_agent_outbox" o
             ON o."cardId" = c.id AND o."action" = 'file_roadmap' AND o."status" = 'pending'
          WHERE c."status" = 'queued' AND c."decidedBy" IS NULL
            AND EXISTS (
              SELECT 1 FROM "pm_agent_card_events" e
               WHERE e."cardId" = c.id AND e."type" = 'auto_filed'
                 AND e."detail"->>'migration' = '1992400000000'
            )
       ), deleted AS (
         DELETE FROM "pm_agent_outbox" o USING back
          WHERE o."cardId" = back.id AND o."action" = 'file_roadmap' AND o."status" = 'pending'
         RETURNING o."cardId"
       )
       UPDATE "pm_agent_cards" c
          SET "status" = 'open', "updatedAt" = now()
         FROM deleted
        WHERE c.id = deleted."cardId" AND c."status" = 'queued'`,
    );
  }
}
