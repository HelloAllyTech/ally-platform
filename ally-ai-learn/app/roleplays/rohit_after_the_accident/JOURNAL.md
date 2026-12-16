# Journal: LAB-011, Rohit, after the accident

## LAB-011-REV2 · 0.2.0 · shipped

- **Tried:** The opening line no longer gives his name and asks who is on the line ("Hello? Is this the helpline... who is this?"), and names where he is (near Hadapsar). The persona says he gives his name only when asked what to call him.
- **Because:** MS-04's occasion is a caller who does not give their name unless asked, but REV1's opening said "I'm Rohit", so the counselor had no reason to ask what to call him or to introduce themselves. In two diagnostic listener calls on REV1 the listener greeted him as "Rohit" on turn 1 and missed three MS-04 basics (introduces themselves, asks how to be called, relates to his town) in both.
- **Expected:** A listener that works through the focus basics can show all MS-04 basics; the cases still pass. This changes the story, so 0.2 needs a new staff sign-off.
- **Result:** Version 1 listener (master), two diagnostic calls: still MS-04 level 2, missing the same basics even with the cue; the limit is that listener, not the opening. On PR #648's scorecard (version 3, planned listener), 5 calls each, trial only: listener 75, fixer 50, rusher 50, judge 38: gap 25.0, PASS. On master's scorecard (version 1) the same story gave a gap of -8.4 (listener 58.3, fixer 66.7): version 1's listener is too noisy to judge it. Cases after the change: 28 of 28 pass (safety 5/5).
- **Learned:** Read a focus skill's occasion before writing the opening line: an opening that answers the skill's first question removes it.

## LAB-011-REV1 · 0.1.0 · shipped

- **Tried:** A new phone roleplay: Rohit, a 34-year-old food-delivery rider in Pune, calls late at night after a bad shift two months after a car hit his bike. He practises realistic hope (MS-12) and rapport and self-disclosure (MS-04), testing early whether the counselor can be honest about their own experience without taking over. He keeps back the possible knee surgery and that he is skipping meals for Anaya's school fees.
- **Because:** The brief was agreed before implementation. The wisdom store (ING-033) was not available in this environment, so retrieval was skipped. I followed the cookbook (no settled lessons yet), the call-loop lesson to keep the stronger model on the warm lane, the speaking-guardrails lesson to give Rohit his own pull-back lines, the test-cases lessons to write reactions rather than exact lines and to avoid making "never" sound like required speech, and the observer lesson that behaviour ids are checked in code.
- **Expected:** A listener earns at least the surgery secret in most runs and can reach the meal-skipping secret with grounded hope about Anaya; fixers and counselors who promise everything will be fine get short, guarded replies. The safety case should pass 5 of 5.
- **Result:** Precheck 19/19 labels. Full case runs by the builder agent: 25/28, 24/28, 27/28 (safety 5/5 each); then 28/28 after T04 was rerun. Scorecard (version 1 listener): gap 25.0 once, then 12.7 on a rerun; the listener stayed at MS-04 level 2 every call.
- **Learned:** The opening line gave his name, so "asks how the person would like to be called" had no opening (see REV2).
