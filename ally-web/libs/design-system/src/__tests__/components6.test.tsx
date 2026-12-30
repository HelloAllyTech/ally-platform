import { createRef, useState } from "react";

import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import {
  Button,
  Checkbox,
  ColorField,
  Field,
  FileInput,
  FilePicker,
  Input,
  NumberField,
  Scrim,
  TabStrip,
  Textarea,
  type FileInputHandle,
} from "../index";

afterEach(() => vi.restoreAllMocks());

describe("Input and Textarea bare", () => {
  it("drops the border and background but keeps the focus outline", () => {
    render(<Input bare aria-label="Search" />);
    const input = screen.getByRole("textbox", { name: "Search" });
    expect(input).toHaveClass("border-0", "bg-transparent", "px-0");
    expect(input.className).toContain("focus-visible:outline");
    expect(input).not.toHaveAttribute("bare");
  });
  it("forwards ref, role, aria-* and list to the DOM input", () => {
    const ref = createRef<HTMLInputElement>();
    const onKeyDown = vi.fn();
    render(
      <Input
        ref={ref}
        role="combobox"
        aria-expanded={false}
        aria-controls="lb"
        aria-activedescendant="o1"
        list="dl"
        maxLength={5}
        onKeyDown={onKeyDown}
        aria-label="Pick"
      />,
    );
    const el = screen.getByRole("combobox", { name: "Pick" });
    expect(ref.current).toBe(el);
    expect(el).toHaveAttribute("aria-controls", "lb");
    expect(el).toHaveAttribute("aria-activedescendant", "o1");
    expect(el).toHaveAttribute("list", "dl");
    expect(el).toHaveAttribute("maxlength", "5");
    fireEvent.keyDown(el, { key: "ArrowDown" });
    expect(onKeyDown).toHaveBeenCalled();
  });
  it("still reads its id from a Field", () => {
    render(
      <Field label="Title">
        <Input bare />
      </Field>,
    );
    expect(screen.getByLabelText("Title")).toBeInTheDocument();
  });
  it("Textarea bare starts at one row with no minimum height", () => {
    render(<Textarea bare aria-label="Note" />);
    const ta = screen.getByRole("textbox", { name: "Note" });
    expect(ta).toHaveAttribute("rows", "1");
    expect(ta).toHaveClass("min-h-0", "border-0");
  });
  it("Textarea keeps its default look without the new props", () => {
    render(<Textarea aria-label="Note" />);
    const ta = screen.getByRole("textbox", { name: "Note" });
    expect(ta).toHaveAttribute("rows", "4");
    expect(ta).toHaveClass("min-h-24", "resize-y");
  });
  it("autoGrow follows scrollHeight and caps at maxRows", () => {
    let scroll = 40;
    vi.spyOn(HTMLTextAreaElement.prototype, "scrollHeight", "get").mockImplementation(() => scroll);
    const spy = vi
      .spyOn(window, "getComputedStyle")
      .mockReturnValue({ lineHeight: "20px", paddingTop: "0px", paddingBottom: "0px" } as never);
    const ref = createRef<HTMLTextAreaElement>();
    render(<Textarea ref={ref} autoGrow maxRows={3} aria-label="Msg" />);
    const ta = screen.getByLabelText("Msg");
    expect(ref.current).toBe(ta);
    expect(ta).toHaveAttribute("rows", "1");
    expect(ta.style.height).toBe("40px");
    scroll = 50;
    fireEvent.input(ta, { target: { value: "a\nb" } });
    expect(ta.style.height).toBe("50px");
    scroll = 200;
    fireEvent.input(ta, { target: { value: "a\nb\nc\nd\ne\nf" } });
    expect(ta.style.height).toBe("60px");
    expect(ta.style.overflowY).toBe("auto");
    spy.mockRestore();
    vi.restoreAllMocks();
  });
});

