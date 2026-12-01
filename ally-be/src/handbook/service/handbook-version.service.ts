import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DataSource, EntityManager, In } from 'typeorm';
import { HandbookChapterVersion } from '../entity/handbook-chapter-version.entity';
import { HandbookNode } from '../entity/handbook-node.entity';
import { HandbookRunIssue } from '../entity/handbook-run.entity';
import { HandbookVersionNode } from '../entity/handbook-version-node.entity';
import { HandbookVersion } from '../entity/handbook-version.entity';
import {
  HandbookChangeGrade,
  HandbookGateCode,
  HandbookNodeStatus,
  HandbookNodeType,
  HandbookVersionStatus,
  HandbookWriteKind,
} from '../enum/handbook.enum';
import { checkChapter, gateCodes } from '../util/chapter.util';
import { OutlineNode, startPath, validateOutline } from '../util/outline.util';
import {
  diffSnapshots,
  restoreGrade,
  sameSnapshot,
  SnapshotRow,
  summarise,
} from '../util/run.util';
import {
  mergedChapterIds,
  redirectsFor,
  redirectTarget,
  snapshotPaths,
} from '../util/restructure.util';
import { HandbookTreeService, queryRows } from './handbook-tree.service';

export interface CheckResult {
  rows: SnapshotRow[];
  issues: HandbookRunIssue[];
}

export interface VersionRowView {
  id: string;
  number: number;
  status: HandbookVersionStatus;
  publishedAt: string | null;
  summary: { added: number; updated: number; merged: number; removed: number };
  costUsd: number | null;
  restoredFrom: number | null;
}

export interface VersionReviewView extends VersionRowView {
  changes: {
    kind: 'added' | 'updated' | 'merged' | 'removed';
    nodeId: string;
    title: string;
    grade: HandbookChangeGrade | null;
    whatChanged: string | null;
  }[];
}

/** `// COPY: needs approval` — the reader-facing line on a restored chapter. */
export const RESTORED_WHAT_CHANGED =
  'Restored to an earlier version of this chapter.';

/**
 * Versions (plans/book-ai §4, §7.7, §7.10): the quality gates, draft snapshots, the atomic publish
 * switch and restore. A restore is always a NEW version and never lowers a revision.
 *
 * "Exactly one published version per book" and "one revision number per chapter" are database
 * constraints (partial unique index, UNIQUE (node_id, revision)), not just checks here, so a race
 * cannot break them [BL-0006].
 */
