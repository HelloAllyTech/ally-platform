import { createHash } from 'crypto';

/**
 * Pure helpers for the public reader API: the published tree, paths, reading order, search-query
 * and snippet sanitising, and feedback text clean-up. No I/O here, so every rule below is unit
 * tested without a database (plans/book-ai §9).
 */

/** One node of the published version's tree snapshot, plus the node's LIVE hidden flag. */
export interface SnapshotRow {
  id: string;
  parentId: string | null;
  type: string;
  slug: string;
  title: string;
  position: number;
  level: string;
  chapterVersionId: string | null;
  hidden: boolean;
}

export interface Snapshot {
  nodes: Map<string, SnapshotRow>;
  /** node id -> path (no leading slash), for every reachable node, hidden or not. */
  pathOf: Map<string, string>;
  /** lower-cased path -> node id, for every reachable node, hidden or not. */
  idByPath: Map<string, string>;
  /**
   * What a reader may see: not hidden itself, no hidden ancestor, and (for a section or
   * subsection) at least one visible chapter below it, so navigation never leads to an empty
   * heading.
   */
  visible: Set<string>;
  /** Visible chapters under a node (a chapter counts itself). */
  chapterCount: Map<string, number>;
  /** Visible nodes in tree order (parents before children, siblings by position). */
  order: string[];
  /** Visible chapters in reading order across the whole tree. */
  chapterOrder: string[];
  /** Ancestor ids, outermost first. */
  ancestorsOf(id: string): string[];
}

const MAX_DEPTH = 12;

const bySiblingOrder = (a: SnapshotRow, b: SnapshotRow): number =>
  a.position - b.position || a.slug.localeCompare(b.slug);

export function buildSnapshot(rows: SnapshotRow[]): Snapshot {
  const nodes = new Map(rows.map((r) => [r.id, r]));
  const children = new Map<string | null, SnapshotRow[]>();
  for (const r of rows) {
    // An orphan (its parent is not in this snapshot) is filed under a parent that is never
    // walked, so it is unreachable from the roots.
    const key = r.parentId ?? null;
    const list = children.get(key) ?? [];
    list.push(r);
    children.set(key, list);
  }
  for (const list of children.values()) list.sort(bySiblingOrder);

  const pathOf = new Map<string, string>();
  const idByPath = new Map<string, string>();
  const effectivelyHidden = new Set<string>();
  const order: string[] = [];
  const chapterOrderAll: string[] = [];

  // Walk from the roots only, so orphans and cycles are never reached.
  const walk = (
    row: SnapshotRow,
    parentPath: string,
    hiddenAbove: boolean,
    depth: number,
  ): void => {
    if (depth > MAX_DEPTH || pathOf.has(row.id)) return;
    const path = parentPath ? `${parentPath}/${row.slug}` : row.slug;
    pathOf.set(row.id, path);
    idByPath.set(path.toLowerCase(), row.id);
    const hidden = hiddenAbove || row.hidden;
    if (hidden) effectivelyHidden.add(row.id);
    order.push(row.id);
    if (row.type === 'chapter') chapterOrderAll.push(row.id);
    for (const child of children.get(row.id) ?? []) {
      walk(child, path, hidden, depth + 1);
    }
  };
  for (const root of children.get(null) ?? []) walk(root, '', false, 0);

  // Visible chapter counts, bottom-up over the tree order.
  const chapterCount = new Map<string, number>();
  for (const id of [...order].reverse()) {
    const row = nodes.get(id)!;
    if (effectivelyHidden.has(id)) continue;
    let count = row.type === 'chapter' && row.chapterVersionId ? 1 : 0;
    for (const child of children.get(id) ?? []) {
      count += chapterCount.get(child.id) ?? 0;
    }
    chapterCount.set(id, count);
  }

  const visible = new Set<string>();
  for (const id of order) {
    if (effectivelyHidden.has(id)) continue;
    if ((chapterCount.get(id) ?? 0) > 0) visible.add(id);
  }

  const ancestorsOf = (id: string): string[] => {
    const out: string[] = [];
    let cursor = nodes.get(id)?.parentId ?? null;
    let guard = 0;
    while (cursor && nodes.has(cursor) && guard++ < MAX_DEPTH) {
      out.unshift(cursor);
      cursor = nodes.get(cursor)!.parentId ?? null;
    }
    return out;
  };

  return {
    nodes,
    pathOf,
    idByPath,
    visible,
    chapterCount,
    order: order.filter((id) => visible.has(id)),
    chapterOrder: chapterOrderAll.filter(
      (id) => visible.has(id) && !!nodes.get(id)!.chapterVersionId,
    ),
    ancestorsOf,
  };
}

