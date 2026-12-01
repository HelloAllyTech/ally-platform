import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  HandbookFeedbackKind,
  HandbookFeedbackStatus,
  HandbookVisibility,
} from '../enum/handbook.enum';
import { CreateHandbookFeedbackDto } from '../dto/handbook-public.dto';
import {
  PublicChapter,
  PublicFrontDoor,
  PublicLevel,
  PublicRedirectReason,
  PublicRef,
  PublicSearchHit,
  PublicSitemap,
  PublicTree,
  PublicTreeNode,
  PublicUnavailable,
} from '../type/handbook-public.types';
import {
  FEEDBACK_TEXT_MAX,
  SEARCH_MAX_QUERY_CHARS,
  SEARCH_MIN_CHARS,
  Snapshot,
  buildSnapshot,
  cleanFeedbackText,
  etagMatches,
  normaliseChapterPath,
  renderSnippet,
  textLength,
  toTsQuery,
  treeEtag,
} from '../util/handbook-public.util';
import {
  ChapterMetaRow,
  HandbookPublicStoreService,
  PublicBookRow,
  PublishedVersionRow,
} from './handbook-public-store.service';

/** What every public route answers while the book is not live, has no published version, or is unknown. */
export const HANDBOOK_UNAVAILABLE_MESSAGE = 'Handbook is not available'; // COPY: needs approval

export const START_PATH_MAX = 10;
export const WHATS_NEW_MAX = 5;
export const SEARCH_LIMIT_DEFAULT = 20;
export const SEARCH_LIMIT_MAX = 50;
const RELATED_MAX = 20;
const DAY_MS = 86_400_000;

interface Published {
  book: PublicBookRow;
  version: PublishedVersionRow;
  snap: Snapshot;
}

export type TreeResult =
  | { notModified: true; etag: string }
  | { notModified: false; etag: string; body: PublicTree };

/**
 * The public reader's reads (plans/book-ai §9). It sees ONLY the published version, joined to the
 * live `hidden` flag, and every response is built field by field into the allow-listed shapes in
 * `handbook-public.types.ts`.
 *
 * Confidentiality: nothing from a source document is reachable from here (the store never selects
 * key points, source ids, labels or aliases), and the one free-text input, reader feedback, is
 * never logged or echoed.
 */
@Injectable()
export class HandbookPublicService {
  constructor(private readonly store: HandbookPublicStoreService) {}

  // ── Loading ──────────────────────────────────────────────────────────────────────────────────

  /** Resolve a book that is live and has a published version, or answer 404 like a missing one. */
  private async load(slug: string): Promise<Published> {
    const book = await this.store.findBook(slug);
    if (!book || book.visibility !== HandbookVisibility.LIVE) {
      throw new NotFoundException(HANDBOOK_UNAVAILABLE_MESSAGE);
    }
    const version = await this.store.publishedVersion(book.id);
    if (!version) throw new NotFoundException(HANDBOOK_UNAVAILABLE_MESSAGE);
    const snap = buildSnapshot(await this.store.snapshotRows(version.id));
    return { book, version, snap };
  }

  private ref(snap: Snapshot, id: string): PublicRef {
    return {
      id,
      title: snap.nodes.get(id)!.title,
      path: snap.pathOf.get(id)!,
    };
  }

  private level(value: string | undefined): PublicLevel {
    return value === 'beginner' || value === 'intermediate' ? value : 'mixed';
  }

  private metaById(rows: ChapterMetaRow[]): Map<string, ChapterMetaRow> {
    return new Map(rows.map((m) => [m.nodeId, m]));
  }

  // ── Front door ───────────────────────────────────────────────────────────────────────────────

