import { Injectable } from '@nestjs/common';
import { DataSource, EntityManager, In } from 'typeorm';
import { HandbookChapterVersion } from '../entity/handbook-chapter-version.entity';
import { HandbookNode } from '../entity/handbook-node.entity';
import { HandbookVersion } from '../entity/handbook-version.entity';
import {
  HandbookNodeStatus,
  HandbookVersionStatus,
} from '../enum/handbook.enum';
import { OutlineNode } from '../util/outline.util';
import { SnapshotRow } from '../util/run.util';
import { fromBuffer } from '../util/vector.util';

/** A key point as the engine uses it. Admin-only: never mapped into any response. */
export interface EngineNote {
  id: string;
  kind: string;
  level: string;
  text: string;
  topicHint: string;
  vector: Float32Array;
}

export interface TreeNode extends OutlineNode {
  hidden: boolean;
  noteIds: string[];
}

const rows = <T>(res: unknown): T[] =>
  (Array.isArray((res as unknown[])[0]) ? (res as unknown[])[0] : res) as T[];

/** Reads of the book's working tree, key points and versions. Ids and AI-written text only. */
@Injectable()
export class HandbookTreeService {
  constructor(private readonly dataSource: DataSource) {}

  /** Ready documents' key points, in id order (the clustering input order, so it is repeatable). */
  async notes(
    handbookId: string,
    m: EntityManager = this.dataSource.manager,
  ): Promise<EngineNote[]> {
    const list = rows<{
      id: string;
      kind: string;
      level: string;
      text: string;
      topicHint: string;
      embedding: Buffer;
    }>(
      await m.query(
        `SELECT n."id", n."kind", n."level", n."text", n."topic_hint" AS "topicHint", n."embedding"
           FROM "handbook_notes" n
           JOIN "handbook_sources" s ON s."id" = n."source_id"
          WHERE n."handbook_id" = $1 AND s."status" = 'ready'
          ORDER BY n."id"`,
        [handbookId],
      ),
    );
    return list.map((r) => ({
      id: r.id,
      kind: r.kind,
      level: r.level,
      text: r.text,
      topicHint: r.topicHint,
      vector: fromBuffer(r.embedding),
    }));
  }

  async noteCount(handbookId: string): Promise<number> {
    const [r] = rows<{ c: number }>(
      await this.dataSource.query(
        `SELECT count(*)::int AS c FROM "handbook_notes" n
           JOIN "handbook_sources" s ON s."id" = n."source_id"
          WHERE n."handbook_id" = $1 AND s."status" = 'ready'`,
        [handbookId],
      ),
    );
    return r?.c ?? 0;
  }

  /** The working tree: active nodes, with each chapter's key point ids. */
  async activeTree(
    handbookId: string,
    m: EntityManager = this.dataSource.manager,
  ): Promise<TreeNode[]> {
    const nodes = await m.find(HandbookNode, {
      where: { handbookId, status: HandbookNodeStatus.ACTIVE },
    });
    if (!nodes.length) return [];
    const links = rows<{ nodeId: string; noteId: string }>(
      await m.query(
        `SELECT nn."node_id" AS "nodeId", nn."note_id" AS "noteId"
           FROM "handbook_node_notes" nn
           JOIN "handbook_nodes" n ON n."id" = nn."node_id"
          WHERE n."handbook_id" = $1 AND n."status" = 'active'
          ORDER BY nn."note_id"`,
        [handbookId],
      ),
    );
    const byNode = new Map<string, string[]>();
    for (const l of links)
      byNode.set(l.nodeId, [...(byNode.get(l.nodeId) ?? []), l.noteId]);
    return nodes.map((n) => ({
      id: n.id,
      parentId: n.parentId ?? null,
      type: n.type,
      title: n.title,
      slug: n.slug,
      brief: n.brief,
      level: n.level,
      position: n.position,
      prerequisiteIds: n.prerequisiteIds ?? [],
      hidden: n.hidden,
      noteIds: byNode.get(n.id) ?? [],
      noteCount: (byNode.get(n.id) ?? []).length,
    }));
  }

