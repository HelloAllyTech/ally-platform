Every run reports a few numbers in the same shape, whatever the roleplay: how many turns each side took, how fast the character replied, how far the character got, what the counselor did, and what each shared ingredient did. ally-be keeps them with the run and adds them up. Claude Code can then see how a version is doing, compare two versions, and see how an ingredient behaves across every roleplay that uses it, without reading every conversation.

## What a run reports

| Signal | What it holds | Comes from |
|---|---|---|
| `turns` | Lines the player and the character spoke, and how many replies were cut off | the Lab runtime |
| `replies` | Time from the end of the player's speech to the character's first audio: the middle, the 95th percentile, the slowest, the roleplay's budget and how many replies went over it | the Lab runtime |
| `progress` | How far the character got: the level of the feeling that opens secrets, the stage, secrets opened out of all, and how each counselor turn landed | inner state (ING-005) |
| `behaviours` | What the counselor did: each behaviour's count, the turns read, and the turns that could not be read | skill observer (ING-002) |
| `coach` | Notes the live coach gave, and the turns it skipped (its limits, hidden or paused), kept quiet on, or missed | live coach (ING-029) |
| `ingredients` | What each shared ingredient did, by kind, e.g. ING-006 `fallback` | the activity log (ING-021) |
| `activity` | Every activity entry, by agent and kind | the activity log |
| `pins` | The ingredients the roleplay is built from, as pinned | the roleplay's manifest |

A roleplay that does not use an ingredient has no signal from it. The signals hold no names and no words from the conversation.

## What Claude Code can ask

Through the Lab's read-only MCP:

- `lab_overview`: every roleplay's latest version, and every ingredient across the roleplays that pin it;
- `lab_roleplay_stats`: one roleplay, version by version;
- `lab_ingredient_stats`: one ingredient, by roleplay, roleplay version and pinned version;
- `find_lab_runs`: runs that match on their signals (no secret opened, a fallback reply, a slow reply, a low rating, an end reason), to open and read;
- `lab_compare_versions`: two versions of a roleplay side by side, every number with its change, to settle a revision in its journal (ING-025). For an ingredient, it compares two pinned versions inside each roleplay that ran both, so one roleplay's other changes are not mistaken for the ingredient's.

A version with fewer than 10 runs is marked as too few to compare. The stats read at most the 5,000 newest runs that match, and say so when they hit that limit.

## Lessons

None yet.

## Journal

Every revision tried, newest first, shipped or not (the revision journal, ING-025).

### ING-023-REV3 · 1.2.0 · shipped

- **Tried:** A `coach` signal from the live coach (ING-029): notes given, and turns it skipped (its limits, hidden or paused), kept quiet on, or missed (a failed call).
- **Because:** So a run shows how much the coach spoke, and versions of the coach can be compared.
- **Expected:** Every new run's log carries it.
- **Result:** Waiting for runs: check that new runs carry it (lab_roleplay_stats).
- **Learned:** Nothing yet.

### ING-023-REV2 · 1.1.0 · unmeasured

- **Tried:** lab_compare_versions: two versions of a roleplay, or two pins of an ingredient inside each roleplay that ran both, side by side, with the change in every number.
- **Because:** A revision is settled by comparing the version before it with the version after it (the revision journal, ING-025).
- **Expected:** Journal entries are settled on numbers, not impressions.
- **Result:** Unmeasured: it changes what Claude Code can read, not how a roleplay plays.
- **Learned:** Nothing yet.

### ING-023-REV1 · 1.0.0 · unmeasured

- **Tried:** First version: signals version 1, summed per version, roleplay and ingredient.
- **Because:** One run is an anecdote; numbers across many runs show what a roleplay and an ingredient do.
- **Expected:** Every new run carries signals, and lab_roleplay_stats shows them per version.
- **Result:** Unmeasured: it is the measure itself. Whether runs carry it is settled by the revisions that report it (ING-021-REV2, ING-005-REV2, ING-002-REV2) and by LAB-001-REV3.
- **Learned:** Nothing yet.
