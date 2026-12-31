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

/**
 * Ally Storypot's own colours for the organisation area (`/storypot`): warm paper and clay,
 * as in Storypot's designs. Each entry is a design-system colour token and the value it takes
 * while a Storypot screen is open; tokens not named here keep Ally's values. Applied by the
 * Storypot shell and taken off when it closes, so no other screen changes.
 * Text on `accent` is dark ink: white on clay is too faint to read.
 */
export const storypotTheme = {
  light: {
    paper: "#FAF8F3",
    surface: "#FFFFFF",
    sunken: "#F1EEE6",
    line: "#E3DCCF",
    accent: "#D97757",
    "accent-hover": "#C8643F",
    "accent-text": "#9A4A2A",
    "accent-text-hover": "#7C3A20",
    "accent-soft": "#F8E6DC",
    "on-accent": "#1F1B16",
  },
  dark: {
    paper: "#171512",
    surface: "#211E1A",
    sunken: "#12100E",
    line: "#3A342C",
    accent: "#E08A6C",
    "accent-hover": "#EBA188",
    "accent-text": "#EBA188",
    "accent-text-hover": "#F3BBA7",
    "accent-soft": "#3B2A22",
    "on-accent": "#1F1B16",
  },
} as const;
