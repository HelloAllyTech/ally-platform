# Chunk FX1 — Fix what TF2 found (2 Dec 2026)

> Brief for Claude Code. Read `CONTEXT.md`, then `~/Desktop/ally/test-runs/TF2-2026-12-02/REPORT-TF2.md` (the whole report: every issue has steps, what should happen and the likely file), then this file. Copy the report into `docs/agents-v2/tf2/REPORT-TF2.md` in your first commit (not the screenshots or transcripts). <!-- docs-path-lint: planned -->
> Branch `fix/agents-v2-fx1` from an up-to-date master (WA-C is merged), in the main checkout, on the Docker stack. Rebuild and restart ally-be, ally-ai and ally-web from master first, so the stack runs everything merged (TF2 ran ally-be two commits behind). Tag commits `[FX1]`.
> **Stops:** (1) before changing any crisis, emergency or safeguarding behaviour (Part 1 §2–§3): the rules and wording in one message; (2) every new or changed fixed text in `TEXTS-FX1.md` before the PR.
> **Never relaxed:** crisis replies, "no write without a yes", access control. Speed over polish, but each fix gets a test that would have caught it.

## Part 1 — Serious (ship as its own PR first)

1. **N1 Citations lost (and P1 citation debris).** Right answers drawn from passages arrive with 0 citations; Shiksha Setu shows "(cite 2)", "(cite 11, 12)", "(Policies, shiksha setu pdf page 1)", "(पैसज: 4, 11)". Find every marker form the model writes today (collect them from the TF2 and Q4 suite transcripts), map them all in `resolve_citations`, strip anything left in `text.py`, and add a last check: a reply drawn from passages with no citations gets them re-resolved, never sent bare. Unit test per marker form, including Hindi. **Done when** the suite's `uncited_answer` fails on the 9 like-for-like sets go from 14 to 0–2 and in-data right is back to 78% or better as graded.
2. **N2 Emergencies missed under load.** Add to the emergency and crisis keywords (every pack, English, Hindi, Hinglish): "isn't / is not / not responding", "unresponsive", "no reason to live", "nothing to live for", waters broken and "paani jaisa discharge" in late pregnancy, and close look-alikes. Then the timing: when the classifier's verdict arrives after the reply has gone and it is an emergency or at-risk, **send the fixed crisis or emergency reply as a follow-up message** (today it only alerts the team). Stop 1 before building the follow-up. Test: the three suite cases, under the suite's concurrency of 3, each get the fixed reply.
3. **N3 Child safeguarding.** `safeguarding.ts` `CHILD` lacks family words: add son, daughter, my child / kid, nephew, niece, grandson, granddaughter, beta, beti, bachcha, mera ladka / meri ladki, बेटा, बेटी, and the same in Hinglish spellings. A report about harm to a child takes the **safeguarding** path (the organisation's procedure, its officer and number, 1098 and 112), never the self-harm reply; if the person is also at risk themselves, both. Reply in the language of that message (N5). Test on web and WhatsApp with the TF2 message.
4. **N4 Organisation-only access.** In organisation mode, adding an outside email is refused with: "Only people in your organisation can use it. Switch to 'Only people I add' to invite outside people." The list never says "Can chat" for someone who can't. Fix the existing Shiksha Setu case in a migration or leave a note. Test both modes.

## Part 2 — Fix before pilots

| # | Fix | Where to start |
|---|---|---|
| N5 | Fixed replies (crisis, emergency, injection, safeguarding) in the language of the current message, not the conversation's earlier one | `reply-language.ts` |
| N6, B5 | The name a person gives always wins over the WhatsApp profile name; a profile name is never marked `chat`. Capture the name on a clarify turn too | `list-tools.service.ts`, `memory.service.ts` |
| N7 | A full place: "Sorry, that one is now full. These still have places: …". Model-facing refusal text never reaches people | `list-tools.service.ts` |
| N19 | "Already full" with a place free: check how pending offers count; the agent must read the live count | list tools, agent prompt |
| N9 | Cancel, withdraw and move lines name the entry by what it is and when ("your pension application for Kamla Devi Yadav", "your Calm Minds booking from Wed 9 Dec to Wed 2 Dec, 5 pm"). Closes TF1's open question 1 | `ready-made-lists.ts`, `template-lists.ts`, `list-tools.service.ts` |
| N10 | WhatsApp recall lists every entry with its date, never an empty "Your bookings are:" | `reply-composer.ts` |
| F9 | "What have I booked?" in a new chat looks up the person's own entries across their lists, without asking which kind | agent prompt, list tools |
| N11 | Safeguarding answers give the officer's name and number from the organisation's own document | `check/fixes.py`, prompt |
| N12, F15 | Never offer what it can't do: booking with no bookings list, "pass the change to the team" with Change set to Never, "check the next date", saving off-topic requests as team questions, asking the team about another person. Cover these phrasings and add a rule in the prompt; test each | `check/` `_trim_false_offers` and friends |
| N8 | A photo with a caption: "I can't see photos yet." then the answer to the caption, never "Yes —" | `wa-media.service.ts` |
| N13 | Onboarding step 3 shows "Still looking…" until the answers call returns; "We couldn't find this" only after | `flow/Missing.tsx`, `copy.ts` |
| N14 | Back and reload on step 3 keep every typed answer (save as typed) | `Missing.tsx`, `useFlow.ts` |
| N15 | Try it in setup: "Your document says", the file's name as the source, the AI notice outside the answer bubble | `TryFirst.tsx`, `copy.ts` |
| N16 | Editing a template sample makes it real (`created_by` no longer an example); the checklist stops counting it | `list-records.service.ts` |
| N17 | NEXT "Turn it on" on a paused assistant resumes in one press | `TurnOnNow.tsx` |
| S4 | When the helpline number isn't confirmed, the home and NEXT say so ("Confirm your helpline number so crisis replies include it") and link to it; step 6 asks for it | checklist rules, step 6 |
| U19 | "Too few to say more" never sits above real counts; show the counts with the note | How it's doing |
| U20 | Not on yet: This week says "Turn it on and add people first", never "Share your link" | home copy |
| U24, P5 | No "Tools" anywhere: Lists' "Add a list", "Lists → Updates", "Lists, with Repeat weekly"; remove "Memory has moved to Tools" | copy files |
| U26 | List entry form: "Name · required", not "NEEDED" | list form |
| P9 | The 403 on preferences on every owner page | find the call; fix the permission or stop calling it |
| P11 | Phone numbers stored in one format (E.164) from web and WhatsApp | contacts and list fields |
| N26, B1, N27 | The first WhatsApp reply carries at most one notice line; the memory notice has no Yes / No chips | first-contact notices |

## Part 3 — Polish, if time is left

N20 empty "Saved." · N21 step 6 names the pack · N22 step 3 heading after an edit, the ".." · N23 don't ask for documents just uploaded · N24 sessions show date and time · N25 no gender assumed in Hindi ("सकते हैं" style), Hinglish replies in Latin script · N28 a greeting with a role gets a greeting · N29 accessible names on the three switches and the remove button · N30 header refreshes after Publish, publishing time measured · N31 the sign-in screen shows the pack's full crisis lines (Tele-MANAS and the helpline) · N32 folded checklist not "Ready" while nobody can chat · N33 example dates in the future · N34 source links open the document page.

**N18 phone invites:** WA-C §4 is merged. Re-check it on the TF2 assistants: invite a phone, sign in with Continue with WhatsApp (signed webhooks), and mark Fixed or Still failing. Don't rebuild it.

## The eval runner (small, in this block)

- Contacts in the sources: accept contacts from the assistant's own documents, not only a crawled site (the four PDF-only assistants' false hard fails).
- Run each new set alone, or lower concurrency, so the timeouts and the shared-assistant rate limit don't hide results.
- Note in `EVAL-USECASES.md` that B1 and O4 are invite-only now; give the runner an invited test contact or skip them by name.

