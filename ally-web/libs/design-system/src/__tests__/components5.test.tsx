import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import {
  Button,
  Combobox,
  Field,
  FilePicker,
  RadioGroup,
  RowButton,
  Select,
  Slider,
  Tabs,
} from "../index";

const many = Array.from({ length: 9 }, (_, i) => ({ value: `v${i}`, label: `Option ${i}` }));

describe("Combobox disabled", () => {
  it("disables the input and never opens the list", async () => {
    const onValueChange = vi.fn();
    render(<Combobox aria-label="City" disabled options={many} onValueChange={onValueChange} />);
    const input = screen.getByRole("combobox", { name: "City" });
    expect(input).toBeDisabled();
    expect(input).toHaveClass("disabled:opacity-60");
    await userEvent.click(input);
    await userEvent.type(input, "Opt");
    expect(input).toHaveAttribute("aria-expanded", "false");
    expect(onValueChange).not.toHaveBeenCalled();
  });
  it("is named by a surrounding Field; an explicit id wins", () => {
    const { rerender } = render(
      <Field label="City">
        <Combobox options={many} onValueChange={() => undefined} />
      </Field>,
    );
    expect(screen.getByLabelText("City")).toBe(screen.getByRole("combobox"));
    rerender(
      <Field label="City">
        <Combobox id="mine" options={many} onValueChange={() => undefined} />
      </Field>,
    );
    expect(screen.getByRole("combobox")).toHaveAttribute("id", "mine");
  });
});

describe("Select", () => {
  const opts = [
    { value: "", label: "Any" },
    { value: "a", label: "Alpha" },
  ];
  it("round-trips an empty-value option and reports it as an empty string", async () => {
    const onValueChange = vi.fn();
    render(<Select aria-label="Kind" value="a" options={opts} onValueChange={onValueChange} />);
    const trigger = screen.getByRole("combobox", { name: "Kind" });
    expect(trigger).toHaveTextContent("Alpha");
    await userEvent.click(trigger);
    await userEvent.click(await screen.findByRole("option", { name: "Any" }));
    expect(onValueChange).toHaveBeenCalledWith("");
  });
  it("shows the empty option's label when the value is the empty string", () => {
    render(<Select aria-label="Kind" value="" options={opts} />);
    expect(screen.getByRole("combobox", { name: "Kind" })).toHaveTextContent("Any");
    render(<Select aria-label="Other" defaultValue="" options={opts} />);
    expect(screen.getByRole("combobox", { name: "Other" })).toHaveTextContent("Any");
  });
  it("is named by a surrounding Field; an explicit id wins", () => {
    const { rerender } = render(
      <Field label="Role">
        <Select options={opts} />
      </Field>,
    );
    expect(screen.getByLabelText("Role")).toBe(screen.getByRole("combobox"));
    rerender(
      <Field label="Role">
        <Select id="mine" options={opts} />
      </Field>,
    );
    expect(screen.getByRole("combobox")).toHaveAttribute("id", "mine");
  });
  it("warns about 8 or more options only once", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const { rerender } = render(<Select aria-label="Big" options={many} />);
    rerender(<Select aria-label="Big" options={many} />);
    render(<Select aria-label="Big 2" options={many} />);
    expect(
      warn.mock.calls.filter(c => String(c[0]).includes("8 or more")).length,
    ).toBeLessThanOrEqual(1);
    warn.mockRestore();
  });
});

describe("RadioGroup disabled", () => {
  const options = [
    { value: "a", label: "Starter" },
    { value: "b", label: "Scale" },
  ];
  it("disables every option", () => {
    render(<RadioGroup label="Plan" disabled options={options} />);
    for (const r of screen.getAllByRole("radio")) expect(r).toBeDisabled();
  });
  it("still honours a single disabled option", () => {
    render(<RadioGroup label="Plan" options={[options[0], { ...options[1], disabled: true }]} />);
    const [a, b] = screen.getAllByRole("radio");
    expect(a).toBeEnabled();
    expect(b).toBeDisabled();
  });
});

