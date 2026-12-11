import { describe, expect, it } from "vitest";
import { contextCode, sourceDisplay } from "../sourceRefs";

describe("chunk 10r: a finding's source as people read it", () => {
  it("reads a Context Library ref as its code, linked to the item", () => {
    expect(contextCode("context:fp-0142")).toBe("FP-0142");
    expect(sourceDisplay("context:FP-0142", "Context Library FP-0142: Measure adoption")).toEqual({
      label: "Context Library · FP-0142",
      href: "/context-library?chunk=FP-0142",
    });
  });

  it("keeps every other source as it was", () => {
    expect(sourceDisplay("web:https://a.example", "A page")).toEqual({
      label: "A page",
      href: null,
    });
    expect(sourceDisplay("https://a.example/x", null)).toEqual({
      label: "https://a.example/x",
      href: "https://a.example/x",
    });
    expect(sourceDisplay("bugs:OPP-1", "Bug reports")).toEqual({
      label: "Bug reports",
      href: null,
    });
    expect(sourceDisplay(null, null)).toBeNull();
    expect(contextCode("context:not a code")).toBeNull();
  });
});
