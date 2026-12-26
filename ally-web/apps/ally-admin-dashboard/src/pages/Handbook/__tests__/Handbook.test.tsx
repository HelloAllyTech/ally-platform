import React from "react";

import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  FakeServer,
  installFakeFetch,
  installFakeXhr,
  openRowMenu,
  renderWithStore,
  source,
} from "./harness";

// The screen reads its queries from the real slice, over a fake network. `@api` is narrowed to that
// one slice so the rest of the admin's API modules (and their import cycles) are not loaded.
vi.mock("@api", async () => await import("../../../api/handbook"));
vi.mock("@store", () => ({
  store: { dispatch: vi.fn(), getState: vi.fn(), subscribe: vi.fn() },
}));
vi.mock("@components", () => ({
  cellTypes: new Proxy({}, { get: (_target, prop) => prop }),
}));
const toast = vi.hoisted(() => ({ error: vi.fn(), success: vi.fn() }));
vi.mock("sonner", () => ({ toast }));

const { Handbook } = await import("../Handbook");

let server: FakeServer;

const open = (sources: ReturnType<typeof source>[] = [], route = "/book/ai") => {
  server = new FakeServer(sources);
  installFakeFetch(server);
  installFakeXhr(server);
  return renderWithStore(<Handbook />, route);
};

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  toast.error.mockClear();
  toast.success.mockClear();
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

const TAB_NAMES: Record<string, string> = {
  overview: "Overview",
  documents: "Documents",
  handbook: "Handbook",
  versions: "Versions",
  settings: "Settings",
};

describe("Handbook: shell", () => {
  it("shows the five tabs in the plan's order: Overview · Documents · Handbook · Versions · Settings", async () => {
    open();
    await screen.findByTestId("handbook-overview");
    const ids = ["overview", "documents", "handbook", "versions", "settings"];
    const tabs = ids.map(id => screen.getByRole("tab", { name: TAB_NAMES[id] }));
    expect(tabs.map(t => t.textContent?.trim())).toEqual([
      "Overview",
      "Documents",
      "Handbook",
      "Versions",
      "Settings",
    ]);
  });

  it("opens the tab named in the address, and falls back to Overview for an unknown one", async () => {
    open([source()], "/book/ai?tab=documents");
    expect(await screen.findByTestId("handbook-documents")).toBeInTheDocument();
    open([source()], "/book/ai?tab=nonsense");
    expect((await screen.findAllByTestId("handbook-overview")).length).toBeGreaterThan(0);
  });

  it("says Hidden from readers, with a tooltip, until the book is live", async () => {
    open([source()]);
    expect(await screen.findByTestId("handbook-visibility")).toHaveTextContent(
      "Hidden from readers",
    );
  });

  it("shows a calm retry state when the API fails, and recovers when it answers", async () => {
    server = new FakeServer([source()]);
    server.failures.set("GET /api/v1/handbooks/ai/overview", 500);
    installFakeFetch(server);
    installFakeXhr(server);
    renderWithStore(<Handbook />);
    const failed = await screen.findByTestId("handbook-load-failed");
    expect(failed).toHaveTextContent("We couldn't load the Handbook.");
    expect(failed).toHaveTextContent("Nothing was lost");

    server.failures.clear();
    fireEvent.click(within(failed).getByRole("button", { name: "Try again" }));
    expect(await screen.findByTestId("handbook-overview")).toBeInTheDocument();
  });
});

