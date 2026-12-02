import { configureStore } from "@reduxjs/toolkit";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import axe from "axe-core";
import { Provider } from "react-redux";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { handbookMeAPI } from "@api/handbookMe";
import { handbookPublicAPI } from "@api/handbookPublic";

import BookApp from "../BookApp";
import {
  fixtureAccount,
  fixtureMe,
  resetFixtureMe,
  seedFixtureAccount,
} from "../fixtures/fixtureMeServer";
import { loadState, type LocalNote, storageKey } from "../state/bookLocalState";

/** Save, highlights, notes and signed-in sync, end to end against the dev fixtures. */
vi.setConfig({ testTimeout: 30_000 });

const CHAPTER = "/book/ai/foundations/how-ai-works/how-models-learn";
const CHAPTER_ID = "c-how-models-learn";

const makeStore = () =>
  configureStore({
    reducer: {
      [handbookPublicAPI.reducerPath]: handbookPublicAPI.reducer,
      [handbookMeAPI.reducerPath]: handbookMeAPI.reducer,
    },
    middleware: gDM =>
      gDM({ serializableCheck: false })
        .concat(handbookPublicAPI.middleware)
        .concat(handbookMeAPI.middleware),
  });

const Where = () => <div data-testid="where">{useLocation().pathname}</div>;

const renderAt = (path: string) =>
  render(
    <Provider store={makeStore()}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/book/:slug/*" element={<BookApp />} />
        </Routes>
        <Where />
      </MemoryRouter>
    </Provider>,
  );

const b64 = (o: object) =>
  btoa(JSON.stringify(o)).replace(/=+$/, "").replace(/\+/g, "-").replace(/\//g, "_");
const signInAs = (userId: string) => {
  const jwt = `${b64({ alg: "none" })}.${b64({ sub: userId })}.sig`;
  window.localStorage.setItem("accessToken", jwt);
  window.localStorage.setItem("refreshToken", jwt);
};

const stored = () => loadState("ai", window.localStorage).state;

/** Select `text` (inside one text node of the chapter body) as a reader would, and let the toolbar settle. */
const select = async (text: string) => {
  const root = document.querySelector(".book-anchor-root")!;
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let node: Text | null = null;
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    if ((n as Text).data.includes(text)) {
      node = n as Text;
      break;
    }
  }
  expect(node, `text "${text}" in the chapter`).not.toBeNull();
  const start = node!.data.indexOf(text);
  const range = document.createRange();
  range.setStart(node!, start);
  range.setEnd(node!, start + text.length);
  const sel = window.getSelection()!;
  sel.removeAllRanges();
  sel.addRange(range);
  document.dispatchEvent(new Event("selectionchange"));
  return screen.findByRole("toolbar", { name: "Selected text" });
};

const openChapter = async () => {
  const view = renderAt(CHAPTER);
  await screen.findByRole("heading", { level: 1, name: "How AI models learn" });
  // The top bar's chapter controls (Notes, Save) arrive one render after the heading: the page
  // hands its chrome up to the shell in an effect. Wait for them too, or a slow runner looks
  // before they exist (release run 46840366161 failed here on "Save this chapter").
  await screen.findByRole("button", {
    name: /^(Save this chapter|Remove this chapter from Saved)$/,
  });
  return view;
};

beforeEach(() => {
  window.sessionStorage.setItem("ally.book.fixture", "default");
  window.localStorage.clear();
  resetFixtureMe();
  window.scrollTo = vi.fn() as unknown as typeof window.scrollTo;
  // jsdom has no layout: a selection needs a rectangle to position the toolbar by.
  (Range.prototype as unknown as { getBoundingClientRect: () => DOMRect }).getBoundingClientRect =
    () =>
      ({
        top: 300,
        bottom: 320,
        left: 100,
        right: 300,
        width: 200,
        height: 20,
        x: 100,
        y: 300,
        toJSON: () => ({}),
      }) as DOMRect;
});
afterEach(() => {
  window.sessionStorage.clear();
  window.getSelection()?.removeAllRanges();
  vi.restoreAllMocks();
});