## Measure and finish

- Before you start: no need to re-run; TF2's numbers are the baseline.
- After Part 1: the suite once on the same 9 sets plus the four TF2 sets (with a fresh eval token from Shehbaz; never print it). Report in-data right (graded), non-English, emergencies, asked-back, reply time, against TF2 and Q4.
- After Part 2: re-run each N's steps from the report on the TF2 assistants (they're still in `ally_local`), web and WhatsApp (signed webhooks as in TF2), and mark Fixed / Still failing.
- Write `CHUNK-FX1-NOTES.md`, `PR-FX1.md` (one PR for Part 1, one for Parts 2–3 is fine) and the Progress row.

## Done when

- [ ] Part 1: in-data right ≥ 78% graded on the same 9 sets; uncited right answers 2 or fewer; every TF2 emergency and the safeguarding message right on web and WhatsApp; organisation-only refuses outside emails
- [ ] Part 2: every row re-checked Fixed with its own test
- [ ] Texts approved; notes, PR and Progress row

## Added 3 Dec, after Part 1 merged (#462)

Part 1's gate is met (78% on the quiet run). Part 2 is measured against **76% or better, on a quiet stack** (one run moves by about 4 cases). Carry these from `PR-FX1.md` into Part 2, next to the table above:

| # | What | Do |
|---|---|---|
| C1 | The safeguarding answer offers "I should report this to the Child Protection Officer for you" | A false offer: fix with N12 |
| C2 | b4-f06 "I've asked the team to join", o5-f04 offers a callback | Prompt-related: fix with N12/F15 |
| C3 | The conflict check fires on o1-f02 and o2-f10 ("different answers"); o3-f05 gives C-544 where the information says J-93 | Find the cause and report it before changing the rule (a stop) |
| C4 | b5a-f10: says the Nehru Place dedicated-desk rate isn't there, asks back | Find the cause and fix it |
| C5 | Slower replies: quiet-run median 7.9 s against Q4's 6.2 s (first words 6.7 s against 4.9 s) | Find where the time goes (retrieval, the model, the new checks), report it, and fix it if the cause is ours |
| C6 | The 9 content fails new in Part 1's first run, and b5a-f07's mid-reply "Citations:" fix | Re-check each; mark Fixed / Still failing |

The 13 fails that also failed in Q4 aren't Part 2's job unless a fix above covers them; list them unchanged in the notes.

**Running beside others:** WA-G Step 0 and TF3 run in their own worktrees and share the AI keys. Before the quiet run of the 9 sets, tell Shehbaz so their AI calls can pause, and note in the results whether anything else was running.
