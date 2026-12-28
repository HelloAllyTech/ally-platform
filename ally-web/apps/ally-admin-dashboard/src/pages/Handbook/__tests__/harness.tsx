import React from "react";

import { configureStore } from "@reduxjs/toolkit";
import { configure, fireEvent, render, screen } from "@testing-library/react";
import { Provider } from "react-redux";
import { MemoryRouter } from "react-router-dom";
import { vi } from "vitest";

import { baseAPI } from "../../../api/baseApi";

import { FakeEngine } from "./fakeEngine";

import type { HandbookOverview, HandbookSource } from "../../../api/handbook";

// Every Handbook suite renders the whole page over a fake network. On a busy machine (the full
// suite, CI) that can take longer than the default one second to settle, so the waits get a
// generous ceiling. They still return as soon as the page is ready, so a fast run is no slower.
// Each test file loads this module on its own, so the setting does not leak into other suites.
configure({ asyncUtilTimeout: 10_000 });
vi.setConfig({ testTimeout: 30_000 });

// Animation frames always run on the real clock here. jsdom drives every frame in a file from one
// shared interval, started on whichever clock is active. If a fake-timer test ends with a frame
// still waiting, that interval never fires again, and RTK Query (which batches its updates on a
// frame) stops updating the page for every later test in the file. Seen only on a busy machine.
const realSetTimeout = globalThis.setTimeout;
const realClearTimeout = globalThis.clearTimeout;
const frames = new Map<number, ReturnType<typeof setTimeout>>();
let lastFrame = 0;
window.requestAnimationFrame = callback => {
  const id = ++lastFrame;
  frames.set(
    id,
    realSetTimeout(() => {
      frames.delete(id);
      callback(performance.now());
    }, 16),
  );
  return id;
};
window.cancelAnimationFrame = id => {
  realClearTimeout(frames.get(id));
  frames.delete(id);
};

/**
 * A fake of the P1 backend and of the storage host, at the network layer, so the real page, the
 * real RTK Query slice and the real upload hook run against it. Everything a test needs to prove
 * about "what went over the wire" is in `server.requests` and `server.puts`.
 *
 * All fixtures are synthetic. The filenames used by tests are made up for the purpose and contain
 * nothing real.
 */

export interface LoggedRequest {
  method: string;
  /** Path and query, as sent. */
  url: string;
  headers: Record<string, string>;
  body: string;
}

export interface LoggedPut {
  url: string;
  headers: Record<string, string>;
  /** The exact body object handed to `xhr.send`. */
  body: unknown;
}

export const source = (over: Partial<HandbookSource> = {}): HandbookSource => ({
  id: "src-1",
  label: "Document 001",
  alias: null,
  fileType: "pdf",
  pages: 120,
  sizeBytes: 1_000_000,
  status: "ready",
  errorCode: null,
  duplicateOfLabel: null,
  noteCount: 40,
  includedInVersion: null,
  canRetry: false,
  createdAt: "2026-12-01T10:00:00.000Z",
  ...over,
});

export const overviewOf = (
  sources: HandbookSource[],
  over: Partial<HandbookOverview> = {},
): HandbookOverview => {
  const live = sources.filter(s => s.status !== "removed");
  const reading = live.filter(s => ["uploading", "queued", "reading"].includes(s.status)).length;
  const ready = live.filter(s => s.status === "ready").length;
  return {
    slug: "ai",
    title: "AI",
    visibility: "hidden",
    documents: live.length,
    reading,
    ready,
    failed: live.filter(s => s.status === "failed").length,
    pending: live.filter(s => s.status === "ready" && !s.includedInVersion).length,
    keyPoints: live.filter(s => s.status === "ready").reduce((n, s) => n + s.noteCount, 0),
    nextStep: live.length === 0 ? "add_documents" : reading > 0 ? "reading" : "ready",
    ...over,
  };
};

export class FakeServer {
  sources: HandbookSource[] = [];
  /** Overrides applied on top of the overview derived from `sources`. */
  overviewOver: Partial<HandbookOverview> = {};
  requests: LoggedRequest[] = [];
  puts: LoggedPut[] = [];
  /** Per-path status overrides, "METHOD /path". */
  failures = new Map<string, number>();
  /** Upload URLs whose PUT should fail. */
  failingPuts = new Set<string>();
  /**
   * The update engine (part 2). Off by default so the part-1 suites see the first release's
   * overview (no `state`); `withEngine()` turns it on.
   */
  engine: FakeEngine | null = null;
  private nextLabel = 1;

  constructor(initial: HandbookSource[] = []) {
    this.sources = initial;
    this.nextLabel = initial.length + 1;
  }

  /** Answer as the engine-era server: Overview `state`, runs, versions, outline, flags, settings. */
  withEngine(): FakeEngine {
    this.engine = new FakeEngine();
    this.engine.onPublish = id => {
      this.sources.forEach(s => {
        if (s.status === "ready" && !s.includedInVersion) s.includedInVersion = id;
      });
    };
    return this.engine;
  }

  overview(): HandbookOverview {
    const base = overviewOf(this.sources, this.overviewOver);
    if (!this.engine) return base;
    return {
      ...base,
      visibility: this.engine.visibility,
      ...this.engine.overview(base),
      ...this.overviewOver,
    };
  }

  count(method: string, path: string): number {
    return this.requests.filter(r => r.method === method && r.url.split("?")[0] === path).length;
  }

