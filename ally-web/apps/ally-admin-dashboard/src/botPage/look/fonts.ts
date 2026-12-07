import type { FontId } from "./presets";

/**
 * CP1 (decided 7 Dec): load only the chosen font, and only the scripts a page needs.
 *
 * - Each font's CSS is its own chunk, imported when the page uses that font. Its `@font-face`
 *   rules carry `unicode-range`, so the browser downloads only the subsets the page draws (Latin
 *   for an English page; Devanagari only when Hindi appears).
 * - Clean (Geist) and Noto Sans Devanagari are already declared by the v2 fonts (`fonts.css`).
 * - The other Indian scripts' faces are declared only when a page's text contains them.
 * - Crisis information's own font (Noto Sans) is always declared: it must never wait on a choice.
 */
const FONT_CSS: Record<FontId, () => Promise<unknown>[]> = {
  clean: () => [],
  plain: () => [
    import("@fontsource/noto-sans/400.css"),
    import("@fontsource/noto-sans/600.css"),
    import("@fontsource/noto-sans/700.css"),
  ],
  classic: () => [
    import("@fontsource/noto-serif/400.css"),
    import("@fontsource/noto-serif/600.css"),
    import("@fontsource/noto-serif-devanagari/400.css"),
    import("@fontsource/noto-serif-devanagari/600.css"),
    import("@fontsource/noto-sans/400.css"),
    import("@fontsource/noto-sans/600.css"),
  ],
  friendly: () => [
    import("@fontsource/baloo-2/400.css"),
    import("@fontsource/baloo-2/600.css"),
    import("@fontsource/baloo-2/700.css"),
  ],
  rounded: () => [
    import("@fontsource/mukta/400.css"),
    import("@fontsource/mukta/600.css"),
    import("@fontsource/mukta/800.css"),
  ],
};

const SCRIPT_CSS: { range: RegExp; load: () => Promise<unknown> }[] = [
  { range: /[ঀ-৿]/, load: () => import("@fontsource/noto-sans-bengali/400.css") },
  { range: /[઀-૿]/, load: () => import("@fontsource/noto-sans-gujarati/400.css") },
  { range: /[਀-੿]/, load: () => import("@fontsource/noto-sans-gurmukhi/400.css") },
  { range: /[஀-௿]/, load: () => import("@fontsource/noto-sans-tamil/400.css") },
  { range: /[ఀ-౿]/, load: () => import("@fontsource/noto-sans-telugu/400.css") },
  { range: /[ಀ-೿]/, load: () => import("@fontsource/noto-sans-kannada/400.css") },
  { range: /[ഀ-ൿ]/, load: () => import("@fontsource/noto-sans-malayalam/400.css") },
  { range: /[଀-୿]/, load: () => import("@fontsource/noto-sans-oriya/400.css") },
];

const loaded = new Set<string>();

/** Declare the chosen font (once per page). Never throws: the stack falls back to the system. */
export function loadFont(font: FontId): void {
  if (loaded.has(font)) return;
  loaded.add(font);
  for (const p of FONT_CSS[font]()) p.catch(() => undefined);
}

/** Declare the faces for any other Indian script in `text` (once each). */
export function loadScriptsFor(text: string): void {
  for (const script of SCRIPT_CSS) {
    const key = script.range.source;
    if (!loaded.has(key) && script.range.test(text)) {
      loaded.add(key);
      script.load().catch(() => undefined);
    }
  }
}
