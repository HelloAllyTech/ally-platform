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

### ING-007-REV1 · 0.1.0 · unmeasured
