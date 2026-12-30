import { describe, it, expect } from "vitest";

import * as pkg from "../index";

describe("ui-shared index exports", () => {
  it("has nothing left to export: its components live in the design system", () => {
    expect(Object.keys(pkg)).toEqual([]);
  });
});
