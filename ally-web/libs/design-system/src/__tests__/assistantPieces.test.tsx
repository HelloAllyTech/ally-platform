import { act, fireEvent, render, renderHook, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  AssistantLine,
  AUTO_ADVANCE_MS,
  ChoiceInput,
  InlineMessage,
  Input,
  keysHintFor,
  ListNav,
  OptionList,
  Orb,
  PrimaryAction,
  Question,
  StepList,
  ToastProvider,
  ToggleChip,
  useEnterToSubmit,
  useToast,
} from "../index";

describe("ToggleChip", () => {
  it("is a pill you switch on and off", () => {
    const onClick = vi.fn();
    const { rerender } = render(
      <ToggleChip selected={false} onClick={onClick}>
        Mornings
      </ToggleChip>,
    );
    const chip = screen.getByRole("button", { name: "Mornings" });
    expect(chip).toHaveAttribute("aria-pressed", "false");
    fireEvent.click(chip);
    expect(onClick).toHaveBeenCalledTimes(1);
    rerender(
      <ToggleChip selected onClick={onClick}>
        Mornings
      </ToggleChip>,
    );
    expect(screen.getByRole("button", { name: "Mornings" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
  });

  it("is a plain pill button when selected is left out", () => {
    render(<ToggleChip>Add</ToggleChip>);
    expect(screen.getByRole("button", { name: "Add" })).not.toHaveAttribute("aria-pressed");
  });
});

describe("PrimaryAction", () => {
  it("shows the Enter reminder beside the button, and not while disabled", () => {
    const { rerender } = render(<PrimaryAction enterHint="press Enter ↵">Continue</PrimaryAction>);
    expect(screen.getByRole("button", { name: "Continue" })).toBeInTheDocument();
    expect(screen.getByText("press Enter ↵")).toBeInTheDocument();
    rerender(
      <PrimaryAction enterHint="press Enter ↵" disabled>
        Continue
      </PrimaryAction>,
    );
    expect(screen.queryByText("press Enter ↵")).not.toBeInTheDocument();
  });
});

describe("Orb, AssistantLine and Question", () => {
  it("draws the orb as decoration, breathing faster while it works and still on request", () => {
    const { container, rerender } = render(<Orb size={20} working />);
    const orb = () => container.firstChild as HTMLElement;
    expect(orb()).toHaveAttribute("aria-hidden", "true");
    expect(orb()).toHaveAttribute("data-working", "true");
    expect(orb().className).toContain("animate-ds-breathe-fast");
    rerender(<Orb size={20} />);
    expect(orb().className.split(" ")).toContain("animate-ds-breathe");
    rerender(<Orb size={20} still />);
    expect(orb().className).not.toContain("animate-ds-breathe");
    expect(orb().style.width).toBe("20px");
  });

  it("announces the assistant's line politely and shows a caret while it streams", () => {
    const { container, rerender } = render(<AssistantLine>Hello there</AssistantLine>);
    expect(screen.getByText("Hello there").closest("[aria-live]")).toHaveAttribute(
      "aria-live",
      "polite",
    );
    expect(container.querySelectorAll(".animate-pulse")).toHaveLength(0);
    rerender(<AssistantLine streaming>Hello there</AssistantLine>);
    expect(container.querySelectorAll(".animate-pulse")).toHaveLength(1);
  });

  it("puts the question in a focusable heading, with eyebrow, subtitle and the answer", () => {
    render(
      <Question
        eyebrow="Step 2 of 5"
        title="What is your bot called?"
        subtitle="You can change it later."
      >
        <input aria-label="Name" />
      </Question>,
    );
    const heading = screen.getByRole("heading", { level: 1, name: "What is your bot called?" });
    expect(heading).toHaveAttribute("tabindex", "-1");
    expect(screen.getByText("Step 2 of 5")).toBeInTheDocument();
    expect(screen.getByText("You can change it later.")).toBeInTheDocument();
    expect(screen.getByLabelText("Name")).toBeInTheDocument();
  });
});

describe("OptionList and the key helpers", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  const options = [
    { id: "a", label: "First", hint: "the first" },
    { id: "b", label: "Second" },
    { id: "c", label: "Third", disabled: true },
  ];

  it("picks on click, shows the tick, then calls onChoose after a moment", () => {
    const onChoose = vi.fn();
    render(<OptionList options={options} onChoose={onChoose} label="Pick" />);
    fireEvent.click(screen.getByRole("radio", { name: /Second/ }));
    expect(screen.getByRole("radio", { name: /Second/ })).toHaveAttribute("aria-checked", "true");
    expect(onChoose).not.toHaveBeenCalled();
    act(() => vi.advanceTimersByTime(AUTO_ADVANCE_MS));
    expect(onChoose).toHaveBeenCalledWith(options[1]);
  });

  it("picks with the option's letter key, but not into a text field elsewhere", () => {
    const onChoose = vi.fn();
    render(
      <>
        <input aria-label="Other" />
        <OptionList options={options} onChoose={onChoose} label="Pick" />
      </>,
    );
    fireEvent.keyDown(screen.getByLabelText("Other"), { key: "a" });
    act(() => vi.advanceTimersByTime(AUTO_ADVANCE_MS));
    expect(onChoose).not.toHaveBeenCalled();
    fireEvent.keyDown(document.body, { key: "a" });
    act(() => vi.advanceTimersByTime(AUTO_ADVANCE_MS));
    expect(onChoose).toHaveBeenCalledWith(options[0]);
  });

  it("moves with the arrow keys, skipping disabled options, and picks with Enter", () => {
    const onChoose = vi.fn();
    render(<OptionList options={options} onChoose={onChoose} label="Pick" />);
    const first = screen.getByRole("radio", { name: /First/ });
    first.focus();
    fireEvent.keyDown(first, { key: "ArrowDown" });
    expect(screen.getByRole("radio", { name: /Second/ })).toHaveFocus();
    fireEvent.keyDown(screen.getByRole("radio", { name: /Second/ }), { key: "ArrowDown" });
    expect(first).toHaveFocus();
    fireEvent.keyDown(first, { key: "Enter" });
    act(() => vi.advanceTimersByTime(AUTO_ADVANCE_MS));
    expect(onChoose).toHaveBeenCalledWith(options[0]);
  });

  it("does nothing while disabled, and ignores a disabled option", () => {
    const onChoose = vi.fn();
    const { rerender } = render(
      <OptionList options={options} onChoose={onChoose} label="Pick" disabled />,
    );
    fireEvent.click(screen.getByRole("radio", { name: /First/ }));
    act(() => vi.advanceTimersByTime(AUTO_ADVANCE_MS));
    expect(onChoose).not.toHaveBeenCalled();
    rerender(<OptionList options={options} onChoose={onChoose} label="Pick" />);
    fireEvent.click(screen.getByRole("radio", { name: /Third/ }));
    act(() => vi.advanceTimersByTime(AUTO_ADVANCE_MS));
    expect(onChoose).not.toHaveBeenCalled();
  });

  it("builds the spoken hint from a template", () => {
    expect(keysHintFor("Press {keys} to choose", 3)).toBe("Press A, B or C to choose");
    expect(keysHintFor("Press {keys}", 1)).toBe("Press A");
    expect(keysHintFor("Tippe {keys}", 2, "oder")).toBe("Tippe A oder B");
  });

  it("submits on Enter unless focus is on a control that handles Enter itself", () => {
    const onEnter = vi.fn();
    renderHook(() => useEnterToSubmit(onEnter));
    fireEvent.keyDown(document.body, { key: "Enter" });
    expect(onEnter).toHaveBeenCalledTimes(1);
    const button = document.body.appendChild(document.createElement("button"));
    fireEvent.keyDown(button, { key: "Enter" });
    expect(onEnter).toHaveBeenCalledTimes(1);
    button.remove();
  });
});

describe("useToast with an action", () => {
  it("shows a button in the toast that runs, e.g. Undo", () => {
    const onUndo = vi.fn();
    const Demo = () => {
      const toast = useToast();
      return (
        <button
          type="button"
          onClick={() => toast("Changed", "success", { label: "Undo", onAction: onUndo })}
        >
          go
        </button>
      );
    };
    render(
      <ToastProvider>
        <Demo />
      </ToastProvider>,
    );
    fireEvent.click(screen.getByText("go"));
    fireEvent.click(screen.getByRole("button", { name: "Undo" }));
    expect(onUndo).toHaveBeenCalledTimes(1);
  });
});

describe("ListNav", () => {
  const items = [
    { id: "about", label: "About", icon: <i />, mark: <span>needs you</span> },
    { id: "within", label: "Exact answers", indent: true },
  ];

  it("opens one item at a time and marks the open one as the current page", () => {
    const onSelect = vi.fn();
    render(<ListNav label="Setup" items={items} current="about" onSelect={onSelect} />);
    expect(screen.getByRole("navigation", { name: "Setup" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /About/ })).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("button", { name: /Exact answers/ })).not.toHaveAttribute(
      "aria-current",
    );
    expect(screen.getByText("needs you")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Exact answers/ }));
    expect(onSelect).toHaveBeenCalledWith("within");
  });

  it("folds to icons, keeping each label as the accessible name, and unfolds", () => {
    const onCollapse = vi.fn();
    const { rerender } = render(
      <ListNav
        label="Setup"
        items={items}
        current={null}
        onSelect={vi.fn()}
        onCollapse={onCollapse}
        hideLabel="Hide setup"
        showLabel="Show setup"
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Hide setup" }));
    expect(onCollapse).toHaveBeenCalledWith(true);
    rerender(
      <ListNav
        label="Setup"
        items={items}
        current={null}
        onSelect={vi.fn()}
        onCollapse={onCollapse}
        collapsed
        hideLabel="Hide setup"
        showLabel="Show setup"
      />,
    );
    expect(screen.getByRole("button", { name: /About/ })).toHaveAttribute("title", "About");
    expect(screen.getByRole("button", { name: "Show setup" })).toHaveAttribute(
      "aria-expanded",
      "false",
    );
  });

  it("has no fold button where it cannot fold", () => {
    render(<ListNav label="Setup" items={items} current={null} onSelect={vi.fn()} />);
    expect(screen.queryByRole("button", { name: "Hide" })).not.toBeInTheDocument();
  });
});

