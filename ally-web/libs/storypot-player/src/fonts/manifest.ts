/**
 * The fonts Storypot draws with. Both are under the SIL Open Font License 1.1
 * (see files/OFL-*.txt), cover Latin and Devanagari, and are saved here so a
 * video never depends on a font server.
 */
export interface FontFile {
  family: string;
  weight: number;
  file: string;
  unicodeRange: string;
}

const LATIN =
  "U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD";
const DEVANAGARI =
  "U+0900-097F,U+1CD0-1CF9,U+200C-200D,U+20A8,U+20B9,U+20F0,U+25CC,U+A830-A839,U+A8E0-A8FF,U+11B00-11B09";

export const FONT_BALOO = "Baloo 2";
export const FONT_POPPINS = "Poppins";

export const FONT_FILES: readonly FontFile[] = [
  { family: FONT_BALOO, weight: 700, file: "baloo-2-latin-700-normal.woff2", unicodeRange: LATIN },
  { family: FONT_BALOO, weight: 800, file: "baloo-2-latin-800-normal.woff2", unicodeRange: LATIN },
  {
    family: FONT_BALOO,
    weight: 700,
    file: "baloo-2-devanagari-700-normal.woff2",
    unicodeRange: DEVANAGARI,
  },
  {
    family: FONT_BALOO,
    weight: 800,
    file: "baloo-2-devanagari-800-normal.woff2",
    unicodeRange: DEVANAGARI,
  },
  {
    family: FONT_POPPINS,
    weight: 700,
    file: "poppins-latin-700-normal.woff2",
    unicodeRange: LATIN,
  },
  {
    family: FONT_POPPINS,
    weight: 800,
    file: "poppins-latin-800-normal.woff2",
    unicodeRange: LATIN,
  },
  {
    family: FONT_POPPINS,
    weight: 700,
    file: "poppins-devanagari-700-normal.woff2",
    unicodeRange: DEVANAGARI,
  },
  {
    family: FONT_POPPINS,
    weight: 800,
    file: "poppins-devanagari-800-normal.woff2",
    unicodeRange: DEVANAGARI,
  },
];

/** The @font-face rules. `urlFor` turns a file name into an address the page can load. */
export function fontFaceCss(urlFor: (file: string) => string): string {
  return FONT_FILES.map(
    f =>
      `@font-face{font-family:"${f.family}";font-style:normal;font-weight:${f.weight};font-display:block;src:url("${urlFor(f.file)}") format("woff2");unicode-range:${f.unicodeRange};}`,
  ).join("\n");
}
