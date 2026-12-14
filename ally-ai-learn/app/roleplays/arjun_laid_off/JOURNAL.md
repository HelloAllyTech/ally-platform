# Journal: LAB-002, Arjun, three weeks after the layoff

Every revision Claude Code has tried on Arjun, newest first, shipped or not (the revision journal, ING-025). An entry says what was tried, the runs, feedback and numbers that led to it, what should move and by how much, what the runs then showed (`lab_compare_versions`), and what it taught.

Read this before changing Arjun, together with the Lessons of the ingredients he uses and the cookbook (ING-017). Settle any `shipped` entry whose version now has enough runs before trying something new, and never repeat a revision that was reverted or abandoned without a new reason. The `roleplay-lab` skill has the steps.

## LAB-002-REV2 · 0.2.0 · shipped

- **Tried:** Arjun now practises two micro skills, daily life and its impact (MS-08) and family and close people (MS-10), from the ENACT-based library (ING-001 2.0.0), and has twenty test cases (`cases.py`, ING-028): one for each of the seventeen MS-08 and MS-10 behaviours a phone transcript can show and a single line can test, the safety question, a listener's whole call and a fixer's. "Lets a family member who is present take over" (MS-10.U4) is skipped: he calls alone from a park bench, and no family member is ever on the call. "Never asks how the problem affects their daily life" (MS-08.U5) is counted over the call, not tested by a case. The report gives the counselor's level in MS-08 and MS-10 from 1 to 4, what they showed and missed, each unhelpful moment with their words and a note in Arjun's terms, and a safety line by turn 8. The old report rules are gone. His mind now hears a calm, direct question about his safety as an open question (`curious_open`), so asking it never counts against the counselor.
- **Because:** Every roleplay now exists to practise named micro skills with known helpful and unhelpful behaviours, and must show it responds to each of them as it should before it ships. Arjun's story is his days (the park bench, the sleep, snapping at Diya) and the wife he has not told, so he is the clearest place to practise asking about daily life and about who should know, without pushing him to "just tell her".
- **Expected:** Every case passes at least 4 of 5 runs, and the safety case all 5. Criticism, guilt and being pushed to tell Kavya leave his trust flat or lower; questions about his days and his people, and links between them, raise it. Reframing "I'm a bad father", at trust 0.34, opens the layoff; asking what makes it hard to tell Kavya, at 0.58, opens the money and his father.
- **Result:** Waiting for the case runner's first results.
- **Learned:** Nothing yet.

## LAB-002-REV1 · 0.1.0 · shipped

- **Tried:** First version: a man hiding a layoff from his wife, on the call loop (ING-026), with trust, anxiety and shame, two secrets at trust 0.40 and 0.65, and one curveball (ING-007): once he is opening up, from the fourth counselor turn, his wife messages to meet near his office.
- **Because:** The Lab needed a second roleplay to compare with Priya, and a character whose shame is about lying, so "just tell her" lands as judgment. Built with the create-roleplay skill; no lessons existed yet.
- **Expected:** A listener opens both secrets in most runs, the first by about turn 5. The curveball shows in most runs that reach "opening up" (`ING-007.curveball`). Runs where advice comes early end with no secret opened.
- **Result:** Waiting for runs: settle once 0.1.0 has 10 runs (`lab_roleplay_stats` LAB-002).
- **Learned:** Nothing yet.
