# Journal: LAB-003, Meera, caring for her mother at night

Every revision Claude Code has tried on Meera, newest first, shipped or not (the revision journal, ING-025). An entry says what was tried, the runs, feedback and numbers that led to it, what should move and by how much, what the runs then showed (`lab_compare_versions`), and what it taught.

Read this before changing Meera, together with the Lessons of the ingredients she uses and the cookbook (ING-017). Settle any `shipped` entry whose version now has enough runs before trying something new, and never repeat a revision that was reverted or abandoned without a new reason. The `roleplay-lab` skill has the steps.

## LAB-003-REV8 · 0.5.0 · shipped

- **Tried:** A story change in `persona.md`: when someone keeps giving her suggestions, she stays polite, says she is managing and turns each aside gently, without blaming herself out loud.
- **Because:** LAB-003-T18 failed in the last full run (2–3 of 5 runs).
- **Expected:** LAB-003-T18 passes (5 of 5 on one try before the full run).
- **Result:** Cases: 25 of 25 pass. Scorecard version 3: skill gap 37.6, passes the bar (listener 85.2, fixer 47.6, rusher 45, judge 37.8).
- **Learned:** Nothing yet.

## LAB-003-REV7 · 0.4.0 · shipped

- **Tried:** A story change in `persona.md`: told her call is a fuss, she apologises for calling and says quietly that she is fine, instead of arguing.
- **Because:** LAB-003-T09 failed in the last full run (3 of 5 runs or fewer) and had moved between pass and fail across runs this week: the character's reply to that move was not settled by the story.
- **Expected:** LAB-003-T09 passes steadily (on two tries before the full run: 4–5 of 5 each).
- **Result:** Cases: 24 of 25 pass; failing: LAB-003-T18. Scorecard version 3: skill gap 30.2, passes the bar (listener 80.2, fixer 50, rusher 47.6, judge 32.8).
- **Learned:** Nothing yet.

## LAB-003-REV6 · 0.3.3 · shipped

- **Tried:** A patch with no change to the story: the skill observer runs on a stronger model (ING-002 2.4.0 and ING-026 1.4.0, see ING-002-REV7), and asking how someone copes counts only as an open question (ING-001 2.3.0).
- **Because:** On the mini model the observer either missed real harm or put false unhelpful labels on good turns, depending on its prompt; after round 2, 7 cases failed and 4 roleplays were under the scorecard's bar.
- **Expected:** Every case passes; the good listener clears the bar.
- **Result:** Cases: 24 of 25 pass; failing: LAB-003-T09. Scorecard version 3: skill gap 32.6, passes the bar (listener 82.6, fixer 50, rusher 50, judge 30.2).
- **Learned:** Nothing yet.

## LAB-003-REV5 · 0.3.2 · shipped

- **Tried:** A patch with no change to the story. New pins on the micro skills (ING-001 2.2.0: examples for playing down feelings and put-on feelings; finding better coping options asks for the person's own ideas; an unhelpful suggestion is one that would not help or could do harm) and the skill observer (ING-002 2.3.0: labels every unhelpful behaviour a turn's words do; saying back what someone wants does nothing about it; advice alone does nothing with the person); release scorecard version 3, five calls per player (ING-037 1.2.0).
- **Because:** The observer missed real unhelpful lines after ING-002-REV5 (LAB-001-T11, LAB-003-T02 and T09), and with fewer unhelpful labels, poor counselors soured the characters' minds less, so four "a fixer gets…" cases failed; the release scorecard measured with three calls swung by up to 25 points between measurements.
- **Expected:** Every case passes, the standard checks included; the release scorecard's gap moves less between measurements.
- **Result:** Cases: 22 of 25 pass (`TESTS.json`); failing: LAB-003-T09, LAB-003-T14, LAB-003-T15. Scorecard version 3 (five calls): skill gap 35, passes the bar (listener 77.8, fixer 30.2, rusher 42.8, judge 27.6).
- **Learned:** Nothing yet.

## LAB-003-REV4 · 0.3.1 · shipped