describe("Checkbox", () => {
  it("names a label-less checkbox by aria-label", async () => {
    const onCheckedChange = vi.fn();
    render(<Checkbox aria-label="Select row" onCheckedChange={onCheckedChange} />);
    await userEvent.click(screen.getByRole("checkbox", { name: "Select row" }));
    expect(onCheckedChange).toHaveBeenCalledWith(true);
  });
  it("throws with neither a label nor an aria-label", () => {
    const err = vi.spyOn(console, "error").mockImplementation(() => undefined);
    expect(() => render(<Checkbox />)).toThrow(/label/);
    err.mockRestore();
  });
  it("shows the mixed state and checks on click", async () => {
    const onCheckedChange = vi.fn();
    render(<Checkbox label="All" indeterminate onCheckedChange={onCheckedChange} />);
    const box = screen.getByRole("checkbox", { name: "All" });
    expect(box).toHaveAttribute("aria-checked", "mixed");
    await userEvent.click(box);
    expect(onCheckedChange).toHaveBeenCalledWith(true);
  });
  it("accepts checked='indeterminate' too", () => {
    render(<Checkbox label="All" checked="indeterminate" />);
    expect(screen.getByRole("checkbox")).toHaveAttribute("aria-checked", "mixed");
  });
  it("stopPropagation keeps the click from a clickable row; otherwise it bubbles", async () => {
    const row = vi.fn();
    const { rerender } = render(
      <div onClick={row}>
        <Checkbox label="Pick" stopPropagation />
      </div>,
    );
    await userEvent.click(screen.getByRole("checkbox"));
    await userEvent.click(screen.getByText("Pick"));
    expect(row).not.toHaveBeenCalled();
    rerender(
      <div onClick={row}>
        <Checkbox label="Pick" />
      </div>,
    );
    await userEvent.click(screen.getByRole("checkbox"));
    expect(row).toHaveBeenCalledTimes(1);
  });
  it("forwards onClick and onClickCapture", async () => {
    const onClick = vi.fn();
    const onClickCapture = vi.fn();
    render(<Checkbox label="Pick" onClick={onClick} onClickCapture={onClickCapture} />);
    await userEvent.click(screen.getByRole("checkbox"));
    expect(onClick).toHaveBeenCalledTimes(1);
    expect(onClickCapture).toHaveBeenCalledTimes(1);
  });
});

describe("FileInput", () => {
  it("opens the chooser through its handle and reports the files", async () => {
    const ref = createRef<FileInputHandle>();
    const onFiles = vi.fn();
    render(<FileInput ref={ref} data-testid="fi" accept=".png" onFiles={onFiles} />);
    const input = screen.getByTestId("fi") as HTMLInputElement;
    const click = vi.spyOn(input, "click");
    ref.current?.open();
    expect(click).toHaveBeenCalledTimes(1);
    const file = new File(["x"], "a.png", { type: "image/png" });
    await userEvent.upload(input, file);
    expect(onFiles).toHaveBeenCalledWith([file]);
    expect(input.value).toBe("");
  });
  it("does nothing for an empty pick and respects disabled", () => {
    const onFiles = vi.fn();
    render(<FileInput data-testid="fi" disabled aria-label="Attach" onFiles={onFiles} />);
    expect(screen.getByTestId("fi")).toBeDisabled();
    expect(screen.getByTestId("fi")).toHaveAttribute("aria-label", "Attach");
    expect(onFiles).not.toHaveBeenCalled();
  });
  it("FilePicker still works through it", async () => {
    const onFiles = vi.fn();
    render(<FilePicker label="Choose" data-testid="fp" onFiles={onFiles} />);
    const input = screen.getByTestId("fp") as HTMLInputElement;
    const click = vi.spyOn(input, "click");
    await userEvent.click(screen.getByRole("button", { name: "Choose" }));
    expect(click).toHaveBeenCalled();
    const file = new File(["x"], "b.txt");
    await userEvent.upload(input, file);
    expect(onFiles).toHaveBeenCalledWith([file]);
  });
});

describe("ColorField", () => {
  it("reports the picked hex", () => {
    const onValueChange = vi.fn();
    render(
      <ColorField
        aria-label="Brand"
        data-testid="c"
        value="#112233"
        onValueChange={onValueChange}
      />,
    );
    const el = screen.getByLabelText("Brand");
    expect(el).toHaveValue("#112233");
    fireEvent.change(screen.getByTestId("c"), { target: { value: "#ff0000" } });
    expect(onValueChange).toHaveBeenCalledWith("#ff0000");
  });
  it("is named by a Field, can be disabled, and throws with no name", () => {
    const { rerender } = render(
      <Field label="Accent">
        <ColorField value="#000000" disabled onValueChange={() => undefined} />
      </Field>,
    );
    expect(screen.getByLabelText("Accent")).toBeDisabled();
    const err = vi.spyOn(console, "error").mockImplementation(() => undefined);
    expect(() => rerender(<ColorField value="#000000" onValueChange={() => undefined} />)).toThrow(
      /aria-label/,
    );
    err.mockRestore();
  });
});

