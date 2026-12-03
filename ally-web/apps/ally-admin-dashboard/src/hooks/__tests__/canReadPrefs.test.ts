import { describe, expect, it } from "vitest";

import { Permissions } from "@constants";

import { canReadPrefs } from "../canReadPrefs";

/** FX1 P9 (TF2): an assistant's owner got a 403 on preferences on every page. */
describe("canReadPrefs", () => {
  it("asks only with the preference permission", () => {
    expect(canReadPrefs([Permissions.VIEW_USER_PREFERENCES])).toBe(true);
    expect(canReadPrefs(["view:chatbots"])).toBe(false);
    expect(canReadPrefs(undefined)).toBe(false);
  });
});
