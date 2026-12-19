# Product Manual Sync: context for Claude Code

Read this file, then the current chunk brief, before any Product Manual Sync work. Also read
`ally-be/docs/product-manual.md` (the manual itself).

## Goal

The Product Manual (admin → Roadmap → Product Manual) must describe the **current state of `master`**,
whoever changed the code, with no one having to remember to update it. Its text must never be in
git, the wiki, a PR or the changelog repo (all public or shared). Only staff with the
`product_manual` toggle can read it.

## Why the old design was replaced

Freshness depended on goodwill: a developer had to file `propose_manual_change` and write a `Manual:`
PR line (`Manual: none — <reason>` is self-certified), and the weekly sweep picked pages by oldest
verification, not by whether code changed. Nothing showed when the manual was behind. Keep the storage,
single writer, scrubber, revisions/revert, reader and chat. Replace the freshness engine.

## The design (decided 2026-12-19)

1. **Trigger nobody can skip.** Every push to `master` sends a signed call to ally-be carrying only
   repo + commit SHA (no manual text).
2. **Durable queue + watermark.** Each merge is a `manual_sync_events` row. A nightly reconcile compares
   `master` HEAD with `manual_sync_state.last_sha` and enqueues what was missed, so a lost call delays an
   update and never loses one.
3. **Code anchors.** Pages carry `code_anchors` (path globs, in the DB). Changed files map to pages with
   no model call. User-facing code no page covers is a coverage gap.
4. **Triage then edit.** A cheap model decides "does this change what a user sees or can do?". The editor
   gets the diff + affected pages; every edit must cite diff hunks. It never judges a page by "I did not
   find it" and never deletes a statement unless the diff removes that behaviour. Existing guards stay
   (scrubber, page-loss guard, revisions, revert).
5. **Visible freshness.** Per-page `synced_sha`; a Freshness panel (lag, queued/failed events, pages
   behind); an alert if an event is unprocessed for 24 h or the budget is out. Sync has its own budget
   slice; events queue, never drop.
6. **Retire the honor system.** Remove the `Manual:` trailer check and rule once auto-apply is live.

Decisions by the product owner: agent edits automatically; no merge gate; master only (no "ships in next
release" badge); about $100/month.

## Non-negotiable rules

1. No manual text in git, PRs, comments, logs, the changelog repo or the wiki. Tests use invented text.
2. The ingest endpoint is signed (HMAC, constant-time compare, replay window) and carries no manual text.
3. Every page write goes through `ManualPageService.write()`.
4. Tools never throw into the model. A failed event is retried, then shown as failed, never silently dropped.
5. Keep existing manual tests unchanged and green. Every AI call gets a row in
   `ai-task-registry.constants.ts` in the same change.
6. Rollout is shadow-first: the editor records the edit it would make and applies nothing until the owner
   approves going live.

## Chunks

| Chunk | What | Status |
|---|---|---|
| S1 | Ingest endpoint, `manual_sync_events` queue, watermark, nightly reconcile. No agent. | built |
| S2 | `code_anchors`, impact mapping, freshness API (panel UI still to do) | built |
| S3 | Triage + diff-grounded editor (shadow mode available) | built |
| S4 | Auto-apply (on by default), alerts, budget split | built |
| S5 | Retire trailer check; update CLAUDE.md, product-manual.md; first-run catch-up (`MANUAL_SYNC_BACKFILL_DAYS`, default 14) | built |

End each chunk with `CHUNK-Sn-NOTES.md`: code map, decisions, how to test, open questions.
