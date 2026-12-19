# Chunk S3: triage + diff-grounded editor, shadow mode

Records the edits the agent WOULD make for each merge. Changes no page. Staff review the drafts; only when
the owner is satisfied does S4 add applying.

## Build
- `manual_settings.sync_mode` (`off` default, `shadow`); `PUT .../admin/sync/mode`. Runs only while the manual agent is on.
- 5-minute tick (`ManualSyncEditorService`): claims up to 3 analysed commits, reserves spend before every call inside a per-tick cap (monthly / 20), counts toward the one monthly budget (`product_manual_` prefix). Budget stop gives the event back without counting an attempt; provider failure retries with backoff.
- Triage (FAST tier, no tools): "does a person see or do something different?"; unreadable answer counts as yes. No: event `skipped`.
- Editor (REASONING tier, 6 passes): gets the diff and the pages the commit's anchors touched. Tools: list/read pages, `propose_replace`, `propose_insert_after`, `propose_new_page`, `no_change`. Edits are exact-text operations, never whole-body rewrites.
- Checked in code on every proposal: page exists; quoted passage found exactly once; evidence lines are really in the diff; scrubber; page-loss guard; a second edit on a page sees the first. A failed check is a tool error the model can correct; nothing is stored for it.
- `GET .../admin/sync/drafts`: the newest drafts with their commit and evidence.
- Registry rows `product-manual-sync-triage` and `-editor`.

## Why exact-text operations
The failed weekly agent rewrote whole pages from a partial reading (5,222 -> 830 characters). An operation names the passage it changes, so a page cannot be silently emptied, and applying later re-checks it against the page as it then is.

## Not tested here
No real model was called in this session (no provider key). Unit tests drive the loop with a scripted model. The prompts and the triage/editor behaviour need the shadow-mode review on real merges before S4.
