/**
 * DEV ONLY — answers the public Handbook API from the synthetic sample, with the
 * same shapes and status codes as CONTRACT.md, so the reader can be built and
 * reviewed without the backend. Reached only through handbookPublic.ts's
 * `import.meta.env.DEV` branch, and imported directly by tests.
 */

import {
  HIDDEN_CHAPTER_IDS,
  SAMPLE_BOOK,
  SAMPLE_REDIRECTS,
  SAMPLE_SECTIONS,
  SAMPLE_START_PATH,
  type SampleChapter,
} from "./sampleHandbook";
import { type BookLocalState, storageKey } from "../state/bookLocalState";
import {
  type Chapter,
  type ChapterResponse,
  type FrontDoor,
  NOT_AVAILABLE_MESSAGE,
  type Ref,
  type SearchHit,
  type Tree,
  type TreeNode,
} from "../types";

import type { FixtureMode } from "./fixtureMode";
import type { FetchArgs, FetchBaseQueryError } from "@reduxjs/toolkit/query";

type Located = { chapter: SampleChapter; path: string; breadcrumb: Ref[] };

const index = () => {
  const nodes: TreeNode[] = [];
  const chapters: Located[] = [];
  SAMPLE_SECTIONS.forEach((s, si) => {
    nodes.push({
      id: s.id,
      parentId: null,
      type: "section",
      slug: s.slug,
      path: s.slug,
      title: s.title,
      position: si,
      level: null,
    });
    s.subs.forEach((u, ui) => {
      const subPath = `${s.slug}/${u.slug}`;
      nodes.push({
        id: u.id,
        parentId: s.id,
        type: "subsection",
        slug: u.slug,
        path: subPath,
        title: u.title,
        position: ui,
        level: null,
      });
      u.chapters.forEach((c, ci) => {
        const path = `${subPath}/${c.slug}`;
        const breadcrumb = [
          { id: s.id, title: s.title, path: s.slug },
          { id: u.id, title: u.title, path: subPath },
        ];
        chapters.push({ chapter: c, path, breadcrumb });
        if (HIDDEN_CHAPTER_IDS.has(c.id)) return;
        nodes.push({
          id: c.id,
          parentId: u.id,
          type: "chapter",
          slug: c.slug,
          path,
          title: c.title,
          position: ci,
          level: c.level,
          readingMinutes: c.readingMinutes,
          revision: c.revision,
          meaningfulRevision: c.meaningfulRevision,
          firstPublishedAt: c.firstPublishedAt,
          lastUpdatedAt: c.lastUpdatedAt,
          whatChanged: c.whatChanged,
        });
      });
    });
  });
  return { nodes, chapters, visible: chapters.filter(c => !HIDDEN_CHAPTER_IDS.has(c.chapter.id)) };
};

const ref = (l: Located): Ref => ({ id: l.chapter.id, title: l.chapter.title, path: l.path });

let loadedAt = Date.now();

const versionNow = (mode: FixtureMode) =>
  mode === "bump" && Date.now() - loadedAt > 8000 ? SAMPLE_BOOK.version + 1 : SAMPLE_BOOK.version;

const frontDoor = (mode: FixtureMode): FrontDoor => {
  const { visible } = index();
  const byId = new Map(visible.map(l => [l.chapter.id, l]));
  return {
    slug: SAMPLE_BOOK.slug,
    title: SAMPLE_BOOK.title,
    tagline: SAMPLE_BOOK.tagline,
    aboutText: SAMPLE_BOOK.aboutText,
    version: versionNow(mode),
    publishedAt: SAMPLE_BOOK.publishedAt,
    startPath: SAMPLE_START_PATH.flatMap(id => {
      const l = byId.get(id);
      return l ? [{ ...ref(l), readingMinutes: l.chapter.readingMinutes }] : [];
    }),
    sections: SAMPLE_SECTIONS.map(s => ({
      id: s.id,
      title: s.title,
      path: s.slug,
      chapterCount: visible.filter(l => l.path.startsWith(`${s.slug}/`)).length,
    })),
    whatsNew: visible
      .filter(
        l => l.chapter.firstPublishedAt > "2026-11-01" || l.chapter.lastUpdatedAt > "2026-11-01",
      )
      .map(l => {
        const isNew = l.chapter.firstPublishedAt > "2026-11-01";
        return {
          chapterId: l.chapter.id,
          title: l.chapter.title,
          path: l.path,
          kind: isNew ? ("new" as const) : ("updated" as const),
          whatChanged: isNew ? null : l.chapter.whatChanged,
          at: l.chapter.lastUpdatedAt,
        };
      })
      .sort((a, b) => b.at.localeCompare(a.at))
      .slice(0, 5),
  };
};

const tree = (mode: FixtureMode): Tree => ({
  version: versionNow(mode),
  publishedAt: SAMPLE_BOOK.publishedAt,
  newWindowDays: SAMPLE_BOOK.newWindowDays,
  nodes: index().nodes,
});

