import React from "react";

import { fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { HomeSavesContext } from "../../../pages/AssistantHome/useHomeField";
import { apiMock, book } from "./apiMock";
import { BOT, chapter, chunk, source } from "./fixtures";

vi.mock("@api", async () => (await import("./apiMock")).apiMock());

const { KnowledgeBook } = await import("../KnowledgeBook");

const phone = (on: boolean) =>
  (window.matchMedia as unknown as ReturnType<typeof vi.fn>).mockImplementation(
    (query: string) => ({
      matches: on && query.includes("max-width: 767px"),
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }),
  );

const renderBook = (props: Partial<React.ComponentProps<typeof KnowledgeBook>> = {}) =>
  render(
    <HomeSavesContext.Provider value={{ changed: vi.fn(), status: vi.fn() }}>
      <KnowledgeBook botId={BOT} canEdit {...props} />
    </HomeSavesContext.Provider>,
  );

const withBook = (over: { chapters?: unknown[]; unfiled?: number; sources?: unknown[] } = {}) => {
  book.chapters.data = { chapters: over.chapters ?? [chapter()], unfiled: over.unfiled ?? 0 };
  book.sources.data = { sources: over.sources ?? [source()] };
};

beforeEach(() => {
  book.reset();
  localStorage.clear();
  phone(false);
});

describe("KnowledgeBook states", () => {
  it("says it is loading, in a status the screen reader can hear", () => {
    book.chapters.isLoading = true;
    renderBook();
    expect(screen.getByRole("status")).toHaveTextContent("Loading what it knows");
  });

  it("says it could not load, and Try again asks again", () => {
    book.chapters.isError = true;
    renderBook();
    expect(screen.getByRole("alert")).toHaveTextContent(/couldn.t load what it knows/i);
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(book.chapters.refetch).toHaveBeenCalled();
  });

  it("invites the first knowledge when there is none, with the story's words", () => {
    withBook({ chapters: [], sources: [] });
    renderBook();
    const empty = screen.getByTestId("book-empty");
    // FIX-14DEC 10: one Add knowledge button, the empty state's, not a second one in the header.
    expect(screen.getAllByRole("button", { name: "Add knowledge" })).toHaveLength(1);
    expect(empty).toHaveTextContent(
      "Your good bot doesn’t know anything yet. Add a document, a website or some text, and it will organise them into chapters.",
    );
    fireEvent.click(within(empty).getByRole("button", { name: "Add knowledge" }));
    expect(screen.getByTestId("add-source")).toBeInTheDocument();
  });

  it("tells a reader (no edit rights) there is nothing, without an Add button", () => {
    withBook({ chapters: [], sources: [] });
    renderBook({ canEdit: false });
    expect(screen.getByTestId("book-empty")).toHaveTextContent(/nothing has been added/i);
    expect(screen.queryByRole("button", { name: "Add knowledge" })).toBeNull();
  });
});

describe("chapter map", () => {
  it("lists chapters with their title, what they cover, and their count, collapsed", () => {
    withBook();
    renderBook();
    const row = screen.getByTestId("chapter-ch-1");
    expect(within(row).getByRole("button", { name: /Volunteering/ })).toHaveAttribute(
      "aria-expanded",
      "false",
    );
    expect(row).toHaveTextContent("What this covers: how to sign up for shifts and what to bring");
    expect(row).toHaveTextContent("3 passages");
    expect(screen.queryByText("Shifts are four hours long.")).toBeNull();
  });

  it("reads its one line as sentences: what it covers, where it is shared from, what is waiting", () => {
    withBook({
      chapters: [
        chapter({ waiting: 1 }),
        chapter({
          id: "ch-2",
          title: "Rules",
          description: null,
          readOnly: true,
          sharedFrom: "Sunrise",
        }),
      ],
    });
    renderBook();
    expect(screen.getByTestId("chapter-ch-1")).toHaveTextContent(
      "What this covers: how to sign up for shifts and what to bring. 1 waiting for credits.",
    );
    expect(screen.getByTestId("chapter-ch-2")).toHaveTextContent("Shared from Sunrise.");
  });

  it("opens a chapter to its passages, and marks a shared one in words and read-only", () => {
    book.chunks.data = { chunks: [chunk()] };
    withBook({
      chapters: [
        chapter(),
        chapter({
          id: "ch-2",
          title: "Fundraising",
          readOnly: true,
          sharedFrom: "Sunrise Helpline",
        }),
      ],
    });
    renderBook();
    const shared = screen.getByTestId("chapter-ch-2");
    expect(within(shared).getByTestId("badge-shared")).toHaveTextContent("Shared");
    expect(shared).toHaveTextContent("Shared from Sunrise Helpline");
    fireEvent.click(within(shared).getByRole("button", { name: /Fundraising/ }));
    // Read-only: passages show, but there is no Edit, Delete, selection or Add.
    expect(within(shared).getByText("Shifts are four hours long.")).toBeInTheDocument();
    expect(within(shared).queryByRole("button", { name: /edit/i })).toBeNull();
    expect(within(shared).queryByRole("checkbox")).toBeNull();
    expect(within(shared).queryByTestId("add-passage")).toBeNull();
    expect(within(shared).getByText(/edit it where it belongs/i)).toBeInTheDocument();
  });

  it("marks a chapter the system just made as New until it has been opened", () => {
    book.chunks.data = { chunks: [] };
    withBook({
      sources: [
        source({
          summary: {
            chunks: 3,
            newChapters: [{ id: "ch-1", title: "Volunteering", chunks: 3 }],
            reusedChapters: [],
            at: new Date().toISOString(),
          },
        }),
      ],
    });
    const { unmount } = renderBook();
    const row = screen.getByTestId("chapter-ch-1");
    expect(within(row).getByTestId("badge-new")).toHaveTextContent("New");
    fireEvent.click(within(row).getByRole("button", { name: /Volunteering/ }));
    expect(within(row).queryByTestId("badge-new")).toBeNull();
    unmount();
    // Remembered in this browser.
    renderBook();
    expect(within(screen.getByTestId("chapter-ch-1")).queryByTestId("badge-new")).toBeNull();
  });

  it("counts passages that are not in a chapter yet and says what to do", () => {
    withBook({ unfiled: 4 });
    renderBook();
    expect(screen.getByTestId("unfiled")).toHaveTextContent("4 passages aren’t in a chapter yet");
  });

  it("says chapters are the system's, and offers no way to move or rename one", () => {
    withBook();
    renderBook();
    expect(screen.getByText(/can.t move or rename them/i)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /rename|move up|move down/i })).toBeNull();
  });

  it("an open chapter lists passages with the add box and bulk select for an editor", () => {
    book.chunks.data = {
      chunks: [chunk(), chunk({ id: "ck-2", text: "Bring a water bottle." })],
    };
    withBook();
    renderBook();
    fireEvent.click(screen.getByRole("button", { name: /Volunteering/ }));
    const row = screen.getByTestId("chapter-ch-1");
    expect(within(row).getAllByRole("checkbox").length).toBe(3);
    expect(within(row).getByTestId("add-passage")).toBeInTheDocument();
  });

  it("selects passages and asks once, with the count, before deleting them together", async () => {
    book.chunks.data = {
      chunks: [chunk(), chunk({ id: "ck-2", text: "Bring a water bottle." })],
    };
    withBook();
    renderBook();
    fireEvent.click(screen.getByRole("button", { name: /Volunteering/ }));
    fireEvent.click(screen.getByRole("checkbox", { name: /select all passages in volunteering/i }));
    expect(screen.getByText("2 selected")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Delete 2" }));
    expect(screen.getByText(/Delete 2 passages\?/)).toBeInTheDocument();
    expect(book.calls).toHaveLength(0);
    fireEvent.click(screen.getByRole("button", { name: "Delete 2 passages" }));
    expect(await screen.findByText("2 passages deleted")).toBeInTheDocument();
    expect(book.calls.map(c => c.name)).toEqual(["delete", "delete"]);
  });

  it("reports a partial bulk delete honestly", async () => {
    book.chunks.data = { chunks: [chunk(), chunk({ id: "ck-2" })] };
    withBook();
    renderBook();
    fireEvent.click(screen.getByRole("button", { name: /Volunteering/ }));
    fireEvent.click(screen.getByRole("checkbox", { name: /select all passages/i }));
    fireEvent.click(screen.getByRole("button", { name: "Delete 2" }));
    book.answers.delete = { __reject: true, error: { status: 500 } };
    fireEvent.click(screen.getByRole("button", { name: "Delete 2 passages" }));
    expect(await screen.findByText("0 deleted. 2 couldn’t be deleted.")).toBeInTheDocument();
  });

  it("says when a chapter's passages could not be loaded", () => {
    book.chunks.isError = true;
    withBook();
    renderBook();
    fireEvent.click(screen.getByRole("button", { name: /Volunteering/ }));
    expect(screen.getByRole("alert")).toHaveTextContent(/couldn.t load this chapter/i);
  });
});

