import { afterEach, describe, expect, it } from "vitest";

import { practicePath } from "../DebriefCardLinks";

describe("practicePath", () => {
  afterEach(() => sessionStorage.clear());

  it("opens a roleplay on its own page", () => {
    expect(practicePath({ id: 7 })).toBe("/scenario/7");
  });

  it("opens a Lab roleplay on the Lab call screen (after a Lab call, the same roleplay)", () => {
    expect(practicePath({ id: 42, engine: "ROLEPLAY_LAB" })).toBe("/lab-roleplay/42");
  });

  it("opens a course item in the course player, Lab or not", () => {
    sessionStorage.setItem("activeTrackContext", JSON.stringify({ trackId: "t1" }));
    expect(practicePath({ id: 42, trackItemId: "i1", engine: "ROLEPLAY_LAB" })).toBe(
      "/track/t1/item/i1",
    );
  });

  it("opens a chat course item in the chat it was launched from", () => {
    sessionStorage.setItem(
      "activeTrackContext",
      JSON.stringify({ trackId: "t1", itemId: "i1", returnTo: "chat" }),
    );
    expect(practicePath({ id: 42, trackItemId: "i1" })).toBe("/course-chat/t1");
  });
});
