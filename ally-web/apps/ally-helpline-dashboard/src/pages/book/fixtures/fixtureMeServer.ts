/**
 * DEV ONLY — an in-memory stand-in for the signed-in reader API (CONTRACT "Reader
 * sync API") so the sync screens can be built, reviewed and tested without the
 * backend. It follows the contract's merge rules, caps and status codes, per
 * signed-in account (the token's `sub`). Reached only through handbookMe.ts's
 * `import.meta.env.DEV` branch, and imported directly by tests.
 *
 * Tests steer it through `fixtureMe`: take it offline, expire the login, lower the caps.
 */
import { fixtureModeFromLocation } from "./fixtureMode";
import { HIDDEN_CHAPTER_IDS, SAMPLE_BOOK, SAMPLE_SECTIONS } from "./sampleHandbook";
import { readAccount } from "../state/account";
import {
  NOT_AVAILABLE_MESSAGE,
  type ReaderNoteWire,
  type ReaderPrefsWire,
  type ReaderStateWire,
  type SyncStateBody,
} from "../types";

import type { FetchArgs, FetchBaseQueryError } from "@reduxjs/toolkit/query";

type Account = {
  prefs: ReaderPrefsWire;
  prefsUpdatedAt?: string;
  progress: ReaderStateWire["progress"];
  bookmarks: string[];
  last?: { chapterId: string; at: string };
  notes: ReaderNoteWire[];
};

const accounts = new Map<string, Account>();

export const fixtureMe = {
  /** Calls fail like a dropped connection. */
  offline: false,
  /** Every call answers 401 (and the refresh doesn't help). */
  expired: false,
  /** Answer 500 to this many of the next calls. */
  failNext: 0,
  noteLimit: 1000,
  noteLimitPerChapter: 100,
  bookmarkLimit: 1000,
  /** "METHOD /path" of every call answered, in order. */
  log: [] as string[],
  /** The bodies of every PUT /state, in order. */
  stateBodies: [] as SyncStateBody[],
};

export const resetFixtureMe = () => {
  accounts.clear();
  Object.assign(fixtureMe, {
    offline: false,
    expired: false,
    failNext: 0,
    noteLimit: 1000,
    noteLimitPerChapter: 100,
    bookmarkLimit: 1000,
  });
  fixtureMe.log.length = 0;
  fixtureMe.stateBodies.length = 0;
};

/** Seeds what an account already has (as if it had synced from another device). */
export const seedFixtureAccount = (userId: string, data: Partial<Account>) => {
  accounts.set(userId, { ...blank(), ...data });
};
export const fixtureAccount = (userId: string): Account | undefined => accounts.get(userId);

const blank = (): Account => ({ prefs: {}, progress: {}, bookmarks: [], notes: [] });

const visibleChapterIds = (): Set<string> => {
  const ids = new Set<string>();
  for (const s of SAMPLE_SECTIONS)
    for (const u of s.subs)
      for (const c of u.chapters) if (!HIDDEN_CHAPTER_IDS.has(c.id)) ids.add(c.id);
  return ids;
};
const revisionOf = (chapterId: string): number => {
  for (const s of SAMPLE_SECTIONS)
    for (const u of s.subs) for (const c of u.chapters) if (c.id === chapterId) return c.revision;
  return 1;
};

type Result = { data: unknown } | { error: FetchBaseQueryError };
const err = (status: number, message: string, extra: object = {}): Result => ({
  error: { status, data: { statusCode: status, message, ...extra } },
});
const NO_CONTENT: Result = { data: undefined };
const t = (iso: string) => Date.parse(iso);

let counter = 0;
const uuid = () => `00000000-0000-4000-8000-${String(++counter).padStart(12, "0")}`;

const view = (a: Account): ReaderStateWire => ({
  prefs: a.prefs,
  progress: a.progress,
  bookmarks: a.bookmarks,
  ...(a.last ? { last: a.last } : {}),
});