  handle(
    method: string,
    path: string,
    body: string,
    query = new URLSearchParams(),
  ): [number, unknown] {
    const fail = this.failures.get(`${method} ${path}`);
    if (fail) return [fail, { message: "nope" }];
    if (method === "GET" && path === "/api/v1/handbooks/ai/overview") {
      return [200, this.overview()];
    }
    const engine = this.engine?.handle(method, path, body, query);
    if (engine) return engine;
    if (method === "GET" && path === "/api/v1/handbooks/ai/sources") {
      return [200, { sources: [...this.sources].reverse() }];
    }
    if (method === "POST" && path === "/api/v1/handbooks/ai/sources/presign") {
      const parsed = JSON.parse(body) as { fileType: "pdf" | "epub"; sizeBytes: number };
      const n = this.nextLabel++;
      const row = source({
        id: `src-${n}`,
        label: `Document ${String(n).padStart(3, "0")}`,
        fileType: parsed.fileType,
        sizeBytes: parsed.sizeBytes,
        status: "uploading",
        pages: null,
        noteCount: 0,
      });
      this.sources.push(row);
      return [
        201,
        {
          sourceId: row.id,
          label: row.label,
          uploadUrl: `https://storage.invalid/temp/${row.id}?sig=abc`,
          contentType: parsed.fileType === "pdf" ? "application/pdf" : "application/epub+zip",
          expiresInSeconds: 900,
          maxBytes: 50 * 1024 * 1024,
        },
      ];
    }
    const confirm = path.match(/^\/api\/v1\/handbooks\/ai\/sources\/([^/]+)\/confirm$/);
    if (method === "POST" && confirm) {
      const row = this.sources.find(s => s.id === confirm[1]);
      if (!row) return [404, {}];
      row.status = "queued";
      return [200, row];
    }
    const retry = path.match(/^\/api\/v1\/handbooks\/ai\/sources\/([^/]+)\/retry$/);
    if (method === "POST" && retry) {
      const row = this.sources.find(s => s.id === retry[1]);
      if (!row) return [404, {}];
      row.status = "queued";
      row.errorCode = null;
      row.canRetry = false;
      return [200, row];
    }
    const one = path.match(/^\/api\/v1\/handbooks\/ai\/sources\/([^/]+)$/);
    if (method === "PATCH" && one) {
      const row = this.sources.find(s => s.id === one[1]);
      if (!row) return [404, {}];
      row.alias = (JSON.parse(body) as { alias: string }).alias || null;
      return [200, row];
    }
    if (method === "DELETE" && one) {
      const row = this.sources.find(s => s.id === one[1]);
      if (!row) return [404, {}];
      const removedKeyPoints = row.noteCount;
      row.status = "removed";
      row.noteCount = 0;
      return [200, { removedKeyPoints }];
    }
    return [404, { message: "unexpected" }];
  }
}

/**
 * Stand-in for XMLHttpRequest that finishes the PUT on its own (progress, then load) unless the
 * server says that URL fails. Records the body object, which is how a test sees that a bare file
 * and not a multipart form was sent.
 */
export const installFakeXhr = (server: FakeServer) => {
  class FakeXhr {
    status = 0;
    responseText = "";
    onload: (() => void) | null = null;
    onerror: (() => void) | null = null;
    onabort: (() => void) | null = null;
    upload: { onprogress: ((e: unknown) => void) | null } = { onprogress: null };
    private method = "";
    private url = "";
    private headers: Record<string, string> = {};

    open(method: string, url: string) {
      this.method = method;
      this.url = url;
    }
    setRequestHeader(name: string, value: string) {
      this.headers[name] = value;
    }
    send(body: unknown) {
      server.puts.push({ url: this.url, headers: { ...this.headers }, body });
      queueMicrotask(() => {
        this.upload.onprogress?.({ lengthComputable: true, loaded: 5, total: 10 });
        if (server.failingPuts.has(this.url)) {
          this.status = 403;
          this.onload?.();
        } else {
          this.status = 200;
          this.onload?.();
        }
      });
    }
    abort() {
      this.onabort?.();
    }
  }
  vi.stubGlobal("XMLHttpRequest", FakeXhr);
};

export const installFakeFetch = (server: FakeServer) => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (request: Request) => {
      const text = await request.clone().text();
      const url = new URL(request.url);
      server.requests.push({
        method: request.method,
        url: `${url.pathname}${url.search}`,
        headers: Object.fromEntries(request.headers.entries()),
        body: text,
      });
      const [status, body] = server.handle(request.method, url.pathname, text, url.searchParams);
      return new Response(JSON.stringify(body), {
        status,
        headers: { "Content-Type": "application/json" },
      });
    }),
  );
};

export const makeStore = () =>
  configureStore({
    reducer: { [baseAPI.reducerPath]: baseAPI.reducer },
    middleware: getDefault => getDefault().concat(baseAPI.middleware),
  });

export const renderWithStore = (ui: React.ReactElement, route = "/book/ai") => {
  const store = makeStore();
  const result = render(
    <Provider store={store}>
      <MemoryRouter initialEntries={[route]}>{ui}</MemoryRouter>
    </Provider>,
  );
  return { store, ...result };
};

export const pdf = (name: string, bytes = 10) =>
  new File([new Uint8Array(bytes)], name, { type: "application/pdf" });

/** A row's actions menu trigger, named by its aria-label. */
export const rowMenu = (label: string): HTMLElement =>
  screen.getByRole("button", { name: `Actions for ${label}` });

/** Opens a row's actions menu the way a keyboard does (Radix opens on Enter). */
export const openRowMenu = (label: string): void => {
  fireEvent.keyDown(rowMenu(label), { key: "Enter" });
};
