import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

// See BugFindingsTable's note: @constants reads `cellTypes` off this barrel at
// module-eval time.
vi.mock("@components", () => ({ cellTypes: {} }));

import { FindingsTabs } from "../FindingsTabs";
import { emptyBucketCounts, LifecycleBucket } from "../lifecycleBucket";

const mount = (value: LifecycleBucket = "needs_you", counts = emptyBucketCounts()) => {
  const onChange = vi.fn();
  render(<FindingsTabs counts={counts} value={value} onChange={onChange} panelId="panel" />);
  return { onChange };
};

describe("FindingsTabs", () => {
  it("is a real tablist of six, with one selected and the rest out of the tab order", () => {
    mount("in_progress");

    const tabs = screen.getAllByRole("tab");
    expect(tabs.map(tab => tab.textContent)).toEqual([
      "Needs you0",
      "Failed0",
      "In progress0",
      "Backlog0",
      "Merged0",
      "Done0",
    ]);
    expect(screen.getByRole("tab", { name: /In progress/ })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    expect(screen.getByRole("tab", { name: /In progress/ })).toHaveAttribute("tabindex", "0");
    expect(screen.getByRole("tab", { name: /Done/ })).toHaveAttribute("tabindex", "-1");
    expect(screen.getByRole("tab", { name: /Done/ })).toHaveAttribute("aria-controls", "panel");
  });

  it.each([
    ["needs_you", "ArrowRight", "failed"],
    ["needs_you", "ArrowLeft", "done"],
    ["needs_you", "End", "done"],
  ] as const)("from %s, %s selects %s (wrapping at the ends)", (from, key, to) => {
    const { onChange } = mount(from);

    fireEvent.keyDown(screen.getByRole("tab", { name: /Needs you/ }), { key });
    expect(onChange).toHaveBeenLastCalledWith(to);
  });

  it("jumps to the first tab with Home", () => {
    const { onChange } = mount("done");

    fireEvent.keyDown(screen.getByRole("tab", { name: /Done/ }), { key: "Home" });
    expect(onChange).toHaveBeenLastCalledWith("needs_you");
  });

  // Only the two tabs whose next move is a human's get a colour, and only when
  // non-empty: "Backlog 52" is big, not urgent.
  it("colours the Needs you and Failed counts only when they hold something", () => {
    mount("needs_you", {
      needs_you: 3,
      failed: 1,
      in_progress: 2,
      backlog: 52,
      merged: 30,
      done: 400,
    });

    const pill = (name: RegExp) =>
      screen.getByRole("tab", { name }).querySelector("span") as HTMLElement;
    expect(pill(/Needs you/).className).toContain("warning");
    expect(pill(/Failed/).className).toContain("danger");
    expect(pill(/Backlog/).className).not.toMatch(/warning|danger/);
  });
});
