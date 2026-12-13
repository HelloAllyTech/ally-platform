import { describe, expect, it } from "vitest";

import { citationsOf, isInternalSource } from "../tryItSources";

/**
 * RX1 B8: Try it shows sources as the bot page does. The setup's own documents and the
 * "Typed by hand" source (hand-typed and copilot passages) are never shown as a source.
 */
const result = (titles: string[]) => ({
  citations: titles.map(title => ({ document_title: title })),
});

describe("Try it sources (RX1 B8)", () => {
  it("leaves out Typed by hand, Owner notes and What we learned", () => {
    expect(
      citationsOf(result(["Typed by hand", "Owner notes", "What we learned", "Camp schedule"])),
    ).toEqual([{ title: "Camp schedule", url: null }]);
  });

  it("treats only the internal titles as internal", () => {
    expect(isInternalSource(" Typed by hand ")).toBe(true);
    expect(isInternalSource("Hand-typed price list")).toBe(false);
    expect(isInternalSource(undefined)).toBe(false);
  });

  it("RX1 B3: leaves out Your answers (the owner's exact answers), by that title only", () => {
    expect(citationsOf(result(["Your answers", "Camp schedule"]))).toEqual([
      { title: "Camp schedule", url: null },
    ]);
    expect(isInternalSource("Your answers to FAQs")).toBe(false);
  });
});
