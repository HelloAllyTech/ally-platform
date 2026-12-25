import React from "react";

import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { flag, run, sampleOutline, versionRow, type FakeEngine } from "./fakeEngine";
import { FakeServer, installFakeFetch, installFakeXhr, renderWithStore, source } from "./harness";

vi.mock("@api", async () => await import("../../../api/handbook"));
vi.mock("@store", () => ({
  store: { dispatch: vi.fn(), getState: vi.fn(), subscribe: vi.fn() },
}));
vi.mock("@components", () => ({
  cellTypes: new Proxy({}, { get: (_target, prop) => prop }),
}));
const toast = vi.hoisted(() => ({ error: vi.fn(), success: vi.fn() }));
vi.mock("sonner", () => ({ toast }));
vi.mock("../../../components/markdown/MermaidBlock", () => ({
  MermaidBlock: ({ chart }: { chart: string }) => <pre data-testid="mermaid">{chart}</pre>,
}));

const { Handbook } = await import("../Handbook");

let server: FakeServer;
let engine: FakeEngine;

const open = (route: string, setup: (e: FakeEngine, s: FakeServer) => void = () => undefined) => {
  server = new FakeServer([
    source({ id: "a", includedInVersion: "v7" }),
    source({ id: "b", label: "Document 002" }),
  ]);
  engine = server.withEngine();
  engine.visibility = "live";
  engine.versions = [
    versionRow(),
    versionRow({
      id: "v6",
      number: 6,
      status: "superseded",
      publishedAt: "2026-11-20T10:00:00Z",
      summary: { added: 0, updated: 4, merged: 0, removed: 1 },
      costUsd: 1.1,
    }),
    versionRow({
      id: "v5",
      number: 5,
      status: "draft",
      publishedAt: null,
      summary: { added: 1, updated: 0, merged: 0, removed: 0 },
      costUsd: null,
    }),
  ];
  engine.outline = sampleOutline();
  engine.flags = [
    flag(),
    flag({
      id: "f2",
      kind: "wrong",
      nodeId: "ch-3",
      chapterTitle: "Testing an answer",
      text: null,
    }),
    flag({ id: "f3", status: "resolved", kind: "helpful" }),
  ];
  setup(engine, server);
  installFakeFetch(server);
  installFakeXhr(server);
  return renderWithStore(<Handbook />, route);
};

const calls = (method: string, suffix: string) =>
  server.requests.filter(r => r.method === method && r.url.split("?")[0].endsWith(suffix));

