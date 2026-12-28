import { describe, expect, it } from "vitest";

import { groupDecimals, moneyAt, moneyBreakdown } from "../format";

/** FX21 TA-28: figures shown side by side share their decimals and add up as shown. */
describe("money shown side by side", () => {
  it("uses two decimals unless a non-zero figure is under a cent", () => {
    expect(groupDecimals([4, 1, 3])).toBe(2);
    expect(groupDecimals([0.02, 0, 0.02])).toBe(2);
    expect(groupDecimals([0.02, 0.0145, 0.0043])).toBe(4);
    expect(groupDecimals([null, undefined, Number.NaN])).toBe(2);
  });

  it("writes an amount at fixed decimals, and a tiny one as 'under'", () => {
    expect(moneyAt(0.02, 4)).toBe("$0.0200");
    expect(moneyAt(1234.5, 2)).toBe("$1,234.50");
    expect(moneyAt(0, 4)).toBe("$0.0000");
    expect(moneyAt(0.00003, 4)).toBe("under $0.0001");
    expect(moneyAt(null, 2)).toBe("—");
  });

  it("the test's card: $0.02 set aside no longer reads 'Used $0.01 · Left $0.0043'", () => {
    // 0.02 − 0.0145 used − 0.0012 held = 0.0043 left.
    const f = moneyBreakdown(0.02, [0.0145, 0.0012], 0.0043);
    expect(f).toEqual({ total: "$0.0200", parts: ["$0.0145", "$0.0012"], left: "$0.0043" });
  });

  it("Left is the set-aside less the parts, as rounded, so the line adds up", () => {
    // Micros that round badly one by one: 5 − 1.234 − 0.333 = 3.433.
    const f = moneyBreakdown(5, [1.234, 0.333], 3.433);
    expect(f.parts).toEqual(["$1.23", "$0.33"]);
    expect(f.left).toBe("$3.44"); // 5.00 − 1.23 − 0.33, not 3.43
    const g = moneyBreakdown(0.020001, [0.014549, 0.001249], 0.004203);
    expect(g.left).toBe("$0.0043");
  });

  it("keeps Left at $0 when nothing is left, even after an overspend", () => {
    expect(moneyBreakdown(2, [2.4, 0], 0).left).toBe("$0.00");
    expect(moneyBreakdown(0.02, [0.019, 0.002], 0).left).toBe("$0.0000");
  });
});
