Fifteen micro skills a roleplay can focus on. A micro skill is a small, teachable part of helping someone, with behaviours a trainer can point to in a conversation: **unhelpful** ones, which can hurt the person or the relationship; **basic** helping ones, which every counselor should show; and **advanced** ones, which build on them. Every roleplay exists to practise one or more of them (its **focus**), so a report from one roleplay reads like a report from any other.

## Where it comes from

The skills follow the structure of the WHO's ENACT competency tool (Kohrt et al., 2015; WHO EQUIP, 2021): one micro skill per ENACT competency, in-person and remote, with the same four levels. Every word here is Ally's own, and each skill names the ENACT competency it rests on. ENACT is shared under a non-commercial licence, so its text is never copied in.

## The four levels

A counselor's level in a skill, for one session, is worked out in code: **1** if they showed any unhelpful behaviour; otherwise **3** if they showed every basic one, **4** if also an advanced one, and **2** for anything less.

## Settings and transcripts

Each behaviour belongs to the settings it can happen in (in person, on video, on the phone), and says whether a transcript can show it at all: a nod or a comfortable silence cannot. A roleplay assesses only the behaviours its setting allows and a transcript shows. That is why listening presence (MS-01) cannot be the focus of a phone roleplay: none of its basic behaviours can be heard in words.

## How a roleplay uses it

- Its manifest lists its `focus`: `FocusSkill(skill="MS-02")`. A behaviour that cannot happen in its story is skipped, with the reason (`skip={"MS-10.U4": "No one else is on the call."}`).
- If its story needs a behaviour the library lacks, it adds its own (`extra_behaviours`, ids like `LAB-009-X1`). If two roleplays add the same one, it belongs here.
- Every call also watches for the safety question (MS-07.B1), whatever its focus, and the report always says whether it was asked.
- "Never does X" behaviours (never asking about self-harm, never asking about daily life) count only by turn 8, or at the end of the call.

## How to change it

The training team reviews this library. Change a behaviour's wording and every observer labels differently: bump the version and rerun the cases of every roleplay that focuses on that skill. Ids never change once used; runs and reports are filed under them.

## Lessons

None yet.

## Journal

Every revision tried, newest first, shipped or not (the revision journal, ING-025).

### ING-001-REV5 · 2.3.0 · shipped

- **Tried:** MS-13.B1 asks openly how the person has been coping: a question they answer in their own words, not yes or no. Examples for MS-06.U1 (criticises concerns) and MS-09.U1 (mocks the person's explanation): on the stronger observer, "getting this worked up over a website form is a bit much" got criticising concerns 0/10, then 10/10; "that's the kind of thing people pick up from reading too much on their phones" got mocking the explanation 2/10, then 7/10.
- **Because:** On LAB-007 a rusher's closed questions ("Do you game to relax?") counted as asking how he copes, so the rusher met the coping basics and scored 62.4, keeping LAB-007 under the scorecard's bar. Decided by the user: asking how someone copes counts only as an open question.
- **Expected:** On the probe, two closed coping questions get no label (10/10 each) and an open one gets MS-13.B1 (10/10).
- **Result:** LAB-007's fixer and rusher no longer meet the coping basics (47.6 each), but its good listener does not either in most calls (57.6), so the gap is 10. LAB-007-T15, where the plain listener plays a whole call and the case expects it to ask how he copes, passes 1 of 5: under the new rule only an open question counts. The case needs a decision; it was not changed.
- **Learned:** Nothing yet.

### ING-001-REV4 · 2.2.0 · shipped

- **Tried:** Examples for MS-05.U2 (playing down feelings: "It could be worse; at least you still have a job.") and MS-06.U3 (put-on feelings: "Wow, amazing, that's so great!"). MS-13.A2 reads "talks through unhelpful coping with the person and asks for their own ideas of better options", with an example. MS-15.U2 reads "makes a suggestion that would not help, or could do harm", with an example. MS-11.U1 (says the goal cannot be met, without saying why) has an example ("That's not something we can help with."): an explanation of what the call can do had been labelled with it 10/10, and after 4/10 on its own and 8/10 in LAB-010-T10's context, while that case's own label stayed 10/10.
- **Because:** The observer missed false cheerfulness and playing down a feeling on LAB-001 and LAB-003 cases; gave the fixer's plain advice on LAB-007 "finds better options together"; and, once told to label every unhelpful behaviour, labelled a good suggestion on LAB-010 as unhelpful 10 of 10 times, since the behaviour read as "any suggestion".
- **Expected:** See ING-002-REV6 for the probe numbers; plain advice on LAB-007 gets "finds better options together" at most 4/10 (from 8/10), and the real behaviour keeps it 10/10.
- **Result:** LAB-007's fixer fell to 25 in all five calls (no "together" credit), but LAB-007's rusher (62.4) keeps it under the bar.
- **Learned:** Nothing yet.

### ING-001-REV3 · 2.1.0 · shipped

- **Tried:** MS-03.U1 now reads "pushes the person to tell things they are holding back, to the counselor or to others", with an example ("Come on, you can tell me. Just say who it is."); before, it had no example and no word on holding back.
- **Because:** On LAB-004 the observer labelled ordinary open invitations as pushing (see ING-002-REV5); the behaviour's words did not say what makes a question pushy.
- **Expected:** Open invitations are no longer labelled MS-03.U1; pressing someone who is holding back still is (10/10 on the probe).
- **Result:** Open invitations stayed unlabelled on Kabir; LAB-004 cleared the scorecard (gap 50).
- **Learned:** Nothing yet.

### ING-001-REV2 · 2.0.0 · unmeasured

- **Tried:** Replaced the skills vocabulary with fifteen micro skills, one per ENACT competency, each with unhelpful, basic and advanced behaviours in Ally's words, per setting, and the four ENACT levels. A roleplay names its focus skills instead of the skills it "trains".
- **Because:** Each roleplay is designed to practise something specific, and micro skills have known helpful and unhelpful behaviours. A shared, evidence-based library lets every roleplay be tested against the behaviours it must respond to, and lets reports give levels a trainer recognises.
- **Expected:** All ten roleplays pass their test cases (ING-028) with their focus skills, and their reports give a level per focus skill.
- **Result:** Unmeasured: a library, judged by the cases and reports that use it.
- **Learned:** Nothing yet.

### ING-001-REV1 · 1.0.0 · unmeasured

- **Tried:** First version, taken from Priya (LAB-001).
- **Because:** Priya needed it, and the next roleplays will need the same thing.
- **Expected:** Priya plays as she did before it was shared.
- **Result:** Unmeasured: shipped before runs carried signals.
- **Learned:** Nothing yet.
