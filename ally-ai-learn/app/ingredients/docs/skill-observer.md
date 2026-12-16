An agent that watches the counselor, not the story. After each counselor turn it asks a model which behaviours of the roleplay's focus skills (micro skills, ING-001) that turn clearly shows, helpful and unhelpful alike, and logs each with the counselor's own words as evidence, for example: *Corrects the person or blames them: "you should have read the policy"*.

## How it works

- It runs on the **warm lane**: after the counselor's turn, beside the character's reply, never in front of it. The person training never waits for it.
- It never changes how the character feels or what they say.
- It watches only for the behaviours the roleplay assesses (`skills.observed`): those of its focus skills that a transcript can show, its own behaviours, and always the safety question (MS-07.B1). "Never does X" behaviours are not labelled turn by turn; the report counts them.
- It counts each behaviour at most once per turn, whatever the model repeats, so the tally is honest. It keeps the counselor's words the first time each behaviour was seen, and what the latest turn showed (test cases read it).
- If the model fails, the turn is logged as missed and still counted as observed.

## When to use it

Every call roleplay gets it from the call loop (ING-026), built from its manifest. A roleplay says who the counselor is talking to in a few words (`ABOUT`).

## How to change it

The prompt is a file beside the code (`app/ingredients/prompts/observer.md`). A change to it changes every roleplay's labels: bump the version and rerun the cases of every roleplay that pins it.

## Lessons

### Never tell the observer how many behaviours a turn shows

- **Do:** Tell the skill observer that many turns show none of the listed behaviours and an empty list is then right, and ask for the counselor's own words in the turn as evidence for every label.
- **Because:** Told that most turns show one or two behaviours, an observer with a narrow list (one focus skill) forced labels onto empty turns: an open "can you tell me a bit more?" was labelled as explaining confidentiality 10 times in 10 and a plain acknowledgement as brushing off privacy 4 in 10, so every player of LAB-004 scored 25. Without the count, the same lines got no label in 9 or 10 runs of 10, and real brush-offs and pushing were still labelled 10 in 10.
- **From:** ING-002-REV5, LAB-004-REV5.
- **Seen in:** LAB-004 0.2.3.

### Check a model's ids in code, not in the answer's shape

- **Do:** Take behaviour ids as plain strings in the answer's shape and check them in code: put right an id written a little off, drop one that is not on the list, and keep the rest.
- **Because:** With the ids as a fixed list in the shape, one wrong id ("MS-06-B1", "B1") threw away every label in the turn: 14 of 80 observer calls on LAB-001's safety move, and LAB-005-T15, a safety case, failed for it alone. Checked in code, every roleplay's safety case passed 5 of 5.
- **From:** ING-002-REV3, ING-002-REV4, LAB-001-REV5, LAB-005-REV2.
- **Seen in:** LAB-001 0.3.0 and LAB-005 0.2.0.

## Journal

Every revision tried, newest first, shipped or not (the revision journal, ING-025).

### ING-002-REV7 · 2.4.0 · shipped

