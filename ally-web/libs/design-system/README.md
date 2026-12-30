# @ally-ui-mono/design-system

The one Ally web design system. Decisions: [DECISIONS](../../../docs/design-system/DECISIONS.md). Plan: [MIGRATION-PLAN](../../../docs/design-system/MIGRATION-PLAN.md).

- `tokens/tokens.json` is the **only** source of colour, type, spacing, radius, shadow, size and motion values.
- `npm run tokens:build` (from `ally-web`) regenerates `src/generated/*` (CSS variables prefixed `--ds-`, a Tailwind preset namespaced `ds`, and TS types). A test fails when the generated files are stale.
- Apps import `@ally-ui-mono/design-system/tokens.css` and `/fonts.css` once at the root, and add `/tailwind-preset` to their Tailwind presets.
- Components arrive in Phase 1b/1c; screens must use them rather than raw elements or hard-coded values.
- Tests: `npx vitest run --root libs/design-system` (drift, uniqueness, WCAG contrast in both themes, reduced motion).

## Looks and the brand override

One set of components, several looks. A look re-points the colour tokens (and the typeface) under one
attribute, so no component changes:

- **Default look:** nothing to add.
- **Good Bots look** (ivory ground, slate ink, one clay accent, Newsreader): put `data-look="good-bots"` on
  a screen's root element. Light and dark themes both work (`html.dark` or `data-theme="dark"`).
- **A visitor page in its owner's brand:** put `data-brand` on the page root and set
  `--brand-accent` and `--brand-on-accent` inline from the owner's (contrast-corrected) colour. The
  rest follows the theme: `data-theme="light"` (default), `"dark"` or `"auto"` (follows the device).
  The brand inputs (`--brand-bg`, `--brand-surface`, `--brand-ink`, `--brand-muted`, `--brand-line`)
  can also be set inline to override a default.

A new look is an entry in `looks` of `tokens/tokens.json` (list only the tokens it changes, with a light
and a dark value), then `npm run tokens:build`. `src/__tests__/tokens.test.ts` checks every look's text
contrast (4.5:1) and control borders (3:1) in both themes. Both switches are off on paper, like the dark
theme: printing always uses the light values.

The public bot page has a size budget (100 KB JS, 25 KB CSS gzipped; `scripts/check-bot-page-size.mjs`):
import only the components it needs by name, never the whole library barrel, and use
`components.css` (the utilities the library's components use) rather than running Tailwind there.
