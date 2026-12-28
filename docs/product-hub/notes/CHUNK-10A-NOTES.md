# Chunk 10a notes: copy the old Roadmap into the Hub, and the menu switch

What it does, in one paragraph: a Settings editor opens Hub Settings › Old Roadmap, reviews chunk 03's
dry run, and presses **Bring them over**. Every old Roadmap item becomes a Hub idea that lands
quietly (Not started, Opportunity or Closed; no questions, notifications or emails) and is marked
"From the old Roadmap · OPP-x". **Refresh** (or the optional daily tick) brings later changes across:
new items are added, edited ones updated, archived or declined ones closed, and only items whose text
changed are re-graded. The copy is one-way: the old Roadmap is only read. Someone holding
`PRODUCT_HUB` now sees **Product Hub** in the sidebar in place of **Roadmap**, with the old Roadmap
one click away; without the toggle the menu is exactly as before.

Manual: none — the Hub is still Dark and owner-only (`PRODUCT_HUB` is granted person by person, no
role or default); nobody outside the owner sees the import panel or the menu switch. The Product
Manual page for the Hub is proposed at 10b (the cut-over itself).

## Code map

ally-be (`ally-be/src/product-hub/`)

- `old-roadmap/old-roadmap-import.service.ts`: `OldRoadmapImportService`. `start` / `stop` /
  `status` for the routes, `dailyTick` for the scheduler, and the copy itself: `copyOne` per item
  (add, unchanged, Hub-owned text update, or owned update with re-grade and prefill), then
  `closeGone` for items no longer on the old Roadmap. Workers at concurrency 3, checked against the
  $10 cap before each grade.
- `old-roadmap/old-roadmap-import.rules.ts`: pure rules: `stateFor`, the three hashes, `ideaText`
  (end-person items carry a pointer only), `hubOwns`, `dryRunGradeUsable`, `prefillEvidence`.
- `old-roadmap/old-roadmap-import.store.ts`: `ImportStorePort` and its SQL implementation. Writes only
  `product_hub_ideas`, the two import tables, and (through `SqlPieceTx`) pieces, evidence, events
  and Opportunities of ideas it owns. A spec guards that list.
- `old-roadmap/old-roadmap-import.constants.ts`: statuses, counts, limits, the daily task's name and
  env var.
- `controller/product-hub-old-roadmap.controller.ts`: `GET/POST /product-hub/old-roadmap/import`,
  `POST /product-hub/old-roadmap/import/:refreshId/stop` (Settings edit access, toggle-gated).
- `capture/`: ideas carry `fromOldRoadmap: {code} | null`.
- Migration `1994720000000-CreateProductHubOldRoadmapImport`: `product_hub_ideas.oldRoadmapCode`,
  `product_hub_old_roadmap_refreshes` (one partial unique running row), `product_hub_old_roadmap_imports`.
  DATA_SCHEMA §3.30.
