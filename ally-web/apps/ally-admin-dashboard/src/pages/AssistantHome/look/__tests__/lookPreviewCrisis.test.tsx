import { render, screen } from "@testing-library/react";
import React from "react";
import { describe, expect, it } from "vitest";

import { LookPreview } from "../LookPreview";

import type { PageLook } from "../../../../types/botPage";

/**
 * FX17 B5 (T17-4): the phone frame's support box shows the server's numbers (`supportNumbers`, the
 * crisis reply's own), not a made-up "112" line.
 */
const look: PageLook = {
  preset: "calm",
  accent: null,
  font: null,
  theme: "light" as PageLook["theme"],
  logo: null,
  coverImage: null,
  avatar: null,
  welcome: "Hello",
  welcomeMediaId: null,
  bubbleColour: "brand",
  bubblePosition: "right",
  bubbleLabel: "Chat",
};

const draw = (supportNumbers: string | null) =>
  render(
    <LookPreview
      look={look}
      name="Saathi"
      assistantName="Saathi"
      questions={[]}
      logoSrc={null}
      coverSrc={null}
      avatarSrc={null}
      welcomeMedia={null}
      helpline
      supportNumbers={supportNumbers}
      access="public"
      screen="start"
      device="phone"
      label="Preview"
    />,
  );

describe("Look preview support box (FX17 B5)", () => {
  it("shows the bot's numbers as the server gives them", () => {
    draw("112, Tele-MANAS 14416, +91 98200 12345");
    expect(screen.getByTestId("bp-crisis-numbers")).toHaveTextContent(
      "112, Tele-MANAS 14416, +91 98200 12345",
    );
  });

  it("falls back to the general line only when there is nothing to call", () => {
    draw(null);
    expect(screen.queryByTestId("bp-crisis-numbers")).toBeNull();
    expect(screen.getByTestId("bp-crisis-emergency")).toBeTruthy();
  });
});
