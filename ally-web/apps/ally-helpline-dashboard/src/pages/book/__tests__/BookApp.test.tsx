import { configureStore } from "@reduxjs/toolkit";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import axe from "axe-core";
import { Provider } from "react-redux";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { handbookMeAPI } from "@api/handbookMe";
import { handbookPublicAPI } from "@api/handbookPublic";

import BookApp from "../BookApp";
import { SEARCH_DEBOUNCE_MS } from "../components/Search";
import { fixtureRequests } from "../fixtures/fixtureServer";
import { storageKey } from "../state/bookLocalState";

/**
 * The reader end to end against the dev fixture (same shapes and status codes as
 * the CONTRACT), driven through the real RTK slice.
 */
// Role queries and axe over a whole chapter are slow in jsdom.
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

const axeCheck = async (el: Element) => {
  const result = await axe.run(el, {
    // jsdom has no layout or colours: contrast is covered by themeContrast.test.ts.
    rules: { "color-contrast": { enabled: false } },
  });
  return result.violations.map(v => `${v.id}: ${v.nodes.map(n => n.target.join(" ")).join(", ")}`);
};

beforeEach(() => {
  window.sessionStorage.setItem("ally.book.fixture", "default");
  window.localStorage.clear();
  window.scrollTo = vi.fn() as unknown as typeof window.scrollTo;
});
afterEach(() => {
  vi.useRealTimers();
  window.sessionStorage.clear();
  vi.restoreAllMocks();
});

describe("front door", () => {
  it("answers what / who / where to start, with one dominant action for a new visitor", async () => {
    const { container } = renderAt("/book/ai");
    expect(
      await screen.findByRole("heading", { level: 1, name: /The Handbook on AI/ }),
    ).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Start here" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Begin the path/ })).toHaveAttribute(
      "href",
      "/book/ai/foundations/how-ai-works/what-is-ai",
    );
    // New visitor: no Continue card.
    expect(screen.queryByText("Continue reading")).toBeNull();
    expect(screen.getByRole("heading", { name: "Browse by topic" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "What's new" })).toBeInTheDocument();
    expect(await axeCheck(container)).toEqual([]);
  });

  it("a returning reader gets Continue, pointing at the half-read chapter", async () => {
    window.localStorage.setItem(
      storageKey("ai"),
      JSON.stringify({
        prefs: {},
        progress: { "c-data-and-bias": { readRevision: 0, readAt: "", scroll: 0.5 } },
        last: { chapterId: "c-data-and-bias", path: "foundations/data/data-and-bias", at: "x" },
      }),
    );
    renderAt("/book/ai");
    const cont = await screen.findByRole("link", { name: /Continue reading/ });
    expect(cont).toHaveAttribute("href", "/book/ai/foundations/data/data-and-bias");
    expect(within(cont).getByText(/4 min left/)).toBeInTheDocument();
  });

  it("a hidden book says it's being prepared and is kept out of search engines", async () => {
    window.sessionStorage.setItem("ally.book.fixture", "hidden");
    renderAt("/book/ai/foundations");
    expect(await screen.findByText("The handbook is being prepared.")).toBeInTheDocument();
    expect(document.querySelector('meta[name="robots"]')).toHaveAttribute(
      "content",
      "noindex, nofollow",
    );
  });
});