- `test/old-roadmap-import.spec.ts`: 18 tests (below). `test/old-roadmap-import.pg.spec.ts`: the old Roadmap before/after checksum test on real Postgres. `test/product-hub-toggle-off.spec.ts`: the
  scheduled-job allowlist now names this service (chunk 07's precedent).

ally-web admin (`apps/ally-admin-dashboard/src/`)

- `pages/ProductHub/settings/OldRoadmap.tsx`: the import panel (status, Bring them over / Refresh /
  Stop, polling while running, counts, last refreshed, cost, daily or manual) and "Open the old
  Roadmap"; the dry run's bottom bar now carries the real "Bring them over" until the first copy.
- `pages/ProductHub/home/MyLists.tsx`, `home/IdeaParts.tsx`: the "From the old Roadmap · OPP-x" tag. <!-- docs-path-lint: ignore -->
- `utils/navigation.ts` `deriveNavigationItems`: the menu switch. Tests in
  `utils/__tests__/navigation.test.ts` and `pages/ProductHub/__tests__/visibility.test.ts`.
- `api/productHubOldRoadmap.ts`, `constants/common.ts`, `pages/ProductHub/copy.ts`.

## Decisions taken here

- **Who owns an imported idea.** The copy owns it until the Hub moves it on: a person's evidence, an
  interview, a state the copy didn't set, or any Opportunity. From then on a refresh changes only its
  title and words, and only if the Hub hasn't edited them. Interview answers, pieces and evidence are
  never touched.
- **Quiet landing (HP9).** Locking happens in the copy's own transaction, so chunk 08's Opportunity
  hook (which notifies and emails) never fires. Imported Opportunities get no leader and no
  opportunity events.
- **Codes kept.** An imported Opportunity is inserted with its old `OPP-` code; `nextval` is never
  called, so the sequence keeps counting past the old Roadmap's highest code.
- **Dry run honoured.** The first copy follows the latest dry run's "Lands as" and "Leave out", and
  reuses its grades when the criteria versions match and the item hasn't changed since the run.
- **Re-grade on text only.** `gradedHash` covers the text the grader saw, so a stage or owner change
  updates the idea without a model call.
- **End-person items** (app users' reports, Debrief items) are copied with a pointer title and words
  only; their text never reaches a model or the Hub.
- **One at a time.** A partial unique index on a running refresh, plus a 409 in code; a refresh left
  running by a restart is marked interrupted after 15 minutes.
- **Menu switch** lives in `deriveNavigationItems`: Roadmap is dropped and the Hub takes its slot in a
  saved order; nothing changes without `PRODUCT_HUB`. The old Roadmap route itself is untouched.

## 2026-12-28: hand-set stages, PRDs and briefs

- **A stage set by hand wins** (`decideLanding`, `stageOverride`): Released and Building land as an
  Opportunity, Not pursuing and Archived as Closed, any other as open work whatever the row's own stage
  says. Before, the copy read only the row's stage, so items marked released by hand came over as Not
  started. The next Refresh corrects those it still owns.
- **PRDs and briefs come across** as the idea's PRD document (`old-roadmap-prd.rules.ts`), one version
  labelled "From the old Roadmap": the plan's PRD, then the brief, then the item's free text by its
  headings, word for word and with no model call. Items copied earlier get theirs on the next Refresh. A
  document the Hub or a person wrote is never touched, and the Hub's writer keeps this text as it keeps
  a person's edit. End-person items bring none.
- **Not carried:** the technical plan and design, test plans and UI notes, which the Hub's document has
  no section for. They stay on the old item and its Builder session. Comments, too.

## How to test

```bash
cd ally-be
npx jest src/product-hub/test/old-roadmap-import.spec.ts src/product-hub/test/product-hub-toggle-off.spec.ts
# Against real Postgres (scratch DB whose name ends in _test):
PRODUCT_HUB_TEST_DB=postgres://<user>:<password>@localhost:5477/ally_hub10a_test \
  npx jest src/product-hub/test/old-roadmap-import.pg.spec.ts
cd ../ally-web
npx vitest run --config apps/ally-admin-dashboard/vite.config.ts apps/ally-admin-dashboard/src/pages/ProductHub apps/ally-admin-dashboard/src/utils
```

The spec covers: each landing; no notifications, cards or moves; codes kept and the sequence never
called; prefill and lock; end-person text; running twice changes nothing; an edited item re-grades
only on changed text; an edit keeps interview answers; a Hub-edited title is kept; archived, declined
and deleted items close; an item moved to building becomes an Opportunity; the dry run's review and
grades are honoured; the cap; 409 and 403; the daily tick's gates; status; and the SQL write list.

Migrations: up, down, up on local Docker (down drops both tables and the column).

## Spend (measured on local data, real model)

Chunk 03's fixtures (15 items), gpt-4o-mini via the same prompt and grader:

| Run | Result | Cost |
| --- | --- | --- |
| First copy | 15 added, 4 graded | $0.0014 (2,948 in / 1,803 out tokens) |
| Second copy | 15 unchanged | $0 |
| After one edit and one archive | 1 updated, 1 closed, 1 re-graded | $0.0005 |

About $0.00035 a graded item. For production's ~193 items that is roughly $0.06–0.08 for a full first
copy, and close to $0 when the dry run's grades are reused (the production dry run cost $0.05 for 184
graded). Old Roadmap tables, notifications and question counts were identical before and after.

## Old Roadmap integrity (hard rule: nothing on the old Roadmap is removed, changed or corrupted)

1. **Reads only.** The copy reads the old Roadmap through chunk 03's `OldRoadmapReader` (SELECTs
   only) and writes only Hub tables. Its migration adds Hub tables and one nullable Hub column; it
   names no `roadmap_*`, `item_*`, `plan_*` or `builder_*` table. It never calls `nextval` (codes are
   kept as they were). Static checks in `test/old-roadmap-import.spec.ts` fail if the reader gains a
   write, the copy's SQL writes anything but its three Hub tables, or the migration names an old table.
