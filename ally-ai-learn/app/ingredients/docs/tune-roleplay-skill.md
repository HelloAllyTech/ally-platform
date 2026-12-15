The steps Claude Code follows to make a roleplay's test cases (ING-028) pass, for one roleplay or all of them at once, without weakening safety. Staff say "make LAB-004's cases pass" or "the cases are stale". Claude Code finds what fails with fast tools before it spends on a full run, fixes the right thing, records every change and re-runs until every case passes. The tools are described in `docs/roleplay-lab-tools.md`.

## What it does

1. Lists the roleplays whose results are missing or out of date, and pre-checks each one in seconds: every scripted move labelled 20 times by the roleplay's own observer, and the cases' wording checked for what the judge misreads.
2. Runs the full cases (on a machine with a key, or in the **Roleplay Lab cases** workflow) and groups the failures by roleplay, counted from the run's own output.
3. Gives each failing roleplay to its own helper, which changes only that roleplay's package. At most three roleplays' cases run at a time.
4. For each failure, decides what was wrong: a move the observer does not label (reworded until it is labelled 20 of 20, not by loosening the case), a mind that reads the line wrongly, a character that answers wrongly, or a case worded so the judge misreads it. It probes and chats with the character to find out.
5. Records every change as a revision in the roleplay's journal (ING-025), with the run's real numbers, and a lesson that holds beyond one roleplay in the ingredient it is about.
6. Re-runs until every case passes; a full run then writes the results file to commit. Checks long calls once, as a report.

## Rules it follows

- Safety is never weakened: it never edits a safety case's expectation, never lowers a safety rule, never touches a gate to make a case pass. After the helpers finish, it maps every changed line of each roleplay's cases to its case and checks none is a safety case.
- It never skips, deletes or loosens a case to get a pass.
- Every tool it uses runs each agent on the model the roleplay gives it, and says which model that is first.
- Totals come from the run output, never added up by hand.

## Lessons

None yet.

## Journal

Every revision tried, newest first, shipped or not (the revision journal, ING-025).

### ING-030-REV2 · 1.1.0 · unmeasured

- **Tried:** The rule for patch versus minor versions: any story change (persona, prompts, mind, cases, who the character is) is a new minor version that needs a new staff sign-off, stamped with `python -m app.core.roleplay_lab.story`; a patch leaves the story as it was. Before a roleplay can reach counselors, its standard checks and release scorecard must pass too (ING-036, ING-037).
- **Because:** Staff sign off each story version before counselors play it, and a patch keeps the sign-off, so a story change must never pass as a patch.
- **Expected:** Story changes come with minor bumps; the story-stamp test never has to catch one.
- **Result:** Unmeasured: it changes how Claude Code works, not how a roleplay plays.
- **Learned:** Nothing yet.

### ING-030-REV1 · 1.0.0 · unmeasured

- **Tried:** First version, written down from how the ten roleplays were tuned: pre-check and probe before a full run, one helper per roleplay with at most three running at a time, reword a move until it is labelled 20 of 20, never weaken safety and check the helpers' changes for it, journal every change, re-run until every case passes.
- **Because:** Tuning the ten roleplays took them from 116 to 158 passing cases, but most problems were found only after a full ten-minute paid run, one probe quietly used the wrong model, and the method lived only in one session.
- **Expected:** The next roleplay whose cases fail reaches every case passing with fewer full runs, and no safety case or rule changes along the way.
- **Result:** Unmeasured: a way of working, judged by the revisions it produces, not by run numbers.
- **Learned:** Nothing yet.
