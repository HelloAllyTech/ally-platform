import type { CSSProperties } from "react";

import { lookProps } from "./look/style";

import type { BotPageBranding } from "./types";

// By path, not through `@utils`: the bot page must not pull in the dashboard's barrels.

/**
 * The visitor surface's attributes (chunk 20d; CP1): the preset's colours for light or dark, the
 * brand colour and the text on it, the font, the corners and the top bar's style, plus the fixed
 * crisis and notice colours. `deviceDark` matters only for a look that follows the device.
 */
export function surfaceProps(
  branding: BotPageBranding,
  deviceDark = false,
  visitorMode?: "light" | "dark",
): ReturnType<typeof lookProps> {
  return lookProps(branding, deviceDark, visitorMode);
}

/** The look's font variables: the owner's choice of typeface, set inline by `lookProps`. */
const OWNER_FONT_VARS = ["--ally-font-ui", "--ally-font-display", "--brand-heading"] as const;

/**
 * `surfaceProps` for a visitor surface previewed inside a builder screen: the owner's colours and
 * corners, but the design system's typeface, never the owner's font. Their font stays on the page
 * their visitors open. Pair it with the `brand-surface--in-builder` class (components/v2/core).
 */
export function builderSurfaceProps(
  branding: BotPageBranding,
  deviceDark = false,
): ReturnType<typeof lookProps> {
  const props = surfaceProps(branding, deviceDark);
  const style: Record<string, unknown> = { ...props.style };
  for (const name of OWNER_FONT_VARS) delete style[name];
  return { ...props, style: style as CSSProperties };
}

/** "Sunrise Mind" → "SM": the assistant's avatar when the owner gave none. */
export const initials = (name: string): string =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map(word => [...word][0]?.toUpperCase() ?? "")
    .join("") || "?";