const chapter = (path: string): ChapterResponse | null => {
  const { chapters, visible } = index();
  let redirectedFrom: Chapter["redirectedFrom"];
  let found = chapters.find(l => l.path === path);
  const redirect = SAMPLE_REDIRECTS[path];
  if (!found && redirect) {
    found = chapters.find(l => l.chapter.id === redirect.to);
    redirectedFrom = { fromPath: path, reason: redirect.reason };
  }
  if (!found) return null;
  if (HIDDEN_CHAPTER_IDS.has(found.chapter.id)) {
    const parent = found.breadcrumb[found.breadcrumb.length - 1];
    return { unavailable: true, parent: parent ?? null };
  }
  const i = visible.findIndex(l => l.chapter.id === found!.chapter.id);
  const c = found.chapter;
  return {
    id: c.id,
    path: found.path,
    title: c.title,
    breadcrumb: found.breadcrumb,
    level: c.level,
    readingMinutes: c.readingMinutes,
    revision: c.revision,
    meaningfulRevision: c.meaningfulRevision,
    lastUpdatedAt: c.lastUpdatedAt,
    whatChanged: c.whatChanged,
    inShort: c.inShort,
    bodyMd: c.bodyMd,
    takeaways: c.takeaways,
    glossary: c.glossary,
    related: c.related.flatMap(id => {
      const l = visible.find(v => v.chapter.id === id);
      return l ? [ref(l)] : [];
    }),
    prev: i > 0 ? ref(visible[i - 1]) : null,
    next: i < visible.length - 1 ? ref(visible[i + 1]) : null,
    ...(redirectedFrom ? { redirectedFrom } : {}),
  };
};

const escapeHtml = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

const search = (q: string, limit: number): SearchHit[] => {
  const needle = q.trim().toLowerCase();
  if (needle.length < 2) return [];
  return index()
    .visible.map(l => {
      const text = `${l.chapter.inShort} ${l.chapter.bodyMd}`
        .replace(/[#*_`>|:-]+/g, " ")
        .replace(/\s+/g, " ");
      const at = text.toLowerCase().indexOf(needle);
      const titleHit = l.chapter.title.toLowerCase().includes(needle);
      if (at < 0 && !titleHit) return null;
      const from = Math.max(0, at - 60);
      const window = at < 0 ? text.slice(0, 140) : text.slice(from, at + needle.length + 80);
      const local = at < 0 ? -1 : at - from;
      const snippet =
        local < 0
          ? escapeHtml(window)
          : `${from > 0 ? "…" : ""}${escapeHtml(window.slice(0, local))}<mark>${escapeHtml(window.slice(local, local + needle.length))}</mark>${escapeHtml(window.slice(local + needle.length))}…`;
      return {
        score: (titleHit ? 2 : 0) + (at >= 0 ? 1 : 0),
        hit: {
          id: l.chapter.id,
          title: l.chapter.title,
          path: l.path,
          breadcrumb: l.breadcrumb.map(b => b.title),
          snippet,
        },
      };
    })
    .filter((x): x is { score: number; hit: SearchHit } => x !== null)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map(x => x.hit);
};

const wait = (ms: number) => new Promise(r => setTimeout(r, ms));

/**
 * ?fixture=returning: a reader who has been here before. Called by BookApp (dev
 * only) before the reader's state is read, once per page load.
 */
export const seedReturningState = () => {
  const daysAgo = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString();
  const state: BookLocalState = {
    prefs: {
      theme: "system",
      size: 18,
      font: "serif",
      depth: "full",
      width: "comfortable",
      spacing: "comfortable",
      navCollapsed: false,
    },
    progress: {
      "c-what-is-ai": { readRevision: 1, readAt: daysAgo(12) },
      // Read at revision 2; revision 3 is a meaningful change → "Updated".
      "c-how-models-learn": { readRevision: 2, readAt: daysAgo(10) },
      "c-tokens": { readRevision: 1, readAt: daysAgo(9) },
      "c-data-and-bias": { readRevision: 0, readAt: "", scroll: 0.35 },
    },
    last: { chapterId: "c-data-and-bias", path: "foundations/data/data-and-bias", at: daysAgo(9) },
    seenLegend: false,
  };
  try {
    window.localStorage.setItem(storageKey(SAMPLE_BOOK.slug), JSON.stringify(state));
  } catch {
    // Private mode: nothing to seed.
  }
};

const notFound = (message: string): { error: FetchBaseQueryError } => ({
  error: { status: 404, data: { message } },
});

/** Every URL the fixture answered, in order (tests count the search calls). */
export const fixtureRequests: string[] = [];

export const fixtureBaseQuery = async (
  args: string | FetchArgs,
  mode: FixtureMode,
): Promise<{ data: unknown } | { error: FetchBaseQueryError }> => {
  const url = typeof args === "string" ? args : args.url;
  fixtureRequests.push(url);
  const params = typeof args === "string" ? {} : ((args.params ?? {}) as Record<string, unknown>);
  const method = typeof args === "string" ? "GET" : (args.method ?? "GET").toUpperCase();
  const m = /\/v1\/public\/books\/([^/?]+)(\/[^?]*)?/.exec(url);
  if (!m) return notFound("Not found");
  const slug = decodeURIComponent(m[1]);
  const rest = m[2] ?? "";

  await wait(mode === "slow" ? 1500 : 120);

  if (mode === "hidden" || slug !== SAMPLE_BOOK.slug) return notFound(NOT_AVAILABLE_MESSAGE);

  if (method === "POST" && rest === "/feedback") return { data: undefined };
  if (rest === "" || rest === "/") return { data: frontDoor(mode) };
  if (rest === "/tree") return { data: tree(mode) };
  if (rest === "/search") {
    const q = String(params.q ?? "");
    if (q.trim().length < 2)
      return { error: { status: 400, data: { message: "q must be at least 2 characters" } } };
    return { data: { results: search(q, Math.min(50, Number(params.limit ?? 20))) } };
  }
  if (rest.startsWith("/chapters/")) {
    if (mode === "flaky")
      return { error: { status: "FETCH_ERROR", error: "TypeError: Failed to fetch" } };
    const path = rest.slice("/chapters/".length).split("/").map(decodeURIComponent).join("/");
    const found = chapter(path);
    return found ? { data: found } : notFound("Chapter not found");
  }
  return notFound("Not found");
};

/** Tests: restart the "bump" clock. */
export const resetFixtureClock = (at = Date.now()) => {
  loadedAt = at;
};
