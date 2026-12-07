# Chunk 02: Hub shell and Settings screens

**Read first:** `docs/product-hub/CONTEXT.md`; `docs/product-hub/plan.md`; `docs/product-hub/notes/CHUNK-01-NOTES.md` <!-- docs-path-lint: planned -->
for the Settings API; the admin dashboard's docs and how `ally-web/apps/ally-admin-dashboard/src/pages/Roadmap`
is routed and gated; the shared UI components in `ui-shared`. Ask the owner for the design canvas
(Settings boards and the Hub header). It isn't in this repo.

## Goal

A **Product Hub** section in the admin dashboard, visible only with the `PRODUCT_HUB` toggle. It has
its header and three empty sections, plus the Settings screens that edit chunk 01's model.

## Build

1. **Section and header.** One sidebar entry, **Product Hub**. Its header has Home, Needs you (with a
   count badge, 0 for now) and Roadmap, a **Tools** menu for the old Roadmap's tools during the
   transition, a Settings link, and the signed-in person. The old Roadmap entry stays as it is.
2. **Empty states for Home, Needs you and Roadmap**, written as what will be there and what to do
   now. Search the Context Library for empty-state guidance first, and keep system words out of the
   labels.
3. **Settings: People & decisions.**
   - The "product owner assigns leaders" switch, the product owner picker, and the reminder delay.
   - The decision rows (role or person, backup).
   - People and their expertise tags as a table, with a tag filter bar that scrolls sideways (rows
     never wrap).
4. **Settings: Pieces & criteria**, as master–detail:
   - **Left:** the pieces, each with its criteria count.
   - **Right:** the selected piece's interviewing agent, its default expertise, and a criteria
     table (check, who can answer, counts as met when, required).
   - Add a check, edit, reorder and archive.
   - Shows the current version and who last edited it. Saving says that ideas already being
     interviewed keep their version.
   - Under the table, which types need this piece, linking to Types.
5. **Settings: Types.** The types × pieces matrix as a table you can edit, with the four cell values
   in plain words ("Required", "Required if it has screens", "Optional", "Not used").
6. **Permissions in the UI.** People without the edit permission see Settings read-only, with a
   one-line reason.

## Not in this chunk

Capturing ideas (chunk 04), the old-Roadmap review screen (chunk 03), and phone layouts beyond
responsive behaviour. Every screen must still work at 390 px wide.

## Done when

- With the toggle off, nothing changes for anyone. With it on, the section and Settings work
  against the chunk 01 API.
- Vitest covers the matrix editor, the criteria editor's versioning message, and read-only mode.
- Admin lint, typecheck, test and build pass.
- `docs/product-hub/notes/CHUNK-02-NOTES.md` <!-- docs-path-lint: planned --> lists the routes, components reused,
  and Context Library codes applied.