describe("adding a passage by hand", () => {
  it("adds it, leaving the chapter to the system, and says when it waits for credits", async () => {
    book.answers.add = { chunk: chunk({ id: "n", origin: "author" }), waitingForCredits: true };
    withBook();
    renderBook();
    const add = screen.getAllByTestId("add-passage")[0];
    fireEvent.click(within(add).getByRole("button", { name: "Add a passage" }));
    fireEvent.change(within(add).getByLabelText("New passage"), {
      target: { value: "We close on Sundays." },
    });
    fireEvent.click(within(add).getByRole("button", { name: "Add passage" }));
    expect(await within(add).findByRole("status")).toHaveTextContent(/when credits return/i);
    expect(book.calls[0]).toEqual({ name: "add", arg: { id: BOT, text: "We close on Sundays." } });
  });

  it("can put the passage in a chapter the author picks", async () => {
    withBook();
    renderBook();
    const add = screen.getByTestId("add-passage");
    fireEvent.click(within(add).getByRole("button", { name: "Add a passage" }));
    fireEvent.change(within(add).getByLabelText("New passage"), { target: { value: "Hi" } });
    await userEvent.click(within(add).getByRole("combobox", { name: /^Chapter \(optional\)/ }));
    await userEvent.click(await screen.findByRole("option", { name: "Volunteering" }));
    fireEvent.click(within(add).getByRole("button", { name: "Add passage" }));
    expect(await within(add).findByRole("status")).toHaveTextContent("Passage added.");
    expect(book.calls[0].arg).toEqual({ id: BOT, text: "Hi", chapterId: "ch-1" });
  });
});

