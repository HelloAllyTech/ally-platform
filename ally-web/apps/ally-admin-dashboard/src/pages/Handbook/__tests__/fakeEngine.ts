import type {
  HandbookChapter,
  HandbookFlag,
  HandbookNode,
  HandbookOverview,
  HandbookPreview,
  HandbookRun,
  HandbookSettings,
  HandbookVersionRow,
  HandbookVersionReview,
} from "../../../api/handbook";

/**
 * A fake of the generation engine's admin API (ally-be `handbook-generation.controller.ts`,
 * `handbook-flags-admin.controller.ts`), shaped like the real views. No test framework in here, so
 * the same fake drives the vitest suites and a browser harness.
 *
 * All content is synthetic and written for the purpose: chapter titles and text are made up, and
 * nothing here is or resembles a key point, a source or a filename.
 */

export type Reply = [number, unknown];

const BASE = "/api/v1/handbooks/ai";

export const run = (over: Partial<HandbookRun> = {}): HandbookRun => ({
  id: "11111111-1111-4111-8111-111111111111",
  kind: "update",
  status: "running",
  phase: "writing",
  progress: { done: 12, total: 22 },
  spentUsd: 3.4,
  capUsd: 10,
  keptChapters: 12,
  errorCode: null,
  issues: [],
  resultVersionId: null,
  startedAt: "2026-12-03T09:00:00.000Z",
  finishedAt: null,
  ...over,
});

export const versionRow = (over: Partial<HandbookVersionRow> = {}): HandbookVersionRow => ({
  id: "v7",
  number: 7,
  status: "published",
  publishedAt: "2026-12-03T10:00:00.000Z",
  summary: { added: 3, updated: 22, merged: 1, removed: 0 },
  costUsd: 4.2,
  restoredFrom: null,
  ...over,
});

export const node = (over: Partial<HandbookNode> & { id: string }): HandbookNode => ({
  parentId: null,
  type: "chapter",
  title: over.id,
  slug: over.id,
  level: "beginner",
  readingMinutes: 6,
  hidden: false,
  revision: 2,
  lastChange: {
    grade: "meaningful",
    whatChanged: "Adds a worked example.",
    at: "2026-12-03T09:30:00.000Z",
  },
  ...over,
});

/** A small synthetic outline: one section, two subsections, three chapters. */
export const sampleOutline = (): HandbookNode[] => [
  node({
    id: "sec-1",
    type: "section",
    title: "Getting started",
    level: null,
    readingMinutes: null,
    revision: null,
    lastChange: null,
  }),
  node({
    id: "sub-1",
    parentId: "sec-1",
    type: "subsection",
    title: "First ideas",
    level: null,
    readingMinutes: null,
    revision: null,
    lastChange: null,
  }),
  node({ id: "ch-1", parentId: "sub-1", title: "What a model predicts" }),
  node({
    id: "ch-2",
    parentId: "sub-1",
    title: "Why answers vary",
    level: "intermediate",
    hidden: true,
  }),
  node({
    id: "sub-2",
    parentId: "sec-1",
    type: "subsection",
    title: "Checking work",
    level: null,
    readingMinutes: null,
    revision: null,
    lastChange: null,
  }),
  node({
    id: "ch-3",
    parentId: "sub-2",
    title: "Testing an answer",
    revision: 1,
    lastChange: { grade: "new", whatChanged: null, at: "2026-12-01T09:00:00.000Z" },
  }),
];

export const SAMPLE_BODY = [
  "## Why it matters",
  "",
  "A model guesses the next word. That is **all** it does, and it is enough to be useful.",
  "",
  "See [the next chapter](/book/ai/getting-started/first-ideas/why-answers-vary) or [a bad link](javascript:alert(1)).",
  "",
  "<script>window.__injected = true</script>",
  "",
  '```mermaid alt="Three boxes in a row: prompt, model, answer" caption="From prompt to answer"',
  "flowchart LR",
  "  A[Prompt] --> B[Model] --> C[Answer]",
  "```",
  "",
  ":::deeper How the guess is made",
  "Each word gets a score, and one is picked.",
  ":::",
  "",
  ":::views Is fluency a sign of accuracy?",
  "It mostly is, for common facts.",
  "",
  "It is not: fluent text can still be wrong.",
  ":::",
  "",
  "![an image](https://example.invalid/x.png)",
].join("\n");

