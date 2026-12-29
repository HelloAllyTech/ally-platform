# Admin design system: rules for engineers and coding agents

**One design system, `@ally-ui-mono/design-system` (`libs/design-system`), styles every Ally web
screen. A change to it changes every screen, so a screen never holds a design decision of its
own.** This is enforced: `adminGuard.test.ts` fails CI on a bypass. (Good Bots screens show their
own catalogue in the admin **Design System** tab, `pages/AssistantsAdmin/designSystem/`.)

## Where the system lives (the only places that may hold a raw value)

| What                                                     | Where                                                                            |
| -------------------------------------------------------- | -------------------------------------------------------------------------------- |
| Colours, type, spacing, radii, shadows, sizes, motion    | `libs/design-system/tokens/tokens.json` (generates `src/generated/*`)            |
| Components (Button, Select, Tabs, Tooltip, Table, Card…) | `libs/design-system/src/components/`                                             |
| Fonts and CSS variables                                  | `@ally-ui-mono/design-system/fonts.css`, `/tokens.css` (loaded by the app shell) |
| The guard                                                | `libs/design-system/guard/designGuard.ts`                                        |
| Icons                                                    | `lucide-react`, through `src/components/icons` (admin) or imported directly      |

Screens import the library directly: there are no adapters and no old-name wrappers left for
buttons, fields, selects, checkboxes, switches, tags, tooltips, dialogs, loaders, notices,
skeletons or tabs. Icons are `lucide-react`. Charts come straight from
`@ally-ui-mono/design-system/charts`; the Analytics screens build their props with the helpers in
`pages/Analytics/chartProps.ts`. Never import Carbon charts. Screens that still draw old Carbon controls (`libs/ui-shared`) are
being moved; do not add new uses.

Do not edit the library, the tokens or `adminBaseline.json` to make your screen work. If the system
lacks something, ask for it to be added to the library.

## The rules

1. **Typeface:** the system's serif for text and its mono for code and IDs. Never write a
   `font-family`, `fontFamily`, or an `@font-face`.
2. **Colour: a token only** (`text-ds-ink`, `bg-ds-paper`, `border-ds-line`…). Never a hex, `rgb()`,
   `hsl()` or `[#abc]`.
3. **Text size: the scale.** Never `text-[13px]` or `font-size: 13px`.
4. **Corners and shadows: the system's** (square by default). Never `rounded-[10px]`, a
   `border-radius` in px, `shadow-[...]` or a `box-shadow` literal.
5. **Controls: the library component.** Never a raw `<button>`, `<input>`, `<select>` or
   `<textarea>` in a screen, and no screen-local copy of a button, field, tag, modal or tooltip.
   Library components take no `className` or `style`.
6. **No exceptions and no escape comments** (there is no `ds-ok`/`tokens-ok` marker).

## When the system doesn't have what you need

Do **not** hard-code it and do **not** build a local variant. Stop and tell the user what is missing
(a token, a component, a variant) so it can be added to the library centrally, then use it.

## The guard and its baseline

`adminGuard.test.ts` (engine: [`designGuard.ts`](../../../../libs/design-system/guard/designGuard.ts),
shared with the helpline app's `helplineGuard.test.ts`) counts bypasses per file and rule and
compares with `adminBaseline.json`, the debt that existed when the guard was added.

- A file with **more** than its baseline fails. A new file may have **none**.
- A file with **fewer** also fails until the baseline is lowered (so fixed debt cannot return):
  `UPDATE_DS_BASELINE=1 npx vitest run adminGuard`, then commit `adminBaseline.json`.
- **Never raise the baseline.** A raise needs the design-system owners' review.
- When you touch a screen with baseline debt, fix that screen's debt in the same change if you can.

Run it: `scripts/cloud/run.sh ally-web npx vitest run --root apps/ally-admin-dashboard src/design-system`.
