import { beforeEach, describe, expect, it } from "vitest";

import { forgetStart, pendingStart, rememberStart, startPath } from "../pendingStart";

describe("pendingStart", () => {
  beforeEach(() => sessionStorage.clear());

  it("remembers a real card and forgets it", () => {
    rememberStart("support");
    expect(pendingStart()).toBe("support");
    forgetStart();
    expect(pendingStart()).toBeNull();
  });

  it("ignores anything that is not a card", () => {
    sessionStorage.setItem("ally.assistants.pendingStart", "customers");
    expect(pendingStart()).toBeNull();
  });

  it("carries on at once for one example or scratch; asks for the closest otherwise", () => {
    expect(startPath("/assistants/new", "services")).toBe("/assistants/new?group=services&go=1");
    expect(startPath("/assistants/new", "scratch")).toBe("/assistants/new?group=scratch&go=1");
    expect(startPath("/assistants/new", "support")).toBe("/assistants/new?group=support");
  });
});