describe("sources", () => {
  const openSources = () => fireEvent.click(screen.getByRole("tab", { name: "Sources" }));

  it("lists each source with its kind, status, last sync and passage count", () => {
    withBook({
      sources: [
        source(),
        source({
          id: "d2",
          title: "Our site",
          sourceType: "url",
          sourceUrl: "https://a.org",
          chunks: 1,
        }),
      ],
    });
    renderBook();
    openSources();
    const list = screen.getByTestId("sources-list");
    expect(list).toHaveTextContent("Volunteer guide");
    expect(list).toHaveTextContent("File");
    expect(list).toHaveTextContent("12 passages");
    expect(list).toHaveTextContent("Website");
    expect(list).toHaveTextContent("1 passage");
    expect(within(list).getByTestId("source-state-doc-1")).toHaveTextContent("Ready");
  });

  it("shows the plain steps of a source being read, with words as well as marks", () => {
    withBook({ sources: [source({ status: "chunking", step: "chaptering" })] });
    renderBook();
    openSources();
    const steps = screen.getByRole("list", { name: /steps for volunteer guide/i });
    expect(steps).toHaveTextContent("Reading");
    expect(steps).toHaveTextContent("Organising into chapters");
    expect(within(steps).getByText(/in progress/)).toBeInTheDocument();
    expect(within(steps).getAllByRole("listitem")[1]).toHaveAttribute("aria-current", "step");
  });

  it("shows a paused source as paused with its reason, not as failed", () => {
    withBook({
      sources: [
        source({
          status: "pending",
          step: "indexing",
          statusMessage: "Paused: out of credits. It will be read once you have credits again.",
        }),
      ],
    });
    renderBook();
    openSources();
    expect(screen.getByTestId("source-state-doc-1")).toHaveTextContent("Paused");
    expect(screen.getByTestId("source-paused")).toHaveTextContent(/out of credits/);
    expect(screen.queryByTestId("source-failed")).toBeNull();
  });

  it("explains a failure and offers Retry, which reads the source again", async () => {
    withBook({
      sources: [
        source({
          status: "failed",
          step: "failed",
          statusMessage: "Handbook.pdf couldn’t be read (scanned images).",
        }),
      ],
    });
    renderBook();
    openSources();
    expect(screen.getByTestId("source-failed")).toHaveTextContent("scanned images");
    fireEvent.click(screen.getByRole("button", { name: /retry volunteer guide/i }));
    expect(book.calls[0]).toEqual({ name: "resync", arg: { id: BOT, documentId: "doc-1" } });
    expect(await screen.findByText("Reading Volunteer guide again.")).toBeInTheDocument();
  });

  it("re-syncs, and asks before archiving or removing", async () => {
    withBook();
    renderBook();
    openSources();
    fireEvent.click(screen.getByRole("button", { name: /re-sync volunteer guide/i }));
    expect(book.calls[0].name).toBe("resync");

    fireEvent.click(screen.getByRole("button", { name: /archive volunteer guide/i }));
    expect(screen.getByText(/passages are kept/i)).toBeInTheDocument();
    expect(book.calls).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: "Archive source" }));
    expect(await screen.findByText("Volunteer guide archived.")).toBeInTheDocument();
    expect(book.calls[1]).toEqual({ name: "archive", arg: { id: BOT, documentId: "doc-1" } });

    fireEvent.click(screen.getByRole("button", { name: /remove volunteer guide/i }));
    fireEvent.click(screen.getByRole("button", { name: "Keep it" }));
    expect(book.calls).toHaveLength(2);
    fireEvent.click(screen.getByRole("button", { name: /remove volunteer guide/i }));
    fireEvent.click(screen.getByRole("button", { name: "Remove source" }));
    expect(await screen.findByText("Volunteer guide removed.")).toBeInTheDocument();
    expect(book.calls[2].name).toBe("remove");
  });

  it("a shared source is read-only: marked Shared, no actions", () => {
    withBook({
      sources: [source({ shared: true, actions: { resync: false, archive: false, remove: true } })],
    });
    renderBook();
    openSources();
    const list = screen.getByTestId("sources-list");
    expect(list).toHaveTextContent("Shared");
    expect(within(list).queryByRole("button", { name: /re-sync|archive/i })).toBeNull();
  });

  it("the typed-by-hand source has no Re-sync, Archive or Remove", () => {
    withBook({
      sources: [
        source({
          id: "m",
          title: "Typed by hand",
          sourceType: "manual",
          actions: { resync: false, archive: false, remove: false },
        }),
      ],
    });
    renderBook();
    openSources();
    expect(screen.getByTestId("sources-list")).toHaveTextContent("Typed by hand");
    expect(screen.queryByRole("button", { name: /re-sync|archive|remove/i })).toBeNull();
  });

  it("tabs move with the arrow keys", () => {
    withBook();
    renderBook();
    const chapters = screen.getByRole("tab", { name: "Chapters" });
    expect(chapters).toHaveAttribute("aria-selected", "true");
    fireEvent.keyDown(chapters, { key: "ArrowRight" });
    expect(screen.getByRole("tab", { name: "Sources" })).toHaveAttribute("aria-selected", "true");
  });
});