  async frontDoor(slug: string): Promise<PublicFrontDoor> {
    const { book, version, snap } = await this.load(slug);
    const meta = this.metaById(
      await this.store.chapterMeta(book.id, version.id),
    );
    const visibleChapters = new Set(snap.chapterOrder);

    const startPath = book.startPathNodeIds
      .filter((id, i, all) => visibleChapters.has(id) && all.indexOf(id) === i)
      .slice(0, START_PATH_MAX)
      .map((id) => ({
        ...this.ref(snap, id),
        readingMinutes: meta.get(id)?.readingMinutes ?? 1,
      }));

    const sections = snap.order
      .filter((id) => !snap.nodes.get(id)!.parentId)
      .map((id) => ({
        id,
        title: snap.nodes.get(id)!.title,
        path: snap.pathOf.get(id)!,
        chapterCount: snap.chapterCount.get(id) ?? 0,
      }));

    const since = Date.now() - book.newWindowDays * DAY_MS;
    const whatsNew = snap.chapterOrder
      .map((id, readingIndex) => ({ id, readingIndex, m: meta.get(id) }))
      .filter((x) => x.m?.meaningfulAt && x.m.meaningfulAt.getTime() >= since)
      .sort(
        (a, b) =>
          b.m!.meaningfulAt!.getTime() - a.m!.meaningfulAt!.getTime() ||
          a.readingIndex - b.readingIndex,
      )
      .slice(0, WHATS_NEW_MAX)
      .map(({ id, m }) => ({
        chapterId: id,
        title: snap.nodes.get(id)!.title,
        path: snap.pathOf.get(id)!,
        kind: (m!.meaningfulGrade === 'new' ? 'new' : 'updated') as
          | 'new'
          | 'updated',
        whatChanged: m!.meaningfulWhatChanged,
        at: m!.meaningfulAt!.toISOString(),
      }));

    return {
      slug: book.slug,
      title: book.title,
      tagline: book.tagline,
      aboutText: book.aboutText,
      version: version.number,
      publishedAt: version.publishedAt.toISOString(),
      startPath,
      sections,
      whatsNew,
    };
  }

  // ── Tree ─────────────────────────────────────────────────────────────────────────────────────

  async tree(slug: string, ifNoneMatch?: string): Promise<TreeResult> {
    const { book, version, snap } = await this.load(slug);
    const etag = treeEtag({
      versionId: version.id,
      newWindowDays: book.newWindowDays,
      hiddenNodeIds: [...snap.nodes.values()]
        .filter((n) => n.hidden)
        .map((n) => n.id),
    });
    if (etagMatches(ifNoneMatch, etag)) return { notModified: true, etag };

    const meta = this.metaById(
      await this.store.chapterMeta(book.id, version.id),
    );
    const nodes: PublicTreeNode[] = snap.order.map((id) => {
      const row = snap.nodes.get(id)!;
      const node: PublicTreeNode = {
        id,
        parentId: row.parentId ?? null,
        type: row.type as PublicTreeNode['type'],
        slug: row.slug,
        path: snap.pathOf.get(id)!,
        title: row.title,
        position: row.position,
        level: row.type === 'chapter' ? this.level(row.level) : null,
      };
      const m = meta.get(id);
      if (row.type === 'chapter' && m) {
        node.readingMinutes = m.readingMinutes;
        node.revision = m.revision;
        node.meaningfulRevision = m.meaningfulRevision ?? m.revision;
        node.firstPublishedAt = (
          m.firstPublishedAt ?? version.publishedAt
        ).toISOString();
        node.lastUpdatedAt = (m.meaningfulAt ?? m.writtenAt).toISOString();
        node.whatChanged = m.meaningfulWhatChanged;
      }
      return node;
    });
    return {
      notModified: false,
      etag,
      body: {
        version: version.number,
        publishedAt: version.publishedAt.toISOString(),
        newWindowDays: book.newWindowDays,
        nodes,
      },
    };
  }

  // ── Chapter ──────────────────────────────────────────────────────────────────────────────────