describe("Handbook: Overview states", () => {
  it("teaches the whole flow on the first visit: three steps, the drop zone, the privacy line", async () => {
    open([]);
    const overview = await screen.findByTestId("handbook-overview");
    expect(overview).toHaveAttribute("data-view", "empty");
    expect(screen.getByTestId("handbook-headline")).toHaveTextContent("Add your first documents");

    const steps = screen.getByTestId("handbook-steps");
    expect(steps).toHaveTextContent("Add documents");
    expect(steps).toHaveTextContent("We read them");
    expect(steps).toHaveTextContent("Update the handbook");
    // Step three exists now: no "coming next" note.
    expect(steps).not.toHaveTextContent("Coming next");
    expect(steps.querySelector('[data-current="true"]')).toHaveTextContent("Add documents");

    expect(screen.getByTestId("handbook-dropzone")).toHaveTextContent(
      "Drop PDF or EPUB files here",
    );
    expect(screen.getByRole("button", { name: "Choose files" })).toBeInTheDocument();
    expect(screen.getByTestId("handbook-privacy-line")).toHaveTextContent(/never stored or shown/i);
  });

  it("says Reading N of M while documents are on their way in, with no button", async () => {
    open([
      source({ id: "a", label: "Document 001", status: "ready" }),
      source({ id: "b", label: "Document 002", status: "reading" }),
      source({ id: "c", label: "Document 003", status: "queued" }),
    ]);
    expect(await screen.findByTestId("handbook-headline")).toHaveTextContent(
      "Reading 1 of 3 documents…",
    );
    expect(screen.queryByRole("button", { name: "Add documents" })).not.toBeInTheDocument();
  });

  it.each([
    [
      "first handbook",
      [source({ id: "a" }), source({ id: "b" })],
      "2 documents are ready. Build the first version.",
      "Preview the handbook",
    ],
    [
      "documents after a version",
      [
        source({ id: "a", includedInVersion: "v1" }),
        source({ id: "b", label: "Document 002" }),
        source({ id: "c", label: "Document 003" }),
      ],
      "2 new documents are ready.",
      "Preview changes",
    ],
    [
      "a single one",
      [source({ id: "a" })],
      "1 document is ready. Build the first version.",
      "Preview the handbook",
    ],
  ])(
    "says N documents are ready, with the one preview button: %s",
    async (_name, sources, line, button) => {
      open(sources);
      expect(await screen.findByTestId("handbook-headline")).toHaveTextContent(line);
      expect(screen.getByTestId("handbook-primary")).toHaveTextContent(button);
    },
  );

  it("says up to date once every ready document is in a version, with Add documents", async () => {
    open([source({ id: "a", includedInVersion: "v1" })]);
    expect(await screen.findByTestId("handbook-headline")).toHaveTextContent(
      "The handbook is up to date.",
    );
    expect(screen.getByRole("button", { name: "Add documents" })).toBeInTheDocument();
  });

  it("does not call it up to date when no document could be read", async () => {
    open([source({ id: "a", status: "failed", errorCode: "scanned_pdf" })]);
    expect(await screen.findByTestId("handbook-headline")).toHaveTextContent(
      "None of your documents could be read yet.",
    );
    expect(screen.queryByText("The handbook is up to date.")).not.toBeInTheDocument();
    // The attention list leads to the Documents tab.
    fireEvent.click(within(screen.getByTestId("handbook-attention")).getByRole("button"));
    expect(await screen.findByTestId("handbook-documents")).toBeInTheDocument();
  });

  it("collapses the step strip to one line once there are documents, current step marked", async () => {
    open([source({ id: "a", status: "reading" })]);
    await screen.findByTestId("handbook-headline");
    const steps = screen.getByTestId("handbook-steps");
    expect(steps.querySelector('[data-current="true"]')).toHaveTextContent("We read them");
    expect(steps).not.toHaveTextContent("We keep short key points");
  });

  it("shows the status line and the counters", async () => {
    open([
      source({ id: "a", noteCount: 1200 }),
      source({ id: "b", label: "Document 002", noteCount: 4 }),
    ]);
    expect(await screen.findByTestId("handbook-status-line")).toHaveTextContent(
      "Handbook: Hidden from readers · No version yet",
    );
    expect(screen.getByText("1,204")).toBeInTheDocument();
  });
});

