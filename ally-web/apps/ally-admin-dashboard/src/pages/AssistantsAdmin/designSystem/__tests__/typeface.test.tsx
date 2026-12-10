import React from "react";

import { readFileSync } from "node:fs";
import { join } from "node:path";

import { render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { TokensPanel } from "../DesignSystemPanel";
import { TYPE_ROLES, TYPE_TOKENS } from "../tokens";

const TOKENS_CSS = readFileSync(
  join(__dirname, "../../../../components/v2/core/tokens.css"),
  "utf8",
);

/** The Good Bots look's own block: from its selector to the end of its first rule. */
const goodBotsBlock = () => {
  const start = TOKENS_CSS.indexOf(".ally-v2.ally-gb {");
  return TOKENS_CSS.slice(start, TOKENS_CSS.indexOf("}", start));
};

describe("the Good Bots typeface", () => {
  it("is named once, and display, UI and label all point at it", () => {
    const block = goodBotsBlock();
    expect(block).toMatch(/--ally-font-serif:\s*"Newsreader"/);
    for (const role of ["display", "ui", "label"]) {
      expect(block).toMatch(new RegExp(`--ally-font-${role}:\\s*var\\(--ally-font-serif\\)`));
    }
  });

  it("is not set again by the builder look or the preview stage", () => {
    const sources = [
      "../../../../components/assistant-workspace/workspace.css",
      "../../../Onboarding/draftTest.css",
    ].map(p => readFileSync(join(__dirname, p), "utf8"));
    for (const css of sources) expect(css).not.toMatch(/--ally-font-[a-z]+\s*:/);
  });
});

describe("the Design system tab, Tokens view", () => {
  const style = document.createElement("style");
  afterEach(() => style.remove());

  const show = (serif: string) => {
    style.textContent = `.ally-v2.ally-gb { --ally-font-serif: ${serif}; }`;
    document.head.appendChild(style);
    render(<TokensPanel />);
  };

  it("shows the typeface the stylesheet names today, drawn in the token", () => {
    show('"Newsreader", Georgia, serif');
    const specimen = screen.getByTestId("ds-typeface");
    expect(within(specimen).getByTestId("ds-typeface-name")).toHaveTextContent("Newsreader");
    expect(specimen).toHaveTextContent('"Newsreader", Georgia, serif');
  });

  it("follows the token when it changes", () => {
    show('"Source Serif 4", Georgia, serif');
    expect(screen.getByTestId("ds-typeface-name")).toHaveTextContent("Source Serif 4");
  });

  it("lists every type token, the one serif first", () => {
    show('"Newsreader", serif');
    expect(TYPE_TOKENS[0]?.name).toBe("--ally-font-serif");
    const table = screen.getByTestId("ds-tokens");
    for (const t of TYPE_TOKENS) expect(within(table).getByText(t.name)).toBeInTheDocument();
  });

  it("draws each type role with its own class", () => {
    show('"Newsreader", serif');
    const roles = screen.getByTestId("ds-roles");
    for (const r of TYPE_ROLES) {
      expect(within(roles).getByText(`.${r.cls}`)).toBeInTheDocument();
      expect(roles.querySelector(`.${r.cls}[data-role="${r.cls}"]`)).not.toBeNull();
    }
  });
});
