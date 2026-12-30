import React from "react";

import { fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { HomeSavesContext } from "../../../pages/AssistantHome/useHomeField";
import { apiMock, book } from "./apiMock";
import { BOT, chapter, chunk, source } from "./fixtures";

vi.mock("@api", async () => (await import("./apiMock")).apiMock());

const { SearchPanel } = await import("../SearchPanel");

const hit = (over = {}) => ({
  ...chunk(),
  chapterTitle: "Volunteering",
  documentTitle: "Volunteer guide",
  matchedBy: ["words"] as Array<"words" | "meaning">,
  similarity: null,
  ...over,
});

const renderSearch = (props: Partial<React.ComponentProps<typeof SearchPanel>> = {}) =>
  render(
    <HomeSavesContext.Provider value={{ changed: vi.fn(), status: vi.fn() }}>
      <SearchPanel botId={BOT} chapters={[chapter()]} sources={[source()]} canEdit {...props} />
    </HomeSavesContext.Provider>,
  );

const search = (q: string) => {
  fireEvent.change(screen.getByLabelText("Search what it knows"), { target: { value: q } });
  fireEvent.click(screen.getByRole("button", { name: "Search" }));
};

beforeEach(() => book.reset());

describe("SearchPanel", () => {
  it("searches when asked, not on every key (meaning search uses credits)", () => {
    renderSearch();
    fireEvent.change(screen.getByLabelText("Search what it knows"), { target: { value: "shi" } });
    expect(book.searchArgs).toHaveLength(0);
    fireEvent.click(screen.getByRole("button", { name: "Search" }));
    expect(book.searchArgs[0]).toEqual({
      id: BOT,
      q: "shi",
      chapterId: undefined,
      documentId: undefined,
      status: undefined,
    });
  });

  it("shows each hit with its chapter, its source and how it matched", () => {
    book.search.data = { hits: [hit({ matchedBy: ["words", "meaning"] })], meaning: "on" };
    renderSearch();
    search("shifts");
    const row = screen.getByTestId("chunk-ck-1");
    expect(row).toHaveTextContent("In Volunteering");
    expect(row).toHaveTextContent("From Volunteer guide");
    expect(row).toHaveTextContent("Matched words · Matched meaning");
    expect(screen.getByTestId("search-count")).toHaveTextContent("1 result");
    expect(screen.queryByTestId("meaning-paused")).toBeNull();
  });

  it("with no credits, says meaning search is paused and that exact words still work", () => {
    book.search.data = { hits: [hit()], meaning: "paused" };
    renderSearch();
    search("shifts");
    expect(screen.getByTestId("meaning-paused")).toHaveTextContent(
      "Meaning search is paused: no credits",
    );
    expect(screen.getByTestId("meaning-paused")).toHaveTextContent(/exact words only/i);
    expect(screen.getByTestId("chunk-ck-1")).toBeInTheDocument();
  });

  it("says when the meaning service is down, separately from credits", () => {
    book.search.data = { hits: [], meaning: "unavailable" };
    renderSearch();
    search("shifts");
    expect(screen.getByTestId("meaning-unavailable")).toHaveTextContent(
      /isn.t available right now/i,
    );
  });

  it("says nothing matched, with the words searched", () => {
    book.search.data = { hits: [], meaning: "on" };
    renderSearch();
    search("zebra");
    expect(screen.getByText(/Nothing matched “zebra”/)).toBeInTheDocument();
  });

  it("says it could not search, and Try again asks again", () => {
    book.search.isError = true;
    renderSearch();
    search("x");
    expect(screen.getByRole("alert")).toHaveTextContent(/couldn.t search/i);
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(book.search.refetch).toHaveBeenCalled();
  });

  // A library dropdown is a combobox: open it, then click the option.
  const pick = async (label: RegExp, option: string | RegExp) => {
    await userEvent.click(screen.getByRole("combobox", { name: label }));
    await userEvent.click(await screen.findByRole("option", { name: option }));
  };

  it("sends the chapter, source and status filters", async () => {
    renderSearch();
    await pick(/^Chapter/, "Volunteering");
    await pick(/^Source/, /Volunteer guide/);
    await pick(/^Status/, "Waiting");
    search("shifts");
    expect(book.searchArgs.at(-1)).toEqual({
      id: BOT,
      q: "shifts",
      chapterId: "ch-1",
      documentId: "doc-1",
      status: "waiting",
    });
  });

  it("does not offer to edit a hit from a shared chapter or a shared source", () => {
    book.search.data = {
      hits: [
        hit({ id: "a", chapterId: "ch-s" }),
        hit({ id: "b", chapterId: "ch-1", sourceDocumentId: "doc-s", documentId: "doc-s" }),
        hit({ id: "c" }),
      ],
      meaning: "on",
    };
    renderSearch({
      chapters: [chapter(), chapter({ id: "ch-s", readOnly: true })],
      sources: [source(), source({ id: "doc-s", shared: true })],
    });
    search("shifts");
    expect(
      within(screen.getByTestId("chunk-a")).queryByRole("button", { name: /edit/i }),
    ).toBeNull();
    expect(
      within(screen.getByTestId("chunk-b")).queryByRole("button", { name: /edit/i }),
    ).toBeNull();
    expect(
      within(screen.getByTestId("chunk-c")).getByRole("button", { name: /edit/i }),
    ).toBeInTheDocument();
  });

  it("tells the screen when a search is showing, and Clear brings the chapters back", () => {
    book.search.data = { hits: [], meaning: "on" };
    const onActive = vi.fn();
    renderSearch({ onActive });
    search("x");
    expect(onActive).toHaveBeenLastCalledWith(true);
    fireEvent.click(screen.getByRole("button", { name: "Clear search" }));
    expect(onActive).toHaveBeenLastCalledWith(false);
  });
});
