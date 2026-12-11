/**
 * CP1: the five presets, each a complete look in light and dark (approved 7 Dec, from
 * `docs/agents-v2/cp1/mock/look.html`, where every combination was checked with axe). ally-be
 * knows only the ids, each preset's default colour and font (`chatbot/type/page-look.ts`); the
 * colours live here.
 *
 * Crisis information and the AI notice never read these: `FIXED` is theirs, one set per mode.
 */

export const PRESET_IDS = ["calm", "warm", "clinic", "bold", "minimal"] as const;
export type PresetId = (typeof PRESET_IDS)[number];

export const FONT_IDS = ["clean", "plain", "classic", "friendly", "rounded"] as const;
export type FontId = (typeof FONT_IDS)[number];

export type ThemeChoice = "light" | "dark" | "auto";
export type Mode = "light" | "dark";
/** How the top bar is drawn. */
export type HeadStyle = "plain" | "tinted" | "solid" | "ink" | "line";

export interface Palette {
  bg: string;
  surface: string;
  ink: string;
  muted: string;
  line: string;
  lineStrong: string;
  tint: string;
  tintInk: string;
}

export interface Preset {
  accent: string;
  radius: number;
  font: FontId;
  head: HeadStyle;
  headWeight: number;
  light: Palette;
  dark: Palette;
}

export const PRESETS: Record<PresetId, Preset> = {
  calm: {
    accent: "#2F6B58",
    radius: 20,
    font: "clean",
    head: "plain",
    headWeight: 600,
    light: {
      bg: "#F6F7F4",
      surface: "#FFFFFF",
      ink: "#18201C",
      muted: "#4F5A54",
      line: "#DDE3DE",
      lineStrong: "#B9C4BD",
      tint: "#E3EEE8",
      tintInk: "#18201C",
    },
    dark: {
      bg: "#101412",
      surface: "#1A201D",
      ink: "#EEF2EF",
      muted: "#A9B3AD",
      line: "#2B332F",
      lineStrong: "#46514B",
      tint: "#1F2B25",
      tintInk: "#EEF2EF",
    },
  },
  warm: {
    accent: "#B4441F",
    radius: 22,
    font: "friendly",
    head: "tinted",
    headWeight: 700,
    light: {
      bg: "#FBF7F3",
      surface: "#FFFFFF",
      ink: "#221A15",
      muted: "#665850",
      line: "#EADFD5",
      lineStrong: "#CDBBAE",
      tint: "#F6E6DB",
      tintInk: "#221A15",
    },
    dark: {
      bg: "#17120F",
      surface: "#221B17",
      ink: "#F6EFE9",
      muted: "#BDAFA4",
      line: "#3A2F28",
      lineStrong: "#584A40",
      tint: "#2C211B",
      tintInk: "#F6EFE9",
    },
  },
  clinic: {
    accent: "#1F5FAF",
    radius: 10,
    font: "plain",
    head: "solid",
    headWeight: 600,
    light: {
      bg: "#F5F8FB",
      surface: "#FFFFFF",
      ink: "#0F1B2A",
      muted: "#4A5869",
      line: "#D9E2EC",
      lineStrong: "#B3C1D1",
      tint: "#E3EDF8",
      tintInk: "#0F1B2A",
    },
    dark: {
      bg: "#0D141C",
      surface: "#16202B",
      ink: "#EAF1F8",
      muted: "#A3B3C4",
      line: "#26384A",
      lineStrong: "#3C5268",
      tint: "#1A2939",
      tintInk: "#EAF1F8",
    },
  },
  bold: {
    accent: "#5B2BD1",
    radius: 14,
    font: "rounded",
    head: "ink",
    headWeight: 800,
    light: {
      bg: "#FFFFFF",
      surface: "#F4F4F6",
      ink: "#0B0B0F",
      muted: "#50505A",
      line: "#E2E2E8",
      lineStrong: "#BDBDC8",
      tint: "#ECE6FB",
      tintInk: "#0B0B0F",
    },
    dark: {
      bg: "#0B0B0F",
      surface: "#17171D",
      ink: "#F5F5F7",
      muted: "#A9A9B3",
      line: "#2A2A33",
      lineStrong: "#45454F",
      tint: "#211A33",
      tintInk: "#F5F5F7",
    },
  },
  minimal: {
    accent: "#264D8E",
    radius: 8,
    font: "classic",
    head: "line",
    headWeight: 600,
    light: {
      bg: "#FAFAF9",
      surface: "#FFFFFF",
      ink: "#17171C",
      muted: "#5A5961",
      line: "#E6E3DC",
      lineStrong: "#C9C6BE",
      tint: "#ECEFF5",
      tintInk: "#17171C",
    },
    dark: {
      bg: "#111114",
      surface: "#1C1C21",
      ink: "#F4F3EF",
      muted: "#A6A5AD",
      line: "#2C2C33",
      lineStrong: "#4A4A53",
      tint: "#1E2330",
      tintInk: "#F4F3EF",
    },
  },
};

/** Each font's heading and text stacks. Other Indian scripts fall back to their Noto Sans face. */
const INDIC =
  "'Noto Sans Bengali', 'Noto Sans Gujarati', 'Noto Sans Gurmukhi', 'Noto Sans Tamil', 'Noto Sans Telugu', 'Noto Sans Kannada', 'Noto Sans Malayalam', 'Noto Sans Oriya'";
const SANS_DEVA = `'Noto Sans Devanagari', ${INDIC}, system-ui, sans-serif`;

export const FONTS: Record<FontId, { head: string; body: string }> = {
  clean: { head: `'Geist', ${SANS_DEVA}`, body: `'Geist', ${SANS_DEVA}` },
  plain: { head: `'Noto Sans', ${SANS_DEVA}`, body: `'Noto Sans', ${SANS_DEVA}` },
  classic: {
    head: `'Noto Serif', 'Noto Serif Devanagari', ${INDIC}, Georgia, serif`,
    body: `'Noto Sans', ${SANS_DEVA}`,
  },
  friendly: { head: `'Baloo 2', ${SANS_DEVA}`, body: `'Baloo 2', ${SANS_DEVA}` },
  rounded: { head: `'Mukta', ${SANS_DEVA}`, body: `'Mukta', ${SANS_DEVA}` },
};

/** Crisis information and the AI notice: fixed, whatever the preset, colour or font. */
export const FIXED: Record<
  Mode,
  {
    cBg: string;
    cBorder: string;
    cTitle: string;
    cInk: string;
    nBg: string;
    nInk: string;
    nLine: string;
  }
> = {
  light: {
    cBg: "#FFFFFF",
    cBorder: "#B42318",
    cTitle: "#8F1A10",
    cInk: "#17171C",
    nBg: "#F2F2F0",
    nInk: "#3C3B42",
    nLine: "#DAD8D1",
  },
  dark: {
    cBg: "#1F1412",
    cBorder: "#F97066",
    cTitle: "#FFB4A8",
    cInk: "#F4F3EF",
    nBg: "#1C1C21",
    nInk: "#D9D8DE",
    nLine: "#3A3A42",
  },
};
export const FIXED_FONT = "'Newsreader', 'Noto Serif Devanagari', 'Noto Sans Devanagari', Georgia, serif";

export const isPreset = (v: unknown): v is PresetId =>
  (PRESET_IDS as readonly unknown[]).includes(v);
export const isFont = (v: unknown): v is FontId => (FONT_IDS as readonly unknown[]).includes(v);
