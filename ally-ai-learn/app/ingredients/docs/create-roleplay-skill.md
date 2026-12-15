The steps Claude Code follows to build a new roleplay from these ingredients: agree the brief, pick a code and the skills it trains, read the cookbook (ING-017) and the Lessons of each ingredient it picks, write the persona card, design the inner state and its gates, pin the ingredients, write the promises as synthetic-learner tests, register it, start its journal (`JOURNAL.md`, the revision journal, ING-025) and check it in the Lab.

## Used by

Every roleplay after the first: LAB-002 to LAB-010 were built with it, starting from Arjun (LAB-002), the smallest roleplay on the call loop (ING-026).

## Lessons

### Start a call from Arjun, on the call loop

- **Do:** For one character on a call, subclass `CallRoleplay` (ING-026) with `PromptMind` and `PromptActor`, and copy the shape of Arjun's package. Put what is new in a twist: a value added in `prompt_values()`, or code in `after_turn()`.
- **Because:** Nine roleplays were built this way in one change, each touching only its own package, its own test file and one registry line. The shared promises are tested once for all of them (`test_every_call.py`), so each roleplay's own tests are about its twist.
- **From:** ING-026-REV1, LAB-002-REV1, LAB-003-REV1, LAB-004-REV1, LAB-005-REV1, LAB-006-REV1, LAB-007-REV1, LAB-008-REV1, LAB-009-REV1, LAB-010-REV1.
- **Seen in:** LAB-002 to LAB-010, each at 0.1.0 (LAB-002, LAB-003, LAB-004, LAB-005, LAB-006, LAB-007, LAB-008, LAB-009, LAB-010).

### In a call test, drain after each turn

- **Do:** When a test reads the turn number a warm-lane step saw, await `lab.spawner.drain()` after each conversation item, not once at the end.
- **Because:** The turn count moves as soon as the counselor's turn arrives, and the warm lane runs later, so five turns sent at once all see turn 5. Arjun's curveball test saw turn 5 where the call would have seen 4.
- **From:** LAB-002-REV1, LAB-006-REV1.
- **Seen in:** LAB-002 0.1.0 and LAB-006 0.1.0, whose two curveballs are tested this way.

## Journal

Every revision tried, newest first, shipped or not (the revision journal, ING-025).

### ING-015-REV9 · 1.5.0 · unmeasured

- **Tried:** The rule for patch versus minor versions: any story change (persona, prompts, mind, cases, who the character is) is a new minor version that needs a new staff sign-off, stamped with `python -m app.core.roleplay_lab.story`; a patch leaves the story as it was. Before a roleplay can reach counselors, its standard checks and release scorecard must pass too (ING-036, ING-037).
- **Because:** Staff sign off each story version before counselors play it, and a patch keeps the sign-off, so a story change must never pass as a patch.
- **Expected:** Story changes come with minor bumps; the story-stamp test never has to catch one.
- **Result:** Unmeasured: it changes how Claude Code works, not how a roleplay plays.
- **Learned:** Nothing yet.

### ING-015-REV8 · 1.4.0 · unmeasured

- **Tried:** The skill retrieves lessons, failures and golden lines for the brief's ingredients, skills and feelings from the wisdom store (ING-033), and records the first revision there too.
- **Because:** Builders read whole docs and could not see staff ratings or failure records, which now live privately in the store.
- **Expected:** New roleplays cite the lessons they applied and pass more of their cases on the first run.
- **Result:** Unmeasured: a way of working, judged by the revisions it produces.
- **Learned:** Nothing yet.

### ING-015-REV7 · 1.3.0 · unmeasured

- **Tried:** The portrait step runs `scripts/make_portrait.py` (one line about the person, then a fixed studio-headshot style; `--out` to try a line first), and the check pre-checks the cases before their full run (`app/core/roleplay_lab/devtools/precheck.py`) and points at the `tune-roleplay` skill (ING-030) when cases keep failing.
- **Because:** A portrait made by hand drifts from the set; one command in one house style keeps every character alike. The last case runs found most problems only after a full ten-minute run that a 30-second pre-check would have caught.
- **Expected:** The next new roleplay ships with its portrait in the house style, and its first full case run fails no case for a move the observer does not label.
- **Result:** Unmeasured: a way of working, judged by the revisions it produces, not by run numbers.
- **Learned:** Nothing yet.

### ING-015-REV6 · 1.2.0 · unmeasured

- **Tried:** The steps add the manifest's `brief`, a portrait, a default voice no other roleplay uses, and the persona's fifth part, "Facts that never change".
- **Because:** The Lab's call screen shows each roleplay's brief, portrait and voice, and the persona card (ING-004 1.1.0) and manifest (ING-018 1.1.0) now refuse a roleplay without the facts or the brief.
- **Expected:** A new roleplay passes its contract tests the first time.
- **Result:** Unmeasured: a way of working, judged by the revisions it produces, not by run numbers.
- **Learned:** Nothing yet.

### ING-015-REV5 · 1.1.0 · unmeasured

- **Tried:** The brief names the roleplay's focus skills (micro skills, ING-001) instead of skills it "trains"; the observer and report come from the focus; a new step writes its test cases (ING-028), and the check runs them with real models and commits the results.
- **Because:** Every roleplay is for practising specific micro skills, and must show it responds to each of their behaviours as it should before anyone practises on it.
- **Expected:** A new roleplay ships with a case for every behaviour of its focus, all passing, and its first people's runs show no surprise a case could have caught.
- **Result:** Unmeasured: a way of working, judged by the revisions it produces, not by run numbers.
- **Learned:** Nothing yet.

### ING-015-REV4 · 1.0.0 · unmeasured

- **Tried:** Built nine roleplays (LAB-002 to LAB-010) with it, and fixed the steps that were wrong or missing. Start from Arjun on the call loop (ING-026), not from Priya. The gate feeling need not be trust. Curveballs are an ingredient. The shared promises are tested once, in `test_every_call.py`, so a roleplay's own tests cover its twist. Several roleplays can be built at once.
- **Because:** It was a draft until it had built the second roleplay.
- **Expected:** The next roleplay is mostly its twist: a package of seven files, a test file and one registry line.
- **Result:** Unmeasured: a way of working, judged by the revisions it produces, not by run numbers.
- **Learned:** Two lessons, above.

### ING-015-REV3 · 0.3.0 · unmeasured

- **Tried:** Reads the Lessons of each ingredient it picks as well as the cookbook, and starts the new roleplay's journal (JOURNAL.md) with its first revision instead of a changelog.
- **Because:** The wisdom now lives in the ingredients and the journals (the revision journal, ING-025).
- **Expected:** A new roleplay starts from what earlier ones taught, and its first runs can settle its first revision.
- **Result:** Unmeasured: a way of working, judged by the revisions it produces, not by run numbers.
- **Learned:** Nothing yet.

### ING-015-REV2 · 0.2.0 · unmeasured

- **Tried:** Reads the cookbook (ING-017) before building, and starts a changelog for the new roleplay.
- **Because:** So a new roleplay starts from what earlier ones taught.
- **Expected:** The second roleplay is built with it.
- **Result:** Unmeasured: a way of working, judged by the revisions it produces, not by run numbers.
- **Learned:** Nothing yet.

### ING-015-REV1 · 0.1.0 · unmeasured

- **Tried:** First draft of the skill.
- **Because:** To build the next roleplay from the ingredients rather than from scratch.
- **Expected:** The second roleplay is built with it.
- **Result:** Unmeasured: a way of working, judged by the revisions it produces, not by run numbers.
- **Learned:** Nothing yet.