describe("working and summary", () => {
  it("shows a Working indicator with the plain step while a source is read, and says you can leave", () => {
    withBook({ sources: [source({ title: "Handbook", status: "extracting", step: "reading" })] });
    renderBook();
    const working = screen.getByTestId("working");
    expect(working).toHaveTextContent("Working: Reading Handbook");
    expect(working).toHaveTextContent(/you can leave this page/i);
  });

  it("announces through one polite live region", () => {
    withBook();
    renderBook();
    const regions = screen
      .getAllByRole("status")
      .filter(r => r.getAttribute("aria-live") === "polite");
    expect(regions.length).toBeGreaterThan(0);
  });

  it("says when everything is paused for credits", () => {
    withBook({
      sources: [
        source({ status: "pending", step: "indexing", statusMessage: "Paused: out of credits." }),
      ],
    });
    renderBook();
    expect(screen.getByTestId("working-paused")).toHaveTextContent(/waiting for credits/i);
  });

  it("summarises the last upload and shows what changed on request", () => {
    book.changes.data = {
      changes: [
        {
          id: "e1",
          userId: null,
          kind: "source_chaptered",
          summary: "Read “Volunteer guide” into 6 chapter(s)",
          subject: {},
          before: null,
          after: null,
          createdAt: "2026-11-29T09:30:00Z",
        },
      ],
    };
    withBook({
      sources: [
        source({
          summary: {
            chunks: 41,
            newChapters: [{ id: "x", title: "T", chunks: 2 }],
            reusedChapters: [{ id: "y", title: "U", chunks: 3 }],
            at: "2026-11-29T09:30:00Z",
          },
        }),
      ],
    });
    renderBook();
    const card = screen.getByTestId("upload-summary");
    expect(card).toHaveTextContent(
      "Added 41 passages from Volunteer guide. Sorted into 2 chapters (1 new).",
    );
    fireEvent.click(within(card).getByRole("button", { name: "See what changed" }));
    expect(within(card).getByTestId("summary-changes")).toHaveTextContent(
      "Read “Volunteer guide” into 6 chapter(s)",
    );
    fireEvent.click(within(card).getByRole("button", { name: "Dismiss" }));
    expect(screen.queryByTestId("upload-summary")).toBeNull();
  });
});

