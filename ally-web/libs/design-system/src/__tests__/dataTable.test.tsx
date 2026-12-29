import { createRef } from "react";

import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { DataTable, type DataTableColumn } from "../index";

type Row = { id: number; name: string; status: string; minutes: number; when: string };

const rows: Row[] = [
  { id: 1, name: "Asha", status: "done", minutes: 12, when: "2026-01-02T10:00:00Z" },
  { id: 2, name: "Ravi", status: "open", minutes: 45, when: "2026-01-03T10:00:00Z" },
];

const columns: DataTableColumn<Row>[] = [
  { key: "name", header: "Name", sortable: true, filterable: true, filterType: "text" },
  {
    key: "status",
    header: "Status",
    filterable: true,
    filterType: "multiselect",
    filterOptions: [
      { label: "Done", value: "done" },
      { label: "Open", value: "open" },
    ],
    render: value => <strong>{String(value).toUpperCase()}</strong>,
  },
  {
    key: "minutes",
    header: "Minutes",
    filterable: true,
    filterType: "number",
    tooltip: "Practice time",
  },
  { key: "when", header: "When", filterable: true, filterType: "date" },
  { key: "id", header: "Id", hidden: true, filterable: true, filterType: "text" },
];

const setup = (props: Partial<React.ComponentProps<typeof DataTable<Row>>> = {}) => {
  const onFilterChange = vi.fn();
  const utils = render(
    <DataTable<Row>
      caption="People"
      columns={columns}
      data={rows}
      onFilterChange={onFilterChange}
      showSelectedFilters
      {...props}
    />,
  );
  return { onFilterChange, ...utils };
};

const last = (fn: ReturnType<typeof vi.fn>) => fn.mock.calls[fn.mock.calls.length - 1][0];

const openHeaderMenu = async (header: string) => {
  await userEvent.click(screen.getByRole("button", { name: `${header}: sort or filter` }));
};

