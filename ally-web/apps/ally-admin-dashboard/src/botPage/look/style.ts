import type { CSSProperties } from "react";

import { FIXED, FIXED_FONT, FONTS, PRESETS, isFont, isPreset } from "./presets";
import { contrastRatio, isHexColour } from "../../utils/brandColour";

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
export function resolveLook(branding: BotPageBranding, deviceDark = false): ResolvedLook {
  const look = branding.look;
  const preset: PresetId = isPreset(look?.preset) ? look!.preset! : "minimal";
  const accentRaw = look?.accent ?? branding.accentColour;
  const accent = isHexColour(accentRaw) ? accentRaw : PRESETS[preset].accent;
  // A page with no preset was saved before CP1: light, whatever stale theme it still sends
  // (ally-be reads it the same way).
  const theme: ThemeChoice =
    isPreset(look?.preset) && (look?.theme === "dark" || look?.theme === "auto")
      ? look.theme
      : "light";
  const mode: Mode = theme === "auto" ? (deviceDark ? "dark" : "light") : theme;
  return {
    preset,
    font: isFont(look?.font) ? look!.font! : PRESETS[preset].font,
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
): {
  style: CSSProperties;
  "data-theme": Mode;
  "data-preset": PresetId;
  "data-head": string;
} {
  const r = resolveLook(branding, deviceDark);
  const p = PRESETS[r.preset];
  const c = p[r.mode];
  const f = FONTS[r.font];
  const fx = FIXED[r.mode];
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
    "--brand-on-accent": r.onAccent,
    "--bp-accent": r.accent,
    "--bp-on-accent": r.onAccent,
    "--brand-heading": f.head,
    "--brand-heading-weight": String(p.headWeight),
    "--ally-font-ui": f.body,
    "--ally-font-display": f.head,
    "--bp-radius": `${p.radius}px`,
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
    "data-head": p.head,
  };
}
