import type { CSSProperties } from "react";

import { FIXED, FIXED_FONT, GOOD_BOTS_SERIF, PRESETS, isPreset } from "./presets";
import { contrastRatio, hexToRgb, isHexColour, rgbToHex } from "../../utils/brandColour";

import type { BotPageBranding } from "../types";
import type { FontId, Mode, PresetId, ThemeChoice } from "./presets";

// By path, not through `@utils`: the bot page must not pull in the dashboard's barrels.

/** Near-black and white: the two text colours a brand colour may carry (ally-be `page-look.ts`). */
export const ON_LIGHT = "#111114";
export const ON_DARK = "#FFFFFF";

/** White or near-black on `hex`, whichever reads at 4.5:1; null when neither does. */
export function textOnColour(hex: string): string | null {
  if (!isHexColour(hex)) return null;
  const white = contrastRatio(hex, ON_DARK);
  const dark = contrastRatio(hex, ON_LIGHT);
  if (white >= 4.5 && white >= dark) return ON_DARK;
  if (dark >= 4.5) return ON_LIGHT;
  if (white >= 4.5) return ON_DARK;
  return null;
}

const towards = (from: string, to: string, t: number): string => {
  const a = hexToRgb(from);
  const b = hexToRgb(to);
  return rgbToHex([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]);
};

/**
 * The brand colour as TEXT (a link, a chip's label, an icon): the owner's colour, nudged toward the
 * page's ink until it reads at 4.5:1 on every surface it sits on. A colour chosen to carry white
 * text (a fill) is often too dark to be read on a dark page.
 */
export function accentAsText(accent: string, surfaces: string[], ink: string): string {
  if (!isHexColour(accent) || !isHexColour(ink)) return accent;
  const reads = (c: string) => surfaces.every(s => contrastRatio(c, s) >= 4.5);
  for (let step = 0; step <= 20; step += 1) {
    const c = step === 0 ? accent : towards(accent, ink, step * 0.05);
    if (reads(c)) return c;
  }
  return ink;
}

/**
 * The brand colour under the pointer: a little away from the text it carries (darker under white
 * text, lighter under dark text), so the text still reads at 4.5:1. The colour itself when that
 * cannot be had.
 */
export function accentHover(accent: string, onAccent: string): string {
  if (!isHexColour(accent) || !isHexColour(onAccent)) return accent;
  const hover = towards(accent, onAccent.toUpperCase() === ON_DARK ? "#000000" : "#FFFFFF", 0.15);
  return contrastRatio(hover, onAccent) >= 4.5 ? hover : accent;
}

/** The Good Bots look every bot page uses: the warm preset, in its serif. */
export const GOOD_BOTS_PRESET: PresetId = "warm";
export const GOOD_BOTS_FONT: FontId = "classic";

/**
 * The Good Bots design system as a visitor sees it (tokens.css `.ally-gb`): ivory ground, slate ink,
 * one clay accent, Newsreader throughout, square corners. Builders change the accent, logo and cover.
 */
export const GOOD_BOTS_ACCENT = "#A5522F";
const GOOD_BOTS_LIGHT = {
  bg: "#FAF9F5",
  surface: "#FFFFFF",
  ink: "#141413",
  muted: "#5F5E57",
  line: "#E3DACC",
  lineStrong: "#C9C5B8",
  tint: "#F0EEE6",
  tintInk: "#141413",
};

export interface ResolvedLook {
  preset: PresetId;
  font: FontId;
  theme: ThemeChoice;
  mode: Mode;
  accent: string;
  onAccent: string;
}

/**
 * The look to draw, from what ally-be sent. A server from before CP1 sends only the accent and the
 * logo: that is Minimal, light, with the stored colour (already corrected for white text).
 */
