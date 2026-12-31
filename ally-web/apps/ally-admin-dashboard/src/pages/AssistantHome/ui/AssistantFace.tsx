import React from "react";

import "./face.css";

/** The organisation's colour, readable behind white text; the page's accent when there's none yet. */
const FALLBACK = "var(--ds-accent)";

/** A colour from `#rgb`/`#rrggbb`, or null. */
const hex = (value: string | null | undefined): string | null =>
  value && /^#(?:[0-9a-f]{3}){1,2}$/i.test(value.trim()) ? value.trim() : null;

/**
 * UX2 (§7): "The assistant has a face." Its initial in the organisation's colour (the logo when
 * there is one), so the owner sees *their* helper, not a form. Decorative: the name next to it
 * carries the meaning.
 */
export const AssistantAvatar: React.FC<{
  name: string;
  colour?: string | null;
  logo?: string | null;
  size?: number;
  /** "accent": the page's own accent (the Good Bots palette) in place of the organisation's colour. */
  tone?: "accent";
}> = ({ name, colour, logo, size = 44, tone }) => {
  const initial = (name.trim().match(/[\p{L}\p{N}]/u)?.[0] ?? "?").toUpperCase();
  return logo ? (
    <img
      className="ally-face__avatar ally-face__avatar--logo"
      src={logo}
      alt=""
      aria-hidden="true"
      width={size}
      height={size}
    />
  ) : (
    <span
      className={`ally-face__avatar${tone === "accent" ? " ally-face__avatar--accent" : ""}`}
      aria-hidden="true"
      style={{
        width: size,
        height: size,
        fontSize: Math.round(size * 0.45),
        background: tone === "accent" ? undefined : (hex(colour) ?? FALLBACK),
      }}
    >
      {initial}
    </span>
  );
};

/** The greeting under the name, quoted, one line. */
export const AssistantGreeting: React.FC<{ text?: string | null }> = ({ text }) =>
  text?.trim() ? (
    <p className="ally-face__greeting ds-type-body-compact" data-testid="assistant-greeting">
      “{text.trim()}”
    </p>
  ) : null;