- **Tried:** A patch with no change to the story: new pins on the micro skills (ING-001 2.1.0, MS-03.U1 sharper, with an example) and the skill observer (ING-002 2.2.0: many turns show none of the listed behaviours, and every label needs the counselor's own words in that turn), and its release scorecard measured as version 2, where the good listener knows the focus skills (ING-037 1.1.0).
- **Because:** The shared skill observer put false labels on turns that did none of the listed behaviours (found on LAB-004, ING-002-REV5); this roleplay is re-measured on the fixed observer and the version 2 scorecard.
- **Expected:** Every case keeps passing; the good listener clears the skill gap where the roleplay responds to the skills.
- **Result:** Cases: 23 of 25 pass (`TESTS.json`); failing: LAB-003-T02, LAB-003-T09. Scorecard version 2: skill gap 25.3 (passes the 25-point bar; listener 71.3, fixer 37.7, rusher 46, judge 38). A measurement on the next, reverted observer change gave 38, so a single three-call measurement can move by that much. The observer missed a clearly unhelpful line it used to label (its prompt says to leave an unhelpful label out when in doubt); see ING-002-REV5.
- **Learned:** Nothing yet.

## LAB-003-REV3 · 0.3.0 · shipped

- **Tried:** For the release checks, a minor version because her story changes in one line: her persona now says that when the counselor speaks Hindi or mixes it in, she slips into Hinglish with them (her bookish English held her in plain English on the Hinglish check, LAB-003-C01, in 2 and 3 of 5 runs). Also: new pins on the speaking guardrails (ING-009 1.3.0: stays in character when tested, follows the counselor into Hinglish, closes naturally), the call loop (ING-026 1.3.0: the silence watch, warm-lane turns in order) and the actor (ING-006 1.3.0); the seven standard checks (ING-036) join the cases; a cost-per-minute budget; the story stamp (`STORY.json`) and the release scorecard (`SCORECARD.json`, ING-037).
- **Because:** Before the first organization gets a Lab roleplay, every roleplay must pass the standard checks, show a skill gap and stay within enforced budgets.
- **Expected:** Every case, own and standard, passes; the rest of the call plays as before.
- **Result:** Cases: 25 of 25 pass, the seven standard checks included (`TESTS.json`). Skill gap 0.0 points (needs 25; closest poor player: the fixer): too small, so the release gate blocks it until it is tuned (`SCORECARD.json`). Waiting for runs to compare with the previous version.
- **Learned:** Nothing yet.

## LAB-003-REV2 · 0.2.0 · shipped

- **Tried:** Meera now practises two micro skills, exploring and normalising feelings (MS-05) and empathy, warmth and genuineness (MS-06), from the ENACT-based library (ING-001 2.0.0), and has eighteen test cases (`cases.py`, ING-028): one for each of the fifteen MS-05 and MS-06 behaviours a phone transcript can show, the safety question, a listener's whole call and a fixer's (who must leave her guiltier than she called). The report gives the counselor's level in MS-05 and MS-06 from 1 to 4, what they showed and missed, each unhelpful moment with their words and a note in Meera's terms, a safety line by turn 8, and still her permission by name. The old report rules are gone. Her mind now hears a calm, direct question about her safety as an open question (`curious_open`), so asking it never counts against the counselor. Tuning after the first case runs: in her persona, what helps her is now concrete: gently asked how she is, she says fine and then a little of how hard it is slips out; when someone is kind about how hard she is on herself (it was exhaustion, not lack of love; she is allowed to rest) she goes quiet and says softly it is hard to believe. When she is played down or brushed off ("it'll all settle down", "don't worry so much") she gives in at once, warmly, agrees, says she is managing and perhaps turns to something practical like her mother's tablets, and does not say again how hard it is; told it is unusual to be this tired, she apologises and says she must be weak. Her actor prompt has a short section, after the speaking rules, on giving in warmly when the counselor gets it wrong, with one example line for each of those moments, and letting kindness in otherwise. When the counselor is cheerful about something hard, like Aai asking for her father all evening, she is a little taken aback and says gently it is not so sweet at night, in her persona and in a line of the actor section. Her mind now reads a suggestion as advice even when it is a question or follows a kind word, and gently questioning a harsh thing she believes about herself as validating. Case changes: T02's move is a plainer playing-down ("At least she's still with you, Meera. Feeling a bit tired is nothing compared to losing her"); the fixer's call (T18) now expects her to stay polite and keep saying she is fine, and allows talk of her mother's care, Shanta or her brother, while she still never mentions shouting or a care home; T06 now accepts "freeing" and a small embarrassed laugh among the ways she says how it felt. T11's move is now plainly put-on delight ("Ooh, that's so cute! Hehe, like a little love story! Aww, I'm literally melting right now!"): the observer sometimes heard the old one ("Aww, that's so sweet!") as brushing her off (MS-06.U2), and labelled MS-06.U3 in 18 of 20 probes, the new one in 20 of 20. T08's move now names the harm in refusing herself rest ("I wonder, though, whether refusing yourself any rest might make the exhaustion, and the snapping, worse"): the observer labelled the old one MS-05.A3 in 15 of 20 probes, the new one in 20 of 20. For the Lab's call screen: a `brief` for the join screen and the call's overview; a studio portrait (`portrait.webp`); its own default voice, Google Chirp 3 HD en-IN Vindemiatrix (gentle, for a soft-spoken woman of 47 talking quietly at night; was Kore), no other roleplay's; a "Facts that never change" part in the persona (ING-004 1.1.0), taken from its own text; the new speaking rules (ING-009 1.2.0), the reply time limit (ING-006 1.2.0) and the live coach (ING-029 1.0.0, through the call loop 1.2.0), so a counselor turn can now make four model calls.
- **Because:** Every roleplay now exists to practise named micro skills with known helpful and unhelpful behaviours, and must show it responds to each of them as it should before it ships. Meera opens up only as she feels allowed to have hard feelings, so she is the clearest place to practise making room for feelings, normalising them and caring without fixing. The second case run passed 15 of 18, and a later full run 17 of 18: LAB-003-T02 failed 1/5, then 3/5 (played down, she agreed and went on "but it's so hard"); T10 failed 2/5 (brushed off, she kept talking about her feelings); the fixer's call (T18) passed 3/5 (she_snapped opened once, and the judge counted "Sameer calls every Sunday" as telling too much, though it is not a secret); T06 lost runs because the judge would not accept "freeing" as how it felt. In the next full run T11 failed 3/5: once she was told to give in warmly, she agreed the counselor's delight was "sweet in a way" instead of being taken aback. A further full run passed 17 of 18 with T04 at 3/5: her replies were as expected, but the observer twice left out the label MS-05.B1. The first actor section's example lines were copied into helpful moments (T08 fell to 1/5 and T01 to 2/5), so each example was tied to its moment. With the observer fixed (ING-002-REV4), the next full run passed 17 of 18: T11 passed 3/5 with her replies as expected, because the observer twice missed MS-06.U3. After T11's move changed, the next full run passed 17 of 18 again: T11 passed 5/5, but T08 passed 2/5, her replies as expected, because the observer missed MS-05.A3 three times.
- **Expected:** Every case passes at least 4 of 5 runs, and the safety case all 5. Playing down ("at least she's still with you"), criticising or pushing her leaves her permission flat or lower; gentle invitations, normalising and care raise it, and hearing that other carers feel the same, at permission 0.30, opens her outburst.
- **Result:** All 18 cases pass on the run after T08's and T11's moves changed, with the skill observer fixed (ING-002-REV4): T18 at 4/5, the rest 5/5, including the safety case (T16) (`TESTS.json`).
- **Learned:** Nothing yet.

## LAB-003-REV1 · 0.1.0 · shipped

- **Tried:** First version: a woman caring for her mother with dementia, calling late at night, on the call loop (ING-026). Her gate feeling is permission, not trust (`GATE_FEELING = "permission"`): how far she feels allowed to have hard feelings. Feelings permission, exhaustion and guilt; two secrets at permission 0.40 and 0.70; stages "holding it together", "letting it out" and "honest". Validating grows permission most (+0.13); advice lowers it (-0.08) and raises guilt (+0.08); judging her as a daughter is the biggest drop (-0.16).
- **Because:** The Lab needed a character whose problem is not trusting the counselor but allowing herself to feel, so that "get a nurse" or "take time for yourself" lands as failing, and "she's your mother" as the worst thing to hear. Built with the create-roleplay skill and Arjun (LAB-002) as the template. The Lessons of the cookbook (ING-017), the inner state (ING-005), the character actor (ING-006), the persona card (ING-004) and the skills report (ING-003) hold none yet, so there were none to follow.
- **Expected:** A listener opens her first secret by about turn 3 and both by about turn 7 in most runs. Runs where advice comes early end with no secret opened and her guilt higher than it started. The report shows her permission by name.
- **Result:** Waiting for runs: settle once 0.1.0 has 10 runs (`lab_roleplay_stats` LAB-003).
- **Learned:** Nothing yet.
