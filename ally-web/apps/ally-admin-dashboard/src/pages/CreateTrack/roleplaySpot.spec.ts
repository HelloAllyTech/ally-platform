import { describe, expect, it } from "vitest";

import { TrackItemType } from "@types";

import {
  createItemOfType,
  findEarlierRoleplaySpot,
  serializeItem,
  serializeRoleplaySpot,
} from "./trackFormUtils";

/** IDEA-0845: the same roleplay placed at several course spots. */
describe("serializeRoleplaySpot", () => {
  it("is undefined when nothing is set, so an ordinary roleplay saves as before", () => {
    expect(serializeRoleplaySpot(undefined)).toBeUndefined();
    expect(
      serializeRoleplaySpot({ continuesEarlier: false, openingLine: "  ", endEventId: "" }),
    ).toBeUndefined();
  });

  it("trims and keeps what is set", () => {
    expect(
      serializeRoleplaySpot({
        continuesEarlier: true,
        openingLine: " Hi again. ",
        endEventId: "e1",
        endEventName: "Agrees to come back",
        endMessage: " See you next week. ",
      }),
    ).toEqual({
      continuesEarlier: true,
      openingLine: "Hi again.",
      endEventId: "e1",
      endEventName: "Agrees to come back",
      endMessage: "See you next week.",
    });
  });

  it("drops the closing line when no end event is picked", () => {
    expect(serializeRoleplaySpot({ endMessage: "Bye", endEventName: "x" })).toBeUndefined();
  });

  it("is sent as the roleplay item's content", () => {
    const item = {
      ...createItemOfType(TrackItemType.ROLEPLAY),
      title: "Spot 2",
      scenarioId: 7,
      roleplaySpot: { continuesEarlier: true },
    };
    expect(serializeItem(item, 1).content).toEqual({ continuesEarlier: true });
    expect(serializeItem({ ...item, roleplaySpot: undefined }, 1).content).toBeUndefined();
  });
});

describe("findEarlierRoleplaySpot", () => {
  const rp = (title: string, scenarioId: number | null) => ({
    type: TrackItemType.ROLEPLAY,
    scenarioId,
    title,
  });
  const quiz = { type: TrackItemType.QUIZ, scenarioId: null, title: "Quiz" };
  const sections = [
    { items: [rp("Spot 1", 7), quiz] },
    { items: [rp("Other client", 9), rp("Spot 2", 7), rp("Spot 3", 7)] },
  ];

  it("finds the nearest earlier spot of the same roleplay, across sections", () => {
    expect(findEarlierRoleplaySpot(sections, 1, 1)).toEqual({
      sectionIndex: 0,
      itemIndex: 0,
      title: "Spot 1",
    });
    expect(findEarlierRoleplaySpot(sections, 1, 2)?.title).toBe("Spot 2");
  });

  it("is null for the first spot, another roleplay, or no roleplay picked", () => {
    expect(findEarlierRoleplaySpot(sections, 0, 0)).toBeNull();
    expect(findEarlierRoleplaySpot(sections, 1, 0)).toBeNull();
    expect(findEarlierRoleplaySpot([{ items: [rp("A", null), rp("B", null)] }], 0, 1)).toBeNull();
  });
});