const mergeState = (a: Account, body: SyncStateBody, visible: Set<string>) => {
  const now = Date.now();
  const clamp = (iso: string) => (t(iso) > now + 5 * 60_000 ? new Date(now).toISOString() : iso);
  if (body.progress) {
    for (const [id, p] of Object.entries(body.progress)) {
      if (!visible.has(id)) continue;
      const readAt = clamp(p.readAt);
      const readRevision = Math.min(p.readRevision, revisionOf(id));
      const cur = a.progress[id];
      if (!cur) a.progress[id] = { readRevision, readAt };
      else if (body.firstSync)
        a.progress[id] = {
          readRevision: Math.max(cur.readRevision, readRevision),
          readAt: t(readAt) > t(cur.readAt) ? readAt : cur.readAt,
        };
      else if (t(readAt) > t(cur.readAt)) a.progress[id] = { readRevision, readAt };
      else if (t(readAt) === t(cur.readAt))
        a.progress[id] = {
          readRevision: Math.max(cur.readRevision, readRevision),
          readAt: cur.readAt,
        };
    }
  }
  if (body.prefs) {
    const stamp = body.prefsUpdatedAt ? clamp(body.prefsUpdatedAt) : new Date(now).toISOString();
    if (body.firstSync) {
      for (const [k, v] of Object.entries(body.prefs))
        if (!(k in a.prefs)) (a.prefs as Record<string, unknown>)[k] = v;
    } else if (!a.prefsUpdatedAt || t(stamp) >= t(a.prefsUpdatedAt)) {
      a.prefs = { ...a.prefs, ...body.prefs };
      a.prefsUpdatedAt = stamp;
    }
  }
  if (body.last && visible.has(body.last.chapterId)) {
    const at = clamp(body.last.at);
    if (!a.last || t(at) > t(a.last.at)) a.last = { chapterId: body.last.chapterId, at };
  }
  for (const id of body.bookmarks ?? []) {
    if (
      visible.has(id) &&
      !a.bookmarks.includes(id) &&
      a.bookmarks.length < fixtureMe.bookmarkLimit
    )
      a.bookmarks.push(id);
  }
};

