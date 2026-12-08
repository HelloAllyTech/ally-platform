import React from "react";

import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { GoodBotsWordmark } from "../GoodBotsWordmark";

describe("GoodBotsWordmark", () => {
  it("is Ally's logo, then Good Bots: read as Ally Good Bots", () => {
    render(<GoodBotsWordmark />);
    const mark = screen.getByTestId("good-bots-wordmark");
    expect(within(mark).getByRole("img", { name: "Ally" })).toBeInTheDocument();
    expect(mark).toHaveTextContent("Good Bots");
    expect(mark).toHaveClass("good-bots-wordmark--md");
  });

  it("comes in the in-app size, and takes a caller's test id", () => {
    render(<GoodBotsWordmark size="sm" data-testid="frame-mark" />);
    expect(screen.getByTestId("frame-mark")).toHaveClass("good-bots-wordmark--sm");
  });
});