@Injectable()
export class HandbookVersionService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly tree: HandbookTreeService,
  ) {}

  // ── Quality gates (§7.7): hold, don't fail ──────────────────────────────────────────────────

  /**
   * The working tree as it would be published, and everything that should hold it. Free: code
   * only. A chapter the admin has hidden is exempt from the chapter gates (hiding is the fast way
   * past one bad chapter); tree-level limits still apply.
   */
  async check(handbookId: string, bookSlug: string): Promise<CheckResult> {
    const tree = await this.tree.activeTree(handbookId);
    const chapters = tree.filter((n) => n.type === HandbookNodeType.CHAPTER);
    const latest = await this.tree.latestVersions(chapters.map((c) => c.id));
    const hidden = new Set(tree.filter((n) => n.hidden).map((n) => n.id));
    const paths = HandbookTreeService.paths(tree);
    const linkable = new Set(chapters.map((c) => paths.get(c.id)!));
    const noteText = new Map(
      queryRows<{ id: string; text: string }>(
        await this.dataSource.query(
          `SELECT "id", "text" FROM "handbook_notes" WHERE "handbook_id" = $1`,
          [handbookId],
        ),
      ).map((r) => [r.id, r.text]),
    );

    const issues: HandbookRunIssue[] = validateOutline(tree).filter(
      (i) =>
        !(
          i.nodeId &&
          hidden.has(i.nodeId) &&
          i.code === HandbookGateCode.TOO_FEW_KEY_POINTS
        ),
    );
    for (const c of chapters) {
      if (hidden.has(c.id)) continue;
      const cv = latest.get(c.id);
      if (!cv) {
        issues.push({
          code: HandbookGateCode.MISSING_CHAPTER,
          nodeId: c.id,
          title: c.title,
        });
        continue;
      }
      const problems = checkChapter(
        {
          inShort: cv.inShort,
          bodyMd: cv.bodyMd,
          takeaways: cv.takeaways,
          glossary: cv.glossary,
        },
        {
          bookSlug,
          linkablePaths: linkable,
          noteTexts: cv.noteIds
            .map((id) => noteText.get(id))
            .filter(Boolean) as string[],
        },
      );
      for (const code of gateCodes(problems)) {
        issues.push({ code, nodeId: c.id, title: c.title });
      }
    }

    const rows: SnapshotRow[] = tree.map((n) => ({
      nodeId: n.id,
      parentId: n.parentId,
      type: n.type,
      slug: n.slug,
      title: n.title,
      position: n.position,
      level: n.level,
      prerequisiteIds: n.prerequisiteIds,
      chapterVersionId:
        n.type === HandbookNodeType.CHAPTER
          ? (latest.get(n.id)?.id ?? null)
          : null,
    }));
    return { rows, issues };
  }

  /** Whether `rows` would show readers exactly what the published version shows. */
  async sameAsPublished(
    handbookId: string,
    rows: SnapshotRow[],
  ): Promise<HandbookVersion | null> {
    const pub = await this.tree.published(handbookId);
    if (!pub) return null;
    return sameSnapshot(await this.tree.snapshot(pub.id), rows) ? pub : null;
  }

  /** A draft snapshot for a run (replacing any earlier draft of the same run, never published). */
  async createDraft(
    handbookId: string,
    runId: string,
    rows: SnapshotRow[],
  ): Promise<HandbookVersion> {
    return this.dataSource.transaction(async (m) => {
      await m.query(`SELECT 1 FROM "handbooks" WHERE "id" = $1 FOR UPDATE`, [
        handbookId,
      ]);
      await m.delete(HandbookVersion, {
        handbookId,
        runId,
        status: HandbookVersionStatus.DRAFT,
      });
      const pub = await this.tree.published(handbookId, m);
      const prevRows = pub ? await this.tree.snapshot(pub.id, m) : null;
      const merged = mergedChapterIds(
        prevRows,
        rows,
        await this.mergedInto(m, handbookId),
      );
      return this.insertVersion(m, handbookId, rows, {
        runId,
        previousVersionId: pub?.id ?? null,
        summary: summarise(diffSnapshots(prevRows, rows, merged)),
        status: HandbookVersionStatus.DRAFT,
      });
    });
  }

  private async insertVersion(
    m: EntityManager,
    handbookId: string,
    rows: SnapshotRow[],
    v: Partial<HandbookVersion>,
  ): Promise<HandbookVersion> {
    const [{ next }] = await m.query(
      `SELECT coalesce(max("number"), 0) + 1 AS next FROM "handbook_versions" WHERE "handbook_id" = $1`,
      [handbookId],
    );
    const version = await m.save(
      m.create(HandbookVersion, { ...v, handbookId, number: Number(next) }),
    );
    for (let i = 0; i < rows.length; i += 500) {
      await m.insert(
        HandbookVersionNode,
        rows.slice(i, i + 500).map((r) => ({ ...r, versionId: version.id })),
      );
    }
    return version;
  }

  /**
   * The atomic switch: the old published version becomes superseded and this one published, in
   * one transaction under a book row lock. Also rebuilds the Start here path and records which
   * documents are now accounted for: those with a key point in this version, and those the run
   * considered (`consideredSourceIds`) even though all their key points are waiting in the orphan
   * pool. Publishing while the book is Hidden is allowed; readers simply see nothing until it is
   * Live.
   */
  async publish(
    handbookId: string,
    versionId: string,
    costUsd: number | null,
    consideredSourceIds: string[] = [],
  ): Promise<void> {
    await this.dataSource.transaction(async (m) => {
      await m.query(`SELECT 1 FROM "handbooks" WHERE "id" = $1 FOR UPDATE`, [
        handbookId,
      ]);
      await this.switchPublished(m, handbookId, versionId);
      await m.update(
        HandbookVersion,
        { id: versionId },
        { costUsd: costUsd === null ? null : costUsd.toFixed(4) },
      );
      await m.query(
        `UPDATE "handbook_sources" s SET "included_in_version" = $2, "updated_at" = now()
          WHERE s."handbook_id" = $1 AND s."status" = 'ready' AND s."included_in_version" IS NULL
            AND EXISTS (
              SELECT 1 FROM "handbook_notes" n
                JOIN "handbook_node_notes" nn ON nn."note_id" = n."id"
                JOIN "handbook_version_nodes" vn ON vn."node_id" = nn."node_id" AND vn."version_id" = $2
               WHERE n."source_id" = s."id")`,
        [handbookId, versionId],
      );
      await this.markConsidered(handbookId, versionId, consideredSourceIds, m);
    });
  }

  /**
   * Ready documents no finished update has considered yet. Read BEFORE the key points are read, so
   * every key point of these documents is in what the update looks at (key points only ever get
   * added while a document is being read, never to a ready one).
   */
  async unconsideredSourceIds(
    handbookId: string,
    m: EntityManager = this.dataSource.manager,
  ): Promise<string[]> {
    return queryRows<{ id: string }>(
      await m.query(
        `SELECT "id" FROM "handbook_sources"
          WHERE "handbook_id" = $1 AND "status" = 'ready' AND "included_in_version" IS NULL`,
        [handbookId],
      ),
    ).map((r) => r.id);
  }

  /**
   * Record that an update has considered these documents: every key point is in a chapter or is
   * deliberately left waiting in the orphan pool. Nothing is deleted; the waiting key points stay
   * where they are and are looked at again by every later update. Only ever called for a run that
   * finished (published, or checked and found nothing to change), or a preview that found nothing
   * an update could do. `versionId` is the version live at that moment.
   */
  async markConsidered(
    handbookId: string,
    versionId: string,
    sourceIds: string[],
    m: EntityManager = this.dataSource.manager,
  ): Promise<void> {
    if (!sourceIds.length) return;
    await m.query(
      `UPDATE "handbook_sources" SET "included_in_version" = $2, "updated_at" = now()
        WHERE "handbook_id" = $1 AND "status" = 'ready' AND "included_in_version" IS NULL
          AND "id" = ANY($3::uuid[])`,
      [handbookId, versionId, sourceIds],
    );
  }

  /** Node id → the node a merge folded it into (null when it was not merged). */
  private async mergedInto(
    m: EntityManager,
    handbookId: string,
  ): Promise<Map<string, string | null>> {
    return new Map(
      queryRows<{ id: string; into: string | null }>(
        await m.query(
          `SELECT "id", "merged_into_id" AS "into" FROM "handbook_nodes" WHERE "handbook_id" = $1`,
          [handbookId],
        ),
      ).map((r) => [r.id, r.into]),
    );
  }

  /**
   * Old paths keep working (§7.4): every chapter path readers knew in the outgoing version that is
   * not a live path in the incoming one gets a redirect (moved / merged / removed). Redirects that
   * pointed at a node the incoming version no longer has are re-pointed the same way, and a
   * redirect whose path is live again is dropped (a live path always wins anyway). Written in the
   * publish transaction, so readers never see a new version without its redirects.
   */
  private async writeRedirects(
    m: EntityManager,
    handbookId: string,
    prev: SnapshotRow[] | null,
    next: SnapshotRow[],
  ): Promise<void> {
    const mergedInto = await this.mergedInto(m, handbookId);
    const parentNow = new Map(
      queryRows<{ id: string; parentId: string | null }>(
        await m.query(
          `SELECT "id", "parent_id" AS "parentId" FROM "handbook_nodes" WHERE "handbook_id" = $1`,
          [handbookId],
        ),
      ).map((r) => [r.id, r.parentId]),
    );
    const rows = prev ? redirectsFor(prev, next, mergedInto) : [];
    for (const r of rows) {
      await m.query(
        `INSERT INTO "handbook_slug_redirects" ("handbook_id", "from_path", "node_id", "reason")
         VALUES ($1, $2, $3, $4)
         ON CONFLICT ("handbook_id", "from_path")
         DO UPDATE SET "node_id" = EXCLUDED."node_id", "reason" = EXCLUDED."reason"`,
        [handbookId, r.fromPath, r.nodeId, r.reason],
      );
    }
    const inNext = new Set(next.map((r) => r.nodeId));
    const prevParent = new Map([
      ...parentNow,
      ...(prev ?? []).map((r) => [r.nodeId, r.parentId] as const),
    ]);
    const stale = queryRows<{ id: string; nodeId: string }>(
      await m.query(
        `SELECT "id", "node_id" AS "nodeId" FROM "handbook_slug_redirects"
          WHERE "handbook_id" = $1 AND NOT ("node_id" = ANY($2::uuid[]))`,
        [handbookId, [...inNext]],
      ),
    );
    for (const r of stale) {
      const t = redirectTarget(r.nodeId, prevParent, inNext, mergedInto);
      if (!t) continue;
      await m.query(
        `UPDATE "handbook_slug_redirects" SET "node_id" = $2, "reason" = $3 WHERE "id" = $1`,
        [r.id, t.nodeId, t.reason],
      );
    }
    const live = [...snapshotPaths(next).values()].map((p) => p.toLowerCase());
    await m.query(
      `DELETE FROM "handbook_slug_redirects" WHERE "handbook_id" = $1 AND lower("from_path") = ANY($2::text[])`,
      [handbookId, live],
    );
  }

  private async switchPublished(
    m: EntityManager,
    handbookId: string,
    versionId: string,
  ): Promise<void> {
    const outgoing = await this.tree.published(handbookId, m);
    const prevRows =
      outgoing && outgoing.id !== versionId
        ? await this.tree.snapshot(outgoing.id, m)
        : null;
    await m.query(
      `UPDATE "handbook_versions" SET "status" = 'superseded'
        WHERE "handbook_id" = $1 AND "status" = 'published' AND "id" <> $2`,
      [handbookId, versionId],
    );
    await m.query(
      `UPDATE "handbook_versions" SET "status" = 'published', "published_at" = now() WHERE "id" = $1`,
      [versionId],
    );
    const rows = await this.tree.snapshot(versionId, m);
    await this.writeRedirects(m, handbookId, prevRows, rows);
    const hidden = new Set(
      queryRows<{ id: string }>(
        await m.query(
          `SELECT "id" FROM "handbook_nodes" WHERE "handbook_id" = $1 AND "hidden"`,
          [handbookId],
        ),
      ).map((r) => r.id),
    );
    await m.query(
      `UPDATE "handbooks" SET "start_path_node_ids" = $2, "updated_at" = now() WHERE "id" = $1`,
      [handbookId, startPath(rows.map(toOutline), hidden)],
    );
  }

  // ── Restore (§7.10) ─────────────────────────────────────────────────────────────────────────

  /**
   * Readers see an older version's content again, as a NEW published version. Each chapter whose
   * text differs from what is live gets a new, higher revision copying the old text (graded small
   * when close to what readers already saw, so nobody is pinged for nothing); unchanged chapters
   * keep their version. The working tree is reset to the old shape so the next update starts from
   * what readers see. Documents removed since stay removed (their key points are gone).
   */
  async restore(
    handbookId: string,
    versionId: string,
  ): Promise<{ versionId: string }> {
    return this.dataSource.transaction(async (m) => {
      await m.query(`SELECT 1 FROM "handbooks" WHERE "id" = $1 FOR UPDATE`, [
        handbookId,
      ]);
      const target = await m.findOne(HandbookVersion, {
        where: { id: versionId, handbookId },
      });
      if (!target) throw new NotFoundException('Version not found');
      if (target.status === HandbookVersionStatus.DRAFT) {
        throw new ConflictException(
          'Only a version that was published can be restored.',
        );
      }
      if (target.status === HandbookVersionStatus.PUBLISHED) {
        throw new ConflictException(
          'This version is already the one readers see.',
        );
      }
      const running = await m.query(
        `SELECT 1 FROM "handbook_runs" WHERE "handbook_id" = $1 AND "status" = 'running' LIMIT 1`,
        [handbookId],
      );
      if (queryRows(running).length) {
        throw new ConflictException(
          'An update is running. Restore when it has finished.',
        );
      }

      const pub = await this.tree.published(handbookId, m);
      const live = pub ? await this.tree.snapshot(pub.id, m) : [];
      const liveCv = new Map(
        live
          .filter((r) => r.chapterVersionId)
          .map((r) => [r.nodeId, r.chapterVersionId!]),
      );
      const old = await this.tree.snapshot(target.id, m);
      const cvIds = [
        ...new Set(
          [...old, ...live]
            .map((r) => r.chapterVersionId)
            .filter(Boolean) as string[],
        ),
      ];
      const cvs = new Map(
        (cvIds.length
          ? await m.find(HandbookChapterVersion, { where: { id: In(cvIds) } })
          : []
        ).map((c) => [c.id, c]),
      );

      const rows: SnapshotRow[] = [];
      for (const r of old) {
        if (r.type !== HandbookNodeType.CHAPTER || !r.chapterVersionId) {
          rows.push(r);
          continue;
        }
        const from = cvs.get(r.chapterVersionId)!;
        const nowId = liveCv.get(r.nodeId) ?? null;
        const now = nowId ? (cvs.get(nowId) ?? null) : null;
        if (now && (now.id === from.id || sameText(now, from))) {
          rows.push({ ...r, chapterVersionId: now.id });
          continue;
        }
        const [{ next }] = await m.query(
          `SELECT coalesce(max("revision"), 0) + 1 AS next FROM "handbook_chapter_versions" WHERE "node_id" = $1`,
          [r.nodeId],
        );
        const copy = await m.save(
          m.create(HandbookChapterVersion, {
            nodeId: r.nodeId,
            revision: Number(next),
            title: from.title,
            bodyMd: from.bodyMd,
            inShort: from.inShort,
            takeaways: from.takeaways,
            glossary: from.glossary,
            relatedNodeIds: from.relatedNodeIds,
            noteIds: from.noteIds,
            inputHash: from.inputHash,
            changeGrade: restoreGrade(
              from.bodyMd,
              now?.bodyMd ?? null,
            ) as HandbookChangeGrade,
            whatChanged: RESTORED_WHAT_CHANGED,
            writeKind: HandbookWriteKind.RESTORE,
            wordCount: from.wordCount,
            readingMinutes: from.readingMinutes,
            createdInRun: null,
          }),
        );
        rows.push({ ...r, chapterVersionId: copy.id });
      }

      await this.resetWorkingTree(m, handbookId, rows);
      const version = await this.insertVersion(m, handbookId, rows, {
        previousVersionId: pub?.id ?? null,
        restoredFromNumber: target.number,
        summary: summarise(diffSnapshots(live, rows)),
        status: HandbookVersionStatus.DRAFT,
        costUsd: '0',
      });
      await this.switchPublished(m, handbookId, version.id);
      return { versionId: version.id };
    });
  }

  /** Make the working tree match a snapshot: same shape, names and order; others tombstoned. */
  private async resetWorkingTree(
    m: EntityManager,
    handbookId: string,
    rows: SnapshotRow[],
  ): Promise<void> {
    const ids = rows.map((r) => r.nodeId);
    await m.query(
      `UPDATE "handbook_nodes" SET "status" = 'tombstoned', "updated_at" = now()
        WHERE "handbook_id" = $1 AND "status" = 'active' AND NOT ("id" = ANY($2::uuid[]))`,
      [handbookId, ids],
    );
    // Temporary slugs first so restoring swapped names never trips the sibling-unique index.
    await m.query(
      `UPDATE "handbook_nodes" SET "slug" = '~' || "id"::text WHERE "id" = ANY($1::uuid[])`,
      [ids],
    );
    for (const r of rows) {
      await m.update(
        HandbookNode,
        { id: r.nodeId },
        {
          parentId: r.parentId,
          slug: r.slug,
          title: r.title,
          position: r.position,
          level: r.level as HandbookNode['level'],
          prerequisiteIds: r.prerequisiteIds,
          status: HandbookNodeStatus.ACTIVE,
          mergedIntoId: null,
        },
      );
    }
    // Key point links follow the restored chapters (those key points that still exist), so the
    // next update starts from what readers see; key points no restored chapter holds wait in the
    // orphan pool and are assigned again.
    const cvIds = rows
      .filter((r) => r.chapterVersionId)
      .map((r) => r.chapterVersionId!);
    await m.query(
      `DELETE FROM "handbook_node_notes" nn USING "handbook_nodes" n
        WHERE nn."node_id" = n."id" AND n."handbook_id" = $1`,
      [handbookId],
    );
    if (cvIds.length) {
      await m.query(
        `INSERT INTO "handbook_node_notes" ("node_id", "note_id")
         SELECT cv."node_id", x.note_id
           FROM "handbook_chapter_versions" cv
           CROSS JOIN LATERAL unnest(cv."note_ids") AS x(note_id)
           JOIN "handbook_notes" hn ON hn."id" = x.note_id
          WHERE cv."id" = ANY($1::uuid[])
         ON CONFLICT DO NOTHING`,
        [cvIds],
      );
    }
  }

  // ── Read models ─────────────────────────────────────────────────────────────────────────────

  async list(handbookId: string): Promise<VersionRowView[]> {
    const versions = await this.dataSource.getRepository(HandbookVersion).find({
      where: { handbookId },
      order: { number: 'DESC' },
    });
    return versions.map(versionRow);
  }

  async review(
    handbookId: string,
    versionId: string,
  ): Promise<VersionReviewView> {
    const v = await this.dataSource
      .getRepository(HandbookVersion)
      .findOne({ where: { id: versionId, handbookId } });
    if (!v) throw new NotFoundException('Version not found');
    const next = await this.tree.snapshot(v.id);
    const prev = v.previousVersionId
      ? await this.tree.snapshot(v.previousVersionId)
      : null;
    // A chapter that left the tree by a merge counts as merged; otherwise as removed.
    const changes = diffSnapshots(
      prev,
      next,
      mergedChapterIds(
        prev,
        next,
        await this.mergedInto(this.dataSource.manager, handbookId),
      ),
    );
    const cvIds = next
      .filter((r) => r.chapterVersionId)
      .map((r) => r.chapterVersionId!);
    const cvs = new Map(
      (cvIds.length
        ? await this.dataSource.getRepository(HandbookChapterVersion).find({
            where: { id: In(cvIds) },
            select: ['id', 'nodeId', 'changeGrade', 'whatChanged'],
          })
        : []
      ).map((c) => [c.nodeId, c]),
    );
    const titleOf = new Map(
      [...(prev ?? []), ...next].map((r) => [r.nodeId, r.title]),
    );
    return {
      ...versionRow(v),
      changes: changes.map((c) => {
        const cv =
          c.kind === 'added' || c.kind === 'updated'
            ? cvs.get(c.nodeId)
            : undefined;
        return {
          kind: c.kind,
          nodeId: c.nodeId,
          title: titleOf.get(c.nodeId) ?? '',
          grade: cv?.changeGrade ?? null,
          whatChanged: cv?.whatChanged ?? null,
        };
      }),
    };
  }
}

function sameText(
  a: HandbookChapterVersion,
  b: HandbookChapterVersion,
): boolean {
  return (
    a.bodyMd === b.bodyMd && a.inShort === b.inShort && a.title === b.title
  );
}

export function toOutline(r: SnapshotRow): OutlineNode {
  return {
    id: r.nodeId,
    parentId: r.parentId,
    type: r.type as OutlineNode['type'],
    title: r.title,
    slug: r.slug,
    brief: '',
    level: r.level,
    position: r.position,
    prerequisiteIds: r.prerequisiteIds ?? [],
  };
}

/** Allow-listed: exactly the CONTRACT `VersionRow` fields. */
export function versionRow(v: HandbookVersion): VersionRowView {
  return {
    id: v.id,
    number: v.number,
    status: v.status,
    publishedAt: v.publishedAt ? v.publishedAt.toISOString() : null,
    summary: {
      added: v.summary?.added ?? 0,
      updated: v.summary?.updated ?? 0,
      merged: v.summary?.merged ?? 0,
      removed: v.summary?.removed ?? 0,
    },
    costUsd:
      v.costUsd === null || v.costUsd === undefined ? null : Number(v.costUsd),
    restoredFrom: v.restoredFromNumber ?? null,
  };
}
