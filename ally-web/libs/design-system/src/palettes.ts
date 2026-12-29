/**
 * Colour data that is not theme styling: values another system stores or that a drawing is made
 * of. A screen never writes a colour literal; it takes one from here.
 */

/** Cover colours a blog post can pick, kept in step with the blog's own default (the first). */
export const blogCoverColors = [
  { value: "#8B9A6D", name: "Sage" },
  { value: "#D8CFC0", name: "Stone" },
  { value: "#B9A489", name: "Sand" },
  { value: "#E4D7BC", name: "Parchment" },
  { value: "#D97757", name: "Clay" },
  { value: "#565045", name: "Umber" },
] as const;

/** The flat colours the sign-in page's use-case cards and shapes are drawn in. */
export const signInArt = {
  ink: "#2B2520",
  cream: "#FAF6EE",
  ivory: "#FFFDF9",
  accent: "#C4532D",
  peach: "#F8D9C0",
  butter: "#F6E3A8",
  mint: "#CFE3CF",
  lilac: "#E3D8EE",
  pink: "#F5CFD0",
  sky: "#4F7C8A",
  rose: "#C95F6E",
  sun: "#E8794A",
  sand: "#EDE5D6",
  /** Ink at 75% opacity, for blurbs on a pastel card. */
  inkSoft: "rgba(43,37,32,0.75)",
  /** White at 85% opacity, for blurbs on the accent card. */
  ivorySoft: "rgba(255,255,255,0.85)",
} as const;

/** The four brand colours of the Google "G" mark, which Google's sign-in guidelines fix. */
export const googleMark = {
  yellow: "#FFC107",
  red: "#FF3D00",
  green: "#4CAF50",
  blue: "#1976D2",
} as const;