describe("InlineMessage that can be closed, and a mono Input", () => {
  it("shows a close button only when it can be dismissed", () => {
    const onClose = vi.fn();
    const { rerender } = render(<InlineMessage tone="info">Hi</InlineMessage>);
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
    rerender(
      <InlineMessage tone="info" onClose={onClose} closeLabel="Dismiss">
        Hi
      </InlineMessage>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Dismiss" }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("draws an Input in the monospace face when asked", () => {
    render(<Input aria-label="Key" mono />);
    expect(screen.getByLabelText("Key").className.split(" ")).toContain("font-ds-mono");
  });
});

describe("ChoiceInput", () => {
  it("is a native checkbox or radio that reports changes", () => {
    const onChange = vi.fn();
    render(
      <label>
        <ChoiceInput type="checkbox" onChange={onChange} />
        Agree
      </label>,
    );
    fireEvent.click(screen.getByLabelText("Agree"));
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(screen.getByLabelText("Agree")).toHaveAttribute("type", "checkbox");
  });

  it("takes no className or style from a screen", () => {
    render(
      // @ts-expect-error: library components take no className
      <ChoiceInput type="radio" aria-label="One" className="mine" style={{ color: "red" }} />,
    );
    const input = screen.getByLabelText("One");
    expect(input.className).not.toContain("mine");
    expect(input.getAttribute("style")).toBeNull();
  });
});

describe("useToast duration", () => {
  it("stays 5 seconds by default and as long as asked when given a duration", () => {
    vi.useFakeTimers();
    const Demo = () => {
      const toast = useToast();
      return (
        <>
          <button type="button" onClick={() => toast("Quick")}>
            quick
          </button>
          <button type="button" onClick={() => toast("Slow", "success", undefined, 10000)}>
            slow
          </button>
        </>
      );
    };
    render(
      <ToastProvider>
        <Demo />
      </ToastProvider>,
    );
    fireEvent.click(screen.getByText("quick"));
    fireEvent.click(screen.getByText("slow"));
    expect(screen.getByText("Quick")).toBeInTheDocument();
    act(() => void vi.advanceTimersByTime(6000));
    expect(screen.queryByText("Quick")).not.toBeInTheDocument();
    expect(screen.getByText("Slow")).toBeInTheDocument();
    act(() => void vi.advanceTimersByTime(5000));
    expect(screen.queryByText("Slow")).not.toBeInTheDocument();
    vi.useRealTimers();
  });
});

describe("StepList", () => {
  it("marks rows done, active and waiting by the current index", () => {
    render(<StepList steps={["Read", "Write", "Check"]} current={1} />);
    const rows = screen.getAllByRole("listitem");
    expect(rows.map(r => r.getAttribute("data-state"))).toEqual(["done", "active", "waiting"]);
    expect(screen.getByText("Write")).toBeInTheDocument();
  });
});
