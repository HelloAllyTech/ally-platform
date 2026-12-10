import React from "react";

import { readFileSync } from "node:fs";
import { join } from "node:path";

import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { COMPONENTS } from "../registry";

const V2 = join(__dirname, "../../../../components/v2");

/** Names exported by the two barrels, read from source so a new export can't be missed. */
const exported = (): string[] => {
  const names = new Set<string>();
  for (const file of ["index.ts", "core/index.ts"]) {
    const src = readFileSync(join(V2, file), "utf8");
    for (const m of src.matchAll(/export\s+(type\s+)?\{([^}]+)\}/g)) {
      if (m[1]) continue;
      m[2].split(",").forEach(n => {
        const name =
          n
            .trim()
            .split(/\s+as\s+/)
            .pop() ?? "";
        if (/^[A-Z]/.test(name)) names.add(name);
      });
    }
  }
  return [...names];
};

// Not visual components: hooks, constants and helpers live in the same barrel.
const NOT_COMPONENTS = new Set(["AUTO_ADVANCE_MS", "TOAST_MS", "SPLIT_MIN_WIDTH"]);

describe("design-system registry", () => {
  it("lists every component exported from components/v2", () => {
    // Only the v2 entries count: a shared entry with the same name (a Tailwind `Button`) must not
    // stand in for the v2 one.
    const listed = new Set(COMPONENTS.filter(c => !c.file).map(c => c.name));
    const missing = exported().filter(n => !NOT_COMPONENTS.has(n) && !listed.has(n));
    expect(
      missing,
      "Add each to COMPONENTS in designSystem/registry.tsx so it shows on the Design system tab.",
    ).toEqual([]);
  });

  it("gives every entry without a sample a place to see it", () => {
    expect(COMPONENTS.filter(c => !c.sample && !c.usedIn).map(c => c.name)).toEqual([]);
  });

  it.each(COMPONENTS.filter(c => c.sample).map(c => [c.name, c.sample!] as const))(
    "renders the %s sample",
    (_name, Sample) => {
      const { container } = render(<Sample />);
      expect(container.firstChild).not.toBeNull();
    },
  );
});
