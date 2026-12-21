# Chunk S4: applying, alerts, the sync's budget slice

**On by default** (owner's decision, 2026-12-19): migration `1996450000000` makes `sync_mode` default to `live` and moves the existing row to it. The sync has its own switch and runs whether or not the weekly agent is on. An admin can set `shadow` (records, applies nothing) or `off` at any time with `PUT .../admin/sync/mode`; every applied change is a revision, one revert away.

## Built
- `sync_mode = 'live'` (`PUT .../admin/sync/mode`): the editor applies each draft the moment it is made.
- `ManualSyncApplyService`: re-checks the draft's passage against the page as it is now (exactly once, page-loss guard), writes through `ManualPageService.write` as a `sync_agent` revision (reason "Code change <sha>: …"), stamps `manual_pages.synced_sha`. A stale draft is rejected with a reason, never forced. New pages only when the slug is still free.
- Shadow review: `POST .../admin/sync/drafts/:id/apply` and `.../reject`, so a reviewer can apply good drafts one by one before going live.
- Alerts (`ManualSyncAlertService`, hourly): Slack message (counts only, never page text) when a change has waited over 24 h, changes failed after retries, or the budget is spent with work queued. Silent while the sync is off; no repeat inside 12 h.
- Budget slice: while the sync is on, `snapshot()` (chat, weekly agent, state banner) reports exhausted at 70% of the month; `syncSnapshot()` (the sync and its alert) at 100%. Off: unchanged.
- Migration `1996440000000`: `sync_agent` author kind, draft `applied_revision_id`/`note`, `last_sync_alert_at`.

## Not in S4
- Freshness panel UI in ally-web (the API exists: `.../sync`, `.../sync/freshness`, `.../sync/drafts`).
- S5: remove the `Manual:` trailer check and rule.
- The state banner still says the month's budget is used up when chat stops at 70% while the sync is on; the sync keeps running.
