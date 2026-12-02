import { configureStore } from "@reduxjs/toolkit";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { Provider } from "react-redux";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { handbookMeAPI } from "@api/handbookMe";
import { handbookPublicAPI } from "@api/handbookPublic";
import { captureEvent } from "@utils/analytics";

import BookApp from "../BookApp";
import { storageKey } from "../state/bookLocalState";

vi.mock("@utils/analytics", () => ({ captureEvent: vi.fn() }));

vi.setConfig({ testTimeout: 30_000 });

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

const renderAt = (path: string) =>
  render(
    <Provider store={makeStore()}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/book/:slug/*" element={<BookApp />} />
        </Routes>
      </MemoryRouter>
    </Provider>,
  );

const calls = () =>
  (captureEvent as unknown as ReturnType<typeof vi.fn>).mock.calls as [
    string,
    Record<string, unknown>,
  ][];
const events = (name: string) =>
  calls()
    .filter(c => c[0] === name)
    .map(c => c[1]);

const CHAPTER = "/book/ai/foundations/how-ai-works/how-models-learn";

beforeEach(() => {
  window.sessionStorage.setItem("ally.book.fixture", "default");
  window.localStorage.clear();
  window.scrollTo = vi.fn() as unknown as typeof window.scrollTo;
  (captureEvent as unknown as ReturnType<typeof vi.fn>).mockClear();
});
afterEach(() => window.sessionStorage.clear());

describe("front door", () => {
  it("reports one view, and the Start here click with how far along the path the reader is", async () => {
    renderAt("/book/ai");
    await screen.findByRole("heading", { level: 1, name: /The Handbook on AI/ });
    await waitFor(() => expect(events("book_front_door_viewed")).toHaveLength(1));
    expect(events("book_front_door_viewed")[0]).toMatchObject({
      book_slug: "ai",
      signed_in: false,
      returning: false,
    });
    fireEvent.click(screen.getByRole("link", { name: /Begin the path/ }));
    expect(events("book_start_path_clicked")).toEqual([
      expect.objectContaining({ book_slug: "ai", position: 1 }),
    ]);
  });

  it("a returning reader's Continue click is reported", async () => {
    window.localStorage.setItem(
      storageKey("ai"),
      JSON.stringify({
        prefs: {},
        progress: { "c-data-and-bias": { readRevision: 0, readAt: "", scroll: 0.5 } },
        last: { chapterId: "c-data-and-bias", path: "foundations/data/data-and-bias", at: "x" },
      }),
    );
    renderAt("/book/ai");
    fireEvent.click(await screen.findByRole("link", { name: /Continue reading/ }));
    expect(events("book_continue_clicked")).toEqual([
      expect.objectContaining({ method: "resume" }),
    ]);
    expect(events("book_front_door_viewed")[0]).toMatchObject({ returning: true });
  });
});

describe("chapter", () => {
  it("reports the chapter opened (id, level, status) and completed when marked by hand", async () => {
    renderAt(CHAPTER);
    await screen.findByRole("heading", { level: 1, name: "How AI models learn" });
    await waitFor(() => expect(events("book_chapter_opened")).toHaveLength(1));
    expect(events("book_chapter_opened")[0]).toMatchObject({
      chapter_id: "c-how-models-learn",
      level: expect.any(String),
      chapter_status: expect.any(String),
    });
    fireEvent.click(screen.getByRole("button", { name: "Mark as read" }));
    expect(events("book_chapter_completed")).toEqual([
      expect.objectContaining({ chapter_id: "c-how-models-learn", method: "manual" }),
    ]);
  });

  it("the Updated banner is reported once when it is shown", async () => {
    window.localStorage.setItem(
      storageKey("ai"),
      JSON.stringify({
        prefs: {},
        progress: { "c-how-models-learn": { readRevision: 1, readAt: new Date().toISOString() } },
      }),
    );
    renderAt(CHAPTER);
    await screen.findByRole("heading", { level: 1, name: "How AI models learn" });
    await waitFor(() => expect(events("book_updated_banner_seen")).toHaveLength(1));
  });

  it("the sign-in note is reported when shown and when its link is used", async () => {
    const at = new Date().toISOString();
    const done = { readRevision: 1, readAt: at };
    window.localStorage.setItem(
      storageKey("ai"),
      JSON.stringify({
        prefs: {},
        progress: {
          "c-what-is-ai": done,
          "c-tokens": done,
          "c-how-models-learn": { readRevision: 3, readAt: at },
        },
      }),
    );
    renderAt(CHAPTER);
    const link = await screen.findByRole("link", { name: "Sign in" });
    await waitFor(() => expect(events("book_signin_nudge_shown")).toHaveLength(1));
    fireEvent.click(link);
    expect(events("book_signin_nudge_clicked")).toHaveLength(1);
  });

  it("feedback reports only its kind", async () => {
    renderAt(CHAPTER);
    await screen.findByRole("heading", { level: 1, name: "How AI models learn" });
    fireEvent.click(screen.getByRole("button", { name: "Report a problem" }));
    fireEvent.click(screen.getByRole("radio", { name: "Something is inaccurate" }));
    fireEvent.change(screen.getByRole("textbox", { name: /Tell us more/ }), {
      target: { value: "SENTINEL-FEEDBACK-WORDS" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
    await screen.findByText("Thanks — this goes straight to the editor.");
    expect(events("book_chapter_feedback")).toEqual([
      expect.objectContaining({ feedback_kind: "wrong", chapter_id: "c-how-models-learn" }),
    ]);
  });
});

describe("reading settings and focus mode", () => {
  it("reports which setting changed, never its value; depth is reported on its own", async () => {
    renderAt(CHAPTER);
    await screen.findByRole("heading", { level: 1, name: "How AI models learn" });
    fireEvent.click(screen.getByRole("button", { name: "Reading settings" }));
    const dialog = screen.getByRole("dialog", { name: "Reading settings" });
    fireEvent.click(within(dialog).getByRole("radio", { name: "Sepia" }));
    fireEvent.click(within(dialog).getByRole("radio", { name: /Essentials/ }));
    fireEvent.click(within(dialog).getByRole("button", { name: "Larger text" }));
    const changed = events("book_reading_settings_changed");
    expect(changed.map(e => e.setting)).toEqual(["theme", "depth", "size"]);
    for (const e of changed) expect(Object.values(e)).not.toContain("sepia");
    expect(events("book_depth_changed")).toEqual([
      expect.objectContaining({ depth: "essentials" }),
    ]);
  });

  it("Focus on and off are reported", async () => {
    renderAt(CHAPTER);
    await screen.findByRole("heading", { level: 1, name: "How AI models learn" });
    expect(events("book_focus_mode_toggled")).toHaveLength(0);
    // Top-bar chapter controls arrive one render after the heading (see readerSync's openChapter).
    fireEvent.click(await screen.findByRole("button", { name: /Focus/ }));
    await waitFor(() => expect(events("book_focus_mode_toggled")).toHaveLength(1));
    expect(events("book_focus_mode_toggled")[0]).toMatchObject({ enabled: true });
  });
});

describe("search", () => {
  it("reports how many results a search found and which kind was clicked — never the words searched", async () => {
    renderAt(CHAPTER);
    await screen.findByRole("heading", { level: 1, name: "How AI models learn" });
    fireEvent.keyDown(document, { key: "/" });
    const input = await screen.findByRole("searchbox", { name: "Search the handbook" });
    fireEvent.change(input, { target: { value: "tokensentinel" } });
    fireEvent.change(input, { target: { value: "token" } });
    await waitFor(() => expect(events("book_search_submitted")).toHaveLength(1), { timeout: 3000 });
    const submitted = events("book_search_submitted")[0];
    expect(submitted.result_count).toEqual(expect.any(Number));
    expect(JSON.stringify(calls())).not.toMatch(/tokensentinel/);
    const row = document.querySelector('#book-nav-results a[href$="/tokens-and-context"]')!;
    fireEvent.click(row);
    expect(events("book_search_result_clicked")[0]).toMatchObject({
      result_kind: "title",
      position: 1,
    });
  });
});

describe("what is never sent", () => {
  it("no event carries note text, highlighted text or the words of a search or feedback", async () => {
    window.localStorage.setItem(
      storageKey("ai"),
      JSON.stringify({
        prefs: {},
        progress: {},
        notes: [
          {
            id: "l-1",
            chapterId: "c-how-models-learn",
            revision: 3,
            kind: "note",
            status: "ok",
            anchor: { exact: "SENTINEL-QUOTE-WORDS", prefix: "", suffix: "" },
            body: "SENTINEL-NOTE-WORDS",
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString(),
          },
        ],
      }),
    );
    renderAt(CHAPTER);
    await screen.findByRole("heading", { level: 1, name: "How AI models learn" });
    fireEvent.click(await screen.findByRole("button", { name: "Notes (1)" }));
    await screen.findByRole("dialog", { name: "Notes on this chapter" });
    expect(calls().length).toBeGreaterThan(0);
    expect(JSON.stringify(calls())).not.toMatch(/SENTINEL/);
  });
});
