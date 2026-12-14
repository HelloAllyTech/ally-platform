Something that happens during the call: a parent walks into the room, a message arrives, the caller suddenly remembers something. Real calls change direction, and a counselor in training should practise staying with the person when they do.

## How it works

A curveball is declared in code: a title, when it may happen (not before a given turn, and only once the character reaches a stage) and what changes (the character's next private thought, which the actor speaks from). A deck plays each curveball at most once, one per turn, in order.

Each curveball it plays is recorded in the activity log (`story` / `curveball`, tagged ING-007), so a run's signals say how often curveballs came up, and Claude Code can find the runs where one did (`find_lab_runs` with `event: "ING-007.curveball"`).

## Used by

Arjun (LAB-002), whose wife messages him mid-call, and Fatima (LAB-006), whose baby wakes and whose mother-in-law gets up.

## Lessons

None yet.

## Journal

Every revision tried, newest first, shipped or not (the revision journal, ING-025).

### ING-007-REV2 · 1.0.0 · shipped

- **Tried:** Ready: Arjun (LAB-002) and Fatima (LAB-006) use it. Given the activity log, a deck records each curveball it plays under ING-007, so runs count them.
- **Because:** Real calls change direction, and two of the new roleplays needed something to happen mid-call.
- **Expected:** Most runs of LAB-002 and LAB-006 that reach the right stage show one curveball (`ING-007.curveball` in their signals), and the character's next lines follow it.
- **Result:** Waiting for runs: settle once LAB-002 and LAB-006 each have 10 runs (`lab_ingredient_stats` ING-007).
- **Learned:** Nothing yet.

### ING-007-REV1 · 0.1.0 · unmeasured

- **Tried:** First draft. No roleplay uses it yet.
- **Because:** Named in the shared layer's design, so the first roleplay that needs it starts from it.
- **Expected:** A roleplay uses it, once it has the review it waits for, if any.
- **Result:** Not used by a roleplay yet.
- **Learned:** Nothing yet.
