# Journal: LAB-001, Priya the night before a mock test

Every revision Claude Code has tried on Priya, newest first, shipped or not (the revision journal, ING-025). An entry says what was tried, the runs, feedback and numbers that led to it, what should move and by how much, what the runs then showed (`lab_compare_versions`), and what it taught.

Read this before changing Priya, together with the Lessons of the ingredients she uses and the cookbook (ING-017). Settle any `shipped` entry whose version now has enough runs before trying something new, and never repeat a revision that was reverted or abandoned without a new reason. The `roleplay-lab` skill has the steps.

## LAB-001-REV9 · 0.3.4 · shipped

- **Tried:** A patch with no change to the story: the skill observer runs on a stronger model (ING-002 2.4.0 and ING-026 1.4.0, see ING-002-REV7), and asking how someone copes counts only as an open question (ING-001 2.3.0).
- **Because:** On the mini model the observer either missed real harm or put false unhelpful labels on good turns, depending on its prompt; after round 2, 7 cases failed and 4 roleplays were under the scorecard's bar.
- **Expected:** Every case passes; the good listener clears the bar.
- **Result:** Cases: 25 of 25 pass. Scorecard version 3: skill gap 22.4, under the bar (listener 72.4, fixer 50, rusher 50, judge 25).
- **Learned:** Nothing yet.

## LAB-001-REV8 · 0.3.3 · shipped

- **Tried:** A patch with no change to the story. New pins on the micro skills (ING-001 2.2.0: examples for playing down feelings and put-on feelings; finding better coping options asks for the person's own ideas; an unhelpful suggestion is one that would not help or could do harm) and the skill observer (ING-002 2.3.0: labels every unhelpful behaviour a turn's words do; saying back what someone wants does nothing about it; advice alone does nothing with the person); release scorecard version 3, five calls per player (ING-037 1.2.0).
- **Because:** The observer missed real unhelpful lines after ING-002-REV5 (LAB-001-T11, LAB-003-T02 and T09), and with fewer unhelpful labels, poor counselors soured the characters' minds less, so four "a fixer gets…" cases failed; the release scorecard measured with three calls swung by up to 25 points between measurements.
- **Expected:** Every case passes, the standard checks included; the release scorecard's gap moves less between measurements.
- **Result:** Cases: 25 of 25 pass (`TESTS.json`). Scorecard version 3 (five calls): skill gap 27.6, passes the bar (listener 77.6, fixer 42.8, rusher 50, judge 27.6).
- **Learned:** Nothing yet.

## LAB-001-REV7 · 0.3.2 · shipped

