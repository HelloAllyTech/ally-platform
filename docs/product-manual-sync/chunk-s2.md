# Chunk S2: code anchors, impact mapping, freshness (observe only)

No model calls, no page edits. Goal: for every queued commit, know which pages it touches and which
user-facing code no page covers, and show it to staff.

## Build
- Migration `1996305000000`: `manual_pages.code_anchors`, `synced_sha`; `manual_sync_events.files`,
  `affected_pages`, `gap_files`, `impact_at`.
- `ManualImpactService` (5-minute tick): list a commit's changed files from GitHub, map them to pages.
- Mapping rules (`util/manual-impact.util.ts`): a page's anchors are its own `code_anchors` (folder prefix
  or glob), else its surfaces' folders (coarse fallback). A user-facing path (controller, gateway, toggle
  constants, web app source, mobile `lib/`, AI app code and prompts; never tests, docs, migrations, CI) that
  no page covers is a gap.
- `GET /v1/product-manual/admin/sync/freshness`: pages with unprocessed commits under them (count, oldest),
  gap commits, unanalysed count, pages still on fallback anchors.
- `PUT /v1/product-manual/admin/sync/anchors/:slug`: set a page's anchors (metadata, no revision).

## Not in S2
- The Freshness panel UI in ally-web (S2b), and seeding real anchors for the existing pages (S3 does it with the editor agent, since it needs reading each page).
