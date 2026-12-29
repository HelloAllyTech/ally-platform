# Good Bots design system: one source, enforced

The Good Bots product (builder home, setup flow, create-and-build, look, knowledge book, Good Bots
admin) is built from **one set of tokens and one set of components**. Change one and it changes
everywhere. This page is the rule; the admin **Design System** tab (`/design-system`, profile menu) shows the
library live; the ratchet tests below keep the screens honest.

**Who it covers:** every screen a good bot's builder sees and every screen a bot's users see. The Good
Bots admin hub (Ally staff tooling) is outside it and keeps the Ally console's Carbon look; the Design
system tab lives there but shows only this system.

Colours, type and shape values themselves are in [README.md](./README.md) (the locked v1 direction).
This page is about _where they live_ and _how nobody drifts from them_.

## The three layers

| Layer            | Where                                                                  | What it holds                                                                                                                                                                                                                                                                                                                                                                                                                           |
| ---------------- | ---------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Tokens**       | `ally-web/apps/ally-admin-dashboard/src/components/v2/core/tokens.css` | `--ally-*` variables: colour, radius, shadow, font. The look is `.ally-v2.ally-gb` (ivory, clay, Newsreader). `.brand-surface` maps the same names onto an owner's brand for the visitor bot page. (`.ally-v2` alone is Carbon, for Ally staff admin; not part of this system. The Carbon values are also set on `:root`, so a v2 component renders correctly on any screen, including the shared copilot chat that staff screens use.) |
| **Core classes** | `components/v2/core/core.css`                                          | `.ally-display`, `.ally-body`, `.ally-input`, `.ally-card`, `.ally-btn` and friends, written only in tokens.                                                                                                                                                                                                                                                                                                                            |
| **Components**   | `components/v2/` (`@components/v2`)                                    | `Button`, `Input`, `Textarea`, `Select`, `DatePicker`, `TimePicker`, `Chip`, `Switch`, `ChoiceRows` (radios), `HelpTip`, `Loading`, `Notice`, `StatusPill`, cards…                                                                                                                                                                                                                                                                      |

## The rules

1. **No raw values in a screen.** No hex or `rgb()`, no pixel `border-radius`, no literal `box-shadow`,
   no `font-family` stack, no inline colour styles. Use a `--ally-*` token.
   **Type is one serif.** `--ally-font-serif` (Newsreader in the Good Bots look) is named once in
   `tokens.css`; `--ally-font-display`, `-ui` and `-label` point at it, and so do Tailwind's
   `font-sans`, `font-serif` and `font-secondary`. A screen never sets a typeface of its own. The
   only other face is `--ally-font-mono`, for code, URLs and IDs. The Design System tab shows the library's type.
2. **No look-alike controls, and no second system.** Buttons, fields, chips, pills, switches,
   radios, pickers and help tooltips come from `@components/v2`. A Good Bots file never imports
   Carbon (`@ally-ui-mono/ui-shared`) or the Tailwind `Button`/`Input`, never draws a Tailwind utility
   class (`flex`, `px-4`, `bg-…`), and never uses a native `<input>`, `<select>` or `<textarea>`
   (`Input`, `Textarea`, `Select`, `DatePicker` and `TimePicker` are those). A tab, row or menu item
   the screen draws itself is still a `<Button variant="bare">`.
3. **Missing something? Add it to the system first.** Create it in `components/v2` (or, for a
   library control, in `libs/design-system`), then use it. Never fork a copy into a screen and
   restyle it.
4. **Change the system, not the screen.** If a screen needs a different look, ask whether every screen
   should. If yes, change the token or component. If no, it is a variant: add a prop.
5. **New surface?** Add its folder to `GOOD_BOTS_SURFACES` in `designSystem/scope.ts` in the same PR.
6. **Words:** copy follows the word rules in README.md ("good bot" for owners, "bot" for visitors).

Escape hatch, rarely right: end the line with `/* ds-ok: why */` (or `// ds-ok: why` in TSX). The
reason is the review.

## How it is enforced

- `designSystem/__tests__/designSystemGuard.test.ts` counts raw colours, radii, shadows, font stacks,
  inline colour styles, `font:` shorthands that name a family, and typeface tokens set outside
  `tokens.css`, in every surface listed in `scope.ts`, per file, against
  `designSystemBaseline.json`. A file with **more** than its baseline fails; a new file with **any**
  fails. Existing debt stays until someone touches the file, and the number only goes down. After
  paying some off: `UPDATE_DS_BASELINE=1 npx vitest run --root apps/ally-admin-dashboard designSystemGuard`
  and commit the lower baseline. Never raise it to make a failing PR pass.
- The same file holds the **hard bans**, read from the syntax tree (a mention in a comment or a
  string is not a use): no import of Carbon or the Tailwind controls, no Tailwind utility class in a
  `className`, no native `<input>`/`<select>`/`<textarea>` outside `components/v2`. There is no
  baseline for these; the fix is always the v2 component or a class in the screen's CSS. Native
  `<button>`s are a ratchet: counted per file in `nativeButtonBaseline.json`, and the count can only
  go down (same `UPDATE_DS_BASELINE=1` command).

## Which screens wear it

Every builder- and bot-user-facing root carries `ally-v2 ally-gb` (builder home, setup and create flow,
Look, WhatsApp setup, interview, workspace, copilot panel, account drawer, test pane tooling). Ally
staff admin (the Good Bots admin hub, Defaults & library, Support's read-only frame, Roadmap, Handbook)
stays Carbon (`ally-v2` alone) and is outside this system. A new builder-facing root without `ally-gb`
is a bug.

## Current debt

About 80 native `<button>`s remain (tabs, rows, pills and menu items on screens and the visitor
page). They are styled with token classes, counted in `nativeButtonBaseline.json`, and meant to
become `<Button variant="bare">` as the screens are touched; some lean on the inline-block default a
native button has, so each one needs a look at the layout, not a find-and-replace.

The baseline records the literals that predate the guard (most in `pages/AssistantHome/home.css`,
`look/look.css`, `knowledge-book`, and the admin hub CSS). Reducing them is the way to get the
"change once, changes everywhere" promise to hold for those screens. Work them down file by file.

## Known limits

The literal guard reads lines, so a value built in JS (`"#" + hex`) is not caught. A Tailwind class
built from pieces in JS is not caught either. It does not check that a
screen _uses_ a component where one exists; review does. Components without a live sample on the tab
(composite cards that need real data) say where to see them.