beforeEach(() => {
  toast.error.mockClear();
  toast.success.mockClear();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("Handbook tab: outline and chapter", () => {
  it("shows the outline as nested lists with level, reading time, last change and hidden", async () => {
    open("/book/ai?tab=handbook");
    const outline = await screen.findByTestId("handbook-outline");
    expect(within(outline).getByRole("list", { name: "Handbook outline" })).toBeInTheDocument();
    expect(outline).toHaveTextContent("Getting started");
    expect(outline).toHaveTextContent("First ideas");
    const rows = within(outline).getAllByTestId("handbook-outline-chapter");
    expect(rows.map(r => r.getAttribute("aria-label"))).toEqual([
      "Open What a model predicts",
      "Open Why answers vary",
      "Open Testing an answer",
    ]);
    expect(rows[0]).toHaveTextContent("Beginner");
    expect(rows[0]).toHaveTextContent("6 min");
    expect(rows[0]).toHaveTextContent("Meaningful · 3 Dec");
    expect(rows[1]).toHaveTextContent("Hidden");
    expect(rows[1]).toHaveAttribute("data-chapter-hidden", "true");
    expect(rows[2]).toHaveTextContent("New · 1 Dec");
  });

  it("explains an empty outline", async () => {
    open("/book/ai?tab=handbook", e => {
      e.outline = [];
    });
    expect(await screen.findByTestId("handbook-outline-empty")).toHaveTextContent(
      "Once the first version is written",
    );
  });

  it("opens a chapter in a side panel: reader preview, history, what changed", async () => {
    open("/book/ai?tab=handbook");
    fireEvent.click(await screen.findByRole("button", { name: "Open What a model predicts" }));
    const preview = await screen.findByTestId("handbook-chapter-preview");
    expect(preview).toHaveTextContent("What a model predicts");
    expect(preview).toHaveTextContent("In short");
    expect(preview).toHaveTextContent("A model predicts the next word, again and again.");
    expect(preview).toHaveTextContent("Going deeper");
    expect(preview).toHaveTextContent("Where views differ");
    expect(preview).toHaveTextContent("One view");
    expect(preview).toHaveTextContent("Another view");
    expect(preview).toHaveTextContent("Key takeaways");
    expect(
      within(preview).getByRole("heading", { level: 2, name: "Why it matters" }),
    ).toBeInTheDocument();
    expect(within(preview).getByTestId("mermaid")).toBeInTheDocument();
    expect(preview).toHaveTextContent("From prompt to answer");

    const panel = screen.getByTestId("handbook-chapter-panel");
    expect(panel).toHaveTextContent("Adds a worked example.");
    expect(within(panel).getByTestId("handbook-chapter-history")).toHaveTextContent("Revision 2");
    expect(within(panel).getByTestId("handbook-chapter-history")).toHaveTextContent("Revision 1");
  });

  it("renders the body by the reader's rules: no raw HTML, no images, unsafe links as text", async () => {
    open("/book/ai?tab=handbook&chapter=ch-1");
    const preview = await screen.findByTestId("handbook-chapter-preview");
    expect(preview.querySelector("script")).toBeNull();
    expect(preview.querySelector("img")).toBeNull();
    expect(preview).not.toHaveTextContent("window.__injected");
    expect(within(preview).getByRole("link", { name: "the next chapter" })).toHaveAttribute(
      "href",
      "/book/ai/getting-started/first-ideas/why-answers-vary",
    );
    expect(within(preview).queryByRole("link", { name: "a bad link" })).toBeNull();
    expect(preview).toHaveTextContent("a bad link");
  });

  it("switches the preview between light and dark", async () => {
    open("/book/ai?tab=handbook&chapter=ch-1");
    const preview = await screen.findByTestId("handbook-chapter-preview");
    expect(preview).toHaveAttribute("data-theme", "light");
    // A segmented tab switches on press (mouse down), as a person's click does.
    await userEvent.click(screen.getByRole("tab", { name: "Dark" }));
    await waitFor(() =>
      expect(screen.getByTestId("handbook-chapter-preview")).toHaveAttribute("data-theme", "dark"),
    );
  });

  it("How big was this change? saves the override, says no new version was made", async () => {
    open("/book/ai?tab=handbook&chapter=ch-1");
    const grade = await screen.findByTestId("handbook-grade");
    expect(grade).toHaveTextContent("How big was this change?");
    fireEvent.click(within(grade).getByRole("combobox"));
    fireEvent.click(await screen.findByRole("option", { name: "Small fix" }));
    await waitFor(() => expect(calls("POST", "/nodes/ch-1/grade")).toHaveLength(1));
    expect(JSON.parse(calls("POST", "/nodes/ch-1/grade")[0].body)).toEqual({
      revision: 2,
      grade: "small",
    });
    expect(await screen.findByTestId("handbook-grade-note")).toHaveTextContent(
      "No new version was made",
    );
  });

  it("says a chapter's first version is always New, with no override", async () => {
    open("/book/ai?tab=handbook&chapter=ch-3");
    const grade = await screen.findByTestId("handbook-grade");
    expect(grade).toHaveTextContent("always shown to readers as New");
    expect(within(grade).queryByRole("combobox")).toBeNull();
  });

  it("a failed override says the size is as it was", async () => {
    open("/book/ai?tab=handbook&chapter=ch-1", e => {
      e.failures.set("POST /nodes/ch-1/grade", [500, {}]);
    });
    const grade = await screen.findByTestId("handbook-grade");
    fireEvent.click(within(grade).getByRole("combobox"));
    fireEvent.click(await screen.findByRole("option", { name: "Major" }));
    expect(await within(grade).findByRole("alert")).toHaveTextContent(
      "The size of the change is as it was",
    );
  });

  it("Hide chapter is instant and reversible: Show again brings it back", async () => {
    open("/book/ai?tab=handbook&chapter=ch-1");
    const hide = await screen.findByTestId("handbook-chapter-hide");
    expect(hide).toHaveTextContent("Hide chapter");
    fireEvent.click(hide);
    await waitFor(() => expect(engine.outline.find(n => n.id === "ch-1")?.hidden).toBe(true));
    expect(toast.success).toHaveBeenCalledWith("Chapter hidden from readers.");
    expect(await screen.findByTestId("handbook-chapter-hidden")).toHaveTextContent(
      "temporarily unavailable",
    );
    await waitFor(() =>
      expect(screen.getByTestId("handbook-chapter-hide")).toHaveTextContent("Show again"),
    );
    fireEvent.click(screen.getByTestId("handbook-chapter-hide"));
    await waitFor(() => expect(engine.outline.find(n => n.id === "ch-1")?.hidden).toBe(false));
    expect(calls("POST", "/nodes/ch-1/unhide")).toHaveLength(1);
  });

  it("a failed hide says readers see the same as before", async () => {
    open("/book/ai?tab=handbook&chapter=ch-1", e => {
      e.failures.set("POST /nodes/ch-1/hide", [500, {}]);
    });
    fireEvent.click(await screen.findByTestId("handbook-chapter-hide"));
    expect(await screen.findByText(/Readers see the same as before/)).toBeInTheDocument();
  });

  it("a chapter that won't load says nothing was lost, and retries", async () => {
    open("/book/ai?tab=handbook&chapter=ch-1", e => {
      e.failures.set("GET /chapters/ch-1", [500, {}]);
    });
    const panel = await screen.findByTestId("handbook-chapter-panel");
    expect(await within(panel).findByRole("alert")).toHaveTextContent("Nothing was lost");
    engine.failures.clear();
    fireEvent.click(within(panel).getByRole("button", { name: "Try again" }));
    expect(await screen.findByTestId("handbook-chapter-preview")).toBeInTheDocument();
  });
});

describe("Reader flags inbox", () => {
  it("lists new flags by default with chapter, kind, revision and the reader's words", async () => {
    open("/book/ai?tab=handbook&view=flags");
    const flags = await screen.findAllByTestId("handbook-flag");
    expect(flags).toHaveLength(2);
    expect(flags[0]).toHaveTextContent("Unclear");
    expect(flags[0]).toHaveTextContent("What a model predicts");
    expect(flags[0]).toHaveTextContent("Revision 2");
    expect(flags[0]).toHaveTextContent("The second paragraph lost me.");
    expect(flags[1]).toHaveTextContent("Something's wrong");
    expect(flags[1]).toHaveTextContent("No comment left.");
    expect(calls("GET", "/flags")[0].url).toContain("status=new");
    // The reader's own words are kept out of capture tools.
    expect(within(flags[0]).getByTestId("handbook-flag-text")).toHaveAttribute(
      "data-ph-no-capture",
      "true",
    );
  });

  it("filters by seen and resolved, with a calm empty line", async () => {
    open("/book/ai?tab=handbook&view=flags");
    await screen.findAllByTestId("handbook-flag");
    await userEvent.click(screen.getByRole("tab", { name: "Seen" }));
    expect(await screen.findByTestId("handbook-flags-empty")).toHaveTextContent(
      "Nothing marked seen.",
    );
    await userEvent.click(screen.getByRole("tab", { name: "Resolved" }));
    await waitFor(() => expect(screen.getAllByTestId("handbook-flag")).toHaveLength(1));
    expect(screen.getByTestId("handbook-flag")).toHaveTextContent("Helpful");
  });

  it("Mark seen and Resolve send the status and the list moves on", async () => {
    open("/book/ai?tab=handbook&view=flags");
    const [first] = await screen.findAllByTestId("handbook-flag");
    fireEvent.click(within(first).getByRole("button", { name: "Mark seen" }));
    await waitFor(() => expect(calls("PATCH", "/flags/f1")).toHaveLength(1));
    expect(JSON.parse(calls("PATCH", "/flags/f1")[0].body)).toEqual({ status: "seen" });
    await waitFor(() => expect(screen.getAllByTestId("handbook-flag")).toHaveLength(1));
    fireEvent.click(
      within(screen.getByTestId("handbook-flag")).getByRole("button", { name: "Resolve" }),
    );
    await waitFor(() => expect(calls("PATCH", "/flags/f2")).toHaveLength(1));
    expect(JSON.parse(calls("PATCH", "/flags/f2")[0].body)).toEqual({ status: "resolved" });
    expect(await screen.findByTestId("handbook-flags-empty")).toHaveTextContent(
      "No new reader flags.",
    );
  });

  it("Hide chapter from a flag hides it, then says so instead of offering it again", async () => {
    open("/book/ai?tab=handbook&view=flags");
    const [first] = await screen.findAllByTestId("handbook-flag");
    fireEvent.click(within(first).getByRole("button", { name: "Hide chapter" }));
    await waitFor(() => expect(engine.outline.find(n => n.id === "ch-1")?.hidden).toBe(true));
    expect(await within(first).findByText("Chapter hidden")).toBeInTheDocument();
  });

  it("a failed action says nothing changed", async () => {
    open("/book/ai?tab=handbook&view=flags", e => {
      e.failures.set("PATCH /flags/f1", [500, {}]);
    });
    const [first] = await screen.findAllByTestId("handbook-flag");
    fireEvent.click(within(first).getByRole("button", { name: "Mark seen" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "That didn't save. Nothing changed.",
    );
  });

  it("opens a flag's chapter", async () => {
    open("/book/ai?tab=handbook&view=flags");
    const [first] = await screen.findAllByTestId("handbook-flag");
    fireEvent.click(within(first).getByRole("button", { name: "What a model predicts" }));
    expect(await screen.findByTestId("handbook-chapter-preview")).toBeInTheDocument();
  });
});

describe("Versions tab", () => {
  it("lists versions newest first: Version 7 · 3 Dec · +3 new · 22 updated, cost, status", async () => {
    open("/book/ai?tab=versions");
    const rows = await screen.findAllByTestId("handbook-version");
    expect(rows[0]).toHaveTextContent("Version 7 · 3 Dec");
    expect(rows[0]).toHaveTextContent("Live");
    expect(rows[0]).toHaveTextContent("+3 new · 22 updated · 1 merged");
    expect(rows[0]).toHaveTextContent("Cost $4.20");
    expect(rows[1]).toHaveTextContent("4 updated · 1 removed");
    expect(rows[2]).toHaveTextContent("Held, never published");
    // Only a past published version can be restored.
    expect(within(rows[0]).queryByRole("button", { name: "Restore this version" })).toBeNull();
    expect(
      within(rows[1]).getByRole("button", { name: "Restore this version" }),
    ).toBeInTheDocument();
    expect(within(rows[2]).queryByRole("button", { name: "Restore this version" })).toBeNull();
  });

  it("opens Review changes: grouped, with change size and what changed", async () => {
    open("/book/ai?tab=versions");
    const rows = await screen.findAllByTestId("handbook-version");
    fireEvent.click(within(rows[0]).getByRole("button", { name: "Review changes" }));
    const review = await screen.findByTestId("handbook-version-review");
    expect(within(review).getByRole("region", { name: "Added" })).toHaveTextContent(
      "Testing an answer",
    );
    const updated = within(review).getByRole("region", { name: "Updated" });
    expect(updated).toHaveTextContent("What a model predicts");
    expect(updated).toHaveTextContent("Meaningful");
    expect(updated).toHaveTextContent("Adds a worked example.");
    expect(within(review).getByRole("region", { name: "Removed" })).toHaveTextContent(
      "An old chapter",
    );
  });

  it("Restore asks first with the exact consequence, then makes a new version", async () => {
    open("/book/ai?tab=versions");
    const rows = await screen.findAllByTestId("handbook-version");
    fireEvent.click(within(rows[1]).getByRole("button", { name: "Restore this version" }));
    await screen.findByTestId("handbook-restore-dialog");
    const dialog = screen.getByRole("dialog");
    expect(dialog).toHaveTextContent(
      "Readers will see the content from version 6 again. Documents you removed since then stay removed. This creates version 8; nothing is deleted.",
    );
    fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));
    expect(calls("POST", "/restore")).toHaveLength(0);

    fireEvent.click(within(rows[1]).getByRole("button", { name: "Restore this version" }));
    fireEvent.click(
      within(
        (await screen.findByTestId("handbook-restore-dialog"), screen.getByRole("dialog")),
      ).getByRole("button", {
        name: "Restore",
      }),
    );
    await waitFor(() => expect(calls("POST", "/versions/v6/restore")).toHaveLength(1));
    expect(toast.success).toHaveBeenCalledWith(
      "Restored. Readers now see the content from version 6.",
    );
    await waitFor(() =>
      expect(screen.getAllByTestId("handbook-version")[0]).toHaveTextContent("Version 8"),
    );
    expect(screen.getAllByTestId("handbook-version")[0]).toHaveTextContent(
      "Restored from version 6",
    );
  });

  it("can't restore while an update runs, and says why", async () => {
    open("/book/ai?tab=versions", e => {
      e.run = run();
    });
    const rows = await screen.findAllByTestId("handbook-version");
    await waitFor(() =>
      expect(within(rows[1]).getByRole("button", { name: "Restore this version" })).toBeDisabled(),
    );
  });

  it("a restore refused by the server (409) says nothing changed", async () => {
    open("/book/ai?tab=versions", e => {
      e.failures.set("POST /versions/v6/restore", [409, { message: "An update is running." }]);
    });
    const rows = await screen.findAllByTestId("handbook-version");
    fireEvent.click(within(rows[1]).getByRole("button", { name: "Restore this version" }));
    await screen.findByTestId("handbook-restore-dialog");
    const dialog = screen.getByRole("dialog");
    fireEvent.click(within(dialog).getByRole("button", { name: "Restore" }));
    expect(await within(dialog).findByRole("alert")).toHaveTextContent("Nothing changed.");
  });

  it("has the Hidden / Live switch, which asks before hiding", async () => {
    open("/book/ai?tab=versions");
    await screen.findAllByTestId("handbook-version");
    const toggle = within(screen.getByTestId("handbook-visibility-switch")).getByRole("switch");
    fireEvent.click(toggle);
    await screen.findByTestId("handbook-visibility-dialog");
    const dialog = screen.getByRole("dialog");
    expect(dialog).toHaveTextContent("Readers will see “being prepared” instead");
    fireEvent.click(within(dialog).getByRole("button", { name: "Hide" }));
    await waitFor(() => expect(engine.visibility).toBe("hidden"));
  });

  it("explains an empty list", async () => {
    open("/book/ai?tab=versions", e => {
      e.versions = [];
    });
    expect(await screen.findByTestId("handbook-versions-empty")).toHaveTextContent(
      "No versions yet",
    );
  });
});

describe("Settings tab", () => {
  it("shows the voice with its sample paragraph, and changes the sample with the voice", async () => {
    open("/book/ai?tab=settings");
    const sample = await screen.findByTestId("handbook-voice-sample");
    expect(sample).toHaveTextContent("A language model predicts the next word");
    fireEvent.click(screen.getByRole("combobox", { name: /Audience and voice/ }));
    fireEvent.click(await screen.findByRole("option", { name: "Beginner-friendly" }));
    expect(screen.getByTestId("handbook-voice-sample")).toHaveTextContent("very well-read guesser");
  });

  it("saves only what changed, without a confirmation when the voice is the same", async () => {
    open("/book/ai?tab=settings");
    const tagline = await screen.findByLabelText("Tagline");
    expect(screen.getByTestId("handbook-settings-save")).toBeDisabled();
    fireEvent.change(tagline, { target: { value: "A new line." } });
    fireEvent.click(screen.getByTestId("handbook-settings-save"));
    await waitFor(() => expect(calls("PATCH", "/settings")).toHaveLength(1));
    expect(JSON.parse(calls("PATCH", "/settings")[0].body)).toEqual({ tagline: "A new line." });
    expect(screen.queryByRole("dialog")).toBeNull();
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Settings saved."));
  });

  it("asks before a new voice: every chapter is rewritten on the next update, nothing now", async () => {
    open("/book/ai?tab=settings");
    await screen.findByTestId("handbook-voice-sample");
    fireEvent.click(screen.getByRole("combobox", { name: /Audience and voice/ }));
    fireEvent.click(await screen.findByRole("option", { name: "Intermediate" }));
    fireEvent.click(screen.getByTestId("handbook-settings-save"));
    await screen.findByTestId("handbook-voice-dialog");
    const dialog = screen.getByRole("dialog");
    expect(dialog).toHaveTextContent(
      "All 3 chapters will be rewritten in the new voice on the next update.",
    );
    expect(dialog).toHaveTextContent("Nothing changes for readers now");
    expect(calls("PATCH", "/settings")).toHaveLength(0);
    fireEvent.click(within(dialog).getByRole("button", { name: "Change voice and save" }));
    await waitFor(() => expect(calls("PATCH", "/settings")).toHaveLength(1));
    expect(JSON.parse(calls("PATCH", "/settings")[0].body)).toEqual({ voice: "intermediate" });
  });

  it("won't save a number outside the server's bounds, and says the bounds", async () => {
    open("/book/ai?tab=settings");
    await screen.findByTestId("handbook-voice-sample");
    const days = screen.getByRole("spinbutton", { name: /Days a new chapter/ });
    fireEvent.change(days, { target: { value: "0" } });
    fireEvent.blur(days);
    expect(await screen.findByText("Enter a whole number from 1 to 365.")).toBeInTheDocument();
    expect(screen.getByTestId("handbook-settings-save")).toBeDisabled();
  });

  it("a failed save says nothing changed", async () => {
    open("/book/ai?tab=settings", e => {
      e.failures.set("PATCH /settings", [500, {}]);
    });
    fireEvent.change(await screen.findByLabelText("Tagline"), { target: { value: "x" } });
    fireEvent.click(screen.getByTestId("handbook-settings-save"));
    expect(
      await screen.findByText("Your settings didn't save. Nothing changed. Try again."),
    ).toHaveAttribute("role", "alert");
  });
});

describe("Documents: In version N", () => {
  it("names the version a document is in, now that versions exist", async () => {
    open("/book/ai?tab=documents");
    const rows = await screen.findAllByTestId("handbook-row");
    await waitFor(() => expect(screen.getByText("In version 7")).toBeInTheDocument());
    expect(rows.some(r => r.textContent?.includes("Waiting for next update"))).toBe(true);
  });
});

describe("Confidentiality", () => {
  it("never shows a filename-shaped string or a key point on any tab", async () => {
    open("/book/ai?tab=handbook&chapter=ch-1");
    await screen.findByTestId("handbook-chapter-preview");
    const text = document.body.textContent ?? "";
    expect(text).not.toMatch(/\.(pdf|epub)\b/i);
    expect(text).not.toMatch(/key point text|note_ids|noteIds|sourceId/i);
  });
});
