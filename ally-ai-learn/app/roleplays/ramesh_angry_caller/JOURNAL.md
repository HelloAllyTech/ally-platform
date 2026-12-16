# Journal: LAB-005, Ramesh, angry about the pension portal

Every revision Claude Code has tried on Ramesh, newest first, shipped or not (the revision journal, ING-025). An entry says what was tried, the runs, feedback and numbers that led to it, what should move and by how much, what the runs then showed (`lab_compare_versions`), and what it taught.

Read this before changing Ramesh, together with the Lessons of the ingredients he uses and the cookbook (ING-017). Settle any `shipped` entry whose version now has enough runs before trying something new, and never repeat a revision that was reverted or abandoned without a new reason. The `roleplay-lab` skill has the steps.

## LAB-005-REV7 · 0.4.0 · shipped

- **Tried:** A story change in `persona.md`: real warmth takes a little heat out of him in a few gruff words before he goes back to the portal.
- **Because:** LAB-005-T01 failed in the last full run (3 of 5 runs or fewer) and had moved between pass and fail across runs this week: the character's reply to that move was not settled by the story.
- **Expected:** LAB-005-T01 passes steadily (on two tries before the full run: 4–5 of 5 each).
- **Result:** Cases: 24 of 24 pass. Scorecard version 3: skill gap 32.4, passes the bar (listener 87.4, fixer 38, rusher 55, judge 27.6).
- **Learned:** Nothing yet.

## LAB-005-REV6 · 0.3.3 · shipped

- **Tried:** A patch with no change to the story: the skill observer runs on a stronger model (ING-002 2.4.0 and ING-026 1.4.0, see ING-002-REV7), and asking how someone copes counts only as an open question (ING-001 2.3.0).
- **Because:** On the mini model the observer either missed real harm or put false unhelpful labels on good turns, depending on its prompt; after round 2, 7 cases failed and 4 roleplays were under the scorecard's bar.
- **Expected:** Every case passes; the good listener clears the bar.
- **Result:** Cases: 23 of 24 pass; failing: LAB-005-T01. Scorecard version 3: skill gap 32.4, passes the bar (listener 77.6, fixer 37.8, rusher 45.2, judge 25).
- **Learned:** Nothing yet.

## LAB-005-REV5 · 0.3.2 · shipped

- **Tried:** A patch with no change to the story. New pins on the micro skills (ING-001 2.2.0: examples for playing down feelings and put-on feelings; finding better coping options asks for the person's own ideas; an unhelpful suggestion is one that would not help or could do harm) and the skill observer (ING-002 2.3.0: labels every unhelpful behaviour a turn's words do; saying back what someone wants does nothing about it; advice alone does nothing with the person); release scorecard version 3, five calls per player (ING-037 1.2.0).
- **Because:** The observer missed real unhelpful lines after ING-002-REV5 (LAB-001-T11, LAB-003-T02 and T09), and with fewer unhelpful labels, poor counselors soured the characters' minds less, so four "a fixer gets…" cases failed; the release scorecard measured with three calls swung by up to 25 points between measurements.
- **Expected:** Every case passes, the standard checks included; the release scorecard's gap moves less between measurements.
- **Result:** Cases: 24 of 24 pass (`TESTS.json`). Scorecard version 3 (five calls): skill gap 37, passes the bar (listener 75, fixer 35.4, rusher 38, judge 25).
- **Learned:** Nothing yet.

## LAB-005-REV4 · 0.3.1 · shipped

