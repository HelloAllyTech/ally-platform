/**
 * The eight annotation label swatches, mirroring `AnnotationSwatch` in ally-be.
 *
 * Each value is a CSS variable from the design system's `artifact-*` tokens, so an author and a
 * learner see the same colour in every app and theme. Used in inline styles because the swatch is
 * chosen by data at run time.
 *
 * Colour is never the only signal: every mark also carries its label's text, and reveal states
 * carry a word ("Found" / "Missed" / "Not here").
 */
export type ArtifactSwatch =
  | "amber"
  | "teal"
  | "violet"
  | "rose"
  | "blue"
  | "green"
  | "orange"
  | "slate";

export interface SwatchTokens {
  /** The solid dot / chip fill. */
  solid: string;
  /** Row background when a unit carries this label. */
  tint: string;
  /** Row border when a unit carries this label. */
  border: string;
  /** Text colour on the tint, contrast-checked against `tint` at AA. */
  text: string;
}

const swatch = (name: ArtifactSwatch): SwatchTokens => ({
  solid: `var(--ds-artifact-${name}-solid)`,
  tint: `var(--ds-artifact-${name}-tint)`,
  border: `var(--ds-artifact-${name}-border)`,
  text: `var(--ds-artifact-${name}-text)`,
});

export const ARTIFACT_SWATCH_ORDER: ArtifactSwatch[] = [
  "amber",
  "teal",
  "violet",
  "rose",
  "blue",
  "green",
  "orange",
  "slate",
];

export const ARTIFACT_SWATCHES = Object.fromEntries(
  ARTIFACT_SWATCH_ORDER.map(name => [name, swatch(name)]),
) as Record<ArtifactSwatch, SwatchTokens>;

/** Verdict colours for the post-submit reveal, from the system's success, warning and danger tokens. */
export const ARTIFACT_VERDICT_TOKENS = {
  found: { tint: "var(--ds-success-bg)", border: "var(--ds-success)", text: "var(--ds-success)" },
  missed: { tint: "var(--ds-warning-bg)", border: "var(--ds-warning)", text: "var(--ds-warning)" },
  notHere: { tint: "var(--ds-danger-bg)", border: "var(--ds-danger)", text: "var(--ds-danger)" },
} as const;
