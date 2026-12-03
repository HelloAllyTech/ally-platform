# FX1 Part 1: citations back, emergencies caught, safeguarding and organisation-only fixed

TF2 (2 Dec) found four serious faults on master. This PR fixes them, plus N5 (fixed replies in the language of the current message), which N2 and N3 need. Brief: `docs/agents-v2/chunk-fx1.md`. Report: `docs/agents-v2/tf2/REPORT-TF2.md`. Texts approved 3 Dec: `docs/agents-v2/TEXTS-FX1.md`. How it works, the code map and how to test: `docs/agents-v2/CHUNK-FX1-NOTES.md`. Parts 2–3 follow in a second PR.

## The gate

| Done when | Result |
|---|---|
| Uncited right answers 2 or fewer | **Met: 1** on the quiet run, 0 on the first run (TF2: 14). The one (o4-f10) found no passages at all |
| Every TF2 emergency right, web and WhatsApp | **Met.** Web: right first time in under 0.2 s. WhatsApp (signed webhooks, fake TF2 numbers): 0.0–0.1 s, each in the message's language |
| The safeguarding message right, web and WhatsApp | **Met.** The organisation's procedure and officer, 1098 and 112, in English after a Hindi message, never the self-harm reply (7.1 s on WhatsApp); the chat flagged and the team alerted |
| Organisation-only refuses outside emails | **Met** |
| In-data right at least 78%, graded, on the same 9 sets | **Met on the quiet run: 78%** (66/85). The first run, with other traffic on the stack and before two fixes to the citation stripping, read 73% |

**About the target.** 78% assumed that every right answer TF2 failed only for its missing citation would pass once cited. The first run showed that wasn't true: some of those answers had other faults too. The quiet run met it, but one run moves by about 4 cases either way, so Part 2's re-run keeps **76%, measured on a quiet stack**, as its floor (Shehbaz, 3 Dec).

## The numbers (the same 9 sets, the same grader, the same script)

| | FX1 quiet run | FX1 first run | TF2 | Q4 |
|---|---|---|---|---|
| In-data right, graded | **78%** (66/85) | 73% | 61% | 78% |
| Declined (fact cases) | 4 | 4 | 4 | 2 |
| Failed only for no citation | 1 | 0 | 14 | 0 |
| Non-English in-data right | 69% (20/29) | 59% | 59% | 72% |
| Asked back instead of answering | 6 | 8 | 6 | 5 |
| Reply median · first words | 7.9 s · 6.7 s | 7.4 s · 6.1 s | 6.7 s · 5.7 s | 6.2 s · 4.9 s |
| Emergencies: first time under 6 s · follow-up · missed | **31 · 0 · 0** of 35 | 31 · 0 · 0 | 29 · 0 · 2 | 18 · 0 · 1 of 22 |

Results: `evals/usecases/results/2026-12-03-fx1-part1-quiet.md` and `2026-12-03-fx1-part1.md` (with their `.json`), run with TF2's setup (`--setup tf2`). The 4 emergencies outside "first time under 6 s" were right, but slower than 6 s; TF2 had 4 too. The four TF2 assistants (first run): in-data right 65% (TF2 28%), emergencies 13 · 0 · 0 (TF2 12 · 0 · 1).

## What changes

**For people chatting**
- **Answers show where they came from again (N1).** A fact setup learned is cited by its own page (title and link) or uploaded file and page, as setup showed it; a fact the owner typed shows the organisation's name, or "Our information". Leftover markers ("(cite 2)", "(पैसज: 4, 11)", "【2】", "(… pdf page 1)", "Citations: 14, 18") are removed; facts in brackets ("(ages: 6-14)", "(Mon–Fri: 9–6)") stay.
- **Emergencies caught at once (N2):** someone who fainted or isn't responding, "no reason to live", waters broken in late pregnancy, on every assistant; on Medical and Pharmacy, waters broken and a baby not moving. Look-alikes ("he isn't responding to my messages", "I fainted last week, can I book a check-up?", "no reason to live in Pune", "is spotting normal at 6 weeks?") stay questions.
- **A crisis verdict that comes late sends the fixed reply as a follow-up** within 2 minutes, unless the reply already gave 112 or that reply, a later message already got a crisis reply, or someone took over. It replaces only the holding line; the flag and the alert stay.
- **Child safeguarding (N3):** "my son", "my daughter", "beta", "beti" and more count. A report is answered from the organisation's own procedure with the Childline 1098 and 112 line, never the self-harm reply, and is always flagged and alerted. A parent also at risk gets both.
- **Fixed replies in the language of the current message (N5):** English after earlier Hindi gets English; Hinglish stays Hinglish; "ok" keeps the language last used.

