import { useState } from "react";

import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import {
  Link,
  SidePanel,
  Swatch,
  TableBody,
  TableCell,
  TableFrame,
  TableHead,
  TableHeader,
  TableRow,
} from "../index";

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
  it.each(["sm", "md", "lg"] as const)(
    "keeps a %s side panel's limit at every width",
    async size => {
      const { SidePanel } = await import("../index");
      render(<SidePanel open onOpenChange={() => undefined} title="Panel" size={size} />);
      // A second, responsive max-width would win over the size on a desktop.
      expect(screen.getByRole("dialog").className.match(/\S*max-w-\S+/g)).toHaveLength(1);
    },
  );
});

describe("MultiCombobox", () => {
  it("picks several options, shows them as chips and removes one", async () => {
    const { MultiCombobox } = await import("../index");
    const user = userEvent.setup();
    function Harness() {
      const [values, setValues] = useState<string[]>([]);
      return (
        <MultiCombobox
          aria-label="Skills"
          options={[
            { value: "a", label: "Listening" },
            { value: "b", label: "Empathy" },
            { value: "c", label: "Boundaries" },
          ]}
          values={values}
          onValuesChange={setValues}
          removeLabel="Remove skill"
        />
      );
    }
    render(<Harness />);
    const input = screen.getByRole("combobox", { name: "Skills" });
    await user.click(input);
    await user.click(screen.getByRole("option", { name: "Listening" }));
    await user.click(screen.getByRole("option", { name: "Empathy" }));
    expect(screen.getByRole("button", { name: "Remove skill Listening" })).toBeInTheDocument();
    expect(screen.getByRole("option", { name: "Empathy", selected: true })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Remove skill Listening" }));
    expect(screen.queryByRole("button", { name: "Remove skill Listening" })).toBeNull();
    await user.type(input, "bound");
    expect(screen.getAllByRole("option")).toHaveLength(1);
  });
});

describe("Button fullWidth", () => {
  it("stretches to its container", async () => {
    const { Button } = await import("../index");
    render(<Button fullWidth>Save</Button>);
    expect(screen.getByRole("button", { name: "Save" }).className).toContain("w-full");
  });
});

describe("Tooltip rich label", () => {
  it("shows markup, not only text, on focus", async () => {
    const { Tooltip, TooltipProvider } = await import("../index");
    render(
      <TooltipProvider>
        <Tooltip
          label={
            <ul>
              <li>First point</li>
              <li>Second point</li>
            </ul>
          }
        >
          <button type="button">Info</button>
        </Tooltip>
      </TooltipProvider>,
    );
    screen.getByRole("button", { name: "Info" }).focus();
    expect((await screen.findAllByText("First point")).length).toBeGreaterThan(0);
    expect(screen.getAllByText("Second point").length).toBeGreaterThan(0);
  });
});

describe("Popover", () => {
  it("opens on click, shows its content and reports the change", async () => {
    const { Popover } = await import("../index");
    const onOpenChange = vi.fn();
    render(
      <Popover trigger={<button type="button">Filter</button>} onOpenChange={onOpenChange}>
        <p>Filter options</p>
      </Popover>,
    );
    expect(screen.queryByText("Filter options")).toBeNull();
    await userEvent.setup().click(screen.getByRole("button", { name: "Filter" }));
    expect(await screen.findByText("Filter options")).toBeTruthy();
    expect(onOpenChange).toHaveBeenCalledWith(true);
  });

  it("can be controlled", async () => {
    const { Popover } = await import("../index");
    render(
      <Popover open trigger={<button type="button">Filter</button>}>
        <p>Already open</p>
      </Popover>,
    );
    expect(await screen.findByText("Already open")).toBeTruthy();
  });
});

describe("Link", () => {
  it("is a real anchor that keeps its href and click handler", async () => {
    const onClick = vi.fn((e: React.MouseEvent) => e.preventDefault());
    render(
      <Link href="/somewhere" onClick={onClick}>
        Go
      </Link>,
    );
    const a = screen.getByRole("link", { name: "Go" });
    expect(a).toHaveAttribute("href", "/somewhere");
    expect(a).not.toHaveAttribute("rel");
    await userEvent.click(a);
    expect(onClick).toHaveBeenCalledTimes(1);
  });
  it("opens a new tab safely and says so", () => {
    render(
      <Link href="https://example.com" target="_blank" newTabLabel="opens in a new tab">
        Docs
      </Link>,
    );
    const a = screen.getByRole("link", { name: "Docs (opens in a new tab)" });
    expect(a).toHaveAttribute("rel", "noopener noreferrer");
  });
});

describe("TableRow dimmed", () => {
  it("shows an inactive row at reduced emphasis", () => {
    render(
      <TableFrame aria-label="Docs">
        <TableBody>
          <TableRow dimmed>
            <TableCell>Archived doc</TableCell>
          </TableRow>
          <TableRow>
            <TableCell>Live doc</TableCell>
          </TableRow>
        </TableBody>
      </TableFrame>,
    );
    expect(screen.getByText("Archived doc").closest("tr")).toHaveClass("opacity-60");
    expect(screen.getByText("Live doc").closest("tr")).not.toHaveClass("opacity-60");
  });
});

describe("Table pinned columns and changed cells", () => {
  it("pins the first columns and marks a changed cell", () => {
    render(
      <TableFrame aria-label="Grid" wide stickyHeader>
        <TableHead>
          <TableRow header>
            <TableHeader pin="first">Section</TableHeader>
            <TableHeader pin="second">Key</TableHeader>
            <TableHeader>Hindi</TableHeader>
          </TableRow>
        </TableHead>
        <TableBody>
          <TableRow>
            <TableCell pin="first">home</TableCell>
            <TableCell pin="second">home.title</TableCell>
            <TableCell changed>नमस्ते</TableCell>
          </TableRow>
        </TableBody>
      </TableFrame>,
    );
    expect(screen.getByText("Section").closest("th")).toHaveClass("sticky");
    expect(screen.getByText("home.title").closest("td")).toHaveClass("md:sticky");
    expect(screen.getByText("नमस्ते").closest("td")).toHaveClass("bg-ds-warning-bg");
    expect(screen.getByText("Hindi").closest("th")).not.toHaveClass("sticky");
  });
});

describe("Table row cursor, mouse-only rows and fill columns", () => {
  it("marks the cursor row, keeps a mouse-only row out of the tab order, and fills a column", async () => {
    const onClick = vi.fn();
    render(
      <TableFrame aria-label="Findings" pageScroll stickyHeader>
        <TableHead>
          <TableRow header>
            <TableHeader width="fill">Title</TableHeader>
          </TableRow>
        </TableHead>
        <TableBody>
          <TableRow current mouseOnly onClick={onClick}>
            <TableCell width="fill">A bug</TableCell>
          </TableRow>
        </TableBody>
      </TableFrame>,
    );
    const row = screen.getByText("A bug").closest("tr")!;
    expect(row).toHaveClass("outline-ds-accent");
    expect(row).not.toHaveAttribute("tabindex");
    expect(screen.getByText("A bug").closest("td")).toHaveClass("max-w-0");
    expect(screen.getByText("Title").closest("th")).not.toHaveClass("max-w-0");
    row.click();
    expect(onClick).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("table").parentElement).not.toHaveClass("overflow-auto");
  });
});

