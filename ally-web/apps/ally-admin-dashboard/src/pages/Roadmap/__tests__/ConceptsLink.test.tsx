import { describe, expect, it } from "vitest";

import { CONCEPTS_WIKI_URL } from "../components/ConceptsLink";

describe("CONCEPTS_WIKI_URL", () => {
  it("is the live Core Concepts wiki page", () => {
    expect(CONCEPTS_WIKI_URL).toBe("https://tech.helloally.ai/#/wiki/platform/concepts.md");
  });
});
