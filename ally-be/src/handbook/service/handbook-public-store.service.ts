import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { HandbookFeedback } from '../entity/handbook-feedback.entity';
import {
  HandbookFeedbackKind,
  HandbookFeedbackStatus,
} from '../enum/handbook.enum';
import {
  SNIPPET_CLOSE,
  SNIPPET_OPEN,
  SnapshotRow,
} from '../util/handbook-public.util';

/**
 * Everything the public reader reads from Postgres, and nothing else. Every query names its
 * columns: there is no `SELECT *` and no entity load, so a column that is admin-only (key-point
 * ids, input hash, run id, a node's brief) never leaves this file. The one write is a feedback row.
 *
 * Logic (visibility, paths, reading order, shaping) lives in `HandbookPublicService`; this class is
 * the SQL, so it is the part the integration check exercises against a real database.
 */

export interface PublicBookRow {
  id: string;
  slug: string;
  title: string;
  tagline: string;
  aboutText: string;
  visibility: string;
  startPathNodeIds: string[];
  newWindowDays: number;
}

export interface PublishedVersionRow {
  id: string;
  number: number;
  publishedAt: Date;
}

/** Per published chapter: its shown revision, and the derived "meaningful change" facts. */
export interface ChapterMetaRow {
  nodeId: string;
  chapterVersionId: string;
  revision: number;
  readingMinutes: number;
  /** When the shown revision was written. */
  writtenAt: Date;
  meaningfulRevision: number | null;
  meaningfulGrade: string | null;
  meaningfulWhatChanged: string | null;
  meaningfulAt: Date | null;
  firstPublishedAt: Date | null;
}

export interface ChapterBodyRow {
  chapterVersionId: string;
  nodeId: string;
  revision: number;
  readingMinutes: number;
  inShort: string;
  bodyMd: string;
  takeaways: unknown;
  glossary: unknown;
  relatedNodeIds: string[];
}

export interface SearchRow {
  chapterVersionId: string;
  nodeId: string;
  headline: string;
}

export interface RedirectRow {
  nodeId: string;
  reason: string;
}

// Markdown noise stripped from the text a snippet is cut from, so a reader sees words, not
// `## ` or `:::deeper`. Applied to the TEXT the headline is cut from, never to the stored chapter.
const SNIPPET_SOURCE = [
  `regexp_replace(`,
  `  regexp_replace(`,
  // The two marker characters can never be in the source, so a marker in the output is ours.
  `    translate(hit.in_short || ' ' || hit.body_md, chr(2) || chr(3), ''),`,
  `    '\\]\\([^)]*\\)|:::[a-z]*|[\`]{3}[a-z]*|<[^>]{0,200}>', ' ', 'g'),`,
  `  '[#*_\`>~|\\[\\]]+', ' ', 'g')`,
].join('\n');

@Injectable()
export class HandbookPublicStoreService {
  constructor(private readonly dataSource: DataSource) {}

  async findBook(slug: string): Promise<PublicBookRow | null> {
    const rows = await this.dataSource.query(
      `SELECT id, slug, title, tagline, about_text, visibility,
              start_path_node_ids, new_window_days
         FROM handbooks WHERE slug = $1 LIMIT 1`,
      [slug],
    );
    const r = rows[0];
    if (!r) return null;
    return {
      id: r.id,
      slug: r.slug,
      title: r.title,
      tagline: r.tagline ?? '',
      aboutText: r.about_text ?? '',
      visibility: r.visibility,
      startPathNodeIds: r.start_path_node_ids ?? [],
      newWindowDays: Number(r.new_window_days),
    };
  }

  async publishedVersion(
    handbookId: string,
  ): Promise<PublishedVersionRow | null> {
    const rows = await this.dataSource.query(
      `SELECT id, number, published_at
         FROM handbook_versions
        WHERE handbook_id = $1 AND status = 'published'
          AND published_at IS NOT NULL
        LIMIT 1`,
      [handbookId],
    );
    const r = rows[0];
    return r
      ? { id: r.id, number: Number(r.number), publishedAt: r.published_at }
      : null;
  }

  /** The published tree, with each node's LIVE hidden flag. */
  async snapshotRows(versionId: string): Promise<SnapshotRow[]> {
    const rows = await this.dataSource.query(
      `SELECT vn.node_id, vn.parent_id, vn.type, vn.slug, vn.title, vn.position,
              vn.level, vn.chapter_version_id, n.hidden
         FROM handbook_version_nodes vn
         JOIN handbook_nodes n ON n.id = vn.node_id
        WHERE vn.version_id = $1`,
      [versionId],
    );
    return rows.map(
      (r: Record<string, unknown>): SnapshotRow => ({
        id: r.node_id as string,
        parentId: (r.parent_id as string | null) ?? null,
        type: r.type as string,
        slug: r.slug as string,
        title: r.title as string,
        position: Number(r.position),
        level: r.level as string,
        chapterVersionId: (r.chapter_version_id as string | null) ?? null,
        hidden: r.hidden === true,
      }),
    );
  }

