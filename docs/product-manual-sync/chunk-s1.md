# Chunk S1: ingest, queue, watermark, reconcile

No model calls. Goal: every merge to `master` becomes exactly one durable row, even if the
notification is lost.

## Build
- Migration (additive): `manual_sync_events` (id, repo, sha unique per repo, parent_sha, pr_number,
  status `queued|processing|done|failed|skipped`, attempts, last_error, files jsonb, received_via
  `push|reconcile`, created_at, processed_at) and `manual_sync_state` (repo pk, last_sha, checked_at).
- `POST /v1/product-manual/sync/notify` (`@Public`, signed): header `X-Ally-Signature: sha256=<hmac>` over the
  raw body with `MANUAL_SYNC_SECRET`; body `{repo, sha, ref, timestamp}`; reject if not `refs/heads/master`,
  timestamp older than 5 minutes, or bad signature. Idempotent on (repo, sha).
- `ManualSyncQueueService`: enqueue, claim next (SKIP LOCKED), complete, fail with retry/backoff, stats.
- `ManualSyncReconcileService`: on the `daily` tick, compare GitHub `master` HEAD with `last_sha`; list
  commits between, enqueue the missing ones (`reconcile`), advance the watermark only after enqueue.
- Admin read route `GET /v1/product-manual/admin/sync` (queue counts, lag, oldest unprocessed), behind
  `PRODUCT_ROADMAP_MANAGE`.
- `ManualCodeFreshnessService` is reused for GitHub reads.

## Done when
Unit tests cover signature, replay window, wrong branch, idempotency, claim/retry/fail, reconcile gap fill.
`npm run lint && npm run typecheck && npm test` green for ally-be.
