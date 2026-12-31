# One Ally design system: migration plan

Status: design signed off 2026-12-19 (`DECISIONS.md`, `COMPONENT-MAP.md`, and the live design system
page). This plan covers every **web** surface: admin, Good Bots, the public bot page and visitor
pages, helpline, staff and learner screens. Mobile is out of scope.

## Status (2026-12-30)

`libs/ui-shared` and the Carbon packages are deleted. Phase 6 (V6) removes `components/v2`: Good Bots is
now a **look** of the one library (`data-look="good-bots"`; the `.ally-gb` alias and the old `--ally-*` variables and `.ally-*` classes in
`components/good-bots/legacy/` are removed: what is left of `--ally-*` is the public bot page's brand layer, the caret and `kbd` skins, and `GoodBotsWordmark`), the old set's controls all have library equivalents (table in
`libs/design-system/README.md`), and once nothing imports `components/v2` it is deleted. The Good Bots ratchet
(`designSystem/scope.ts`, its guard test and baselines) stays, shrinking, until the screens it lists are
token/library clean; each cleanup PR lowers it and the last one deletes it. Still to do after that:
the helpline's remaining baseline.

## Status (2026-12-29)

Phase 6 prep done: the admin guard has no baseline file (the admin paid off its debt), the old Good Bots
design-system viewer (Assistants admin → Design system) is removed in favour of the one Design System tab,
and the unused IBM Plex fonts and font files are removed from both apps. Still to do: the `libs/ui-shared`
visual components, the Carbon packages, and the helpline's remaining baseline.

## Status (2026-12-24)

Live for everyone: admin (PR #786) and helpline (PR #787), released as `frontend-v1.226.0`; the public bot
page and visitor pages were live earlier. The `design_system_v2` toggle and the helpline build switch are
removed. Remaining (Phase 5): convert the raw buttons, inputs, selects and textareas and the side panels
that still draw their own markup; close the library gaps adapters still fall back on; delete the old
Carbon `libs/ui-shared` components, `components/v2` and old fonts as their last user moves.

## Goal and rules

Every web screen takes colour, type, corners, shadow, spacing, motion and every control from one
library. A change to the design system changes every screen. No engineer can bypass it.

1. One library, one source of truth. Nothing else may hold a design value or a component.
2. No exceptions and no escape comments. A missing component is added to the library, never worked around.
3. Existing behaviour does not change. Only the look and feel does. Each wave keeps its tests green.
4. Old systems are deleted as their last screen moves, not left to rot.

## What exists today (the problem)

- 3 component sets (at the start of the migration): `libs/ui-shared`, the Good Bots `components/v2` set, and the helpline app's own `components`. Only the library remains once V6 lands.
- 3 visual languages: Carbon, square, Plex Serif (admin); the rounded Ally look (Good Bots, visitor pages); the helpline's own.
- 4 places where a design system is visible: the public `/designsystem` gallery, `/dev/v2-components`, and the Good Bots design-system panel. (`/component-library` was first listed here by mistake: it is the track content-template library, a real feature, and stays.)
- 3 guards that each cover a slice: the Hub token test, the Good Bots ratchet, and the staged admin guard.
- Raw `<button>`, `<input>`, `<select>` and `<textarea>` about 1,900 times in admin, hex colours 259 times, pixel text sizes 241 times (staged `adminBaseline.json`).

## The new structure

```
libs/design-system/                  one library, imported by admin and helpline
  tokens/tokens.json                 THE source of truth (exported from the signed-off design)
  tokens/build.mjs                   generates tokens.css, the Tailwind preset and TypeScript types
  src/components/*                   Radix primitives styled only from tokens
  src/motion/*                       the motion tokens and reduced-motion handling
  src/index.ts                       the only public surface
```

- Built on Radix primitives, Tailwind preset from tokens, Lucide icons, Source Serif 4 and Source Code Pro self-hosted, with the Noto Serif fallbacks for Hindi and other Indian languages loaded only when needed.
- Light, dark and the `immersive` token set (call room) are all in `tokens.json`.
- `libs/ui-shared`, `components/v2`, Carbon React and the helpline components are removed by the end.

## Phases

### Phase 0: Audit and baselines (small)

- Commit the unified guard baseline (already staged: `design-system/adminGuard.test.ts`, `adminBaseline.json`) and widen it to helpline.
- Capture Playwright screenshots of every route in light and dark, so each wave can show a before and after.
- Done when: baselines and screenshots are in the repo and CI runs them.

### Phase 1: Build the library (largest single piece, no screens change)

- Scaffold `libs/design-system` and the token build. Fonts, icons and the reduced-motion hook.
- Build the components in the order the screens need them (batches below). Each ships with: the component, a unit test (keyboard, focus, ARIA), a light/dark screenshot test, and its card in the Design System tab.
- Batch 1, primitives: Button, Field, Select and Combobox, Choice controls, Tag, Avatar, Tooltip and popover, Card, Tabs.
- Batch 2, structure: Table, Overlays (dialog, side panel), Feedback (toast, notice, banner), Navigation (sidebar, header, breadcrumbs), Loading and empty, Pagination, Accordion.
- Batch 3, rich: Command palette, Progress, Date and time, Filtering and bulk actions, Menu, Upload, Chart.
- Batch 4, product: Chat, Rich text, Call room and audio, Dashboard, Gamification, Community, Media cards, Records, Templates.
- Done when: every row of `COMPONENT-MAP.md` has a built, tested component.

### Phase 2: Enforcement (small, lands with the first batch)

- One guard replaces the three: no design literal, no raw control, no import of Carbon React, `ui-shared`, `v2` or a screen-local control, anywhere in admin or helpline. The baseline can only go down; it is deleted when it reaches zero.
- CODEOWNERS: `libs/design-system/`, `tailwind` config, `styles.css`, the guard, its baseline and the docs need the design-system owners.
- Branch protection on `master` so CODEOWNERS and CI are enforced (done: the `master` ruleset requires a PR, code-owner review and the `docs-guard`, `concepts`, `gitleaks` and `dead-code` checks; the ally-web lint, typecheck and Vitest checks are not required yet, see the Release Process page).
- ESLint `no-restricted-imports` and `no-restricted-syntax` for the same rules, so editors flag it before CI.
- Done when: a deliberate violation fails CI and cannot be merged without the owners.

### Phase 3: The Design System tab (small)

- A read-only admin tab, "Design System", rendering the live library from `tokens.json`: foundations, every component with variants and states, light and dark, both densities, reduced motion, and the usage rules.
- Remove and redirect `/designsystem` (now redirects to the admin tab `/design-system`), `/dev/v2-components` and the Good Bots design-system panel (that one goes with the Good Bots wave), plus their menu entries, tests and docs. Not `/component-library`: it is a content feature, not a design-system viewer.
- Done when: there is exactly one place to see the design system and the old routes redirect to it.

### Phase 4: Migrate surface by surface (the long part)

Each wave: swap screens to library components, delete the replaced old components, update the baseline downward, screenshot before and after, keep tests green. Roll out behind a per-user toggle `DESIGN_SYSTEM_V2`, owner-only at first, so nothing changes for anyone else until it is promoted, and it can be switched off.

| Wave | Surfaces                    | Notes                                                                                                                     |
| ---- | --------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| 1    | Product Hub                 | Smallest and already owner-only; the proving ground.                                                                      |
| 2    | Admin shell                 | Sidebar, header, page header, tables, forms, side panels, dialogs: everything shared by every admin page.                 |
| 3    | Admin pages by area         | Learning and content, simulations, people and organisations, analytics, settings, roadmap and tooling. Several sessions.  |
| 4    | Good Bots and visitor pages | Includes the public bot page, which is its own small bundle: the library must stay light enough for it. Customer-visible. |
| 5    | Helpline                    | A second app with its own components; largest customer-visible change.                                                    |
| 6    | Cleanup                     | Delete `libs/ui-shared`, `components/v2`, Carbon React, the old fonts, the old viewers, and the baseline.                 |

### Phase 5: Docs and tests (in every wave, finished at the end)

- Rewrite the agent docs (`ally-web/CLAUDE.md` and `AGENTS.md`, the root `CLAUDE.md`), the wiki pages, the concepts card, and replace `docs/good-bots-design/`.
- Merge the Hub token test, the Good Bots ratchet and the staged guard into the one guard, then delete them (the Good Bots ratchet stays, shrinking, until its listed screens are clean).
- Update `.docs-map.yml` so CI enforces the docs.
- Done when: one set of docs, one guard, no reference to the old systems.

## Risks and how we handle them

- **Customer-visible change** (Good Bots, helpline): per-user toggle, owner-only first, screenshots reviewed before promotion, instant rollback.
- **Bundle size** (Radix, fonts, the bot page bundle): self-host and subset fonts, load Indian-script fallbacks on demand, budget checked in CI (`Bot page size budget` exists already).
- **Multilingual text**: each wave tests Hindi and one other Indian language for line breaks and clipping.
- **Accessibility regressions**: keyboard, focus and contrast tests per component; Radix supplies the behaviour.
- **Scope creep**: no new features during migration; the library adds only what the component map lists.
- **Long-running branches**: waves are small and merged to `master` behind the toggle, never held.

## Decisions made

1. Owners in CODEOWNERS: the existing dev team (`@HelloAllyTech/helloallydevs`). It already approves docs, so any one developer can approve a design-system change; a smaller team is a one-line change later.
2. Git: the design work lives on its own branch and PR, separate from the small Hub font fix.
3. Branch protection on `master`: applied as a repository ruleset (a pull request, code-owner review, resolved conversations, seven required checks, no bypass except the Repository admin role). The ally-web checks are not required because they don't report on PRs outside ally-web; making them required needs a job-level `changes` gate in that workflow.
4. Wave sign-off: the product owner approves every wave's before and after screenshots, and the owner-only `DESIGN_SYSTEM_V2` toggle stays on until they promote it.