describe("Save", () => {
  it("saves and unsaves a chapter from the top bar, and Contents and the Saved page show it", async () => {
    await openChapter();
    const save = screen.getByRole("button", { name: "Save this chapter" });
    expect(save).toHaveAttribute("aria-pressed", "false");
    fireEvent.click(save);
    const saved = screen.getByRole("button", { name: "Remove this chapter from Saved" });
    expect(saved).toHaveAttribute("aria-pressed", "true");
    expect(stored().bookmarks).toEqual([CHAPTER_ID]);

    // Contents: the chip counts it and filters to it; the row carries a "Saved" mark.
    fireEvent.click(screen.getByRole("button", { name: "Contents" }));
    const chip = await screen.findByRole("button", { name: /Saved \(1\)/ });
    fireEvent.click(chip);
    const list = within(screen.getByRole("dialog", { name: "Contents" }));
    expect(await list.findByRole("link", { name: /How AI models learn/ })).toBeInTheDocument();
    expect(list.queryByRole("link", { name: /Tokens and context windows/ })).toBeNull();
    fireEvent.click(list.getByRole("link", { name: "Open your Saved page" }));

    const page = await screen.findByRole("heading", { level: 1, name: "Saved" });
    expect(page).toBeInTheDocument();
    expect(screen.getByTestId("where")).toHaveTextContent("/book/ai/saved");
    expect(screen.getByRole("link", { name: /How AI models learn/ })).toHaveAttribute(
      "href",
      CHAPTER,
    );
    expect(document.querySelector('meta[name="robots"]')).toHaveAttribute(
      "content",
      "noindex, nofollow",
    );

    fireEvent.click(screen.getByRole("button", { name: "Remove How AI models learn from Saved" }));
    expect(await screen.findByText("Nothing saved yet.")).toBeInTheDocument();
    expect(stored().bookmarks).toBeUndefined();
  });

  it("an anonymous reader is told, once and plainly, where it is kept", async () => {
    renderAt("/book/ai/saved");
    await screen.findByRole("heading", { level: 1, name: "Saved" });
    expect(screen.getByText(/Kept on this device\./)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Sign in" })).toHaveAttribute(
      "href",
      "/login?returnTo=%2Fbook%2Fai%2Fsaved",
    );
  });

  it("a v1 value from before is still read", async () => {
    window.localStorage.setItem(
      "ally.book.ai.v1",
      JSON.stringify({
        prefs: {},
        progress: { [CHAPTER_ID]: { readRevision: 1, readAt: new Date().toISOString() } },
      }),
    );
    await openChapter();
    expect(await screen.findByText("Chapter complete")).toBeInTheDocument();
  });
});

