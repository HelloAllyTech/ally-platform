import "@constants";
import { describe, expect, it } from "vitest";

import { en } from "@constants";

import { STAGE_BUCKETS, bucketOf, stageForPick } from "../components/StageMenu";

describe("the card's stage menu", () => {
  it("offers exactly the Queue's stage tabs, in their words", () => {
    expect(STAGE_BUCKETS.map(b => en.roadmapV2.views[b])).toEqual([
      "To build",
      "Building",
      "Released",
      "Not pursuing",
      "Archived",
    ]);
  });

  it("files every board stage under one tab; Rough idea is under none", () => {
    expect(bucketOf("drafted")).toBe("todo");
    expect(bucketOf("planning")).toBe("todo");
    expect(bucketOf("planned")).toBe("todo");
    expect(bucketOf("building")).toBe("building");
    expect(bucketOf("released")).toBe("released");
    expect(bucketOf("not_pursuing")).toBe("declined");
    expect(bucketOf("archived")).toBe("archived");
    expect(bucketOf("rough_idea")).toBeNull();
  });

  it("sets a stage by hand when the pick differs from where the facts put the idea", () => {
    expect(stageForPick("released", "planning")).toBe("released");
    expect(stageForPick("todo", "building")).toBe("planned");
    expect(stageForPick("declined", "drafted")).toBe("not_pursuing");
  });

  it("clears the hand-set stage when the pick is the tab the facts already put it in", () => {
    // Moved to Released by hand, its facts say Planning: picking To build goes back to automatic.
    expect(stageForPick("todo", "planning")).toBeNull();
    expect(stageForPick("building", "building")).toBeNull();
  });
});
