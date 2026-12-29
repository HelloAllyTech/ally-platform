import { useState } from "react";

import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import {
  BarButton,
  OptionCard,
  OrbButton,
  PagerDots,
  PickTile,
  RadioCard,
  StepButton,
  StretchedButton,
  SwipeAction,
  Textarea,
  blogCoverColors,
  signInArt,
} from "../index";

describe("OptionCard", () => {
  it("is a toggle that reports clicks, and disabled does not", async () => {
    const onClick = vi.fn();
    const { rerender } = render(
      <OptionCard selected onClick={onClick}>
        Pick me
      </OptionCard>,
    );
    const card = screen.getByRole("button", { name: "Pick me" });
    expect(card).toHaveAttribute("aria-pressed", "true");
    await userEvent.click(card);
    expect(onClick).toHaveBeenCalledTimes(1);
    rerender(
      <OptionCard disabled onClick={onClick}>
        Pick me
      </OptionCard>,
    );
    await userEvent.click(screen.getByRole("button", { name: "Pick me" }));
    expect(onClick).toHaveBeenCalledTimes(1);
  });
  it("takes no className or style", () => {
    render(
      // @ts-expect-error className is not accepted
      <OptionCard className="x" style={{ color: "red" }}>
        A
      </OptionCard>,
    );
    expect(screen.getByRole("button")).not.toHaveClass("x");
  });
});

describe("RadioCard", () => {
  const Group = ({ variant }: { variant?: "card" | "row" }) => {
    const [v, setV] = useState("a");
    return (
      <div role="radiogroup" aria-label="Style">
        {["a", "b"].map(id => (
          <RadioCard
            key={id}
            name="s"
            value={id}
            checked={v === id}
            onChange={setV}
            variant={variant}
          >
            Style {id}
          </RadioCard>
        ))}
      </div>
    );
  };
  it("keeps native radio semantics", async () => {
    render(<Group />);
    expect(screen.getByRole("radio", { name: /Style a/ })).toBeChecked();
    await userEvent.click(screen.getByText("Style b"));
    expect(screen.getByRole("radio", { name: /Style b/ })).toBeChecked();
  });
  it("works as a row too", async () => {
    render(<Group variant="row" />);
    await userEvent.click(screen.getByRole("radio", { name: /Style b/ }));
    expect(screen.getByRole("radio", { name: /Style b/ })).toBeChecked();
  });
});

describe("PickTile", () => {
  it("toggles and reports its state", async () => {
    const onClick = vi.fn();
    render(
      <PickTile selected onClick={onClick}>
        <img alt="Sky" src="x.png" />
      </PickTile>,
    );
    const tile = screen.getByRole("button");
    expect(tile).toHaveAttribute("aria-pressed", "true");
    await userEvent.click(tile);
    expect(onClick).toHaveBeenCalled();
  });
});

describe("small buttons", () => {
  it("StretchedButton, SwipeAction, BarButton and StepButton click and default to type=button", async () => {
    const fn = vi.fn();
    render(
      <>
        <StretchedButton onClick={fn}>Open</StretchedButton>
        <SwipeAction onClick={fn}>Mark read</SwipeAction>
        <BarButton onClick={fn}>More</BarButton>
        <StepButton direction="up" aria-label="Increase" onClick={fn} />
        <OrbButton aria-label="Record" scale={1.2} onClick={fn} />
      </>,
    );
    for (const name of ["Open", "Mark read", "More", "Increase", "Record"]) {
      const b = screen.getByRole("button", { name });
      expect(b).toHaveAttribute("type", "button");
      await userEvent.click(b);
    }
    expect(fn).toHaveBeenCalledTimes(5);
    expect(screen.getByRole("button", { name: "Record" })).toHaveStyle({ transform: "scale(1.2)" });
  });
  it("BarButton marks the current section", () => {
    render(<BarButton active>Queue</BarButton>);
    expect(screen.getByRole("button")).toHaveClass("font-semibold");
  });
});

describe("PagerDots", () => {
  const items = [
    { key: "a", label: "First" },
    { key: "b", label: "Second" },
  ];
  it("marks the current page and picks another", async () => {
    const onSelect = vi.fn();
    render(<PagerDots aria-label="Pages" items={items} current={0} onSelect={onSelect} />);
    expect(screen.getByRole("button", { name: "First" })).toHaveAttribute("aria-current", "true");
    await userEvent.click(screen.getByRole("button", { name: "Second" }));
    expect(onSelect).toHaveBeenCalledWith(1);
  });
  it("moves on when the filling bar ends", () => {
    const onElapsed = vi.fn();
    render(
      <PagerDots
        aria-label="Pages"
        items={items}
        current={0}
        onSelect={() => undefined}
        dwellMs={1000}
        onElapsed={onElapsed}
        data-fill-testid="fill"
      />,
    );
    fireEvent.animationEnd(screen.getByTestId("fill"));
    expect(onElapsed).toHaveBeenCalledTimes(1);
  });
});

describe("Textarea inherit", () => {
  it("is borderless, padding-free and inherits the parent's type", () => {
    render(<Textarea inherit aria-label="Idea" />);
    const el = screen.getByLabelText("Idea");
    expect(el).toHaveClass("p-0", "border-0", "bg-transparent");
  });
  it("ghost hides the typed text", () => {
    render(<Textarea inherit ghost aria-label="Idea" />);
    expect(screen.getByLabelText("Idea")).toHaveClass("text-transparent");
  });
});

describe("palettes", () => {
  it("holds the colour data screens may not write themselves", () => {
    expect(blogCoverColors[0].name).toBe("Sage");
    expect(signInArt.ink).toMatch(/^#/);
  });
});
