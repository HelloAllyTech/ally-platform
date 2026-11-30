import { describe, expect, it, vi } from "vitest";

vi.mock("@api", async () => (await import("./apiMock")).apiMock());

const { coversLine } = await import("../ChapterTree");

/** ally-be writes English descriptions as "What this covers: …"; the screen says it once. */
describe("coversLine", () => {
  it("keeps a description that already starts with the words", () => {
    expect(coversLine("What this covers: how to reach us.")).toBe(
      "What this covers: how to reach us.",
    );
    expect(coversLine("what this covers : hours")).toBe("what this covers : hours");
  });

  it("adds the words to a description without them (another language, an older row)", () => {
    expect(coversLine("हमसे कैसे संपर्क करें")).toBe("What this covers: हमसे कैसे संपर्क करें");
  });

  it("is nothing for no description", () => {
    expect(coversLine(null)).toBeNull();
    expect(coversLine("  ")).toBeNull();
  });
});
