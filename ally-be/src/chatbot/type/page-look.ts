/**
 * CP1: the chat page's look. A preset (a complete, tested look) plus a few controls on top.
 * Pure: no I/O. The web app holds each preset's colours (`botPage/look/presets.ts`); ally-be only
 * knows the ids, each preset's default colour and font, and the readable-colour rule.
 *
 * Crisis information and the AI notice never read any of this: they keep one fixed style.
 */

export const PAGE_PRESETS = [
  'calm',
  'warm',
  'clinic',
  'bold',
  'minimal',
] as const;
export type PagePreset = (typeof PAGE_PRESETS)[number];

export const PAGE_FONTS = [
  'clean',
  'plain',
  'classic',
  'friendly',
  'rounded',
] as const;
export type PageFont = (typeof PAGE_FONTS)[number];

export const PAGE_THEMES = ['light', 'dark', 'auto'] as const;
export type PageTheme = (typeof PAGE_THEMES)[number];

export const BUBBLE_COLOURS = ['brand', 'ink'] as const;
export type BubbleColour = (typeof BUBBLE_COLOURS)[number];

/** Each preset's own colour and font, used until the owner picks their own. */
export const PRESET_DEFAULTS: Record<
  PagePreset,
  { accent: string; font: PageFont }
> = {
  calm: { accent: '#2F6B58', font: 'clean' },
  warm: { accent: '#B4441F', font: 'friendly' },
  clinic: { accent: '#1F5FAF', font: 'plain' },
  bold: { accent: '#5B2BD1', font: 'rounded' },
  minimal: { accent: '#264D8E', font: 'classic' },
};

/** Every page saved before CP1 is Minimal, with its own colour and logo. */
export const DEFAULT_PRESET: PagePreset = 'minimal';

/** The dark text used on a light brand colour, and the text colour of the page's ink. */
export const ON_LIGHT = '#111114';
export const ON_DARK = '#FFFFFF';
/** WCAG AA for normal text. */
export const MIN_CONTRAST = 4.5;

export const HEX = /^#[0-9a-fA-F]{6}$/;

function channel(v: number): number {
  const c = v / 255;
  return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

export function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
}

export function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

/**
 * The text colour on a brand colour: white or near-black, whichever reads at 4.5:1 (white when
 * both do and white reads better). Null when neither does: that colour is refused.
 */
export function textOnColour(hex: string): string | null {
  if (!HEX.test(hex)) return null;
  const white = contrast(hex, ON_DARK);
  const dark = contrast(hex, ON_LIGHT);
  if (white >= MIN_CONTRAST && white >= dark) return ON_DARK;
  if (dark >= MIN_CONTRAST) return ON_LIGHT;
  if (white >= MIN_CONTRAST) return ON_DARK;
  return null;
}

function shade(hex: string, step: number): string {
  const parts = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  const next = parts.map((v) =>
    Math.round(step < 0 ? v * (1 + step) : v + (255 - v) * step),
  );
  return `#${next
    .map((v) => Math.max(0, Math.min(255, v)).toString(16).padStart(2, '0'))
    .join('')}`.toUpperCase();
}

/** The nearest readable shade, darker (-1) or lighter (+1); null when none is near. */
export function nearestReadable(hex: string, direction: -1 | 1): string | null {
  if (!HEX.test(hex)) return null;
  for (let i = 1; i <= 40; i++) {
    const candidate = shade(hex, direction * i * 0.02);
    if (textOnColour(candidate)) return candidate;
  }
  return null;
}

/** TEXTS-CP1 `owner.colour.refused`, word for word. */
export const COLOUR_REFUSED =
  "This colour is too light for white text and too dark for black text, so words on buttons would be hard to read. Try a shade that's a little darker or lighter.";

/**
 * "Suggested for": the preset a new page starts with, by the use-case template it was made from
 * (decided 7 Dec). Bold suits coworking, coaching and events; none of those is an installable
 * template yet, so they're matched by key when they arrive. Anything else starts Minimal.
 */
const PRESET_BY_TEMPLATE: Record<string, PagePreset> = {
  'lib-helpline-front-door': 'calm',
  'lib-wellbeing-pulse': 'calm',
  'lib-community-information': 'warm',
  // Retired with the business templates (Dec 2026); kept so a bot set up from it still starts
  // its page in the Clinic look.
  'lib-clinic-front-desk': 'clinic',
};
const BOLD_TEMPLATE = /(cowork|coach|event)/i;

export function presetForTemplate(
  templateId: string | null | undefined,
): PagePreset {
  if (!templateId) return DEFAULT_PRESET;
  if (PRESET_BY_TEMPLATE[templateId]) return PRESET_BY_TEMPLATE[templateId];
  if (BOLD_TEMPLATE.test(templateId)) return 'bold';
  return DEFAULT_PRESET;
}

export const isPreset = (v: unknown): v is PagePreset =>
  (PAGE_PRESETS as readonly unknown[]).includes(v);
export const isFont = (v: unknown): v is PageFont =>
  (PAGE_FONTS as readonly unknown[]).includes(v);
export const isTheme = (v: unknown): v is PageTheme =>
  (PAGE_THEMES as readonly unknown[]).includes(v);
export const isBubbleColour = (v: unknown): v is BubbleColour =>
  (BUBBLE_COLOURS as readonly unknown[]).includes(v);
