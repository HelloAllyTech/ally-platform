/**
 * The public Handbook API, as written in plans/book-ai/CONTRACT.md ("Public API").
 *
 * These shapes are the whole of what the reader knows about a book. They carry no
 * key points, source ids, labels or aliases — the reader has nothing to leak, and
 * nothing here should ever grow a field that names where the text came from.
 */

export type Level = "beginner" | "intermediate" | "mixed";

/** A link to a node. `path` has no leading slash: "section/sub/chapter". */
export type Ref = { id: string; title: string; path: string };

export type FrontDoor = {
  slug: string;
  title: string;
  tagline: string;
  aboutText: string;
  version: number;
  publishedAt: string;
  /** ≤ 10 chapters, prerequisite order. */
  startPath: (Ref & { readingMinutes: number })[];
  sections: { id: string; title: string; path: string; chapterCount: number }[];
  /** ≤ 5, newest first. */
  whatsNew: {
    chapterId: string;
    title: string;
    path: string;
    kind: "new" | "updated";
    whatChanged: string | null;
    at: string;
  }[];
};

export type NodeType = "section" | "subsection" | "chapter";

export type TreeNode = {
  id: string;
  parentId: string | null;
  type: NodeType;
  slug: string;
  path: string;
  title: string;
  position: number;
  level: Level | null;
  // chapter only:
  readingMinutes?: number;
  revision?: number;
  /** Highest revision whose change grade is meaningful, major or new. */
  meaningfulRevision?: number;
  /** Drives the "New" mark, together with Tree.newWindowDays. */
  firstPublishedAt?: string;
  /** Date of the last meaningful change. */
  lastUpdatedAt?: string;
  whatChanged?: string | null;
};

export type Tree = {
  version: number;
  publishedAt: string;
  newWindowDays: number;
  nodes: TreeNode[];
};

export type RedirectReason = "moved" | "merged" | "removed";

export type Chapter = {
  unavailable?: false;
  id: string;
  path: string;
  title: string;
  breadcrumb: Ref[];
  level: Level;
  readingMinutes: number;
  revision: number;
  meaningfulRevision: number;
  lastUpdatedAt: string;
  whatChanged: string | null;
  inShort: string;
  bodyMd: string;
  takeaways: string[];
  glossary: { term: string; definition: string }[];
  related: Ref[];
  prev: Ref | null;
  next: Ref | null;
  /** Present when the requested path was an old one. */
  redirectedFrom?: { fromPath: string; reason: RedirectReason };
};

/** A chapter an editor has hidden. */
export type Unavailable = { unavailable: true; parent: Ref | null };

export type ChapterResponse = Chapter | Unavailable;

/** `snippet` is HTML in which only <mark> is allowed; see markdown/snippet.tsx. */
export type SearchHit = {
  id: string;
  title: string;
  path: string;
  breadcrumb: string[];
  snippet: string;
};

export type FeedbackKind = "helpful" | "unclear" | "wrong" | "other";

export type FeedbackBody = {
  chapterId: string;
  revision: number;
  kind: FeedbackKind;
  text?: string;
};

/** The message every route answers with (404) while a book is not live. */
export const NOT_AVAILABLE_MESSAGE = "Handbook is not available";

export const isChapter = (r: ChapterResponse | undefined): r is Chapter =>
  !!r && r.unavailable !== true;

// --- Signed-in reader sync (CONTRACT "Reader sync API") ---------------------------------------

/** The settings that follow a reader to another device. `navCollapsed` is a layout choice per device and is not synced. */
export type ReaderPrefsWire = {
  theme?: "system" | "light" | "sepia" | "dark";
  size?: 16 | 18 | 20 | 22 | 24;
  font?: "serif" | "sans" | "hyperlegible" | "dyslexic";
  depth?: "essentials" | "full";
  width?: "narrow" | "comfortable" | "wide";
  spacing?: "compact" | "comfortable" | "airy";
};

export type ReaderStateWire = {
  prefs: ReaderPrefsWire;
  progress: Record<string, { readRevision: number; readAt: string }>;
  bookmarks: string[];
  last?: { chapterId: string; at: string };
};

export type ReaderNoteWire = {
  id: string;
  chapterId: string;
  revision: number;
  kind: "highlight" | "note";
  status: "ok" | "orphaned";
  anchor: { exact: string; prefix: string; suffix: string };
  body: string | null;
  createdAt: string;
  updatedAt: string;
};

export type SyncStateBody = {
  firstSync?: boolean;
  prefs?: ReaderPrefsWire;
  prefsUpdatedAt?: string;
  progress?: Record<string, { readRevision: number; readAt: string }>;
  bookmarks?: string[];
  last?: { chapterId: string; at: string };
};

export type CreateNoteBody = {
  chapterId: string;
  revision: number;
  kind: "highlight" | "note";
  anchor: { exact: string; prefix?: string; suffix?: string };
  body?: string;
};

export type PatchNoteBody = {
  body?: string | null;
  status?: "ok" | "orphaned";
  revision?: number;
  anchor?: { exact: string; prefix?: string; suffix?: string };
};