export const chapterOf = (
  n: HandbookNode,
  over: Partial<HandbookChapter> = {},
): HandbookChapter => ({
  ...n,
  bodyMd: SAMPLE_BODY,
  inShort: "A model predicts the next word, again and again.",
  takeaways: ["It predicts, it doesn't look up.", "Fluent isn't the same as right."],
  history:
    n.revision === null
      ? []
      : Array.from({ length: n.revision }, (_, i) => ({
          revision: n.revision! - i,
          grade: i === n.revision! - 1 ? "new" : (n.lastChange?.grade ?? "small"),
          whatChanged: i === n.revision! - 1 ? null : (n.lastChange?.whatChanged ?? null),
          at: "2026-12-03T09:30:00.000Z",
        })),
  ...over,
});

export const flag = (over: Partial<HandbookFlag> = {}): HandbookFlag => ({
  id: "f1",
  nodeId: "ch-1",
  chapterTitle: "What a model predicts",
  revision: 2,
  kind: "unclear",
  text: "The second paragraph lost me.",
  status: "new",
  at: "2026-12-03T11:00:00.000Z",
  ...over,
});

export const preview = (over: Partial<HandbookPreview> = {}): HandbookPreview => ({
  runId: "22222222-2222-4222-8222-222222222222",
  firstGeneration: false,
  changed: [
    { nodeId: "ch-1", title: "What a model predicts", reason: "2 new key points" },
    { nodeId: "ch-3", title: "Testing an answer", reason: "1 key point removed" },
  ],
  added: [{ title: "New material", reason: "4 new key points that fit no chapter yet" }],
  merged: [],
  removed: [],
  estimate: { lowUsd: 4.1, highUsd: 6.8, chapters: 2 },
  suggestedCapUsd: 10,
  ...over,
});

export const firstPreview = (): HandbookPreview =>
  preview({
    firstGeneration: true,
    changed: [],
    added: [
      { title: "Getting started", reason: "12 chapters from 140 key points" },
      { title: "Checking work", reason: "9 chapters from 96 key points" },
    ],
    estimate: { lowUsd: 18.2, highUsd: 41.6, chapters: 21 },
    suggestedCapUsd: 45,
  });

/** The extra Overview fields the engine adds, worked out with the server's own rules. */
export interface EngineOverview {
  state: HandbookOverview["state"];
  version: HandbookOverview["version"];
  run: HandbookRun | null;
  keyPointsTotal: number;
  chapters: number;
  flagsNew: number;
  nudge: boolean;
  issues: NonNullable<HandbookOverview["issues"]>;
}

export class FakeEngine {
  visibility: "hidden" | "live" = "hidden";
  run: HandbookRun | null = null;
  versions: HandbookVersionRow[] = [];
  outline: HandbookNode[] = [];
  chapterOver: Record<string, Partial<HandbookChapter>> = {};
  flags: HandbookFlag[] = [];
  settings: HandbookSettings = {
    voice: "balanced",
    tagline: "A plain guide to working with AI.",
    aboutText: "Written by AI from documents our team chose.",
    newWindowDays: 14,
    nudgeAfterDocuments: 5,
    defaultCapUsd: 10,
  };
  nextPreview: HandbookPreview = preview();
  /** "METHOD path-suffix" → a reply to give instead (status, body). */
  failures = new Map<string, Reply>();
  /** Browser harness only: each poll of a running update moves it on. */
  autoAdvance = false;
  /** Called when a fake update publishes, so the documents fake can mark its documents included. */
  onPublish: ((versionId: string) => void) | null = null;
  calls: { method: string; path: string; body: string }[] = [];

  /** Overview fields, given the document counts the P1 fake works out. */
  overview(counts: {
    documents: number;
    reading: number;
    ready: number;
    pending: number;
    keyPoints: number;
  }): EngineOverview {
    const published = this.versions.find(v => v.status === "published") ?? null;
    const active =
      this.run && !["done", "cancelled", "previewed"].includes(this.run.status) ? this.run : null;
    let state: EngineOverview["state"];
    if (counts.documents === 0) state = "empty";
    else if (counts.reading > 0) state = "reading";
    else if (active?.status === "running") state = "running";
    else if (active?.status === "paused_cap") state = "paused_cap";
    else if (active?.status === "failed") state = "failed";
    else if (active?.status === "held") state = "held";
    else if (!published && counts.ready >= 1) state = "ready_first";
    else if (counts.pending > 0) state = "pending";
    else state = "up_to_date";
    return {
      state,
      version: published
        ? { id: published.id, number: published.number, publishedAt: published.publishedAt ?? "" }
        : null,
      run: this.run && this.run.status !== "previewed" ? this.run : null,
      keyPointsTotal: counts.keyPoints,
      chapters: this.outline.filter(n => n.type === "chapter").length,
      flagsNew: this.flags.filter(f => f.status === "new").length,
      nudge: counts.pending >= this.settings.nudgeAfterDocuments,
      issues: active?.status === "held" ? active.issues : [],
    };
  }

