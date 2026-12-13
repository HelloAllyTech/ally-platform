import { describe, expect, it } from "vitest";

import { SAFETY_PRIVACY_COPY } from "../../../pages/AssistantHome/copy/safetyPrivacy";
import { WS } from "../copy";

/**
 * RX1 C5: "Who it serves" (the interview's free-text answer) and the age setting (adults, or
 * people who may be under 18) are two settings. One label for both made "Who will use it: Not
 * said yet" read as if the interview's answer was lost.
 */
describe("audience labels (RX1 C5)", () => {
  it("the age setting has a name of its own, wherever it is shown", () => {
    const serves = WS.essentials.audience;
    const age = [SAFETY_PRIVACY_COPY.audience.label, WS.goLiveItems.audience_age];
    for (const label of age) {
      expect(label).not.toBe(serves);
      expect(label).not.toMatch(/who (it serves|will use it)/i);
    }
    expect(new Set(age).size).toBe(1);
  });
});