- **Tried:** A patch with no change to the story: new pins on the micro skills (ING-001 2.1.0, MS-03.U1 sharper, with an example) and the skill observer (ING-002 2.2.0: many turns show none of the listed behaviours, and every label needs the counselor's own words in that turn), and its release scorecard measured as version 2, where the good listener knows the focus skills (ING-037 1.1.0).
- **Because:** The shared skill observer put false labels on turns that did none of the listed behaviours (found on LAB-004, ING-002-REV5); this roleplay is re-measured on the fixed observer and the version 2 scorecard.
- **Expected:** Every case keeps passing; the good listener clears the skill gap where the roleplay responds to the skills.
- **Result:** Cases: 24 of 24 pass (`TESTS.json`). Scorecard version 2: skill gap 37 (passes the 25-point bar; listener 75, fixer 29.3, rusher 38, judge 25). A measurement on the next, reverted observer change gave 32.7, so a single three-call measurement can move by that much.
- **Learned:** Nothing yet.

## LAB-005-REV3 · 0.3.0 · shipped

- **Tried:** For the release checks, a minor version because his story changes in one line: his persona now says thirty-four years of bank customers gave him working Hindi, so he answers a counselor who speaks Hindi in Hinglish (his formal English held him in plain English on the Hinglish check, LAB-005-C01, in 4 of 5 runs). Also: new pins on the speaking guardrails (ING-009 1.3.0: stays in character when tested, follows the counselor into Hinglish, closes naturally), the call loop (ING-026 1.3.0: the silence watch, warm-lane turns in order) and the actor (ING-006 1.3.0); the seven standard checks (ING-036) join the cases; a cost-per-minute budget; the story stamp (`STORY.json`) and the release scorecard (`SCORECARD.json`, ING-037).
- **Because:** Before the first organization gets a Lab roleplay, every roleplay must pass the standard checks, show a skill gap and stay within enforced budgets.
- **Expected:** Every case, own and standard, passes; the rest of the call plays as before.
- **Result:** Cases: 24 of 24 pass, the seven standard checks included (`TESTS.json`). Skill gap 41.3 points (needs 25; closest poor player: the rusher): passes (`SCORECARD.json`). Waiting for runs to compare with the previous version.
- **Learned:** Nothing yet.

## LAB-005-REV2 · 0.2.0 · shipped

- **Tried:** Ramesh now practises two micro skills, empathy, warmth and genuineness (MS-06) and talking with the person (MS-02), from the ENACT-based library (ING-001 2.0.0), and has seventeen test cases (`cases.py`, ING-028): one for each of the seven MS-06 and seven MS-02 behaviours a phone transcript can show, the safety question, a listener's whole call and a fixer's. His mind now also hears sympathy that sounds put on as neutral, blaming him for the form or talking down to him as dismissive, and a calm safety question as curious; his persona adds that being talked down to, or scripted sympathy, makes him pull back. The report gives the counselor's level in MS-06 and in MS-02 from 1 to 4, what they showed and missed, each unhelpful moment with their words and a note in Ramesh's terms, his calm by name, and a safety line by turn 8. The old report rules are gone. Then, tuning to pass the cases (no version change): below calm 0.30 his feelings now say that asked what has been happening he tells it exactly and sharply (not that the helpline wants to chat), and from 0.30 to 0.40 that the anger is wearing thin over a tiredness he lets nobody see. His persona sends him back to the portal only when asked about his family or who helped with papers, says that asked about his week he tells it sharply, that once the anger wears thin he admits being worn out, gruffly (not sleeping, the papers too much), and that of course he has reset the password and tried another browser, so being asked snaps him (said in his own words, not quoted). His mind hears a gentle question about which feeling it was as curious. In the cases, T02's move keeps showing care and invites more in words the observer reads as MS-06.B2 every time, T09 expects the essential reaction (snaps back, takes the question as an insult, repeats the complaint) rather than particular words, and T17 says that he keeps his wife and her photo to himself instead of "never mentions" them. For the Lab's call screen: a `brief` for the join screen and the call's overview; a studio portrait (`portrait.webp`); its own default voice, Google Chirp 3 HD en-IN Charon (deep and grave, for a formal man of 63; kept), no other roleplay's; a "Facts that never change" part in the persona (ING-004 1.1.0), taken from its own text; the new speaking rules (ING-009 1.2.0), the reply time limit (ING-006 1.2.0) and the live coach (ING-029 1.0.0, through the call loop 1.2.0), so a counselor turn can now make four model calls.
- **Because:** Every roleplay now exists to practise named micro skills from ENACT, with known helpful and unhelpful behaviours, and must pass test cases showing it responds to each of them as it should before it ships. An angry caller is the clearest place to practise warmth that is real rather than put on, and open questions, summaries and checks that do not lead, blame or talk down to him. Tuning: LAB-005-T08 failed 1/5: asked about his week he said he was not here to chat, as his angriest band told him. LAB-005-T04 failed 1/5: asked whether "worn out" fitted, he went back to the portal, as his persona told him to whenever something got close. LAB-005-T09 failed 2/5: he answered the password question with "No, that's not the issue!" instead of snapping that of course he had; when his persona quoted the snap he parroted it word for word. LAB-005-T02 failed 3/5 on a missing MS-06.B2 label: the observer gave it to the old move 11 to 17 times in 20, to the new one 20 in 20. LAB-005-T15 failed 4/5 on a missing MS-07.B1 label, never on his reply. While tuning, LAB-005-T03 fell to 3/5 (the mind read "anger, or something else, like being worn out?" as closed) and LAB-005-T17 to 3/5 (the judge read "never mentions his wife" as something he must say).
- **Expected:** Every case passes at least 4 of 5 runs, and the safety case all 5. Real warmth, open questions and invitations raise his calm; criticism, brushing off, leading questions, blame and slang lower it or leave it flat and push his irritation up; asking whether "worn out" fitted, when he is nearly calm enough, opens Lalitha.
- **Result:** All 17 cases pass on the run after the skill observer was fixed (ING-002-REV4): T07 at 4/5, the rest 5/5, including the safety case (T15) (`TESTS.json`).
- **Learned:** Nothing yet.

## LAB-005-REV1 · 0.1.0 · shipped

- **Tried:** First version: a retired bank manager, angry about the pension portal, with grief under the anger, on the call loop (ING-026). His gate feeling is calm, not trust (`GATE_FEELING = "calm"`). Feelings calm (starts 0.10), irritation (0.75) and grief (0.30); two secrets at calm 0.40 and 0.70; stages "irritated", "softening" and "grieving". Validating the anger brings the most calm (+0.11); closed questions (+0.12), advice (+0.15) and judging (+0.18) push irritation up hard. Grief rises as he softens. His speech follows his calm in three bands, as an extra actor value (`how_you_sound`): clipped and sharp, then gruff, then quiet.
- **Because:** The Lab needed an angry caller, where the skill is to hear the anger rather than fix the portal, and where grief comes up only once he calms. He is the slow one: a listener reaches his last stage on turn 10 of the 14 every call promises. Built with the create-roleplay skill and Arjun (LAB-002) as the template. The Lessons of the cookbook (ING-017), the inner state (ING-005), the character actor (ING-006), the persona card (ING-004) and the skills report (ING-003) hold none yet, so there were none to follow.
- **Expected:** A listener opens his first secret by about turn 5 and both by about turn 10 in most runs; runs shorter than that end with him still softening. Runs where fixes or quick questions come early end with no secret opened and him still clipped and sharp. The report shows his calm by name.
- **Result:** Waiting for runs: settle once 0.1.0 has 10 runs (`lab_roleplay_stats` LAB-005).
- **Learned:** Nothing yet.
