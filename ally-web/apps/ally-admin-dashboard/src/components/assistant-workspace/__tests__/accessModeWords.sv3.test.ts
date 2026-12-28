import { describe, expect, it } from "vitest";
import { showFieldValue } from "../fieldValue";

// SV3-29 (E-13): the Waiting list said "Was: invite / Waiting: public".
describe("SV3-29 showFieldValue", () => {
  it("says who can chat in words", () => {
    expect(showFieldValue("accessMode", "invite")).toBe("Only people you invite");
    expect(showFieldValue("accessMode", "public")).toBe("Anyone with the link");
  });

  it("leaves other values as they are", () => {
    expect(showFieldValue("name", "MT Sakhi")).toBe("MT Sakhi");
    expect(showFieldValue(undefined, null)).toBe("—");
  });
});
