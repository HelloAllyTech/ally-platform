# Chunk 03: Old Roadmap dry run

> **Updated 2026-12-08 for plan.md HP10 (ideas only, no notes).** Where this brief said a *note*,
> archived or declined work now lands as a **Closed idea** and thin and stale work as a **Not started
> idea**. Runs stored before HP10 keep `note` rows; the review screen shows them under the new names.

**Read first:** `docs/product-hub/CONTEXT.md`; `docs/product-hub/plan.md`; `docs/product-hub/notes/CHUNK-01-NOTES.md` <!-- docs-path-lint: planned -->;
`ally-be/src/product-opportunities/entity/roadmap-opportunity.entity.ts`, `roadmap-idea-draft.entity.ts`,
`roadmap-interview-note.entity.ts`; the plan gates in `ally-be/src/product-opportunities/plan/`
(`plan-gate.dto.ts`, `plan-readiness.service.ts`); `ally-be/src/product-planning/enum/product-planning.enum.ts`
(`PlanStage`); how Builder stores a session's technical design; `ally-be/docs/adding-a-prompt.md`.

## Goal

Before anything moves, show the owner how every old Roadmap item would come across: which pieces
and criteria it already meets, with the evidence, what's missing, and where it would land. **Nothing
is written to ideas or Opportunities.** The result also tells us whether chunk 01's criteria
work on real items, before any interview depends on them.

## Build

1. **Field mapping, in code (no model).** For each non-deleted `roadmap_opportunities` row, collect
   what each piece's criteria can draw on:

   | Source | Feeds |
   |---|---|
   | `description`, `interviewTranscript`, the idea checks and their evidence, `roadmap_interview_notes.summary` | Opportunity case |
   | `brief` (strategic fit, evidence, reach, success metric, assumptions, alternatives dropped) | Strategy fit, Opportunity case |
   | `prd`, the plan's PRD and its checks (safety, privacy, AI quality), success measure | PRD |
   | The Builder session's technical design (`builderSessionId`) | Engineering doc |
   | A design link, where the plan has one | Design doc |
   | Linked PRs, releases, outcome reviews, comments | Evidence and build state |

   Never read `reporterContext` or anything that names a learner or an end person (rule 2).
   Interview transcripts are staff conversations: pass only the turns the mapping needs.
2. **Where it would land, in code:**
   - `stage = archived`, or `reviewState = declined` → a **Closed idea**, kept for reference.
   - `planStage` is `building`, `launching`, `measuring`, `learned` or `closed`, or `stage = released`
     → an **Opportunity**, picked up from the old Roadmap with its documents as they are. Nobody is
     asked to justify built work again.
   - **Thin and stale** → a **Not started idea**: the item has only a `description` (no `brief`, `prd`,
     `interviewTranscript` or interview notes) and nobody touched it in the last 90 days. It raises
     no questions until someone starts its interview.
   - Everything else → an **idea**, with met criteria pre-filled and the rest as pending questions.

   The rules apply in this order; the first match wins. The owner approved the thin-and-stale rule
   on 2026-12-07, after the `plan.md` §3 count showed most unbuilt items were description-only.
   Put any combination these rules don't cover in the notes, and ask the owner.
3. **Grading: one call per item.** One model call per item grades each mapped criterion as met,
   partly met or missing, with the quote or source that shows it.
   - **Only items that land as ideas are graded.** Closed and Not started ideas are not graded, and neither is built or
     released work (`stage = released`, or `planStage` building, launching, measuring, learned or
     closed): the landing rule already makes it an Opportunity, and it raises no questions, so a
     grade changes nothing. Its landing is set in code, with no verdicts and no cost. The owner
     decided this on 2026-12-07, after the first prod run showed built work was 482 of 666 graded
     items.
   - Use a cheap model through the batch API where the provider has one.
   - Add an AI task registry row (`product_hub_assess_item`) and a prompt in the Skills Store with a
     generic seed.
   - Ask for structured output in the shape port chunk 16's critic uses, so this judge can move onto
     the shared critic later.
   - **Code applies each criterion's evidence rule to the graded quotes.** The model's word alone
     never marks a criterion met (rule 3).
4. **A run, stored for review.** An assessment run records the criteria and matrix versions it used,
   and the cost. Per item it records: the landing, the per-criterion verdicts with evidence, the
   pending questions it would raise and for whom, and the owner's override ("lands as", leave out,
   looks right). Re-running makes a new run. Nothing else is written.
5. **The review screen** under Hub Settings › Old Roadmap, shown only to Settings editors:
   - counts by landing;
   - a list of items filtered by landing;
   - the selected item's pieces, with met, partly met and missing criteria and their quotes;
   - the override controls;
   - the run's cost.

   The "Bring them over" button is shown but disabled, with "Comes in the cut-over". The design
   canvas has the board.
6. **Cost guard.** The run refuses to start when its estimate is over **$10**, a cap set in code, and
   stops at the cap mid-run, keeping the items it already graded. A full run on a cheap model should
   cost about $1–2, or about half that through the batch API. Closed and Not started ideas and built or
   released work are not graded.

## Not in this chunk

Writing ideas or Opportunities (chunk 10), releasing questions, and any change to the old
Roadmap.

## Done when

- A local run over seeded Roadmap fixtures produces every landing type (including thin and stale), with evidence on each met
  criterion, and unit tests cover the mapping, the landing rules and the evidence rules.
- A run against a prod-like copy (or prod read-only, with the owner's OK) is reviewed with the
  owner. Its item count, cost and the share of criteria met are in the notes.
- No row outside the assessment tables is written (a test checks this).
- `docs/product-hub/notes/CHUNK-03-NOTES.md` <!-- docs-path-lint: planned --> records the mapping gaps found and any
  criteria the owner wants changed before interviews are built.
