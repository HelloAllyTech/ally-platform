# Admin design system: rules for engineers and coding agents

**One design system styles the whole admin app (Good Bots screens have their own, in
`pages/AssistantsAdmin/designSystem/`). A change to it must change every screen. So a screen never
holds a design decision of its own.** This is enforced: `adminGuard.test.ts` fails CI on a bypass.

## Where the system lives (the only places that may hold a raw value)

| What                                                           | Where                                                                               |
| -------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| Colours, type scale, weights, radii, shadows, spacing          | `apps/ally-admin-dashboard/tailwind.config.js` (dark mode: `dark-mode.tailwind.js`) |
| Fonts (`@font-face`) and base styles                           | `src/styles.css`, `src/components/v2/core/fonts.css`                                |
| Typeface and colour variables                                  | `src/components/v2/core/tokens.css`                                                 |
| Shared components (Button, Input, Select, Tooltip, SidePanel…) | `libs/ui-shared/`                                                                   |

These files are owned by the design-system owners (see CODEOWNERS). Do not edit them to make your
screen work. If the system lacks something, ask for it to be added there.

## The rules

1. **Typeface: IBM Plex Serif for all text, IBM Plex Mono for code, IDs and token values.** Never
   write a `font-family`, `fontFamily`, or add an `@font-face`. `font-sans` already resolves to
   serif. Never use a sans-serif face, including in a "denser" or "board-specified" screen.
2. **Colour: a theme token only** (`text-typography-900`, `bg-background-secondary`,
   `border-border-light`, `primary-500`, `success-500`, `destructive-500`…). Never a hex, `rgb()`,
   `hsl()` or `[#abc]`. Tokens follow dark mode; raw values don't.
3. **Text size: the scale** (`text-xs/sm/base/md/lg/xl/2xl/3xl`). Never `text-[13px]` or
   `font-size: 13px`. Weights are Carbon's three (300/400/600).
4. **Corners: square.** Carbon is square: use `rounded-none`, `rounded-sm` (2px) or `rounded-full`
   (pills, dots, avatars). Never `rounded-[10px]` or a `border-radius` in px.
5. **Shadows: the theme's.** Never `shadow-[...]` or a `box-shadow` literal.
6. **Controls: the shared component.** Never a raw `<button>`, `<input>`, `<select>` or
   `<textarea>` in a screen. Import the component from `@ally-ui-mono/ui-shared`. No screen-local
   copy of a button, field, tag, modal or tooltip.
7. **No exceptions and no escape comments.** There is no `ds-ok`/`tokens-ok` marker for this guard.

## When the system doesn't have what you need

Do **not** hard-code it and do **not** build a local variant. Stop and tell the user what is missing
(a token, a component, a variant) so the design-system owners can add it centrally, then use it.

## The guard and its baseline

`adminGuard.test.ts` (engine: [`designGuard.ts`](../../../../libs/design-system/guard/designGuard.ts), shared with the helpline app's `helplineGuard.test.ts`) counts bypasses per file and rule and compares with `adminBaseline.json`, the
debt that existed when the guard was added.

- A file with **more** than its baseline fails. A new file may have **none**.
- A file with **fewer** also fails until the baseline is lowered (so fixed debt cannot return):
  `UPDATE_DS_BASELINE=1 npx vitest run adminGuard`, then commit `adminBaseline.json`.
- **Never raise the baseline.** It is owned by the design-system owners; a raise needs their review.
- When you touch a screen with baseline debt, fix that screen's debt in the same change if you can.

Run it: `scripts/cloud/run.sh ally-web npx vitest run --root apps/ally-admin-dashboard src/design-system`.
