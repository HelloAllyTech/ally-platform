import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Not, Repository } from 'typeorm';
import { HANDBOOK_RUN_RECENT_MS } from '../constants/handbook-generation.constants';
import { HandbookChapterVersion } from '../entity/handbook-chapter-version.entity';
import { HandbookNode } from '../entity/handbook-node.entity';
import { HandbookRun } from '../entity/handbook-run.entity';
import { Handbook } from '../entity/handbook.entity';
import {
  HandbookChangeGrade,
  HandbookNodeStatus,
  HandbookNodeType,
  HandbookRunStatus,
  HandbookVisibility,
} from '../enum/handbook.enum';
import { TERMINAL } from '../util/run.util';
import {
  HandbookOverview,
  HandbookSourceService,
} from './handbook-source.service';
import { HandbookRunService, RunView } from './handbook-run.service';
import { HandbookTreeService, queryRows } from './handbook-tree.service';

export type OverviewState =
  | 'empty'
  | 'reading'
  | 'ready_first'
  | 'pending'
  | 'up_to_date'
  | 'running'
  | 'paused_cap'
  | 'failed'
  | 'held';

/** CONTRACT `Overview`: the P1 fields plus the engine's state. */
export interface OverviewView extends HandbookOverview {
  state: OverviewState;
  version: { id: string; number: number; publishedAt: string } | null;
  run: RunView | null;
  keyPointsTotal: number;
  chapters: number;
  flagsNew: number;
  nudge: boolean;
  issues: { code: string; nodeId?: string; title?: string }[];
}

/** CONTRACT `AdminNode`. */
export interface AdminNodeView {
  id: string;
  parentId: string | null;
  type: 'section' | 'subsection' | 'chapter';
  title: string;
  slug: string;
  level: string | null;
  readingMinutes: number | null;
  hidden: boolean;
  revision: number | null;
  lastChange: { grade: string; whatChanged: string | null; at: string } | null;
}

/** CONTRACT `AdminChapter` (+ `gradeNote` after a grade override). */
export interface AdminChapterView extends AdminNodeView {
  bodyMd: string;
  inShort: string;
  takeaways: string[];
  history: {
    revision: number;
    grade: string;
    whatChanged: string | null;
    at: string;
  }[];
  gradeNote?: string;
}

export interface SettingsView {
  voice: string;
  tagline: string;
  aboutText: string;
  newWindowDays: number;
  nudgeAfterDocuments: number;
  defaultCapUsd: number;
}

/**
 * The admin's view of the book: the Overview state machine, the outline, one chapter with its
 * history, hide/unhide, the change-size override, visibility and settings. Every response is
 * built field by field (allow-listed): key points, note ids, source ids and briefs never leave.
 */
@Injectable()
export class HandbookBookService {
  constructor(
    private readonly dataSource: DataSource,
    @InjectRepository(Handbook) private readonly books: Repository<Handbook>,
    @InjectRepository(HandbookNode)
    private readonly nodes: Repository<HandbookNode>,
    @InjectRepository(HandbookChapterVersion)
    private readonly chapters: Repository<HandbookChapterVersion>,
    @InjectRepository(HandbookRun)
    private readonly runs: Repository<HandbookRun>,
    private readonly sources: HandbookSourceService,
    private readonly runService: HandbookRunService,
    private readonly tree: HandbookTreeService,
  ) {}

  private async book(slug: string): Promise<Handbook> {
    const book = await this.books.findOne({ where: { slug } });
    if (!book) throw new NotFoundException('Handbook not found');
    return book;
  }

  // ── Overview ────────────────────────────────────────────────────────────────────────────────

