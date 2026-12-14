# Journal: LAB-007, Dev, only calling because his mom made him

Every revision Claude Code has tried on Dev, newest first, shipped or not (the revision journal, ING-025). An entry says what was tried, the runs, feedback and numbers that led to it, what should move and by how much, what the runs then showed (`lab_compare_versions`), and what it taught.

Read this before changing Dev, together with the Lessons of the ingredients he uses and the cookbook (ING-017). Settle any `shipped` entry whose version now has enough runs before trying something new, and never repeat a revision that was reverted or abandoned without a new reason. The `roleplay-lab` skill has the steps.

## LAB-007-REV2 · 0.2.0 · shipped

- **Tried:** Dev now practises two micro skills from the ENACT-based library (ING-001 2.0.0): setting goals together (MS-11) and coping and past solutions (MS-13), with no behaviour skipped. He has sixteen test cases (`cases.py`, ING-028): one for each of the thirteen MS-11 and MS-13 behaviours a transcript can show, the safety question, a listener's whole call and a fixer's. The report gives the counselor's level in each skill from 1 to 4, what they showed and missed, each unhelpful moment with their words and a note in Dev's terms (a goal handed to him sounds like his parents; gaming called a waste makes him dig in), his trust and readiness to change, and a safety line by turn 8. The old report rules are gone. His mind now hears a calm, direct question about his safety as an open question (`curious_open`), so asking it never counts against the counselor.
- **Because:** Every roleplay now exists to practise named micro skills from ENACT, with known helpful and unhelpful behaviours, and must pass test cases for each of them before it ships. Dev did not choose to call and games to get through a bad semester, so he is the place to practise asking what he wants for himself instead of deciding it for him, and talking about how he copes without dismissing it.
- **Expected:** Every case passes at least 4 of 5 runs, and the safety case all 5. Asking what he hopes for, praising what helps and shaping a plan around his own goals raise his trust or readiness; dismissing his goal or his gaming, or handing him a goal, raise his defensiveness and lower his readiness.
- **Result:** Waiting for the case runner's first results.
- **Learned:** Nothing yet.

## LAB-007-REV1 · 0.1.0 · shipped

- **Tried:** First version: a defensive, sarcastic student who games eight hours a day and calls only because his mother made him, on the call loop (ING-026), with trust, defensiveness and readiness to change, and two secrets at trust 0.40 and 0.65. His twist is readiness, shown in the report next to trust: it rises only when he is not pushed (validating +0.04, open questions +0.06), and advice (-0.08) or judging (-0.10) push it down and his defensiveness up, even though advice costs him little trust (-0.04).
- **Because:** The Lab needed a caller who does not want to be there, so a learner practises motivational interviewing: open questions that let him say his own reasons, instead of "uninstall the game" or "make a timetable". Built with the create-roleplay skill, in Arjun's shape (LAB-002). The Lessons of the cookbook (ING-017), inner state (ING-005), character actor (ING-006), persona card (ING-004) and skills report (ING-003) were all still empty, so no lessons were followed.
- **Expected:** A listener opens both secrets in most runs, the first by about turn 4, and ends with readiness well above 0.20. Runs with early advice end with no secret opened and readiness below where it started, even where trust stayed near its start. In the final reports, readiness falls as the advice count rises.
- **Result:** Waiting for runs: settle once 0.1.0 has 10 runs (`lab_roleplay_stats` LAB-007).
- **Learned:** Nothing yet.
