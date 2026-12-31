# Chunk 10k: Product updates in the Hub

**Built 2026-12-09.** Admin only: no ally-be change, no table, no migration.

**Design:** the design console board `HubUpdates` (row "Product updates in the Hub"). The board
lives with the owner, not in this repo.

The old Roadmap's Product updates tab moves into the Hub's left panel, the way chunk 10e moved User
Interviews. The updates, their API and their rules stay where they are: the Hub reads and writes
them through the existing endpoints (`GET /v1/product-updates`, `GET /v1/product-updates/:id`,
`PATCH /v1/product-updates/:id`, `GET /v1/product-updates/status`, `POST /v1/product-updates/run`,
the digest-recipient routes) and the existing `api/productUpdates.ts` slice.

## Who sees it

- **In the Hub:** Updates shows in the panel for a `PRODUCT_HUB` holder (the Hub's own gate) who
  also has what the old page needs today: the `EDIT_BLOG` permission and the `product_updates`
  toggle (`canSeeUpdates` in `updates/useHubUpdates.ts`, the same rule as the old Roadmap tab and
  the `/product-updates` route). Without either, there is no panel item and its pages say they
  aren't open.
- **For `PRODUCT_HUB` holders only:** the old Roadmap's "Product updates" top tab is hidden
  (`RoadmapTopNav.tsx`), and `/product-updates` redirects to `/product-hub/updates`
  (`ProductUpdatesRoute` in `RoadmapProductUpdatesPage.tsx`, inside the route's existing `EDIT_BLOG`
  and `product_updates` gates, before the Roadmap-role gate, so it applies with or without a
  Roadmap role).
- **Everyone else:** unchanged. With a Roadmap role, `/product-updates` is the page in the Roadmap's
  frame; without one (a blog editor outside the Roadmap), the page alone.
- Product updates was already out of the admin sidebar and the Hub's Tools menu, so
  `deriveNavigationItems` and `hubToolLinks` need no change.

## What a holder sees

- **Panel nav:** New idea · Needs you · Interviews · **Updates** · Manual (chunk 10j). Bugs, built
  in parallel, goes between Interviews and Updates (board order: … Interviews, Bugs, Updates,
  Manual). The old Roadmap hides both the Product updates and Product Manual tabs for a
  `PRODUCT_HUB` holder only.
- **The list** (panel middle, and the page itself on a phone): "Product updates", a picker with
  All updates, Live and Waiting on release (the old Status filter), each with its count, and a
  Filters button with a count badge and Clear: Audience (Any, Public, Internal), Surface (Any or one),
  Kind (New, Improved, Fixed) and Show hidden. Typing in the picker narrows the lists by name, and
  text that names none searches (the old page's search: title, summary or team notes, debounced),
  as the Hub's Roadmap list does. Rows: the title, wrapping in full (titles are at most 90
  characters, so never cut off), then chips for Kind, Live or Waiting, Edited and Hidden, then
  audience · surfaces · the day it went live. Pages of 100 behind "Load more".
- **The top strip** on every Updates page: the old `StatusStrip` (Schedule, Last run with its error,
  Merges still being processed, Public, Waiting on release, Run now), plus "Daily email", which
  opens the old `DigestRecipients` editor in a dialog. When a run finishes, the update lists are
  fetched again.
- **An update** (`/product-hub/updates/:id`): "Product update", the old side panel's fields (Title,
  Public summary, Team notes, Kind, Audience, Area, Surfaces, Hide from the public changelog) with
  the same counters, limits (90 / 320 / 2,000, at least one surface, title and summary required)
  and save rule: Save sends only the fields that changed, and ally-be locks exactly those from the
  automation. Cancel puts the saved values back. Then "Merges" ("✓ live on …" or "waiting on …").
  On the right, "From the automation" (read-only) and **Linked**.
- **Linked:** the merges' commit subjects are already in the single-update response, so any
  `OPP-` code in them (normalised to four digits) links to that Opportunity in the Hub
  (`/product-hub/roadmap/OPP-…`), with its title once the Hub answers. The section is absent when no
  merge names one. Team notes are not read for codes.

### Reuse

The old components were split so both pages share them, without changing the old page:
`ProductUpdatePanel.tsx` now exports `useProductUpdateForm` (values, changes, dirty, why it can't
save, reset), `ProductUpdateFields`, `AutomationFacts` and `MergesList`, and the side panel is
built from them. `StatusStrip` and `DigestRecipients` take an optional `className` (their frame) and
the strip a `trailing` slot. `useProductUpdates.ts` exports `useProductUpdatesAutomation` (status,
polling while a run is in flight, a callback when it ends).

### Code map

| Where | What |
|---|---|
| `pages/ProductHub/updates/useHubUpdates.ts` | Who may see Updates, the list's shared choice (view, filters, search, pages), the queries and counts |
| `pages/ProductHub/updates/UpdatesList.tsx` | The panel's middle on Updates, and the phone list |
| `pages/ProductHub/updates/UpdatesPages.tsx` | The strip with Daily email, the index, an update (edit, merges, automation, Linked) |
| `pages/ProductHub/updates/copy.ts` | The Hub-only words; the rest are the old page's `en.productUpdates` |
| `pages/ProductHub/HubPanel.tsx`, `hubRoutes.ts`, `ProductHub.tsx`, `HubHeader.tsx`, `copy.ts` | The nav item, the addresses and routes, the phone title |
| `pages/ProductUpdates/*` | The shared pieces above |
| `pages/Builder/roadmap/components/RoadmapTopNav.tsx`, `pages/Roadmap/RoadmapProductUpdatesPage.tsx`, `routes/RouteLayout.tsx` | The holder-only hiding and the redirect | <!-- docs-path-lint: ignore -->

(All under `ally-web/apps/ally-admin-dashboard/src/`.)

### Tests

`pages/ProductHub/__tests__/updates.test.tsx` (panel item and its `EDIT_BLOG` and `product_updates`
gates, the list, chips and full titles, views and counts, search, filters with badge and Clear,
Load more, the phone list, the status strip and its error, Run now, Daily email, the edit form and
its payload, Cancel, limits, a failed save, Linked, a missing update);
`pages/Roadmap/__tests__/productUpdatesRoute.test.tsx` (toggle off: the page alone without a Roadmap <!-- docs-path-lint: ignore -->
role and in the frame with one; toggle on: redirect either way);
`pages/Roadmap/__tests__/RoadmapNavTabs.test.tsx` (the tab: unchanged for blog editors with the <!-- docs-path-lint: ignore -->
toggle, needs both, gone for a Hub holder). The old page's suites (`pages/ProductUpdates/__tests__`)
pass unchanged.

Manual: the change is visible only to `PRODUCT_HUB` holders (the owner), so
`Manual: none — Dark, owner-only (PRODUCT_HUB)` holds, as for 10e.

### Open questions

1. **Kind has no API filter.** `GET /v1/product-updates` filters by status, audience, surface,
   hidden and search, not kind, so Kind narrows the updates already loaded; with Kind on, the count
   is what's loaded and shows "+" while more pages remain, and the picker's per-list counts are
   hidden. An additive `kind` query parameter in ally-be would make it exact.
2. **More than 500 updates.** The list loads at most five pages of 100 (the API's ceiling per
   request). Today there are about 200.
3. **Audience and Surface are single choices** because the API takes one value each.
