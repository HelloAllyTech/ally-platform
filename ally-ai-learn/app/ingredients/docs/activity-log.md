What happens inside a roleplay, as it happens, in one standard shape: which agent did what, and when. "Mind: felt heard", "Observer: Reflection", "Mind: ready to share…". The Lab tab shows it live beside the conversation without knowing anything about the roleplay's design, and the run log keeps it.

The same log carries the **live report** (ING-003), replaced each time it changes, and the **live coach**'s notes (ING-029, agent `coach`). When the counselor pauses or resumes the call, the session adds `session`/`paused` or `session`/`resumed`.

## Lessons

None yet.

## Journal

Every revision tried, newest first, shipped or not (the revision journal, ING-025).

### ING-021-REV3 · 1.2.0 · shipped

- **Tried:** The `hello` message adds the roleplay's `brief`, the `voice` speaking (`name`, `provider`, `source`: default or override) and the coach (`enabled`, `maxNotes`). New entries: `coach`/`note` (ING-029) and `session`/`paused` and `session`/`resumed` (with `t`, seconds into the call). The log also keeps the `coach` signal.
- **Because:** The Lab's call screen shows a coach, a pause button and who is speaking, from the same messages the Lab tab reads.
- **Expected:** The call screen needs nothing else from the worker; runs carry the new entries.
- **Result:** Waiting for runs: check that new runs carry the coach's notes and the `coach` signal (lab_roleplay_stats).
- **Learned:** Nothing yet.

### ING-021-REV2 · 1.1.0 · shipped

- **Tried:** Tags each entry with the ingredient that made it, counts every entry by agent and kind and by ingredient, and keeps the standard signals ingredients report for the run log.
- **Because:** So every run can be measured, and versions and roleplays compared (run signals, ING-023).
- **Expected:** Every new run's log carries it; how roleplays play does not change.
- **Result:** Waiting for runs: check that LAB-001 0.2.1's runs carry it (lab_roleplay_stats), and that its turns and endings match 0.2.0's (lab_compare_versions).
- **Learned:** Nothing yet.

### ING-021-REV1 · 1.0.0 · unmeasured

- **Tried:** First version, built with the Lab.
- **Because:** Every roleplay gets it from the Lab.
- **Expected:** Roleplays run on it without code of their own for it.
- **Result:** Unmeasured: shipped before runs carried signals.
- **Learned:** Nothing yet.