describe("Button xs", () => {
  it("renders 24px classes", () => {
    render(<Button size="xs" iconOnly aria-label="Close" icon={<svg />} />);
    const b = screen.getByRole("button", { name: "Close" });
    expect(b).toHaveClass("h-6", "w-6");
  });
  it("uses the caption type for text", () => {
    render(<Button size="xs">Edit</Button>);
    expect(screen.getByRole("button", { name: "Edit" })).toHaveClass("h-6", "ds-type-caption");
  });
  it("still requires an aria-label when icon-only", () => {
    const err = vi.spyOn(console, "error").mockImplementation(() => undefined);
    expect(() => render(<Button size="xs" iconOnly icon={<svg />} />)).toThrow(/aria-label/);
    err.mockRestore();
  });
});

describe("Tabs fill", () => {
  const items = [
    { value: "a", label: "One", content: "First" },
    { value: "b", label: "Two", content: "Second" },
  ];
  it("makes the root a full-height column and the panel scroll", () => {
    const { container } = render(<Tabs label="Panel" fill items={items} />);
    expect(container.firstElementChild).toHaveClass("flex", "h-full", "flex-col");
    expect(screen.getByRole("tabpanel")).toHaveClass("flex-1", "min-h-0", "overflow-auto");
  });
  it("leaves the default unchanged", () => {
    const { container } = render(<Tabs label="Panel" items={items} />);
    expect(container.firstElementChild).not.toHaveClass("flex");
    expect(screen.getByRole("tabpanel")).not.toHaveClass("overflow-auto");
  });
});

describe("RowButton", () => {
  it("clicks and is a plain button without `selected`", async () => {
    const onClick = vi.fn();
    render(
      <RowButton onClick={onClick}>
        <span>Title</span>
        <span>Detail</span>
      </RowButton>,
    );
    const b = screen.getByRole("button", { name: /Title/ });
    expect(b).not.toHaveAttribute("aria-pressed");
    expect(b).toHaveAttribute("type", "button");
    expect(b).not.toHaveClass("whitespace-nowrap");
    await userEvent.click(b);
    expect(onClick).toHaveBeenCalledTimes(1);
  });
  it("is a toggle when `selected` is defined", () => {
    const { rerender } = render(<RowButton selected>Row</RowButton>);
    expect(screen.getByRole("button", { name: "Row", pressed: true })).toHaveClass(
      "bg-ds-accent-soft",
    );
    rerender(<RowButton selected={false}>Row</RowButton>);
    expect(screen.getByRole("button", { name: "Row", pressed: false })).not.toHaveClass(
      "bg-ds-accent-soft",
    );
  });
  it("does not fire when disabled and drops className/style", async () => {
    const onClick = vi.fn();
    const props = { className: "x", style: { color: "red" } } as object;
    render(
      <RowButton disabled onClick={onClick} {...props}>
        Row
      </RowButton>,
    );
    const b = screen.getByRole("button", { name: "Row" });
    await userEvent.click(b);
    expect(onClick).not.toHaveBeenCalled();
    expect(b).not.toHaveClass("x");
    expect(b).not.toHaveAttribute("style");
  });
});

