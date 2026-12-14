The few rules every character keeps on a call: reply in one to three short spoken sentences; no lists, emojis or stage directions; say little when guarded and more when understood; never coach the counselor; ask them to repeat when the words did not make sense.

## Why it is shared

These rules fix the habits models fall into on a voice call. Kept once, a fix (a new habit, a better wording) reaches every character at the same time, instead of being rediscovered roleplay by roleplay.

## How to change it

Edit `app/ingredients/prompts/speaking_rules.md`. Every character's prompt changes, so bump the version and replay the roleplays that pin it.

## Lessons

### Give each character its own lines for pulling back

- **Do:** After the speaking rules, give the actor prompt a short section for when the counselor gets it wrong, with one example line for each moment (played down, told what to do, judged, pushed for a feeling), each tied to its moment, and say to let kindness in otherwise.
- **Because:** With the shared rule alone, characters still argued or opened up when brushed off in most roleplays (116 of 156 cases passed). With their own sections, every roleplay passes. Example lines not tied to a moment were copied into helpful moments: LAB-003-T08 fell to 1/5 and LAB-003-T01 to 2/5 until they were tied.
- **From:** ING-009-REV2, LAB-001-REV5, LAB-002-REV2, LAB-003-REV2, LAB-006-REV2.
- **Seen in:** LAB-001 0.3.0, LAB-002 0.2.0, LAB-003 0.2.0 and LAB-006 0.2.0.

## Journal

Every revision tried, newest first, shipped or not (the revision journal, ING-025).

### ING-009-REV2 · 1.1.0 · mixed

- **Tried:** A rule to react to the counselor's latest words straight away: when they judge, blame, brush off, lecture or tell the character what to do, the character pulls back the way its persona card's "What makes you pull back" says (says less, or gets short and sharp), and does not argue the point or tell more than before.
- **Because:** The first run of every roleplay's test cases (ING-028): in most cases where the counselor judged, blamed or brushed the caller off, the character argued the point at length or opened up further, against its persona. The actor answers before the mind has judged the turn (the warm lane runs beside the reply), so only the reply itself can pull back at once.
- **Expected:** Those cases pass in at least 4 of 5 runs; cases where the counselor helps are unchanged.
- **Result:** Mixed. With the rule the second run passed 116 of 156 cases, against 104, but in most roleplays the character still argued ("but it feels like more than nerves") or opened up when brushed off. Every roleplay then needed its own lines for pulling back, in its actor prompt and persona, before its cases passed.
- **Learned:** A shared rule moves every character a little; what pulls a character back is its own words for its own moments.

### ING-009-REV1 · 1.0.0 · unmeasured

- **Tried:** First version, taken from Priya (LAB-001).
- **Because:** Priya needed it, and the next roleplays will need the same thing.
- **Expected:** Priya plays as she did before it was shared.
- **Result:** Unmeasured: shipped before runs carried signals.
- **Learned:** Nothing yet.
