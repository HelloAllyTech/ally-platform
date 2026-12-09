import React from "react";

import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { ExampleChats } from "../ExampleChats";
import { LANDING } from "../heroCopy";

const chats = LANDING.examples.chats;
const slides = () => screen.getAllByTestId("landing-example-slide");
const activeIndex = () => slides().findIndex(s => s.getAttribute("data-active") === "true");
const track = () =>
  screen.getByTestId("landing-example").querySelector<HTMLElement>(".ally-landing__track");

describe("ExampleChats", () => {
  it("has several real-sounding examples, each from a different kind of organisation", () => {
    expect(chats.length).toBeGreaterThanOrEqual(4);
    expect(new Set(chats.map(c => c.tag)).size).toBe(chats.length);
    for (const c of chats) {
      expect(c.name).not.toMatch(/your good bot/i);
      expect(c.messages.length).toBeGreaterThanOrEqual(2);
    }
  });

  it("puts every example on a track, the first in view", () => {
    render(<ExampleChats />);
    expect(slides()).toHaveLength(chats.length);
    expect(activeIndex()).toBe(0);
    expect(track()?.style.transform).toBe("translateX(-0%)");
    expect(screen.getByTestId("landing-example-tag")).toHaveTextContent(chats[0].tag);
    expect(slides()[0]).toHaveTextContent(chats[0].name);
  });

  it("names each slide, and hides the ones out of view from screen readers", () => {
    render(<ExampleChats />);
    expect(slides()[1]).toHaveAttribute("aria-label", `2 of ${chats.length}: ${chats[1].tag}`);
    expect(slides()[0]).toHaveAttribute("aria-hidden", "false");
    expect(slides()[1]).toHaveAttribute("aria-hidden", "true");
  });

  it("a bar picks that example and the track slides to it", () => {
    render(<ExampleChats />);
    fireEvent.click(screen.getByTestId("landing-example-dot-2"));
    expect(activeIndex()).toBe(2);
    expect(track()?.style.transform).toBe("translateX(-200%)");
    expect(screen.getByTestId("landing-example-dot-2")).toHaveAttribute("aria-current", "true");
    expect(screen.getByTestId("landing-example-tag")).toHaveTextContent(chats[2].tag);
  });

  it("moves on when the timer bar ends, and goes back to the first after the last", () => {
    render(<ExampleChats />);
    fireEvent.animationEnd(screen.getByTestId("landing-example-timer"));
    expect(activeIndex()).toBe(1);
    fireEvent.click(screen.getByTestId(`landing-example-dot-${chats.length - 1}`));
    fireEvent.animationEnd(screen.getByTestId("landing-example-timer"));
    expect(activeIndex()).toBe(0);
  });

  it("stops while the pointer or focus is on it, and from the pause button", () => {
    render(<ExampleChats />);
    const root = screen.getByTestId("landing-example");
    expect(root).toHaveAttribute("data-playing", "true");

    fireEvent.mouseEnter(root);
    expect(root).toHaveAttribute("data-playing", "false");
    fireEvent.mouseLeave(root);
    expect(root).toHaveAttribute("data-playing", "true");

    fireEvent.focus(screen.getByTestId("landing-example-dot-1"));
    expect(root).toHaveAttribute("data-playing", "false");
    fireEvent.blur(screen.getByTestId("landing-example-dot-1"));
    expect(root).toHaveAttribute("data-playing", "true");

    const pause = screen.getByTestId("landing-example-pause");
    expect(pause).toHaveAccessibleName(LANDING.examples.pause);
    fireEvent.click(pause);
    expect(root).toHaveAttribute("data-playing", "false");
    expect(pause).toHaveAccessibleName(LANDING.examples.play);
    expect(pause).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(pause);
    expect(root).toHaveAttribute("data-playing", "true");
  });
});
