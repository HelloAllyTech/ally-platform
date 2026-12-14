A model call that reads a call and says, for each of the character's lines, whether a real person in that situation would say it, and if not, why. Its reasons are the ones staff pick when they rate a line in the run review: invented detail, too polished, out of character, opened up too fast, repetitive, or other.

## Why it exists

Side-by-side variants (ING-034) and the builder benchmark (ING-035) must run with no human, so something has to say how real a roleplay sounds across many calls. The realism judge does: a roleplay's realism is the share of its character lines the judge calls real.

## Calibrated against staff

A judge is only as good as its agreement with people. Staff ratings in the Lab are the ground truth: the calibrate command runs the judge on character lines staff agree about (all rated real, or all rated not real), stores its verdicts in the wisdom store (ING-033) and reads back its agreement with staff, including how many not-real lines it catches. The test-case judge's "sounds real" answer (ING-028) is checked the same way.

`poetry run python -m app.core.roleplay_lab.wisdom.calibrate --case-judge`

Until enough lines are compared, the store reports a judge as **uncalibrated**: treat its numbers as a rough guide, and say so wherever they are used. Each verdict is stored with the judge's version (its prompt and model), so a changed prompt is calibrated again from scratch.

## Rules

- Never on a call: it runs only in Claude Code's tools. Nothing it does touches the reply path.
- It calls a line not real only when it can say exactly why; a line it skips counts as real.
- Its usage is labelled `roleplay_lab_realism` and has a row in ally-be's AI task registry.

## Lessons

None yet.

## Journal

Every revision tried, newest first, shipped or not.

### ING-031-REV1 · 1.0.0 · unmeasured

- **Tried:** First version: one call judges every character line of a call (or the call up to one line), with the staff rating reasons, at temperature 0; verdicts are stored per judge version and compared with staff ratings.
- **Because:** Variants and the builder benchmark need a realism score without a person, and the test-case judge only says whether a whole reply sounds real, with no reason a staff member would recognise.
- **Expected:** Once 30 staff-rated lines are compared, agreement with staff well above chance (kappa over 0.4) and most not-real lines caught.
- **Result:** Unmeasured: waiting for staff ratings to calibrate it.
- **Learned:** Nothing yet.
