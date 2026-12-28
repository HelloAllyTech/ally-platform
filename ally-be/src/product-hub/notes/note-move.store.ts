import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { returnedRows } from '../front-door/hub-events';
import {
  OLD_PRD_LABEL,
  oldPrdBody,
  oldPrdSections,
  type OldPrdSections,
} from '../old-roadmap/old-roadmap-prd.rules';
import { ideaText, isEndPerson } from '../old-roadmap/old-roadmap-import.rules';
import {
  OldRoadmapReader,
  type OldRoadmapRow,
} from '../old-roadmap/old-roadmap.reader';
import { SqlOpportunityTx } from '../opportunities/opportunities.store';

export const NOTE_MOVE_STORE = Symbol('NOTE_MOVE_STORE');

/** The old item as it is now: its own words, and its PRD and brief as the Hub's sections. */
export interface MovedItem {
  code: string;
  title: string;
  words: string;
  prd: OldPrdSections;
  writtenAt: Date;
}

export interface NoteMoveStorePort {
  /** The old Roadmap's item, read only; null when it is gone, a bug, or an app user's own report. */
  item(code: string): Promise<MovedItem | null>;
  /**
   * Makes the Opportunity, in To build, under the old number. Null when the note was moved, or the
   * number taken, a moment before. The old item and the note's words are not changed.
   */
  move(input: {
    /** Null for one being built, which never came in as a note: nobody is told, and it shows as Building. */
    noteId: string | null;
    item: MovedItem;
    by: number;
    leaderUserId: number;
  }): Promise<{ code: string; ideaId: string; opportunityId: string } | null>;
}

@Injectable()
export class NoteMoveStore implements NoteMoveStorePort {
  constructor(private readonly db: DataSource) {}

  async item(code: string): Promise<MovedItem | null> {
    return this.db.transaction(async (m) => {
      // Postgres itself refuses any change to the old Roadmap here.
      await m.query('SET TRANSACTION READ ONLY');
      const read = (sql: string, params?: unknown[]) => m.query(sql, params);
      const reader = new OldRoadmapReader(this.db);
      const [row]: Pick<
        OldRoadmapRow,
        'id' | 'code' | 'title' | 'source' | 'sessionId' | 'type'
      >[] = await read(
        `SELECT o."id", o."code", o."type", o."source",
                split_part(o."description", E'\\n', 1) AS "title",
                COALESCE(o."builderSessionId", (
                  SELECT b."id" FROM "builder_sessions" b
                   WHERE b."kind" = 'plan' AND b."deletedAt" IS NULL
                     AND b."plan"->>'opportunityId' = o."id"::text
                   ORDER BY b."createdAt" DESC LIMIT 1)) AS "sessionId"
           FROM "roadmap_opportunities" o
          WHERE o."code" = $1 AND o."deletedAt" IS NULL`,
        [code],
      );
      if (!row || row.type === 'bug' || isEndPerson(row.source)) return null;
      const material = await reader.material(row, read);
      return {
        code: row.code,
        ...ideaText(row, material.description),
        prd: oldPrdSections(material),
        writtenAt: new Date(),
      };
    });
  }

  async move({
    noteId,
    item,
    by,
    leaderUserId,
  }: Parameters<NoteMoveStorePort['move']>[0]) {
    return this.db.transaction(async (m) => {
      if (!noteId) {
        const [there] = await m.query(
          `SELECT 1 FROM "product_hub_opportunities" WHERE upper("code") = upper($1)`,
          [item.code],
        );
        if (there) return null;
      }
      const taken =
        noteId &&
        (await m.query(
          `UPDATE "product_hub_notes" n SET "movedAt" = now(), "movedBy" = $2
          WHERE n."id" = $1 AND n."movedAt" IS NULL AND n."withdrawnAt" IS NULL
            AND NOT EXISTS (SELECT 1 FROM "product_hub_opportunities" o
                             WHERE upper(o."code") = upper(n."oldRoadmapCode"))
          RETURNING n."authorUserId"`,
          [noteId, by],
        ));
      const [note] = returnedRows<{ authorUserId: number | null }>(taken);
      if (noteId && !note) return null;
      // Its own idea, not the old Roadmap's copy of it: the Hub owns this one from here.
      const ideas = await m.query(
        `INSERT INTO "product_hub_ideas"
           ("kind", "status", "words", "source", "title", "ownerUserId", "state", "readyForInterviewAt")
         VALUES ('idea', 'ready_for_interview', $1, 'typed', $2, $3, 'opportunity', now())
         RETURNING "id"`,
        [
          item.words,
          item.title,
          note?.authorUserId ?? (noteId ? by : leaderUserId),
        ],
      );
      const ideaId = returnedRows<{ id: string }>(ideas)[0].id;
      const now = new Date();
      const tx = new SqlOpportunityTx(m, ideaId);
      const row = await tx.insert(item.code, now);
      await tx.event(row.id, 'generated', by, {
        pieces: [],
        manual: true,
        fromOldRoadmap: true,
        ...(noteId ? { noteId } : {}),
      });
      await tx.update(row.id, {
        leaderUserId,
        leaderChosenBy: by,
        leaderChosenAt: now,
        stageOverride: noteId ? 'accepted' : 'building',
        stageOverrideBy: by,
        stageOverrideAt: now,
      });
      const keys = Object.keys(item.prd);
      if (keys.length)
        await m.query(
          `INSERT INTO "product_hub_prd_versions"
             ("ideaId", "version", "status", "trigger", "label", "body", "sectionsWritten", "author",
              "writtenAt", "changeSummary")
           VALUES ($1, 1, 'written', 'edited', $2::varchar, $3::jsonb, $4::text[], 'hub', now(),
                   $2::varchar)`,
          [
            ideaId,
            OLD_PRD_LABEL,
            JSON.stringify(oldPrdBody(item.prd, item.writtenAt)),
            keys,
          ],
        );
      const made = { code: item.code, ideaId, opportunityId: row.id };
      if (!noteId) return made;
      await m.query(
        `UPDATE "product_hub_notes" SET "movedOpportunityId" = $2 WHERE "id" = $1`,
        [noteId, row.id],
      );
      // A proposal that rests on this note alone would ask for the same thing again.
      const alone = await m.query(
        `UPDATE "product_hub_generated_drafts" g
            SET "state" = 'lapsed', "dropReason" = 'moved_to_roadmap', "updatedAt" = now()
          WHERE g."state" IN ('candidate', 'later', 'waiting', 'asking', 'with_owner')
            AND EXISTS (SELECT 1 FROM "product_hub_draft_signals" s
                         WHERE s."draftId" = g."id" AND s."noteId" = $1)
            AND NOT EXISTS (SELECT 1 FROM "product_hub_draft_signals" s
                             WHERE s."draftId" = g."id" AND s."noteId" IS NOT NULL
                               AND s."noteId" <> $1)
          RETURNING g."id"`,
        [noteId],
      );
      const drafts = returnedRows<{ id: string }>(alone).map((d) => d.id);
      if (drafts.length)
        await m.query(
          `UPDATE "product_hub_owner_decisions" SET "status" = 'withdrawn', "updatedAt" = now()
            WHERE "generatedDraftId" = ANY($1::uuid[]) AND "status" = 'waiting'`,
          [drafts],
        );
      if (leaderUserId !== by)
        await tx.notify({
          userId: leaderUserId,
          kind: 'leading',
          ideaId,
          questionId: null,
          actorUserId: by,
          opportunityId: row.id,
          text: `You lead ${item.code} "${item.title}". You choose how it's built and own the result.`,
        });
      return made;
    });
  }
}
