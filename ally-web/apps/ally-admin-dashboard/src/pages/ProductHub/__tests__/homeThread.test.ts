import { describe, expect, it } from "vitest";

import { dropIdeaTurns } from "../home/HubHome";

/** Hub-fixes 12-10: a deleted idea's card leaves Home's thread (kept in sessionStorage). */
describe("Home thread", () => {
  it("drops only the turns whose captured idea was deleted", () => {
    const turn = (id: string | null) => ({
      words: id ?? "a question",
      result: { capture: id ? { idea: { id } } : null },
    });
    const out = dropIdeaTurns([turn("a"), turn(null), turn("b"), turn("a")], "a");
    expect(out.map(t => t.words)).toEqual(["a question", "b"]);
  });
});