export const fixtureMeBaseQuery = async (args: string | FetchArgs): Promise<Result> => {
  const url = typeof args === "string" ? args : args.url;
  const method = (typeof args === "string" ? "GET" : (args.method ?? "GET")).toUpperCase();
  const body = (typeof args === "string" ? undefined : args.body) as
    | Record<string, unknown>
    | undefined;
  const m = /\/v1\/books\/([^/?]+)\/me(\/[^?]*)?/.exec(url);
  if (!m) return err(404, "Not found");
  const slug = decodeURIComponent(m[1]);
  const rest = m[2] ?? "";
  fixtureMe.log.push(`${method} ${rest}`);
  await new Promise(r => setTimeout(r, 5));

  if (fixtureMe.offline)
    return { error: { status: "FETCH_ERROR", error: "TypeError: Failed to fetch" } };
  if (fixtureMe.failNext > 0) {
    fixtureMe.failNext -= 1;
    return err(500, "Internal server error");
  }
  const account = readAccount();
  if (!account || fixtureMe.expired) return err(401, "Unauthorized");
  if (fixtureModeFromLocation() === "hidden" || slug !== SAMPLE_BOOK.slug)
    return err(404, NOT_AVAILABLE_MESSAGE);

  const a = accounts.get(account.userId) ?? blank();
  accounts.set(account.userId, a);
  const visible = visibleChapterIds();

  if (rest === "/state" && method === "GET") return { data: structuredClone(view(a)) };
  if (rest === "/state" && method === "PUT") {
    const b = (body ?? {}) as SyncStateBody;
    fixtureMe.stateBodies.push(structuredClone(b));
    for (const p of Object.values(b.progress ?? {}))
      if (!Number.isFinite(t(p.readAt)) || t(p.readAt) < Date.UTC(2000, 0, 1))
        return err(400, "Invalid timestamp");
    mergeState(a, b, visible);
    return { data: structuredClone(view(a)) };
  }

  const bm = /^\/bookmarks\/([^/]+)$/.exec(rest);
  if (bm) {
    const id = decodeURIComponent(bm[1]);
    if (method === "PUT") {
      if (!visible.has(id)) return err(404, "Chapter not found");
      if (!a.bookmarks.includes(id)) {
        if (a.bookmarks.length >= fixtureMe.bookmarkLimit)
          return err(409, "Bookmark limit reached", { code: "bookmark_limit" });
        a.bookmarks.push(id);
      }
      return NO_CONTENT;
    }
    if (method === "DELETE") {
      a.bookmarks = a.bookmarks.filter(x => x !== id);
      return NO_CONTENT;
    }
  }

  if (rest === "/notes" && method === "GET") {
    return { data: structuredClone({ notes: a.notes.filter(n => visible.has(n.chapterId)) }) };
  }
  if (rest === "/notes" && method === "POST") {
    const b = body as {
      chapterId: string;
      revision: number;
      kind: "highlight" | "note";
      anchor: { exact: string; prefix?: string; suffix?: string };
      body?: string;
    };
    if (!visible.has(b.chapterId)) return err(404, "Chapter not found");
    if (b.revision < 1 || b.revision > revisionOf(b.chapterId)) return err(400, "Unknown revision");
    if (!b.anchor?.exact?.trim() || Array.from(b.anchor.exact).length > 300)
      return err(400, "Invalid passage");
    if (b.kind === "highlight" && b.body !== undefined)
      return err(400, "A highlight has no note text");
    if (b.kind === "note" && !b.body?.trim()) return err(400, "A note needs text");
    if (a.notes.length >= fixtureMe.noteLimit)
      return err(409, "Note limit reached", { code: "note_limit" });
    if (a.notes.filter(n => n.chapterId === b.chapterId).length >= fixtureMe.noteLimitPerChapter)
      return err(409, "Note limit reached", { code: "note_limit" });
    const now = new Date().toISOString();
    const note: ReaderNoteWire = {
      id: uuid(),
      chapterId: b.chapterId,
      revision: b.revision,
      kind: b.kind,
      status: "ok",
      anchor: {
        exact: b.anchor.exact,
        prefix: b.anchor.prefix ?? "",
        suffix: b.anchor.suffix ?? "",
      },
      body: b.kind === "note" ? (b.body ?? "").trim() : null,
      createdAt: now,
      updatedAt: now,
    };
    a.notes.push(note);
    // A copy, as over the wire: the caller must never share the stored object.
    return { data: structuredClone(note) };
  }
  const nm = /^\/notes\/([^/]+)$/.exec(rest);
  if (nm) {
    const id = decodeURIComponent(nm[1]);
    const note = a.notes.find(n => n.id === id);
    if (method === "DELETE") {
      a.notes = a.notes.filter(n => n.id !== id);
      return NO_CONTENT;
    }
    if (!note || !visible.has(note.chapterId)) return err(404, "Note not found");
    if (method === "PATCH") {
      const b = (body ?? {}) as {
        body?: string | null;
        status?: "ok" | "orphaned";
        revision?: number;
        anchor?: { exact: string; prefix?: string; suffix?: string };
      };
      if (Object.keys(b).length === 0) return err(400, "Nothing to change");
      if ("body" in b) {
        if (b.body && b.body.trim()) {
          note.body = b.body.trim();
          note.kind = "note";
        } else {
          note.body = null;
          note.kind = "highlight";
        }
      }
      if (b.status) note.status = b.status;
      if (b.revision && b.revision > note.revision)
        note.revision = Math.min(b.revision, revisionOf(note.chapterId));
      if (b.anchor)
        note.anchor = {
          exact: b.anchor.exact,
          prefix: b.anchor.prefix ?? "",
          suffix: b.anchor.suffix ?? "",
        };
      note.updatedAt = new Date().toISOString();
      return { data: structuredClone(note) };
    }
  }
  return err(404, "Not found");
};
