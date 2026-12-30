import { describe, expect, it } from "vitest";

import { ROUTES } from "../../../constants/common";
import { decodeQueueState, encodeQueueState } from "../utils/queueState";
import { displayCode, displayCodesIn, sameCode, storedCode } from "../access/ideaCode";

describe("idea codes (US-04): shown as IDEA-nnnn, OPP-nnnn still works", () => {
  it("shows the stored code as IDEA-nnnn", () => {
    expect(displayCode("OPP-0388")).toBe("IDEA-0388");
    expect(displayCode("BUG-7")).toBe("BUG-7");
    expect(displayCode(null)).toBeNull();
    expect(displayCodesIn("Couldn't review OPP-0001, OPP-0022")).toBe(
      "Couldn't review IDEA-0001, IDEA-0022",
    );
  });
  it("reads either form, typed or from a link, as the stored code", () => {
    expect(storedCode("IDEA-388")).toBe("OPP-0388");
    expect(storedCode("opp-0388")).toBe("OPP-0388");
    expect(storedCode("388")).toBe("OPP-0388");
    expect(storedCode("hello")).toBeNull();
    expect(sameCode("IDEA-0388", "OPP-388")).toBe(true);
  });
  it("writes links with IDEA- and opens an old OPP- link as the same idea", () => {
    expect(ROUTES.ROADMAP_IDEA("OPP-0388")).toBe("/roadmap/i/IDEA-0388");
    const fromOld = decodeQueueState(new URLSearchParams("view=all&open=OPP-0388"));
    const fromNew = decodeQueueState(new URLSearchParams("view=all&open=IDEA-0388"));
    expect(fromOld.open).toBe("OPP-0388");
    expect(fromNew.open).toBe("OPP-0388");
    expect(encodeQueueState(fromNew).get("open")).toBe("IDEA-0388");
  });
});