  /** The newest chapter version of each node. */
  async latestVersions(
    nodeIds: string[],
    m: EntityManager = this.dataSource.manager,
  ): Promise<Map<string, HandbookChapterVersion>> {
    if (!nodeIds.length) return new Map();
    const ids = rows<{ id: string }>(
      await m.query(
        `SELECT DISTINCT ON ("node_id") "id" FROM "handbook_chapter_versions"
          WHERE "node_id" = ANY($1::uuid[]) ORDER BY "node_id", "revision" DESC`,
        [nodeIds],
      ),
    ).map((r) => r.id);
    if (!ids.length) return new Map();
    const list = await m.find(HandbookChapterVersion, {
      where: { id: In(ids) },
    });
    return new Map(list.map((cv) => [cv.nodeId, cv]));
  }

  /** Per chapter: `revise` versions since its last full `write` (drives compaction, §7.3). */
  async revisionsSinceWrite(
    nodeIds: string[],
    m: EntityManager = this.dataSource.manager,
  ): Promise<Map<string, number>> {
    if (!nodeIds.length) return new Map();
    const list = rows<{ nodeId: string; c: number }>(
      await m.query(
        `SELECT cv."node_id" AS "nodeId", count(*)::int AS c
           FROM "handbook_chapter_versions" cv
          WHERE cv."node_id" = ANY($1::uuid[]) AND cv."write_kind" = 'revise'
            AND cv."revision" > coalesce((
              SELECT max(w."revision") FROM "handbook_chapter_versions" w
               WHERE w."node_id" = cv."node_id" AND w."write_kind" = 'write'), 0)
          GROUP BY cv."node_id"`,
        [nodeIds],
      ),
    );
    return new Map(list.map((r) => [r.nodeId, r.c]));
  }

  async published(
    handbookId: string,
    m: EntityManager = this.dataSource.manager,
  ): Promise<HandbookVersion | null> {
    return m.findOne(HandbookVersion, {
      where: { handbookId, status: HandbookVersionStatus.PUBLISHED },
    });
  }

  async snapshot(
    versionId: string,
    m: EntityManager = this.dataSource.manager,
  ): Promise<SnapshotRow[]> {
    return rows<SnapshotRow>(
      await m.query(
        `SELECT "node_id" AS "nodeId", "parent_id" AS "parentId", "type", "slug", "title",
                "position", "level", "prerequisite_ids" AS "prerequisiteIds",
                "chapter_version_id" AS "chapterVersionId"
           FROM "handbook_version_nodes" WHERE "version_id" = $1`,
        [versionId],
      ),
    );
  }

  /** `section/sub/chapter` for every chapter of a tree (no leading slash). */
  static paths(
    nodes: { id: string; parentId: string | null; slug: string }[],
  ): Map<string, string> {
    const byId = new Map(nodes.map((n) => [n.id, n]));
    const out = new Map<string, string>();
    for (const n of nodes) {
      const parts = [n.slug];
      let p = n.parentId ? byId.get(n.parentId) : undefined;
      while (p) {
        parts.unshift(p.slug);
        p = p.parentId ? byId.get(p.parentId) : undefined;
      }
      out.set(n.id, parts.join('/'));
    }
    return out;
  }

  /** Breadcrumb titles above a node, top first. */
  static breadcrumb(
    nodes: { id: string; parentId: string | null; title: string }[],
    id: string,
  ): string[] {
    const byId = new Map(nodes.map((n) => [n.id, n]));
    const out: string[] = [];
    let p = byId.get(id)?.parentId
      ? byId.get(byId.get(id)!.parentId!)
      : undefined;
    while (p) {
      out.unshift(p.title);
      p = p.parentId ? byId.get(p.parentId) : undefined;
    }
    return out;
  }
}

export { rows as queryRows };