  /** Answers an engine route, or null when the path isn't one. */
  handle(method: string, fullPath: string, body: string, query: URLSearchParams): Reply | null {
    if (!fullPath.startsWith(`${BASE}/`)) return null;
    const path = fullPath.slice(BASE.length);
    const key = `${method} ${path}`;
    const known =
      /^\/(updates\/(preview|run)|runs\/|versions|visibility|outline|chapters\/|nodes\/|flags|settings)/.test(
        path,
      );
    if (!known) return null;
    this.calls.push({ method, path, body });
    const fail = this.failures.get(key);
    if (fail) return fail;
    const json = body ? (JSON.parse(body) as Record<string, unknown>) : {};

    if (method === "POST" && path === "/updates/preview") {
      if (this.run?.status === "running") {
        return [409, { message: "An update is already running.", code: "run_in_progress" }];
      }
      this.run = {
        ...run({
          id: this.nextPreview.runId,
          kind: this.nextPreview.firstGeneration ? "first" : "update",
        }),
        status: "previewed",
        phase: null,
        progress: null,
        spentUsd: 0,
        capUsd: null,
        keptChapters: 0,
      };
      return [200, this.nextPreview];
    }
    if (method === "POST" && path === "/updates/run") {
      if (!this.run || this.run.id !== json.runId)
        return [409, { message: "This preview is out of date." }];
      if (this.run.status !== "previewed") return [200, this.run];
      this.run = {
        ...this.run,
        status: "running",
        phase: "sorting",
        capUsd: Number(json.capUsd),
        progress: { done: 0, total: this.nextPreview.estimate.chapters },
      };
      return [200, this.run];
    }
    const runPath = path.match(/^\/runs\/([^/]+)(\/(resume|cancel))?$/);
    if (runPath) {
      if (!this.run || this.run.id !== runPath[1]) return [404, { message: "Update not found" }];
      if (method === "GET") {
        if (this.autoAdvance) this.advance();
        return [200, this.run];
      }
      if (runPath[3] === "resume") {
        const cap = json.capUsd === undefined ? this.run.capUsd : Number(json.capUsd);
        this.run = {
          ...this.run,
          status: "running",
          capUsd: cap,
          errorCode: null,
          issues: [],
          phase: this.run.phase ?? "writing",
          finishedAt: null,
        };
        return [200, this.run];
      }
      if (runPath[3] === "cancel") {
        this.run = { ...this.run, status: "cancelled", finishedAt: "2026-12-03T12:00:00.000Z" };
        return [200, this.run];
      }
    }
    if (method === "GET" && path === "/versions") return [200, { versions: this.versions }];
    const version = path.match(/^\/versions\/([^/]+)(\/restore)?$/);
    if (version) {
      const row = this.versions.find(v => v.id === version[1]);
      if (!row) return [404, { message: "Version not found" }];
      if (version[2]) {
        if (this.run?.status === "running") return [409, { message: "An update is running." }];
        if (row.status !== "superseded") return [409, { message: "Not restorable." }];
        const next = versionRow({
          id: `v${this.versions[0].number + 1}`,
          number: this.versions[0].number + 1,
          restoredFrom: row.number,
          costUsd: null,
          publishedAt: "2026-12-04T10:00:00.000Z",
        });
        this.versions = [
          next,
          ...this.versions.map(v =>
            v.status === "published" ? { ...v, status: "superseded" as const } : v,
          ),
        ];
        return [200, { versionId: next.id }];
      }
      const review: HandbookVersionReview = {
        ...row,
        changes: [
          {
            kind: "added",
            nodeId: "ch-3",
            title: "Testing an answer",
            grade: "new",
            whatChanged: null,
          },
          {
            kind: "updated",
            nodeId: "ch-1",
            title: "What a model predicts",
            grade: "meaningful",
            whatChanged: "Adds a worked example.",
          },
          {
            kind: "removed",
            nodeId: "ch-9",
            title: "An old chapter",
            grade: null,
            whatChanged: null,
          },
        ],
      };
      return [200, review];
    }
    if (method === "POST" && path === "/visibility") {
      this.visibility = json.visibility === "live" ? "live" : "hidden";
      return [200, { visibility: this.visibility }];
    }
    if (method === "GET" && path === "/outline") return [200, { nodes: this.outline }];
    const chapter = path.match(/^\/chapters\/([^/]+)$/);
    if (method === "GET" && chapter) {
      const n = this.outline.find(x => x.id === chapter[1] && x.type === "chapter");
      if (!n) return [404, { message: "Chapter not found" }];
      return [200, chapterOf(n, this.chapterOver[n.id])];
    }
    const hide = path.match(/^\/nodes\/([^/]+)\/(hide|unhide|grade)$/);
    if (method === "POST" && hide) {
      const n = this.outline.find(x => x.id === hide[1]);
      if (!n) return [404, { message: "Chapter not found" }];
      if (hide[2] === "grade") {
        n.lastChange = {
          ...(n.lastChange ?? { whatChanged: null, at: "" }),
          grade: String(json.grade),
        };
        this.chapterOver[n.id] = {
          ...(this.chapterOver[n.id] ?? {}),
        };
        const view = chapterOf(n, this.chapterOver[n.id]);
        view.history = view.history.map(h =>
          h.revision === json.revision ? { ...h, grade: String(json.grade) } : h,
        );
        this.chapterOver[n.id] = { history: view.history };
        return [
          200,
          {
            ...view,
            gradeNote:
              json.grade === "small"
                ? "Saved. No Updated mark. No new version was made."
                : "Saved. Readers see it marked Updated. No new version was made.",
          },
        ];
      }
      n.hidden = hide[2] === "hide";
      return [200, { hidden: n.hidden }];
    }
    if (method === "GET" && path === "/flags") {
      const status = query.get("status");
      return [200, { flags: this.flags.filter(f => !status || f.status === status) }];
    }
    const flagPath = path.match(/^\/flags\/([^/]+)$/);
    if (method === "PATCH" && flagPath) {
      const f = this.flags.find(x => x.id === flagPath[1]);
      if (!f) return [404, { message: "Flag not found" }];
      f.status = json.status as HandbookFlag["status"];
      return [200, f];
    }
    if (method === "GET" && path === "/settings") return [200, this.settings];
    if (method === "PATCH" && path === "/settings") {
      this.settings = { ...this.settings, ...(json as Partial<HandbookSettings>) };
      return [200, this.settings];
    }
    return [404, { message: "unexpected" }];
  }