  /**
   * Revision facts for the published chapters (one node when `nodeId` is given). The meaningful
   * revision is the highest revision up to the shown one graded new, meaningful or major; the
   * first-published date is the earliest publish of any version that contained the chapter.
   */
  async chapterMeta(
    handbookId: string,
    versionId: string,
    nodeId?: string,
  ): Promise<ChapterMetaRow[]> {
    const rows = await this.dataSource.query(
      `SELECT vn.node_id, pub.id AS chapter_version_id, pub.revision,
              pub.reading_minutes, pub.created_at AS written_at,
              m.revision AS meaningful_revision, m.change_grade AS meaningful_grade,
              m.what_changed AS meaningful_what_changed, m.created_at AS meaningful_at,
              fp.first_published_at
         FROM handbook_version_nodes vn
         JOIN handbook_chapter_versions pub ON pub.id = vn.chapter_version_id
         LEFT JOIN LATERAL (
              SELECT cv.revision, cv.change_grade, cv.what_changed, cv.created_at
                FROM handbook_chapter_versions cv
               WHERE cv.node_id = pub.node_id
                 AND cv.revision <= pub.revision
                 AND cv.change_grade IN ('new', 'meaningful', 'major')
               ORDER BY cv.revision DESC
               LIMIT 1
              ) m ON true
         LEFT JOIN (
              SELECT x.node_id, MIN(v.published_at) AS first_published_at
                FROM handbook_version_nodes x
                JOIN handbook_versions v ON v.id = x.version_id
               WHERE v.handbook_id = $2
                 AND v.status IN ('published', 'superseded')
                 AND v.published_at IS NOT NULL
                 AND x.chapter_version_id IS NOT NULL
               GROUP BY x.node_id
              ) fp ON fp.node_id = vn.node_id
        WHERE vn.version_id = $1
          AND vn.chapter_version_id IS NOT NULL
          AND ($3::uuid IS NULL OR vn.node_id = $3::uuid)`,
      [versionId, handbookId, nodeId ?? null],
    );
    return rows.map(
      (r: Record<string, unknown>): ChapterMetaRow => ({
        nodeId: r.node_id as string,
        chapterVersionId: r.chapter_version_id as string,
        revision: Number(r.revision),
        readingMinutes: Number(r.reading_minutes),
        writtenAt: r.written_at as Date,
        meaningfulRevision:
          r.meaningful_revision == null ? null : Number(r.meaningful_revision),
        meaningfulGrade: (r.meaningful_grade as string | null) ?? null,
        meaningfulWhatChanged:
          (r.meaningful_what_changed as string | null) ?? null,
        meaningfulAt: (r.meaningful_at as Date | null) ?? null,
        firstPublishedAt: (r.first_published_at as Date | null) ?? null,
      }),
    );
  }

  /** The text of one published chapter version. Names its columns: no note ids, hash or run. */
  async chapterBody(chapterVersionId: string): Promise<ChapterBodyRow | null> {
    const rows = await this.dataSource.query(
      `SELECT id, node_id, revision, reading_minutes, in_short, body_md,
              takeaways, glossary, related_node_ids
         FROM handbook_chapter_versions WHERE id = $1`,
      [chapterVersionId],
    );
    const r = rows[0];
    if (!r) return null;
    return {
      chapterVersionId: r.id,
      nodeId: r.node_id,
      revision: Number(r.revision),
      readingMinutes: Number(r.reading_minutes),
      inShort: r.in_short ?? '',
      bodyMd: r.body_md ?? '',
      takeaways: r.takeaways,
      glossary: r.glossary,
      relatedNodeIds: r.related_node_ids ?? [],
    };
  }

  async redirectFor(
    handbookId: string,
    fromPath: string,
  ): Promise<RedirectRow | null> {
    const rows = await this.dataSource.query(
      `SELECT node_id, reason FROM handbook_slug_redirects
        WHERE handbook_id = $1 AND lower(from_path) = lower($2)
        LIMIT 1`,
      [handbookId, fromPath],
    );
    const r = rows[0];
    return r ? { nodeId: r.node_id, reason: r.reason } : null;
  }

  /**
   * Ranked full-text search over the given (published, visible) chapter versions. `tsQuery` must
   * come from `toTsQuery`. Each fragment is cut by `ts_headline` with two private marker
   * characters rather than HTML, so the caller can escape everything else (`renderSnippet`).
   */
  async search(
    chapterVersionIds: string[],
    tsQuery: string,
    limit: number,
  ): Promise<SearchRow[]> {
    if (chapterVersionIds.length === 0) return [];
    const rows = await this.dataSource.query(
      `WITH q AS (SELECT to_tsquery('english', $1) AS tsq),
            hit AS (
              SELECT cv.id, cv.node_id, cv.in_short, cv.body_md,
                     ts_rank_cd(cv.search_vector, q.tsq) AS rank
                FROM handbook_chapter_versions cv, q
               WHERE cv.id = ANY($2::uuid[])
                 AND cv.search_vector @@ q.tsq
               ORDER BY rank DESC, cv.node_id
               LIMIT $3
            )
       SELECT hit.id, hit.node_id,
              ts_headline('english', ${SNIPPET_SOURCE}, q.tsq,
                'StartSel=' || chr(${SNIPPET_OPEN.charCodeAt(0)}) ||
                ', StopSel=' || chr(${SNIPPET_CLOSE.charCodeAt(0)}) ||
                ', MaxWords=28, MinWords=10, MaxFragments=1, ShortWord=2'
              ) AS headline
         FROM hit, q
        ORDER BY hit.rank DESC, hit.node_id`,
      [tsQuery, chapterVersionIds, limit],
    );
    return rows.map(
      (r: Record<string, unknown>): SearchRow => ({
        chapterVersionId: r.id as string,
        nodeId: r.node_id as string,
        headline: (r.headline as string) ?? '',
      }),
    );
  }

  /**
   * Store a reader's note. No user id, no IP: the row has no column for either, and nothing from
   * the request but these five values is passed in.
   */
  async insertFeedback(input: {
    handbookId: string;
    nodeId: string;
    revision: number;
    kind: HandbookFeedbackKind;
    text: string | null;
    status: HandbookFeedbackStatus;
  }): Promise<void> {
    await this.dataSource.getRepository(HandbookFeedback).insert({
      handbookId: input.handbookId,
      nodeId: input.nodeId,
      revision: input.revision,
      kind: input.kind,
      text: input.text,
      status: input.status,
    });
  }
}
