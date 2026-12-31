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

## What replaces the old `@components/v2` components

The Good Bots screens used an app-local component set (`apps/ally-admin-dashboard/src/components/v2`,
with its own `.ally-v2`/`.ally-gb` scopes, `--ally-*` variables and `.ally-*` classes). The components are deleted, and so are the variables, classes and the `.ally-gb` alias that went with them: every screen now reads `--ds-*`. The only `--ally-*` values left are the public bot page's brand layer (`src/botPage`, which dresses a visitor page in its owner's colours, pure CSS), and three small exceptions: the caret skin, the keyboard-key (`kbd`) skin and the `GoodBotsWordmark` component.
Everything in it has a library equivalent below; move a screen onto the library and wrap its root in
`data-look="good-bots"` (see above). Import from `@ally-ui-mono/design-system`.

| `@components/v2`                                                                                  | Library                                                                                                                                                                       |
| ------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Button` (`primary`, `secondary`, `ghost`, `danger`)                                              | `Button` (same variants); `fullWidth` stays; `loading` replaces a hand-made spinner                                                                                           |
| `Button variant="icon"`                                                                           | `Button iconOnly icon={…} aria-label="…"`                                                                                                                                     |
| `Button variant="bare"` (a row, tab or card that is clickable)                                    | `RowButton`, `StretchedButton` (a whole card), `BarButton` (a bar), `OptionCard` (a choice), `Tabs` (a tab)                                                                   |
| `PrimaryButton` with `enterHint`                                                                  | `PrimaryAction` (`enterHint="press Enter ↵"`)                                                                                                                                 |
| `Kbd`                                                                                             | none needed: a key cap is only drawn inside `OptionList`                                                                                                                      |
| `Input`, `Textarea`                                                                               | `Input`, `Textarea` inside a `Field` (label, hint, error). `type="checkbox"`/`"radio"` → `Checkbox`/`RadioGroup`; file → `FileInput`; range → `Slider`; colour → `ColorField` |
| `Input` / `Textarea` for code, IDs, JSON                                                          | `Input mono`, `Textarea mono`                                                                                                                                                 |
| a section navigator list that folds to icons                                                      | `ListNav` (`items` with icon, `mark`, `indent`; `collapsed`, `onCollapse`, `hideLabel`, `showLabel`)                                                                          |
| `Select`                                                                                          | `Select` (native-feel list) or `Dropdown`                                                                                                                                     |
| `Combobox`                                                                                        | `Combobox` (`MultiCombobox` for several)                                                                                                                                      |
| `Switch`                                                                                          | `Switch`                                                                                                                                                                      |
| `DatePicker`                                                                                      | `DateField`                                                                                                                                                                   |
| `TimePicker`                                                                                      | `DateField kind="time"` (the platform's time picker; decided: no custom time field)                                                                                           |
| `Segmented`                                                                                       | `Tabs variant="segmented"`                                                                                                                                                    |
| `Chip`                                                                                            | `ToggleChip` (`selected`, `outline`)                                                                                                                                          |
| `StatusPill`                                                                                      | `Tag tone="neutral" \| "accent" \| "success" \| "warning" \| "danger"`                                                                                                        |
| `SourceChip`                                                                                      | `Tag`                                                                                                                                                                         |
| `Skeleton`                                                                                        | `Skeleton`                                                                                                                                                                    |
| `Loading`                                                                                         | `Spinner` (give it a label)                                                                                                                                                   |
| `Notice` (`error`, `warning`, `info`)                                                             | `InlineMessage tone="danger" \| "warning" \| "info" title="…"`; `onClose` + `closeLabel` make it dismissible                                                                  |
| `Toast` with Undo                                                                                 | `useToast()` — `toast(message, tone, { label: "Undo", onAction }, durationMs?)`                                                                                               |
| `HelpTip`                                                                                         | `HelpPopover` (or `Tooltip` on a control)                                                                                                                                     |
| `ProgressBar`                                                                                     | `Progress`                                                                                                                                                                    |
| Build-step rows (waiting circle → spinner → tick), the round check badge                          | `StepList`, `StepTick`                                                                                                                                                        |
| `ImageSlot`                                                                                       | `ImagePicker`                                                                                                                                                                 |
| `Orb`                                                                                             | `Orb`                                                                                                                                                                         |
| `AssistantLine`                                                                                   | `AssistantLine` (`streaming`, `working`)                                                                                                                                      |
| `Question`                                                                                        | `Question` (`eyebrow`, `title`, `subtitle`, `headingRef`)                                                                                                                     |
| `OptionList`, `keysHintFor`, `optionKey`, `isTypingTarget`, `useEnterToSubmit`, `AUTO_ADVANCE_MS` | same names, from the library                                                                                                                                                  |
| `ChoiceRows`                                                                                      | `RadioGroup` (rows) or `RadioCard`/`OptionCard` (cards)                                                                                                                       |
| `SwatchPicker`, `ColourPicker`                                                                    | `Swatch` per colour inside a `role="radiogroup"`, or `ColorField` for a free colour                                                                                           |

**Screen pieces with no library twin** (each is used by one or two screens): `StepFrame`, `SplitBuild`,
`PhonePreview`, `TellMeSomethingElse`, `BuildSteps`, `DesignCard`, `LearnedCard`, `SafetyCard`,
`FindingLine`, `CheckRow`, `GapCard`, `MeasureCard`. Rebuild each next to its screen as a feature
component made only of library pieces (`Card`, `ExpandableCard`, `Tag`, `Progress`, `PagerDots`,
`StepButton`, `Button`, layout with `gap-ds-*`/`p-ds-*`), and delete the v2 original. If two screens end up
with the same piece, ask in the migration thread and it moves into the library.

**Sizes inside `data-look="good-bots"`:** controls (`Button` md, `Input`, `Select`, `Textarea`, `DateField`) are 44px high, the v2 touch target, in either density; `sm` and `xs` buttons keep their sizes. Outside the look they are the system's 40px (32px compact).

**Rules while migrating:** no `className` or `style` on library components (they take none); no hex,
`--ally-*` or arbitrary sizes in the screen (use `bg-ds-*`, `text-ds-*`, `ds-type-*`); one `data-look` per
screen root; keep Newsreader at weights 400, 500 and 400 italic only. A gap you hit that this table does
not cover: message the library owner (worker A) rather than forking a component into the screen.

**Type sizes in CSS:** an element takes a `ds-type-*` class for its size, line height and weight. CSS that
cannot take a class (a `::before`, a markdown tag, a class shared by many screens) reads the same sizes from
`--ds-text-<step>` (`display`, `h1`..`h4`, `body`, `body-compact`, `label`, `caption`, `code`), e.g.
`font-size: var(--ds-text-body-compact);`. They are generated from the same tokens as the classes: there is no
other size, so a size that is not on the scale goes to the nearest step, not to a new variable.
