import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import axe from "axe-core";
import { useState } from "react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import {
  Accordion,
  Banner,
  Button,
  Dialog,
  EmptyState,
  InlineMessage,
  LoadingRegion,
  Pagination,
  Sidebar,
  FullScreenOverlay,
  SidePanel,
  Skeleton,
  Table,
  ToastProvider,
  useToast,
} from "../index";

beforeAll(() => {
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as never;
  Element.prototype.hasPointerCapture ??= () => false;
  Element.prototype.scrollIntoView ??= () => {};
});

const violations = async (el: Element) => {
  const r = await axe.run(el, {
    rules: { "color-contrast": { enabled: false }, region: { enabled: false } },
  });
  return r.violations.map(v => `${v.id}: ${v.help}`);
};

describe("Dialog and SidePanel", () => {
  it("opens with a titled, labelled dialog and closes on Escape", async () => {
    const onOpenChange = vi.fn();
    render(
      <Dialog
        open
        onOpenChange={onOpenChange}
        title="Delete bot?"
        description="This cannot be undone."
        footer={<Button>Delete</Button>}
      >
        Body
      </Dialog>,
    );
    const d = screen.getByRole("dialog", { name: "Delete bot?" });
    expect(d).toHaveAccessibleDescription("This cannot be undone.");
    expect(await violations(document.body)).toEqual([]);
    fireEvent.keyDown(d, { key: "Escape" });
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });
  it("side panel is a dialog too and has a close button", () => {
    render(
      <SidePanel open onOpenChange={() => {}} title="Edit">
        x
      </SidePanel>,
    );
    expect(screen.getByRole("dialog", { name: "Edit" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Close" })).toBeInTheDocument();
  });
});

describe("Overlay close label", () => {
  it("can be named in another language and defaults to Close", () => {
    const { rerender } = render(
      <Dialog open onOpenChange={() => {}} title="T" closeLabel="बंद करा">
        x
      </Dialog>,
    );
    expect(screen.getByRole("button", { name: "बंद करा" })).toBeInTheDocument();
    rerender(
      <Dialog open onOpenChange={() => {}} title="T">
        x
      </Dialog>,
    );
    expect(screen.getByRole("button", { name: "Close" })).toBeInTheDocument();
  });
});

describe("Feedback", () => {
  it("announces errors with role alert and info with status", () => {
    render(
      <>
        <InlineMessage tone="danger">Bad</InlineMessage>
        <InlineMessage>Fine</InlineMessage>
        <Banner tone="warning">Heads up</Banner>
      </>,
    );
    expect(screen.getAllByRole("alert").map(e => e.textContent)).toEqual(["Bad"]);
    expect(screen.getAllByRole("status").length).toBe(2);
  });
  it("toast shows a message from useToast", async () => {
    const Trigger = () => {
      const toast = useToast();
      return <button onClick={() => toast("Saved")}>go</button>;
    };
    render(
      <ToastProvider>
        <Trigger />
      </ToastProvider>,
    );
    await act(async () => {
      fireEvent.click(screen.getByText("go"));
    });
    await waitFor(() => expect(screen.getByText("Saved")).toBeInTheDocument());
  });
  it("useToast outside a provider fails loudly", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const Bad = () => {
      useToast();
      return null;
    };
    expect(() => render(<Bad />)).toThrow(/ToastProvider/);
  });
});

describe("Loading", () => {
  it("hides skeleton from assistive tech and announces loading once", () => {
    const { rerender } = render(
      <LoadingRegion loading skeleton={<Skeleton lines={3} />}>
        done
      </LoadingRegion>,
    );
    expect(screen.getByText("Loading")).toBeInTheDocument();
    rerender(
      <LoadingRegion loading={false} skeleton={<Skeleton />}>
        done
      </LoadingRegion>,
    );
    expect(screen.getByText("done")).toBeInTheDocument();
  });
  it("empty state has a heading and an action", async () => {
    const { container } = render(
      <EmptyState title="No bots yet" description="Create one." action={<Button>Create</Button>} />,
    );
    expect(screen.getByRole("heading", { name: "No bots yet" })).toBeInTheDocument();
    expect(await violations(container)).toEqual([]);
  });
});

describe("Table", () => {
  const rows = [
    { id: "1", name: "Asha" },
    { id: "2", name: "Ravi" },
  ];
  const cols = [{ key: "n", header: "Name", render: (r: { name: string }) => r.name }];
  it("has a caption, column headers and keyboard-operable rows", async () => {
    const fn = vi.fn();
    const { container } = render(
      <Table caption="People" columns={cols} rows={rows} rowKey={r => r.id} onRowClick={fn} />,
    );
    expect(screen.getByRole("table", { name: "People" })).toBeInTheDocument();
    expect(screen.getByRole("columnheader", { name: "Name" })).toBeInTheDocument();
    fireEvent.keyDown(screen.getByText("Ravi").closest("tr")!, { key: "Enter" });
    expect(fn).toHaveBeenCalledWith(rows[1]);
    expect(await violations(container)).toEqual([]);
  });
  it("shows the empty slot when there are no rows", () => {
    render(
      <Table
        caption="People"
        columns={cols}
        rows={[]}
        rowKey={r => String((r as { id: string }).id)}
        empty={<p>Nobody</p>}
      />,
    );
    expect(screen.getByText("Nobody")).toBeInTheDocument();
  });
});

describe("Accordion and Pagination", () => {
  it("accordion expands a section", () => {
    render(<Accordion items={[{ value: "a", title: "Q1", content: "A1" }]} />);
    const t = screen.getByRole("button", { name: "Q1" });
    expect(t).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(t);
    expect(t).toHaveAttribute("aria-expanded", "true");
  });
  it("pagination disables at the ends", () => {
    const fn = vi.fn();
    render(<Pagination page={1} pageCount={3} onPageChange={fn} />);
    expect(screen.getByRole("button", { name: "Previous page" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Next page" }));
    expect(fn).toHaveBeenCalledWith(2);
  });
});

describe("Sidebar", () => {
  const sections = [
    {
      items: [
        { id: "home", label: "Home", href: "/" },
        { id: "bots", label: "Bots", href: "/bots" },
      ],
    },
  ];
  it("marks the current page and reports navigation", async () => {
    const fn = vi.fn();
    const { container } = render(<Sidebar sections={sections} activeId="home" onNavigate={fn} />);
    expect(screen.getAllByRole("link", { name: "Home" })[0]).toHaveAttribute(
      "aria-current",
      "page",
    );
    fireEvent.click(screen.getAllByRole("link", { name: "Bots" })[0]);
    expect(fn).toHaveBeenCalledWith(sections[0].items[1]);
    expect(await violations(container)).toEqual([]);
  });
  it("opens a drawer on phones", () => {
    const Wrap = () => {
      const [a] = useState("home");
      return <Sidebar sections={sections} activeId={a} />;
    };
    render(<Wrap />);
    fireEvent.click(screen.getByRole("button", { name: "Open menu" }));
    expect(screen.getByRole("dialog", { name: "Menu" })).toBeInTheDocument();
  });
});

describe("FullScreenOverlay", () => {
  it("fills the screen with only its content, named for screen readers, and Escape closes it", async () => {
    const onOpenChange = vi.fn();
    render(
      <FullScreenOverlay open onOpenChange={onOpenChange} title="Breathing exercise">
        <button type="button">Pause</button>
      </FullScreenOverlay>,
    );
    const dialog = screen.getByRole("dialog", { name: "Breathing exercise" });
    expect(dialog).toHaveClass("fixed", "inset-0");
    expect(screen.getByRole("button", { name: "Pause" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Close" })).toBeNull();
    await userEvent.keyboard("{Escape}");
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });
  it("renders nothing while closed", () => {
    render(
      <FullScreenOverlay open={false} onOpenChange={() => {}} title="Hidden">
        <p>Inside</p>
      </FullScreenOverlay>,
    );
    expect(screen.queryByText("Inside")).toBeNull();
  });
});