describe("Handbook: Documents table", () => {
  const goDocuments = async () => {
    fireEvent.click(await screen.findByRole("tab", { name: "Documents" }));
    return screen.findByTestId("handbook-documents");
  };

  it("shows every status in plain words, and each failure with what to do", async () => {
    open([
      source({ id: "w", label: "Document 001", status: "queued" }),
      source({ id: "r", label: "Document 002", status: "reading" }),
      source({ id: "ok", label: "Document 003", status: "ready", noteCount: 25 }),
      source({ id: "s", label: "Document 004", status: "failed", errorCode: "scanned_pdf" }),
      source({ id: "p", label: "Document 005", status: "failed", errorCode: "protected_file" }),
      source({ id: "u", label: "Document 006", status: "failed", errorCode: "unreadable" }),
      source({ id: "l", label: "Document 007", status: "failed", errorCode: "too_long" }),
      source({ id: "n", label: "Document 008", status: "failed", errorCode: "no_key_points" }),
      source({ id: "i", label: "Document 009", status: "failed", errorCode: "upload_incomplete" }),
      source({
        id: "x",
        label: "Document 010",
        status: "failed",
        errorCode: "processing_failed",
        canRetry: true,
      }),
      source({
        id: "d",
        label: "Document 011",
        status: "duplicate",
        duplicateOfLabel: "Document 003",
      }),
    ]);
    await goDocuments();
    const text = screen.getByTestId("handbook-table").textContent ?? "";

    for (const word of ["Waiting", "Reading", "Ready", "Couldn't read", "Duplicate"]) {
      expect(text).toContain(word);
    }
    for (const line of [
      "This PDF is a scan with no readable text. We can't read it yet.",
      "This file is protected. Remove the protection and add it again.",
      "We couldn't read this file. Check that it opens normally, then add it again.",
      "This document is too long. Split it into parts and add them separately.",
      "We couldn't find ideas worth keeping in this document.",
      "The upload didn't finish. Add the file again.",
      "Something went wrong while reading this. You can try again.",
      "Already added as Document 003.",
    ]) {
      expect(text).toContain(line);
    }
    // Never a raw code, never jargon.
    expect(text).not.toMatch(/scanned_pdf|processing_failed|queued|distil/i);
    // A document not yet in a version says so.
    expect(text).toContain("Waiting for next update");
  });

  it("falls back to a calm line for a failure code it does not know", async () => {
    open([source({ id: "a", status: "failed", errorCode: "something_new" })]);
    await goDocuments();
    expect(screen.getByTestId("handbook-row-problem")).toHaveTextContent(
      "We couldn't read this document.",
    );
    expect(screen.getByTestId("handbook-row-problem").textContent).not.toContain("something_new");
  });

  it("shows the alias in place of the label, with the label under it", async () => {
    open([source({ id: "a", label: "Document 014", alias: "Q3-red" })]);
    await goDocuments();
    const row = screen.getByTestId("handbook-row");
    expect(within(row).getByTestId("handbook-row-label")).toHaveTextContent("Q3-red");
    expect(row).toHaveTextContent("Document 014");
  });

  it("explains an empty list and offers the drop zone", async () => {
    open([]);
    await goDocuments();
    expect(screen.getByTestId("handbook-documents-empty")).toHaveTextContent(
      "No documents yet. Drop PDF or EPUB files here to begin.",
    );
    expect(screen.getByTestId("handbook-dropzone")).toBeInTheDocument();
  });

  it("does not list a removed document", async () => {
    open([
      source({ id: "a", label: "Document 001" }),
      source({ id: "b", label: "Document 002", status: "removed" }),
    ]);
    await goDocuments();
    expect(screen.getAllByTestId("handbook-row")).toHaveLength(1);
  });

  it("edits an alias: the dialog carries the hint, and Save sends only the alias", async () => {
    open([source({ id: "a", label: "Document 014" })]);
    await goDocuments();
    openRowMenu("Document 014");
    fireEvent.click(await screen.findByText("Add alias"));

    const dialog = await screen.findByTestId("handbook-alias-dialog");
    expect(dialog).toHaveTextContent("Optional. Use a private code, not the real title.");
    fireEvent.change(within(dialog).getByRole("textbox"), { target: { value: "  Q3   red " } });
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Save" }));

    await waitFor(() => expect(server.count("PATCH", "/api/v1/handbooks/ai/sources/a")).toBe(1));
    const patch = server.requests.find(r => r.method === "PATCH");
    expect(JSON.parse(patch?.body ?? "{}")).toEqual({ alias: "Q3 red" });
    await waitFor(() =>
      expect(screen.getByTestId("handbook-row-label")).toHaveTextContent("Q3 red"),
    );
  });

  it("retries a failure that can be retried, and not one that can't", async () => {
    open([
      source({
        id: "a",
        label: "Document 001",
        status: "failed",
        errorCode: "processing_failed",
        canRetry: true,
      }),
      source({ id: "b", label: "Document 002", status: "failed", errorCode: "scanned_pdf" }),
    ]);
    await goDocuments();

    openRowMenu("Document 002");
    expect(screen.queryByText("Try again")).not.toBeInTheDocument();
    fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" });

    openRowMenu("Document 001");
    fireEvent.click(await screen.findByText("Try again"));
    await waitFor(() =>
      expect(server.count("POST", "/api/v1/handbooks/ai/sources/a/retry")).toBe(1),
    );
  });

  describe("Remove from handbook", () => {
    it("says what goes and that it can't be undone, and Cancel changes nothing", async () => {
      open([source({ id: "a", label: "Document 014", noteCount: 40 })]);
      await goDocuments();
      openRowMenu("Document 014");
      fireEvent.click(await screen.findByText("Remove from handbook"));

      const dialog = await screen.findByRole("dialog");
      expect(dialog).toHaveTextContent("Remove Document 014 from the handbook?");
      expect(dialog).toHaveTextContent("Its 40 key points will be deleted.");
      expect(dialog).toHaveTextContent("This can't be undone.");
      expect(dialog).toHaveTextContent(/we don't keep the file\b/i);
      expect(dialog).toHaveTextContent("add it again");

      fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));
      // Carbon keeps a closed modal in the page and drops its visible state.
      await waitFor(() => expect(document.querySelector(".cds--modal.is-visible")).toBeNull());
      expect(server.count("DELETE", "/api/v1/handbooks/ai/sources/a")).toBe(0);
    });

    it("removes the document on Remove, and the row goes", async () => {
      open([
        source({ id: "a", label: "Document 014" }),
        source({ id: "b", label: "Document 015" }),
      ]);
      await goDocuments();
      openRowMenu("Document 014");
      fireEvent.click(await screen.findByText("Remove from handbook"));
      const dialog = await screen.findByRole("dialog");
      fireEvent.click(within(dialog).getByRole("button", { name: "Remove" }));

      await waitFor(() => expect(server.count("DELETE", "/api/v1/handbooks/ai/sources/a")).toBe(1));
      await waitFor(() => expect(screen.getAllByTestId("handbook-row")).toHaveLength(1));
      expect(screen.getByTestId("handbook-row")).toHaveTextContent("Document 015");
      expect(toast.success).toHaveBeenCalledWith("Document removed.");
    });

    it("says nothing was changed when removing fails, and keeps the dialog open", async () => {
      open([source({ id: "a", label: "Document 014" })]);
      await goDocuments();
      server.failures.set("DELETE /api/v1/handbooks/ai/sources/a", 500);
      openRowMenu("Document 014");
      fireEvent.click(await screen.findByText("Remove from handbook"));
      const dialog = await screen.findByRole("dialog");
      fireEvent.click(within(dialog).getByRole("button", { name: "Remove" }));
      expect(await within(dialog).findByRole("alert")).toHaveTextContent("Nothing was changed");
      expect(screen.getAllByTestId("handbook-row")).toHaveLength(1);
    });

    it("removes several at once, with the same warning in the plural", async () => {
      open([
        source({ id: "a", label: "Document 001" }),
        source({ id: "b", label: "Document 002" }),
        source({ id: "c", label: "Document 003" }),
      ]);
      await goDocuments();
      fireEvent.click(screen.getByLabelText("Select Document 001"));
      fireEvent.click(screen.getByLabelText("Select Document 003"));
      const bar = await screen.findByTestId("handbook-bulk-bar");
      expect(bar).toHaveTextContent("2 selected");
      fireEvent.click(within(bar).getByRole("button", { name: "Remove selected" }));

      const dialog = await screen.findByRole("dialog");
      expect(dialog).toHaveTextContent("Remove 2 documents from the handbook?");
      expect(dialog).toHaveTextContent("Their key points will be deleted.");
      expect(dialog).toHaveTextContent("This can't be undone.");
      expect(dialog).toHaveTextContent(/we don't keep the files/i);
      fireEvent.click(within(dialog).getByRole("button", { name: "Remove" }));

      await waitFor(() => expect(server.count("DELETE", "/api/v1/handbooks/ai/sources/a")).toBe(1));
      expect(server.count("DELETE", "/api/v1/handbooks/ai/sources/c")).toBe(1);
      expect(server.count("DELETE", "/api/v1/handbooks/ai/sources/b")).toBe(0);
      expect(toast.success).toHaveBeenCalledWith("2 documents removed.");
    });
  });
});