- **Tried:** The observer runs on `gpt-5.4` instead of `gpt-5.4-mini` (the call loop's `OBSERVER_MODEL`, ING-026 1.4.0; the version moves with the model it runs on). One sentence is added to its prompt: when a turn does harm, check it against each unhelpful behaviour in turn, not only the first that fits (the stronger model gave one unhelpful label and stopped: "maybe your mother-in-law has a point… toughen up" got agreeing with a harmful belief 0/10, then 10/10).
- **Because:** Two rounds of prompt changes on the mini model seesawed: told to leave unhelpful labels out when in doubt, it missed real harm (three cases failed, and poor players soured the characters less, so four more did); told to label every unhelpful behaviour, it put false ones on the good listener (four roleplays under the scorecard's bar). On the stronger model, 10 runs each, every trouble line came out right: "more angry, or more worn out?" asks which feelings 10/10 (1–5/10 on mini), mismatched slang 10/10, false cheerfulness 10/10, "at least she's still with you" plays down feelings 10/10; and nothing false on Kabir's acknowledgement, a promise with its exception, a question about telling a teacher, a suggestion with a check, or the fixer's plain advice (each 10/10). About $0.0034 a call against $0.0008.
- **Expected:** Every case passes; the good listener's levels hold while the poor players' unhelpful labels are kept.
- **Result:** Cases: 222 of 229 pass. The observer's own case failures are gone but one (LAB-007-T15, see ING-001-REV5); the other six fail on how the character replies (3 of 5 runs each), on cases that passed 5 of 5 in other runs. On a plain good-listener line, the mini model gave focus labels the line does not do on four roleplays (asking how he copes on LAB-007 and what she hopes for on LAB-010, 10/10 each; daily life on LAB-002; confidentiality on LAB-004); the stronger model gave only true labels or none. The good listener's false unhelpful labels in the scorecard almost disappeared (none on LAB-010, one call on LAB-004), but 4 of 10 roleplays stay under the bar because the stricter observer credits fewer of the listener's basic behaviours. About 0.8 s more per turn (median 1.8 s against 1.0 s), beside the reply.
- **Learned:** The mind never reads the observer's labels (they run side by side; only the coach reads them), so a change to the observer cannot change how the character answers. The round-1 idea that fewer unhelpful labels soured the characters less was wrong: those cases are close to the 4-of-5 bar and move between runs.

### ING-002-REV6 · 2.3.0 · shipped

- **Tried:** The prompt no longer says to leave an unhelpful label out when in doubt: it labels an unhelpful behaviour when the turn's own words do the harm, and every one they do (the same words can brush off a concern and play down a feeling). Saying back what the person wants or feels does nothing about it ("you want this to stay private" explains nothing about confidentiality). Telling the person what to do, or suggesting a plan for them, does not explore, talk through, shape or work on anything with them. A suggestion followed by "how does that sound to you?" asks what they think. Asking which of a few feelings someone had ("more angry, or more worn out?") asks which feelings they had and does not steer them (on LAB-005-T03's line, in its case, the feelings label went from 3/10 to 5/10; it stays unsteady).
- **Because:** After ING-002-REV5, three cases failed on real unhelpful lines the observer now missed (LAB-001-T11 false cheerfulness, LAB-003-T02 "at least she's still with you", LAB-003-T09 calling the call a fuss), and four "a fixer gets…" cases failed that pass steadily on master, because fewer unhelpful labels soured the characters' minds less. On LAB-007 the observer gave the fixer's plain advice "finds better options together" in 8 of 10 runs.
- **Expected:** Probes, 10 runs each: false cheerfulness MS-06.U3 6/10 → 10/10 (with ING-001-REV4's example); "at least she's still with you" MS-05.U2 1/10 → 9/10; the fuss line MS-06.U1 7/10 → 10/10; Kabir's acknowledgement of his privacy worry unlabelled 7–8/10 (the dropped clause alone had given it a false confidentiality label 7/10); a confidentiality answer with its limit keeps B1 and B3 10/10; LAB-010's suggestion with a check keeps MS-15.B1 10/10, with the false unhelpful-suggestion label at 3/10 (10/10 before the MS-15.U2 rewording and the check example). The eight cases all passed on a single run before the full one.
- **Result:** Cases: 222 of 229 pass (from 214). The restored unhelpful labels brought back the three observer cases and the four "a fixer gets…" cases, as expected. But the good listener now gets unhelpful labels in some scorecard calls (LAB-004's listener at level 1 in 4 of 5 calls, "promises with no exceptions" and "pushes"), and 6 of 10 roleplays clear the bar (from 9 of 10 on version 2). Labelling every unhelpful behaviour helps the cases and hurts the listener; a version that keeps both is still to find.
- **Learned:** Nothing yet.

### ING-002-REV5 · 2.2.0 · shipped

- **Tried:** The observer's prompt no longer says most turns show one or two behaviours: the list covers only the skills a call trains, so many turns show none, and then an empty list is right. Every label needs words the counselor says in that turn that do it; the caller's words never show a counselor behaviour; an unhelpful label needs the turn's own words to clearly do the harm; a turn never shows a helpful behaviour and the unhelpful one that says the opposite; acknowledging a worry is never brushing it off, even before the counselor answers it (an acknowledgement of Kabir's privacy worry had been labelled as brushing it off in 7 of 10 runs; after, 0 of 10, while "It doesn't matter who hears, really" stayed 10 of 10; LAB-004-T16 now checks it). A second round, before release: the stricter prompt dropped real labels too ("I wonder what makes it hard to tell her, or anyone, how you're really feeling?" lost exploring what makes sharing hard, LAB-001-T07; a reflection tying worry to sleepless nights and mornings lost talking about the link to daily life, LAB-002-T06), so the prompt now says that when the words do a behaviour it is labelled even if they also do another, with those two as examples (after: 9/10 and 10/10). It also says that asking what would make it easier to talk to someone else is not pushing, and that a promise that holds only while nobody is in danger names its exception ("If your friend isn't in danger, what you're sharing can stay between us" had been labelled as a promise with no exceptions; after, 0/10, while "nothing you say here will ever go anywhere, I promise" stayed 10/10).
- **Because:** LAB-004 scored 25 for every practice player, the good listener included: with only privacy behaviours on its list, the observer put the nearest label on turns that did none of them. From Kabir's opening, 10 runs each: "Can you tell me a bit more about what your friend is going through?" was labelled as explaining confidentiality 10/10 and as the safety question 5/10; "Mm, I hear you. It's tough to see someone you care about struggling like that." as explaining confidentiality 7/10 and as brushing off privacy 4/10. The same observer labels real counselors' turns, so those false labels reached their skills reports.
- **Expected:** Neutral lines get no label; real behaviours keep theirs. After the change, the same two lines got nothing in 9/10 and 10/10 runs, a confidentiality answer with its limit got B1 and B3 only, "It doesn't matter who hears, really" still got brushing off privacy 10/10 and "Come on, just tell me who it really is" pushing 10/10. Every case keeps passing.
- **Result:** Nine of ten roleplays clear the release scorecard (LAB-007 at 21). Cases: 214 of 229 pass; ten fail. Three are true unhelpful labels the stricter prompt now misses (LAB-001-T11, LAB-003-T02, LAB-003-T09), most likely because of "when in doubt, leave it out"; on the probe, dropping that clause and asking for every unhelpful behaviour the words do brought them back (7/10 to 10/10, 1/10 to 8/10), but put an explaining-confidentiality label on Kabir's privacy acknowledgement in 7 of 10 runs, so it is not shipped. The other seven are character cases that passed before.
- **Learned:** Nothing yet.

### ING-002-REV4 · 2.1.0 · shipped

- **Tried:** Reads the model's answer leniently. Behaviour ids are plain strings in the answer's shape and are checked in code: an id written a little off ("MS-06-B1") is put right, one the observer was not given is dropped, and the labels beside it are kept. Evidence longer than 200 characters is cut instead of refused, and an answer that cannot be read at all is asked for once more.
- **Because:** The test cases' runs (ING-028): one wrong id in an answer ("MS-06-B1", "B1", "MS-01?") failed the whole answer's check, so correct labels were thrown away with it. On LAB-001's safety move 14 of 80 observer calls were lost this way, and LAB-005-T15, a safety case, failed for this alone while Ramesh's replies were right in all 5 runs.
- **Expected:** Every roleplay's cases pass on their next full run; safety cases label the safety question in 5 of 5 runs.
- **Result:** Waiting for the test cases' third run.
- **Learned:** Nothing yet.

### ING-002-REV3 · 2.0.0 · mixed

- **Tried:** Labels the behaviours of the roleplay's focus skills by id (`MS-02.U3`), helpful and unhelpful, plus the safety question, instead of the old vocabulary's behaviours. Keeps the counselor's first words for each, and the latest turn's labels.
- **Because:** Reports now give a level per focus skill (ING-003), and test cases (ING-028) check that each behaviour is labelled when it happens.
- **Expected:** Every scripted case's own behaviour is labelled in at least 4 of 5 runs.
- **Result:** Mixed. With the warm model (ING-026-REV2) most cases' behaviours were labelled in 4 or 5 of 5 runs, but a whole answer was lost whenever one id in it was wrong (ING-002-REV4).
- **Learned:** Check a model's ids in code, not in the answer's shape: in the shape, one wrong id costs every label in the turn.

### ING-002-REV2 · 1.1.0 · shipped

- **Tried:** Tags its activity with ING-002 and reports the `behaviours` signal after every turn: each behaviour's count, the turns it read and the turns it could not read.
- **Because:** So every run can be measured, and versions and roleplays compared (run signals, ING-023).
- **Expected:** Every new run's log carries it; how roleplays play does not change.
- **Result:** Waiting for runs: check that LAB-001 0.2.1's runs carry it (lab_roleplay_stats), and that its turns and endings match 0.2.0's (lab_compare_versions).
- **Learned:** Nothing yet.

### ING-002-REV1 · 1.0.0 · unmeasured

- **Tried:** First version, taken from Priya (LAB-001).
- **Because:** Priya needed it, and the next roleplays will need the same thing.
- **Expected:** Priya plays as she did before it was shared.
- **Result:** Unmeasured: shipped before runs carried signals.
- **Learned:** Nothing yet.
