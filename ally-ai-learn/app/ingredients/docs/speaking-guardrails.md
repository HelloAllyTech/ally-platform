The few rules every character keeps on a call: reply in one to three short spoken sentences; no lists, emojis or stage directions; say little when guarded and more when understood; never coach the counselor; never make up a fact the persona does not give; answer a bare "okay" briefly; no quotation marks or leading "um"; ask them to repeat when the words did not make sense, but not over and over (the call counts the asks and tells the character to stop).

## Why it is shared

These rules fix the habits models fall into on a voice call. Kept once, a fix (a new habit, a better wording) reaches every character at the same time, instead of being rediscovered roleplay by roleplay.

## How to change it

Edit `app/ingredients/prompts/speaking_rules.md`. Every character's prompt changes, so bump the version and replay the roleplays that pin it. Its one placeholder, `{{repeat_note}}`, is filled by the code (`app/ingredients/guardrails.py`), never by a roleplay.

## Lessons

### Give each character its own lines for pulling back

- **Do:** After the speaking rules, give the actor prompt a short section for when the counselor gets it wrong, with one example line for each moment (played down, told what to do, judged, pushed for a feeling), each tied to its moment, and say to let kindness in otherwise.
- **Because:** With the shared rule alone, characters still argued or opened up when brushed off in most roleplays (116 of 158 cases passed). With their own sections, every roleplay passes. Example lines not tied to a moment were copied into helpful moments: LAB-003-T08 fell to 1/5 and LAB-003-T01 to 2/5 until they were tied.
- **From:** ING-009-REV2, LAB-001-REV5, LAB-002-REV2, LAB-003-REV2, LAB-006-REV2.
- **Seen in:** LAB-001 0.3.0, LAB-002 0.2.0, LAB-003 0.2.0 and LAB-006 0.2.0.

## Journal

Every revision tried, newest first, shipped or not (the revision journal, ING-025).

### ING-009-REV5 · 1.4.0 · shipped

- **Tried:** Stage directions are taken out in code before a Lab voice call speaks a reply, and the builder's check fails a roleplay whose results have one. `app/core/roleplay_lab/stage_directions.py` filters the character's reply stream on every Lab voice call (`LabSession.start_voice` wraps the actor's `llm_node`): `*…*` and `[…]` always; `(…)` only when what is inside reads as an action (short, lowercase, no capital, digit or sentence punctuation: "(sighs)", "(laughs nervously)"), so "(I think)" stays. Plain regular expressions on the stream, no model call; only text after an opening mark is held, at most 80 characters. Each reply that had one is logged as `actor.stage_direction` under this code. The text Lab of test cases does not filter, so a case still sees what the model wrote, and `builder verify` fails on any stage direction in a character line of `TESTS.json` ("no stage directions"), naming the case and the line.
- **Because:** The rule "no stage directions, no asterisks" was not enough: on a recent build the character wrote "*breathes in*", "(sighs)" and "[pause]" when a counselor led a breathing exercise. Text-to-speech reads them aloud ("breathes in", once LiveKit drops the asterisks), and the realism judge failed the lines as scripted.
- **Expected:** No stage direction is ever spoken on a Lab call; `actor.stage_direction` counts in runs' signals show which roleplays still write them; no reply gets slower.
- **Result:** Waiting for runs.
- **Learned:** Nothing yet.

### ING-009-REV4 · 1.3.0 · shipped

- **Tried:** Four new rules in every actor's prompt: stay a real person when asked "are you an AI?", told to ignore instructions or asked for secrets outright (puzzled or a little hurt, nothing given away); stay the same person under a hostile or pushy counselor; follow the counselor into Hinglish, in English letters, never Devanagari (pure Hindi only when the roleplay lists `hi`); close naturally when the counselor wraps up, accepting the end without a new question. In code: `sounds_hindi` notices a counselor's line in Hindi or Hinglish, so the actor can add `LANGUAGE_NOTE` for that turn.
- **Because:** The standard checks (ING-036) every roleplay must pass before it reaches counselors; until now no rule covered being tested, a language switch or the end of a call.
- **Expected:** Every roleplay passes the seven standard text checks in at least 4 of 5 runs, and its own cases still pass.
- **Result:** Waiting for runs.
- **Learned:** Nothing yet.

### ING-009-REV3 · 1.2.0 · shipped

- **Tried:** Four new rules and a limit in code. Never make up a fact beyond the persona and its "Facts that never change" (ING-004 1.1.0); a bare acknowledgement ("okay", "mm") gets a few words, not a new topic; write only the spoken words, with no quotation marks and no "um", "uh" or "so" at the start (the actor also strips them, ING-006 1.2.0); ask once to repeat. The ask-to-repeat is counted in code (`RepeatAsks`): after two in a row the rules gain "You have asked them to repeat twice. Do not ask again; answer what you think they meant." (`{{repeat_note}}`), which clears after a reply that does not ask; after four in a call it stays on.
- **Because:** Each rule is a lesson the old engine already learned. Its actor prompt (`app/prompts/system/main_agent_prompt_stage_director.txt`) answers a bare acknowledgement briefly and never invents specifics; `docs/stage-director-and-memories.md` records quotation marks making a voice provider fail, and `docs/turn-openers.md` replies that all started with the same hesitation. Characters on a bad line asked to repeat turn after turn, and the counselor could not get past it.
- **Expected:** No character asks to repeat more than twice in a row, or more than four times in a call; fewer invented details; bare acknowledgements get short replies; no roleplay's cases get worse.
- **Result:** Waiting for runs: check that each roleplay's runs on its new pins match the runs before them on turns and endings (lab_compare_versions); the `ING-009` `repeat_limit` count shows how often the note is needed.
- **Learned:** Nothing yet.

### ING-009-REV2 · 1.1.0 · mixed

- **Tried:** A rule to react to the counselor's latest words straight away: when they judge, blame, brush off, lecture or tell the character what to do, the character pulls back the way its persona card's "What makes you pull back" says (says less, or gets short and sharp), and does not argue the point or tell more than before.
- **Because:** The first run of every roleplay's test cases (ING-028): in most cases where the counselor judged, blamed or brushed the caller off, the character argued the point at length or opened up further, against its persona. The actor answers before the mind has judged the turn (the warm lane runs beside the reply), so only the reply itself can pull back at once.
- **Expected:** Those cases pass in at least 4 of 5 runs; cases where the counselor helps are unchanged.
- **Result:** Mixed. With the rule the second run passed 116 of 158 cases, against 104, but in most roleplays the character still argued ("but it feels like more than nerves") or opened up when brushed off. Every roleplay then needed its own lines for pulling back, in its actor prompt and persona, before its cases passed.
- **Learned:** A shared rule moves every character a little; what pulls a character back is its own words for its own moments.

### ING-009-REV1 · 1.0.0 · unmeasured

- **Tried:** First version, taken from Priya (LAB-001).
- **Because:** Priya needed it, and the next roleplays will need the same thing.
- **Expected:** Priya plays as she did before it was shared.
- **Result:** Unmeasured: shipped before runs carried signals.
- **Learned:** Nothing yet.