  async chapter(
    slug: string,
    rawPath: string | string[] | undefined,
  ): Promise<PublicChapter | PublicUnavailable> {
    const { book, version, snap } = await this.load(slug);
    const path = normaliseChapterPath(rawPath);
    if (!path) throw new NotFoundException('Chapter not found');

    let id = snap.idByPath.get(path.toLowerCase());
    let redirectedFrom:
      | { fromPath: string; reason: PublicRedirectReason }
      | undefined;
    if (!id) {
      const redirect = await this.store.redirectFor(book.id, path);
      if (!redirect || !snap.nodes.has(redirect.nodeId)) {
        throw new NotFoundException('Chapter not found');
      }
      id = redirect.nodeId;
      redirectedFrom = {
        fromPath: path,
        reason: redirect.reason as PublicRedirectReason,
      };
    }
    const node = snap.nodes.get(id)!;

    if (node.type !== 'chapter' || !node.chapterVersionId) {
      // A section path is not a chapter. The one exception is a redirect that lands on a section
      // because the chapter it pointed at was removed: the reader is sent to that section.
      if (redirectedFrom && snap.visible.has(id)) {
        return { unavailable: true, parent: this.ref(snap, id) };
      }
      throw new NotFoundException('Chapter not found');
    }

    if (!snap.visible.has(id)) {
      const parent = [...snap.ancestorsOf(id)]
        .reverse()
        .find((a) => snap.visible.has(a));
      return {
        unavailable: true,
        parent: parent ? this.ref(snap, parent) : null,
      };
    }

    const [meta] = await this.store.chapterMeta(book.id, version.id, id);
    const body = meta
      ? await this.store.chapterBody(meta.chapterVersionId)
      : null;
    if (!meta || !body) throw new NotFoundException('Chapter not found');

    const order = snap.chapterOrder;
    const at = order.indexOf(id);
    const visibleChapters = new Set(order);
    const related = [...new Set(body.relatedNodeIds)]
      .filter((r) => r !== id && visibleChapters.has(r))
      .slice(0, RELATED_MAX)
      .map((r) => this.ref(snap, r));

    const takeaways = Array.isArray(body.takeaways)
      ? body.takeaways.filter((t): t is string => typeof t === 'string')
      : [];
    const glossary = Array.isArray(body.glossary)
      ? body.glossary
          .filter(
            (g): g is { term: string; definition: string } =>
              !!g &&
              typeof (g as { term?: unknown }).term === 'string' &&
              typeof (g as { definition?: unknown }).definition === 'string',
          )
          .map((g) => ({ term: g.term, definition: g.definition }))
      : [];

    const chapter: PublicChapter = {
      id,
      path: snap.pathOf.get(id)!,
      title: node.title,
      breadcrumb: snap
        .ancestorsOf(id)
        .filter((a) => snap.visible.has(a))
        .map((a) => this.ref(snap, a)),
      level: this.level(node.level),
      readingMinutes: body.readingMinutes,
      revision: body.revision,
      meaningfulRevision: meta.meaningfulRevision ?? body.revision,
      lastUpdatedAt: (meta.meaningfulAt ?? meta.writtenAt).toISOString(),
      whatChanged: meta.meaningfulWhatChanged,
      inShort: body.inShort,
      bodyMd: body.bodyMd,
      takeaways,
      glossary,
      related,
      prev: at > 0 ? this.ref(snap, order[at - 1]) : null,
      next: at < order.length - 1 ? this.ref(snap, order[at + 1]) : null,
    };
    if (redirectedFrom) chapter.redirectedFrom = redirectedFrom;
    return chapter;
  }

  // ── Search ───────────────────────────────────────────────────────────────────────────────────

