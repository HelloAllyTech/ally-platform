# Product Hub layout and Roadmap (12-15)

Branch `hub-layout-roadmap`. Four changes agreed with the owner on 12-15 (memory
`hub-notes-manual-opps-po-decisions`); two sibling sessions work alongside: Home capture (notes)
and the manual-Opportunity interview with the product owner's Decisions.

| # | Change | State |
|---|---|---|
| 3 | Released column shows every release | Built, tested locally (commit `feat(product-hub): Released shows every release, newest first`) |
| 1 | Tools become Settings tabs | Built, tested locally (owner's go 12-15 on the canvas "Product Hub · design") |
| 2 | Search on Roadmap only, tabs up a row | Built, tested locally |
| 4 | Decluttered PRD view | Built, tested locally |

## 3. Released shows every release

**Why:** the board kept only the last 30 days in Released (`RELEASED_DAYS` in `RoadmapBoard.tsx`).
Older releases went to Closed behind "Show closed". On prod all 482 old-Roadmap releases are Hub
Opportunities at stage `released` (checked read-only 12-15), so none of them showed in Released.

**Code map**
- `ally-be/src/product-hub/opportunities/opportunities.service.ts` (`feed`): an imported
  Opportunity now sends its old item's `releasedAt` (`OldItemView.releasedAt`, from
  `old-roadmap-link.ts`); it sent `null`. `stageSince` stays `null` for imported items (their stage
  history is the old Roadmap's). Test: `test/opportunities.spec.ts`, "shows a released import as
  Released…".
- `ally-web/.../ProductHub/roadmap/RoadmapBoard.tsx`:
  - `columnOf`: `released` → Released always; Closed = `not_pursuing` + `archived` only.
  - `sinceOf`: a released item is dated by `releasedAt ?? stageSince`, so the existing
    newest-first sort orders Released by release date. Undated releases go last.
  - `settledDate`: "13 Dec", or "15 Dec 2024" when it is another year (old releases go back years).
  - Board card: "No leader yet" is grey on Released/Closed (nothing to do), red elsewhere as before.
  - List view: work in flight first (longest in stage first, as before), then Released and Closed
    newest first; the days column shows the date for those. Without this, hundreds of years-old
    releases would sit at the top of a "days in stage ↓" list.
- `copy.ts` `boardCopy.column`: Released "Live, newest first"; Closed "Not pursuing or archived".
- Tests: `__tests__/roadmap.test.tsx`, "12-15: Released holds every release…" and "12-15: the list
  puts work in flight first…"; the R4b test now expects a 60-day-old release in Released.

**Toggle-off:** no shared code changed. The feed and board are Hub-only (`PRODUCT_HUB`); the feed
field is additive (`releasedAt` already existed, it was `null` for imported rows).

**How tested locally** (ally-be :8001 and admin :8081 from this worktree): added four `[TEST]`
released items to the local old Roadmap (2, 45, 200 and 730 days ago), ran Settings › Old Roadmap
import › Check, then Bring them over. All five local releases show in Released, newest first, with
"+ 2 more"; the two-year-old one reads "15 Dec 2024". List view with Show closed: in-flight rows
first, releases last, newest first. Screenshots are in the session group's shared notes folder
(`screens/item3-*.jpg`), not in the repo.

Checks: ally-be jest `opportunities.spec.ts` (65 pass), eslint, prettier, `tsc --noEmit`;
ally-web Hub vitest (42 files, all pass), `tsc --noEmit -p tsconfig.app.json`, prettier.
Committed with `HUSKY=0` (worktree hook, memory `feedback_worktree_precommit_relative_paths`)
after running those checks by hand.

**Manual:** none. The Hub is owner-only (Dark), and the Product Manual has no Hub page yet.

## 1, 2, 4: header, Settings tabs, PRD

Drawn on the Design canvas "Product Hub · design" (the one Hub canvas since 12-15; the four older
Hub canvases were deleted with the owner's yes). Built after the owner's go.

**2. Header: no title row, search on the Roadmap only**
- `HubHeader.tsx`: the title row (title, about line, search, Tools, phone search button) is gone.
  The header is the admin's trail, which now ends on the page itself (`Product › Product Hub ›
  Roadmap`), plus the phone's Menu button beside it. The page's name stays the h1, `sr-only`
  (`hub-page-title`). The tool pages' trail runs through Settings.
- `HubSearch.tsx`: takes `focus` (autofocus; defaults to `phone`) and `className`.
- `roadmap/RoadmapBoard.tsx`: the search sits at the right end of the filter bar (240px, 280px from
  xl so it stays on the row at 1440 with Recent open); on a phone a full-width field under the
  filters, not focused on arrival. The "Amber = …" hint shows from 2xl only, for room.

**1. Tools become Settings tabs**
- `settings/SettingsTabs.tsx` (new): Settings' tab bar. The Hub's sections, a divider, then each
  tool the person can open (Manual, Strategy, Interviews, Updates, each with the gate it had in the
  Tools menu, `useToolLinks`), then Old Roadmap import. On the Manual, a "Manual | Settings" switch
  at the right end for whoever may change the Manual's settings. Strategy's settings stay in its own
  list (owner only). The old Roadmap itself stays linked from its import's page.
  `SettingsFrame` = the tabs over a tool's pages.
- `ProductHub.tsx`: the Interviews, Manual, Strategy and Updates routes sit under `SettingsFrame`.
  Addresses are unchanged (`/product-hub/manual…`), so old links still work; Bugs stays a main tab.
- `HubTabs.tsx`: Settings is lit on the tools' pages. `HubSettings.tsx` draws `SettingsTabs` instead
  of its own nav. `HubPanel.tsx`: the phone drawer's Tools list is gone. `HubTools.tsx`: the Tools
  menu component is gone; `useToolLinks` / `hubToolLinks` stay (gates).

**4. PRD decluttered** (`roadmap/PrdDocument.tsx`; `PrdDocument` / `PrdDocumentView` props unchanged)
- One header line: PRD, the version as quiet text (still the version `<select>`), "Updating …" inline
  in amber (the whole sentence is its tooltip), Copy for Claude Code as a text button, and ⋯.
- ⋯ (a button and panel): Download, How it was decided, then the page's note (leader and build) and
  the checks line that was the footer.
- Gone: the lock icon, the amber banner, the row of section links, the footer bar, the outlined
  buttons. Edit shows on hover or keyboard focus on pointer screens, always on touch. Sources are
  grey dotted links after "Sources:".

**Tests** (ally-web): `shell.test.tsx` (trail ends on the page, no title row, search or Tools; no
Tools in the drawer), `settings.test.tsx` (tool tabs in order, Old Roadmap import lit, `../HubTools`
and `OldRoadmap` mocked), `manual.test.tsx` (Manual tab and its switch), `roadmap.test.tsx` (search
in the filter bar, ⋯ contents and open/close, "Updating…" line, no section links).

**How tested locally:** admin from this worktree on :8091 (the `hub-layout-admin-8091` preview config, outside the repo) against the backend another session had on :8001; the four ports' owners
were left alone. Checked Home, Roadmap (search, results), Settings › People, Manual (switch),
Strategy, Old Roadmap import, an Opportunity's PRD (⋯ open, Edit on hover) and the Roadmap on a
phone. Screenshots: `screens/item1-*`, `item2-*`, `item4-*` in the shared notes folder. That
backend lacks this branch's `releasedAt` change, so Released there is not newest-first; item 3 was
checked on this branch's own backend earlier.

Checks: Hub vitest 42 files / 546 tests, `tsc --noEmit -p tsconfig.app.json`, eslint (changed
files), prettier.

**Toggle-off:** everything is under `/product-hub/*`, behind `PRODUCT_HUB`. The old Roadmap, its
Manual and Strategy pages are untouched.

**Manual:** none. The Hub is owner-only (Dark) and the Product Manual has no Hub page.

## Open questions

- Released could reach hundreds of cards behind "+ N more" on prod (482). If expanding the column
  gets heavy, a "Show 20 more" step is the next move. Not needed yet.
- Prod imported releases with no `releasedAt` on the old row sort last, undated.
