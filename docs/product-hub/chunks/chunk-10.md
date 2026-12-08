# Chunk 10b: Cut-over

> **Waits for Gopi's go.** Don't start this chunk, run the final refresh, switch the toggle or retire
> anything until the owner says so in words. Until then the Hub stays Dark and owner-only, and the old
> Roadmap stays live and unchanged (CONTEXT rule 7, plan HP7).

> **Hard rule (Gopi, 2026-12-08): no old Roadmap data is removed, changed or corrupted.** No `DELETE`,
> `UPDATE`, `TRUNCATE`, `DROP` or `ALTER` on `product_roadmap` or any `roadmap_*` table, in code or in a
> migration. The Hub reads them; it never writes them. Migrations are additive and touch Hub tables
> only.

Chunk 10 is split. **10a** (separate session; notes in `notes/CHUNK-10A-NOTES.md` <!-- docs-path-lint: planned -->)
built the one-way, re-runnable copy of the old Roadmap into the Hub (Settings › Old Roadmap: **Bring
them over** / **Refresh**, an optional daily refresh) and the menu switch (`PRODUCT_HUB` holders see
Product Hub in Roadmap's place; migration 1994720000000). **This brief is 10b only**: the cut-over
itself.

**Needs on `master` first:** chunks 08 and 09, chunk 10a, and the owner's answers below.

**Read first:** `docs/product-hub/CONTEXT.md` (rules 1–9 above all); `docs/product-hub/plan.md` (HP1,
HP7, HP9, HP10); `notes/CHUNK-10A-NOTES.md` <!-- docs-path-lint: planned --> (how the copy and refresh
work, what they skip, how to re-run them); `notes/CHUNK-03-NOTES.md` (mapping gaps 1, 3 and 9);
`notes/CHUNK-05-NOTES.md` (reopen holders for imported ideas); `notes/CHUNK-07-NOTES.md` (people
options and the email opt-out at Live); `notes/CHUNK-09-NOTES.md` (open questions on conflicts);
`notes/CHUNK-01-NOTES.md` (the Builder capability entry).

## Before you start: ask the owner

1. Is the 10a copy's review finished, and is the final refresh to run now?
2. CHUNK-03 gaps 1, 3 and 9, if 10a left any open (check its notes).
3. CHUNK-05 question 2: who may reopen an imported idea whose owner has left.
4. CHUNK-07 question 1: the daily email's opt-out before anyone but the owner receives it.
5. Who goes Live: everyone with a Roadmap role, or a group first.
6. How long the old Roadmap stays read-only before its screens are retired.

## Build, in this order

1. **Back up the old Roadmap first.** Before anything else, and again right before step 2 runs in
   production: a full copy of `product_roadmap` and every `roadmap_*` table (`pg_dump --data-only -t`
   or `CREATE TABLE … AS` into a separate backup schema). Record row counts and a checksum per table.
   Check that the backup restores into a scratch database. Say in the notes where it is kept and for
   how long. No later step runs without it.
2. **Final refresh.** Run 10a's **Refresh** once more so the Hub holds the latest old Roadmap. It is
   one-way: it reads the old tables and writes Hub tables only. Afterwards compare the old tables'
   row counts and checksums with the backup; they must be identical.
3. **Hub Live for everyone.** `PRODUCT_HUB` gets the default or role grant the owner chose. People
   options widen from toggle holders to Settings' people (CHUNK-07). Give the Hub a Builder capability
   entry and drop `product-hub` from `BUILDER_CAPABILITY_EXEMPT_MODULES` (CHUNK-01).
4. **Old Roadmap read-only.** Its screens stay reachable but every write path refuses (API guard on the
   old Roadmap's create, edit, move and delete endpoints; the UI hides the controls and says where the
   work moved). Its tables and rows stay exactly as they are.
5. **Then retired, when the owner says.** Old Roadmap routes redirect to their Hub counterparts and the
   menus point at the Hub. The tables are kept, read-only, with every row. Dropping them is not part of
   this chunk, and never happens without a later, separate go from the owner and a fresh backup.
6. **The Product Manual.** Propose the Hub's Manual page (every chunk deferred it to here); the PR's
   `Manual:` line carries the proposal id.

## Not in this chunk

The copy and refresh themselves (10a). Design and Engineering docs (11), routes (12), the proactive Hub
(13). Changing the interview engine (agree first with anyone working on chunk 11). Deleting, editing or
migrating any old Roadmap row.

## Done when

- The backup exists, restores, and its counts and checksums are written in the notes.
- After the final refresh, Live switch and read-only switch, the old tables' counts and checksums still
  match the backup (a test or script checks this; run it locally on a copy and in the release notes).
- A test proves every old Roadmap write endpoint refuses once read-only is on, and that no 10b code
  path issues `INSERT`, `UPDATE`, `DELETE`, `TRUNCATE`, `DROP` or `ALTER` on an old Roadmap table.
- With the toggle off for someone, nothing changes for them until the owner switches it.
- ally-be and admin tests, lint, typecheck and build pass; any migration additive, Hub tables only,
  run up, down and up.
- `docs/product-hub/notes/CHUNK-10B-NOTES.md` <!-- docs-path-lint: planned --> with the code map,
  decisions, backup location, Context Library codes, how to try it, the `Manual:` line, chunk 11's
  brief, and the "Current chunk" line in CONTEXT.