  async overview(slug: string): Promise<OverviewView> {
    const base = await this.sources.overview(slug);
    const book = await this.book(slug);
    const latest = await this.runs.findOne({
      where: { handbookId: book.id, status: Not(HandbookRunStatus.PREVIEWED) },
      order: { createdAt: 'DESC' },
    });
    const published = await this.tree.published(book.id);
    const [counts] = queryRows<{ chapters: number; flags: number }>(
      await this.dataSource.query(
        `SELECT
           (SELECT count(*)::int FROM "handbook_version_nodes" WHERE "version_id" = $2 AND "type" = 'chapter') AS chapters,
           (SELECT count(*)::int FROM "handbook_feedback" WHERE "handbook_id" = $1 AND "status" = 'new') AS flags`,
        [book.id, published?.id ?? null],
      ),
    );

    const active = latest && !TERMINAL.includes(latest.status) ? latest : null;
    const recent =
      latest &&
      TERMINAL.includes(latest.status) &&
      latest.finishedAt &&
      Date.now() - latest.finishedAt.getTime() < HANDBOOK_RUN_RECENT_MS
        ? latest
        : null;
    const shown = active ?? recent;

    const state = overviewState({
      documents: base.documents,
      reading: base.reading,
      ready: base.ready,
      pending: base.pending,
      runStatus: active?.status ?? null,
      hasPublished: !!published,
    });

    return {
      ...base,
      state,
      version: published
        ? {
            id: published.id,
            number: published.number,
            publishedAt: (
              published.publishedAt ?? published.createdAt
            ).toISOString(),
          }
        : null,
      run: shown ? await this.runService.view(shown) : null,
      keyPointsTotal: base.keyPoints,
      chapters: counts?.chapters ?? 0,
      flagsNew: counts?.flags ?? 0,
      nudge: base.pending >= book.nudgeAfterDocuments,
      issues:
        active?.status === HandbookRunStatus.HELD
          ? (active.issues ?? []).map((i) => ({
              code: i.code,
              ...(i.nodeId ? { nodeId: i.nodeId } : {}),
              ...(i.title ? { title: i.title } : {}),
            }))
          : [],
    };
  }

  // ── Outline and chapters ────────────────────────────────────────────────────────────────────

  /** The working tree in reading order (what the next publish would show), with each chapter's newest text. */
  async outline(slug: string): Promise<{ nodes: AdminNodeView[] }> {
    const book = await this.book(slug);
    const tree = await this.tree.activeTree(book.id);
    const latest = await this.tree.latestVersions(
      tree.filter((n) => n.type === HandbookNodeType.CHAPTER).map((n) => n.id),
    );
    const ordered: typeof tree = [];
    const walk = (parent: string | null) => {
      for (const n of tree
        .filter((x) => x.parentId === parent)
        .sort((a, b) => a.position - b.position)) {
        ordered.push(n);
        walk(n.id);
      }
    };
    walk(null);
    return {
      nodes: ordered.map((n) =>
        adminNode(
          {
            ...n,
            type: n.type as HandbookNodeType,
            level: n.level as HandbookNode['level'],
          },
          n.type === HandbookNodeType.CHAPTER
            ? (latest.get(n.id) ?? null)
            : null,
        ),
      ),
    };
  }

  async chapter(slug: string, nodeId: string): Promise<AdminChapterView> {
    const book = await this.book(slug);
    const node = await this.nodes.findOne({
      where: {
        id: nodeId,
        handbookId: book.id,
        type: HandbookNodeType.CHAPTER,
      },
    });
    if (!node) throw new NotFoundException('Chapter not found');
    const history = await this.chapters.find({
      where: { nodeId },
      order: { revision: 'DESC' },
      select: ['id', 'revision', 'changeGrade', 'whatChanged', 'createdAt'],
    });
    const newest = history.length
      ? await this.chapters.findOne({ where: { id: history[0].id } })
      : null;
    return adminChapter(node, newest, history);
  }

  async setHidden(
    slug: string,
    nodeId: string,
    hidden: boolean,
  ): Promise<{ hidden: boolean }> {
    const book = await this.book(slug);
    const res = await this.nodes.update(
      { id: nodeId, handbookId: book.id, status: HandbookNodeStatus.ACTIVE },
      { hidden },
    );
    if (!res.affected) throw new NotFoundException('Chapter not found');
    // Instant: the public API filters hidden nodes when it reads, no new version needed.
    return { hidden };
  }

  /**
   * "How big was this change?" override. Changes the stored grade of that revision (which drives
   * the reader's Updated mark); it never creates a revision.
   */
  async overrideGrade(
    slug: string,
    nodeId: string,
    revision: number,
    grade: 'small' | 'meaningful' | 'major',
  ): Promise<AdminChapterView> {
    const book = await this.book(slug);
    const node = await this.nodes.findOne({
      where: { id: nodeId, handbookId: book.id },
    });
    if (!node) throw new NotFoundException('Chapter not found');
    const cv = await this.chapters.findOne({ where: { nodeId, revision } });
    if (!cv)
      throw new NotFoundException('That version of the chapter was not found');
    if (cv.changeGrade === HandbookChangeGrade.NEW) {
      throw new BadRequestException(
        'The first version of a chapter is always shown as new.', // COPY: needs approval
      );
    }
    await this.chapters.update(
      { id: cv.id },
      { changeGrade: grade as HandbookChangeGrade },
    );
    const view = await this.chapter(slug, nodeId);
    // COPY: needs approval
    view.gradeNote =
      grade === 'small'
        ? 'Saved. Readers who read this chapter before will not see an Updated mark for this change. No new version was made.'
        : 'Saved. Readers who read this chapter before will see it marked Updated. No new version was made.';
    return view;
  }