describe("Handbook: polling", { timeout: 120_000 }, () => {
  // The fake network answers on real ticks (Response bodies are read off the event loop), so these
  // tests fake only the timers that schedule the polls, and give the loop real time to finish.
  const realSetTimeout = globalThis.setTimeout;
  const flush = () =>
    act(async () => {
      await new Promise(resolve => realSetTimeout(resolve, 40));
    });
  // Up to 60 seconds: a busy machine (the full suite, CI) can need far more than two for the first load.
  const loaded = async () => {
    for (let i = 0; i < 1500 && !screen.queryByTestId("handbook-headline"); i += 1) await flush();
  };
  const advance = async (ms: number) => {
    await act(async () => {
      await vi.advanceTimersByTimeAsync(ms);
    });
    await flush();
  };
  const fakeTimers = () =>
    vi.useFakeTimers({
      toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval"],
      shouldAdvanceTime: true,
    });
  const reads = (path: string) => server.count("GET", `/api/v1/handbooks/ai/${path}`);

  it("asks again every 3 seconds while a document is being read, and stops once none is", async () => {
    fakeTimers();
    const reading = source({ id: "a", status: "reading" });
    open([reading]);
    await loaded();
    expect(screen.getByTestId("handbook-headline")).toBeInTheDocument();
    const first = reads("sources");

    await advance(3100);
    const afterOne = reads("sources");
    expect(afterOne).toBeGreaterThan(first);
    expect(reads("overview")).toBeGreaterThan(1);

    // It finishes on the server; the next poll sees it, and polling stops.
    reading.status = "ready";
    await advance(3100);
    await advance(100);
    const afterReady = reads("sources");
    expect(afterReady).toBeGreaterThan(afterOne);
    await advance(12_000);
    expect(reads("sources")).toBe(afterReady);
  });

  it("is quiet when nothing is in flight", async () => {
    fakeTimers();
    open([
      source({ id: "a", status: "ready" }),
      source({ id: "b", label: "Document 002", status: "failed", errorCode: "scanned_pdf" }),
    ]);
    await loaded();
    expect(screen.getByTestId("handbook-headline")).toBeInTheDocument();
    const before = reads("sources");
    await advance(15_000);
    expect(reads("sources")).toBe(before);
    expect(reads("overview")).toBe(1);
  });
});