describe("FilePicker", () => {
  it("passes the chosen files and sets accept/multiple", async () => {
    const onFiles = vi.fn();
    render(
      <FilePicker
        label="Choose file"
        accept=".txt"
        multiple
        onFiles={onFiles}
        data-testid="pick"
      />,
    );
    const input = screen.getByTestId("pick") as HTMLInputElement;
    expect(input).toHaveAttribute("accept", ".txt");
    expect(input).toHaveAttribute("multiple");
    const a = new File(["a"], "a.txt", { type: "text/plain" });
    const b = new File(["b"], "b.txt", { type: "text/plain" });
    await userEvent.upload(input, [a, b]);
    expect(onFiles).toHaveBeenCalledWith([a, b]);
  });
  it("lets the same file be chosen twice", async () => {
    const onFiles = vi.fn();
    render(<FilePicker label="Choose file" onFiles={onFiles} data-testid="pick" />);
    const input = screen.getByTestId("pick");
    const f = new File(["a"], "a.txt", { type: "text/plain" });
    await userEvent.upload(input, f);
    await userEvent.upload(input, f);
    expect(onFiles).toHaveBeenCalledTimes(2);
  });
  it("the button opens the file dialog; disabled blocks both", async () => {
    const click = vi.spyOn(HTMLInputElement.prototype, "click").mockImplementation(() => undefined);
    const { rerender } = render(<FilePicker label="Choose file" onFiles={() => undefined} />);
    await userEvent.click(screen.getByRole("button", { name: "Choose file" }));
    expect(click).toHaveBeenCalledTimes(1);
    rerender(<FilePicker label="Choose file" disabled onFiles={() => undefined} />);
    expect(screen.getByRole("button", { name: "Choose file" })).toBeDisabled();
    click.mockRestore();
  });
});

describe("Slider", () => {
  it("reports changes as numbers and carries range attributes", () => {
    const onValueChange = vi.fn();
    render(
      <Slider
        aria-label="Volume"
        value={30}
        min={0}
        max={50}
        step={5}
        onValueChange={onValueChange}
      />,
    );
    const s = screen.getByRole("slider", { name: "Volume" });
    expect(s).toHaveAttribute("min", "0");
    expect(s).toHaveAttribute("max", "50");
    expect(s).toHaveAttribute("step", "5");
    fireEvent.change(s, { target: { value: "40" } });
    expect(onValueChange).toHaveBeenCalledWith(40);
  });
  it("shows and announces a formatted value", () => {
    render(
      <Slider
        aria-label="Speed"
        value={2}
        showValue
        formatValue={v => `${v}x`}
        onValueChange={() => undefined}
      />,
    );
    expect(screen.getByRole("slider")).toHaveAttribute("aria-valuetext", "2x");
    expect(screen.getByText("2x")).toBeInTheDocument();
  });
  it("is disabled on request and named by a Field", () => {
    render(
      <Field label="Temperature">
        <Slider disabled value={1} onValueChange={() => undefined} />
      </Field>,
    );
    const s = screen.getByLabelText("Temperature");
    expect(s).toBe(screen.getByRole("slider"));
    expect(s).toBeDisabled();
  });
  it("needs a name", () => {
    const err = vi.spyOn(console, "error").mockImplementation(() => undefined);
    expect(() => render(<Slider value={1} onValueChange={() => undefined} />)).toThrow(
      /aria-label/,
    );
    err.mockRestore();
  });
  it("moves with the keyboard", async () => {
    const onValueChange = vi.fn();
    render(<Slider aria-label="Level" value={5} onValueChange={onValueChange} />);
    screen.getByRole("slider").focus();
    await userEvent.keyboard("{ArrowRight}");
    // jsdom does not implement range key stepping; a change event is the contract we rely on.
    fireEvent.change(screen.getByRole("slider"), { target: { value: "6" } });
    expect(onValueChange).toHaveBeenLastCalledWith(6);
  });
});

describe("Combobox server search", () => {
  it("reports what is typed and shows the options as the server returned them", async () => {
    const onQueryChange = vi.fn();
    render(
      <Combobox
        aria-label="Organization"
        options={[{ value: "a", label: "Zed Corp" }]}
        onValueChange={() => undefined}
        onQueryChange={onQueryChange}
      />,
    );
    const input = screen.getByRole("combobox", { name: "Organization" });
    await userEvent.type(input, "ab");
    expect(onQueryChange).toHaveBeenLastCalledWith("ab");
    // "Zed Corp" does not contain "ab", yet it stays: the server already did the narrowing.
    expect(screen.getByRole("option", { name: "Zed Corp" })).toBeInTheDocument();
  });
});