  // ── Visibility and settings ─────────────────────────────────────────────────────────────────

  async setVisibility(
    slug: string,
    visibility: 'hidden' | 'live',
  ): Promise<{ visibility: string }> {
    const book = await this.book(slug);
    await this.books.update(
      { id: book.id },
      { visibility: visibility as HandbookVisibility },
    );
    return { visibility };
  }

  async settings(slug: string): Promise<SettingsView> {
    return settingsView(await this.book(slug));
  }

  async updateSettings(
    slug: string,
    patch: Partial<SettingsView>,
  ): Promise<SettingsView> {
    const book = await this.book(slug);
    const update: Partial<Handbook> = {};
    if (patch.voice !== undefined) update.voice = patch.voice;
    if (patch.tagline !== undefined) update.tagline = patch.tagline.trim();
    if (patch.aboutText !== undefined)
      update.aboutText = patch.aboutText.trim();
    if (patch.newWindowDays !== undefined)
      update.newWindowDays = patch.newWindowDays;
    if (patch.nudgeAfterDocuments !== undefined)
      update.nudgeAfterDocuments = patch.nudgeAfterDocuments;
    if (patch.defaultCapUsd !== undefined)
      update.defaultCapUsd = patch.defaultCapUsd.toFixed(2);
    if (Object.keys(update).length)
      await this.books.update({ id: book.id }, update);
    // A new voice changes every chapter's input hash: the next update preview shows (and prices)
    // rewriting them all before anything is spent.
    return settingsView(await this.book(slug));
  }
}

export function overviewState(s: {
  documents: number;
  reading: number;
  ready: number;
  pending: number;
  runStatus: HandbookRunStatus | null;
  hasPublished: boolean;
}): OverviewState {
  if (s.documents === 0) return 'empty';
  // An update in flight (or stopped and waiting for the admin) outranks a document being read:
  // adding a document mid-update must never hide the run's progress or its Stop / Resume buttons.
  if (s.runStatus === HandbookRunStatus.RUNNING) return 'running';
  if (s.runStatus === HandbookRunStatus.PAUSED_CAP) return 'paused_cap';
  if (s.runStatus === HandbookRunStatus.FAILED) return 'failed';
  if (s.runStatus === HandbookRunStatus.HELD) return 'held';
  if (s.reading > 0) return 'reading';
  if (!s.hasPublished && s.ready >= 1) return 'ready_first';
  if (s.pending > 0) return 'pending';
  return 'up_to_date';
}

/** Allow-listed AdminNode. Deliberately no brief, note ids or anything from key points. */
export function adminNode(
  n: Pick<
    HandbookNode,
    'id' | 'parentId' | 'type' | 'title' | 'slug' | 'level' | 'hidden'
  >,
  cv: Pick<
    HandbookChapterVersion,
    'revision' | 'readingMinutes' | 'changeGrade' | 'whatChanged' | 'createdAt'
  > | null,
): AdminNodeView {
  return {
    id: n.id,
    parentId: n.parentId ?? null,
    type: n.type,
    title: n.title,
    slug: n.slug,
    level: n.level ?? null,
    readingMinutes: cv ? cv.readingMinutes : null,
    hidden: !!n.hidden,
    revision: cv ? cv.revision : null,
    lastChange: cv
      ? {
          grade: cv.changeGrade,
          whatChanged: cv.whatChanged ?? null,
          at: cv.createdAt.toISOString(),
        }
      : null,
  };
}

export function adminChapter(
  node: HandbookNode,
  newest: HandbookChapterVersion | null,
  history: Pick<
    HandbookChapterVersion,
    'revision' | 'changeGrade' | 'whatChanged' | 'createdAt'
  >[],
): AdminChapterView {
  return {
    ...adminNode(node, newest),
    bodyMd: newest?.bodyMd ?? '',
    inShort: newest?.inShort ?? '',
    takeaways: [...(newest?.takeaways ?? [])],
    history: history.map((h) => ({
      revision: h.revision,
      grade: h.changeGrade,
      whatChanged: h.whatChanged ?? null,
      at: h.createdAt.toISOString(),
    })),
  };
}

export function settingsView(b: Handbook): SettingsView {
  return {
    voice: b.voice,
    tagline: b.tagline,
    aboutText: b.aboutText,
    newWindowDays: b.newWindowDays,
    nudgeAfterDocuments: b.nudgeAfterDocuments,
    defaultCapUsd: Number(b.defaultCapUsd),
  };
}
