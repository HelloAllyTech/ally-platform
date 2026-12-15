import { describe, expect, it } from "vitest";

import { nextPanes, wholePanes } from "../panes";

// FIX-14DEC 12 (UI5): hiding the Copilot with the settings hidden left the preview beside an
// empty two-thirds of the screen. The main column always holds one of the two.
describe("the workspace's panes", () => {
  it("hiding the Copilot while the settings are hidden opens the settings", () => {
    expect(nextPanes(["copilot", "test"], "copilot", false)).toEqual(["form", "test"]);
  });

  it("hiding the settings while the Copilot is hidden opens the Copilot", () => {
    expect(nextPanes(["form", "test"], "form", false)).toEqual(["copilot", "test"]);
  });

  it("hides either one while the other is shown, and shows them as before", () => {
    expect(nextPanes(["copilot", "form", "test"], "copilot", false)).toEqual(["form", "test"]);
    expect(nextPanes(["copilot", "form", "test"], "form", false)).toEqual(["copilot", "test"]);
    expect(nextPanes(["copilot", "test"], "form", true)).toEqual(["copilot", "form", "test"]);
    const open = ["copilot", "test"] as const;
    expect(nextPanes([...open], "copilot", true)).toEqual(["copilot", "test"]);
  });

  it("panes stored from before (the preview alone) come back with the Copilot", () => {
    expect(wholePanes(["test"])).toEqual(["copilot", "test"]);
    expect(wholePanes(["form", "test"])).toEqual(["form", "test"]);
  });
});
