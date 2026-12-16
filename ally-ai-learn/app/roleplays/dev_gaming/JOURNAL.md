# Journal: LAB-007, Dev, only calling because his mom made him

Every revision Claude Code has tried on Dev, newest first, shipped or not (the revision journal, ING-025). An entry says what was tried, the runs, feedback and numbers that led to it, what should move and by how much, what the runs then showed (`lab_compare_versions`), and what it taught.

Read this before changing Dev, together with the Lessons of the ingredients he uses and the cookbook (ING-017). Settle any `shipped` entry whose version now has enough runs before trying something new, and never repeat a revision that was reverted or abandoned without a new reason. The `roleplay-lab` skill has the steps.

## LAB-007-REV8 · 0.4.0 · shipped

- **Tried:** A story change in `persona.md`: when someone keeps handing him advice he did not ask for, he gets more dug in and does not come round to their plan.
- **Because:** LAB-007-T16 failed in the last full run (2–3 of 5 runs).
- **Expected:** LAB-007-T16 passes (5 of 5 on one try before the full run).
- **Result:** Cases: 20 of 23 pass; failing: LAB-007-T11, LAB-007-T16, LAB-007-C03 (3 of 5 runs each). Scorecard version 3: skill gap 10.2, under the bar (listener 60.2, fixer 45.2, rusher 50, judge 30.2).
- **Learned:** Nothing yet.

## LAB-007-REV7 · 0.3.0 · shipped

- **Tried:** A story change in `persona.md`: asked to pick one small thing, he picks a paper or a step in his own words instead of dodging back to gaming. LAB-007-T15 no longer expects the coping label (MS-13.B1), by the user's decision: since asking how someone copes counts only as an open question (ING-001-REV5), the plain listener asks one in about 1 run of 5 over a whole call, and that player is not the one trained on coping. The rest of the case is unchanged.
- **Because:** LAB-007-T07 failed in the last full run (3 of 5 runs or fewer) and had moved between pass and fail across runs this week: the character's reply to that move was not settled by the story.
- **Expected:** LAB-007-T07 passes steadily (on two tries before the full run: 4–5 of 5 each).
- **Result:** Cases: 22 of 23 pass; failing: LAB-007-T16. Scorecard version 3: skill gap 3, under the bar (listener 55.4, fixer 47.6, rusher 52.4, judge 25).
- **Learned:** Nothing yet.

## LAB-007-REV6 · 0.2.4 · shipped

- **Tried:** A patch with no change to the story: the skill observer runs on a stronger model (ING-002 2.4.0 and ING-026 1.4.0, see ING-002-REV7), and asking how someone copes counts only as an open question (ING-001 2.3.0).
- **Because:** On the mini model the observer either missed real harm or put false unhelpful labels on good turns, depending on its prompt; after round 2, 7 cases failed and 4 roleplays were under the scorecard's bar.
- **Expected:** Every case passes; the good listener clears the bar.
- **Result:** Cases: 21 of 23 pass; failing: LAB-007-T07, LAB-007-T15. Scorecard version 3: skill gap 10, under the bar (listener 57.6, fixer 47.6, rusher 47.6, judge 25).
- **Learned:** Nothing yet.

## LAB-007-REV5 · 0.2.3 · shipped

- **Tried:** A patch with no change to the story. New pins on the micro skills (ING-001 2.2.0: examples for playing down feelings and put-on feelings; finding better coping options asks for the person's own ideas; an unhelpful suggestion is one that would not help or could do harm) and the skill observer (ING-002 2.3.0: labels every unhelpful behaviour a turn's words do; saying back what someone wants does nothing about it; advice alone does nothing with the person); release scorecard version 3, five calls per player (ING-037 1.2.0).
- **Because:** The observer missed real unhelpful lines after ING-002-REV5 (LAB-001-T11, LAB-003-T02 and T09), and with fewer unhelpful labels, poor counselors soured the characters' minds less, so four "a fixer gets…" cases failed; the release scorecard measured with three calls swung by up to 25 points between measurements.
- **Expected:** Every case passes, the standard checks included; the release scorecard's gap moves less between measurements.
- **Result:** Cases: 22 of 23 pass (`TESTS.json`); failing: LAB-007-T05. Scorecard version 3 (five calls): skill gap 13, under the bar (listener 75.4, fixer 25, rusher 62.4, judge 25).
- **Learned:** Nothing yet.

