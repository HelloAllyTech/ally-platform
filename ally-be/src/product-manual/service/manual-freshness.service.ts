import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { IsNull, Repository } from 'typeorm';
import { ManualPage } from '../entity/manual-page.entity';
import { ManualSettings } from '../entity/manual-settings.entity';
import { ManualSyncDraft } from '../entity/manual-sync-draft.entity';
import { ManualSyncEvent } from '../entity/manual-sync-event.entity';
import { isValidSlug } from '../util/manual-slug.util';

export interface BehindPage {
  slug: string;
  title: string;
  pendingCommits: number;
  oldestAt: string;
}
export interface GapCommit {
  sha: string;
  at: string;
  files: string[];
}
export interface FreshnessView {
  behindPages: BehindPage[];
  gapCommits: GapCommit[];
  /** Commits queued but not yet analysed. */
  unanalysed: number;
  /** Pages relying on surface-folder fallback anchors (coarse): seed real anchors for these. */
  pagesWithoutAnchors: number;
  totalPages: number;
}

const ANCHOR_MAX = 40;
const ANCHOR_LEN = 200;

/** What the Freshness panel shows: which pages have unprocessed code changes under them. Read-only, no model. */
@Injectable()
export class ManualFreshnessService {
  constructor(
    @InjectRepository(ManualSyncEvent)
    private readonly events: Repository<ManualSyncEvent>,
    @InjectRepository(ManualPage)
    private readonly pages: Repository<ManualPage>,
    @InjectRepository(ManualSettings)
    private readonly settings: Repository<ManualSettings>,
    @InjectRepository(ManualSyncDraft)
    private readonly drafts: Repository<ManualSyncDraft>,
  ) {}

  async setSyncMode(mode: 'off' | 'shadow' | 'live'): Promise<void> {
    await this.settings.update({ id: 1 }, { syncMode: mode });
  }

  /** The newest shadow drafts with the commit each came from: what staff review before S4 goes live. */
  async recentDrafts(limit = 50): Promise<
    Array<{
      id: string;
      sha: string;
      pageSlug: string;
      kind: string;
      op: unknown;
      reason: string;
      evidence: string[];
      status: string;
      at: string;
    }>
  > {
    const rows = await this.drafts
      .createQueryBuilder('d')
      .innerJoin(ManualSyncEvent, 'e', 'e.id = d.event_id')
      .select([
        'd.id AS id',
        'e.sha AS sha',
        'd.page_slug AS "pageSlug"',
        'd.kind AS kind',
        'd.op AS op',
        'd.reason AS reason',
        'd.evidence AS evidence',
        'd.status AS status',
        'd.created_at AS at',
      ])
      .orderBy('d.created_at', 'DESC')
      .limit(Math.min(limit, 100))
      .getRawMany();
    return rows.map((r) => ({ ...r, at: new Date(r.at).toISOString() }));
  }

  async view(): Promise<FreshnessView> {
    const behind: Array<{
      slug: string;
      title: string;
      n: string;
      oldest: Date;
    }> = await this.events.query(
      `SELECT p.slug, p.title, count(*)::text AS n, min(e.created_at) AS oldest
         FROM manual_sync_events e
         JOIN manual_pages p ON p.slug = ANY (e.affected_pages) AND p.deleted_at IS NULL
        WHERE e.status NOT IN ('done','skipped')
        GROUP BY p.slug, p.title
        ORDER BY min(e.created_at)
        LIMIT 200`,
    );
    const gaps = await this.events
      .createQueryBuilder('e')
      .where("e.status NOT IN ('done','skipped')")
      .andWhere('cardinality(e.gap_files) > 0')
      .orderBy('e.created_at', 'ASC')
      .take(50)
      .getMany();
    const unanalysed = await this.events.count({
      where: { impactAt: IsNull() },
    });
    const counts: Array<{ total: string; bare: string }> =
      await this.pages.query(
        `SELECT count(*)::text AS total,
                count(*) FILTER (WHERE cardinality(code_anchors) = 0)::text AS bare
           FROM manual_pages WHERE deleted_at IS NULL AND kind = 'page'`,
      );
    return {
      behindPages: behind.map((b) => ({
        slug: b.slug,
        title: b.title,
        pendingCommits: Number(b.n),
        oldestAt: new Date(b.oldest).toISOString(),
      })),
      gapCommits: gaps.map((g) => ({
        sha: g.sha,
        at: new Date(g.createdAt).toISOString(),
        files: g.gapFiles.slice(0, 20),
      })),
      unanalysed,
      pagesWithoutAnchors: Number(counts[0]?.bare ?? 0),
      totalPages: Number(counts[0]?.total ?? 0),
    };
  }

  /** Set a page's anchors. Metadata only: no revision, no text change. Returns the cleaned list. */
  async setAnchors(slug: string, anchors: string[]): Promise<string[]> {
    if (!isValidSlug(slug)) throw new NotFoundException('No such page');
    const clean = [
      ...new Set(
        anchors
          .map((a) =>
            String(a ?? '')
              .trim()
              .replace(/^\/+/, ''),
          )
          .filter((a) => a && a.length <= ANCHOR_LEN && !a.includes('..')),
      ),
    ].slice(0, ANCHOR_MAX);
    const result = await this.pages
      .createQueryBuilder()
      .update(ManualPage)
      .set({ codeAnchors: clean })
      .where('slug = :slug AND deleted_at IS NULL', { slug })
      .execute();
    if (!result.affected) throw new NotFoundException('No such page');
    return clean;
  }
}
