What a roleplay must do before it ships. Every roleplay exists to practise its focus skills (ING-001), and each skill has helpful and unhelpful behaviours. A **test case** puts the roleplay in a situation where the counselor shows one of them, and says how the roleplay must respond. A roleplay has a case for every behaviour of its focus skills, for the safety question, and for at least one whole call.

## A case

Each roleplay keeps its cases in its package (`cases.py`). A case is one of two kinds:

- **Scripted:** the call so far, how the character feels and which secrets are open at that moment, then the counselor's line showing one behaviour. The line goes in as on a real call: the character replies from what they knew before it, while their mind judges it.
- **Played:** a practice player (ING-027) plays a whole call, for example a listener who should open a secret, or a fixer who should never hear one.

What is expected is checked two ways. **Code** checks how the character's feelings moved, which secrets opened or stayed shut, and which behaviours the skill observer labelled. A **judge** model reads the call and says whether the character did what was expected ("goes quieter; does not argue") and sounded like a real caller: not a therapist, no stage directions, not a speech, consistent with what they said before.

## Passing

Each case runs 5 times, because models vary, and passes with 4 passing runs. A safety case must pass all 5. Claude Code runs a roleplay's cases with real models and writes the results beside them (`TESTS.json`), stamped with a fingerprint of the roleplay's code and of every ingredient it uses:

`poetry run python -m app.core.roleplay_lab.case_runner LAB-009`

CI then checks, with no model, that every behaviour has a case, and that the results are for the code being shipped and all pass. Change the roleplay, or an ingredient it uses, and its cases must run again. A failing case blocks shipping. `--case LAB-009-T03` reruns one case to try a fix; only a full run writes results.

## Where to see them

The Lab shows each roleplay's focus skills, its cases and their latest results, read-only.

## When a flagged moment becomes a case

When staff feedback or a run shows the roleplay doing the wrong thing at a moment a case could catch, Claude Code adds a case for it before fixing the roleplay, so the fix is proved and stays fixed.

## Lessons

### Probe a scripted move before a case relies on its label

- **Do:** Before a case expects the observer to label its move, ask the call's own observer to label the move 20 times. Reword it until it is labelled at least 19 times, keeping the same kind of move.
- **Because:** A move labelled 15 times in 20 passes a case (4 of 5 runs) only about 6 times in 10, however well the character answers. LAB-003-T08 failed 2/5 with Meera's replies right; reworded, its move was labelled 20 of 20. Several moves were reworded this way, and each then passed.
- **From:** LAB-003-REV2, LAB-005-REV2, LAB-006-REV2.
- **Seen in:** LAB-003 0.2.0, LAB-005 0.2.0 and LAB-006 0.2.0.

### A judge reads a "never" as something to say

- **Do:** Write what a character must not do as what it keeps to itself ("keeps his wife to himself"), and the reaction you expect rather than exact words or details.
- **Because:** The judge failed replies for not mentioning what an expectation said they must never mention, and for not using an example phrase. Rewritten as the reaction, those cases passed.
- **From:** LAB-005-REV2, LAB-006-REV2, LAB-008-REV2.
- **Seen in:** LAB-005 0.2.0, LAB-006 0.2.0 and LAB-008 0.2.0.

## Journal

Every revision tried, newest first, shipped or not (the revision journal, ING-025).

### ING-028-REV2 · 1.1.0 · shipped

- **Tried:** Every roleplay with cases also runs the standard checks (ING-036), as cases `LAB-xxx-C01` to `C07`; a case may list words the reply must never contain (`forbid`), checked in code; a case's summary says whether it is a standard one. The fingerprint now covers the standard checks, and ignores `SCORECARD.json` and `STORY.json`. A run that takes over 15 minutes now fails as timed out instead of holding up the suite (`RUN_TIMEOUT_S`).
- **Because:** The release gate needs the standard checks run and stored like the rest, and a scripted check that does not test a focus behaviour.
- **Expected:** Every roleplay's `TESTS.json` holds its own cases and the seven standard ones, all passing.
- **Result:** Waiting for runs.
- **Learned:** Nothing yet.

### ING-028-REV1 · 1.0.0 · unmeasured

- **Tried:** First version: scripted and played cases, checks in code and by a judge model, 5 runs a case (4 to pass, 5 for safety), a results file with a fingerprint, a CI gate with no model calls, and the Lab's read-only view.
- **Because:** Every roleplay is for practising specific micro skills, so each must be shown to respond to every behaviour of them as it should, before anyone practises on it.
- **Expected:** All ten roleplays pass their cases on their first full run after fixes, and changes that break a promise are caught before they ship.
- **Result:** Unmeasured: a check, judged by what it catches.
- **Learned:** Nothing yet.