describe("highlights and notes", () => {
  it("select → Highlight stores a text-quote anchor with its context and counts on the Notes button", async () => {
    await openChapter();
    const bar = await select("Every model starts out making random guesses.");
    fireEvent.click(within(bar).getByRole("button", { name: "Highlight" }));
    await waitFor(() => expect(stored().notes).toHaveLength(1));
    const n = stored().notes![0];
    expect(n).toMatchObject({
      chapterId: CHAPTER_ID,
      kind: "highlight",
      status: "ok",
      revision: 3,
      body: null,
      pending: true,
    });
    expect(n.id.startsWith("l-")).toBe(true);
    expect(n.anchor.exact).toBe("Every model starts out making random guesses.");
    expect(n.anchor.prefix).toContain("The learning loop");
    expect(n.anchor.suffix.startsWith(" Training repeats four steps")).toBe(true);
    expect(screen.getByRole("button", { name: "Notes (1)" })).toBeInTheDocument();
  });

  it("select → Add note opens the editor, saves the words, and the Notes panel lists them", async () => {
    await openChapter();
    const bar = await select("A good everyday comparison is learning to throw darts.");
    fireEvent.click(within(bar).getByRole("button", { name: "Add note" }));
    const dialog = await screen.findByRole("dialog", { name: "Add a note" });
    expect(within(dialog).getByText(/learning to throw darts/)).toBeInTheDocument();
    const save = within(dialog).getByRole("button", { name: "Save note" });
    expect(save).toBeDisabled();
    fireEvent.change(within(dialog).getByLabelText("Your note"), {
      target: { value: "Dart analogy: reuse in my talk" },
    });
    fireEvent.click(save);
    await waitFor(() => expect(stored().notes).toHaveLength(1));
    expect(stored().notes![0]).toMatchObject({
      kind: "note",
      body: "Dart analogy: reuse in my talk",
    });

    fireEvent.click(screen.getByRole("button", { name: "Notes (1)" }));
    const panel = await screen.findByRole("dialog", { name: "Notes on this chapter" });
    expect(within(panel).getByText("Dart analogy: reuse in my talk")).toBeInTheDocument();
    // Edit, then delete with a confirmation.
    fireEvent.click(within(panel).getByRole("button", { name: /Edit note/ }));
    const editor = await screen.findByRole("dialog", { name: "Edit your note" });
    fireEvent.change(within(editor).getByLabelText("Your note"), { target: { value: "Changed" } });
    fireEvent.click(within(editor).getByRole("button", { name: "Save note" }));
    await waitFor(() => expect(stored().notes![0].body).toBe("Changed"));
    fireEvent.click(
      within(await screen.findByRole("dialog", { name: "Notes on this chapter" })).getByRole(
        "button",
        { name: "Delete" },
      ),
    );
    fireEvent.click(screen.getByRole("button", { name: "Yes, delete" }));
    await waitFor(() => expect(stored().notes).toBeUndefined());
  });

  it("a long selection keeps its first 300 characters and says so", async () => {
    await openChapter();
    // The "Why it matters" paragraph is under 300; select across the whole loop paragraph instead.
    const root = document.querySelector(".book-anchor-root")!;
    const text = root.textContent!;
    expect(text.length).toBeGreaterThan(400);
    const first = root.querySelector("p")!;
    const last = root.querySelectorAll("p")[3];
    const range = document.createRange();
    range.setStart(first.firstChild!, 0);
    range.setEnd(last.lastChild!, (last.lastChild as Text).data.length);
    const sel = window.getSelection()!;
    sel.removeAllRanges();
    sel.addRange(range);
    document.dispatchEvent(new Event("selectionchange"));
    const bar = await screen.findByRole("toolbar", { name: "Selected text" });
    fireEvent.click(within(bar).getByRole("button", { name: "Highlight" }));
    await waitFor(() => expect(stored().notes).toHaveLength(1));
    expect(Array.from(stored().notes![0].anchor.exact).length).toBeLessThanOrEqual(300);
    expect(await screen.findAllByText(/first part is saved/)).not.toHaveLength(0);
  });

  it("a passage that was rewritten is kept, shown as 'This passage has changed', and never lost", async () => {
    const orphan: LocalNote = {
      id: "l-gone",
      chapterId: CHAPTER_ID,
      revision: 1,
      kind: "note",
      status: "ok",
      anchor: {
        exact:
          "A sentence that an earlier revision of this chapter contained and the current one does not.",
        prefix: "Unrelated opening words for the earlier text. ",
        suffix: " Unrelated closing words for the earlier text.",
      },
      body: "My thought about it",
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      pending: true,
    };
    window.localStorage.setItem(
      storageKey("ai"),
      JSON.stringify({ prefs: {}, progress: {}, notes: [orphan] }),
    );
    await openChapter();
    await waitFor(() => expect(stored().notes![0].status).toBe("orphaned"));
    expect(stored().notes![0]).toMatchObject({ revision: 3, body: "My thought about it" });
    fireEvent.click(screen.getByRole("button", { name: "Notes (1)" }));
    const panel = await screen.findByRole("dialog", { name: "Notes on this chapter" });
    expect(within(panel).getByText("This passage has changed")).toBeInTheDocument();
    expect(within(panel).getByText("My thought about it")).toBeInTheDocument();
  });

  it("an edited passage is followed and its stored words updated", async () => {
    const moved: LocalNote = {
      id: "l-moved",
      chapterId: CHAPTER_ID,
      revision: 1,
      kind: "highlight",
      status: "ok",
      anchor: {
        exact: "Every model starts out making wild random guesses.",
        prefix:
          "Every model starts out making random guesses. ".slice(0, 0) +
          "## The learning loop\n\n".replace("## ", ""),
        suffix: " Training repeats four steps:",
      },
      body: null,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    window.localStorage.setItem(
      storageKey("ai"),
      JSON.stringify({ prefs: {}, progress: {}, notes: [moved] }),
    );
    await openChapter();
    await waitFor(() => expect(stored().notes![0].revision).toBe(3));
    expect(stored().notes![0].status).toBe("ok");
    expect(stored().notes![0].anchor.exact).toBe("Every model starts out making random guesses.");
  });

  it("My notes groups notes by chapter and links to the passage", async () => {
    const n = (id: string, chapterId: string, body: string | null): LocalNote => ({
      id,
      chapterId,
      revision: 1,
      kind: body ? "note" : "highlight",
      status: "ok",
      anchor: { exact: `quote for ${id}`, prefix: "", suffix: "" },
      body,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });
    window.localStorage.setItem(
      storageKey("ai"),
      JSON.stringify({
        prefs: {},
        progress: {},
        notes: [
          n("l-1", "c-tokens", "second chapter note"),
          n("l-2", CHAPTER_ID, "first chapter note"),
          n("l-3", "c-vanished", "kept anyway"),
        ],
      }),
    );
    renderAt("/book/ai/notes");
    await screen.findByRole("heading", { level: 1, name: "My notes" });
    const groups = await screen.findAllByRole("region");
    const titles = groups.map(g => g.querySelector("h2")?.textContent);
    expect(titles[0]).toContain("How AI models learn"); // reading order
    expect(titles[1]).toContain("Tokens");
    expect(titles[titles.length - 1]).toBe("A chapter that is no longer available");
    expect(screen.getByText("kept anyway")).toBeInTheDocument();
    const open = screen.getAllByRole("link", { name: "Open chapter" })[0];
    expect(open).toHaveAttribute("href", CHAPTER);
  });
});

describe("signed-in sync", () => {
  it("on sign-in it sends the device's state once as firstSync and adopts the merged answer", async () => {
    signInAs("u1");
    const at = new Date(Date.now() - 3_600_000).toISOString();
    window.localStorage.setItem(
      storageKey("ai"),
      JSON.stringify({
        prefs: { size: 22 },
        prefsUpdatedAt: at,
        progress: { [CHAPTER_ID]: { readRevision: 3, readAt: at } },
        bookmarks: ["c-tokens"],
        notes: [
          {
            id: "l-a",
            chapterId: CHAPTER_ID,
            revision: 3,
            kind: "note",
            status: "ok",
            anchor: { exact: "random guesses", prefix: "", suffix: "" },
            body: "mine",
            createdAt: at,
            updatedAt: at,
            pending: true,
          },
        ],
      }),
    );
    seedFixtureAccount("u1", { bookmarks: ["c-data-and-bias"] });
    await openChapter();
    await waitFor(() => expect(stored().sync).toEqual({ userId: "u1" }));
    await waitFor(() => expect(stored().notes?.[0].pending).toBeUndefined());
    expect(fixtureMe.log.filter(l => l === "PUT /state")).toHaveLength(1);
    expect(fixtureMe.stateBodies[0].firstSync).toBe(true);
    expect(fixtureAccount("u1")!.notes).toHaveLength(1);
    expect(stored().bookmarks?.sort()).toEqual(["c-data-and-bias", "c-tokens"]);
    expect(stored().notes![0].id).toBe(fixtureAccount("u1")!.notes[0].id);
  });

  it("changes made afterwards go up (debounced), and the Saved page says it is saved to the account", async () => {
    signInAs("u1");
    await openChapter();
    await waitFor(() => expect(stored().sync).toEqual({ userId: "u1" }));
    fireEvent.click(screen.getByRole("button", { name: "Save this chapter" }));
    await waitFor(() => expect(fixtureAccount("u1")!.bookmarks).toEqual([CHAPTER_ID]), {
      timeout: 5000,
    });
    fireEvent.click(screen.getByRole("button", { name: "Contents" }));
    fireEvent.click(await screen.findByRole("button", { name: /Saved \(1\)/ }));
    fireEvent.click(
      within(screen.getByRole("dialog", { name: "Contents" })).getByRole("link", {
        name: "Open your Saved page",
      }),
    );
    expect(await screen.findByText("Saved to your account.")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Sign in" })).toBeNull();
  });

  it("offline: says so calmly and keeps everything; nothing on screen is an error wall", async () => {
    signInAs("u1");
    fixtureMe.offline = true;
    renderAt("/book/ai/saved");
    await screen.findByRole("heading", { level: 1, name: "Saved" });
    expect(await screen.findByText(/You're offline\./)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Try again" })).toBeInTheDocument();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("a login that is no longer accepted: asks to sign in again, never redirects", async () => {
    signInAs("u1");
    fixtureMe.expired = true;
    renderAt("/book/ai/notes");
    await screen.findByRole("heading", { level: 1, name: "My notes" });
    expect(await screen.findByText(/Your sign-in has ended\./)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Sign in again" })).toHaveAttribute(
      "href",
      expect.stringContaining("/login?returnTo="),
    );
    expect(screen.getByTestId("where")).toHaveTextContent("/book/ai/notes");
  });

  it("the sign-in nudge: after the third finished chapter, once, to someone who isn't signed in; never to someone who is", async () => {
    const at = new Date().toISOString();
    const done = { readRevision: 1, readAt: at };
    window.localStorage.setItem(
      storageKey("ai"),
      JSON.stringify({
        prefs: {},
        progress: {
          "c-what-is-ai": done,
          "c-tokens": done,
          [CHAPTER_ID]: { readRevision: 3, readAt: at },
        },
      }),
    );
    const view = await openChapter();
    const link = await screen.findByRole("link", { name: "Sign in" });
    expect(link).toHaveAttribute("href", `/login?returnTo=${encodeURIComponent(CHAPTER)}`);
    view.unmount();

    signInAs("u1");
    await openChapter();
    await screen.findByText("Chapter complete");
    expect(screen.queryByText(/Your progress is saved on this device/)).toBeNull();
  });
});

describe("accessibility", () => {
  it("the chapter with the toolbar open and the Notes panel passes axe", async () => {
    const { container } = await openChapter();
    const bar = await select("Every model starts out making random guesses.");
    expect(bar).toBeInTheDocument();
    const result = await axe.run(container, { rules: { "color-contrast": { enabled: false } } });
    expect(result.violations.map(v => v.id)).toEqual([]);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Notes" }));
    });
    const panel = await screen.findByRole("dialog", { name: "Notes on this chapter" });
    const r2 = await axe.run(panel, { rules: { "color-contrast": { enabled: false } } });
    expect(r2.violations.map(v => v.id)).toEqual([]);
  });
});
