import React from "react";

import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  firstPreview,
  preview,
  run,
  sampleOutline,
  versionRow,
  type FakeEngine,
} from "./fakeEngine";
import { FakeServer, installFakeFetch, installFakeXhr, renderWithStore, source } from "./harness";

// The real page, the real RTK Query slice, over a fake network (as part 1's suites).
vi.mock("@api", async () => await import("../../../api/handbook"));
vi.mock("@store", () => ({
  store: { dispatch: vi.fn(), getState: vi.fn(), subscribe: vi.fn() },
}));
vi.mock("@components", () => ({
  cellTypes: new Proxy({}, { get: (_target, prop) => prop }),
}));
const toast = vi.hoisted(() => ({ error: vi.fn(), success: vi.fn() }));
vi.mock("sonner", () => ({ toast }));
// Diagrams are drawn by mermaid in the browser; here the source stands in for the drawing.
vi.mock("../../../components/markdown/MermaidBlock", () => ({
  MermaidBlock: ({ chart }: { chart: string }) => <pre data-testid="mermaid">{chart}</pre>,
}));

const { Handbook } = await import("../Handbook");

let server: FakeServer;
let engine: FakeEngine;

/** Live book at version 7, two new documents waiting, unless `setup` says otherwise. */
const open = (
  setup: (e: FakeEngine, s: FakeServer) => void = () => undefined,
  route = "/book/ai",
) => {
  server = new FakeServer([
    source({ id: "a", includedInVersion: "v7" }),
    source({ id: "b", label: "Document 002", includedInVersion: "v7" }),
    source({ id: "c", label: "Document 003" }),
    source({ id: "d", label: "Document 004" }),
  ]);
  engine = server.withEngine();
  engine.visibility = "live";
  engine.versions = [
    versionRow(),
    versionRow({ id: "v6", number: 6, status: "superseded", publishedAt: "2026-11-20T10:00:00Z" }),
  ];
  engine.outline = sampleOutline();
  setup(engine, server);
  installFakeFetch(server);
  installFakeXhr(server);
  return renderWithStore(<Handbook />, route);
};

const headline = () => screen.findByTestId("handbook-headline");
const primary = () => screen.getByTestId("handbook-primary");
const posts = (suffix: string) =>
  server.requests.filter(r => r.method === "POST" && r.url.endsWith(suffix));

