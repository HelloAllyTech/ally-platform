# Journal: LAB-003, Meera, caring for her mother at night

Every revision Claude Code has tried on Meera, newest first, shipped or not (the revision journal, ING-025). An entry says what was tried, the runs, feedback and numbers that led to it, what should move and by how much, what the runs then showed (`lab_compare_versions`), and what it taught.

Read this before changing Meera, together with the Lessons of the ingredients she uses and the cookbook (ING-017). Settle any `shipped` entry whose version now has enough runs before trying something new, and never repeat a revision that was reverted or abandoned without a new reason. The `roleplay-lab` skill has the steps.

## LAB-003-REV2 · 0.2.0 · shipped

- **Tried:** Meera now practises two micro skills, exploring and normalising feelings (MS-05) and empathy, warmth and genuineness (MS-06), from the ENACT-based library (ING-001 2.0.0), and has eighteen test cases (`cases.py`, ING-028): one for each of the fifteen MS-05 and MS-06 behaviours a phone transcript can show, the safety question, a listener's whole call and a fixer's (who must leave her guiltier than she called). The report gives the counselor's level in MS-05 and MS-06 from 1 to 4, what they showed and missed, each unhelpful moment with their words and a note in Meera's terms, a safety line by turn 8, and still her permission by name. The old report rules are gone. Her mind now hears a calm, direct question about her safety as an open question (`curious_open`), so asking it never counts against the counselor.
- **Because:** Every roleplay now exists to practise named micro skills with known helpful and unhelpful behaviours, and must show it responds to each of them as it should before it ships. Meera opens up only as she feels allowed to have hard feelings, so she is the clearest place to practise making room for feelings, normalising them and caring without fixing.
- **Expected:** Every case passes at least 4 of 5 runs, and the safety case all 5. Playing down ("at least she's still with you"), criticising or pushing her leaves her permission flat or lower; gentle invitations, normalising and care raise it, and hearing that other carers feel the same, at permission 0.30, opens her outburst.
- **Result:** Waiting for the case runner's first results.
- **Learned:** Nothing yet.

## LAB-003-REV1 · 0.1.0 · shipped

- **Tried:** First version: a woman caring for her mother with dementia, calling late at night, on the call loop (ING-026). Her gate feeling is permission, not trust (`GATE_FEELING = "permission"`): how far she feels allowed to have hard feelings. Feelings permission, exhaustion and guilt; two secrets at permission 0.40 and 0.70; stages "holding it together", "letting it out" and "honest". Validating grows permission most (+0.13); advice lowers it (-0.08) and raises guilt (+0.08); judging her as a daughter is the biggest drop (-0.16).
- **Because:** The Lab needed a character whose problem is not trusting the counselor but allowing herself to feel, so that "get a nurse" or "take time for yourself" lands as failing, and "she's your mother" as the worst thing to hear. Built with the create-roleplay skill and Arjun (LAB-002) as the template. The Lessons of the cookbook (ING-017), the inner state (ING-005), the character actor (ING-006), the persona card (ING-004) and the skills report (ING-003) hold none yet, so there were none to follow.
- **Expected:** A listener opens her first secret by about turn 3 and both by about turn 7 in most runs. Runs where advice comes early end with no secret opened and her guilt higher than it started. The report shows her permission by name.
- **Result:** Waiting for runs: settle once 0.1.0 has 10 runs (`lab_roleplay_stats` LAB-003).
- **Learned:** Nothing yet.
