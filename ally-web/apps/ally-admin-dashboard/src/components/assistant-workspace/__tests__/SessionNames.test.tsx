import React from "react";

import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

// `@constants` first: the admin app's barrel does module-load-time work.
import "@constants";
import type { AssistantConfigField } from "@types";

// eslint-disable-next-line import/first
import { choiceLabel, choicesOf, kindOf } from "../fieldValue";
// eslint-disable-next-line import/first
import { SESSION_COPY as S } from "../session/copy";
// eslint-disable-next-line import/first
import { languageChoices, namedForPreview, SessionPreview } from "../session/SessionEditor";

/**
 * FX15 N10: raw values on the owner's screens. The session preview said "a short session from
 * {name}", "What it is for" said "session", and "Language of the steps" asked for a code.
 */
describe("Session words, never raw values (FX15 N10)", () => {
  it("the preview fills {name} as a person reads it", () => {
    render(
      <SessionPreview
        orgName="Saathi Trust"
        script={{
          version: 1,
          key: "small_steps",
          title: "Small steps with {name}",
          language: "en",
          steps: [
            { id: "welcome", kind: "say", text: "This is a short session from {name}." },
            { id: "who", kind: "ask", text: "Shall we?", choices: ["Ask {name}", "Go on"] },
          ],
        }}
      />,
    );
    expect(screen.getByText("This is a short session from Saathi Trust.")).toBeTruthy();
    expect(screen.getByText("Small steps with Saathi Trust")).toBeTruthy();
    expect(screen.getByText("Ask Saathi Trust")).toBeTruthy();
    expect(screen.queryByText(/\{name\}/)).toBeNull();
  });

  it("an older server sends no name: the words a nameless bot uses", () => {
    expect(namedForPreview("from {name}.", undefined)).toBe(`from ${S.unnamedOrg}.`);
  });

  it("the language is a choice in words, and keeps another saved language by its name", () => {
    expect(languageChoices("en").map(c => c.label)).toEqual(["English", "Hindi", "Hinglish"]);
    expect(languageChoices("ta")[0]).toEqual({ value: "ta", label: "Tamil" });
    expect(S.languageHint).not.toMatch(/\ben\b|\bhi\b|code/);
  });

  it("What it is for is a choice, in words", () => {
    const purpose = {
      name: "purpose",
      label: "What it is for",
      value: "session",
      hint: "answer | enquiries | training | guide | custom | session",
    } as AssistantConfigField;
    expect(kindOf(purpose)).toBe("choice");
    for (const choice of choicesOf(purpose)) {
      expect(choiceLabel("purpose", choice)).not.toBe(choice);
    }
    expect(choiceLabel("purpose", "session")).toBe("Run a guided session");
  });
});
