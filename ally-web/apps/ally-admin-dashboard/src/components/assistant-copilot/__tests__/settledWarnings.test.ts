import { describe, expect, it } from "vitest";

import { settledWarnings } from "../settledWarnings";

const turn = (id: string, over: Record<string, unknown> = {}) => ({
  id,
  role: "assistant",
  receipt: { warnings: [] as unknown[] },
  ...over,
});
const warned = (id: string) => turn(id, { receipt: { warnings: ["didn't say why"] } });

/** FX17 F2 (CL-11): a warning goes once a later turn finished cleanly. */
describe("settledWarnings", () => {
  it("keeps the latest turn's warnings", () => {
    expect(settledWarnings([turn("a"), warned("b")]).size).toBe(0);
  });

  it("settles a warning once a later turn is clean", () => {
    expect([...settledWarnings([warned("a"), { id: "u", role: "user" }, turn("b")])]).toEqual([
      "a",
    ]);
  });

  it("a later failed or still-streaming turn settles nothing", () => {
    expect(settledWarnings([warned("a"), turn("b", { error: "x" })]).size).toBe(0);
    expect(settledWarnings([warned("a"), turn("b", { isStreaming: true })]).size).toBe(0);
  });

  it("a later turn with warnings of its own settles nothing", () => {
    expect(settledWarnings([warned("a"), warned("b")]).size).toBe(0);
  });
});