beforeEach(() => {
  toast.error.mockClear();
  toast.success.mockClear();
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("Overview: one primary action per state", () => {
  it("empty: Add your first documents, drop zone, Add documents is not a second primary", async () => {
    open((_e, s) => {
      s.sources = [];
    });
    expect(await headline()).toHaveTextContent("Add your first documents");
    expect(screen.getByTestId("handbook-dropzone")).toBeInTheDocument();
    expect(screen.queryByTestId("handbook-primary")).toBeNull();
  });

  it("reading: Reading N of M, and no button", async () => {
    open((_e, s) => {
      s.sources[2].status = "reading";
    });
    expect(await headline()).toHaveTextContent("Reading 3 of 4 documents…");
    expect(screen.queryByTestId("handbook-primary")).toBeNull();
  });

  it("ready_first: Build the first version, Preview the handbook; the switch can't go live yet", async () => {
    open((e, s) => {
      e.versions = [];
      e.visibility = "hidden";
      s.sources.forEach(x => (x.includedInVersion = null));
    });
    expect(await headline()).toHaveTextContent("4 documents are ready. Build the first version.");
    expect(primary()).toHaveTextContent("Preview the handbook");
    expect(screen.getByTestId("handbook-status-line")).toHaveTextContent(
      "Handbook: Hidden from readers · No version yet",
    );
    expect(screen.getByRole("switch")).toBeDisabled();
    expect(
      screen.getByText("You can make it live once the first version is written."),
    ).toBeInTheDocument();
  });

  it("pending: N new documents are ready, Preview changes; status line names the version", async () => {
    open();
    expect(await headline()).toHaveTextContent("2 new documents are ready.");
    expect(primary()).toHaveTextContent("Preview changes");
    expect(screen.getByTestId("handbook-status-line")).toHaveTextContent(
      "Handbook: Live · Version 7 · Updated 3 Dec",
    );
  });

  it("pending with the nudge: worth updating", async () => {
    open(e => {
      e.settings.nudgeAfterDocuments = 2;
    });
    expect(await headline()).toHaveTextContent("2 new documents are ready — worth updating.");
    expect(primary()).toHaveTextContent("Preview changes");
  });

  it("up to date and live: Add documents", async () => {
    open((_e, s) => {
      s.sources = s.sources.slice(0, 2);
    });
    expect(await headline()).toHaveTextContent("The handbook is up to date.");
    expect(primary()).toHaveTextContent("Add documents");
  });

  it("up to date and hidden: Make live, which asks first and says what readers will see", async () => {
    open((e, s) => {
      s.sources = s.sources.slice(0, 2);
      e.visibility = "hidden";
    });
    expect(await headline()).toHaveTextContent("hidden from readers");
    fireEvent.click(primary());
    await screen.findByTestId("handbook-visibility-dialog");
    const dialog = screen.getByRole("dialog");
    expect(dialog).toHaveTextContent("Readers will be able to open version 7 straight away.");
    expect(dialog).toHaveTextContent("You can hide it again at any time.");
    expect(engine.visibility).toBe("hidden");
    fireEvent.click(within(dialog).getByRole("button", { name: "Make live" }));
    await waitFor(() => expect(engine.visibility).toBe("live"));
  });

  it("hidden with new documents: a banner says readers can't see it, the primary stays Preview", async () => {
    open(e => {
      e.visibility = "hidden";
    });
    await headline();
    expect(screen.getByTestId("handbook-hidden-banner")).toHaveTextContent(
      "Not visible to readers",
    );
    expect(primary()).toHaveTextContent("Preview changes");
  });

  it("running: phases in plain words, the count, money against the limit, and Stop (not primary)", async () => {
    open(e => {
      e.run = run({ progress: { done: 12, total: 22 }, spentUsd: 3.4, capUsd: 10 });
    });
    expect(await headline()).toHaveTextContent("Updating the handbook…");
    const progress = screen.getByTestId("handbook-run-progress");
    expect(progress).toHaveTextContent("Sorting new material");
    expect(progress).toHaveTextContent("Updating chapters (12 of 22)");
    expect(progress).toHaveTextContent("Checking quality");
    expect(progress).toHaveTextContent("Publishing");
    expect(progress.querySelector('[data-phase="writing"]')).toHaveAttribute("data-state", "now");
    expect(progress.querySelector('[data-phase="sorting"]')).toHaveAttribute("data-state", "done");
    expect(screen.getByTestId("handbook-run-spent")).toHaveTextContent(
      "$3.40 spent of your $10 limit",
    );
    expect(screen.getByText(/You can leave this page/)).toBeInTheDocument();
    expect(screen.queryByTestId("handbook-primary")).toBeNull();
    expect(screen.getByTestId("handbook-stop")).toHaveTextContent("Stop this update");
  });

  it("paused at the limit: what stopped, that nothing was published and work is kept", async () => {
    open(e => {
      e.run = run({
        status: "paused_cap",
        errorCode: "cap_reached",
        progress: { done: 15, total: 22 },
        spentUsd: 10.04,
        capUsd: 10,
      });
    });
    expect(await headline()).toHaveTextContent(
      "Stopped at 15 of 22 chapters to stay under your $10 limit.",
    );
    expect(screen.getByText(/Nothing was published; finished work is kept/)).toBeInTheDocument();
    expect(primary()).toHaveTextContent("Raise limit and continue");
  });

  it("failed: the reason in words, what was kept, Try again", async () => {
    open(e => {
      e.run = run({ status: "failed", errorCode: "processing_failed", keptChapters: 4 });
    });
    expect(await headline()).toHaveTextContent(
      "The update stopped because of a problem on our side.",
    );
    expect(screen.getByText(/4 chapters already written are kept/)).toBeInTheDocument();
    expect(screen.getByText(/readers still see the current version/)).toBeInTheDocument();
    expect(primary()).toHaveTextContent("Try again");
    expect(document.body).not.toHaveTextContent("processing_failed");
  });

  it("failed with nothing to write from: Add documents instead of a retry that can't work", async () => {
    open(e => {
      e.run = run({ status: "failed", errorCode: "no_material", keptChapters: 0 });
    });
    expect(await headline()).toHaveTextContent("there were no key points to write from");
    expect(primary()).toHaveTextContent("Add documents");
  });

  it("held: N chapters need attention, Review issues", async () => {
    open(e => {
      e.run = run({
        status: "held",
        errorCode: "gate_failed",
        issues: [
          { code: "word_count", nodeId: "ch-1", title: "What a model predicts" },
          { code: "dead_link", nodeId: "ch-3", title: "Testing an answer" },
          { code: "cycle" },
        ],
      });
    });
    expect(await headline()).toHaveTextContent(
      "2 chapters need attention before this can go live.",
    );
    expect(primary()).toHaveTextContent("Review issues");
    expect(screen.getByTestId("handbook-attention")).toHaveTextContent(
      "The quality check found 3 problems",
    );
  });

  it("counts chapters and new reader flags", async () => {
    open(e => {
      e.flags = [
        {
          id: "f1",
          nodeId: "ch-1",
          chapterTitle: "x",
          revision: 1,
          kind: "unclear",
          text: null,
          status: "new",
          at: "2026-12-03T00:00:00Z",
        },
      ];
    });
    await headline();
    expect(screen.getByTestId("handbook-flags-card")).toHaveTextContent("1 new");
    fireEvent.click(within(screen.getByTestId("handbook-flags-card")).getByRole("button"));
    expect(await screen.findByTestId("handbook-flags")).toBeInTheDocument();
  });

  it("keeps the first-visit strip, step ③ current, with no 'coming next'", async () => {
    open();
    await headline();
    const steps = screen.getByTestId("handbook-steps");
    expect(steps.querySelector('[data-current="true"]')).toHaveTextContent("Update the handbook");
    expect(steps).not.toHaveTextContent(/coming next/i);
  });
});

describe("Update flow: preview → confirm → run", () => {
  const openPreview = async () => {
    await headline();
    fireEvent.click(primary());
    return screen.findByTestId("handbook-update-panel");
  };

  it("previews for free: what changes and why, an estimate, a spending limit, and nothing spent", async () => {
    open();
    const panel = await openPreview();
    expect(await within(panel).findByTestId("handbook-preview-summary")).toHaveTextContent(
      "2 chapters will change, 1 new, 0 merged, 0 removed",
    );
    expect(panel).toHaveTextContent("What a model predicts");
    expect(panel).toHaveTextContent("2 new key points");
    expect(panel).toHaveTextContent("Nothing has been spent. Previewing is free.");
    expect(within(panel).getByTestId("handbook-estimate")).toHaveTextContent(
      "Estimated cost $4–7 for writing 2 chapters",
    );
    expect(within(panel).getByRole("spinbutton")).toHaveValue("10");
    // The state's primary steps aside while the panel is the next step.
    expect(screen.queryByTestId("handbook-primary")).toBeNull();
    expect(posts("/updates/run")).toHaveLength(0);
  });

  it("a first version previews the planned sections and chapter counts", async () => {
    open((e, s) => {
      e.versions = [];
      e.visibility = "hidden";
      e.nextPreview = firstPreview();
      s.sources.forEach(x => (x.includedInVersion = null));
    });
    const panel = await openPreview();
    const first = await within(panel).findByTestId("handbook-preview-first");
    expect(first).toHaveTextContent("2 sections, about 21 chapters.");
    expect(first).toHaveTextContent("Getting started");
    expect(first).toHaveTextContent("12 chapters from 140 key points");
    expect(within(panel).getByRole("button", { name: "Write the first version" })).toBeEnabled();
  });

  it("Cancel closes the panel and spends nothing", async () => {
    open();
    const panel = await openPreview();
    await within(panel).findByTestId("handbook-confirm");
    fireEvent.click(within(panel).getByRole("button", { name: "Cancel" }));
    expect(screen.queryByTestId("handbook-update-panel")).toBeNull();
    expect(posts("/updates/run")).toHaveLength(0);
    expect(primary()).toHaveTextContent("Preview changes");
  });

  it("Update handbook sends the preview's run and the limit, and the Overview shows progress", async () => {
    open();
    const panel = await openPreview();
    const limit = await within(panel).findByRole("spinbutton");
    fireEvent.change(limit, { target: { value: "12" } });
    fireEvent.blur(limit);
    fireEvent.click(within(panel).getByTestId("handbook-update-confirm"));
    await waitFor(() => expect(posts("/updates/run")).toHaveLength(1));
    expect(JSON.parse(posts("/updates/run")[0].body)).toEqual({
      runId: preview().runId,
      capUsd: 12,
    });
    expect(await screen.findByTestId("handbook-run-progress")).toBeInTheDocument();
    expect(screen.queryByTestId("handbook-update-panel")).toBeNull();
  });

  it("won't start with a limit the server would refuse, and says why", async () => {
    open();
    const panel = await openPreview();
    const limit = await within(panel).findByRole("spinbutton");
    // The field clamps what is typed into 0.50 to 1,000, so an unusable limit is an empty one.
    fireEvent.change(limit, { target: { value: "" } });
    fireEvent.blur(limit);
    expect(
      await within(panel).findByText(/Enter an amount from \$0.50 to \$1,000/),
    ).toBeInTheDocument();
    expect(within(panel).getByTestId("handbook-update-confirm")).toBeDisabled();
  });

  it("warns, without blocking, when the limit is below the estimate", async () => {
    open();
    const panel = await openPreview();
    {
      const limit = await within(panel).findByRole("spinbutton");
      fireEvent.change(limit, { target: { value: "5" } });
      fireEvent.blur(limit);
    }
    expect(await within(panel).findByText(/below the estimate/)).toBeInTheDocument();
    expect(within(panel).getByTestId("handbook-update-confirm")).toBeEnabled();
  });

  it("an update already running (409) is said calmly and its progress shown", async () => {
    open();
    await headline();
    // Someone else started one after this page loaded: the preview answers 409 run_in_progress.
    engine.run = run();
    fireEvent.click(primary());
    await waitFor(() =>
      expect(screen.getByTestId("handbook-overview")).toHaveAttribute("data-view", "running"),
    );
    expect(posts("/updates/preview")).toHaveLength(1);
    expect(
      screen.getByText(/An update is already running, perhaps started by someone else/),
    ).toBeInTheDocument();
    expect(screen.getByTestId("handbook-run-progress")).toBeInTheDocument();
    expect(document.body).not.toHaveTextContent("run_in_progress");
  });

  it("a stale preview (409) asks to preview again, for free", async () => {
    open(e => {
      e.failures.set("POST /updates/run", [409, { message: "This preview is out of date." }]);
    });
    const panel = await openPreview();
    await within(panel).findByTestId("handbook-confirm");
    fireEvent.click(within(panel).getByTestId("handbook-update-confirm"));
    const problem = await within(panel).findByTestId("handbook-update-problem");
    expect(problem).toHaveTextContent("This preview is out of date");
    engine.failures.clear();
    fireEvent.click(within(problem).getByRole("button", { name: "Preview again" }));
    await waitFor(() => expect(posts("/updates/preview")).toHaveLength(2));
  });

  it("a failed start says nothing was spent", async () => {
    open(e => {
      e.failures.set("POST /updates/run", [500, { message: "nope" }]);
    });
    const panel = await openPreview();
    await within(panel).findByTestId("handbook-confirm");
    fireEvent.click(within(panel).getByTestId("handbook-update-confirm"));
    expect(await within(panel).findByTestId("handbook-update-problem")).toHaveTextContent(
      "The update didn't start. Nothing was spent. Try again.",
    );
  });

  it("no key points yet (400) says to wait for the documents", async () => {
    open(e => {
      e.failures.set("POST /updates/preview", [400, { message: "There are no key points yet." }]);
    });
    const panel = await openPreview();
    expect(await within(panel).findByTestId("handbook-update-problem")).toHaveTextContent(
      "Wait until your documents are read",
    );
  });

  it("a preview with nothing to change offers no paid button", async () => {
    open(e => {
      e.nextPreview = preview({
        changed: [],
        added: [],
        estimate: { lowUsd: 0, highUsd: 0, chapters: 0 },
      });
    });
    const panel = await openPreview();
    expect(await within(panel).findByTestId("handbook-preview-nothing")).toHaveTextContent(
      "Nothing would change",
    );
    expect(within(panel).queryByTestId("handbook-update-confirm")).toBeNull();
    expect(within(panel).getByRole("button", { name: "Close" })).toBeInTheDocument();
  });
});

describe("Update flow: while running and after it stops", () => {
  const realSetTimeout = globalThis.setTimeout;
  const flush = () =>
    act(async () => {
      await new Promise(resolve => realSetTimeout(resolve, 40));
    });
  const advance = async (ms: number) => {
    await act(async () => {
      await vi.advanceTimersByTimeAsync(ms);
    });
    await flush();
  };
  const runReads = () =>
    server.requests.filter(r => r.method === "GET" && /\/runs\//.test(r.url)).length;

  it("asks about the run every 2 s only while it runs, then refreshes and shows the result", async () => {
    vi.useFakeTimers({
      toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval"],
      shouldAdvanceTime: true,
    });
    open(e => {
      e.run = run({ progress: { done: 1, total: 2 } });
    });
    for (let i = 0; i < 50 && !screen.queryByTestId("handbook-run-progress"); i += 1) await flush();
    await advance(2100);
    const first = runReads();
    expect(first).toBeGreaterThan(0);

    engine.run = run({ progress: { done: 2, total: 2 } });
    await advance(2100);
    expect(screen.getByTestId("handbook-run-progress")).toHaveTextContent("(2 of 2)");

    // It publishes version 8 on the server.
    engine.versions = [
      versionRow({
        id: "v8",
        number: 8,
        publishedAt: "2026-12-03T12:00:00Z",
        summary: { added: 3, updated: 22, merged: 1, removed: 0 },
      }),
      ...engine.versions.map(v => ({ ...v, status: "superseded" as const })),
    ];
    engine.run = run({ status: "done", resultVersionId: "v8", finishedAt: "2026-12-03T12:00:00Z" });
    server.sources.forEach(s => (s.includedInVersion = "v8"));
    await advance(2100);
    for (let i = 0; i < 30 && !screen.queryByTestId("handbook-finished"); i += 1) await flush();
    const finished = screen.getByTestId("handbook-finished");
    expect(finished).toHaveTextContent("Version 8 is live. +3 new · 22 updated · 1 merged");
    expect(within(finished).getByRole("button", { name: "Review changes" })).toBeInTheDocument();
    expect(
      within(finished).getByRole("button", { name: "Restore previous version" }),
    ).toBeInTheDocument();

    const settled = runReads();
    await advance(10_000);
    expect(runReads()).toBe(settled);
  });

  it("done while hidden: Version N is ready, not live", async () => {
    open(e => {
      e.visibility = "hidden";
      e.run = run({
        status: "done",
        resultVersionId: "v7",
        startedAt: "2026-12-03T09:00:00Z",
        finishedAt: "2026-12-03T10:00:00Z",
      });
    });
    expect(await screen.findByTestId("handbook-finished")).toHaveTextContent("Version 7 is ready.");
    expect(screen.getByTestId("handbook-finished")).toHaveTextContent("Readers can't see it yet.");
  });

  it("done with nothing new for readers says no version was made", async () => {
    open(e => {
      e.run = run({
        status: "done",
        resultVersionId: "v7",
        startedAt: "2026-12-04T09:00:00Z",
        finishedAt: "2026-12-04T09:01:00Z",
      });
    });
    expect(await screen.findByTestId("handbook-finished")).toHaveAttribute(
      "data-status",
      "unchanged",
    );
  });

  it("Restore previous version from the done card asks first, with the exact consequence", async () => {
    open(e => {
      e.run = run({
        status: "done",
        resultVersionId: "v7",
        startedAt: "2026-12-03T09:00:00Z",
        finishedAt: "2026-12-03T10:00:00Z",
      });
    });
    const finished = await screen.findByTestId("handbook-finished");
    fireEvent.click(within(finished).getByRole("button", { name: "Restore previous version" }));
    expect(await screen.findByTestId("handbook-restore-dialog")).toHaveTextContent(
      "Readers will see the content from version 6 again. Documents you removed since then stay removed. This creates version 8; nothing is deleted.",
    );
  });

  it("Stop this update asks first, says what's kept, and cancels", async () => {
    open(e => {
      e.run = run();
    });
    await headline();
    fireEvent.click(screen.getByTestId("handbook-stop"));
    await screen.findByTestId("handbook-cancel-dialog");
    const dialog = screen.getByRole("dialog");
    expect(dialog).toHaveTextContent(
      "Chapters already written are kept and won't be paid for again.",
    );
    expect(dialog).toHaveTextContent("Nothing is published");
    fireEvent.click(within(dialog).getByRole("button", { name: "Stop update" }));
    await waitFor(() => expect(engine.run?.status).toBe("cancelled"));
    await waitFor(() =>
      expect(screen.getByTestId("handbook-overview")).toHaveAttribute("data-view", "pending"),
    );
    expect(screen.getByTestId("handbook-finished")).toHaveAttribute("data-status", "cancelled");
  });

  it("a failed stop keeps the dialog open and says it's still going", async () => {
    open(e => {
      e.run = run();
      e.failures.set(`POST /runs/${run().id}/cancel`, [500, {}]);
    });
    await headline();
    fireEvent.click(screen.getByTestId("handbook-stop"));
    await screen.findByTestId("handbook-cancel-dialog");
    const dialog = screen.getByRole("dialog");
    fireEvent.click(within(dialog).getByRole("button", { name: "Stop update" }));
    expect(await within(dialog).findByRole("alert")).toHaveTextContent("still going");
  });

  it("Raise limit and continue: must be above what's spent, then resumes with the new limit", async () => {
    open(e => {
      e.run = run({
        status: "paused_cap",
        errorCode: "cap_reached",
        progress: { done: 15, total: 22 },
        spentUsd: 10.04,
        capUsd: 10,
      });
    });
    await headline();
    fireEvent.click(primary());
    await screen.findByTestId("handbook-raise-dialog");
    const dialog = screen.getByRole("dialog");
    expect(dialog).toHaveTextContent(
      "$10.04 spent so far; 15 of 22 chapters are written and kept.",
    );
    const limit = within(dialog).getByRole("spinbutton");
    expect(limit).toHaveValue("15");
    fireEvent.change(limit, { target: { value: "10" } });
    fireEvent.blur(limit);
    expect(
      await within(dialog).findByText("Enter more than the $10.04 already spent."),
    ).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "Continue update" })).toBeDisabled();
    fireEvent.change(limit, { target: { value: "20" } });
    fireEvent.blur(limit);
    fireEvent.click(within(dialog).getByRole("button", { name: "Continue update" }));
    await waitFor(() => expect(posts("/resume")).toHaveLength(1));
    expect(JSON.parse(posts("/resume")[0].body)).toEqual({ capUsd: 20 });
    expect(await screen.findByTestId("handbook-run-progress")).toBeInTheDocument();
  });

  it("Try again after a failure resumes without changing the limit", async () => {
    open(e => {
      e.run = run({
        status: "failed",
        errorCode: "model_output_unusable",
        spentUsd: 2,
        capUsd: 10,
      });
    });
    await headline();
    fireEvent.click(primary());
    await waitFor(() => expect(posts("/resume")).toHaveLength(1));
    expect(JSON.parse(posts("/resume")[0].body)).toEqual({});
  });

  it("a failed resume says nothing was spent", async () => {
    open(e => {
      e.run = run({ status: "failed", errorCode: "processing_failed", spentUsd: 2, capUsd: 10 });
      e.failures.set(`POST /runs/${run().id}/resume`, [500, {}]);
    });
    await headline();
    fireEvent.click(primary());
    expect(await screen.findByRole("alert")).toHaveTextContent("Nothing was spent");
  });

  it("held: Review issues lists each problem in words, by chapter; hide or rewrite", async () => {
    open(e => {
      e.run = run({
        status: "held",
        errorCode: "gate_failed",
        spentUsd: 6,
        capUsd: 10,
        issues: [
          { code: "diagram_alt_missing", nodeId: "ch-1", title: "What a model predicts" },
          { code: "source_reference", nodeId: "ch-1", title: "What a model predicts" },
          { code: "ia_limits" },
        ],
      });
    });
    await headline();
    fireEvent.click(primary());
    const issues = await screen.findByTestId("handbook-issues");
    expect(issues).toHaveTextContent("What a model predicts");
    expect(issues).toHaveTextContent(
      "A diagram has no text description for people who can't see it.",
    );
    expect(issues).toHaveTextContent("The wording names or hints at where the material came from.");
    expect(issues).toHaveTextContent("The whole handbook");
    expect(issues).not.toHaveTextContent(/diagram_alt_missing|source_reference|ia_limits/);

    fireEvent.click(within(issues).getByRole("button", { name: "Hide chapter" }));
    await waitFor(() => expect(engine.outline.find(n => n.id === "ch-1")?.hidden).toBe(true));
    expect(await within(issues).findByText("Hidden")).toBeInTheDocument();

    fireEvent.click(within(issues).getByTestId("handbook-rewrite"));
    await waitFor(() => expect(posts("/resume")).toHaveLength(1));
  });

  it("held with the limit used up: rewriting asks for a higher limit first", async () => {
    open(e => {
      e.run = run({
        status: "held",
        errorCode: "gate_failed",
        spentUsd: 10,
        capUsd: 10,
        issues: [{ code: "word_count", nodeId: "ch-1", title: "A" }],
      });
    });
    await headline();
    fireEvent.click(primary());
    fireEvent.click(
      within(await screen.findByTestId("handbook-issues")).getByTestId("handbook-rewrite"),
    );
    expect(await screen.findByTestId("handbook-raise-dialog")).toBeInTheDocument();
    expect(posts("/resume")).toHaveLength(0);
  });

  it("Open chapter from an issue lands on that chapter in the Handbook tab", async () => {
    open(e => {
      e.run = run({
        status: "held",
        errorCode: "gate_failed",
        issues: [{ code: "word_count", nodeId: "ch-1", title: "What a model predicts" }],
      });
    });
    await headline();
    fireEvent.click(primary());
    fireEvent.click(
      within(await screen.findByTestId("handbook-issues")).getByRole("button", {
        name: "Open chapter",
      }),
    );
    expect(await screen.findByTestId("handbook-chapter-preview")).toHaveTextContent(
      "What a model predicts",
    );
  });
});