2. **Before/after checksum test.** `test/old-roadmap-import.pg.spec.ts` seeds chunk 03's fixtures in
   a scratch Postgres, then runs a full copy, a second copy, and a refresh after old items are edited
   and archived. Each time it compares the row count and an md5 of every row of every
   `roadmap_*`/`item_*`/`plan_*`/`builder_*` table (51 locally), plus `roadmap_opportunity_code_seq`:
   identical. It runs when `PRODUCT_HUB_TEST_DB` points at a database whose name ends in `_test`
   (`CREATE DATABASE ally_hub10a_test TEMPLATE ally_local`), and is skipped in CI.
3. **Read-only transaction.** Every old Roadmap read in the copy runs inside a transaction opened with
   `SET TRANSACTION READ ONLY` (`OldRoadmapImportStore.readOnly`), so Postgres refuses any write
   there; the pg spec checks an UPDATE inside it is refused, and the unit spec that every read
   goes through it.
4. **Backup first.** The production steps below start with a snapshot of the old Roadmap tables and
   say how to compare counts afterwards.

## Release and first import (production)

1. **Back up the old Roadmap first.** On the production database host, dump every old Roadmap
   table (data and schema) before anything else, and keep the file until the cut-over is done:
   `pg_dump --format=custom --table='roadmap_*' --table='item_*' --table='plan_*' --table='builder_*' <db> > old-roadmap-before-10a.dump`.
   Also record the counts and checksums (the same query the pg spec uses), saved to a file:
   for each table `SELECT count(*), md5(coalesce(string_agg(t::text, '|' ORDER BY t::text), '')) FROM "<table>" t;`
   and `SELECT last_value, is_called FROM roadmap_opportunity_code_seq;`.
2. Release ally-be (migration `1994720000000`), then the admin dashboard.
3. Env: `PRODUCT_HUB_OLD_ROADMAP_DAILY_REFRESH` — off unless `true`. Leave it off for the first copy.
4. Open Hub Settings › Old Roadmap, run or re-check the dry run and review it (Lands as, Leave out).
5. Press **Bring them over**. Watch the panel; check the counts and a few ideas under My ideas.
6. **Verify the old Roadmap is unchanged.** Re-run the step 1 counts and checksums and compare.
   They must match except for rows people changed through the old Roadmap itself during the
   copy (compare `updatedAt` on any table that differs). The sequence's `last_value` must not move
   because of the copy. If anything differs that people didn't do, stop and restore from the dump.
7. Turn the daily refresh on only if the old Roadmap keeps changing before 10b.

## Open questions for the owner

- Imported Opportunities have no leader. Choose leaders by hand, or let 10b assign them?
- End-person items come across as a pointer only. Is that enough to act on in the Hub?
- A criteria change in Settings doesn't re-grade already-copied items. Should Refresh offer it?
- An old item archived while its Hub idea is In interview is left open (the Hub has moved it on).
  Close it, or keep it?

## For 10b

The cut-over itself: switching the old Roadmap off for everyone, the Product Manual page, and any
role-wide grant of `PRODUCT_HUB`.
