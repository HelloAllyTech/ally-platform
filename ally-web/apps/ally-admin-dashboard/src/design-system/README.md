# Admin design system: rules for engineers and coding agents

**One design system, `@ally-ui-mono/design-system` (`libs/design-system`), styles every Ally web
screen. A change to it changes every screen, so a screen never holds a design decision of its
own.** This is enforced: `adminGuard.test.ts` fails CI on a bypass. Good Bots is not a second system: it is a
**look** of this one (`data-look="good-bots"` on a screen's root, see below). The admin **Design System**
tab (`/design-system`, profile menu) shows every library component live.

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
`pages/Analytics/chartProps.ts`. Never import Carbon charts.

Do not edit the library or the tokens to make your screen work. If the system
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

## The Good Bots look

A builder- or visitor-facing Good Bots screen is a screen like any other: library components, tokens only.
Put `data-look="good-bots"` on its root (one per screen; the root of a visitor page in its owner's
brand also gets `data-brand`). The look re-points colour, type and a few shapes, so no component takes
a prop for it. Values and rules: [`docs/good-bots-design/`](../../../../../docs/good-bots-design/design-system.md).
The old app-local `components/v2` component set is gone, and so are its `.ally-v2`/`.ally-gb` scopes, the `--ally-*` variables bridge and the `.ally-gb` alias: use `data-look="good-bots"` and `--ds-*` only. The only `--ally-*` values left are the public bot page's brand layer (`src/botPage`, which dresses a visitor page in its owner's colours, pure CSS), and three small exceptions: the caret skin, the keyboard-key (`kbd`) skin and the `GoodBotsWordmark` component.
Until the last older Good Bots screens are clean, they are counted by a shrinking ratchet instead of
this guard (see the Good Bots doc). What replaces each old control is in [`libs/design-system/README.md`](../../../../libs/design-system/README.md).

## When the system doesn't have what you need

Do **not** hard-code it and do **not** build a local variant. Stop and tell the user what is missing
(a token, a component, a variant) so it can be added to the library centrally, then use it.

## The guard

`adminGuard.test.ts` (engine: [`designGuard.ts`](../../../../libs/design-system/guard/designGuard.ts),
shared with the helpline app's `helplineGuard.test.ts`) counts bypasses per file and rule. The admin
has **no baseline**: it paid off its debt, so a single bypass in any file fails CI. (The helpline still
has a baseline file of its own that can only go down.)

- Fix the bypass: use a token or the library component. Never add an escape comment.
- If the system lacks what you need, ask for it to be added to the library.

Run it: `scripts/cloud/run.sh ally-web npx vitest run --root apps/ally-admin-dashboard src/design-system`.
