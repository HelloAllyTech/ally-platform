import { describe, expect, it } from "vitest";

import { en } from "@constants";

const heading = en.assistantCopilot.confirm.heading;

describe("Copilot change card heading (S-169)", () => {
  it("asks to change a setting by its name", () => {
    expect(heading("Instructions")).toBe("Change instructions?");
    expect(heading("The welcome line")).toBe("Change the welcome line?");
    expect(heading("Its tone")).toBe("Change its tone?");
  });

  it("shows a screen tool's action as it is, never 'Change make a list …?'", () => {
    expect(heading('Make a list "counselling slots booking"')).toBe(
      'Make a list "counselling slots booking"?',
    );
    expect(heading('Remove "consent" from Peer circle registration')).toBe(
      'Remove "consent" from Peer circle registration?',
    );
    expect(heading("Use Mental health safety, a stricter safety pack")).toBe(
      "Use Mental health safety, a stricter safety pack?",
    );
  });

  it("adds no question mark after a whole sentence", () => {
    const plan = "Here's how I'll build Asha. Nothing changes until you confirm each part.";
    expect(heading(plan)).toBe(plan);
  });
});
