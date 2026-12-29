import { describe, expect, it } from "vitest";

import { contrastRatio } from "../../utils/brandColour";
import {
  ON_DARK,
  ON_LIGHT,
  accentAsText,
  accentHover,
  lookProps,
  textOnColour,
} from "../look/style";

import type { BotPageBranding } from "../types";

const DARK_SURFACES = ["#1A201D", "#101412", "#1F2B25"];
const INK = "#EEF2EF";

describe("the brand colour as text", () => {
  it("leaves a colour that already reads", () => {
    expect(accentAsText("#9DB4FF", DARK_SURFACES, INK)).toBe("#9DB4FF");
  });

  it.each(["#B5431F", "#A5522F", "#264D8E", "#7A1F3D", "#0B6E4F"])(
    "lightens %s until it reads at 4.5:1 on a dark page",
    accent => {
      const text = accentAsText(accent, DARK_SURFACES, INK);
      for (const surface of DARK_SURFACES) {
        expect(contrastRatio(text, surface)).toBeGreaterThanOrEqual(4.5);
      }
    },
  );

  it("moves a colour as far as it must toward the page's ink, and no further", () => {
    const text = accentAsText("#000000", ["#000000"], "#FFFFFF");
    expect(contrastRatio(text, "#000000")).toBeGreaterThanOrEqual(4.5);
    expect(text).not.toBe("#FFFFFF");
  });
});

describe("the brand colour under the pointer", () => {
  it.each(["#B5431F", "#A5522F", "#264D8E", "#F2C14E", "#8FB0EA"])(
    "keeps the text on %s readable",
    accent => {
      const on = textOnColour(accent) ?? ON_DARK;
      expect(contrastRatio(accentHover(accent, on), on)).toBeGreaterThanOrEqual(4.5);
    },
  );

  it("goes darker under white text and lighter under dark text", () => {
    expect(contrastRatio(accentHover("#B5431F", ON_DARK), "#000000")).toBeLessThan(
      contrastRatio("#B5431F", "#000000"),
    );
    expect(contrastRatio(accentHover("#F2C14E", ON_LIGHT), ON_LIGHT)).toBeGreaterThan(
      contrastRatio("#F2C14E", ON_LIGHT),
    );
  });
});

describe("a dark page", () => {
  const branding = {
    accentColour: "#B5431F",
    look: { preset: "warm", theme: "dark", accent: "#B5431F" },
  } as unknown as BotPageBranding;

  it("hands the library a link colour that reads on its dark surface", () => {
    const style = lookProps(branding).style as Record<string, string>;
    expect(contrastRatio(style["--ds-accent-text"], style["--ds-surface"])).toBeGreaterThanOrEqual(
      4.5,
    );
    // The fill keeps the owner's colour.
    expect(style["--ds-accent"]).toBe("#B5431F");
  });
});