describe("DataTable", () => {
  it("draws the visible columns and the rows, with custom cells and no hidden columns", () => {
    setup();
    const table = screen.getByRole("table", { name: "People" });
    expect(
      within(table)
        .getAllByRole("columnheader")
        .map(h => h.textContent),
    ).toEqual([
      expect.stringContaining("Name"),
      expect.stringContaining("Status"),
      expect.stringContaining("Minutes"),
      expect.stringContaining("When"),
    ]);
    expect(within(table).getByText("Asha")).toBeInTheDocument();
    expect(within(table).getByText("DONE").tagName).toBe("STRONG");
    expect(within(table).queryByText("Id")).not.toBeInTheDocument();
  });

  it("says so when there are no rows, or shows what the caller gives", () => {
    const { rerender } = setup({ data: [] });
    expect(screen.getByText("No data found.")).toBeInTheDocument();
    rerender(
      <DataTable<Row> caption="People" columns={columns} data={[]} empty={<p>Nobody yet</p>} />,
    );
    expect(screen.getByText("Nobody yet")).toBeInTheDocument();
  });

  it("opens a row on click and on Enter, only when asked to", async () => {
    const onRowClick = vi.fn();
    setup({ onRowClick });
    await userEvent.click(screen.getByText("Ravi"));
    expect(onRowClick).toHaveBeenCalledWith(rows[1]);
    screen.getByText("Asha").closest("tr")?.focus();
    await userEvent.keyboard("{Enter}");
    expect(onRowClick).toHaveBeenLastCalledWith(rows[0]);
  });

  it("does not make rows clickable when there is no handler", () => {
    setup();
    expect(screen.getByText("Asha").closest("tr")).not.toHaveAttribute("tabindex");
  });

  it("reports the empty sort and filter on mount", () => {
    const { onFilterChange } = setup();
    expect(onFilterChange).toHaveBeenCalledTimes(1);
    expect(last(onFilterChange)).toEqual({ filter: [], sort: { key: "", value: null } });
  });

  it("starts from the given sort and filter", () => {
    const { onFilterChange } = setup({
      initialSort: { key: "name", value: "DESC" },
      initialFilter: [{ key: "name", value: "as" }],
    });
    expect(last(onFilterChange)).toEqual({
      filter: [{ key: "name", value: "as" }],
      sort: { key: "name", value: "DESC" },
    });
    expect(screen.getByText("Name (DESC)")).toBeInTheDocument();
  });

  it("sorts from the header menu, shows the sort chip and clears it", async () => {
    const { onFilterChange } = setup();
    await openHeaderMenu("Name");
    await userEvent.click(await screen.findByRole("menuitem", { name: "Sort descending" }));
    expect(last(onFilterChange).sort).toEqual({ key: "name", value: "DESC" });
    expect(screen.getByText("Name (DESC)")).toBeInTheDocument();
    expect(screen.getByRole("columnheader", { name: /Name/ })).toHaveAttribute(
      "aria-sort",
      "descending",
    );
    await userEvent.click(screen.getByRole("button", { name: "Remove sort" }));
    expect(last(onFilterChange).sort).toEqual({ key: "", value: null });
  });

  it("offers no menu on a column that can be neither sorted nor filtered", () => {
    setup({ columns: [{ key: "name", header: "Name" }] });
    expect(screen.queryByRole("button", { name: /sort or filter/ })).not.toBeInTheDocument();
  });

  it("filters by text from the header, then edits and clears it from its chip", async () => {
    const { onFilterChange } = setup();
    await openHeaderMenu("Name");
    await userEvent.click(await screen.findByRole("menuitem", { name: "Filter" }));
    await userEvent.type(await screen.findByRole("textbox", { name: "Name" }), "as");
    await userEvent.click(screen.getByRole("button", { name: "Apply" }));
    expect(last(onFilterChange).filter).toEqual([{ key: "name", value: "as" }]);
    expect(screen.getByText('Name: "as"')).toBeInTheDocument();

    // Reopening from the chip starts from what is applied.
    await userEvent.click(screen.getByText('Name: "as"'));
    const box = await screen.findByRole("textbox", { name: "Name" });
    expect(box).toHaveValue("as");
    await userEvent.clear(box);
    await userEvent.click(screen.getByRole("button", { name: "Apply" }));
    expect(last(onFilterChange).filter).toEqual([]);
  });

  it("filters by several options, shows their labels, and removes the filter", async () => {
    const { onFilterChange } = setup();
    await openHeaderMenu("Status");
    await userEvent.click(await screen.findByRole("menuitem", { name: "Filter" }));
    await userEvent.click(await screen.findByRole("checkbox", { name: "Open" }));
    await userEvent.click(screen.getByRole("checkbox", { name: "Done" }));
    await userEvent.type(screen.getByRole("textbox", { name: "Search" }), "op");
    expect(screen.queryByRole("checkbox", { name: "Done" })).not.toBeInTheDocument();
    await userEvent.clear(screen.getByRole("textbox", { name: "Search" }));
    await userEvent.click(screen.getByRole("button", { name: "Apply" }));
    expect(last(onFilterChange).filter).toEqual([{ key: "status", value: ["open", "done"] }]);
    expect(screen.getByText('Status: "Open, Done"')).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Remove filter Status" }));
    expect(last(onFilterChange).filter).toEqual([]);
  });

  it("filters a single-select column by clicking an option", async () => {
    const { onFilterChange } = setup({
      columns: [
        {
          key: "status",
          header: "Status",
          filterable: true,
          filterType: "singleSelect",
          filterOptions: [
            { label: "Done", value: "done" },
            { label: "Open", value: "open" },
          ],
        },
      ],
    });
    await openHeaderMenu("Status");
    await userEvent.click(await screen.findByRole("menuitem", { name: "Filter" }));
    await userEvent.click(await screen.findByRole("button", { name: "Open" }));
    expect(last(onFilterChange).filter).toEqual([{ key: "status", value: "open" }]);
    expect(screen.getByText('Status: "Open"')).toBeInTheDocument();
  });

  it("filters a number range, and will not apply an empty one", async () => {
    const { onFilterChange } = setup();
    await openHeaderMenu("Minutes");
    await userEvent.click(await screen.findByRole("menuitem", { name: "Filter" }));
    expect(await screen.findByRole("button", { name: "Apply" })).toBeDisabled();
    await userEvent.type(screen.getByRole("spinbutton", { name: "Min" }), "10");
    await userEvent.click(screen.getByRole("button", { name: "Apply" }));
    expect(last(onFilterChange).filter).toEqual([{ key: "minutes", value: ["10", ""] }]);
    expect(screen.getByText('Minutes: "≥ 10"')).toBeInTheDocument();
  });

  it("filters a date range from a preset", async () => {
    const { onFilterChange } = setup();
    await openHeaderMenu("When");
    await userEvent.click(await screen.findByRole("menuitem", { name: "Filter" }));
    await userEvent.click(await screen.findByRole("button", { name: "Today" }));
    const [{ key, value }] = last(onFilterChange).filter;
    expect(key).toBe("when");
    const [start, end] = (value as string[]).map(v => new Date(v));
    expect(start.getHours()).toBe(0);
    expect(end.getHours()).toBe(23);
    expect(end.getDate()).toBe(start.getDate());
  });

  it("needs both ends of a custom date range before it applies", async () => {
    setup();
    await openHeaderMenu("When");
    await userEvent.click(await screen.findByRole("menuitem", { name: "Filter" }));
    expect(await screen.findByRole("button", { name: "Apply" })).toBeDisabled();
  });

  it("adds a filter from the bar: pick a column, then its panel", async () => {
    const { onFilterChange } = setup();
    await userEvent.click(screen.getByRole("button", { name: "Filter" }));
    // A hidden column is still offered as a filter.
    expect(await screen.findByRole("menuitem", { name: "Id" })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("menuitem", { name: "Id" }));
    await userEvent.type(await screen.findByRole("textbox", { name: "Id" }), "7");
    await userEvent.click(screen.getByRole("button", { name: "Apply" }));
    expect(last(onFilterChange).filter).toEqual([{ key: "id", value: "7" }]);
    expect(screen.getByText('Id: "7"')).toBeInTheDocument();
  });

  it("shows no chip bar unless asked", () => {
    setup({ showSelectedFilters: false });
    expect(screen.queryByTestId("data-table-filters")).not.toBeInTheDocument();
  });

  it("explains a header with a tooltip button named by the explanation", () => {
    setup();
    expect(screen.getByRole("button", { name: "Practice time" })).toBeInTheDocument();
  });

  it("draws a load-more row only when there is a handler, and blocks it while loading", async () => {
    const onLoadMore = vi.fn();
    const { rerender } = setup();
    expect(screen.queryByRole("button", { name: "Load More" })).not.toBeInTheDocument();
    rerender(
      <DataTable<Row> caption="People" columns={columns} data={rows} onLoadMore={onLoadMore} />,
    );
    await userEvent.click(screen.getByRole("button", { name: "Load More" }));
    expect(onLoadMore).toHaveBeenCalledTimes(1);
    rerender(
      <DataTable<Row>
        caption="People"
        columns={columns}
        data={rows}
        onLoadMore={onLoadMore}
        isLoading
        loadMoreLabel="More calls"
      />,
    );
    expect(screen.getByRole("button", { name: "More calls" })).toBeDisabled();
    expect(screen.getByRole("status")).toHaveTextContent("Loading");
  });

  it("gives the caller the scrolling container through the ref", () => {
    const ref = createRef<HTMLDivElement>();
    render(<DataTable<Row> ref={ref} caption="People" columns={columns} data={rows} />);
    expect(ref.current).toBeInstanceOf(HTMLDivElement);
    expect(ref.current).toContainElement(screen.getByRole("table"));
    expect(ref.current?.className).toContain("overflow-auto");
  });

  it("keys rows by the caller's key when given", () => {
    setup({ rowKey: row => `row-${row.id}` });
    expect(screen.getAllByRole("row")).toHaveLength(3);
  });
});
