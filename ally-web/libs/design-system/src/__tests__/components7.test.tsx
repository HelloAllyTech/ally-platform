import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { TableBody, TableCell, TableFrame, TableHead, TableHeader, TableRow } from "../index";

describe("composable table", () => {
  it("renders a named table with sortable header and clickable row", () => {
    const onSort = vi.fn();
    const onRow = vi.fn();
    render(
      <TableFrame aria-label="People">
        <TableHead>
          <TableRow header>
            <TableHeader sort="asc" onSort={onSort}>
              Name
            </TableHeader>
            <TableHeader align="right">Age</TableHeader>
          </TableRow>
        </TableHead>
        <TableBody>
          <TableRow onClick={onRow} selected>
            <TableCell>Ada</TableCell>
            <TableCell align="right">36</TableCell>
          </TableRow>
        </TableBody>
      </TableFrame>,
    );
    expect(screen.getByRole("table", { name: "People" })).toBeTruthy();
    expect(screen.getByRole("columnheader", { name: /Name/ }).getAttribute("aria-sort")).toBe(
      "ascending",
    );
    fireEvent.click(screen.getByRole("button", { name: /Name/ }));
    expect(onSort).toHaveBeenCalledTimes(1);
    const row = screen.getByText("Ada").closest("tr") as HTMLElement;
    fireEvent.click(row);
    expect(onRow).toHaveBeenCalledTimes(1);
    fireEvent.keyDown(row, { key: "Enter" });
    expect(onRow).toHaveBeenCalledTimes(2);
    expect(row.getAttribute("aria-selected")).toBe("true");
  });

  it("drops className and style", () => {
    render(
      <TableFrame aria-label="T">
        <TableBody>
          <TableRow {...({ className: "x", style: { color: "red" } } as object)}>
            <TableCell>c</TableCell>
          </TableRow>
        </TableBody>
      </TableFrame>,
    );
    const tr = screen.getByText("c").closest("tr") as HTMLElement;
    expect(tr.className).not.toContain("x ");
    expect(tr.getAttribute("style")).toBeNull();
  });
});

describe("Spinner", () => {
  it("announces its label as a status", async () => {
    const { Spinner } = await import("../index");
    render(<Spinner label="Saving" />);
    expect(screen.getByRole("status").textContent).toBe("Saving");
  });
});

describe("overlay sizes", () => {
  it("sizes a dialog", async () => {
    const { Dialog } = await import("../index");
    render(<Dialog open onOpenChange={() => undefined} title="Small dialog" size="sm" />);
    expect(screen.getByRole("dialog", { name: "Small dialog" }).className).toContain("max-w-sm");
  });
  it("sizes a side panel", async () => {
    const { SidePanel } = await import("../index");
    render(<SidePanel open onOpenChange={() => undefined} title="Wide panel" size="lg" />);
    expect(screen.getByRole("dialog", { name: "Wide panel" }).className).toContain("max-w-4xl");
  });
});
