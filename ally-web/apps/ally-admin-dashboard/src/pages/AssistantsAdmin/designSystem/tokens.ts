/**
 * The design tokens, named. Values are NOT stored here: the showcase reads each one live from the
 * computed style of the look being shown, so editing `components/v2/core/tokens.css` changes this
 * page too. This file only says which tokens exist and what each is for.
 */
export interface TokenDef {
  name: string;
  use: string;
}

export const COLOUR_TOKENS: TokenDef[] = [
  { name: "--ally-bg", use: "Page ground" },
  { name: "--ally-surface", use: "Cards, inputs, bubbles" },
  { name: "--ally-surface-2", use: "Quiet panels, hover fills" },
  { name: "--ally-sunken", use: "Wells, skeletons, tracks" },
  { name: "--ally-line", use: "Dividers, card borders" },
  { name: "--ally-line-strong", use: "Outlines, inactive controls" },
  { name: "--ally-ink", use: "Text, primary buttons" },
  { name: "--ally-ink-2", use: "Secondary text" },
  { name: "--ally-muted", use: "Labels, captions" },
  { name: "--ally-accent", use: "The one accent: emphasis, focus, CTA" },
  { name: "--ally-accent-soft", use: "Accent tint behind selected rows" },
  { name: "--ally-on-accent", use: "Text on the accent" },
  { name: "--ally-good", use: "Live, success text" },
  { name: "--ally-good-bg", use: "Success fill" },
  { name: "--ally-warn", use: "In-progress, caution text" },
  { name: "--ally-warn-bg", use: "Caution fill" },
  { name: "--ally-info", use: "Informational text" },
  { name: "--ally-info-bg", use: "Informational fill" },
  { name: "--ally-danger", use: "Errors, destructive actions" },
];

export const SHAPE_TOKENS: TokenDef[] = [
  { name: "--ally-radius-xs", use: "Key caps, skeletons, small inner parts" },
  { name: "--ally-radius-sm", use: "Buttons, chips' inner parts" },
  { name: "--ally-radius-md", use: "Inputs, bubbles" },
  { name: "--ally-radius-lg", use: "Cards" },
  { name: "--ally-radius-xl", use: "Large panels, sheets" },
  { name: "--ally-shadow-hover", use: "Hover lift" },
  { name: "--ally-shadow-float", use: "Menus, toasts" },
];

export const TYPE_TOKENS: TokenDef[] = [
  { name: "--ally-font-serif", use: "The one typeface. Display, UI and label all point at it" },
  { name: "--ally-font-display", use: "Headlines (.ally-display)" },
  { name: "--ally-font-ui", use: "Body and controls" },
  { name: "--ally-font-label", use: "Eyebrows and key caps (.ally-label)" },
  { name: "--ally-font-mono", use: "Code, URLs and IDs: the only non-serif" },
];

/** The type roles, each a class in `components/v2/core/core.css`. The showcase draws them live. */
export const TYPE_ROLES: { cls: string; use: string }[] = [
  { cls: "ally-display", use: "Page and hero headlines" },
  { cls: "ally-heading", use: "Section and card headings" },
  { cls: "ally-body", use: "Paragraphs and answers" },
  { cls: "ally-small", use: "Captions and helper text" },
  { cls: "ally-label", use: "Eyebrows and key caps" },
];

/**
 * The one look every builder-facing and bot-user-facing Good Bots screen wears. The Good Bots admin
 * hub that hosts this tab is Ally staff tooling and stays Carbon; it is not part of this system.
 * The visitor's bot page uses these same token names, mapped onto the owner's brand colours.
 */
export const GOOD_BOTS_LOOK = "ally-v2 ally-gb";