/** Turn the wildcard route parameter into a lookup path, or null when it cannot be one. */
export function normaliseChapterPath(
  raw: string | string[] | undefined,
): string | null {
  const joined = Array.isArray(raw) ? raw.join('/') : (raw ?? '');
  const parts = joined
    .split('/')
    .map((p) => p.trim())
    .filter((p) => p.length > 0);
  if (parts.length === 0 || parts.length > MAX_DEPTH) return null;
  const path = parts.join('/');
  return path.length <= 600 ? path : null;
}

// ── Search ─────────────────────────────────────────────────────────────────────────────────────

export const SEARCH_MIN_CHARS = 2;
export const SEARCH_MAX_QUERY_CHARS = 120;
const SEARCH_MAX_TERMS = 8;
const SEARCH_MAX_TERM_CHARS = 48;

/**
 * A reader's words as a `to_tsquery` string: every term is letters, digits or marks only (so no
 * tsquery syntax can get in), all are required, and the LAST one is a prefix so a half-typed word
 * still matches. Returns null when nothing searchable is left.
 */
export function toTsQuery(q: string): string | null {
  const terms = (q.normalize('NFKC').match(/[\p{L}\p{N}\p{M}]+/gu) ?? [])
    .map((t) => t.slice(0, SEARCH_MAX_TERM_CHARS).toLowerCase())
    .slice(0, SEARCH_MAX_TERMS);
  if (terms.length === 0) return null;
  return terms
    .map((t, i) => (i === terms.length - 1 ? `${t}:*` : t))
    .join(' & ');
}

/** Markers `ts_headline` puts round a match (see the search SQL). Never present in the text. */
export const SNIPPET_OPEN = '\u0002';
export const SNIPPET_CLOSE = '\u0003';

const HTML_ESCAPES: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

/**
 * Turn a raw `ts_headline` fragment into the HTML a reader's browser may render. The fragment is
 * chapter text, which can hold anything, so EVERY character is escaped; the only markup that comes
 * back is `<mark>` and `</mark>`, placed from the two private marker characters Postgres was told
 * to wrap matches in. Markers are balanced here whatever the database sent.
 */
export function renderSnippet(raw: string): string {
  const cleaned = raw
    // Controls other than the two markers (and ordinary whitespace) are noise or worse.
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0001\u0004-\u0008\u000B-\u001F\u007F-\u009F]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  let out = '';
  let open = false;
  for (const ch of cleaned) {
    if (ch === SNIPPET_OPEN) {
      if (!open) out += '<mark>';
      open = true;
    } else if (ch === SNIPPET_CLOSE) {
      if (open) out += '</mark>';
      open = false;
    } else {
      out += HTML_ESCAPES[ch] ?? ch;
    }
  }
  if (open) out += '</mark>';
  return out;
}

// ── Feedback ───────────────────────────────────────────────────────────────────────────────────

export const FEEDBACK_TEXT_MAX = 500;

const FEEDBACK_STRIP =
  // eslint-disable-next-line no-control-regex
  /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F​-‏‪-‮⁦-⁩﻿]/g;

/** Trim and strip control and bidirectional-override characters; empty becomes null. */
export function cleanFeedbackText(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const text = raw
    .replace(/\r\n?/g, '\n')
    .replace(FEEDBACK_STRIP, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  return text.length > 0 ? text : null;
}

/** Length in characters (code points), which is what the column's varchar(500) counts. */
export const textLength = (s: string): number => Array.from(s).length;

// ── Caching ────────────────────────────────────────────────────────────────────────────────────

/**
 * The tree's ETag. The published version id alone would keep answering 304 after an admin hides a
 * chapter (the flag is live, not part of the version), so the fingerprint also covers the hidden
 * set and the "New" window.
 */
export function treeEtag(input: {
  versionId: string;
  newWindowDays: number;
  hiddenNodeIds: string[];
}): string {
  const hash = createHash('sha1')
    .update(
      [
        input.versionId,
        String(input.newWindowDays),
        ...[...input.hiddenNodeIds].sort(),
      ].join('|'),
    )
    .digest('hex')
    .slice(0, 20);
  return `W/"${hash}"`;
}

/** Does an `If-None-Match` header list this ETag (weak comparison)? */
export function etagMatches(header: string | undefined, etag: string): boolean {
  if (!header) return false;
  const strip = (v: string) => v.trim().replace(/^W\//, '');
  const mine = strip(etag);
  return header
    .split(',')
    .map(strip)
    .some((v) => v === '*' || v === mine);
}