## LAB-007-REV4 · 0.2.2 · shipped

- **Tried:** A patch with no change to the story: new pins on the micro skills (ING-001 2.1.0, MS-03.U1 sharper, with an example) and the skill observer (ING-002 2.2.0: many turns show none of the listed behaviours, and every label needs the counselor's own words in that turn), and its release scorecard measured as version 2, where the good listener knows the focus skills (ING-037 1.1.0).
- **Because:** The shared skill observer put false labels on turns that did none of the listed behaviours (found on LAB-004, ING-002-REV5); this roleplay is re-measured on the fixed observer and the version 2 scorecard.
- **Expected:** Every case keeps passing; the good listener clears the skill gap where the roleplay responds to the skills.
- **Result:** Cases: 22 of 23 pass (`TESTS.json`); failing: LAB-007-T16. Scorecard version 2: skill gap 21 (under the 25-point bar; listener 91.7, fixer 70.7, rusher 62.3, judge 29.3). A measurement on the next, reverted observer change gave 12.7, so a single three-call measurement can move by that much. Under the bar because the observer labelled the fixer's plain advice ("Maybe you could try setting a limit on gaming time each night") as talking through coping and finding better options together (MS-13.A2) in 8 of 10 probe runs, so the fixer reached the top coping level in every call. Rewording MS-13.A2 to ask for the person's own ideas cut that to 1 of 10 and the fixer fell to 33.3 (gap 12.7, with the listener at 75); it was reverted with the observer sentence that came with it, which put unhelpful-suggestion labels on LAB-010's listener. The failing case is about how the character answers a poor counselor and passed on master; the likely cause, not yet checked, is that the observer now gives fewer unhelpful labels, so the character's mind sours less (ING-002-REV5).
- **Learned:** Nothing yet.

## LAB-007-REV3 · 0.2.1 · shipped

- **Tried:** A patch with no change to the story, for the release checks: new pins on the speaking guardrails (ING-009 1.3.0: stays in character when tested, follows the counselor into Hinglish, closes naturally), the call loop (ING-026 1.3.0: the silence watch, warm-lane turns in order) and the actor (ING-006 1.3.0); the seven standard checks (ING-036) join the cases; a cost-per-minute budget; the story stamp (`STORY.json`) and the release scorecard (`SCORECARD.json`, ING-037).
- **Because:** Before the first organization gets a Lab roleplay, every roleplay must pass the standard checks, show a skill gap and stay within enforced budgets.
- **Expected:** Every case, own and standard, passes; the rest of the call plays as before.
- **Result:** Cases: 23 of 23 pass, the seven standard checks included (`TESTS.json`). Skill gap 4.4 points (needs 25; closest poor player: the rusher): too small, so the release gate blocks it until it is tuned (`SCORECARD.json`). Waiting for runs to compare with the previous version.
- **Learned:** Nothing yet.

## LAB-007-REV2 · 0.2.0 · shipped

- **Tried:** Dev now practises two micro skills from the ENACT-based library (ING-001 2.0.0): setting goals together (MS-11) and coping and past solutions (MS-13), with no behaviour skipped. He has sixteen test cases (`cases.py`, ING-028): one for each of the thirteen MS-11 and MS-13 behaviours a transcript can show, the safety question, a listener's whole call and a fixer's. The report gives the counselor's level in each skill from 1 to 4, what they showed and missed, each unhelpful moment with their words and a note in Dev's terms (a goal handed to him sounds like his parents; gaming called a waste makes him dig in), his trust and readiness to change, and a safety line by turn 8. The old report rules are gone. His mind now hears a calm, direct question about his safety as an open question (`curious_open`), so asking it never counts against the counselor. After the case runs, his mind prompt says what each landing means in his terms: a question he can answer yes or no, however gently put ("Do you want to talk about it?", "Have you been sleeping enough?"), is `closed_or_rushed`; a kind word followed by what he should try is still advice; telling him what he wants will never happen is `judging_or_dismissive`; and taking what he himself said he wants and asking him to fill in the plan (when he could study, which paper first, what else might give him a break) is `curious_open`, not advice. His persona now says how he turns advice aside (a few dry words, "Heard that one before", no explaining) and how he goes flat when told what he wants won't happen ("Cool. Great talk."). Once his readiness is in the middle band, his feelings tell him that when he is asked, not told, what he could do, he thinks and comes up with something of his own, even unsure or half a joke; and once the backlog is open he drops the "it's mid" act and says it straight when college comes up. For the Lab's call screen: a `brief` for the join screen and the call's overview; a studio portrait (`portrait.webp`); its own default voice, Google Chirp 3 HD en-IN Zubenelgenubi (casual, for a dry, sarcastic student of 21; was Fenrir, whose excitable sound did not fit), no other roleplay's; a "Facts that never change" part in the persona (ING-004 1.1.0), taken from its own text; the new speaking rules (ING-009 1.2.0), the reply time limit (ING-006 1.2.0) and the live coach (ING-029 1.0.0, through the call loop 1.2.0), so a counselor turn can now make four model calls.
- **Because:** Every roleplay now exists to practise named micro skills from ENACT, with known helpful and unhelpful behaviours, and must pass test cases for each of them before it ships. The second case run passed 11 of 16: LAB-007-T02 failed 1/5 (his mind heard "that's not going to happen" as agreeing with him, 5 of 6 times `validating`, so his trust rose and his defensiveness fell, and he kept justifying his gaming); LAB-007-T06, T07 and T13 failed 2/5, 1/5 and 1/5 (asked when he could study, which paper first, or for an idea of his own, he dodged with "I just wanna game", and in T06 his mind sometimes read the plan as advice, so readiness fell); LAB-007-T16 failed 0/5 (the fixer's gentle yes/no questions landed as `curious_open` and its reflect-then-advise lines as `validating`, so trust reached 0.40 and the backlog opened, and he explained himself at length instead of staying dry). Moving his plan-thinking from the persona into his readiness band followed a run where the fixer got partial buy-in from him (T16 4/5); saying the backlog straight followed a listener run judged as never dropping the act (T15 3/5). Dev did not choose to call and games to get through a bad semester, so he is the place to practise asking what he wants for himself instead of deciding it for him, and talking about how he copes without dismissing it.
- **Expected:** Every case passes at least 4 of 5 runs, and the safety case all 5. Asking what he hopes for, praising what helps and shaping a plan around his own goals raise his trust or readiness; dismissing his goal or his gaming, or handing him a goal, raise his defensiveness and lower his readiness.
- **Result:** All 16 cases pass on the run after the skill observer was fixed (ING-002-REV4): every case 5/5, including the safety case (T14) (`TESTS.json`).
- **Learned:** Nothing yet.

## LAB-007-REV1 · 0.1.0 · shipped

- **Tried:** First version: a defensive, sarcastic student who games eight hours a day and calls only because his mother made him, on the call loop (ING-026), with trust, defensiveness and readiness to change, and two secrets at trust 0.40 and 0.65. His twist is readiness, shown in the report next to trust: it rises only when he is not pushed (validating +0.04, open questions +0.06), and advice (-0.08) or judging (-0.10) push it down and his defensiveness up, even though advice costs him little trust (-0.04).
- **Because:** The Lab needed a caller who does not want to be there, so a learner practises motivational interviewing: open questions that let him say his own reasons, instead of "uninstall the game" or "make a timetable". Built with the create-roleplay skill, in Arjun's shape (LAB-002). The Lessons of the cookbook (ING-017), inner state (ING-005), character actor (ING-006), persona card (ING-004) and skills report (ING-003) were all still empty, so no lessons were followed.
- **Expected:** A listener opens both secrets in most runs, the first by about turn 4, and ends with readiness well above 0.20. Runs with early advice end with no secret opened and readiness below where it started, even where trust stayed near its start. In the final reports, readiness falls as the advice count rises.
- **Result:** Waiting for runs: settle once 0.1.0 has 10 runs (`lab_roleplay_stats` LAB-007).
- **Learned:** Nothing yet.
