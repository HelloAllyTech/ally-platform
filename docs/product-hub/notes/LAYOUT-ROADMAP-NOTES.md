# Product Hub layout and Roadmap (12-15)

Branch `hub-layout-roadmap`. Four changes agreed with the owner on 12-15 (memory
`hub-notes-manual-opps-po-decisions`); two sibling sessions work alongside: Home capture (notes)
and the manual-Opportunity interview with the product owner's Decisions.

| # | Change | State |
|---|---|---|
| 3 | Released column shows every release | Built, tested locally (commit `feat(product-hub): Released shows every release, newest first`) |
| 1 | Tools become Settings tabs | Mocked up, waiting for the owner's go |
| 2 | Search on Roadmap only, tabs up a row | Mocked up, waiting for the owner's go |
| 4 | Decluttered PRD view | Mocked up, waiting for the owner's go |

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

## 1, 2, 4: proposals (not built)

The mockup (`hub-layout-mockups.html` in the shared notes folder) shows each one, current and
proposed side by side:
- **Header:** the title row (title, search, Tools) goes, so the tabs become the first row under the
  breadcrumb. Search moves to the right end of the Roadmap's filter bar.
- **Settings:** eight tabs: People & decisions, Pieces & criteria, Types, Manual, Strategy,
  Interviews, Updates, Old Roadmap. A tool tab opens the tool with its list. A [Tool | Settings]
  switch appears where the tool has settings (Manual, Strategy, and Old Roadmap's open/Import). Old
  `/product-hub/manual…` style links redirect. The Tools menu and the drawer's Tools section go.
- **PRD:** one quiet header line, with the version as text, "Updating…" inline, Copy for Claude
  Code, and ⋯ for Download, How this was decided and the leader/build line. The section-links row
  and the footer bar go. Edit shows on hover or focus. Sources become one grey line of links.
  `PrdDocument` / `PrdDocumentView` props stay the same for the sibling's draft-PRD screen.

## Open questions

- Released could reach hundreds of cards behind "+ N more" on prod (482). If expanding the column
  gets heavy, a "Show 20 more" step is the next move. Not needed yet.
- Prod imported releases with no `releasedAt` on the old row sort last, undated.
