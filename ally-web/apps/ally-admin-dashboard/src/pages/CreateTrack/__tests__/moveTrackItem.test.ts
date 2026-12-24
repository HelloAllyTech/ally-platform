import { describe, expect, it } from "vitest";

import { TrackItemFormValue, TrackItemType, TrackSectionFormValue } from "@types";

import { outlineDrop } from "../components/TrackOutlineRail";
import { moveTrackItem } from "../trackFormUtils";

const item = (localId: string, serverId?: string) =>
  ({ localId, serverId, type: TrackItemType.ARTICLE, title: localId }) as TrackItemFormValue;

const section = (localId: string, ...items: TrackItemFormValue[]): TrackSectionFormValue => ({
  localId,
  title: localId,
  description: "",
  items,
});

const layout = (sections: TrackSectionFormValue[]) =>
  sections.map(s => `${s.localId}:${s.items.map(i => i.localId).join(",")}`);

// Section 1 holds a, b, c; section 2 holds d; section 3 is empty.
const course = () => [
  section("s1", item("a", "srv-a"), item("b"), item("c")),
  section("s2", item("d")),
  section("s3"),
];

describe("moveTrackItem (OPP-0697)", () => {
  it("reorders within a section", () => {
    expect(
      layout(
        moveTrackItem(
          course(),
          { sectionIndex: 0, itemIndex: 0 },
          { sectionIndex: 0, itemIndex: 2 },
        ),
      ),
    ).toEqual(["s1:b,c,a", "s2:d", "s3:"]);
  });

  it("moves into another section before the component it was dropped on", () => {
    expect(
      layout(
        moveTrackItem(
          course(),
          { sectionIndex: 0, itemIndex: 1 },
          { sectionIndex: 1, itemIndex: 0 },
        ),
      ),
    ).toEqual(["s1:a,c", "s2:b,d", "s3:"]);
  });

  it("moves into an empty section, and past the end means last", () => {
    expect(
      layout(
        moveTrackItem(
          course(),
          { sectionIndex: 0, itemIndex: 2 },
          { sectionIndex: 2, itemIndex: 0 },
        ),
      ),
    ).toEqual(["s1:a,b", "s2:d", "s3:c"]);
    expect(
      layout(
        moveTrackItem(
          course(),
          { sectionIndex: 1, itemIndex: 0 },
          { sectionIndex: 0, itemIndex: 99 },
        ),
      ),
    ).toEqual(["s1:a,b,c,d", "s2:", "s3:"]);
  });

  it("keeps the component's ids so it saves as the same component", () => {
    const moved = moveTrackItem(
      course(),
      { sectionIndex: 0, itemIndex: 0 },
      { sectionIndex: 1, itemIndex: 1 },
    );
    expect(moved[1].items[1]).toMatchObject({ localId: "a", serverId: "srv-a" });
  });

  it("returns the same sections when nothing moves, and leaves the input alone", () => {
    const sections = course();
    expect(
      moveTrackItem(sections, { sectionIndex: 0, itemIndex: 1 }, { sectionIndex: 0, itemIndex: 1 }),
    ).toBe(sections);
    expect(
      moveTrackItem(sections, { sectionIndex: 5, itemIndex: 0 }, { sectionIndex: 0, itemIndex: 0 }),
    ).toBe(sections);
    moveTrackItem(sections, { sectionIndex: 0, itemIndex: 0 }, { sectionIndex: 1, itemIndex: 0 });
    expect(layout(sections)).toEqual(["s1:a,b,c", "s2:d", "s3:"]);
  });
});

describe("outlineDrop (OPP-0697)", () => {
  const itemData = (sectionIndex: number) => ({ type: "item", sectionIndex });
  const sectionData = { type: "section" };

  it("a component dropped on a component in another section takes its place there", () => {
    expect(
      outlineDrop(course(), { id: "b", data: itemData(0) }, { id: "d", data: itemData(1) }),
    ).toEqual({
      kind: "item",
      from: { sectionIndex: 0, itemIndex: 1 },
      to: { sectionIndex: 1, itemIndex: 0 },
    });
  });

  it("a component dropped on another section goes last in it, even an empty one", () => {
    expect(
      outlineDrop(course(), { id: "a", data: itemData(0) }, { id: "s2", data: sectionData }),
    ).toEqual({
      kind: "item",
      from: { sectionIndex: 0, itemIndex: 0 },
      to: { sectionIndex: 1, itemIndex: 1 },
    });
    expect(
      outlineDrop(course(), { id: "a", data: itemData(0) }, { id: "s3", data: sectionData }),
    ).toEqual({
      kind: "item",
      from: { sectionIndex: 0, itemIndex: 0 },
      to: { sectionIndex: 2, itemIndex: 0 },
    });
  });

  it("dropping a component on its own section, on itself or nowhere does nothing", () => {
    expect(
      outlineDrop(course(), { id: "a", data: itemData(0) }, { id: "s1", data: sectionData }),
    ).toBeNull();
    expect(
      outlineDrop(course(), { id: "a", data: itemData(0) }, { id: "a", data: itemData(0) }),
    ).toBeNull();
    expect(outlineDrop(course(), { id: "a", data: itemData(0) }, null)).toBeNull();
  });

  it("sections still reorder among sections", () => {
    expect(
      outlineDrop(course(), { id: "s3", data: sectionData }, { id: "s1", data: sectionData }),
    ).toEqual({
      kind: "section",
      from: 2,
      to: 0,
    });
  });
});