  /** One step of a running update (browser harness): phases, then chapters, then done. */
  advance() {
    const r = this.run;
    if (!r || r.status !== "running") return;
    const total = r.progress?.total ?? 4;
    const done = r.progress?.done ?? 0;
    if (r.phase === "sorting")
      this.run = { ...r, phase: r.kind === "first" ? "outlining" : "writing" };
    else if (r.phase === "outlining") this.run = { ...r, phase: "writing" };
    else if (r.phase === "writing" && done < total) {
      const spent = Math.round((r.spentUsd + 0.6) * 100) / 100;
      if (r.capUsd !== null && spent >= r.capUsd) {
        this.run = {
          ...r,
          status: "paused_cap",
          spentUsd: spent,
          errorCode: "cap_reached",
          keptChapters: done,
        };
        return;
      }
      this.run = {
        ...r,
        progress: { done: done + 1, total },
        spentUsd: spent,
        keptChapters: done + 1,
      };
    } else if (r.phase === "writing") this.run = { ...r, phase: "checking" };
    else if (r.phase === "checking") this.run = { ...r, phase: "publishing" };
    else {
      const number = (this.versions[0]?.number ?? 0) + 1;
      const made = versionRow({
        id: `v${number}`,
        number,
        publishedAt: "2026-12-03T12:00:00.000Z",
        summary: { added: 0, updated: total, merged: 0, removed: 0 },
        costUsd: r.spentUsd,
      });
      this.versions = [
        made,
        ...this.versions.map(v =>
          v.status === "published" ? { ...v, status: "superseded" as const } : v,
        ),
      ];
      this.run = {
        ...r,
        status: "done",
        resultVersionId: made.id,
        finishedAt: "2026-12-03T12:00:00.000Z",
      };
      this.onPublish?.(made.id);
    }
  }
}