export function resolveLook(
  branding: BotPageBranding,
  deviceDark = false,
  visitorMode?: Mode,
): ResolvedLook {
  const look = branding.look;
  // One design system for every web bot: the Good Bots look. Builders choose their colour, logo,
  // cover and words, not the preset or the font; whatever an older page stored for those is ignored.
  const preset: PresetId = GOOD_BOTS_PRESET;
  const accentRaw = look?.accent ?? branding.accentColour;
  // A colour that is just some old preset's default was never the builder's choice: it gets the
  // Good Bots colour. Any other colour is theirs.
  const isOldDefault =
    isHexColour(accentRaw) &&
    Object.values(PRESETS).some(p => p.accent.toUpperCase() === accentRaw.toUpperCase());
  const accent = isHexColour(accentRaw) && !isOldDefault ? accentRaw : GOOD_BOTS_ACCENT;
  // A page with no preset was saved before CP1: light, whatever stale theme it still sends
  // (ally-be reads it the same way).
  const theme: ThemeChoice =
    isPreset(look?.preset) && (look?.theme === "dark" || look?.theme === "auto")
      ? look.theme
      : "light";
  // The owner's theme is the default; a visitor who picked light or dark themselves keeps their pick.
  const mode: Mode = visitorMode ?? (theme === "auto" ? (deviceDark ? "dark" : "light") : theme);
  return {
    preset,
    font: GOOD_BOTS_FONT,
    theme,
    mode,
    accent,
    onAccent:
      (isHexColour(look?.onAccent) ? look!.onAccent : null) ?? textOnColour(accent) ?? ON_DARK,
  };
}

/**
 * The visitor surface's attributes: the preset's colours for the mode, the brand colour and the
 * text on it, the font, corners, and the fixed crisis and notice colours (`--bp-crisis-*`, which no
 * preset or owner setting touches). Inline variables win over the v2 tokens' `.brand-surface`.
 */
export function lookProps(
  branding: BotPageBranding,
  deviceDark = false,
  visitorMode?: Mode,
): {
  style: CSSProperties;
  "data-theme": Mode;
  "data-preset": PresetId;
  "data-head": string;
} {
  const r = resolveLook(branding, deviceDark, visitorMode);
  const p = PRESETS[r.preset];
  // Light is the Good Bots palette; dark keeps the preset's dark palette until the system has one.
  const c = r.mode === "light" ? GOOD_BOTS_LIGHT : p.dark;
  const f = { head: GOOD_BOTS_SERIF, body: GOOD_BOTS_SERIF };
  const fx = FIXED[r.mode];
  // The brand colour is the fill of buttons; as text (links, chips, icons) it is nudged to read.
  const accentText = accentAsText(r.accent, [c.surface, c.bg, c.tint], c.ink);
  const vars: Record<string, string> = {
    "--brand-bg": c.bg,
    "--brand-surface": c.surface,
    "--brand-surface-2": c.bg,
    "--brand-ink": c.ink,
    "--brand-muted": c.muted,
    "--brand-line": c.line,
    "--brand-border": c.line,
    "--brand-line-strong": c.lineStrong,
    "--brand-tint": c.tint,
    "--brand-tint-ink": c.tintInk,
    "--brand-accent": r.accent,
    "--brand-accent-text": accentText,
    "--brand-on-accent": r.onAccent,
    // The design system's own names, so library components wear this bot's colours.
    "--ds-paper": c.bg,
    "--ds-surface": c.surface,
    "--ds-sunken": c.tint,
    "--ds-ink": c.ink,
    "--ds-ink-2": c.ink,
    "--ds-muted": c.muted,
    "--ds-line": c.line,
    "--ds-line-strong": c.lineStrong,
    "--ds-accent": r.accent,
    "--ds-accent-hover": accentHover(r.accent, r.onAccent),
    "--ds-accent-text": accentText,
    "--ds-accent-text-hover": accentText,
    "--ds-accent-soft": c.tint,
    "--ds-on-accent": r.onAccent,
    "--bp-accent": r.accent,
    "--bp-on-accent": r.onAccent,
    "--brand-heading": f.head,
    "--brand-heading-weight": "500",
    "--ally-font-ui": f.body,
    "--ally-font-display": f.head,
    "--bp-radius": "0px",
    "--bp-focus": r.mode === "dark" ? "#9DB4FF" : "#2A2AA8",
    "--bp-crisis-bg": fx.cBg,
    "--bp-crisis-border": fx.cBorder,
    "--bp-crisis-title": fx.cTitle,
    "--bp-crisis-ink": fx.cInk,
    "--bp-crisis-font": FIXED_FONT,
    "--bp-notice-bg": fx.nBg,
    "--bp-notice-ink": fx.nInk,
    "--bp-notice-line": fx.nLine,
  };
  return {
    style: { ...(vars as CSSProperties), colorScheme: r.mode },
    "data-theme": r.mode,
    "data-preset": r.preset,
    "data-head": "line",
  };
}