describe("Scrim", () => {
  it("is a button that dismisses on click and is skipped by Tab by default", async () => {
    const onClick = vi.fn();
    render(<Scrim aria-label="Close menu" onClick={onClick} />);
    const b = screen.getByRole("button", { name: "Close menu" });
    expect(b).toHaveAttribute("tabindex", "-1");
    expect(b).toHaveAttribute("type", "button");
    await userEvent.click(b);
    expect(onClick).toHaveBeenCalledTimes(1);
  });
  it("can be focusable and refuses to render without a name", () => {
    render(<Scrim aria-label="Close" focusable />);
    expect(screen.getByRole("button")).toHaveAttribute("tabindex", "0");
    const err = vi.spyOn(console, "error").mockImplementation(() => undefined);
    expect(() => render(<Scrim aria-label="" />)).toThrow(/aria-label/);
    err.mockRestore();
  });
});

describe("TabStrip", () => {
  const items = [
    { value: "a", label: "Alpha", "aria-controls": "panel-a" },
    { value: "b", label: "Beta", disabled: true },
    { value: "c", label: "Gamma", badge: <span>3</span> },
  ];
  const Host = ({ onChange = () => undefined }: { onChange?: (v: string) => void }) => {
    const [v, setV] = useState("a");
    return (
      <TabStrip
        label="Sections"
        idPrefix="sec"
        items={items}
        value={v}
        onValueChange={n => {
          setV(n);
          onChange(n);
        }}
      />
    );
  };
  it("has tablist and tab roles, ids, aria-selected, aria-controls and one tab stop", () => {
    render(<Host />);
    expect(screen.getByRole("tablist", { name: "Sections" })).toBeInTheDocument();
    const a = screen.getByRole("tab", { name: "Alpha" });
    expect(a).toHaveAttribute("id", "sec-a");
    expect(a).toHaveAttribute("aria-selected", "true");
    expect(a).toHaveAttribute("aria-controls", "panel-a");
    expect(a).toHaveAttribute("tabindex", "0");
    expect(screen.getByRole("tab", { name: "Gamma 3" })).toHaveAttribute("tabindex", "-1");
    expect(screen.getByRole("tab", { name: "Gamma 3" })).toHaveAttribute("aria-selected", "false");
  });
  it("arrow keys move focus and select, skip disabled and wrap", async () => {
    const onChange = vi.fn();
    render(<Host onChange={onChange} />);
    screen.getByRole("tab", { name: "Alpha" }).focus();
    await userEvent.keyboard("{ArrowRight}");
    const c = screen.getByRole("tab", { name: "Gamma 3" });
    expect(c).toHaveFocus();
    expect(c).toHaveAttribute("aria-selected", "true");
    expect(c).toHaveAttribute("tabindex", "0");
    await userEvent.keyboard("{ArrowRight}");
    expect(screen.getByRole("tab", { name: "Alpha" })).toHaveFocus();
    await userEvent.keyboard("{ArrowLeft}");
    expect(c).toHaveFocus();
    await userEvent.keyboard("{Home}");
    expect(screen.getByRole("tab", { name: "Alpha" })).toHaveFocus();
    await userEvent.keyboard("{End}");
    expect(c).toHaveFocus();
    expect(onChange).toHaveBeenLastCalledWith("c");
  });
  it("selects on click, ignores disabled, supports pill and sm", async () => {
    const onChange = vi.fn();
    render(
      <TabStrip
        label="Pills"
        variant="pill"
        size="sm"
        items={items}
        value="a"
        onValueChange={onChange}
      />,
    );
    await userEvent.click(screen.getByRole("tab", { name: "Beta" }));
    expect(onChange).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("tab", { name: "Gamma 3" }));
    expect(onChange).toHaveBeenCalledWith("c");
    expect(screen.getByRole("tab", { name: "Alpha" })).toHaveClass("rounded-ds-full");
  });
});

describe("Button align and wrap", () => {
  it("keeps the default classes when the new props are absent", () => {
    render(<Button>Go</Button>);
    expect(screen.getByRole("button").className).toBe(
      "relative inline-flex items-center justify-center gap-ds-2 overflow-hidden rounded-ds-control [&>svg]:shrink-0 whitespace-nowrap transition-[background-color,transform,opacity] duration-ds-fast ease-ds-standard active:translate-y-px disabled:cursor-not-allowed disabled:opacity-50 disabled:active:translate-y-0 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ds-accent bg-ds-accent text-ds-on-accent hover:bg-ds-accent-hover border border-transparent h-ds-control px-ds-4 ds-type-label",
    );
  });
  it("align start left-aligns the content", () => {
    render(<Button align="start">Go</Button>);
    const b = screen.getByRole("button");
    expect(b).toHaveClass("justify-start");
    expect(b).not.toHaveClass("justify-center");
  });
  it("wrap allows several lines and a growing height", () => {
    render(<Button wrap>A long label</Button>);
    const b = screen.getByRole("button");
    expect(b).toHaveClass("whitespace-normal", "h-auto", "py-ds-2");
    expect(b).not.toHaveClass("whitespace-nowrap");
    expect(b).not.toHaveClass("h-ds-control");
  });
});

