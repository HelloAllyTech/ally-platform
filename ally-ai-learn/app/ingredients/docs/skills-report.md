The report the person training sees during and after a session: for each focus skill, the level they reached, what they showed, what was missing and each unhelpful moment; how far the character got; and whether anyone asked about safety. No model writes it. It is worked out in code from the observer's tally (ING-002) and the character's progress (ING-005), so two sessions with the same labels always get the same report.

## How it works

For each focus skill (micro skills, ING-001):

- **Level** 1 to 4, as ENACT scores it: any unhelpful behaviour is 1; every basic behaviour is 3, plus an advanced one is 4; anything less is 2.
- **Shown**: the helpful behaviours the counselor showed.
- **Missing**: the basic behaviours not shown yet.
- **Unhelpful**: each unhelpful behaviour, with the counselor's own words and, if the roleplay wrote one, a line in the character's terms ("Vikram heard blame, and said even less.").

Then the character's progress, and a safety line once 8 counselor turns have passed (or at the end): either "You asked … directly about their safety" or "No one asked … about their safety". The run's `focus` signal carries each focus skill's level, so levels can be compared across runs and versions.

## When to use it

Every call roleplay gets it from the call loop (ING-026). A roleplay can add its notes for unhelpful behaviours (`REPORT_NOTES`).

## How to change it

What the levels mean belongs to the micro skills (ING-001). Change how the report shows them here, and bump the version.

## Lessons

None yet.


## Journal

Every revision tried, newest first, shipped or not (the revision journal, ING-025).

### ING-003-REV2 · 2.0.0 · unmeasured

### ING-003-REV1 · 1.0.0 · unmeasured