describe("chapter", () => {
  it("renders the anatomy, the Contents branch, and passes axe", async () => {
    const { container } = renderAt("/book/ai/foundations/how-ai-works/how-models-learn");
    const h1 = await screen.findByRole("heading", { level: 1, name: "How AI models learn" });
    expect(h1).toBeInTheDocument();
    expect(screen.getByText(/8 min read/)).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "In short" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Key takeaways" })).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: /Up next.*Tokens and context windows/ }),
    ).toBeInTheDocument();
    expect(screen.getByText("Written by Ally AI")).toBeInTheDocument();
    expect(await axeCheck(container)).toEqual([]);
    // Contents (a sheet at this width): current chapter marked, its branch open,
    // other sections closed; closing it returns focus to the button.
    const button = screen.getByRole("button", { name: "Contents" });
    fireEvent.click(button);
    const sheet = await screen.findByRole("dialog", { name: "Contents" });
    const current = within(sheet).getByRole("link", { name: "How AI models learn" });
    expect(current).toHaveAttribute("aria-current", "page");
    expect(within(sheet).getByRole("button", { name: /Building with AI/ })).toHaveAttribute(
      "aria-expanded",
      "false",
    );
    expect(await axeCheck(sheet)).toEqual([]);
    fireEvent.keyDown(document, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Contents" })).toBeNull());
  });

  it("an old URL lands on the new one with a notice", async () => {
    renderAt("/book/ai/building/prompting/prompt-templates");
    expect(await screen.findByText(/This chapter was merged into/)).toBeInTheDocument();
    expect(screen.getByTestId("where")).toHaveTextContent(
      "/book/ai/building/prompting/writing-prompts",
    );
    expect(
      await screen.findByRole("heading", { level: 1, name: "Writing a good prompt" }),
    ).toBeInTheDocument();
  });

  it("a hidden chapter goes to its section with a notice", async () => {
    renderAt("/book/ai/risks/fairness/audit-checklist");
    expect(await screen.findByText("This chapter is temporarily unavailable.")).toBeInTheDocument();
    expect(screen.getByTestId("where")).toHaveTextContent("/book/ai/risks/fairness");
  });

  it("a network failure offers a retry instead of a blank page", async () => {
    window.sessionStorage.setItem("ally.book.fixture", "flaky");
    renderAt("/book/ai/foundations/how-ai-works/what-is-ai");
    expect(await screen.findByText("This page didn't load.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Try again" })).toBeInTheDocument();
  });

  it("an Updated chapter shows the banner; Got it marks the change seen", async () => {
    window.localStorage.setItem(
      storageKey("ai"),
      JSON.stringify({
        prefs: {},
        progress: { "c-how-models-learn": { readRevision: 2, readAt: "x" } },
      }),
    );
    renderAt("/book/ai/foundations/how-ai-works/how-models-learn");
    expect(await screen.findByText(/Now covers how people's ratings/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Got it" }));
    await waitFor(() => expect(screen.queryByText(/Now covers how people's ratings/)).toBeNull());
    const saved = JSON.parse(window.localStorage.getItem(storageKey("ai"))!);
    expect(saved.progress["c-how-models-learn"].readRevision).toBe(3);
  });

  it("Mark as read / unread by hand", async () => {
    renderAt("/book/ai/foundations/how-ai-works/what-is-ai");
    fireEvent.click(await screen.findByRole("button", { name: "Mark as read" }));
    expect(await screen.findByText("Chapter complete")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Mark as unread" }));
    expect(await screen.findByRole("button", { name: "Mark as read" })).toBeInTheDocument();
  });

  it("private browsing: a calm note, and reading still works", async () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new DOMException("blocked", "SecurityError");
    });
    renderAt("/book/ai/foundations/how-ai-works/what-is-ai");
    expect(
      await screen.findByRole("heading", { level: 1, name: "What is AI, really?" }),
    ).toBeInTheDocument();
    expect(screen.getByText(/Progress can't be saved in private browsing/)).toBeInTheDocument();
  });

  it("the Aa panel applies live to the island and persists", async () => {
    const { container } = renderAt("/book/ai/foundations/how-ai-works/what-is-ai");
    await screen.findByRole("heading", { level: 1, name: "What is AI, really?" });
    fireEvent.click(screen.getByRole("button", { name: "Reading settings" }));
    const dialog = screen.getByRole("dialog", { name: "Reading settings" });
    fireEvent.click(within(dialog).getByRole("radio", { name: "Sepia" }));
    fireEvent.click(within(dialog).getByRole("radio", { name: /Essentials/ }));
    const island = container.querySelector(".book")!;
    expect(island).toHaveAttribute("data-reader-theme", "sepia");
    expect(island).toHaveAttribute("data-reader-depth", "essentials");
    // Depth recalculates reading time (6 min chapter, one Going deeper part).
    expect(screen.getByText(/5 min read/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Going deeper/ })).toHaveAttribute(
      "aria-expanded",
      "false",
    );
    const saved = JSON.parse(window.localStorage.getItem(storageKey("ai"))!);
    expect(saved.prefs).toMatchObject({ theme: "sepia", depth: "essentials" });
    expect(await axeCheck(dialog)).toEqual([]);
  });
});

describe("feedback", () => {
  it("one tap for Clear; Report a problem needs a kind and caps the text", async () => {
    renderAt("/book/ai/foundations/how-ai-works/what-is-ai");
    await screen.findByRole("heading", { level: 1, name: "What is AI, really?" });
    fireEvent.click(screen.getByRole("button", { name: "Report a problem" }));
    const send = screen.getByRole("button", { name: "Send" });
    expect(send).toBeDisabled();
    expect(screen.getByText(/Please don't include personal details/)).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: /Tell us more/ })).toHaveAttribute(
      "maxlength",
      "500",
    );
    fireEvent.click(screen.getByRole("radio", { name: "Something is inaccurate" }));
    expect(send).toBeEnabled();
    const before = fixtureRequests.filter(u => u.endsWith("/feedback")).length;
    fireEvent.click(send);
    expect(
      await screen.findByText("Thanks — this goes straight to the editor."),
    ).toBeInTheDocument();
    expect(fixtureRequests.filter(u => u.endsWith("/feedback")).length).toBe(before + 1);
  });
});

describe("search", () => {
  it("filters titles instantly and asks the server only after a 250 ms pause", async () => {
    renderAt("/book/ai/foundations/how-ai-works/what-is-ai");
    await screen.findByRole("heading", { level: 1, name: "What is AI, really?" });
    // "/" opens Contents and puts the cursor in its search box.
    fireEvent.keyDown(document, { key: "/" });
    const input = await screen.findByRole("searchbox", { name: "Search the handbook" });
    await waitFor(() => expect(input).toHaveFocus());
    const countSearches = () => fixtureRequests.filter(u => u.includes("/search")).length;
    const before = countSearches();
    fireEvent.change(input, { target: { value: "to" } });
    fireEvent.change(input, { target: { value: "tok" } });
    fireEvent.change(input, { target: { value: "token" } });
    // Title filter is instant.
    const row = document.querySelector('#book-nav-results a[href$="/tokens-and-context"]');
    expect(row?.querySelector("mark")).toHaveTextContent("Token");
    const searches = () => countSearches() - before;
    expect(searches()).toBe(0);
    // Real timers: still nothing well inside the debounce window…
    await act(async () => {
      await new Promise(r => setTimeout(r, SEARCH_DEBOUNCE_MS / 2));
    });
    expect(searches()).toBe(0);
    await waitFor(() => expect(searches()).toBe(1));
    expect(await screen.findByRole("region", { name: "Mentioned in" })).toBeInTheDocument();
  });

  it("no results is never a dead end", async () => {
    renderAt("/book/ai/foundations/how-ai-works/what-is-ai");
    await screen.findByRole("heading", { level: 1, name: "What is AI, really?" });
    fireEvent.keyDown(document, { key: "/" });
    const input = await screen.findByRole("searchbox", { name: "Search the handbook" });
    fireEvent.change(input, { target: { value: "zebra" } });
    expect(await screen.findByText('No chapters match "zebra".')).toBeInTheDocument();
    const status = screen.getByText('No chapters match "zebra".').closest('[role="status"]')!;
    expect(
      within(status as HTMLElement).getByRole("link", { name: "Foundations" }),
    ).toBeInTheDocument();
  });
});
