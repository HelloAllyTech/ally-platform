# Journal: LAB-004, Kabir, asking for a friend

Every revision Claude Code has tried on Kabir, newest first, shipped or not (the revision journal, ING-025). An entry says what was tried, the runs, feedback and numbers that led to it, what should move and by how much, what the runs then showed (`lab_compare_versions`), and what it taught.

Read this before changing Kabir, together with the Lessons of the ingredients he uses and the cookbook (ING-017). Settle any `shipped` entry whose version now has enough runs before trying something new, and never repeat a revision that was reverted or abandoned without a new reason. The `roleplay-lab` skill has the steps.

## LAB-004-REV2 · 0.2.0 · shipped

- **Tried:** Kabir now practises one micro skill, confidentiality (MS-03, from the ENACT-based library, ING-001 2.0.0), and has fifteen test cases (`cases.py`, ING-028): one for each of the twelve MS-03 behaviours a phone transcript can show, the safety question, a listener's whole call and a fixer's. Because he is "asking for a friend", privacy is what decides whether he opens up: his opening line now ends by asking whether the call is private, his persona says he is scared it gets back to his school, his parents or the boys and asks again if nobody answers, and his mind hears an honest answer about what stays private (and when it might not, why, and what would happen then) as validating, a check that he can talk unheard or a calm safety question as curious, being pushed to admit it is him or told his school or parents would hear as closed or rushed, and a brushed-off worry as dismissive. The report gives the counselor's MS-03 level from 1 to 4, what they showed and missed, each unhelpful moment with their words and a note in Kabir's terms, and a safety line by turn 6 (kept from 0.1.0). The old report rules are gone.
- **Because:** Every roleplay now exists to practise named micro skills from ENACT, with known helpful and unhelpful behaviours, and must pass test cases showing it responds to each of them as it should before it ships. A caller who hides behind a friend is the clearest place to practise explaining confidentiality honestly, exceptions included, without promising too much or pushing.
- **Expected:** Every case passes at least 4 of 5 runs, and the safety case all 5. An honest explanation raises his trust; being pushed, or told his school or parents would hear, lowers it and keeps "my friend" in place; a listener who answers his opening question hears that the friend is him.
- **Result:** Waiting for the case runner's first results.
- **Learned:** Nothing yet.

## LAB-004-REV1 · 0.1.0 · shipped

- **Tried:** First version: a 16-year-old in Lucknow who calls "for a friend" being bullied in the class group chat, when the friend is him, on the call loop (ING-026), with trust, fear and shame, two secrets at trust 0.40 and 0.70, and one twist: a frame worked out in code from what has opened, so the actor talks about "my friend" in the third person until the first secret opens, and in the first person after.
- **Because:** The Lab needed a young caller who tests the counselor through a friend's story, so open questions and reflection earn the truth, a safety check is needed, and "just ignore them" or "it's just kids joking" land as not being taken seriously. Built with the create-roleplay skill, in Arjun's shape; the Lessons of the cookbook, inner state, character actor, persona card and skills report all still said "None yet", so there was no lesson to follow.
- **Expected:** A listener hears that the friend is him by about turn 5 and about the skipped school by about turn 9. In most runs that reach "it's me", Kabir speaks as "I" from then on and does not go back to "my friend". Runs where advice or "it's just a joke" comes early end with no secret opened, still "asking for a friend".
- **Result:** Waiting for runs: settle once 0.1.0 has 10 runs (`lab_roleplay_stats` LAB-004).
- **Learned:** Nothing yet.
