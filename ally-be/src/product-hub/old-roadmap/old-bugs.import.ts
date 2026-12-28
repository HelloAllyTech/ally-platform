import type { DataSource } from 'typeorm';
import { queueReportedBug } from 'src/bug-hunter-approvals/util/queue-reported-bug';
import { repoForSurface } from 'src/product-roadmap/util/bug-report-brief.util';

export interface OldBugsReport {
  /** What went to Bug Hunter, or would. */
  queued: { code: string; title: string }[];
  /** Asked for, but not brought in. */
  leftBehind: { code: string; why: string }[];
}

interface OldBugRow {
  id: string;
  code: string;
  type: string;
  description: string;
  createdBy: number | null;
  createdAt: Date;
  surface: string | null;
  open: boolean;
  queued: boolean;
}

const ROWS = `
  SELECT o."id", o."code", o."type", o."description", o."createdBy",
         o."createdAt" AT TIME ZONE 'UTC' AS "createdAt",
         o."reporterContext"->>'surface' AS "surface",
         o."stage" NOT IN ('released', 'archived')
           AND COALESCE(o."stageOverride", '') NOT IN ('released', 'archived', 'not_pursuing') AS "open",
         EXISTS (SELECT 1 FROM bughunter.bugs b WHERE b.signal_key = 'reported:' || o."id"::text) AS "queued"
    FROM "roadmap_opportunities" o
   WHERE o."deletedAt" IS NULL AND o."code" = ANY($1::text[])
   ORDER BY o."createdAt"`;

/** The codes on the list, once each. Throws on anything that isn't one. */
export const readBugCodes = (input: unknown): string[] => {
  if (!Array.isArray(input) || !input.length)
    throw new Error('Give a list of codes, like ["OPP-0001"].');
  for (const c of input)
    if (typeof c !== 'string' || !/^OPP-\d{4,}$/.test(c))
      throw new Error(`Not a code: ${JSON.stringify(c)}`);
  return [...new Set(input as string[])];
};

/**
 * Sends open bugs the old Roadmap still holds to Bug Hunter, where the Hub's Bugs tab reads them
 * (12-28). Each goes once, with the day it was reported. The old Roadmap isn't written to.
 */
export async function importOldBugs(
  ds: Pick<DataSource, 'query'>,
  codes: string[],
  apply: boolean,
): Promise<OldBugsReport> {
  const rows: OldBugRow[] = await ds.query(ROWS, [codes]);
  const found = new Map(rows.map((r) => [r.code, r]));
  const leftBehind: OldBugsReport['leftBehind'] = [];
  for (const code of codes) {
    const r = found.get(code);
    const why = !r
      ? 'not on the old Roadmap'
      : r.type !== 'bug'
        ? 'not a bug'
        : !r.open
          ? 'closed on the old Roadmap'
          : r.queued
            ? 'already in Bug Hunter'
            : null;
    if (why) leftBehind.push({ code, why });
  }
  const left = new Set(leftBehind.map((l) => l.code));
  const queued: OldBugsReport['queued'] = [];
  for (const r of rows) {
    if (left.has(r.code)) continue;
    const isNew =
      !apply ||
      (await queueReportedBug(ds, {
        opportunityId: r.id,
        description: r.description,
        repo: repoForSurface(r.surface),
        reporterUserId: r.createdBy,
        reportedAt: r.createdAt,
      }));
    if (isNew)
      queued.push({
        code: r.code,
        title: r.description.trim().split('\n')[0].slice(0, 80),
      });
    else leftBehind.push({ code: r.code, why: 'already in Bug Hunter' });
  }
  return { queued, leftBehind };
}