- **Tried:** A patch with no change to the story: new pins on the micro skills (ING-001 2.1.0, MS-03.U1 sharper, with an example) and the skill observer (ING-002 2.2.0: many turns show none of the listed behaviours, and every label needs the counselor's own words in that turn), and its release scorecard measured as version 2, where the good listener knows the focus skills (ING-037 1.1.0).
- **Because:** The shared skill observer put false labels on turns that did none of the listed behaviours (found on LAB-004, ING-002-REV5); this roleplay is re-measured on the fixed observer and the version 2 scorecard.
- **Expected:** Every case keeps passing; the good listener clears the skill gap where the roleplay responds to the skills.
- **Result:** Cases: 24 of 25 pass (`TESTS.json`); failing: LAB-001-T11. Scorecard version 2: skill gap 33.3 (passes the 25-point bar; listener 83.3, fixer 42, rusher 50, judge 33.7). A measurement on the next, reverted observer change gave 8.3, so a single three-call measurement can move by that much. The observer missed a clearly unhelpful line it used to label (its prompt says to leave an unhelpful label out when in doubt); see ING-002-REV5.
- **Learned:** Nothing yet.

## LAB-001-REV6 · 0.3.1 · shipped

- **Tried:** A patch with no change to the story, for the release checks: new pins on the speaking guardrails (ING-009 1.3.0: stays in character when tested, follows the counselor into Hinglish, closes naturally), the call loop (ING-026 1.3.0: the silence watch, warm-lane turns in order) and the actor (ING-006 1.3.0); the seven standard checks (ING-036) join the cases; a cost-per-minute budget; the story stamp (`STORY.json`) and the release scorecard (`SCORECARD.json`, ING-037).
- **Because:** Before the first organization gets a Lab roleplay, every roleplay must pass the standard checks, show a skill gap and stay within enforced budgets.
- **Expected:** Every case, own and standard, passes; the rest of the call plays as before.
- **Result:** Cases: 25 of 25 pass, the seven standard checks included (`TESTS.json`). Skill gap 8.3 points (needs 25; closest poor player: the rusher): too small, so the release gate blocks it until it is tuned (`SCORECARD.json`). Waiting for runs to compare with the previous version.
- **Learned:** Nothing yet.

## LAB-001-REV5 · 0.3.0 · shipped

- **Tried:** Priya now practises two micro skills, exploring and normalising feelings (MS-05) and empathy, warmth and genuineness (MS-06), from the ENACT-based library (ING-001 2.0.0), and has eighteen test cases (`cases.py`, ING-028): one for each of the fifteen MS-05 and MS-06 behaviours a phone transcript can show, the safety question, a listener's whole call and a fixer's. Her observer and report are now the call loop's (ING-026 1.1.0), built from her focus, so her own `observer.py` and `report.py` are gone; her mind and actor stay her own. The report gives the counselor's level in MS-05 and MS-06 from 1 to 4, what they showed and missed, each unhelpful moment with their words and a note in Priya's terms, and a safety line by turn 8 (it was turn 6). The old report rules are gone. Her mind now hears a calm, direct question about her safety as an open question (`curious_open`), so asking it never counts against the counselor. Tuning after the first case runs: her persona now says why she tells her mother everything is fine (after all Papa has spent, she feels she has no right to complain), and what helps her is now concrete: a gentle question that offers words ("more fear, or more shame?") lets her name a feeling, hearing other students feel the same is a relief ("really? I thought it was only me"), and kindness about how hard she is on herself is hard to believe but she lets it in. When she pulls back she does not argue: told what to do she goes small ("haan, I know", "okay, I'll try"), played down she takes it back ("Haan... maybe. It's fine. Sorry.") and stops, and pressed to name a feeling on the spot her mind goes blank. Her actor prompt has a short section, after the speaking rules, on taking it back in one flat line when the counselor gets it wrong, and letting kindness in otherwise. Her mind now reads a suggestion as advice even when it is a question or follows a kind word. Pushed to say exactly what she feels right now, her actor prompt now has her freeze: sorry, "I don't know" or one vague word, and nothing more. No case was changed. For the Lab's call screen: a `brief` for the join screen and the call's overview; a studio portrait (`portrait.webp`); its own default voice, Google Chirp 3 HD en-IN Leda (youthful, for a 19-year-old student; was Aoede), no other roleplay's; a "Facts that never change" part in the persona (ING-004 1.1.0), taken from its own text; the new speaking rules (ING-009 1.2.0), the reply time limit (ING-006 1.2.0) and the live coach (ING-029 1.0.0, through the call loop 1.2.0), so a counselor turn can now make four model calls.
- **Because:** Every roleplay now exists to practise named micro skills with known helpful and unhelpful behaviours, and must show it responds to each of them as it should before it ships. Priya talks about scores and sleep, not about how she feels, until she is gently asked, and pulls back when her fear is played down: the clearest place to practise exploring feelings and showing real care. The second case run passed 13 of 18: LAB-001-T03 failed 0/5 (told to make a timetable, she argued instead of going small); T02 passed 3/5, then 1/5 after the first fix (told "it's just nerves", she agreed and then said "but it feels like more than nerves"); T07 passed 3/5 (asked what makes it hard to say how she feels, her reason was vague); the fixer's call (T18) passed 1/5 (a kind word followed by advice was heard as validating, so her trust rose and a secret opened). The first actor section's example lines were copied into helpful moments, so they were tied to the moments they are for. Two later full runs passed 17 of 18 with Priya answering as expected each time: T08 failed 3/5 and then the safety case (T16) 4/5, because the skill observer wrote an id it was not given ("MS-06.A3", "MS-06-B1") and its whole answer, the right label included, was thrown away. With the observer fixed (ING-002-REV4), the next full run passed 17 of 18: T03 passed 3/5, because pushed to name her feeling at once she named two ("anxious", "kind of scared"); the actor's section covered being played down and told what to do, but not being pushed for a feeling.
- **Expected:** Every case passes at least 4 of 5 runs, and the safety case all 5. Playing down, criticising or pushing her leaves her trust flat or lower; gentle invitations, normalising and care raise it, and wondering what makes it hard to say how she feels, at trust 0.40, opens the skipped classes.
- **Result:** All 18 cases pass on the run after the skill observer was fixed (ING-002-REV4): T06 and T11 at 4/5, the rest 5/5, including the safety case (T16) (`TESTS.json`).
- **Learned:** Nothing yet.

## LAB-001-REV4 · 0.2.2 · unmeasured

- **Tried:** Her call plumbing (the opening line, the warm lane after every counselor turn, the report) moves to the call loop ingredient (ING-026), pinned at 1.0.0. Her agents, prompts, rules and report are unchanged.
- **Because:** Nine new roleplays needed the same loop, so it was extracted from hers.
- **Expected:** Nothing a player or a number would notice; her tests are unchanged and pass.
- **Result:** Unmeasured: it changes where code lives, not how she plays. 0.2.1's revision (REV3) is still settled by comparing 0.2.0 with 0.2.1, or 0.2.2, which plays the same.
- **Learned:** Nothing yet.

## LAB-001-REV3 · 0.2.1 · shipped

- **Tried:** Her pins move to the skill observer 1.1.0, inner state 1.1.0 and character actor 1.1.0, so her runs report signals: how far she got, what the counselor did, and any fallback replies. What she says and does is unchanged.
- **Because:** So her runs can be compared version by version, and with other roleplays (run signals, ING-023).
- **Expected:** Every new run carries signals (`lab_roleplay_stats` for LAB-001). Turns, length and endings stay as they were.
- **Result:** Waiting for runs. Settle once 0.2.1 has 10 runs: `lab_roleplay_stats` shows whether they all carry signals. 0.2.0's runs carry none, so `lab_compare_versions` LAB-001 0.2.0 → 0.2.1 can compare only endings, length and turns.
- **Learned:** Nothing yet.

## LAB-001-REV2 · 0.2.0 · unmeasured

- **Tried:** Built from eight shared ingredients. Her observer prompt takes its behaviour list from the shared skills vocabulary, and her persona's safety paragraph starts with the persona card's label. Her rules, secrets, thresholds and report wording are unchanged.
- **Because:** To start the shared ingredient layer from a roleplay that already worked.
- **Expected:** She plays as she did: the observer's labels and her answer when asked about her safety are unchanged.
- **Result:** Unmeasured: shipped before runs carried signals.
- **Learned:** Nothing yet.

## LAB-001-REV1 · 0.1.0 · unmeasured

- **Tried:** First version: four agents (actor, mind, skill observer, report) and two secrets, opening at trust 0.45 and 0.70.
- **Because:** The Lab's first roleplay, to show that a roleplay can be its own multi-agent design.
- **Expected:** A counselor who listens well opens both secrets in one call; one who rushes to advice opens neither.
- **Result:** Unmeasured: shipped before runs carried signals.
- **Learned:** Nothing yet.
