import type { DataSource } from 'typeorm';
import { returnedRows } from '../front-door/hub-events';
import {
  oldIdeaBody,
  oldIdeaRef,
  oldProjectBody,
  staysBehind,
  withCheck,
  type OldIdeaPick,
  type OldIdeaRow,
} from './old-ideas.rules';
import { OldRoadmapReader, type ReadQuery } from './old-roadmap.reader';

export interface OldIdeaNote {
  code: string;
  turn: number;
  authorUserId: number | null;
  writtenAt: Date;
  body: string;
}

export interface OldIdeasReport {
  /** What came in, or would. */
  notes: OldIdeaNote[];
  /** Brought in by an earlier run: left as they are. */
  already: string[];
  leftBehind: { code: string; why: string }[];
}

const ROWS = `
  SELECT o."id", o."code", o."type", o."stage", o."stageOverride", o."reviewState", o."source", u."id" AS "createdBy",
         o."createdAt" AT TIME ZONE 'UTC' AS "createdAt",
         COALESCE(o."builderSessionId", p."id") AS "sessionId",
         EXISTS (SELECT 1 FROM "product_hub_opportunities" h WHERE upper(h."code") = upper(o."code")) AS "inHub"
    FROM "roadmap_opportunities" o
    LEFT JOIN "users" u ON u."id" = o."createdBy"
    LEFT JOIN LATERAL (
      SELECT b."id" FROM "builder_sessions" b
       WHERE b."kind" = 'plan' AND b."deletedAt" IS NULL
         AND b."plan"->>'opportunityId' = o."id"::text
       ORDER BY b."createdAt" DESC LIMIT 1
    ) p ON o."builderSessionId" IS NULL
   WHERE o."deletedAt" IS NULL AND o."code" = ANY($1::text[])`;

/**
 * Ideas the old Roadmap shows as Building (`ideaStage`): set by hand, or, with no stage set by
 * hand, a plan or a Builder run that got that far, or a linked pull request.
 */
const BUILDING = `
  SELECT o."code" FROM "roadmap_opportunities" o
    LEFT JOIN "builder_sessions" s ON s."id" = o."builderSessionId"
   WHERE o."deletedAt" IS NULL AND o."type" = 'idea' AND o."stage" NOT IN ('released', 'archived')
     AND COALESCE(o."reviewState", '') <> 'declined'
     AND CASE WHEN o."stageOverride" IS NOT NULL THEN o."stageOverride" = 'building' ELSE
           COALESCE(o."planStage", '') = 'building' OR COALESCE(s."lastRunSequence", 0) > 0
           OR EXISTS (SELECT 1 FROM "item_linked_prs" p WHERE p."opportunityId" = o."id") END
   ORDER BY 1`;

export const buildingIdeas = async (
  ds: Pick<DataSource, 'query'>,
): Promise<string[]> =>
  (await ds.query(BUILDING)).map((r: { code: string }) => r.code);

/**
 * Brings the picked ideas in as notes, once each: a run that stopped half way, or is run again,
 * adds only what is missing. The old Roadmap is read inside a READ ONLY transaction, so Postgres
 * itself refuses any change to it. Without `apply` it only says what it would do.
 */
export async function importOldIdeas(
  ds: Pick<DataSource, 'createQueryRunner'>,
  picks: OldIdeaPick[],
  apply: boolean,
): Promise<OldIdeasReport> {
  const report: OldIdeasReport = { notes: [], already: [], leftBehind: [] };
  const q = ds.createQueryRunner();
  await q.connect();
  try {
    await q.startTransaction('REPEATABLE READ');
    try {
      await q.query('SET TRANSACTION READ ONLY');
      const read: ReadQuery = (sql, params) => q.query(sql, params);
      const rows: OldIdeaRow[] = await read(ROWS, [
        picks.flatMap((p) => p.codes),
      ]);
      const byCode = new Map(rows.map((r) => [r.code, r]));
      const refs: { sourceRef: string }[] = await read(
        `SELECT "sourceRef" FROM "product_hub_notes" WHERE "sourceRef" = ANY($1::text[])`,
        [picks.map((p) => oldIdeaRef(p.codes[0]))],
      );
      const done = new Set(refs.map((r) => r.sourceRef));
      const reader = new OldRoadmapReader(null as unknown as DataSource);
      for (const pick of picks) {
        const items: OldIdeaRow[] = [];
        for (const code of pick.codes) {
          const why = staysBehind(byCode.get(code));
          if (why) report.leftBehind.push({ code, why });
          else items.push(byCode.get(code)!);
        }
        if (!items.length) continue;
        const code = pick.codes[0];
        if (done.has(oldIdeaRef(code))) {
          report.already.push(code);
          continue;
        }
        const material = [];
        for (const i of items) material.push(await reader.material(i, read));
        report.notes.push({
          code,
          turn: pick.turn,
          authorUserId: items[0].createdBy,
          writtenAt: items[0].createdAt,
          body: withCheck(
            pick.title
              ? oldProjectBody(pick.title, material)
              : oldIdeaBody(material[0]),
            pick,
          ),
        });
      }
      await q.commitTransaction();
    } catch (e) {
      await q.rollbackTransaction();
      throw e;
    }
    if (apply) {
      await q.startTransaction();
      try {
        const added: OldIdeaNote[] = [];
        for (const n of report.notes) {
          // No author: the old Roadmap's own agent wrote it, and no person is behind it.
          const out: unknown = await q.query(
            `INSERT INTO "product_hub_notes" ("source", "authorUserId", "body", "input", "sourceRef",
                    "writtenAt", "oldRoadmapCode", "agentTurn")
             VALUES ($1, $2, $3, 'typed', $4, $5, $6, $7)
             ON CONFLICT ("sourceRef") WHERE "sourceRef" IS NOT NULL DO NOTHING
             RETURNING "id"`,
            [
              n.authorUserId ? 'person' : 'pm_agent',
              n.authorUserId,
              n.body,
              oldIdeaRef(n.code),
              n.writtenAt,
              n.code,
              n.turn,
            ],
          );
          if (returnedRows(out).length) added.push(n);
          else report.already.push(n.code);
        }
        report.notes = added;
        await q.commitTransaction();
      } catch (e) {
        await q.rollbackTransaction();
        throw e;
      }
    }
  } finally {
    await q.release();
  }
  return report;
}
