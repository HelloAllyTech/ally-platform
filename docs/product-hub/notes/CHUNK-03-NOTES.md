# Chunk 03 notes: Old Roadmap dry run

Shows the owner how every old Roadmap item would come across before anything moves: where it lands,
which pieces and criteria it already meets with the quote that shows it, what's missing, and the
questions it would raise. **Nothing is written to ideas, notes, Opportunities or any `roadmap_*`
table.** Landed on `master` in small commits (no PR); the coordinating session cuts releases.
Backend: `e706ea43f`. Review screen: the commit after it, on chunk 02's Hub shell (`a03bc24c3`).

Manual: none (owner-only, Dark): the screen sits under Hub Settings, which only the owner can reach;
nothing anyone else sees changes. Propose a Manual page at cut-over (chunk 10).

## With the toggle off, nothing changes (the owner's rule)

- **Every new route is behind `PRODUCT_HUB`** (class-level `@RequireFeatureToggle` on
  `ProductHubOldRoadmapController`), and every action also needs `PRODUCT_HUB_SETTINGS`, checked in
  the service. `product-hub-toggle-off.spec.ts` now sweeps both Hub controllers: every route refuses
  platform, super, super-duper and multi-tenant admins without their own `PRODUCT_HUB` row.
- **Nothing runs on its own.** A run starts only from `POST runs`, pressed by hand. No cron,
  interval, queue or notification (the toggle-off spec's scan covers the new folder).
- **Additive migration only:** `1994530000000-CreateProductHubAssessment` adds two tables. Its only
  FK is between them. No existing table, column, grant or seed changes. `down` drops both.
- **Reads only on the old Roadmap.** `OldRoadmapReader` holds every read: SELECT by explicit column,
  never `reporterContext`, never an interview note's `interviewee` or `transcript`.
- **Writes only to its own tables.** Every statement goes through `dataSource.query`, and
  `old-roadmap-run.spec.ts` runs a whole run, a review and a stop over a recording fake database and
  checks that every INSERT/UPDATE/DELETE targets `product_hub_assessment_runs` or `_items`. A local
  run against Docker Postgres left `roadmap_opportunities`, `roadmap_interview_notes`,
  `roadmap_opportunity_comments`, `builder_sessions` and `item_linked_prs` byte-identical (md5 of
  every row, before and after).
- **Spend:** one `product_hub_assess_item` call per graded item, on the FAST tier (gpt-4o-mini by
  default), capped at $10 a run in code.

## Code map

| Path | What it is |
|---|---|
| `ally-be/src/product-hub/old-roadmap/old-roadmap.constants.ts` | Landings, reasons, statuses, verdicts, skip reasons, the cap and limits (the migration's CHECKs repeat them). |
| `ally-be/src/product-hub/old-roadmap/old-roadmap.rules.ts` | Pure rules: landing, field mapping (`buildSources`), quote check, the four evidence rules, verdicts, pending questions. |
| `ally-be/src/product-hub/old-roadmap/old-roadmap.reader.ts` | The only reads of the old Roadmap, Builder and plan tables. |
| `ally-be/src/product-hub/old-roadmap/old-roadmap.grader.ts` | Renders the prompt and makes the one call per item (`LlmCompletionService`). Behind a port, faked in tests. |
| `ally-be/src/product-hub/old-roadmap/old-roadmap-run.service.ts` | Start (estimate, cap, records every item), grading loop (cap, stop, failures), summary, list, item, review. |
| `ally-be/src/product-hub/controller/product-hub-old-roadmap.controller.ts` | `v1/product-hub/old-roadmap/*`. |
| `ally-be/src/product-hub/entity/product-hub-assessment-{run,item}.entity.ts` | The two tables (`DATA_SCHEMA.md` §3.30). |
| `ally-be/src/prompts/product_hub/assess_item.txt` | Generic seed prompt; contract `PRODUCT_HUB_ASSESS_ITEM`. |
| `ally-be/src/llm/constants/ai-task-registry.constants.ts` | Row `product-hub-assess-item`, label `product_hub_assess_item`. |
| `ally-be/scripts/product-hub/old-roadmap-fixtures.sql` | Local-only fixtures, one per landing rule. |
| `ally-be/src/product-hub/test/old-roadmap.rules.spec.ts`, `old-roadmap-run.spec.ts` | Mapping, landing and evidence rules; a whole run; the write check; the cap. |
| `ally-web/apps/ally-admin-dashboard/src/api/productHubOldRoadmap.ts` | RTK Query slice for the seven routes (tag `PRODUCT_HUB_OLD_ROADMAP`). |
| `ally-web/apps/ally-admin-dashboard/src/pages/ProductHub/settings/OldRoadmap.tsx` | The review screen, in chunk 02's Settings shell at `/product-hub/settings/old-roadmap`. |
| `ally-web/apps/ally-admin-dashboard/src/pages/ProductHub/copy.ts` (`oldRoadmapCopy`) | Every word the screen shows. |
| `ally-web/apps/ally-admin-dashboard/src/pages/ProductHub/__tests__/oldRoadmap.test.tsx` | Editors-only, empty state, start and refusal, counts, list, pieces with quotes, filter, review, running and stopped checks. |

## API

All under `/v1/product-hub/old-roadmap`, `PRODUCT_HUB` + `PRODUCT_HUB_SETTINGS`:

| Method | Path | Returns |
|---|---|---|
| GET | `runs` | the last 20 runs |
| POST | `runs` | `{ runId, estimateUsd, resumedFrom, resumedCount }` (202). 409 while one runs; 400 over the cap (counting any cost carried over) |
| GET | `runs/:runId` | the run, `byLanding` `{note, opportunity, idea}` × `{items, leftOut, graded}` (override wins), `thinAndStale`, `criteria {met, partlyMet, total}`, cost, `resumedFrom {runId, graded}` or null, `resumable`, `resumableCount` (grades a new check would take over) |
| POST | `runs/:runId/stop` | 204; graded items are kept |
| GET | `runs/:runId/items?landing=&offset=` | 100 a page: code, title, old stage, landing, reason, graded, skip reason, met/criteria, questions |
| GET | `runs/:runId/items/:itemId` | pieces in Settings order, each criterion's verdict, quotes, note; pending questions and who they go to; sources used |
| PATCH | `runs/:runId/items/:itemId` | `{ landsAs?: note\|opportunity\|idea\|null, leftOut?, looksRight? }` |

## How it works

1. **Landing, in code** (`decideLanding`), first match wins: `stage = archived` or
   `reviewState = declined` → note; `stage = released` or `planStage` in building, launching,
   measuring, learned, closed → Opportunity; thin and stale → note; everything else → idea.
   - **Thin** = no `brief`, no PRD (the row's `prd`, or a Builder PRD document for its session), no
     filing interview, no interview notes the brief cites.
   - **Stale** = nothing touched for 90 days: the latest of the row's `updatedAt`, its newest
     comment and its plan/Builder session's `updatedAt`.
   - Later rules that would have landed it differently are kept in `alsoMatched` (say, released
     but declined) so the owner can see combinations the rules settle only by order.
2. **Mapping, in code** (`buildSources`): see the table in the brief. The plan session is
   `builderSessionId`, or the latest `kind = 'plan'` session whose `plan.opportunityId` is the item.
   Each source is either an **answer** (what the item's people wrote: description, the filer's
   interview turns, the old idea checks' notes, the brief, PRDs, the success measure, the technical
   design) or a **source** (something checkable: brief evidence with a `ref`, interview notes, plan
   checks, PRs, releases, outcome reviews).
3. **Grading: one call per item** that lands as an idea, over the pieces its type uses. Notes
   (`skipReason = note`) and built or released work (`skipReason = built`: landing reason `released`
   or `building_or_later`) are not sent to the model. Built work lands as an Opportunity by rule and
   raises no questions, so a grade changed nothing; it was 482 of the first prod run's 666 graded
   items (owner, 2026-12-07). It is stored with no verdicts and cost 0, isn't counted in the
   estimate or "Checked X of Y", and the owner's review (lands as, leave out, looks right) still
   works on it. Built wins over end-person text when both apply. Migration
   `1994560000000-AllowBuiltSkipReasonInProductHubAssessment` widens the `skipReason` CHECK to allow
   `built` (additive; down maps `built` to `not_reached`). A piece with no source gets "missing" without asking the model. The answer is in the
   critic's shape: `{ verdicts: [{ criterion, verdict, evidence: [{ source, quote }], reason }] }`.
   Port chunk 16 hasn't defined its critic's schema yet; this is the shape to adopt there.
4. **Code decides each verdict** (`applyGrades`): a quote counts only if it is word for word (case
   and punctuation aside) in the source it names, and that source may feed that piece. Then:
   met = the model said met **and** the verified quotes meet the criterion's evidence rule; partly
   met = some verified quote, but short of the rule; missing = no verified quote, whatever the model
   said.
   - `answer`: ≥ 1 answer; `source`: ≥ 1 source; `answer_and_source`: both;
     `two_sources`: ≥ 2 different sources (two quotes from one source count once).
5. **Questions:** for an idea, every required criterion not met on each `required` piece, to the
   idea owner (old owner, else the filer) or to the expertise tags Settings names. Opportunities and
   notes raise none.
6. **Cost guard:** start refuses when the worst-case estimate (every graded item at the full
   per-item input cap and `maxTokens` output, on the resolved model) is over $10. During the run each
   call reserves its own worst case, or the dearest call so far if higher, and the run stops
   (`stopped_at_cap`) before a call that could pass $10. Items already graded are kept; the rest
   are marked `not_reached`.
7. **Picking up an interrupted check.** A run lives in the ally-be process that started it, and
   ally-be is deployed several times an hour, so a ~20-minute run is often cut off. A run still
   `running` with no write for 15 minutes is marked `interrupted` (on the next read or start). When
   a check starts and the **latest** run is `interrupted` and was graded against the same criteria
   set per piece and the same matrix version, the new run takes over:
   - each graded item whose landing and type haven't changed, with its verdicts, questions, sources
     and cost (a changed landing or type is graded again);
   - the owner's review of any item (lands as, left out, looks right).
   It grades only the rest. **Built or released work never carries a grade**, even from a run made
   before it stopped being graded: it is skipped as `built` in the new run, so its old verdicts and
   cost are dropped (that cost doesn't count toward the new run's cap), while the owner's review of
   it still carries. This doesn't change what "same versions" means: the criteria and matrix
   versions are compared exactly as before, and an old-code run with matching versions is still
   picked up for its ideas. `resumableCount` on the summary counts only the grades that would
   carry, so "N already graded" on an interrupted old-code run excludes its built items. The run starts with the carried cost already spent and counted in its
   graded total, so the $10 cap covers both runs and "Checked X of Y" counts from where it was.
   A changed criteria set or matrix, or a latest run that finished, was stopped by hand or stopped
   at the cap, starts fresh. No column was added: `resumedFrom` is worked out from the run and the
   one before it, by the same rule. The screen says "Picks up from the last check: N already
   graded" on the new run, and on the interrupted one, while it is the latest and Settings still
   match, that checking again picks up from it.

## The review screen

**Product Hub › Settings › Old Roadmap** (design board "OldRoadmap"). It reads and reviews only the
dry run's own records.

- **Without Settings access** the section shows one line ("Only people who can change Settings…")
  and makes no request: every route needs `PRODUCT_HUB_SETTINGS`, so a read-only Hub user would only
  get refusals. `HubSettings` passes `canEdit` down.
- **No check yet:** what a check does, its $10 limit, and **Check the old Roadmap**. A check starts
  only from that button. A refusal (over the cap, one already running) shows the server's own
  sentence in a toast.
- **A check:** its status line (Checking / Finished / Stopped at the cost limit / Stopped / Cut off
  by a restart / Failed, each saying what was kept), progress and cost so far while it runs (the
  run, list and open item are re-read every 4 s, only while it runs), **Stop**, and **Check again**
  once it ends. A long-running AI job shows progress, keeps working when you leave, and says so
  [FP-3136].
- **Counts:** items checked, then ideas, Opportunities and notes; the owner's "Lands as" wins and
  "n left out" shows under its landing.
- **List** (filter All / Ideas / Opportunities / Notes, 100 a page): title, landing, "was
  Prioritised · Building" and what checking found (questions to ask, "n of m met", or why it wasn't
  checked). Questions show only while it lands as an idea.
- **Item:** where it was, type and owner; the landing sentence with the rule that decided it, and
  any later rule that also matched; **Lands as** (as the rules say, or one of the other two); each
  piece the item's type uses with every criterion ✓ met / ◐ partly met / ○ missing, the first quote
  and where it came from (all of it on hover), and code's note when it downgraded the model; who the
  questions would go to; **Looks right** and **Leave this one out** (each undoable).
- **Bring them over** is disabled, with "Comes in the cut-over", beside the count that would come
  over and what checking cost.

Not shown yet, on purpose: earlier checks (only the newest is shown; `GET runs` returns 20), and the
item's sources list (the API returns it; the quotes already say where they came from).

## Mapping gaps found

1. **No design link exists in the old Roadmap or plans.** Nothing in `roadmap_opportunities`, the
   plan record or Builder's PRD stores a design link, so the **Design doc** piece never has a
   source and is always "missing". Ask: should chunk 10 bring designs over by hand?
2. **Interview notes aren't linked to items.** `roadmap_interview_notes` has no item id. The dry run
   uses only notes the brief cites by title (`evidence.source = user_interviews`, `ref` = title).
3. **Old types are only idea and bug.** Bug → `bug`; every idea → `feature`. Improvement, platform
   health and research can't be told apart from old data, so ideas may be asked for more pieces than
   they need (a feature needs Strategy fit, PRD and Engineering doc).
4. **`required_if_ui` raises no questions yet**: whether an old item has screens is unknown until
   its owner says so (chunk 04's "what I understood" step). It is still graded.
5. **End-person text is never graded:** app users' bug reports (`source = consumer`) and Debrief
   agent items (`source = debrief`, written from roleplays) land by the rules but aren't sent to a
   model (rule 2). They come over with no pre-filled criteria.
6. **Comments aren't sent to the model.** They count only toward "last touched". The brief lists them
   as evidence, but they're free text that may name people, and nothing in them is shaped like a
   criterion's evidence.
7. **The old idea checks carry a verdict, not a quote.** A met check's note is offered to the model
   as an answer, and code still needs a quote from it. A met check with no note adds nothing.
8. **The brief's evidence `ref` is only a pointer** (a chart name, an opportunity code). Code trusts
   it as "checkable" without opening it.
9. **Owner:** the old `ownerUserId`, else `createdBy`. For PM agent items `createdBy` is the accepter
   (`acceptedBy` is separate). Check with the owner before chunk 10 makes them idea owners.

## The cap and the cost

- Cap: **$10 a run, in code** (`OLD_ROADMAP_LIMITS.RUN_CAP_USD`), not a Setting.
- Batch API: **not used.** `LlmCompletionService` has no batch path, and a full run on gpt-4o-mini
  should stay around the brief's $1–2. A batch path would halve that but adds a second provider
  integration. Worth it only if runs repeat often.
- Per call: input capped at 24,000 characters of sources (4,000 per source); output at 3,000 tokens.

## Local run (2026-12-07)

On local Docker Postgres (`ally_local`, 7 existing items + the 8 fixtures):

- 15 items: 7 notes (4 thin and stale, 2 archived, 1 declined), 3 Opportunities (2 released, 1
  building), 5 ideas (1 an app user's report, not graded). 7 graded, 144 criteria graded.
- The grader in that run was a **deterministic offline stand-in**, not a model: the session was not
  allowed to use the local OpenAI key. It quoted real text for most criteria and invented one quote
  per item; code marked every invented quote missing. Cost and the share of criteria met from a
  real model are therefore **still to be measured**, on the owner's first run.
- `roadmap_*`, `builder_sessions` and `item_linked_prs` were byte-identical before and after.

**First prod run (2026-12-07, run `75ed0025`, started by the owner):** 666 items, 184 graded for
$0.05 before an unrelated ally-be deploy restarted the process; marked `interrupted`. That run is
why resume exists (How it works, 7). Starting a check again with the same Settings picks up its 184.
The share of criteria met is still to be read from the finished run.

## How to try it locally

```bash
cd ally-be
npm run build && npm run migration:run            # adds the two tables
docker exec -i ally-be-postgres-1 psql -U postgres -d ally_local < scripts/product-hub/old-roadmap-fixtures.sql
npx jest src/product-hub                          # rules, run, write check, cap, toggle off
```

Then start ally-be and the admin dashboard as in CHUNK-02-NOTES "How to try it locally" (Redis and
LocalStack up, `VITE_API_BASE_URL=http://localhost:8001`), give yourself `PRODUCT_HUB` and
`PRODUCT_HUB_SETTINGS`, and open <http://localhost:8081/product-hub/settings/old-roadmap>. Press
**Check the old Roadmap**: it calls the model for every item it grades, using the key in your
`.env`. Pick its model first: the prompt `product_hub_assess_item` appears in the Skills Store on
the next start. Then filter, open items, change **Lands as**, **Leave this one out** and **Looks
right**; the counts follow.

Checked locally on 2026-12-07 against the offline run above: the list, filters, item detail,
override, leave out and put back all worked, every request returned 200, and the phone width
stacks the list above the item. Starting a check from the screen was **not** tried in the browser
(it spends on the model); the start, refusal, progress and stop paths are covered by the tests. Remove the fixtures with
`DELETE FROM roadmap_opportunities WHERE description LIKE 'Dry-run fixture:%';`.

## Open questions for the owner

1. Design doc has no source in old data (gap 1). Bring designs over by hand at cut-over, or leave
   the piece missing?
2. Ideas default to the Feature type (gap 3). Fine for the dry run, or should the owner pick a type
   per item in the review?
3. Released but declined, archived but building: the first rule wins (note). Right?
4. Should comments count as evidence (gap 6)?
5. An item the owner moves from an Opportunity or a note to an idea has no questions worked out
   (they are worked out only for items the rules land as ideas). Work them out at cut-over, or in
   the review?

## For the next chunks

- **Chunk 10 (cut-over):** read `product_hub_assessment_items` of the run the owner picks, with
  `COALESCE("overrideLanding", "landing")` and `"leftOut" = false`, and enable **Bring them over**.
  Gaps 1, 3 and 9 above need the owner's answers first.
- **Chunk 16 (critic):** adopt the `{verdicts: [{criterion, verdict, evidence, reason}]}` shape and
  `applyGrades`' quote checks rather than a second copy.
- `docs/product-hub/CONTEXT.md`'s "Current chunks" line is left to the coordinating session.
