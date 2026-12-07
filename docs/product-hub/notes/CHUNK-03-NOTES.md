# Chunk 03 notes: Old Roadmap dry run

Shows the owner how every old Roadmap item would come across before anything moves: where it lands,
which pieces and criteria it already meets with the quote that shows it, what's missing, and the
questions it would raise. **Nothing is written to ideas, notes, Opportunities or any `roadmap_*`
table.** Landed on `master` in small commits (no PR); the coordinating session cuts releases.
Backend: `e706ea43f`. The review screen follows once chunk 02's Hub shell is on `master`.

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

## API

All under `/v1/product-hub/old-roadmap`, `PRODUCT_HUB` + `PRODUCT_HUB_SETTINGS`:

| Method | Path | Returns |
|---|---|---|
| GET | `runs` | the last 20 runs |
| POST | `runs` | `{ runId, estimateUsd }` (202). 409 while one runs; 400 over the cap |
| GET | `runs/:runId` | the run, `byLanding` `{note, opportunity, idea}` × `{items, leftOut, graded}` (override wins), `thinAndStale`, `criteria {met, partlyMet, total}`, cost |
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
3. **Grading: one call per item** that lands as an idea or an Opportunity, over the pieces its type
   uses. A piece with no source gets "missing" without asking the model. The answer is in the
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

**Still to do with the owner:** a run against a prod-like copy, or prod read-only with the owner's
OK (the coordinating session arranges it). Record its item count, cost and share of criteria met
here.

## How to try it locally

```bash
cd ally-be
npm run build && npm run migration:run            # adds the two tables
docker exec -i ally-be-postgres-1 psql -U postgres -d ally_local < scripts/product-hub/old-roadmap-fixtures.sql
npx jest src/product-hub                          # rules, run, write check, cap, toggle off
```

Then start ally-be, give yourself `PRODUCT_HUB` and `PRODUCT_HUB_SETTINGS` in Admin User
Management, and call `POST /v1/product-hub/old-roadmap/runs`, then `GET runs/:runId` and
`GET runs/:runId/items` (see API above). The review screen under **Product Hub › Settings › Old
Roadmap** comes in a later commit, once chunk 02's Hub shell is on `master`; this section will say
how to use it then. The prompt `product_hub_assess_item` appears in the Skills Store on the next
start; pick its model there. Remove the fixtures with
`DELETE FROM roadmap_opportunities WHERE description LIKE 'Dry-run fixture:%';`.

## Open questions for the owner

1. Design doc has no source in old data (gap 1). Bring designs over by hand at cut-over, or leave
   the piece missing?
2. Ideas default to the Feature type (gap 3). Fine for the dry run, or should the owner pick a type
   per item in the review?
3. Released but declined, archived but building: the first rule wins (note). Right?
4. Should comments count as evidence (gap 6)?
