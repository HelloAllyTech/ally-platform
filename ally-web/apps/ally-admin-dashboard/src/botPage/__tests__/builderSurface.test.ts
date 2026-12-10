import { describe, expect, it } from "vitest";

import { builderSurfaceProps, surfaceProps } from "../theme";

import type { BotPageBranding } from "../types";

const branding = { accentColour: "#0F766E" } as BotPageBranding;

describe("builderSurfaceProps", () => {
  it("keeps the owner's colours and corners but never their typeface", () => {
    const owner = surfaceProps(branding).style as Record<string, unknown>;
    const builder = builderSurfaceProps(branding).style as Record<string, unknown>;
    // The page itself sets the owner's font inline...
    expect(owner["--ally-font-ui"]).toBeTruthy();
    // ...and the builder's preview of it does not.
    for (const name of ["--ally-font-ui", "--ally-font-display", "--brand-heading"]) {
      expect(name in builder).toBe(false);
    }
    expect(builder["--brand-bg"]).toBe(owner["--brand-bg"]);
    expect(builder["--bp-accent"]).toBe(owner["--bp-accent"]);
    expect(builder["--bp-radius"]).toBe(owner["--bp-radius"]);
  });

  it("does not change the page's own props", () => {
    builderSurfaceProps(branding);
    expect(
      (surfaceProps(branding).style as Record<string, unknown>)["--ally-font-ui"],
    ).toBeTruthy();
  });
});
