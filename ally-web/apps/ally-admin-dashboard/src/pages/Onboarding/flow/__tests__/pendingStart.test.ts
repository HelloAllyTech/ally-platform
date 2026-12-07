import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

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

  it("carries on at once for scratch; asks for the closest on a card with several", () => {
    expect(startPath("/assistants/new", "scratch")).toBe("/assistants/new?group=scratch&go=1");
    expect(startPath("/assistants/new", "support")).toBe("/assistants/new?group=support");
    // NP1 put Workshops and events beside Services, so that card asks too.
    expect(startPath("/assistants/new", "services")).toBe("/assistants/new?group=services");
  });

  describe("a card with one example", () => {
    afterEach(() => {
      vi.doUnmock("../groups");
      vi.resetModules();
    });

    it("carries on at once", async () => {
      vi.resetModules();
      vi.doMock("../groups", async importOriginal => {
        const real = await importOriginal<typeof import("../groups")>();
        return { ...real, GROUPS: [{ ...real.GROUPS[1], templates: ["services"] }] };
      });
      const { startPath: path } = await import("../pendingStart");
      expect(path("/assistants/new", "services")).toBe("/assistants/new?group=services&go=1");
    });
  });
});
