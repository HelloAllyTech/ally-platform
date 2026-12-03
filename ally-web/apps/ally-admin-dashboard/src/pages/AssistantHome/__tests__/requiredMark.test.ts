import { readFileSync } from "fs";
import { resolve } from "path";

import { describe, expect, it } from "vitest";

import { USER_LISTS } from "../copy/userLists";
import { UX3_COPY } from "../copy/ux3";

/** FX1 U26 (TF2): the list entry form showed "Name NEEDED". */
describe("a required detail", () => {
  it('reads "Name · required", in its own case', () => {
    expect(USER_LISTS.form.needed).toBe("· required");
    expect(UX3_COPY.plural.required).toBe("· required");
    const css = readFileSync(resolve(__dirname, "../userLists/lists.css"), "utf8");
    const rule = css.slice(css.indexOf(".ally-lists__needed"));
    expect(rule.slice(0, rule.indexOf("}"))).not.toMatch(/text-transform:\s*uppercase/);
  });
});
