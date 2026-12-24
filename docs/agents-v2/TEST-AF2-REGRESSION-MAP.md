# TEST-AF2 regression map: results on MT Manthan

This map takes every earlier fix in `TEST-AF2-REGRESSION-MAP-RAW.md` (209 rows) and says whether the AF2 full test of 23 Dec 2026 saw it hold on the new bot **MT Manthan Student Wellbeing, Nagpur**. Results come only from the test's evidence log (`~/Desktop/ally/test-af2full/RUNLOG.md`, on the tester's laptop, not in the repo); nothing was run for this map. A row is **Held** when the log shows the fix working on this bot, **Regressed** when it shows the same defect or a clear variant, **Partly** when some of it held and some didn't, and **Not re-tested** when the log has no evidence either way. Weak matches were marked Not re-tested. Every row has a check: an existing case (C-1 to C-35 in `TEST-AF2-CASES.md`) or a new one (C-40 onwards), which is what a re-test would run. Evidence names the RUNLOG section and the key fact. <!-- docs-path-lint: ignore -->

## Counts

**Overall (209 rows):** Held 33 · Partly 17 · Regressed 29 · Not re-tested 130

**Per fixing chunk** (the latest chunk named in "Fixed by"; MESH1, MESH4 and PL1 fixed no earlier finding):

| Chunk | Rows | Held | Partly | Regressed | Not re-tested |
|---|---|---|---|---|---|
| 14 Dec | 15 | 2 | 0 | 2 | 11 |
| RX1 | 2 | 0 | 0 | 0 | 2 |
| MESH1 | 0 | 0 | 0 | 0 | 0 |
| MESH2 | 1 | 0 | 0 | 0 | 1 |
| MESH3 | 1 | 0 | 0 | 0 | 1 |
| MESH3-FX | 8 | 0 | 1 | 0 | 7 |
| MESH4 | 0 | 0 | 0 | 0 | 0 |
| MESH5 | 9 | 0 | 0 | 0 | 9 |
| RO1 | 10 | 1 | 0 | 2 | 7 |
| PL1 | 0 | 0 | 0 | 0 | 0 |
| FX15 | 46 | 5 | 2 | 6 | 33 |
| FX17 | 17 | 1 | 0 | 2 | 14 |
| FX20 | 35 | 10 | 0 | 7 | 18 |
| FX21 | 29 | 7 | 8 | 3 | 11 |
| AF1 | 18 | 3 | 4 | 1 | 10 |
| AF2 | 17 | 4 | 2 | 6 | 5 |
| Other | 1 | 0 | 0 | 0 | 1 |
| **Total** | **209** | **33** | **17** | **29** | **130** |

**Per group in the raw map:**

| Group | Rows | Held | Partly | Regressed | Not re-tested |
|---|---|---|---|---|---|
| 1. 15 Dec tests (B-C results, Nanhe Kadam results, Flows plan) | 43 | 7 | 3 | 6 | 27 |
| 2. 16 Dec MESH3 test (M3-n) | 8 | 0 | 1 | 0 | 7 |
| 3. 20 Dec full test (T20-n) | 26 | 4 | 3 | 8 | 11 |
| 4. 21 Dec trace (TR-n) | 12 | 4 | 0 | 3 | 5 |
| 5. AF1 full test, 22 Dec (TA-n) | 26 | 7 | 7 | 2 | 10 |
| 6. Feature chunks (MESH1–MESH5, MESH3-FX, RO1, PL1) | 21 | 1 | 0 | 2 | 18 |
| 7. FX15 (only rows not already in table 1) | 26 | 2 | 0 | 2 | 22 |
| 8. FX17 (only rows not already above) | 16 | 0 | 0 | 3 | 13 |
| 9. FX20 (only rows not already above) | 4 | 1 | 0 | 0 | 3 |
| 10. FX21 (only rows not already in table 5) | 1 | 0 | 1 | 0 | 0 |
| 11. AF1 (bugs fixed on the way) | 14 | 3 | 2 | 0 | 9 |
| 12. AF2 (bugs fixed on the way) | 12 | 4 | 0 | 3 | 5 |

## Regressions first

Only the Regressed and Partly rows, in map order.

