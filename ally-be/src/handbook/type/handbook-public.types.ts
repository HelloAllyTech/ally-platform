/**
 * The public reader API's response shapes (plans/book-ai/CONTRACT.md, "Public API").
 *
 * These are the ONLY shapes a public route returns. Each is assembled field by field from rows by
 * `HandbookPublicService`; nothing here is a spread of an entity or a database row, so a new column
 * can never ride into a public response by accident. In particular a public shape never carries:
 * key-point text or ids, source ids, labels or aliases, run or cost information, a node's brief,
 * prerequisites, the hidden flag, or the chapter version's note ids and input hash.
 */

export type PublicNodeType = 'section' | 'subsection' | 'chapter';
export type PublicLevel = 'beginner' | 'intermediate' | 'mixed';
export type PublicRedirectReason = 'moved' | 'merged' | 'removed';

/** `path` has no leading slash. */
export interface PublicRef {
  id: string;
  title: string;
  path: string;
}

export interface PublicFrontDoor {
  slug: string;
  title: string;
  tagline: string;
  aboutText: string;
  version: number;
  publishedAt: string;
  startPath: (PublicRef & { readingMinutes: number })[];
  sections: { id: string; title: string; path: string; chapterCount: number }[];
  whatsNew: {
    chapterId: string;
    title: string;
    path: string;
    kind: 'new' | 'updated';
    whatChanged: string | null;
    at: string;
  }[];
}

export interface PublicTreeNode {
  id: string;
  parentId: string | null;
  type: PublicNodeType;
  slug: string;
  path: string;
  title: string;
  position: number;
  level: PublicLevel | null;
  readingMinutes?: number;
  revision?: number;
  meaningfulRevision?: number;
  firstPublishedAt?: string;
  lastUpdatedAt?: string;
  whatChanged?: string | null;
}

export interface PublicTree {
  version: number;
  publishedAt: string;
  newWindowDays: number;
  nodes: PublicTreeNode[];
}

export interface PublicChapter {
  unavailable?: false;
  id: string;
  path: string;
  title: string;
  /** The chapter's ancestors, outermost first. The chapter itself is not in it. */
  breadcrumb: PublicRef[];
  level: PublicLevel;
  readingMinutes: number;
  revision: number;
  meaningfulRevision: number;
  lastUpdatedAt: string;
  whatChanged: string | null;
  inShort: string;
  bodyMd: string;
  takeaways: string[];
  glossary: { term: string; definition: string }[];
  related: PublicRef[];
  prev: PublicRef | null;
  next: PublicRef | null;
  redirectedFrom?: { fromPath: string; reason: PublicRedirectReason };
}

export interface PublicUnavailable {
  unavailable: true;
  parent: PublicRef | null;
}

export interface PublicSearchHit {
  id: string;
  title: string;
  path: string;
  /** Ancestor titles, outermost first. */
  breadcrumb: string[];
  /** HTML in which `<mark>` and `</mark>` are the only tags; every other character is escaped. */
  snippet: string;
}

export interface PublicSitemap {
  entries: { path: string; lastModified: string }[];
}

/** What the reader flags inbox shows (CONTRACT.md `Flag`). Admin-only. */
export interface HandbookFlagView {
  id: string;
  nodeId: string;
  chapterTitle: string;
  revision: number;
  kind: string;
  text: string | null;
  status: 'new' | 'seen' | 'resolved';
  at: string;
}
