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
): ReturnType<typeof lookProps> {
  return lookProps(branding, deviceDark);
}

/** "Sunrise Mind" → "SM": the assistant's avatar when the owner gave none. */
export const initials = (name: string): string =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map(word => [...word][0]?.toUpperCase() ?? "")
    .join("") || "?";
