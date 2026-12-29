import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import ResourceSearch from "../ResourceSearch";

vi.mock("@ally-ui-mono/ui-shared", () => ({
  SearchHeader: ({ showDescriptionInMobile }: { showDescriptionInMobile?: boolean }) => (
    <div>Header-{String(showDescriptionInMobile)}</div>
  ),
  SuggestionsContainer: ({ isRow, isCenter }: { isRow?: boolean; isCenter?: boolean }) => (
    <div>
      Suggestions-{String(isRow)}-{String(isCenter)}
    </div>
  ),
}));

vi.mock("@ally-ui-mono/design-system", async importOriginal => ({
  ...(await importOriginal<typeof import("@ally-ui-mono/design-system")>()),
  InfiniteScroll: ({
    onInfiniteScroll,
    children,
  }: {
    onInfiniteScroll: () => void;
    children: React.ReactNode;
  }) => (
    <div>
      <button onClick={onInfiniteScroll}>infinite-trigger</button>
      {children}
    </div>
  ),
}));

const resources = [
  { id: "1", heading: "A", content: "c1", category: "cat", tags: ["t1"] },
  { id: "2", heading: "B", content: "c2", category: "cat", tags: [] },
] as never;

describe("ResourceSearch", () => {
  it("shows the header, the search field and suggestions when there is no query", () => {
    render(<ResourceSearch />);
    expect(screen.getByText(/Header/)).toBeInTheDocument();
    expect(
      screen.getByRole("combobox", { name: "Need guidance? Search here.." }),
    ).toBeInTheDocument();
    expect(screen.getByText(/Suggestions/)).toBeInTheDocument();
  });

  it("shows a skeleton with a loading label while the first page loads", () => {
    render(<ResourceSearch searchQuery="q" isLoading loadingLabel="Loading resources..." />);
    expect(screen.getByText("Loading resources...")).toBeInTheDocument();
  });

  it("shows result cards and asks for more when scrolled", () => {
    const onInfiniteScroll = vi.fn();
    render(
      <ResourceSearch
        searchQuery="q"
        resources={resources}
        onInfiniteScroll={onInfiniteScroll}
        categoryCountList={{ cat: 2 }}
      />,
    );
    expect(screen.getByRole("heading", { name: "A" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "B" })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: /All \(2\)/ })).toBeInTheDocument();
    fireEvent.click(screen.getByText("infinite-trigger"));
    expect(onInfiniteScroll).toHaveBeenCalledTimes(1);
  });

  it("says nothing was found for a query with no results", () => {
    render(<ResourceSearch searchQuery="zzz" resources={[]} />);
    expect(screen.getByText('No results found for "zzz"')).toBeInTheDocument();
  });

  it("forwards a search from the search field", async () => {
    const onSearch = vi.fn();
    render(<ResourceSearch onSearch={onSearch} />);
    await userEvent.type(screen.getByRole("combobox"), "alpha{enter}");
    expect(onSearch).toHaveBeenCalledWith("alpha");
  });
});
