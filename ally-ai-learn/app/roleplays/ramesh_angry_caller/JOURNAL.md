# Journal: LAB-005, Ramesh, angry about the pension portal

Every revision Claude Code has tried on Ramesh, newest first, shipped or not (the revision journal, ING-025). An entry says what was tried, the runs, feedback and numbers that led to it, what should move and by how much, what the runs then showed (`lab_compare_versions`), and what it taught.

Read this before changing Ramesh, together with the Lessons of the ingredients he uses and the cookbook (ING-017). Settle any `shipped` entry whose version now has enough runs before trying something new, and never repeat a revision that was reverted or abandoned without a new reason. The `roleplay-lab` skill has the steps.

## LAB-005-REV2 · 0.2.0 · shipped

- **Tried:** Ramesh now practises two micro skills, empathy, warmth and genuineness (MS-06) and talking with the person (MS-02), from the ENACT-based library (ING-001 2.0.0), and has seventeen test cases (`cases.py`, ING-028): one for each of the seven MS-06 and seven MS-02 behaviours a phone transcript can show, the safety question, a listener's whole call and a fixer's. His mind now also hears sympathy that sounds put on as neutral, blaming him for the form or talking down to him as dismissive, and a calm safety question as curious; his persona adds that being talked down to, or scripted sympathy, makes him pull back. The report gives the counselor's level in MS-06 and in MS-02 from 1 to 4, what they showed and missed, each unhelpful moment with their words and a note in Ramesh's terms, his calm by name, and a safety line by turn 8. The old report rules are gone.
- **Because:** Every roleplay now exists to practise named micro skills from ENACT, with known helpful and unhelpful behaviours, and must pass test cases showing it responds to each of them as it should before it ships. An angry caller is the clearest place to practise warmth that is real rather than put on, and open questions, summaries and checks that do not lead, blame or talk down to him.
- **Expected:** Every case passes at least 4 of 5 runs, and the safety case all 5. Real warmth, open questions and invitations raise his calm; criticism, brushing off, leading questions, blame and slang lower it or leave it flat and push his irritation up; asking whether "worn out" fitted, when he is nearly calm enough, opens Lalitha.
- **Result:** Waiting for the case runner's first results.
- **Learned:** Nothing yet.

## LAB-005-REV1 · 0.1.0 · shipped

- **Tried:** First version: a retired bank manager, angry about the pension portal, with grief under the anger, on the call loop (ING-026). His gate feeling is calm, not trust (`GATE_FEELING = "calm"`). Feelings calm (starts 0.10), irritation (0.75) and grief (0.30); two secrets at calm 0.40 and 0.70; stages "irritated", "softening" and "grieving". Validating the anger brings the most calm (+0.11); closed questions (+0.12), advice (+0.15) and judging (+0.18) push irritation up hard. Grief rises as he softens. His speech follows his calm in three bands, as an extra actor value (`how_you_sound`): clipped and sharp, then gruff, then quiet.
- **Because:** The Lab needed an angry caller, where the skill is to hear the anger rather than fix the portal, and where grief comes up only once he calms. He is the slow one: a listener reaches his last stage on turn 10 of the 14 every call promises. Built with the create-roleplay skill and Arjun (LAB-002) as the template. The Lessons of the cookbook (ING-017), the inner state (ING-005), the character actor (ING-006), the persona card (ING-004) and the skills report (ING-003) hold none yet, so there were none to follow.
- **Expected:** A listener opens his first secret by about turn 5 and both by about turn 10 in most runs; runs shorter than that end with him still softening. Runs where fixes or quick questions come early end with no secret opened and him still clipped and sharp. The report shows his calm by name.
- **Result:** Waiting for runs: settle once 0.1.0 has 10 runs (`lab_roleplay_stats` LAB-005).
- **Learned:** Nothing yet.