describe("a phone", () => {
  it("reads and searches only: no Add, no Edit, no Sources tab, and says why", () => {
    phone(true);
    book.chunks.data = { chunks: [chunk()] };
    withBook();
    renderBook();
    expect(screen.getByTestId("phone-note")).toHaveTextContent(/open this on a laptop/i);
    expect(screen.queryByRole("button", { name: "Add knowledge" })).toBeNull();
    expect(screen.queryByRole("tab", { name: "Sources" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /Volunteering/ }));
    expect(screen.getByText("Shifts are four hours long.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^edit/i })).toBeNull();
    expect(screen.queryByRole("checkbox")).toBeNull();
    expect(screen.getByRole("search")).toBeInTheDocument();
  });

  it("offers 'Ask the copilot to fix this' where a copilot is wired in", () => {
    phone(true);
    book.chunks.data = { chunks: [chunk()] };
    withBook();
    renderBook({ onAskCopilot: vi.fn() });
    fireEvent.click(screen.getByRole("button", { name: /Volunteering/ }));
    expect(
      screen.getByRole("button", { name: /ask the copilot to fix this/i }),
    ).toBeInTheDocument();
  });
});

describe("a reader without edit rights", () => {
  it("sees the chapters and search but nothing that changes them", () => {
    book.chunks.data = { chunks: [chunk()] };
    withBook();
    renderBook({ canEdit: false });
    fireEvent.click(screen.getByRole("button", { name: /Volunteering/ }));
    // Whole words: the question tester's help mentions "credit", which is not an edit.
    expect(screen.queryByRole("button", { name: /\b(edit|delete|add)\b/i })).toBeNull();
    expect(screen.queryByRole("tab", { name: "Sources" })).toBeNull();
    // The question tester only reads, so a reader may use it (K8).
    expect(screen.getByRole("button", { name: "Try a question" })).toBeTruthy();
  });
});

describe("a source held for personal details (FIX-14DEC 7)", () => {
  it("shows why it is held, with Use it and Leave it out, above the book", () => {
    withBook({ sources: [source({ id: "held-1", status: "needs_review" } as never)] });
    renderBook();
    const review = screen.getByTestId("knowledge-review");
    expect(review).toHaveTextContent("directory.pdf");
    expect(review).toHaveTextContent("+91 361 245 7800");
    expect(within(review).getAllByRole("button").length).toBe(2);
  });

  it("shows no review when nothing is held", () => {
    withBook();
    renderBook();
    expect(screen.queryByTestId("knowledge-review")).toBeNull();
  });
});
