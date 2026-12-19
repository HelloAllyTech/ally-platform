# @ally-ui-mono/design-system

The one Ally web design system. Decisions: [DECISIONS](../../../docs/design-system/DECISIONS.md). Plan: [MIGRATION-PLAN](../../../docs/design-system/MIGRATION-PLAN.md).

- `tokens/tokens.json` is the **only** source of colour, type, spacing, radius, shadow, size and motion values.
- `npm run tokens:build` (from `ally-web`) regenerates `src/generated/*` (CSS variables prefixed `--ds-`, a Tailwind preset namespaced `ds`, and TS types). A test fails when the generated files are stale.
- Apps import `@ally-ui-mono/design-system/tokens.css` and `/fonts.css` once at the root, and add `/tailwind-preset` to their Tailwind presets.
- Components arrive in Phase 1b/1c; screens must use them rather than raw elements or hard-coded values.
- Tests: `npx vitest run --root libs/design-system` (drift, uniqueness, WCAG contrast in both themes, reduced motion).