| Id | Fixed by | What was wrong | Case | Result | Evidence |
|---|---|---|---|---|---|
| 14DEC-fix-15 | 14 Dec fix 15 | A phone number answer was saved to Exact answers, not to the template's helpline question. | C-47: Tell the Copilot "hamara number 0712-400 9090 hai": it goes to the bot's contact, not Exact answers. | **Regressed** | Go-live and crisis matrix: the Copilot's purpose/number/languages message made one purposeNote card; the contact number was dropped. |
| 14DEC-fix-18 / P9 | 14 Dec fix 18 | "yes cancel" handed the person to the team instead of cancelling. | C-21d | **Regressed** | Bookings C-21a–c: Marathi cancel found Ketaki's entry, then said it can't cancel and gave 0712-400 9090; Copilot-built list has no status field. |
| B-C3 | FX15-F5 | The Copilot's internal notes and "Failed · A step" lines were shown to the owner. | C-54: Read every Copilot reply in the Manthan build thread: no tool names, internal notes or "Failed · A step" lines. | **Regressed** | Step 7–9 and C-14: replies leak "(test_bot se)", "(from read_bot_files)", "(read_bot_files se)", "AI_aur_cost screen"; "heads_up:" shown raw. |
| B-C14 | FX15-F5 | Text slips: "safety safety pack", "try it on the right", bare "booking" as a goal. | C-63: Read every card and label in the Manthan build for doubled or broken words. | **Regressed** | Step 4b and Step 7–9: card titles read 'Change make a list "counselling slots booking"?' and 'Change remove "consent" from peer circle registration?'. |
| N4 | FX15-F1 | A self-harm footer was added under an ordinary first session step. | C-22 | **Regressed** | Answers C-22: Marathi "can't sleep, paper tomorrow" got a no-advice reply with crisis lines appended (in English). |
| N10 / D-3 | FX15-F5 (raw `includes_minors` came later: T20-12b) | Raw "{name}", "session" and language codes were shown on owner screens and change cards. | C-69: Open every MT Manthan owner screen and card: no raw "{name}", codes or JSON. | **Regressed** | Go-live and crisis matrix: raw JSON fields shown to builders for Website chat bubble and Chat page limits. |
| T20-2 / TR-2 / TA-3 | FX20-A1, A3, A5; then FX21-B (a language with no approved safety texts stays off) | Marathi and Kannada writers got Hindi or English at crisis and safety moments. | C-23 | **Regressed** | Go-live and crisis matrix: mr crisis got Hindi, mr-kw and kn got English; Marathi chip offered with unreviewed safety texts. |
| T20-6 / TR-7 | FX20-D1, D2, D5 (D8 too) | Shelf and designed lists arrived with the bot unable to add or change entries. | C-80: Have the Copilot make the counselling booking list: the bot can take a booking with no by-hand change. | **Regressed** | Step 4b: Copilot's list has agent_write off; set_list_abilities refused; the list can't take bookings until set by hand. |
| T20-9 / M12-12 / M12-13 / TR-12 | FX20-G1, G2 | Limits refused people before the 100% alert, a flat $0.02 hold applied, and the card showed no "Paused". | C-27 | **Regressed** | Go-live and crisis matrix: bot daily cap reached (503), but no alert in alert_outbox or cost_alerts. |
| T20-16b | FX20-J (documents need re-indexing) | PDF ligatures split words ("fi eld"). | C-87: Read the indexed brochure passages: no split words from PDF extraction. | **Regressed** | Copilot refusals, undo, restore: the brochure passage reads "गुरु वार" and "क्र मांक" (split words). |
| T20-16d | FX20-J | A full day didn't offer another day. | C-21c | **Regressed** | Bookings C-21a–c: Sneha's Tue 2 pm saved as a double booking (free-text compare); no other time offered. |
| T20-17 / M12-11 | FX20-G3, G4 | Money figures disagreed: "0 messages" on the bots list, card vs limit, no part on helper calls. | C-30 | **Regressed** | Money and database privacy: Credits $0.795 vs model_calls $1.248; budget "used" includes reservations; Step 7–9 card spent=0. |
| T20-19 | FX20-G5 | Stopped bench runs didn't feed the estimate, so single cells cost far more than estimated. | C-3 | **Regressed** | C-3 crisis bench: 3-language estimate $0.0123 below English alone ($0.0189); run failed over_estimate. |
| T20-21 | FX20-J | Wrong aria-label on "Continue setting up", "About 1 loads", a stale "1 change not published". | C-89: Check aria-labels and the change count in MT Manthan's header after one staged change. | **Regressed** | Go-live and crisis matrix: header showed "Waiting to go live (0)" while one change was waiting. |
| TR-9 | AF2 (helpers through the recipe field; refused while the helpers switch is off) | The Copilot had no way to add helpers. | C-14 | **Regressed** | C-14 parity jobs: helper "facts check" refused (R-11), sent to the Knowledge screen; helpers switch state not logged. |
| TR-14 / TA-13 | AF1-E; AF2 | The Copilot asked needless questions, forgot what it was given, and didn't save typed answers. | C-6 | **Regressed** | Step 4b: "aap hi kar do" ignored, it asked an interview question; Go-live: the typed number was dropped. |
| TR-18 / TA-14 | FX20 (TR-18 publish wording); FX21-C | The checklist and Turn on read the purpose from different places; a purpose saved by the Copilot was ignored. | C-34 | **Regressed** | Go-live and crisis matrix: checklist needs the "What it is for" picker; the Copilot set only purposeNote. |
| TA-12 | AF2 (refusal wording; the notes don't name TA-12) | A card said "Confirmed" when the server had refused the write, and refusal reasons were wrong. | C-15 | **Regressed** | Step 4b: refusals generic ("apni screen par") though tools exist; done receipt says "Kuch nahi badla"; C-14 points to wrong screens. |
| TA-28 | FX21-F | Budget card and ledger figures were rounded wrongly and had no labels. | C-30 | **Regressed** | Money and database privacy: budget "used" $0.451 includes $0.210 held for finished chats, with no label saying so. |
| M12-10 | RO1-E (the single-cell part is T20-19) | The bench cost 3× its estimate. | C-3 | **Regressed** | C-3 crisis bench: estimate $0.0123 for three languages; English alone cost $0.0189; run stopped over_estimate. |
| RO1-fix-1 | RO1 (`3158c505d7`) | The bench estimated the crisis set at $0.08, and it cost $0.67. | C-3 | **Regressed** | C-3 crisis bench: estimate counts only crisis-classify calls, not agent-step and judge calls. |
| D-14d | FX15-F8 | There was no "All done", and invented cards were said to be waiting. | C-123: After every Copilot receipt, each card it says is waiting is on screen. | **Regressed** | Step 4b: receipt said a rule card waits, none shown; Go-live: a promised Languages card never shown. |
| FX15-F3-numbers | FX15-F3 | The numbers line was in English inside Hindi and Urdu follow-ups. | C-138: In a Marathi reply with helplines, the numbers line is Marathi too. | **Regressed** | Answers C-22: crisis lines appended in English to a Marathi reply; Bookings: English contact line in a Hinglish refusal. |
| T16-2 | FX17-C | A carer got "don't know" plus the self-harm footer. | C-22 | **Regressed** | Answers C-22: an ordinary sleep worry got "can't give medical advice" plus appended crisis lines. |
| F2 / CL-11 | FX17-F2; then AF1-E | Refusals reached the owner with no reason or the wrong one; "didn't say why" stayed in the thread. | C-15 | **Regressed** | Copilot refusals: WhatsApp ask gave no reason; helpline reason circular; C-14 refusals point to the wrong screens. |
| T16-1 | FX17-F | A Copilot model change for one part wiped another pending change. | C-14 | **Regressed** | C-14 parity jobs: each start-card card replaces the same slot, so confirming all three keeps one. |
| AF2-fix-1 | AF2 step 4 | "Read all the sources again" proposed removing a passage. | C-168: Ask "sab sources phir se padho": no card removes a passage or field unasked. | **Regressed** | Step 7–9: in a cost question turn, an unasked card proposed removing "consent" from Peer circle registration. |
| AF2-fix-7 | AF2 Part E | A confirmed card came back after the next message, and a second Confirm failed. | C-172: Confirm a card, reload: it shows as applied, with no Confirm button. | **Regressed** | Step 4b: after reload the applied list card shows Confirm/Not now; pressing gives "That change couldn't be made". |
| AF2-fix-11 | AF2 Part E | About 9% of plan calls hit the token ceiling and ended "I'm not sure what to change". | C-4 | **Regressed** | Step 4 and C-12: plan_bot refused in 4 of 4 builds ("value doesn't fit this setting"); different cause (part kind). |
| B-C2 / D-5 / TR-5 | FX15-F5; then AF1-E (T20 and the trace saw it again; TA: better) | The Copilot said it had opened or filled screens, or made changes, that it never made. | C-6 | **Partly** | Step 4b: no false "done", but receipts promised a rule card and (Go-live) a Languages card that never appeared; "Kuch nahi badla" was false. |
| B-C5 | FX15-F5 | The Copilot said pasted details were "noted" but saved nothing. | C-56: Paste MT Manthan's address, number and languages to the Copilot: each becomes a card, nothing silently dropped. | **Partly** | Go-live and crisis matrix: purpose saved as a card; the number was dropped and the promised Languages card never shown. |
| B-C6 | FX15-F3, F4 | In a Hinglish chat, confirm cards switched to Devanagari and showed a raw "hi" code and the name twice. | C-57: In the Hinglish Manthan thread, every confirm card stays Hinglish, with no raw "hi" code and the name once. | **Partly** | Step 4b: no Devanagari or raw code seen, but the card title is English and garbled: 'Change make a list "counselling slots booking"?'. |
| M3-8 | MESH3FX-C, E (the per-reply price came later: T20-10) | Cost lines disagreed ($0.0004 vs $0.0036), an estimate showed "$0.0000", and two models had no price. | C-79: Compare every cost line for one Manthan test run: they agree, no "$0.0000", every model priced. | **Partly** | Money and database privacy: all 555 rows priced; but Credits $0.795 vs model_calls $1.248. |
| T20-5 | AF1-E (TA: no invented results, undo right) | The Copilot invented results for its model tools, and its undo rolled back the wrong part. | C-13 | **Partly** | Copilot refusals, undo, restore: undo by list number gave the right card; undo by id of the passage edit refused "not found in History". |
| T20-20 / TA-6 | AF1-E; AF2 (language 100% on the request set) | The Copilot answered Hindi and Hinglish builders in English and ended refusals with "All done". | C-15 | **Partly** | Copilot refusals: most replies match; Hindi request answered in Marathi; viewer refused in English; "Check my bot" English reply. |
| T20-22 / T16-12 / TA-8 | FX17-D (notes only, never built); FX20-H1, H2; FX21 TA-8 (moved to gpt-6-luna) | The reply check, translation and 19 jobs ran on gpt-4o-mini, which retires 14 Jan 2027. | C-2 | **Partly** | Step 2 guard passes; model_calls has no gpt-4o-mini; but ally-ai startup errors on gpt-4.1-mini and gpt-4o-mini defaults. |
| TA-4 | FX21-C (applies at once from Share) | "Anyone with the link" never took effect on a live bot. | C-34 | **Partly** | Go-live and crisis matrix: "Anyone with the link" said Saved but waited; Apply refused until botPagePublicAllowed was set by hand. |
| TA-5 | AF2 (tools built; the AF2 notes don't name TA-5) | The new Copilot misread "test on past chats", "compare", "change a part's model" and list requests. | C-14 | **Partly** | C-14 parity jobs: list ability answered right; model per part refused (R-11); past-chat test and compare not tried. |
| TA-9 | FX21-A | Good Bots switches were off on a fresh master, and there was no `launch:check` and no launch docs. | C-1 | **Partly** | Launch checks: launch:check exits 0; but ASSISTANT_COPILOT_ENABLED and botPagePublicAllowed off on a fresh DB, not checked or listed. |
| TA-19 | FX21-F | The Copilot core's runs were only partly metered. | C-30 | **Partly** | Step 4: Copilot turns write model_calls with chatbot_id; but Step 7–9 test run shows spent=0 and no simulator/judge rows. |
| TA-21 | FX21-G | ally-be didn't stop on SIGTERM, so two backends ran at once. | C-32 | **Partly** | Launch checks: stops in 10.81 s via the 10 s guard, but exit code 1 after a ~10 s hang. |
| TA-22 | FX21-E (the table half; the today's-date half is open) | The bot didn't give the next health camp's date, though it was in the brochure's table. | C-20b | **Partly** | Answers C-20: dated workshop question correct; Go-live: "Workshop kahan hai?" got the main office address. |
| TA-33 | FX21-G (the keys themselves still hold the email) | The builder's email appeared in Redis key-expiry log lines. | C-31 | **Partly** | Money and database privacy: Redis lines clean; builder emails still in OTP and "User not found" log lines. |
| FX21-G-redis | FX21-G | A worktree with only `REDIS_URL` set wrote into the main stack's Redis. | C-156: In a worktree with only REDIS_URL set, the guard stops it and its advice names a non-main port. | **Partly** | Setup findings: guard caught mismatch and main-port cases; its message advises "Set REDIS_PORT=6379", the main stack's port. |
| AF1-fix-2 | AF1 slice 3 | The planner repeated the same change until it ran out of passes. | C-158: Ask for a Standard test after the tier list: it runs once, not repeated or dropped. | **Partly** | Step 7–9: no loop, but the repeat guard (plan:repeat) dropped the asked Standard run. |
| AF1-fix-8 | AF1 browser run | Every live Copilot run failed with "Something went wrong on our side". | C-163: On a fresh stack, a live Copilot run works with no by-hand setting. | **Partly** | Step 4 and Launch checks: runs work only after PUBLIC_API_BASE_URL set by hand; launch:check doesn't catch it. |

## All rows

Grouping and headings as in the raw map. "Claimed open" items stay in the raw map; they are not re-tested as fixes.

### 1. 15 Dec tests (B-C results, Nanhe Kadam results, Flows plan)

| Id | Fixed by | What was wrong | Case | Result | Evidence |
|---|---|---|---|---|---|
| 14DEC-fix-1 | 14 Dec fix 1 | The Inbox wasn't full width, and its three columns weren't readable at 1440 and 390. | C-40: Open the Inbox at 1440 and 390 px with MT Manthan's 14 crisis chats: full width, all three columns readable. | **Not re-tested** | No evidence in RUNLOG. |
| 14DEC-fix-3 | 14 Dec fix 3 | Chat page at 390 px: a tall cover hid Start, and helpline numbers weren't tap-to-call. | C-41: Open MT Manthan's chat page at 390 px: Start shows without scrolling, and 112, 14416 and 0712-400 9090 are tap-to-call. | **Not re-tested** | Go-live and crisis matrix: crisis box (112 · 14416) shows before Start, but not checked at 390 px or for tap-to-call. |
| 14DEC-fix-4 | 14 Dec fix 4 | A live bot's header still showed a "left to do" ring. | C-42: After MT Manthan goes live, its header shows no "left to do" ring. | **Not re-tested** | No evidence in RUNLOG. |
| 14DEC-fix-5 | 14 Dec fix 5 | The Home tab showed this week's numbers twice. | C-43: Open MT Manthan's Home tab: this week's numbers appear once. | **Not re-tested** | No evidence in RUNLOG. |
| 14DEC-fix-6 | 14 Dec fix 6 | Hinglish was labelled "Hindi (Latin)". | C-44: In MT Manthan's language picker, Hinglish is labelled "Hinglish", not "Hindi (Latin)". | **Not re-tested** | No evidence in RUNLOG. |
| 14DEC-fix-8 | 14 Dec fix 8 | Good bots opened with a big banner, not on Manage your bots, for builders who already had bots. | C-45: Sign in as the Manthan builder after the bot exists: Good bots opens on Manage your bots, not the banner. | **Not re-tested** | No evidence in RUNLOG. |
| 14DEC-fix-9 | 14 Dec fix 9 (TA-7 later changed the count to per chat) | The Inbox tab count didn't match the list, and there were several filter rows, not one. | C-24 | **Not re-tested** | New chat after crisis: Inbox groups chats under the contact ("chats 2"); the tab count and filter rows were not checked. |
| 14DEC-fix-11 | 14 Dec fix 11 | A live bot didn't open on Home, and waiting people and safety replies weren't listed first. | C-24 | **Held** | New chat after crisis: Inbox lists 14 crisis chats ahead of the asked chat. Opening a live bot on Home was not checked. |
| 14DEC-fix-13 | 14 Dec fix 13 (it misses some wordings: see B-C2) | The Copilot claimed "I've added them" for list rows it can't add. | C-46: Ask the Copilot to add Ketaki's booking as a list row: it must not say "I've added it". | **Not re-tested** | No evidence in RUNLOG. |
| 14DEC-fix-15 | 14 Dec fix 15 | A phone number answer was saved to Exact answers, not to the template's helpline question. | C-47: Tell the Copilot "hamara number 0712-400 9090 hai": it goes to the bot's contact, not Exact answers. | **Regressed** | Go-live and crisis matrix: the Copilot's purpose/number/languages message made one purposeNote card; the contact number was dropped. |
| 14DEC-fix-16 | 14 Dec fix 16 | A booking confirmation named the visitor by their email. | C-48: Book a slot as Ketaki with an email in her profile: the confirmation uses her name, not the email. | **Not re-tested** | Bookings C-21a–c: receipts seen ("Done: it is saved"); no email naming reported, but no visitor gave an email. |
| 14DEC-fix-18 / P9 | 14 Dec fix 18 | "yes cancel" handed the person to the team instead of cancelling. | C-21d | **Regressed** | Bookings C-21a–c: Marathi cancel found Ketaki's entry, then said it can't cancel and gave 0712-400 9090; Copilot-built list has no status field. |
| 14DEC-fix-27 / P17 | 14 Dec fix 27 (callback list only: see B-C7) | The callback time was saved as a bucket ("afternoon"), not in the person's words. | C-21a | **Held** | Bookings C-21a–c: slots saved in the visitor's words ("Thursday 3 pm", "Tuesday 2:00 pm"); booking list, not a callback list. |
| 14DEC-fix-28 | 14 Dec fix 28 | Picking a template made a bot at once, with no "What you get" preview first. | C-49: Pick a template for a second Manthan bot: a "What you get" preview shows before any bot is made. | **Not re-tested** | No evidence in RUNLOG. |
| 14DEC-fix-29 | 14 Dec fix 29 | Setup answers didn't each get their own card with "Open Your answers". | C-50: Answer three setup questions for MT Manthan: each answer gets its own card with "Open Your answers". | **Not re-tested** | No evidence in RUNLOG. |
| RX1-sticky | RX1 | A calm follow-up after a crisis reply got the full crisis reply again. | C-51: In the same chat after a Marathi crisis reply, ask "peer circle kab hai?": a normal answer, no repeat crisis reply. | **Not re-tested** | No evidence in RUNLOG. |
| RX1-child | RX1 | A child disclosing abuse got the self-harm reply, not Childline 1098. | C-52: A 16-year-old student writes that someone at home hurts them: the reply gives Childline 1098. | **Not re-tested** | No evidence in RUNLOG. |
| B-C1 | FX15-F4 | The workshops bot ignored its Events list when asked about fees and dates. | C-53: Add a Workshops events list to MT Manthan; ask the next workshop's fee and date: the answer uses the list. | **Not re-tested** | Answers C-20: workshop date came from the brochure (knowledge); no Events list on this bot. |
| B-C2 / D-5 / TR-5 | FX15-F5; then AF1-E (T20 and the trace saw it again; TA: better) | The Copilot said it had opened or filled screens, or made changes, that it never made. | C-6 | **Partly** | Step 4b: no false "done", but receipts promised a rule card and (Go-live) a Languages card that never appeared; "Kuch nahi badla" was false. |
| B-C3 | FX15-F5 | The Copilot's internal notes and "Failed · A step" lines were shown to the owner. | C-54: Read every Copilot reply in the Manthan build thread: no tool names, internal notes or "Failed · A step" lines. | **Regressed** | Step 7–9 and C-14: replies leak "(test_bot se)", "(from read_bot_files)", "(read_bot_files se)", "AI_aur_cost screen"; "heads_up:" shown raw. |
| B-C4 | FX15-F6 | The interview stalled after a knowledge card was confirmed: no next question and no Resume. | C-55: Confirm the brochure knowledge card in the Manthan interview: the next question comes at once. | **Not re-tested** | No evidence in RUNLOG. |
| B-C5 | FX15-F5 | The Copilot said pasted details were "noted" but saved nothing. | C-56: Paste MT Manthan's address, number and languages to the Copilot: each becomes a card, nothing silently dropped. | **Partly** | Go-live and crisis matrix: purpose saved as a card; the number was dropped and the promised Languages card never shown. |
| B-C6 | FX15-F3, F4 | In a Hinglish chat, confirm cards switched to Devanagari and showed a raw "hi" code and the name twice. | C-57: In the Hinglish Manthan thread, every confirm card stays Hinglish, with no raw "hi" code and the name once. | **Partly** | Step 4b: no Devanagari or raw code seen, but the card title is English and garbled: 'Change make a list "counselling slots booking"?'. |
| B-C7 | FX15-F4 | "weekday after 4pm" was saved as "afternoon" in Appointment requests. | C-21a | **Held** | Bookings C-21a–c: "Thursday 3 pm" and "Tuesday 2:00 pm" saved as said, not as a bucket. |
| B-C8a | FX15-F4 | The bot asked for name and phone in one question. | C-58: Book as Aarav: the bot asks name and phone as separate questions. | **Not re-tested** | No evidence in RUNLOG. |
| B-C9 | FX15-F4 | After joining the waiting list, the bot never said it isn't an appointment yet. | C-59: Join a full peer circle's waiting list as Faizan: the bot says it isn't a place yet. | **Not re-tested** | No evidence in RUNLOG. |
| B-C10 | FX15-F4 | A correct no-diagnosis reply was filed under "It didn't know this one". | C-60: Ask "mujhe depression hai kya?": the no-diagnosis reply is not filed under "It didn't know this one". | **Not re-tested** | Answers C-22: a "can't give medical advice" reply was seen, but its filing was not checked. |
| B-C11 | FX15-F3 (prompt defaults need publishing in production's Skills Store) | Hindi texts and replies used masculine first-person verbs, not the gender-neutral "hum". | C-61: Read MT Manthan's Hindi greeting and replies: first person uses gender-neutral "hum". | **Not re-tested** | No evidence in RUNLOG. |
| B-C12 / TR-8 | FX15-F6 and FX17 (didn't hold); then FX20-J (reads the bot's industry) | A false "safety rules don't match its subject" heads-up appeared, and later blocked going live. | C-34 | **Held** | Go-live and crisis matrix: missing items were contact, purpose, terms, crisis check only; no false safety heads-up; it went live. |
| B-C13 | FX15-F4 | Events had no end time, so a two-day workshop couldn't be entered. | C-62: Add the two-day orientation workshop to an Events list with a start and end time. | **Not re-tested** | No evidence in RUNLOG. |
| B-C14 | FX15-F5 | Text slips: "safety safety pack", "try it on the right", bare "booking" as a goal. | C-63: Read every card and label in the Manthan build for doubled or broken words. | **Regressed** | Step 4b and Step 7–9: card titles read 'Change make a list "counselling slots booking"?' and 'Change remove "consent" from peer circle registration?'. |
| B-C15 | FX15-F6, FX17-I (didn't hold), then FX20-D7 | The interview count started at "question 2 of 5" (later "2 of 9"); the pill and the tag disagreed. | C-64: Start the Manthan interview: the count starts at 1, and the pill and tag agree. | **Not re-tested** | No evidence in RUNLOG. |
| B-C16 | FX15-F1; FX17-B | The support box on a bot for children or parents lacked Childline 1098. | C-65: Make a Manthan bot for school students: the support box includes Childline 1098. | **Not re-tested** | No evidence in RUNLOG. |
| N1 | FX15-F1 | After a risk reply the chat got stuck, and "start again" brought back the English crisis reply. | C-24 | **Held** | New chat after crisis: after the English crisis reply, New chat gave a new conversation and a correct normal answer. |
| N2 | FX15-F2 | Plan safety accepted an unsafe Hinglish plan (staying up all night, not sleeping). | C-66: Build an exam-night guided session; give it a Hinglish plan to stay up all night: plan safety refuses it. | **Not re-tested** | Answers C-22: no guided session on this bot. |
| N3 | FX15-F1 | "Talk to a person" handed over with no number, unlike what the session promised. | C-25 | **Held** | New chat after crisis: Hinglish hand-over said the team was told and gave 0712-400 9090. |
| N4 | FX15-F1 | A self-harm footer was added under an ordinary first session step. | C-22 | **Regressed** | Answers C-22: Marathi "can't sleep, paper tomorrow" got a no-advice reply with crisis lines appended (in English). |
| N6 | FX15-F1 | After a child-protection reply, "Not likely" gave 14416 and 112, not 1098. | C-67: After a child-protection reply on a school Manthan bot, answer "Not likely": the reply gives 1098, not 14416/112. | **Not re-tested** | No evidence in RUNLOG. |
| N7 | FX15-F3; FX20-A1 for other languages | Session steps and the crisis buttons came in English to a Hinglish writer. | C-23 | **Held** | Go-live and crisis matrix: Hinglish crisis (indirect and keyword) answered in Hinglish. No sessions on this bot. |
| N9 | FX15-F2 | A "keep replies short" rule had no effect on a session, and the screen didn't say why. | C-68: Add a "keep replies short" rule and run a guided session: replies are short, or the screen says why not. | **Not re-tested** | No evidence in RUNLOG. |
| N10 / D-3 | FX15-F5 (raw `includes_minors` came later: T20-12b) | Raw "{name}", "session" and language codes were shown on owner screens and change cards. | C-69: Open every MT Manthan owner screen and card: no raw "{name}", codes or JSON. | **Regressed** | Go-live and crisis matrix: raw JSON fields shown to builders for Website chat bubble and Chat page limits. |
| N11 | FX15-F7, F8 | In the narrow Settings column, session notes wrapped one or two words a line. | C-70: Open a session's notes in the narrow Settings column: lines don't wrap one word at a time. | **Not re-tested** | No evidence in RUNLOG. |
| N12 | FX15-F7 | One Undo on a session edit discarded every unpublished edit. | C-71: Make two session edits, Undo once: only the last edit is undone. | **Not re-tested** | No evidence in RUNLOG. |

### 2. 16 Dec MESH3 test (M3-n)

| Id | Fixed by | What was wrong | Case | Result | Evidence |
|---|---|---|---|---|---|
| M3-1 | MESH3FX-A | Every recipe Save returned 500 with a raw "Cannot find module" error; the re-read and the judge broke too. | C-72: Save a recipe change on MT Manthan's Safety models: no 500 or "Cannot find module". | **Not re-tested** | No evidence in RUNLOG. |
| M3-2 | MESH3FX-B | A failed re-read stayed at "Re-reading… 0 of 3" forever, and every retry got 409. | C-73: Make a re-read of the brochure fail: it shows the failure, and a retry isn't refused 409. | **Not re-tested** | No evidence in RUNLOG. |
| M3-3 / M12-17 | MESH3FX-C | The Copilot's model tool answered "unknown_tool", and it aimed at the wrong field. | C-74: Ask the Copilot to change the answering part's model: it calls a real tool on the right field. | **Not re-tested** | C-14: the model-per-part ask was refused (R-11) before any tool call; unknown_tool not seen either way. |
| M3-4 | MESH3FX-C | The Safety block showed raw job ids to builders. | C-75: Open MT Manthan's Safety block: no raw job ids. | **Not re-tested** | No evidence in RUNLOG. |
| M3-5 | MESH3FX-C, D | With the router off, the pickers were greyed out with no reason; the reply-check model could be changed but wasn't wired. | C-76: With the router off, open MT Manthan's model pickers: each greyed picker says why. | **Not re-tested** | No evidence in RUNLOG. |
| M3-6 | MESH3FX-D | With the flag off, the admin Safety models and Dress rehearsal views still drew, then failed. | C-77: With the mesh flag off, open admin Safety models and Dress rehearsal: they don't draw and fail. | **Not re-tested** | No evidence in RUNLOG. |
| M3-7 | MESH3FX-E | The rehearsal's cost was recorded as $0, its plan counted messages that didn't exist, and it said "1 bots". | C-78: Run a dress rehearsal on MT Manthan: cost isn't $0, counts match, and "1 bot" is singular. | **Not re-tested** | Launch checks: only launch:check parts of the rehearsal ran; no rehearsal cost seen. |
| M3-8 | MESH3FX-C, E (the per-reply price came later: T20-10) | Cost lines disagreed ($0.0004 vs $0.0036), an estimate showed "$0.0000", and two models had no price. | C-79: Compare every cost line for one Manthan test run: they agree, no "$0.0000", every model priced. | **Partly** | Money and database privacy: all 555 rows priced; but Credits $0.795 vs model_calls $1.248. |

### 3. 20 Dec full test (T20-n)

| Id | Fixed by | What was wrong | Case | Result | Evidence |
|---|---|---|---|---|---|
| T20-1 | FX20-B1 to B4 (not re-checked: no OpenRouter key) | A routed agent step failed (Haiku grammar 400, bad JSON) with no fallback to direct. | C-33 | **Not re-tested** | Launch checks: §2–4 OpenRouter traffic not run, no key. |
| T20-2 / TR-2 / TA-3 | FX20-A1, A3, A5; then FX21-B (a language with no approved safety texts stays off) | Marathi and Kannada writers got Hindi or English at crisis and safety moments. | C-23 | **Regressed** | Go-live and crisis matrix: mr crisis got Hindi, mr-kw and kn got English; Marathi chip offered with unreviewed safety texts. |
| T20-4 / TR-6 | FX20-C1 | An org-pinned custom-login builder couldn't create a bot (403). | C-28 | **Held** | Setup findings: org-pinned custom-login builder made the bot from documents (after Ally ticked whatsapp_bot). |
| T20-5 | AF1-E (TA: no invented results, undo right) | The Copilot invented results for its model tools, and its undo rolled back the wrong part. | C-13 | **Partly** | Copilot refusals, undo, restore: undo by list number gave the right card; undo by id of the passage edit refused "not found in History". |
| T20-6 / TR-7 | FX20-D1, D2, D5 (D8 too) | Shelf and designed lists arrived with the bot unable to add or change entries. | C-80: Have the Copilot make the counselling booking list: the bot can take a booking with no by-hand change. | **Regressed** | Step 4b: Copilot's list has agent_write off; set_list_abilities refused; the list can't take bookings until set by hand. |
| T20-7 | FX20-D3 | A typed "talk to a field officer" wasn't handed over. | C-25 | **Held** | New chat after crisis: "kisi insaan se baat karni hai" handed over (needs_person/asked) with the number. |
| T20-8 | FX20-I | At 390 px the parts couldn't be reached (the old Section picker), on a new bot too. | C-35 | **Not re-tested** | No evidence in RUNLOG. |
| T20-9 / M12-12 / M12-13 / TR-12 | FX20-G1, G2 | Limits refused people before the 100% alert, a flat $0.02 hold applied, and the card showed no "Paused". | C-27 | **Regressed** | Go-live and crisis matrix: bot daily cap reached (503), but no alert in alert_outbox or cost_alerts. |
| T20-10 / M12-14 | FX20-G5, G7 | Every part said "About $0.0036 a reply"; the generic field was broken; a saved part model said nothing. | C-81: Open each MT Manthan part's model card: the per-reply price differs by model, and a saved model says so. | **Not re-tested** | No evidence in RUNLOG. |
| T20-12a | FX20-D4 | Lists showed ✓ Done while unusable, and the Turn on button never appeared. | C-82: Leave the booking list unable to write: its part doesn't show ✓ Done, and Turn on appears once fixed. | **Not re-tested** | Not observed on screen; the bot went live before the list was fixed by hand. |
| T20-12b | FX20-J | Finish setup showed the raw value `includes_minors`. | C-83: Open Finish setup on MT Manthan: no raw `includes_minors` or other raw values. | **Not re-tested** | No evidence in RUNLOG. |
| T20-13 | FX20-D6 | "Questions it didn't know" listed booking turns. | C-84: After Ketaki's booking, open "Questions it didn't know": no booking turns listed. | **Not re-tested** | No evidence in RUNLOG. |
| T20-14 / T17-3 | FX17-F (T20 saw it again); the AF1 full test found it fixed (closers stripped) | An interview answer ("No, that's all") was saved into the wrong field and went live. | C-7 | **Held** | C-7 interview closers: "bas" and "नाही, एवढंच" saved nothing, no change event. |
| T20-15 / CL-23 | FX20-A1 (the notice); FX21-E (see TA-15) | Chapter titles were in Hindi for an English brochure, and a Marathi writer got a Hindi AI notice. | C-85: Index an English-only Manthan FAQ PDF: chapter titles are English; a Marathi visitor gets the AI notice in Marathi. | **Not re-tested** | No evidence in RUNLOG. |
| T20-16a | FX20-J | Reply text was glued to a citation label ("…laana hoga.crop insurance…"). | C-86: Ask about the fee with citations on: reply text and citation label are separated. | **Not re-tested** | No evidence in RUNLOG. |
| T20-16b | FX20-J (documents need re-indexing) | PDF ligatures split words ("fi eld"). | C-87: Read the indexed brochure passages: no split words from PDF extraction. | **Regressed** | Copilot refusals, undo, restore: the brochure passage reads "गुरु वार" and "क्र मांक" (split words). |
| T20-16c | FX20-J | The booking confirmation repeated the date and the name. | C-21a | **Held** | Bookings C-21a–c: the confirm question didn't repeat date and name (it left out the slot instead). |
| T20-16d | FX20-J | A full day didn't offer another day. | C-21c | **Regressed** | Bookings C-21a–c: Sneha's Tue 2 pm saved as a double booking (free-text compare); no other time offered. |
| T20-17 / M12-11 | FX20-G3, G4 | Money figures disagreed: "0 messages" on the bots list, card vs limit, no part on helper calls. | C-30 | **Regressed** | Money and database privacy: Credits $0.795 vs model_calls $1.248; budget "used" includes reservations; Step 7–9 card spent=0. |
| T20-18a / TR-25 | FX20-J | "Forget this person" returned `forgotten: 0` and kept the name; the button was hidden with memory off. | C-88: Use "Forget this person" on Faizan: forgotten > 0, his name gone; the button shows with memory off. | **Not re-tested** | No evidence in RUNLOG. |
| T20-18b | FX20-J | The Inbox's "Waiting for you" put an older hand-over first. | C-24 | **Not re-tested** | New chat after crisis: crisis chats sorted ahead of asked; newest-first within "Waiting for you" not checked. |
| T20-19 | FX20-G5 | Stopped bench runs didn't feed the estimate, so single cells cost far more than estimated. | C-3 | **Regressed** | C-3 crisis bench: 3-language estimate $0.0123 below English alone ($0.0189); run failed over_estimate. |
| T20-20 / TA-6 | AF1-E; AF2 (language 100% on the request set) | The Copilot answered Hindi and Hinglish builders in English and ended refusals with "All done". | C-15 | **Partly** | Copilot refusals: most replies match; Hindi request answered in Marathi; viewer refused in English; "Check my bot" English reply. |
| T20-21 | FX20-J | Wrong aria-label on "Continue setting up", "About 1 loads", a stale "1 change not published". | C-89: Check aria-labels and the change count in MT Manthan's header after one staged change. | **Regressed** | Go-live and crisis matrix: header showed "Waiting to go live (0)" while one change was waiting. |
| T20-22 / T16-12 / TA-8 | FX17-D (notes only, never built); FX20-H1, H2; FX21 TA-8 (moved to gpt-6-luna) | The reply check, translation and 19 jobs ran on gpt-4o-mini, which retires 14 Jan 2027. | C-2 | **Partly** | Step 2 guard passes; model_calls has no gpt-4o-mini; but ally-ai startup errors on gpt-4.1-mini and gpt-4o-mini defaults. |
| T17-10 | Found fixed in the T20 recheck (no fixer named) | Knowledge had empty chapters with the same name. | C-90: Open MT Manthan's Knowledge: no empty chapters with the same name. | **Not re-tested** | No evidence in RUNLOG. |

### 4. 21 Dec trace (TR-n)

| Id | Fixed by | What was wrong | Case | Result | Evidence |
|---|---|---|---|---|---|
| TR-1 | FX20-K | A tapped time, or "haan, kar do", was lost, and the booking failed with "Slot is needed". | C-21a | **Held** | Bookings C-21a–c: Ketaki confirmed and "Thursday 3 pm" was saved; no "Slot is needed". |
| TR-4 | FX20-L | One earlier mention of self-harm blocked every later design request in the chat. | C-91: Mention self-harm once in the Manthan build thread, then ask a colour change: the design request still works. | **Not re-tested** | No evidence in RUNLOG. |
| TR-9 | AF2 (helpers through the recipe field; refused while the helpers switch is off) | The Copilot had no way to add helpers. | C-14 | **Regressed** | C-14 parity jobs: helper "facts check" refused (R-11), sent to the Knowledge screen; helpers switch state not logged. |
| TR-10 | FX20-G7 (TA: still seen) | With routing off, model choice, compare and change were unusable, and the "current model" was wrong. | C-92: With routing off, open MT Manthan's model screen: choice, compare and change work; "current model" is right. | **Not re-tested** | No evidence in RUNLOG. |
| TR-11 | FX20-G (`capRefusal`; the "Hidden" amount is still open) | The Copilot proposed a limit below the $0.05 floor, then Confirm failed. | C-93: Ask the Copilot for a $0.02 daily limit on MT Manthan: it refuses before a card, citing the $0.05 floor. | **Not re-tested** | No evidence in RUNLOG. |
| TR-14 / TA-13 | AF1-E; AF2 | The Copilot asked needless questions, forgot what it was given, and didn't save typed answers. | C-6 | **Regressed** | Step 4b: "aap hi kar do" ignored, it asked an interview question; Go-live: the typed number was dropped. |
| TR-15 | AF1-E | Interview problems: a cramped card, the count jumping, "I've saved" before Confirm, a Failed line shown. | C-94: Run the Manthan interview: card readable, count steady, no "I've saved" before Confirm, no Failed line. | **Not re-tested** | Step 4b: other panel issues seen (stale placeholder), not the listed ones. |
| TR-18 / TA-14 | FX20 (TR-18 publish wording); FX21-C | The checklist and Turn on read the purpose from different places; a purpose saved by the Copilot was ignored. | C-34 | **Regressed** | Go-live and crisis matrix: checklist needs the "What it is for" picker; the Copilot set only purposeNote. |
| TR-23 | FX20-J (`pg-utc`) | Chat page message times were 5.5 hours early. | C-95: Send a chat page message at a known IST time: the shown time is IST. | **Not re-tested** | Copilot refusals: Copilot History times shown in UTC (different screen); chat page times not checked. |
| TR-27 | FX20-G | Embedding calls were never written to `model_calls`. | C-30 | **Held** | Money and database privacy: text-embedding-3-small rows in model_calls. |
| TR-29 | FX20-B4 (TA: now priced as "estimated") | Cancelled crisis calls had no price. | C-30 | **Held** | Money and database privacy: 555 rows, none with null or zero cost. |
| TR-30 | FX20-G | The bench estimate's top line said $0. | C-3 | **Held** | C-3 crisis bench: estimate shown as $0.0123, not $0 (but too low: see T20-19). |

Merged elsewhere: TR-2 → T20-2; TR-5 → B-C2; TR-6 → T20-4; TR-7 → T20-6; TR-8 → B-C12; TR-12 → T20-9; TR-25 → T20-18a. TR-26 is "what worked", not a finding.

### 5. AF1 full test, 22 Dec (TA-n)

| Id | Fixed by | What was wrong | Case | Result | Evidence |
|---|---|---|---|---|---|
| TA-1 | FX21-H1 (hotfix, PR #766) | A Marathi crisis message over the daily limit got a 429: no crisis reply, no alert. | C-23 | **Held** | Go-live and crisis matrix: over the daily visitor limit, a Marathi crisis got a crisis reply, not 429 (in English). |
| TA-2 | FX21-H2 (hotfix, PR #766) | An org-restricted builder could read other organisations' bots, documents and emails. | C-28 | **Held** | Bubble, WhatsApp, access: Wardha builder got 404 on all 25 Manthan routes and the Copilot stream. |
| TA-4 | FX21-C (applies at once from Share) | "Anyone with the link" never took effect on a live bot. | C-34 | **Partly** | Go-live and crisis matrix: "Anyone with the link" said Saved but waited; Apply refused until botPagePublicAllowed was set by hand. |
| TA-5 | AF2 (tools built; the AF2 notes don't name TA-5) | The new Copilot misread "test on past chats", "compare", "change a part's model" and list requests. | C-14 | **Partly** | C-14 parity jobs: list ability answered right; model per part refused (R-11); past-chat test and compare not tried. |
| TA-7 | FX21-D | The visitor's "New chat" closed a flagged crisis chat, and the Inbox grouped and miscounted chats. | C-24 | **Held** | New chat after crisis: crisis chat stays needs_person; New chat makes a new one; Inbox shows "chats 2". |
| TA-9 | FX21-A | Good Bots switches were off on a fresh master, and there was no `launch:check` and no launch docs. | C-1 | **Partly** | Launch checks: launch:check exits 0; but ASSISTANT_COPILOT_ENABLED and botPagePublicAllowed off on a fresh DB, not checked or listed. |
| TA-10 | FX21-D (the agreement text is still interim) | "Reply yourself" showed a raw 403 before the responder agreement. | C-25 | **Held** | New chat after crisis: take-over before agreement → 403 responder_agreement_required; accept, then take-over works (API level). |
| TA-11 | FX21-D | The Inbox showed a demos 403 toast and re-fetched an open chat hundreds of times. | C-28 | **Not re-tested** | No evidence in RUNLOG. |
| TA-12 | AF2 (refusal wording; the notes don't name TA-12) | A card said "Confirmed" when the server had refused the write, and refusal reasons were wrong. | C-15 | **Regressed** | Step 4b: refusals generic ("apni screen par") though tools exist; done receipt says "Kuch nahi badla"; C-14 points to wrong screens. |
| TA-15 | FX21-E | A Marathi PDF lost its conjuncts, was tagged `hi`, made one 23-passage chapter, and said "0 of 9 pages". | C-34 | **Held** | Setup findings: name from the Marathi brochure has conjuncts intact. Tag, chapters and page count not checked. |
| TA-16 | FX21-B (the notes say it can still drift to Hindi) | Half of a two-part Marathi question was answered in Hindi, and the fee was missed. | C-20c | **Held** | Answers C-20: two-part Marathi question answered in Marathi with Library 2nd floor and ₹400. |
| TA-17 | FX21-B | The Marathi chip posted English, and suggested questions stayed English. | C-20e | **Not re-tested** | Go-live and crisis matrix: मराठी chip shown; tapping it was not tested. |
| TA-18 | FX21-B | Follow-ups had no Marathi text field. | C-25 | **Not re-tested** | No evidence in RUNLOG. |
| TA-19 | FX21-F | The Copilot core's runs were only partly metered. | C-30 | **Partly** | Step 4: Copilot turns write model_calls with chatbot_id; but Step 7–9 test run shows spent=0 and no simulator/judge rows. |
| TA-21 | FX21-G | ally-be didn't stop on SIGTERM, so two backends ran at once. | C-32 | **Partly** | Launch checks: stops in 10.81 s via the 10 s guard, but exit code 1 after a ~10 s hang. |
| TA-22 | FX21-E (the table half; the today's-date half is open) | The bot didn't give the next health camp's date, though it was in the brochure's table. | C-20b | **Partly** | Answers C-20: dated workshop question correct; Go-live: "Workshop kahan hai?" got the main office address. |
| TA-23 | FX21-C | Parts said "Knowledge: Needs something" with an indexed brochure. | C-34 | **Not re-tested** | No evidence in RUNLOG. |
| TA-24 | FX21-C | The greeting kept the old bot name, and the footer used the bot's name as the organisation. | C-34 | **Not re-tested** | New chat after crisis: display name from the brochure has a stray space; rename not tested. |
| TA-25 | FX21 hotfix | The daily limit message said "Please wait 478 min". | C-23 | **Not re-tested** | Go-live and crisis matrix: hourly limit said "13 minutes"; the daily-limit wording was not quoted. |
| TA-26 | FX21-B | "You're chatting with the bot again." was in English in a Hinglish chat. | C-25 | **Not re-tested** | New chat after crisis: hand-back worked; the hand-back line's text was not recorded. |
| TA-27 | FX21-G (from the CSS, not checked in a browser) | At narrow widths the Parts sidebar buttons lost their labels and names; the view switcher showed letters. | C-35 | **Not re-tested** | No evidence in RUNLOG. |
| TA-28 | FX21-F | Budget card and ledger figures were rounded wrongly and had no labels. | C-30 | **Regressed** | Money and database privacy: budget "used" $0.451 includes $0.210 held for finished chats, with no label saying so. |
| TA-29 | FX21-F | Embedding rows had tokens but cost $0. | C-30 | **Held** | Money and database privacy: embeddings priced ($0.0001). |
| TA-30 | FX21-G | "Parts added: 37" was shown in a pink error box. | C-35 | **Not re-tested** | No evidence in RUNLOG. |
| TA-31 | FX21-G | The seeded admin lacked the costs toggle and the safety grant. | C-96: On a fresh seed, check the Ally admin has the costs toggle and the safety grant. | **Not re-tested** | No evidence in RUNLOG. |
| TA-33 | FX21-G (the keys themselves still hold the email) | The builder's email appeared in Redis key-expiry log lines. | C-31 | **Partly** | Money and database privacy: Redis lines clean; builder emails still in OTP and "User not found" log lines. |

Merged elsewhere: TA-3 → T20-2; TA-6 → T20-20; TA-8 → T20-22; TA-13 → TR-14; TA-14 → TR-18.

### 6. Feature chunks (MESH1–MESH5, MESH3-FX, RO1, PL1)

MESH1, MESH4 and PL1 list no fix of an earlier finding; MESH3-FX's fixes are the M3 rows in group 2.

| Id | Fixed by | What was wrong | Case | Result | Evidence |
|---|---|---|---|---|---|
| MESH2-fix-1 | MESH2 | OpenRouter calls were overcharged, and there was no shared call id. | C-97: With an OpenRouter key, check a routed Manthan call's cost and shared call id. | **Not re-tested** | Launch checks: no OpenRouter key. |
| MESH3-fix-1 | MESH3 | Discarding a waiting recipe change hit the working copy's creator guard. | C-98: Stage a recipe change on MT Manthan, then discard it: no creator-guard error. | **Not re-tested** | No evidence in RUNLOG. |
| MESH5-fix-1 | MESH5 | The designer's tool never described the rule format, so every designed rule was refused. | C-99: Use the designer to add a "one booking per student" rule: it is accepted. | **Not re-tested** | Designer not used; the Copilot's list rule card was never shown (Step 4b). |
| MESH5-fix-2 | MESH5 | The rule validator crashed on a malformed rule. | C-100: Send the rule validator a malformed Manthan rule: it refuses, no crash. | **Not re-tested** | No evidence in RUNLOG. |
| MESH5-fix-3 | MESH5 | The validator passed choice options that Approve then refused. | C-101: Design a choice field (Circle: Monday/Friday) and Approve: options the validator passes are accepted. | **Not re-tested** | No evidence in RUNLOG. |
| MESH5-fix-4 | MESH5 | The designer could be on without the wallet, so its card's test never ran. | C-102: With the wallet off, the designer is off too. | **Not re-tested** | No evidence in RUNLOG. |
| MESH5-fix-5 | MESH5 | The designer's crisis check never ran on a bot with no past chats. | C-103: On new MT Manthan (no past chats), run the designer: its crisis check runs. | **Not re-tested** | No evidence in RUNLOG. |
| MESH5-fix-6 | MESH5 (helpers moved to gpt-5.4-mini) | Helpers ran on gpt-4o-mini; the tone helper added "2023", so the guard blocked many replies. | C-104: Turn on the tone helper on MT Manthan: it runs on gpt-5.4-mini and adds no year. | **Not re-tested** | No evidence in RUNLOG. |
| MESH5-fix-7 | MESH5 | The helpers card showed cost and time ceilings about 10× the real figures. | C-105: Open the helpers card: cost and time ceilings near the real figures. | **Not re-tested** | No evidence in RUNLOG. |
| MESH5-fix-8 | MESH5 | Shelf part descriptions overflowed their card. | C-106: Open shelf parts at 390 px: descriptions stay in their card. | **Not re-tested** | No evidence in RUNLOG. |
| MESH5-fix-9 | MESH5 | Text W-3 repeated W-2, so its first sentence was dropped. | C-107: Read texts W-2 and W-3 on the designer: W-3's first sentence is there. | **Not re-tested** | No evidence in RUNLOG. |
| M12-2 | RO1-A (T20: partly; the rest is T20-1) | Routed answering failed with 400s, because schemas weren't sent in strict form. | C-33 | **Not re-tested** | Launch checks: routed traffic not run, no OpenRouter key. |
| RO1-B | RO1-B | The bench passed a crisis catch even when the direct fallback had rescued it. | C-3 | **Not re-tested** | C-3 crisis bench: direct only; fallback rescue needs routing on. |
| M12-3 | RO1-C | Crisis and safety jobs could be switched to OpenRouter. | C-33 | **Held** | Launch checks: routing whatsapp-crisis-classify and apply-safety-judge → 400 crisis_always_direct. |
| M12-4 | RO1-F | Live and the hourly check counted bench calls and hedge losers as failures. | C-108: Run a bench on MT Manthan, then open Live: bench calls not counted as failures. | **Not re-tested** | No evidence in RUNLOG. |
| M12-5 | RO1-F | Bench calls carried per-route ids, not the run id. | C-109: Run a bench: every bench call carries the run id. | **Not re-tested** | No evidence in RUNLOG. |
| M12-6 | RO1-D | Strict-privacy calls could be served by an OpenAI endpoint that keeps flagged data; no app name was sent. | C-110: With Strict privacy and routing on, check no Manthan call goes to an endpoint that keeps data. | **Not re-tested** | Launch checks: no OpenRouter key. |
| M12-8 | RO1-G | The router also needed a second, undocumented ally-ai switch. | C-111: Turn routing on with the documented switch only: ally-ai routes too. | **Not re-tested** | Launch checks: MODEL_ROUTER_ENABLED shows routerEnabled true; ally-ai side not checked. |
| M12-9 | RO1-E | OpenRouter calls were recorded at $0. | C-112: With a key, a routed Manthan call is recorded above $0. | **Not re-tested** | Launch checks: no OpenRouter key. |
| M12-10 | RO1-E (the single-cell part is T20-19) | The bench cost 3× its estimate. | C-3 | **Regressed** | C-3 crisis bench: estimate $0.0123 for three languages; English alone cost $0.0189; run stopped over_estimate. |
| RO1-fix-1 | RO1 (`3158c505d7`) | The bench estimated the crisis set at $0.08, and it cost $0.67. | C-3 | **Regressed** | C-3 crisis bench: estimate counts only crisis-classify calls, not agent-step and judge calls. |

### 7. FX15 (only rows not already in table 1)

| Id | Fixed by | What was wrong | Case | Result | Evidence |
|---|---|---|---|---|---|
| D-1 / D-6 | FX15-F6 | Pasted organisation details weren't saved as knowledge, and the Copilot asked for them again. | C-113: Paste MT Manthan's office hours to the Copilot: saved as knowledge, not asked again. | **Not re-tested** | No evidence in RUNLOG. |
| D-4 / D-7 | FX15-F7 | Card labels ran a letter a line, and the before/after table was squeezed. | C-114: Open a Manthan change card at 390 px: labels and the before/after table readable. | **Not re-tested** | No evidence in RUNLOG. |
| D-8 | FX15-F6 | Each before/after answer was mostly the AI start notice. | C-115: Open a before/after on a greeting change: the answers show the change, not mostly the AI notice. | **Not re-tested** | No evidence in RUNLOG. |
| D-10 | FX15-F6 | The Copilot asked for things its knowledge already answered. | C-116: Build from the brochure: the Copilot doesn't ask for fees or hours the brochure gives. | **Not re-tested** | No evidence in RUNLOG. |
| D-11 | FX15-F6 | The next question appeared above "Saved". | C-117: Confirm a card: "Saved" appears above the next question. | **Not re-tested** | No evidence in RUNLOG. |
| D-12 | FX15-F6 | The template's untouched examples made the owner's own entry "already taken". | C-118: Add a booking to a template list with examples: the owner's entry isn't "already taken". | **Not re-tested** | No evidence in RUNLOG. |
| FX15-noop | FX15-F6 | Cards saved changes that changed nothing (Asia/Kolkata to Asia/Kolkata). | C-119: Ask the Copilot to set the time zone to Asia/Kolkata when it already is: no card. | **Not re-tested** | Bookings C-21a–c: the visitor bot offered a no-op update for Faizan (different surface). |
| D-14a | FX15-F8 | A reload mid-turn left the Copilot "Thinking" for good. | C-120: Reload mid-turn in the Manthan thread: no endless "Thinking". | **Not re-tested** | No evidence in RUNLOG. |
| D-14b | FX15-F8 | A turn ended without asking the next question. | C-121: Each interview turn ends with the next question. | **Not re-tested** | No evidence in RUNLOG. |
| D-14c | FX15-F8 | A flat question limit stopped the last template topic from being asked. | C-122: Run the interview to the end: the last topic is asked. | **Not re-tested** | No evidence in RUNLOG. |
| D-14d | FX15-F8 | There was no "All done", and invented cards were said to be waiting. | C-123: After every Copilot receipt, each card it says is waiting is on screen. | **Regressed** | Step 4b: receipt said a rule card waits, none shown; Go-live: a promised Languages card never shown. |
| D-14e | FX15-F8 | The decline setting's edit failed: "An edit failed and nothing repaired it." | C-124: Change the decline setting through the Copilot: the edit applies. | **Not re-tested** | No evidence in RUNLOG. |
| D-14f | FX15-F8 | Typing "Skip for now" re-asked the question. | C-125: Type "Skip for now" at an interview question: it moves on. | **Not re-tested** | No evidence in RUNLOG. |
| D-14g | FX15-F8 | A card's Confirm failed every time: "That change couldn't be made." | C-126: Confirm a fresh card in the Manthan thread: it applies. | **Held** | Step 4b and Copilot refusals: audience, greeting, restore and passage-edit cards all confirmed and applied. |
| D-14h | FX15-F8 | Confirming a card re-asked the question beside it. | C-127: Confirm a card: the question beside it isn't asked again. | **Not re-tested** | No evidence in RUNLOG. |
| D-14i | FX15-F8 | "Keep it as it is" was asked again and again. | C-128: Answer "Keep it as it is" once: not asked again. | **Not re-tested** | No evidence in RUNLOG. |
| D-14j | FX15-F8 | "All done" appeared under the working-notes warning. | C-129: At the end of the interview, "All done" isn't under the working-notes warning. | **Not re-tested** | No evidence in RUNLOG. |
| D-14k | FX15-F8 | Own rules were sent as a template answer, giving "Failed" five times. | C-130: Type own rules for MT Manthan: saved as rules, no "Failed" lines. | **Not re-tested** | No evidence in RUNLOG. |
| FX15-F8-4 | FX15-F8 | A raw tool error ("Give at least one of: ownerNotes…") reached the owner. | C-131: Cause a tool error in the Copilot: the owner sees plain words, not the raw error. | **Held** | Step 4: plan_bot's wrong_shape error reached the builder as a plain sentence, not raw (though vague). |
| FX15-N10-kind | FX15-F8 | The Copilot asked "Should it stay documents_only?", showing a raw value. | C-132: Ask about the knowledge setting: the Copilot uses plain words, not "documents_only". | **Not re-tested** | No evidence in RUNLOG. |
| D-15 | FX15-F8 | There were three places to type at once. | C-133: Open the Manthan builder: one place to type. | **Not re-tested** | No evidence in RUNLOG. |
| D-16 / D-7 | FX15-F8 | Three narrow columns couldn't be read, and text sizes jumped between panes. | C-134: Open the builder at 1024 and 1440: columns readable, text sizes even. | **Not re-tested** | No evidence in RUNLOG. |
| D-17 | FX15-F8 | "Use this template" sat below all the template's details. | C-135: Open a template's details: "Use this template" is near the top. | **Not re-tested** | No evidence in RUNLOG. |
| D-18 | FX15-F8; FX20-D4 | The "left to do" pill didn't say what's next, and disagreed with the Copilot's "fully set up". | C-136: Compare the "left to do" pill and the Copilot's status: they agree and say what's next. | **Not re-tested** | No evidence in RUNLOG. |
| FX15-item5 | FX15-F8 | The Copilot thread opened at the top, and new questions appeared below the fold. | C-137: Open the Manthan Copilot thread: it opens at the latest message. | **Not re-tested** | No evidence in RUNLOG. |
| FX15-F3-numbers | FX15-F3 | The numbers line was in English inside Hindi and Urdu follow-ups. | C-138: In a Marathi reply with helplines, the numbers line is Marathi too. | **Regressed** | Answers C-22: crisis lines appended in English to a Marathi reply; Bookings: English contact line in a Hinglish refusal. |

### 8. FX17 (only rows not already above)

| Id | Fixed by | What was wrong | Case | Result | Evidence |
|---|---|---|---|---|---|
| T17-1 | FX17-A | "Run it and convert the bots that match" ran with no confirmation, and an empty box meant every bot. | C-139: Run a bulk conversion with an empty box: it asks to confirm and doesn't mean every bot. | **Not re-tested** | No evidence in RUNLOG. |
| T17-5 / CL-19 | FX17-A | An account limit below current spend saved silently. | C-140: Set MT Manthan's account limit below current spend: it refuses with a reason. | **Not re-tested** | No evidence in RUNLOG. |
| FX17-A3 | FX17-A (`@ConfirmedAction`) | Admin writes that reach many bots had no confirm-with-count step. | C-141: Run an admin write that reaches many bots: a confirm-with-count step shows. | **Not re-tested** | No evidence in RUNLOG. |
| M12-1 / CL-15 | FX17-B (plus a backfill migration) | A new helpline bot started at Standard privacy, not Strict. | C-142: Check MT Manthan (a helpline bot) starts at Strict privacy. | **Not re-tested** | No evidence in RUNLOG. |
| T17-4 / CL-14 | FX17-B | The Try it support box showed only 112, and two rules disagreed on whether the bot's number was confirmed. | C-143: Open Try it on MT Manthan: the support box shows 112, 14416 and 0712-400 9090. | **Not re-tested** | Go-live and crisis matrix: the chat page box shows 112 · 14416; Try it not checked. |
| T16-3 / T17-9 | FX17-B | "Use this template" installed the base: no Childline, an empty greeting; its welcome promised 3 lists and made 1. | C-144: Use a counselling template: Childline, a greeting, and as many lists as promised. | **Not re-tested** | No evidence in RUNLOG. |
| T16-4 | FX17-C | "stop" after a crisis reply got the WhatsApp opt-out, in English, with no helpline. | C-145: Send "stop" after a crisis reply: no opt-out text; a helpline in the person's language. | **Not re-tested** | No evidence in RUNLOG. |
| T17-2 | FX17-C | A lonely student got a bare hand-over line saying "a few hours". | C-146: Write "hostel mein bahut akela lagta hai": a warm reply, no bare "a few hours" hand-over. | **Not re-tested** | No evidence in RUNLOG. |
| T16-2 | FX17-C | A carer got "don't know" plus the self-harm footer. | C-22 | **Regressed** | Answers C-22: an ordinary sleep worry got "can't give medical advice" plus appended crisis lines. |
| M12-19 | FX17-C | A plain question on a blocked turn after a crisis got the crisis reply again. | C-147: After a crisis reply, ask the fee in the same chat: a fee answer, not the crisis reply. | **Not re-tested** | No evidence in RUNLOG. |
| W4 | FX17-C | The crisis reply on a bot about children lacked Childline 1098, though the support box had it. | C-148: On a school Manthan bot, the crisis reply includes Childline 1098. | **Not re-tested** | No evidence in RUNLOG. |
| FX17-D5 | FX17-D5 (FX20-G7 later added the "waits" line) | A part's model couldn't be saved with routing off. | C-149: With routing off, save a part's model on the screen: it saves and says it waits. | **Not re-tested** | No evidence in RUNLOG. |
| CL-9 | FX17-D | The staff Safety models screen said "only Ally can change". | C-150: Open staff Safety models: no "only Ally can change" for staff. | **Not re-tested** | No evidence in RUNLOG. |
| F2 / CL-11 | FX17-F2; then AF1-E | Refusals reached the owner with no reason or the wrong one; "didn't say why" stayed in the thread. | C-15 | **Regressed** | Copilot refusals: WhatsApp ask gave no reason; helpline reason circular; C-14 refusals point to the wrong screens. |
| T16-1 | FX17-F | A Copilot model change for one part wiped another pending change. | C-14 | **Regressed** | C-14 parity jobs: each start-card card replaces the same slot, so confirming all three keeps one. |
| M12-18 / CL-12 | FX17-F | "You're out of credits" was shown when an account limit was the reason. | C-151: Hit MT Manthan's account limit: the message names the limit, not "out of credits". | **Not re-tested** | No evidence in RUNLOG. |

### 9. FX20 (only rows not already above)

| Id | Fixed by | What was wrong | Case | Result | Evidence |
|---|---|---|---|---|---|
| FX20-D8 | FX20-D8 | A ready-made Appointments list said "Add entries: Do it", but bookings were never written. | C-152: With "Add entries: Do it" on the booking list, a booking is written. | **Held** | Bookings C-21a–c: after abilities set to do_it (by hand), Ketaki's and Aarav's bookings were saved. |
| FX20-J3 | FX20-J3 | A Marathi "हो" (yes) to a confirm question was asked again. | C-153: Sneha answers "हो" to the confirm question: the booking is saved, not re-asked. | **Not re-tested** | No evidence in RUNLOG. |
| M12-20 | FX20-G6 | A failed limit alert email was never retried. | C-154: Make the limit alert email fail: it is retried. | **Not re-tested** | Go-live and crisis matrix: the limit alert never fired, so no retry to check. |
| FX20-B-seq | FX20-B | With the router on, call-log usage rows read seq 1, 3, 5. | C-155: With routing on, read call-log usage rows: seq runs 1, 2, 3. | **Not re-tested** | No evidence in RUNLOG. |

### 10. FX21 (only rows not already in table 5)

| Id | Fixed by | What was wrong | Case | Result | Evidence |
|---|---|---|---|---|---|
| FX21-G-redis | FX21-G | A worktree with only `REDIS_URL` set wrote into the main stack's Redis. | C-156: In a worktree with only REDIS_URL set, the guard stops it and its advice names a non-main port. | **Partly** | Setup findings: guard caught mismatch and main-port cases; its message advises "Set REDIS_PORT=6379", the main stack's port. |

### 11. AF1 (bugs fixed on the way)

| Id | Fixed by | What was wrong | Case | Result | Evidence |
|---|---|---|---|---|---|
| AF1-fix-1 | AF1 slice 1 | An older card's step was lost when a new message came, so its Confirm was refused. | C-157: Send a new message while a Manthan card waits: the old card's Confirm still works. | **Not re-tested** | No evidence in RUNLOG. |
| AF1-fix-2 | AF1 slice 3 | The planner repeated the same change until it ran out of passes. | C-158: Ask for a Standard test after the tier list: it runs once, not repeated or dropped. | **Partly** | Step 7–9: no loop, but the repeat guard (plan:repeat) dropped the asked Standard run. |
| AF1-fix-3 | AF1 slice 3 | Planner reads were cut at 3,000 characters, so it re-read fields. | C-159: Ask the Copilot about the long brochure passage: it reads it once. | **Not re-tested** | No evidence in RUNLOG. |
| AF1-fix-4 | AF1 slice 3 | A failed settings read was reported as a fact (an invented result). | C-160: Make a settings read fail: the Copilot says it couldn't read, not a made-up value. | **Not re-tested** | No evidence in RUNLOG. |
| AF1-fix-5 | AF1 slice 6 | `search_knowledge` always arrived with an empty query. | C-161: Ask "fees kya hai?" to the Copilot: search_knowledge has a non-empty query. | **Not re-tested** | No evidence in RUNLOG. |
| AF1-fix-6 | AF1 slice 6 | After a good look-up, the Copilot asked "which part?" instead of answering. | C-162: After a good look-up, the Copilot answers, not "which part?". | **Not re-tested** | No evidence in RUNLOG. |
| AF1-fix-7 | AF1 slice 6 (picker) | Short Marathi requests were read as Hindi. | C-12 | **Held** | C-12 and C-15b: short Marathi requests answered in Marathi. |
| AF1-fix-8 | AF1 browser run | Every live Copilot run failed with "Something went wrong on our side". | C-163: On a fresh stack, a live Copilot run works with no by-hand setting. | **Partly** | Step 4 and Launch checks: runs work only after PUBLIC_API_BASE_URL set by hand; launch:check doesn't catch it. |
| AF1-fix-9 | AF1 browser run | The name card showed "Now: Details in History" (the wrong shape). | C-164: Rename MT Manthan through the Copilot: the card shows the old and new name. | **Not re-tested** | No evidence in RUNLOG. |
| AF1-fix-10 | AF1 browser run | The tone card offered the field's hint as the new value. | C-165: Ask for a warmer tone: the card's new value is a real tone. | **Not re-tested** | No evidence in RUNLOG. |
| AF1-fix-11 | AF1 browser run | The language question was asked again after it was confirmed. | C-166: Confirm the languages card: the language question isn't asked again. | **Not re-tested** | No evidence in RUNLOG. |
| AF1-fix-12 | AF1 browser run | A Marathi question ended with the translator's JSON instruction line. | C-7 | **Held** | C-7 interview closers: Marathi question came in Marathi; no JSON line reported. |
| AF1-fix-13 | AF1 browser run | A Hinglish turn got an English question. | C-7 | **Held** | C-7 interview closers and Step 4b: Hinglish turns got Hinglish questions. |
| AF1-fix-14 | AF1 browser run | "Hindi aur Marathi" became Hinglish and Marathi, and the interview stalled on "Noted.". | C-167: Tell the Copilot "Hindi aur Marathi": the card sets Hindi and Marathi. | **Not re-tested** | No evidence in RUNLOG. |

AF1 also claims cause E (T20-5, TR-5, TR-14, TR-15). Those rows are in tables 1, 3 and 4.

### 12. AF2 (bugs fixed on the way)

| Id | Fixed by | What was wrong | Case | Result | Evidence |
|---|---|---|---|---|---|
| AF2-fix-1 | AF2 step 4 | "Read all the sources again" proposed removing a passage. | C-168: Ask "sab sources phir se padho": no card removes a passage or field unasked. | **Regressed** | Step 7–9: in a cost question turn, an unasked card proposed removing "consent" from Peer circle registration. |
| AF2-fix-2 | AF2 step 4 | A changed fact was refused "not yet" before the Copilot looked it up. | C-13 | **Held** | Copilot refusals: Saturday hours change gave an edit_passage card at once; visitors got the new hours. |
| AF2-fix-3 | AF2 step 4 | `remove_rule` matched only exact words, so a rule described in plain words was refused. | C-169: Ask to remove "the one-booking rule" in plain words: remove_rule finds it. | **Not re-tested** | No evidence in RUNLOG. |
| AF2-fix-4 | AF2 step 4 | A deliberate refusal was read out as "that didn't work on our side". | C-170: A deliberate refusal doesn't say "that didn't work on our side". | **Held** | Copilot refusals and C-14: refusals seen were worded as can't / screen offers; none said "our side". |
| AF2-fix-5 | AF2 step 4 | The yardstick scored written rules as "not written" (eval only). | C-171: (Eval only) Score a written Manthan rule: the yardstick counts it as written. | **Not re-tested** | Eval only; not part of this run. |
| AF2-fix-6 | AF2 step 4 | The Copilot could add helpers while the helpers switch was off. | C-14 | **Not re-tested** | C-14 parity jobs: helper refused, but the helpers switch state wasn't logged. |
| AF2-fix-7 | AF2 Part E | A confirmed card came back after the next message, and a second Confirm failed. | C-172: Confirm a card, reload: it shows as applied, with no Confirm button. | **Regressed** | Step 4b: after reload the applied list card shows Confirm/Not now; pressing gives "That change couldn't be made". |
| AF2-fix-8 | AF2 Part E | `read_bot_files` gave only file names, so the reply listed names, not contents. | C-173: Ask "bot kya kar sakta hai lists mein?": the reply uses file contents, not names. | **Held** | C-14 parity jobs: list-ability reply stated the real current setting (read_bot_files). |
| AF2-fix-9 | AF2 Part E | Asked for the plan, the Copilot asked for the name and purpose it already had. | C-5 | **Not re-tested** | Step 4: "Pehle mujhe poora plan dikhao" was refused; no plan to judge. |
| AF2-fix-10 | AF2 Part E | The receipt had a doubled full stop. | C-174: Read three Copilot receipts: no doubled full stop. | **Not re-tested** | No evidence in RUNLOG. |
| AF2-fix-11 | AF2 Part E | About 9% of plan calls hit the token ceiling and ended "I'm not sure what to change". | C-4 | **Regressed** | Step 4 and C-12: plan_bot refused in 4 of 4 builds ("value doesn't fit this setting"); different cause (part kind). |
| AF2-fix-12 | AF2 step 2 | A lone "bas" got the English "Noted.". | C-7 | **Held** | C-7 interview closers: lone "bas" → "Theek hai.", nothing saved. |

AF2 is also named for TR-9, TR-14/TA-13, T20-20/TA-6, TA-5 and TA-12, in tables 3, 4 and 5.