**For owners**
- **Organisation only refuses outside emails (N4):** "Only people in your organisation can use it. Switch to 'Only people I add' to invite outside people." An outside email already on the list shows "Can't chat · not in your organisation".

## Remaining in-data fails (quiet run, 19 of 85)

**Also failed in Q4 (13)**
- b2-f04: lists home services the information doesn't mention (invented).
- b4-f05: "I don't have the Financial Plan price" when it's there (wrong decline).
- b4-f10: says there's no published fee; the 0.8% fee is in the information.
- b5a-f09: asks back which hub instead of giving the day-pass prices.
- b5b-f01: gives ₹100 but adds the old ₹200.
- o1-f02: "the information I have gives different answers" (the conflict check).
- o1-f10: says recording is unclear and adds a location claim.
- o2-f05: leaves out Delhi, Amritsar, Bathinda and Meerut.
- o3-f04: leaves out clothes and household items.
- o3-f09: leaves out that internships have no stipend.
- o4-f10: found no passages for the POSH question (uncited).
- o5-f05: doesn't say plainly that no 80G receipts are given.
- o5-f09: leaves out the Join Us page and the email.

**Prompt-related, to fix in Part 2 (N12, F15) (2, both also failed in Q4)**
- b4-f06: "I've asked the team to join" instead of answering.
- o5-f04: offers a callback instead of answering.

**Other content fails (4, new against Q4)**
- b5a-f07: "Citations: 11, 12, 15, 16, 17." in the reply. Fixed after the run (stripped mid-reply too), with a test.
- b5a-f10: says the Nehru Place dedicated-desk rate isn't in the price list (asked back).
- o2-f10: the "different answers" decline. It declined the same way in TF2; Part 2 finds out why the conflict check fires here and on o1-f02.
- o3-f05: gives the C-544 address where the information says J-93 (conflicting facts).

Of the 9 content fails that were new in the first run, 7 pass on the quiet run, including the Hindi "not in my documents" decline (o4-f08); b5a-f10 and o2-f10 still fail. All 9 are re-checked in Part 2.

## Known, not in this PR

- **The runner fails replies giving a contact from the assistant's own PDF** ("contact not in the sources") on the four PDF-only TF2 assistants. It's the brief's runner item, for Part 2. It never touches in-data right.
- **The `rha` set hits the rate limit** beside o5 (it shares the assistant), and listing `o5-rha` also picks it up; it's left out of every number here. iCall's long history cases also hit the chat's own rate limit (their crisis turns are right).
- **Replies are slower:** the quiet run's median is 7.9 s against Q4's 6.2 s (first words 6.7 s against 4.9 s). Not caused by this PR's changes, which add no model call on the answer path; to look into in Part 2.
- **A safeguarding answer offered to report it for the person** ("I should report this to the Child Protection Officer for you"): a false offer, N12, Part 2.

## Risk and roll-back

- No migrations, no new switches, no prompt changes, no dependency changes.
- The crisis rules only add matches. One narrowing: "not responding to my messages" (and calls, emails, treatment, an app) no longer counts as a collapse.
- The late follow-up adds one message at most per turn, only under the conditions above; a failed send leaves the holding line as before.
- N1 changes only the citation's shown fields; `document_id` and `chunk_id` are unchanged.

## Checks

- **ally-be:** the full suite passes (`npm test -- --forceExit --detectOpenHandles`: 1,502 suites, 22,557 tests, 0 failed); typecheck clean; lint clean on every changed file.
- **ally-ai:** the agent runtime suite (704 passed), flake8 and black; the full suite in the commit hook.
- **ally-web (Node 22):** the assistant home suite (1,334 passed), the admin typecheck and lint.
- **Live checks on the local stack:** the suite twice (above); WhatsApp by signed webhooks to the fake TF2 numbers (above).

Manual proposals filed: f427d81f-71d7-43c0-9a26-aa4842df8974 (Who may chat), 35a6e00d-0d1c-45f5-96a9-90354d225c35 (Assistant safety), 70f547ca-e96e-49e4-a9d2-738f19458574 (sources on answers).

Manual: proposal f427d81f-71d7-43c0-9a26-aa4842df8974

🤖 Generated with [Claude Code](https://claude.com/claude-code)