describe("SidePanel side", () => {
  it("opens on the right by default and on the left when asked", () => {
    const { rerender } = render(<SidePanel open onOpenChange={() => undefined} title="Panel" />);
    expect(screen.getByRole("dialog")).toHaveClass("right-0");
    rerender(<SidePanel open onOpenChange={() => undefined} title="Panel" side="left" />);
    expect(screen.getByRole("dialog")).toHaveClass("left-0");
  });
});

describe("Swatch", () => {
  it("is a named toggle that shows its colour and reports clicks", async () => {
    const onClick = vi.fn();
    render(<Swatch color="#ff0000" aria-label="Red" selected onClick={onClick} />);
    const swatch = screen.getByRole("button", { name: "Red" });
    expect(swatch).toHaveAttribute("aria-pressed", "true");
    expect(swatch).toHaveStyle({ background: "#ff0000" });
    await userEvent.click(swatch);
    expect(onClick).toHaveBeenCalledTimes(1);
  });
  it("does not report clicks while disabled", async () => {
    const onClick = vi.fn();
    render(<Swatch color="#00f" aria-label="Blue" disabled onClick={onClick} />);
    await userEvent.click(screen.getByRole("button", { name: "Blue" }));
    expect(onClick).not.toHaveBeenCalled();
  });
});