describe("NumberField", () => {
  const Host = (p: { start?: number | null; min?: number; max?: number; step?: number }) => {
    const [v, setV] = useState<number | null>(p.start ?? 5);
    return (
      <>
        <NumberField
          aria-label="Seats"
          decrementLabel="Fewer"
          incrementLabel="More"
          value={v}
          onValueChange={setV}
          min={p.min}
          max={p.max}
          step={p.step}
        />
        <output data-testid="out">{String(v)}</output>
      </>
    );
  };
  it("steps with the buttons and the arrow keys", async () => {
    render(<Host />);
    await userEvent.click(screen.getByRole("button", { name: "More" }));
    expect(screen.getByTestId("out")).toHaveTextContent("6");
    await userEvent.click(screen.getByRole("button", { name: "Fewer" }));
    await userEvent.click(screen.getByRole("button", { name: "Fewer" }));
    expect(screen.getByTestId("out")).toHaveTextContent("4");
    const input = screen.getByRole("spinbutton", { name: "Seats" });
    expect(input).toHaveAttribute("inputmode", "decimal");
    input.focus();
    await userEvent.keyboard("{ArrowUp}{ArrowUp}{ArrowDown}");
    expect(screen.getByTestId("out")).toHaveTextContent("5");
  });
  it("avoids float noise and stops at the bounds", async () => {
    render(<Host start={0.1} step={0.1} min={0} max={0.3} />);
    await userEvent.click(screen.getByRole("button", { name: "More" }));
    expect(screen.getByTestId("out")).toHaveTextContent("0.2");
    await userEvent.click(screen.getByRole("button", { name: "More" }));
    expect(screen.getByTestId("out")).toHaveTextContent("0.3");
    expect(screen.getByRole("button", { name: "More" })).toBeDisabled();
  });
  it("parses typed text on blur and clamps it", async () => {
    render(<Host min={1} max={10} />);
    const input = screen.getByRole("spinbutton");
    await userEvent.clear(input);
    await userEvent.type(input, "99");
    expect(screen.getByTestId("out")).toHaveTextContent("5");
    await userEvent.tab();
    expect(screen.getByTestId("out")).toHaveTextContent("10");
    expect(input).toHaveValue("10");
    await userEvent.clear(input);
    await userEvent.type(input, "2,5");
    await userEvent.tab();
    expect(screen.getByTestId("out")).toHaveTextContent("2.5");
  });
  it("empties to null and ignores unparseable text", async () => {
    render(<Host />);
    const input = screen.getByRole("spinbutton");
    await userEvent.clear(input);
    await userEvent.tab();
    expect(screen.getByTestId("out")).toHaveTextContent("null");
    await userEvent.type(input, "abc");
    await userEvent.tab();
    expect(screen.getByTestId("out")).toHaveTextContent("null");
    expect(input).toHaveValue("");
  });
  it("is named by a Field, disables everything, and throws with no name", () => {
    const err = vi.spyOn(console, "error").mockImplementation(() => undefined);
    expect(() =>
      render(
        <NumberField
          value={1}
          onValueChange={() => undefined}
          decrementLabel="-"
          incrementLabel="+"
        />,
      ),
    ).toThrow(/aria-label/);
    err.mockRestore();
    render(
      <Field label="Seats">
        <NumberField
          disabled
          value={1}
          onValueChange={() => undefined}
          decrementLabel="Fewer"
          incrementLabel="More"
        />
      </Field>,
    );
    expect(screen.getByLabelText("Seats")).toBeDisabled();
    expect(screen.getByRole("button", { name: "More" })).toBeDisabled();
  });
});

describe("Textarea counter and mono", () => {
  it("counts characters against maxLength and turns to the danger colour at the limit", () => {
    const { rerender } = render(<Textarea value="abc" maxLength={5} counter onChange={() => {}} />);
    const count = screen.getByText("3 / 5");
    expect(count.className).toContain("text-ds-muted");
    rerender(<Textarea value="abcde" maxLength={5} counter onChange={() => {}} />);
    expect(screen.getByText("5 / 5").className).toContain("text-ds-danger");
  });

  it("shows no count without the counter prop, and can be mono", () => {
    render(<Textarea aria-label="code" value="abc" maxLength={5} mono onChange={() => {}} />);
    expect(screen.queryByText("3 / 5")).toBeNull();
    expect(screen.getByLabelText("code").className).toContain("font-ds-mono");
  });
});