  async search(
    slug: string,
    rawQuery: unknown,
    rawLimit: unknown,
  ): Promise<{ results: PublicSearchHit[] }> {
    const { snap } = await this.load(slug);
    const q = typeof rawQuery === 'string' ? rawQuery.trim() : '';
    if (textLength(q) < SEARCH_MIN_CHARS) {
      throw new BadRequestException('Type at least 2 characters'); // COPY: needs approval
    }
    if (textLength(q) > SEARCH_MAX_QUERY_CHARS) {
      throw new BadRequestException('That search is too long'); // COPY: needs approval
    }
    const parsed = Number.parseInt(String(rawLimit ?? ''), 10);
    const limit = Number.isFinite(parsed)
      ? Math.min(Math.max(parsed, 1), SEARCH_LIMIT_MAX)
      : SEARCH_LIMIT_DEFAULT;

    const tsQuery = toTsQuery(q);
    if (!tsQuery) return { results: [] };

    const nodeByChapterVersion = new Map<string, string>();
    for (const id of snap.chapterOrder) {
      nodeByChapterVersion.set(snap.nodes.get(id)!.chapterVersionId!, id);
    }
    const rows = await this.store.search(
      [...nodeByChapterVersion.keys()],
      tsQuery,
      limit,
    );
    return {
      results: rows.flatMap((r) => {
        const id = nodeByChapterVersion.get(r.chapterVersionId);
        if (!id) return [];
        return [
          {
            id,
            title: snap.nodes.get(id)!.title,
            path: snap.pathOf.get(id)!,
            breadcrumb: snap
              .ancestorsOf(id)
              .filter((a) => snap.visible.has(a))
              .map((a) => snap.nodes.get(a)!.title),
            snippet: renderSnippet(r.headline),
          },
        ];
      }),
    };
  }

  // ── Sitemap ──────────────────────────────────────────────────────────────────────────────────

  async sitemap(slug: string): Promise<PublicSitemap> {
    const { book, version, snap } = await this.load(slug);
    const meta = this.metaById(
      await this.store.chapterMeta(book.id, version.id),
    );
    const modified = new Map<string, number>();
    for (const id of snap.chapterOrder) {
      const t = (meta.get(id)?.writtenAt ?? version.publishedAt).getTime();
      for (const node of [id, ...snap.ancestorsOf(id)]) {
        modified.set(node, Math.max(modified.get(node) ?? 0, t));
      }
    }
    return {
      entries: snap.order.map((id) => ({
        path: snap.pathOf.get(id)!,
        lastModified: new Date(
          modified.get(id) ?? version.publishedAt.getTime(),
        ).toISOString(),
      })),
    };
  }

  // ── Feedback ─────────────────────────────────────────────────────────────────────────────────

  /**
   * Store a reader's note. The text may hold personal details, so it is trimmed, cleaned and
   * stored, and that is all: it is never logged, never put in an error and never returned. No user
   * id and no address is passed in or kept.
   */
  async submitFeedback(
    slug: string,
    dto: CreateHandbookFeedbackDto,
  ): Promise<void> {
    const { book, version, snap } = await this.load(slug);
    const node = snap.nodes.get(dto.chapterId);
    if (
      !node ||
      node.type !== 'chapter' ||
      !node.chapterVersionId ||
      !snap.visible.has(node.id)
    ) {
      throw new NotFoundException('Chapter not found');
    }
    const [meta] = await this.store.chapterMeta(book.id, version.id, node.id);
    if (!meta) throw new NotFoundException('Chapter not found');
    if (dto.revision < 1 || dto.revision > meta.revision) {
      throw new BadRequestException('Unknown revision');
    }
    const text = cleanFeedbackText(dto.text);
    if (text !== null && textLength(text) > FEEDBACK_TEXT_MAX) {
      throw new BadRequestException('That note is too long'); // COPY: needs approval
    }
    await this.store.insertFeedback({
      handbookId: book.id,
      nodeId: node.id,
      revision: dto.revision,
      kind: dto.kind,
      text,
      // A thumbs-up asks for nothing, so it is born resolved: it never shows as an unread flag.
      status:
        dto.kind === HandbookFeedbackKind.HELPFUL
          ? HandbookFeedbackStatus.RESOLVED
          : HandbookFeedbackStatus.NEW,
    });
  }
}
