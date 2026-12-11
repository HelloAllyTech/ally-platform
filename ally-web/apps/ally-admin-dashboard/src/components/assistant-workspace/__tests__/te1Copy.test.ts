import { readFileSync } from "fs";
import { resolve } from "path";

import { describe, expect, it } from "vitest";

import { TE1_COPY } from "../te1/copy";

/** TE1's owner words are the approved texts (TEXTS-TE1.md, Stop 5), word for word. */
const TEXTS = readFileSync(
  resolve(__dirname, "../../../../../../../docs/agents-v2/TEXTS-TE1.md"),
  "utf8",
);

/** `{anything}` → `{}`, so a placeholder's name in code needn't match its description there. */
const plain = (text: string) => text.replace(/\{[^}]*\}/g, "{}");

const strings = (value: unknown): string[] =>
  typeof value === "string"
    ? [value]
    : value && typeof value === "object"
      ? Object.values(value).flatMap(strings)
      : [];

describe("TE1 owner copy", () => {
  it.each(strings(TE1_COPY))("is the approved text: %s", line => {
    // A line that is itself a `{…}` part there (", including someone at risk") is matched as is.
    expect(TEXTS.includes(line) || plain(TEXTS).includes(plain(line))).toBe(true);
  });

  it("says good bot to owners, never assistant", () => {
    expect(strings(TE1_COPY).filter(line => /\bassistant\b/i.test(line))).toEqual([]);
  });
});
