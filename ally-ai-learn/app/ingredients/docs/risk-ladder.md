One shared ladder of risk. A roleplay says which rung its character is on, so the persona, the actor and the report agree: what the character says if asked about their safety, and how soon the report expects the counselor to ask.

## Status

Draft, and **needs clinical review**. The wording of every rung must be reviewed by Ally's clinical team before any roleplay may use it, and the code enforces this: asking for an unreviewed rung is an error. Today's only roleplay is not at risk and writes that into her persona instead.

## How to change it

The clinical team reviews a rung's wording; an engineer then marks it reviewed in `app/ingredients/safety.py`, in a change that names the reviewer.

## Lessons

None yet.

## Journal

Every revision tried, newest first, shipped or not (the revision journal, ING-025).

### ING-010-REV1 · 0.1.0 · unmeasured

- **Tried:** First draft. The code refuses every rung until the clinical team has reviewed it.
- **Because:** Named in the shared layer's design, so the first roleplay that needs it starts from it.
- **Expected:** A roleplay uses it, once it has the review it waits for, if any.
- **Result:** Not used by a roleplay yet.
- **Learned:** Nothing yet.
