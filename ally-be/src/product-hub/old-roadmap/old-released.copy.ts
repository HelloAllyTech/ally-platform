import { DataSource } from 'typeorm';
import {
  factsHash,
  ideaText,
  importOwner,
  isEndPerson,
  stateFor,
  textHash,
} from './old-roadmap-import.rules';
import { OldRoadmapImportStore } from './old-roadmap-import.store';
import { oldPrdSections } from './old-roadmap-prd.rules';
import { OldRoadmapReader } from './old-roadmap.reader';
import { decideLanding, hubTypeKey } from './old-roadmap.rules';

/** The refresh's `model` when nothing is graded: a released item never is. */
const NO_MODEL = 'none';

export interface ReleasedCopyReport {
  copied: { code: string; title: string }[];
  already: string[];
  leftBehind: { code: string; why: string }[];
}

/** `["OPP-0001"]` from stdin: upper-cased, each once. Anything else is refused. */
export function readCodes(input: unknown): string[] {
  if (
    !Array.isArray(input) ||
    !input.length ||
    !input.every((c) => typeof c === 'string' && /^OPP-\d+$/i.test(c.trim()))
  )
    throw new Error('Expected a JSON list of codes, like ["OPP-0001"].');
  return [...new Set(input.map((c: string) => c.trim().toUpperCase()))];
}

/**
 * Copies only the released items named by `codes` into the Hub as Opportunities, under the same
 * numbers (12-30). The full copy (`OldRoadmapImportService`) has no way to take a few: it would also
 * bring everything else left behind, and close imports missing from its list. This uses the same
 * reads (inside a READ ONLY transaction), rules and tables, so a later refresh knows these items.
 * Without `apply` it only says what it would do. Safe to run again: each comes in once.
 */
export async function copyOldReleased(
  ds: DataSource,
  codes: string[],
  apply: boolean,
  now = new Date(),
): Promise<ReleasedCopyReport> {
  const store = new OldRoadmapImportStore(ds);
  const reader = new OldRoadmapReader(ds);
  const rows = new Map(
    (await store.readOnly((q) => reader.listItems(q))).map((r) => [
      r.code.toUpperCase(),
      r,
    ]),
  );
  const imported = new Set((await store.imports()).map((i) => i.oldItemId));
  const types = await store.typeIds();
  const owners = await store.owners(
    codes.flatMap((c) => {
      const row = rows.get(c);
      return row ? [row.ownerUserId ?? 0, row.createdBy] : [];
    }),
  );

  const report: ReleasedCopyReport = {
    copied: [],
    already: [],
    leftBehind: [],
  };
  const ready: {
    row: NonNullable<ReturnType<typeof rows.get>>;
    owner: number;
  }[] = [];
  const taken = (code: string) =>
    store.readOnly(async (q) => {
      const [hit] = await q(
        `SELECT 1 FROM "product_hub_opportunities" WHERE upper("code") = $1`,
        [code],
      );
      return !!hit;
    });
  for (const code of codes) {
    const row = rows.get(code);
    const leave = (why: string) => report.leftBehind.push({ code, why });
    if (!row) {
      leave('not on the old Roadmap');
      continue;
    }
    if (imported.has(row.id) || (await taken(code))) {
      report.already.push(code);
      continue;
    }
    if (row.type === 'bug') {
      leave('a bug');
      continue;
    }
    if (decideLanding(row.facts, now).reason !== 'released') {
      leave('not released');
      continue;
    }
    const owner = importOwner(
      row,
      (id) => owners.users.has(id),
      owners.productOwnerUserId,
    );
    if (owner === null) leave('no owner who is a person');
    else ready.push({ row, owner });
  }
  if (!apply || !ready.length) {
    report.copied = ready.map(({ row }) => ({
      code: row.code,
      title: row.title,
    }));
    return report;
  }

  // Every import row names the refresh that wrote it, so this run is one too.
  const refreshId = await store.insertRefresh({
    trigger: 'manual',
    startedBy: null,
    reviewRunId: null,
    model: NO_MODEL,
    capUsd: 0,
    itemCount: ready.length,
  });
  try {
    for (const { row, owner } of ready) {
      const material = await store.readOnly((q) => reader.material(row, q));
      const text = ideaText(row, material.description);
      const state = stateFor('opportunity');
      await store.write(null, async (tx) => {
        const ideaId = await tx.insertIdea({
          ...text,
          state,
          typeId: types.get(hubTypeKey(row.type)) ?? null,
          ownerUserId: owner,
          oldRoadmapCode: row.code,
        });
        // The old number, inserted as it is; the unique code refuses a second one.
        await tx.pieces(ideaId).opportunity().insert(row.code, now);
        await tx.savePrd(
          ideaId,
          isEndPerson(row.source) ? {} : oldPrdSections(material),
          row.facts.lastTouchedAt,
        );
        await tx.upsertImport({
          oldItemId: row.id,
          code: row.code,
          ideaId,
          landing: 'opportunity',
          landedState: state,
          factsHash: factsHash(row, 'opportunity'),
          lastTouchedAt: row.facts.lastTouchedAt,
          textHash: textHash(text.title, text.words),
          gradedHash: null,
          verdicts: [],
          costUsd: 0,
          refreshId,
        });
      });
      await store.addCounts(refreshId, { added: 1 }, 0);
      report.copied.push({ code: row.code, title: row.title });
    }
  } catch (error) {
    await store.finish(refreshId, 'failed');
    throw error;
  }
  await store.finish(refreshId, 'done');
  return report;
}
