# Chunk 10j: the Product Manual in the Hub

**Design:** board `project/HubManual.dc.html` in the design console. The boards live with the owner,
not in this repo.

The old Roadmap's Product Manual moves into the Hub's left panel, the way chunk 10e moved User
Interviews. The manual, its API and its rules stay where they are: the Hub reads and writes through
the existing `/v1/product-manual` endpoints and the RTK slice `api/productManual.ts`. No Hub table, no
migration, no ally-be change.

## What a `PRODUCT_HUB` holder sees

- **Left panel:** New idea · Needs you · Interviews · **Manual** (Bugs and Updates land between
  Interviews and Manual from their own chunks). Manual shows for whoever could open `/roadmap/manual`
  today: the `product_manual` toggle, `view:admin:product-roadmap` and a Roadmap role
  (`GET /v1/roadmap/me/role`, not none).
- **Panel middle on Manual:** "Product manual", the search field ("Search the manual ⌘K", it opens
  the manual's search palette) and a filter button that shows the tree's Role and Surface chips, the
  contents tree (sections, then pages; the old `TreeRail`, with titles wrapping), and "Recent changes ·
  Map" at its foot.
- **A page** (`/product-hub/manual/:slug`): breadcrumb, the title as H1 (wraps, never cut off), the
  status line ("Updated 9 Dec · Checked against the code 8 Dec" or "Not yet checked" · "Ships in next
  release"), History (the page's change log, with Restore) and ⋯ (ask about or start a draft from the
  selected text, Map, and Manual settings for those who run the manual); the body in a card; a right
  column with On this page and Pages that link here; sections list their pages under "In this
  section".
- **The front page** (`/product-hub/manual`) is the old Manual's home (sections as cards); the map is
  `/product-hub/manual?view=map`.
- **Ask:** a composer at the bottom ("Ask the manual, or ask it to change this page…"). Sending opens
  the old Manual's chat in its place: the same stream with the page as context, sources, "Edited X ·
  Undo", past chats and the drafts tray. Closing it brings the one-line composer back; the
  conversation stays while you move between manual pages.
- **Settings › Manual** (`/product-hub/settings/manual`), only for `product_roadmap_manage` holders:
  the old drawer's sections (weekly updates, budget and spend, Run now and recent runs, proposals,
  import, agent keys). ally-be's `canAdminister` still decides; anyone else is sent to People.
- Every link inside the manual (wikilinks, citations, the change log, drafts, the map) stays in the
  Hub: `ManualDataContext` gained an optional `hrefFor`, unset on the old Roadmap.

Only for `PRODUCT_HUB` holders (everyone else sees no change, with tests):

- The old Roadmap's "Product Manual" tab and the phone More sheet's entry go
  (`RoadmapTopNav.tsx`, `RoadmapAreaNav.tsx`); the Hub's Tools loses its Product Manual link
  (`HubHeader.tsx`).
- `/roadmap/manual` and `/roadmap/manual/:slug` redirect to `/product-hub/manual[/:slug]`
  (`ManualHubRedirect`, inside the routes' existing permission, toggle and Roadmap-role gates).

## Not as the board shows it

- **"Ships in next release" passages.** The manual marks release state per page
  (`releaseState: 'next'`), not per passage, so the whole body of such a page sits on the yellow, with
  a one-line note above it. Passage-level marking needs ally-be to record which text changed since the
  last release (owner's call).
- The board's helper line under the composer is design annotation, not shown.

## Code map

| Where | What |
|---|---|
| `pages/ProductHub/manual/access.tsx` | Who sees the Manual and its settings; `WithRoadmapRole` |
| `pages/ProductHub/manual/useHubManual.ts` | The tree and context value (links in the Hub), the panel ↔ page store (palette, filters, change log) |
| `pages/ProductHub/manual/ManualPane.tsx` | The panel's middle on Manual |
| `pages/ProductHub/manual/HubManualPage.tsx` | The page: front page, a page, the map, the ask bar, palette and change log |
| `pages/ProductHub/manual/copy.ts` | The Hub's own words (the rest is `en.productManual`) |
| `pages/ProductHub/settings/ManualSettings.tsx`, `HubSettings.tsx` | Settings › Manual |
| `pages/ProductHub/HubPanel.tsx`, `hubRoutes.ts`, `ProductHub.tsx`, `HubHeader.tsx`, `copy.ts` | The nav item, addresses and route (lazy, like the old one), phone title, Tools |
| `pages/Roadmap/manual/…` | Reused: `TreeRail` (`showFilters`, `wrapTitles`), `AdminDrawer` (`ManualAdminSections`), `useManualHref` in the link sites, `ManualHubRedirect` |
| `pages/Builder/roadmap/components/RoadmapTopNav.tsx`, `RoadmapAreaNav.tsx`, `routes/RouteLayout.tsx` | Toggle-holder-only hiding and the redirect |

(All under `ally-web/apps/ally-admin-dashboard/src/`.)

## Tests

`pages/ProductHub/__tests__/manual.test.tsx` (panel item, order and gates; the tree, filters,
Recent changes and Map; a page with status line, links in the Hub, On this page and backlinks;
History; search to a page; the ask composer; settings for managers only);
`pages/Roadmap/manual/__tests__/ManualHubRedirect.test.tsx` (toggle off: unchanged; on: redirect, <!-- docs-path-lint: ignore -->
same page); `ManualNav.test.tsx` (the tab and More sheet entry leave only with the toggle; both suites went with
the old Roadmap on 2026-12-30).

Manual: none — Dark, owner-only (`PRODUCT_HUB`); the old Manual is unchanged for everyone else.
