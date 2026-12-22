import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import axe from "axe-core";
import { describe, expect, it, vi } from "vitest";

import {
  Button,
  Combobox,
  CommandPalette,
  FilterBar,
  Menu,
  PageHeader,
  Progress,
  StatTile,
  Upload,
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

describe("Combobox", () => {
  const options = Array.from({ length: 10 }, (_, i) => ({ value: `v${i}`, label: `Option ${i}` }));
  it("filters, moves with arrows and selects with Enter", () => {
    const fn = vi.fn();
    render(<Combobox aria-label="Pick" options={options} onValueChange={fn} />);
    const box = screen.getByRole("combobox", { name: "Pick" });
    fireEvent.focus(box);
    fireEvent.change(box, { target: { value: "option 7" } });
    expect(screen.getAllByRole("option")).toHaveLength(1);
    fireEvent.keyDown(box, { key: "Enter" });
    expect(fn).toHaveBeenCalledWith("v7");
  });
  it("says when nothing matches and is accessible", async () => {
    const { container } = render(
      <Combobox aria-label="Pick" options={options} onValueChange={() => {}} />,
    );
    const box = screen.getByRole("combobox");
    fireEvent.focus(box);
    fireEvent.change(box, { target: { value: "zzz" } });
    expect(screen.getByText("No matches")).toBeInTheDocument();
    expect(await violations(container)).toEqual([]);
  });
});

describe("CommandPalette", () => {
  it("runs the highlighted command with Enter and closes", () => {
    const run = vi.fn();
    const close = vi.fn();
    render(
      <CommandPalette
        open
        onOpenChange={close}
        items={[
          { id: "a", label: "Go home", onSelect: () => {} },
          { id: "b", label: "Open bots", onSelect: run },
        ]}
      />,
    );
    const box = screen.getByRole("combobox", { name: "Command" });
    fireEvent.change(box, { target: { value: "bots" } });
    fireEvent.keyDown(box, { key: "Enter" });
    expect(run).toHaveBeenCalled();
    expect(close).toHaveBeenCalledWith(false);
  });
});

describe("Menu", () => {
  it("opens and runs an item", async () => {
    const fn = vi.fn();
    render(
      <Menu
        trigger={<Button>Actions</Button>}
        items={[{ id: "d", label: "Delete", onSelect: fn, danger: true }]}
      />,
    );
    const t = screen.getByRole("button", { name: "Actions" });
    fireEvent.pointerDown(t, { button: 0, ctrlKey: false, pointerType: "mouse" });
    fireEvent.keyDown(t, { key: "Enter" });
    fireEvent.click(await screen.findByRole("menuitem", { name: "Delete" }));
    expect(fn).toHaveBeenCalled();
  });
});

describe("Progress, Upload, Dashboard", () => {
  it("progress clamps and exposes its value", () => {
    render(<Progress value={140} label="Upload" />);
    expect(screen.getByRole("progressbar", { name: "Upload" })).toHaveAttribute(
      "aria-valuenow",
      "100",
    );
  });
  it("upload accepts matching files and rejects the rest", () => {
    const onFiles = vi.fn();
    const onReject = vi.fn();
    render(
      <Upload
        label="Choose file"
        accept="image/*,.pdf"
        maxSize={10}
        onFiles={onFiles}
        onReject={onReject}
      />,
    );
    const input = screen.getByLabelText("Choose file") as HTMLInputElement;
    const ok = new File(["x"], "a.pdf", { type: "application/pdf" });
    const big = new File(["x".repeat(20)], "b.png", { type: "image/png" });
    const bad = new File(["x"], "c.txt", { type: "text/plain" });
    fireEvent.change(input, { target: { files: [ok, big, bad] } });
    expect(onFiles).toHaveBeenCalledWith([ok]);
    expect(onReject).toHaveBeenCalledWith(big, "too-large");
    expect(onReject).toHaveBeenCalledWith(bad, "wrong-type");
  });
  it("page header, filter bar and stat tile render accessibly", async () => {
    const { container } = render(
      <>
        <PageHeader title="Bots" description="All bots" actions={<Button>New</Button>} />
        <FilterBar>f</FilterBar>
        <StatTile label="Chats" value="12" delta="+3" tone="good" />
      </>,
    );
    expect(screen.getByRole("heading", { level: 1, name: "Bots" })).toBeInTheDocument();
    await waitFor(async () => expect(await violations(container)).toEqual([]));
  });
});
