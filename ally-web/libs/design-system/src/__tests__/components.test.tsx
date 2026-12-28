import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import axe from "axe-core";
import { describe, expect, it, vi } from "vitest";

import {
  Avatar,
  Button,
  Card,
  Checkbox,
  Field,
  initialsOf,
  Input,
  RadioGroup,
  Select,
  Switch,
  Tabs,
  Tag,
  Textarea,
  Tooltip,
  TooltipProvider,
} from "../index";

// jsdom lacks these; Radix reads them.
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

describe("Button", () => {
  it("fires onClick, and not when loading or disabled", () => {
    const fn = vi.fn();
    const { rerender } = render(<Button onClick={fn}>Save</Button>);
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(fn).toHaveBeenCalledTimes(1);
    rerender(
      <Button onClick={fn} loading>
        Save
      </Button>,
    );
    const b = screen.getByRole("button", { name: "Save" });
    expect(b).toBeDisabled();
    expect(b).toHaveAttribute("aria-busy", "true");
    fireEvent.click(b);
    expect(fn).toHaveBeenCalledTimes(1);
  });
  it("refuses an icon-only button with no accessible name", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect(() => render(<Button iconOnly icon={<i />} />)).toThrow(/aria-label/);
  });
  it("is not a submit button unless asked", () => {
    render(<Button>Go</Button>);
    expect(screen.getByRole("button")).toHaveAttribute("type", "button");
  });
  it("has no a11y violations in every variant", async () => {
    const { container } = render(
      <>
        {(["primary", "secondary", "ghost", "danger", "link"] as const).map(v => (
          <Button key={v} variant={v}>
            {v}
          </Button>
        ))}
      </>,
    );
    expect(await violations(container)).toEqual([]);
  });
});

describe("Field", () => {
  it("wires label, hint and error to the control", () => {
    const { rerender } = render(
      <Field label="Email" hint="Work address">
        <Input />
      </Field>,
    );
    const input = screen.getByLabelText("Email");
    expect(input).toHaveAccessibleDescription("Work address");
    expect(input).not.toHaveAttribute("aria-invalid");
    rerender(
      <Field label="Email" hint="Work address" error="Not an email">
        <Input />
      </Field>,
    );
    expect(screen.getByLabelText("Email")).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByLabelText("Email")).toHaveAccessibleDescription("Not an email");
    expect(screen.getByRole("alert")).toHaveTextContent("Not an email");
  });
  it("works for a textarea and is accessible", async () => {
    const { container } = render(
      <Field label="Notes" required>
        <Textarea />
      </Field>,
    );
    expect(screen.getByLabelText(/Notes/)).toBeRequired();
    expect(await violations(container)).toEqual([]);
  });
});

describe("Choice controls", () => {
  it("checkbox reports a boolean", () => {
    const fn = vi.fn();
    render(<Checkbox label="Agree" onCheckedChange={fn} />);
    fireEvent.click(screen.getByRole("checkbox", { name: "Agree" }));
    expect(fn).toHaveBeenCalledWith(true);
  });
  it("radio group selects and is accessible in card display", async () => {
    const fn = vi.fn();
    const { container } = render(
      <RadioGroup
        label="Plan"
        display="cards"
        onValueChange={fn}
        options={[
          { value: "a", label: "A", description: "first" },
          { value: "b", label: "B" },
        ]}
      />,
    );
    fireEvent.click(screen.getByRole("radio", { name: /B/ }));
    expect(fn).toHaveBeenCalledWith("b");
    expect(await violations(container)).toEqual([]);
  });
  it("switch toggles", () => {
    const fn = vi.fn();
    render(<Switch label="Notify" onCheckedChange={fn} />);
    fireEvent.click(screen.getByRole("switch", { name: "Notify" }));
    expect(fn).toHaveBeenCalledWith(true);
  });
  it("switch can keep its label for screen readers only", () => {
    render(<Switch label="Notify" hideLabel />);
    expect(screen.getByRole("switch", { name: "Notify" })).toBeInTheDocument();
    expect(screen.getByText("Notify")).toHaveClass("sr-only");
  });
});

describe("Tabs", () => {
  it("shows the active panel and switches on keyboard arrows", async () => {
    render(
      <Tabs
        label="Sections"
        items={[
          { value: "a", label: "One", content: "panel-a" },
          { value: "b", label: "Two", content: "panel-b" },
        ]}
      />,
    );
    expect(screen.getByText("panel-a")).toBeVisible();
    const one = screen.getByRole("tab", { name: "One" });
    one.focus();
    fireEvent.keyDown(one, { key: "ArrowRight" });
    await waitFor(() => expect(screen.getByRole("tab", { name: "Two" })).toHaveFocus());
  });
});

describe("Select", () => {
  it("renders an accessible trigger with the placeholder", async () => {
    const { container } = render(
      <Select aria-label="Role" placeholder="Pick one" options={[{ value: "a", label: "A" }]} />,
    );
    expect(screen.getByRole("combobox", { name: "Role" })).toHaveTextContent("Pick one");
    expect(await violations(container)).toEqual([]);
  });
});

describe("Tooltip, Tag, Avatar, Card", () => {
  it("tooltip trigger stays accessible", async () => {
    const { container } = render(
      <TooltipProvider>
        <Tooltip label="Delete">
          <Button variant="ghost" iconOnly aria-label="Delete" icon={<i />} />
        </Tooltip>
      </TooltipProvider>,
    );
    expect(await violations(container)).toEqual([]);
  });
  it("tag renders its text", () => {
    render(<Tag tone="success">Live</Tag>);
    expect(screen.getByText("Live")).toBeInTheDocument();
  });
  it("avatar derives initials for Latin and Devanagari names and announces the full name", () => {
    expect(initialsOf("Asha Rao")).toBe("AR");
    expect(initialsOf("  priya  ")).toBe("P");
    expect(initialsOf("आशा राव")).toBe("आर");
    expect(initialsOf("")).toBe("?");
    render(<Avatar name="Asha Rao" />);
    expect(screen.getByRole("img", { name: "Asha Rao" })).toBeInTheDocument();
  });
  it("interactive card is keyboard operable", () => {
    const fn = vi.fn();
    render(
      <Card interactive onClick={fn}>
        Open
      </Card>,
    );
    fireEvent.keyDown(screen.getByRole("button", { name: "Open" }), { key: "Enter" });
    expect(fn).toHaveBeenCalled();
  });
});

describe("no styling escape hatch", () => {
  it("components do not apply a className or style passed by a screen", () => {
    // @ts-expect-error className is not part of the public API
    render(
      <Card className="bg-red-500" style={{ color: "red" }}>
        x
      </Card>,
    );
    const el = screen.getByText("x");
    expect(el.className).not.toContain("bg-red-500");
    expect(el.getAttribute("style")).toBeNull();
  });
});
