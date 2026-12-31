# Good Bots design: one system, one look

Good Bots does not have a design system of its own. Every Ally web screen, Good Bots included, is
drawn by **one** system, `@ally-ui-mono/design-system` (`ally-web/libs/design-system`). Good Bots is a
**look** of that system: the ivory ground, slate ink, one clay accent and Newsreader serif described in
[README.md](./README.md). Change a token or a component once and it changes everywhere.

The old app-local Good Bots component set (`components/v2`: Button, Input, Option, cards, pickers) is
gone. What survives, on purpose and shrinking, is a **legacy bridge**: `--ally-*` variables, the
`.ally-v2` / `.ally-gb` scopes and the shared `.ally-*` classes, moved unchanged to
`ally-web/apps/ally-admin-dashboard/src/components/good-bots/legacy/` because the screens on the
ratchet list below still use them. A final PR swaps them for `--ds-*` and deletes the folder once
those screens are clean. If you find a mention of it in an old build
note, the note is history; this page is the rule.

**Who it covers:** every screen a good bot's builder sees and every screen a bot's users see, and
every other web screen too. Ally staff screens (Good Bots admin and the rest of the console) use the
same library in its default look; the admin **Design System** tab (`/design-system`, profile menu)
shows the library live.

## The look

Put `data-look="good-bots"` on a screen's root element (the old `.ally-gb` class is kept as an alias
in the generated CSS and is only for code that has not moved yet). Every library component under it
draws in the Good Bots look, in light and in dark (`html.dark` or `data-theme="dark"`):

- **Colour:** ivory ground, slate ink, one clay accent. In dark the look uses the system dark
  palette, accent included.
- **Type:** Newsreader, weights 400, 500 and 400 italic only. Mono stays for code, URLs and IDs.
- **Shape:** square boxes; chips, radios, switches, avatars and the orb stay round.
- **Controls:** primary button is ink on paper, danger is outlined, 44px high controls, the soft
  focus halo, segmented controls as a quiet sunken track of square boxes.
- **A visitor page in its owner's brand:** `data-brand` on the page root, with `--brand-accent` and
  `--brand-on-accent` set inline. It sits inside or beside the look and keeps the owner's accent.

The look is an entry in `looks` of `libs/design-system/tokens/tokens.json`: only the tokens it changes,
plus a little CSS for the pieces that differ in shape. `npm run tokens:build` regenerates the CSS.
See the library README, "Looks and the brand override".

## The layers

| Layer          | Where                                                              | What it holds                                                                                                     |
| -------------- | ------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------- |
| **Tokens**     | `ally-web/libs/design-system/tokens/tokens.json` (`--ds-*` in CSS) | Colour, type, spacing, radius, shadow, size, motion, and each look's overrides. The only place a raw value lives. |
| **Components** | `ally-web/libs/design-system/src/components/`                      | `Button`, `Field`, `Input`, `Select`, `Tabs`, `Tag`, `Switch`, `OptionList`, `Question`, `Orb`, cards, dialogs…   |
| **Look**       | `data-look="good-bots"` on a screen root                           | Re-points the tokens and a few shapes; no component changes.                                                      |

Screens that are specific to Good Bots (the setup flow, the knowledge book, the home) are feature
components made only of library pieces, kept next to their screen.

## The rules

1. **No raw values in a screen.** No hex or `rgb()`, no `text-[13px]`, no pixel radius, no literal
   shadow, no `font-family`. Use `bg-ds-*`, `text-ds-*`, `ds-type-*`, `gap-ds-*`, `p-ds-*`.
2. **The library component for every control.** No raw `<button>`, `<input>`, `<select>` or
   `<textarea>`, no screen-local copy of a control, no `className` or `style` on a library
   component.
3. **Missing something? Add it to the library first** (a token, a component or a variant), then use
   it. Never fork a copy into a screen and restyle it. If a screen needs a different look, ask
   whether every screen should; if yes, change the token or component.
4. **One `data-look` per screen root.** A new builder- or visitor-facing root without it is a bug.
5. **No escape comments** (`ds-ok`, `tokens-ok`) and no raised baselines.
6. **Words:** copy follows the word rules in README.md ("good bot" for owners, "bot" for visitors).

## How it is enforced

The library's guard (`libs/design-system/guard/designGuard.ts`) is run by `adminGuard.test.ts` in the
admin app and `helplineGuard.test.ts` in the helpline. It counts bypasses per file (colours, sizes,
radii, shadows, font families, raw controls, imports of anything but the library). The admin has no
baseline: a single bypass fails CI. The library's own tests check every look's text contrast (4.5:1)
and control borders (3:1) in both themes.

**The Good Bots ratchet remains until the listed screens are token/library clean.** Screens that
predate the move still hold raw values (mostly in `pages/AssistantHome`, `pages/Onboarding`,
`botPage`, `components/assistant-workspace` and `components/knowledge-book`). They are exempt from
`adminGuard` and counted instead by `pages/AssistantsAdmin/designSystem/__tests__/designSystemGuard.test.ts`
against `designSystemBaseline.json` and `nativeButtonBaseline.json`; the surfaces are listed in
`designSystem/scope.ts` (`GOOD_BOTS_SURFACES`). A file with more than its baseline fails, a new file
with any fails, and the numbers only go down: when a cleanup removes a file's debt, delete its
baseline entry and its line in `GOOD_BOTS_SURFACES` in the same PR. Never raise a baseline. When the
list is empty, the folder, the test and both baselines are deleted. New screens are never added to the
list: they follow the rules above from day one and need no registration.

Run it: `scripts/cloud/run.sh ally-web npx vitest run --root apps/ally-admin-dashboard src/design-system`.

## What replaces the old set

The table of old `@components/v2` names and their library equivalents is in
[`libs/design-system/README.md`](../../ally-web/libs/design-system/README.md#what-replaces-the-old-componentsv2-components).

## Known limits

The guard reads lines, so a value built in JS (`"#" + hex`) is not caught; neither is a Tailwind class
built from pieces. It does not check that a screen _uses_ a component where one exists; review does.
