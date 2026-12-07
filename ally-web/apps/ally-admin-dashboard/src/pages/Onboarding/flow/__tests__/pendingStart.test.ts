import { beforeEach, describe, expect, it } from "vitest";

import { forgetStart, pendingStart, rememberStart, startPath } from "../pendingStart";

describe("pendingStart", () => {
  beforeEach(() => sessionStorage.clear());

  it("remembers a template or scratch, and forgets it", () => {
    rememberStart("helpline");
    expect(pendingStart()).toBe("helpline");
    rememberStart("scratch");
    expect(pendingStart()).toBe("scratch");
    forgetStart();
    expect(pendingStart()).toBeNull();
  });

  it("ignores anything that is not a tile on the landing page", () => {
    sessionStorage.setItem("ally.assistants.pendingStart", "clinic");
    expect(pendingStart()).toBeNull();
  });

  it("goes to New assistant with the choice made, carrying straight on", () => {
    expect(startPath("/assistants/new", "workshops")).toBe("/assistants/new?start=workshops&go=1");
    expect(startPath("/assistants/new", "scratch")).toBe("/assistants/new?start=scratch&go=1");
  });
});
