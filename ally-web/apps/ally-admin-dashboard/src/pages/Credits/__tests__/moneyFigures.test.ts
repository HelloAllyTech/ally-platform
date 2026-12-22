import { describe, expect, it } from "vitest";

import { money, moneyMicros, plural } from "../format";

/** MESH3-FX E: one formatter for every estimate and actual cost. */
describe("money, with significant figures", () => {
  it("never reads a small cost as $0.0000", () => {
    expect(moneyMicros(141)).toBe("$0.00014");
    expect(moneyMicros(43)).toBe("under $0.0001");
    expect(moneyMicros(3_600)).toBe("$0.0036");
    expect(moneyMicros(450)).toBe("$0.00045");
  });

  it("keeps dollars and cents above a cent, and $0.00 for nothing", () => {
    expect(money(20)).toBe("$20.00");
    expect(money(0.5)).toBe("$0.50");
    expect(money(0)).toBe("$0.00");
    expect(money(null)).toBe("—");
  });

  it("writes counts with English plurals", () => {
    const forms = { one: "{n} bot", other: "{n} bots" };
    expect(plural(1, forms)).toBe("1 bot");
    expect(plural(0, forms)).toBe("0 bots");
    expect(plural(1200, forms)).toBe("1,200 bots");
  });
});
