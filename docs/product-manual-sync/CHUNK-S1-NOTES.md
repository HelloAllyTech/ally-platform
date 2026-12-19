# Chunk S1 notes: ingest, queue, watermark, reconcile

## Code map (all under `ally-be/src/product-manual/`)
- `controller/manual-sync.controller.ts`: `POST /v1/product-manual/sync/notify`, `@Public()`, so it checks everything itself (HMAC of raw body, 5 min replay window, branch, repo, sha shape). 202 + `{queued}`.
- `controller/manual-sync-admin.controller.ts`: `GET /v1/product-manual/admin/sync` (counts, oldest unprocessed age, `behind` after 24 h) and `POST .../events/:id/retry`, both behind `PRODUCT_ROADMAP_MANAGE`.
- `service/manual-sync-queue.service.ts`: enqueue (idempotent `ON CONFLICT DO NOTHING`), `claimNext` (`FOR UPDATE SKIP LOCKED`), complete, fail with backoff (2/4/8/16 min, 5 attempts, then `failed`, never dropped), `releaseStuck`, stats.
- `service/manual-sync-reconcile.service.ts`: daily tick. First run baselines at master HEAD; afterwards queues every commit between the watermark and HEAD, then advances the watermark. Only this advances it, so an out-of-order push can never hide a gap. A GitHub failure advances nothing.
- `service/manual-sync-github.service.ts`: master head and compare, read-only, throws on failure.
- Tables `manual_sync_events`, `manual_sync_state` (migration `1996290000000`); shas and statuses only.
- `.github/workflows/manual-sync-notify.yml`: on every push to master, sends the signed call. A failed call is a warning, not a failed build, because the nightly reconcile covers it.
- Config: `MANUAL_SYNC_SECRET` (`.env.example`).

## Decisions
- The repo is a monorepo, so there is one `master` to watch. The workflow lives here, so no change to `HelloAllyTech/.github` is needed.
- First-run baseline treats the manual as current at that commit. Anything merged earlier is not backfilled.
- Nothing consumes the queue yet (S3). Events sit `queued`; that is expected.

## How to test
`scripts/cloud/run.sh ally-be npx jest src/product-manual` (279 tests, 15 suites), plus typecheck and eslint on the touched paths. The shell HMAC in the workflow was checked against Python's `hmac` for the same body.

## To switch it on (needs the owner)
1. Pick a long random string; set it as `MANUAL_SYNC_SECRET` in ally-be's environment and as the repo secret `MANUAL_SYNC_SECRET`.
2. Set repo secret `MANUAL_SYNC_URL` to the full `/v1/product-manual/sync/notify` URL of the deployed ally-be.
3. Confirm `GITHUB_TOKEN` in ally-be can read this repo (the reconcile needs it).
4. Run the migration on deploy.

## Open questions
- Is the first-run baseline right, or should the first reconcile backfill N days of commits? (Default chosen: baseline.)
- Concepts card (`wiki/platform/concepts.md`) lives in the wiki repo; S5 updates it with the rest of the docs.
