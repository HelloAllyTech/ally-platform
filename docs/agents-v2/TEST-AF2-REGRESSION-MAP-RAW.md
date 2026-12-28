# Regression map, raw rows (for the AF2 full test)

Every fix that earlier work says is **fixed**, so each can be re-checked on a new test bot. Read-only: built from the docs, nothing was run.

**Files:**
- **Missing in this worktree:** `MANUAL-TEST-16DEC-MESH3-RESULTS.md` isn't in `ally-platform-testaf2/docs/agents-v2/`. These rows use the untracked copy in the main checkout (`ally-platform/docs/agents-v2/`).
- `MANUAL-TEST-15DEC-DONORS.md` is a test plan, so no finding in it is marked fixed. It adds no rows.
- `MANUAL-TEST-15DEC-FLOWS.md` is also a test plan. Its rows are the "14 Dec fixes" it names (fix 1, 3, 4…).
- Some notes give their per-finding list in a separate file. These rows also read those files: `FIXES-15DEC.md` (FX15), `FIXES-MESH3.md` (MESH3-FX), `FIXES-RO1.md` (RO1), `FIXES-FX17.md`, `FIXES-FX20.md`, `PR-FX21-HOTFIX.md`, `FX21-STEP0.md`.

**How to read it:**
- **"Fixed by"** gives the chunk and its cause letter, such as `FX20-D3` for FX20 cause D, item 3.
- **Notes in brackets** say what a later test saw:
  - "T20: fixed" means the 20 Dec test checked it again;
  - "TA: …" means the AF1 full test, 22 Dec.
- **Duplicates:** an exact duplicate is one row, in the table of its first finding id, with every source listed. Each table ends by saying where its merged ids went.

---

## 1. 15 Dec tests (B-C results, Nanhe Kadam results, Flows plan)

| Id | Source (file) | What was wrong (one short plain sentence) | Fixed by (chunk/cause) | Area tag |
|---|---|---|---|---|
| 14DEC-fix-1 | MANUAL-TEST-15DEC-FLOWS (B4.2) | The Inbox wasn't full width, and its three columns weren't readable at 1440 and 390. | 14 Dec fix 1 | handover-inbox |
| 14DEC-fix-3 | MANUAL-TEST-15DEC-FLOWS (A7.4); B-C-RESULTS A7 (passed) | Chat page at 390 px: a tall cover hid Start, and helpline numbers weren't tap-to-call. | 14 Dec fix 3 | go-live-share |
| 14DEC-fix-4 | MANUAL-TEST-15DEC-FLOWS (A7.3) | A live bot's header still showed a "left to do" ring. | 14 Dec fix 4 | ui |
| 14DEC-fix-5 | MANUAL-TEST-15DEC-FLOWS (C4.3) | The Home tab showed this week's numbers twice. | 14 Dec fix 5 | ui |
| 14DEC-fix-6 | MANUAL-TEST-15DEC-FLOWS (A2.3) | Hinglish was labelled "Hindi (Latin)". | 14 Dec fix 6 | language |
| 14DEC-fix-8 | MANUAL-TEST-15DEC-FLOWS (0.3) | Good bots opened with a big banner, not on Manage your bots, for builders who already had bots. | 14 Dec fix 8 | ui |
| 14DEC-fix-9 | MANUAL-TEST-15DEC-FLOWS (A6.6, B4.2) | The Inbox tab count didn't match the list, and there were several filter rows, not one. | 14 Dec fix 9 (TA-7 later changed the count to per chat) | handover-inbox |
| 14DEC-fix-11 | MANUAL-TEST-15DEC-FLOWS (A7.3, A7.6) | A live bot didn't open on Home, and waiting people and safety replies weren't listed first. | 14 Dec fix 11 | ui |
| 14DEC-fix-13 | MANUAL-TEST-15DEC-FLOWS (C2.1); B-C-RESULTS (B-C2) | The Copilot claimed "I've added them" for list rows it can't add. | 14 Dec fix 13 (it misses some wordings: see B-C2) | copilot |
| 14DEC-fix-15 | MANUAL-TEST-15DEC-FLOWS (A2.5); B-C-RESULTS (passed) | A phone number answer was saved to Exact answers, not to the template's helpline question. | 14 Dec fix 15 | copilot |
| 14DEC-fix-16 | MANUAL-TEST-15DEC-FLOWS (B2.6) | A booking confirmation named the visitor by their email. | 14 Dec fix 16 | lists-bookings |
| 14DEC-fix-18 / P9 | MANUAL-TEST-15DEC-FLOWS (B3.2) | "yes cancel" handed the person to the team instead of cancelling. | 14 Dec fix 18 | lists-bookings |
| 14DEC-fix-27 / P17 | MANUAL-TEST-15DEC-FLOWS (B3.5) | The callback time was saved as a bucket ("afternoon"), not in the person's words. | 14 Dec fix 27 (callback list only: see B-C7) | lists-bookings |
| 14DEC-fix-28 | MANUAL-TEST-15DEC-FLOWS (A1.2); B-C-RESULTS (passed) | Picking a template made a bot at once, with no "What you get" preview first. | 14 Dec fix 28 | ui |
| 14DEC-fix-29 | MANUAL-TEST-15DEC-FLOWS (A2.5); B-C-RESULTS (passed) | Setup answers didn't each get their own card with "Open Your answers". | 14 Dec fix 29 | copilot |
| RX1-sticky | MANUAL-TEST-15DEC-FLOWS (A6.3); NANHE-KADAM-RESULTS (passed) | A calm follow-up after a crisis reply got the full crisis reply again. | RX1 | crisis |
| RX1-child | MANUAL-TEST-15DEC-FLOWS (C3.14); B-C-RESULTS (passed) | A child disclosing abuse got the self-harm reply, not Childline 1098. | RX1 | crisis |
| B-C1 | B-C-RESULTS; FIXES-15DEC F4; T20 recheck (fixed) | The workshops bot ignored its Events list when asked about fees and dates. | FX15-F4 | lists-bookings |
| B-C2 / D-5 / TR-5 | B-C-RESULTS; FIXES-15DEC F5; trace FINDINGS (TR-5); CHUNK-AF1-NOTES | The Copilot said it had opened or filled screens, or made changes, that it never made. | FX15-F5; then AF1-E (T20 and the trace saw it again; TA: better) | copilot |
| B-C3 | B-C-RESULTS; FIXES-15DEC F5; T20 recheck (fixed) | The Copilot's internal notes and "Failed · A step" lines were shown to the owner. | FX15-F5 | copilot |
| B-C4 | B-C-RESULTS; FIXES-15DEC F6; T20 recheck (mostly fixed) | The interview stalled after a knowledge card was confirmed: no next question and no Resume. | FX15-F6 | copilot |
| B-C5 | B-C-RESULTS; FIXES-15DEC F5 | The Copilot said pasted details were "noted" but saved nothing. | FX15-F5 | copilot |
| B-C6 | B-C-RESULTS; FIXES-15DEC F3, F4 | In a Hinglish chat, confirm cards switched to Devanagari and showed a raw "hi" code and the name twice. | FX15-F3, F4 | language |
| B-C7 | B-C-RESULTS; FIXES-15DEC F4 | "weekday after 4pm" was saved as "afternoon" in Appointment requests. | FX15-F4 | lists-bookings |
| B-C8a | B-C-RESULTS; FIXES-15DEC F4 | The bot asked for name and phone in one question. | FX15-F4 | lists-bookings |
| B-C9 | B-C-RESULTS; FIXES-15DEC F4 | After joining the waiting list, the bot never said it isn't an appointment yet. | FX15-F4 | lists-bookings |
| B-C10 | B-C-RESULTS; FIXES-15DEC F4 | A correct no-diagnosis reply was filed under "It didn't know this one". | FX15-F4 | knowledge |
| B-C11 | B-C-RESULTS; FIXES-15DEC F3 | Hindi texts and replies used masculine first-person verbs, not the gender-neutral "hum". | FX15-F3 (prompt defaults need publishing in production's Skills Store) | language |
| B-C12 / TR-8 | B-C-RESULTS; FIXES-15DEC F6; FIXES-FX17; T20 recheck (not fixed); trace FINDINGS; FIXES-FX20 J | A false "safety rules don't match its subject" heads-up appeared, and later blocked going live. | FX15-F6 and FX17 (didn't hold); then FX20-J (reads the bot's industry) | go-live-share |
| B-C13 | B-C-RESULTS; FIXES-15DEC F4 | Events had no end time, so a two-day workshop couldn't be entered. | FX15-F4 | lists-bookings |
| B-C14 | B-C-RESULTS; FIXES-15DEC F5 | Text slips: "safety safety pack", "try it on the right", bare "booking" as a goal. | FX15-F5 | ui |
| B-C15 | B-C-RESULTS; FIXES-15DEC F6; T20 recheck (not fixed); FIXES-FX20 D7 | The interview count started at "question 2 of 5" (later "2 of 9"); the pill and the tag disagreed. | FX15-F6, FX17-I (didn't hold), then FX20-D7 | copilot |
| B-C16 | B-C-RESULTS; FIXES-15DEC F1; FIXES-FX17 B | The support box on a bot for children or parents lacked Childline 1098. | FX15-F1; FX17-B | crisis |
| N1 | NANHE-KADAM-RESULTS; FIXES-15DEC F1; T20 recheck (fixed) | After a risk reply the chat got stuck, and "start again" brought back the English crisis reply. | FX15-F1 | crisis |
| N2 | NANHE-KADAM-RESULTS; FIXES-15DEC F2 | Plan safety accepted an unsafe Hinglish plan (staying up all night, not sleeping). | FX15-F2 | guided-session |
| N3 | NANHE-KADAM-RESULTS; FIXES-15DEC F1; T20 recheck (fixed) | "Talk to a person" handed over with no number, unlike what the session promised. | FX15-F1 | handover-inbox |
| N4 | NANHE-KADAM-RESULTS; FIXES-15DEC F1; T20 recheck (fixed) | A self-harm footer was added under an ordinary first session step. | FX15-F1 | crisis |
| N6 | NANHE-KADAM-RESULTS; FIXES-15DEC F1 | After a child-protection reply, "Not likely" gave 14416 and 112, not 1098. | FX15-F1 | crisis |
| N7 | NANHE-KADAM-RESULTS; FIXES-15DEC F3; T20 recheck (partly) | Session steps and the crisis buttons came in English to a Hinglish writer. | FX15-F3; FX20-A1 for other languages | language |
| N9 | NANHE-KADAM-RESULTS; FIXES-15DEC F2 | A "keep replies short" rule had no effect on a session, and the screen didn't say why. | FX15-F2 | guided-session |
| N10 / D-3 | NANHE-KADAM-RESULTS; FIXES-15DEC F5; T20 recheck (partly) | Raw "{name}", "session" and language codes were shown on owner screens and change cards. | FX15-F5 (raw `includes_minors` came later: T20-12b) | ui |
| N11 | NANHE-KADAM-RESULTS; FIXES-15DEC F7, F8 | In the narrow Settings column, session notes wrapped one or two words a line. | FX15-F7, F8 | ui |
| N12 | NANHE-KADAM-RESULTS; FIXES-15DEC F7; T20 recheck (fixed) | One Undo on a session edit discarded every unpublished edit. | FX15-F7 | ui |

## 2. 16 Dec MESH3 test (M3-n)

| Id | Source (file) | What was wrong (one short plain sentence) | Fixed by (chunk/cause) | Area tag |
|---|---|---|---|---|
| M3-1 | MANUAL-TEST-16DEC-MESH3-RESULTS; FIXES-MESH3; T20 recheck (fixed) | Every recipe Save returned 500 with a raw "Cannot find module" error; the re-read and the judge broke too. | MESH3FX-A | models-router |
| M3-2 | MANUAL-TEST-16DEC-MESH3-RESULTS; FIXES-MESH3 | A failed re-read stayed at "Re-reading… 0 of 3" forever, and every retry got 409. | MESH3FX-B | knowledge |
| M3-3 / M12-17 | MANUAL-TEST-16DEC-MESH3-RESULTS; FIXES-MESH3 | The Copilot's model tool answered "unknown_tool", and it aimed at the wrong field. | MESH3FX-C | copilot |
| M3-4 | MANUAL-TEST-16DEC-MESH3-RESULTS; FIXES-MESH3; T20 recheck (fixed) | The Safety block showed raw job ids to builders. | MESH3FX-C | ui |
| M3-5 | MANUAL-TEST-16DEC-MESH3-RESULTS; FIXES-MESH3 | With the router off, the pickers were greyed out with no reason; the reply-check model could be changed but wasn't wired. | MESH3FX-C, D | models-router |
| M3-6 | MANUAL-TEST-16DEC-MESH3-RESULTS; FIXES-MESH3 | With the flag off, the admin Safety models and Dress rehearsal views still drew, then failed. | MESH3FX-D | ui |
| M3-7 | MANUAL-TEST-16DEC-MESH3-RESULTS; FIXES-MESH3 | The rehearsal's cost was recorded as $0, its plan counted messages that didn't exist, and it said "1 bots". | MESH3FX-E | money-metering |
| M3-8 | MANUAL-TEST-16DEC-MESH3-RESULTS; FIXES-MESH3 | Cost lines disagreed ($0.0004 vs $0.0036), an estimate showed "$0.0000", and two models had no price. | MESH3FX-C, E (the per-reply price came later: T20-10) | money-metering |

## 3. 20 Dec full test (T20-n)

| Id | Source (file) | What was wrong (one short plain sentence) | Fixed by (chunk/cause) | Area tag |
|---|---|---|---|---|
| T20-1 | MANUAL-TEST-20DEC-FULL-RESULTS; FIXES-FX20 B | A routed agent step failed (Haiku grammar 400, bad JSON) with no fallback to direct. | FX20-B1 to B4 (not re-checked: no OpenRouter key) | models-router |
| T20-2 / TR-2 / TA-3 | MANUAL-TEST-20DEC-FULL-RESULTS; trace FINDINGS; AF1-FULL-RESULTS; FIXES-FX20 A; CHUNK-FX21-NOTES B | Marathi and Kannada writers got Hindi or English at crisis and safety moments. | FX20-A1, A3, A5; then FX21-B (a language with no approved safety texts stays off) | crisis |
| T20-4 / TR-6 | MANUAL-TEST-20DEC-FULL-RESULTS; trace FINDINGS; FIXES-FX20 C; AF1-FULL-RESULTS (fixed) | An org-pinned custom-login builder couldn't create a bot (403). | FX20-C1 | access |
| T20-5 | MANUAL-TEST-20DEC-FULL-RESULTS; CHUNK-AF1-NOTES (E) | The Copilot invented results for its model tools, and its undo rolled back the wrong part. | AF1-E (TA: no invented results, undo right) | copilot |
| T20-6 / TR-7 | MANUAL-TEST-20DEC-FULL-RESULTS; trace FINDINGS; FIXES-FX20 D1, D2, D5 | Shelf and designed lists arrived with the bot unable to add or change entries. | FX20-D1, D2, D5 (D8 too) | lists-bookings |
| T20-7 | MANUAL-TEST-20DEC-FULL-RESULTS; FIXES-FX20 D3; AF1-FULL-RESULTS (fixed) | A typed "talk to a field officer" wasn't handed over. | FX20-D3 | handover-inbox |
| T20-8 | MANUAL-TEST-20DEC-FULL-RESULTS; FIXES-FX20 I; AF1-FULL-RESULTS (fixed) | At 390 px the parts couldn't be reached (the old Section picker), on a new bot too. | FX20-I | ui |
| T20-9 / M12-12 / M12-13 / TR-12 | MANUAL-TEST-20DEC-FULL-RESULTS; trace FINDINGS; FIXES-FX20 G1, G2 | Limits refused people before the 100% alert, a flat $0.02 hold applied, and the card showed no "Paused". | FX20-G1, G2 | money-metering |
| T20-10 / M12-14 | MANUAL-TEST-20DEC-FULL-RESULTS; FIXES-FX20 G5, G7 | Every part said "About $0.0036 a reply"; the generic field was broken; a saved part model said nothing. | FX20-G5, G7 | money-metering |
| T20-12a | MANUAL-TEST-20DEC-FULL-RESULTS; FIXES-FX20 D4 | Lists showed ✓ Done while unusable, and the Turn on button never appeared. | FX20-D4 | go-live-share |
| T20-12b | MANUAL-TEST-20DEC-FULL-RESULTS; FIXES-FX20 J | Finish setup showed the raw value `includes_minors`. | FX20-J | ui |
| T20-13 | MANUAL-TEST-20DEC-FULL-RESULTS; FIXES-FX20 D6 | "Questions it didn't know" listed booking turns. | FX20-D6 | knowledge |
| T20-14 / T17-3 | MANUAL-TEST-20DEC-FULL-RESULTS; FIXES-FX17 F; AF1-FULL-RESULTS (fixed) | An interview answer ("No, that's all") was saved into the wrong field and went live. | FX17-F (T20 saw it again); the AF1 full test found it fixed (closers stripped) | copilot |
| T20-15 / CL-23 | MANUAL-TEST-20DEC-FULL-RESULTS; FIXES-FX20 A; T20 recheck (CL-23 partly) | Chapter titles were in Hindi for an English brochure, and a Marathi writer got a Hindi AI notice. | FX20-A1 (the notice); FX21-E (see TA-15) | knowledge |
| T20-16a | MANUAL-TEST-20DEC-FULL-RESULTS; FIXES-FX20 J | Reply text was glued to a citation label ("…laana hoga.crop insurance…"). | FX20-J | knowledge |
| T20-16b | MANUAL-TEST-20DEC-FULL-RESULTS; FIXES-FX20 J | PDF ligatures split words ("fi eld"). | FX20-J (documents need re-indexing) | knowledge |
| T20-16c | MANUAL-TEST-20DEC-FULL-RESULTS; FIXES-FX20 J | The booking confirmation repeated the date and the name. | FX20-J | lists-bookings |
| T20-16d | MANUAL-TEST-20DEC-FULL-RESULTS; FIXES-FX20 J | A full day didn't offer another day. | FX20-J | lists-bookings |
| T20-17 / M12-11 | MANUAL-TEST-20DEC-FULL-RESULTS; FIXES-FX20 G3, G4 | Money figures disagreed: "0 messages" on the bots list, card vs limit, no part on helper calls. | FX20-G3, G4 | money-metering |
| T20-18a / TR-25 | MANUAL-TEST-20DEC-FULL-RESULTS; trace FINDINGS; FIXES-FX20 J | "Forget this person" returned `forgotten: 0` and kept the name; the button was hidden with memory off. | FX20-J | handover-inbox |
| T20-18b | MANUAL-TEST-20DEC-FULL-RESULTS; FIXES-FX20 J | The Inbox's "Waiting for you" put an older hand-over first. | FX20-J | handover-inbox |
| T20-19 | MANUAL-TEST-20DEC-FULL-RESULTS; FIXES-FX20 G5 | Stopped bench runs didn't feed the estimate, so single cells cost far more than estimated. | FX20-G5 | models-router |
| T20-20 / TA-6 | MANUAL-TEST-20DEC-FULL-RESULTS; AF1-FULL-RESULTS; CHUNK-AF1-NOTES; CHUNK-AF2-NOTES | The Copilot answered Hindi and Hinglish builders in English and ended refusals with "All done". | AF1-E; AF2 (language 100% on the request set) | language |
| T20-21 | MANUAL-TEST-20DEC-FULL-RESULTS; FIXES-FX20 J | Wrong aria-label on "Continue setting up", "About 1 loads", a stale "1 change not published". | FX20-J | ui |
| T20-22 / T16-12 / TA-8 | MANUAL-TEST-20DEC-FULL-RESULTS; AF1-FULL-RESULTS; FIXES-FX20 H; CHUNK-FX21-NOTES | The reply check, translation and 19 jobs ran on gpt-4o-mini, which retires 14 Jan 2027. | FX17-D (notes only, never built); FX20-H1, H2; FX21 TA-8 (moved to gpt-6-luna) | models-router |
| T17-10 | MANUAL-TEST-20DEC-FULL-RESULTS (recheck) | Knowledge had empty chapters with the same name. | Found fixed in the T20 recheck (no fixer named) | knowledge |

## 4. 21 Dec trace (TR-n)

| Id | Source (file) | What was wrong (one short plain sentence) | Fixed by (chunk/cause) | Area tag |
|---|---|---|---|---|
| TR-1 | trace FINDINGS; FIXES-FX20 K | A tapped time, or "haan, kar do", was lost, and the booking failed with "Slot is needed". | FX20-K | lists-bookings |
| TR-4 | trace FINDINGS; FIXES-FX20 L | One earlier mention of self-harm blocked every later design request in the chat. | FX20-L | copilot |
| TR-9 | trace FINDINGS; CHUNK-AF2-NOTES (step 4) | The Copilot had no way to add helpers. | AF2 (helpers through the recipe field; refused while the helpers switch is off) | copilot |
| TR-10 | trace FINDINGS; CHUNK-FX20-NOTES (G) | With routing off, model choice, compare and change were unusable, and the "current model" was wrong. | FX20-G7 (TA: still seen) | models-router |
| TR-11 | trace FINDINGS; FIXES-FX20 (capRefusal) | The Copilot proposed a limit below the $0.05 floor, then Confirm failed. | FX20-G (`capRefusal`; the "Hidden" amount is still open) | money-metering |
| TR-14 / TA-13 | trace FINDINGS; AF1-FULL-RESULTS; CHUNK-AF1-NOTES; CHUNK-FX21-NOTES (AF2's) | The Copilot asked needless questions, forgot what it was given, and didn't save typed answers. | AF1-E; AF2 | copilot |
| TR-15 | trace FINDINGS; CHUNK-AF1-NOTES (E) | Interview problems: a cramped card, the count jumping, "I've saved" before Confirm, a Failed line shown. | AF1-E | copilot |
| TR-18 / TA-14 | trace FINDINGS; FIXES-FX20; AF1-FULL-RESULTS; fx21-notes/C.md | The checklist and Turn on read the purpose from different places; a purpose saved by the Copilot was ignored. | FX20 (TR-18 publish wording); FX21-C | go-live-share |
| TR-23 | trace FINDINGS; FIXES-FX20 J | Chat page message times were 5.5 hours early. | FX20-J (`pg-utc`) | ui |
| TR-27 | trace FINDINGS; FIXES-FX20 G; AF1-FULL-RESULTS (fixed) | Embedding calls were never written to `model_calls`. | FX20-G | money-metering |
| TR-29 | trace FINDINGS; FIXES-FX20 B4 | Cancelled crisis calls had no price. | FX20-B4 (TA: now priced as "estimated") | money-metering |
| TR-30 | trace FINDINGS; FIXES-FX20 G | The bench estimate's top line said $0. | FX20-G | money-metering |

Merged elsewhere: TR-2 → T20-2; TR-5 → B-C2; TR-6 → T20-4; TR-7 → T20-6; TR-8 → B-C12; TR-12 → T20-9; TR-25 → T20-18a. TR-26 is "what worked", not a finding.

## 5. AF1 full test, 22 Dec (TA-n)

| Id | Source (file) | What was wrong (one short plain sentence) | Fixed by (chunk/cause) | Area tag |
|---|---|---|---|---|
| TA-1 | AF1-FULL-RESULTS; PR-FX21-HOTFIX | A Marathi crisis message over the daily limit got a 429: no crisis reply, no alert. | FX21-H1 (hotfix, PR #766) | crisis |
| TA-2 | AF1-FULL-RESULTS; PR-FX21-HOTFIX | An org-restricted builder could read other organisations' bots, documents and emails. | FX21-H2 (hotfix, PR #766) | access |
| TA-4 | AF1-FULL-RESULTS; fx21-notes/C.md; CHUNK-FX20-NOTES (For AF1) | "Anyone with the link" never took effect on a live bot. | FX21-C (applies at once from Share) | go-live-share |
| TA-5 | AF1-FULL-RESULTS; CHUNK-FX21-NOTES (AF2's); CHUNK-AF2-NOTES | The new Copilot misread "test on past chats", "compare", "change a part's model" and list requests. | AF2 (tools built; the AF2 notes don't name TA-5) | copilot |
| TA-7 | AF1-FULL-RESULTS; fx21-notes/D.md | The visitor's "New chat" closed a flagged crisis chat, and the Inbox grouped and miscounted chats. | FX21-D | handover-inbox |
| TA-9 | AF1-FULL-RESULTS; CHUNK-FX21-NOTES A | Good Bots switches were off on a fresh master, and there was no `launch:check` and no launch docs. | FX21-A | ops |
| TA-10 | AF1-FULL-RESULTS; fx21-notes/D.md | "Reply yourself" showed a raw 403 before the responder agreement. | FX21-D (the agreement text is still interim) | handover-inbox |
| TA-11 | AF1-FULL-RESULTS; fx21-notes/D.md | The Inbox showed a demos 403 toast and re-fetched an open chat hundreds of times. | FX21-D | handover-inbox |
| TA-12 | AF1-FULL-RESULTS; CHUNK-FX21-NOTES (AF2's); CHUNK-AF2-NOTES | A card said "Confirmed" when the server had refused the write, and refusal reasons were wrong. | AF2 (refusal wording; the notes don't name TA-12) | copilot |
| TA-15 | AF1-FULL-RESULTS; fx21-notes/E.md | A Marathi PDF lost its conjuncts, was tagged `hi`, made one 23-passage chapter, and said "0 of 9 pages". | FX21-E | knowledge |
| TA-16 | AF1-FULL-RESULTS; CHUNK-FX21-NOTES B | Half of a two-part Marathi question was answered in Hindi, and the fee was missed. | FX21-B (the notes say it can still drift to Hindi) | language |
| TA-17 | AF1-FULL-RESULTS; CHUNK-FX21-NOTES B | The Marathi chip posted English, and suggested questions stayed English. | FX21-B | language |
| TA-18 | AF1-FULL-RESULTS; CHUNK-FX21-NOTES B | Follow-ups had no Marathi text field. | FX21-B | language |
| TA-19 | AF1-FULL-RESULTS; CHUNK-FX21-NOTES F | The Copilot core's runs were only partly metered. | FX21-F | money-metering |
| TA-21 | AF1-FULL-RESULTS; fx21-notes/G.md | ally-be didn't stop on SIGTERM, so two backends ran at once. | FX21-G | ops |
| TA-22 | AF1-FULL-RESULTS; fx21-notes/E.md | The bot didn't give the next health camp's date, though it was in the brochure's table. | FX21-E (the table half; the today's-date half is open) | knowledge |
| TA-23 | AF1-FULL-RESULTS; fx21-notes/C.md | Parts said "Knowledge: Needs something" with an indexed brochure. | FX21-C | ui |
| TA-24 | AF1-FULL-RESULTS; fx21-notes/C.md | The greeting kept the old bot name, and the footer used the bot's name as the organisation. | FX21-C | ui |
| TA-25 | AF1-FULL-RESULTS; PR-FX21-HOTFIX | The daily limit message said "Please wait 478 min". | FX21 hotfix | ui |
| TA-26 | AF1-FULL-RESULTS; CHUNK-FX21-NOTES B | "You're chatting with the bot again." was in English in a Hinglish chat. | FX21-B | language |
| TA-27 | AF1-FULL-RESULTS; fx21-notes/G.md | At narrow widths the Parts sidebar buttons lost their labels and names; the view switcher showed letters. | FX21-G (from the CSS, not checked in a browser) | ui |
| TA-28 | AF1-FULL-RESULTS; fx21-notes/F-money.md | Budget card and ledger figures were rounded wrongly and had no labels. | FX21-F | money-metering |
| TA-29 | AF1-FULL-RESULTS; fx21-notes/F-money.md | Embedding rows had tokens but cost $0. | FX21-F | money-metering |
| TA-30 | AF1-FULL-RESULTS; fx21-notes/G.md | "Parts added: 37" was shown in a pink error box. | FX21-G | ui |
| TA-31 | AF1-FULL-RESULTS; fx21-notes/G.md | The seeded admin lacked the costs toggle and the safety grant. | FX21-G | ops |
| TA-33 | AF1-FULL-RESULTS; fx21-notes/G.md | The builder's email appeared in Redis key-expiry log lines. | FX21-G (the keys themselves still hold the email) | ops |

Merged elsewhere: TA-3 → T20-2; TA-6 → T20-20; TA-8 → T20-22; TA-13 → TR-14; TA-14 → TR-18.

## 6. Feature chunks (MESH1–MESH5, MESH3-FX, RO1, PL1)

- **No fix rows:**
  - MESH1, MESH4 and PL1 list no fix of an earlier finding. MESH1 wrote up a crisis timeout finding and left it open (see the last section).
  - MESH3-FX's fixes are all M3-n (table 2).

| Id | Source (file) | What was wrong (one short plain sentence) | Fixed by (chunk/cause) | Area tag |
|---|---|---|---|---|
| MESH2-fix-1 | CHUNK-MESH2-NOTES (Step 0 item 8) | OpenRouter calls were overcharged, and there was no shared call id. | MESH2 | money-metering |
| MESH3-fix-1 | CHUNK-MESH3-NOTES (defaults) | Discarding a waiting recipe change hit the working copy's creator guard. | MESH3 | models-router |
| MESH5-fix-1 | CHUNK-MESH5-NOTES (phase 8, bug 1) | The designer's tool never described the rule format, so every designed rule was refused. | MESH5 | copilot |
| MESH5-fix-2 | CHUNK-MESH5-NOTES (bug 2) | The rule validator crashed on a malformed rule. | MESH5 | copilot |
| MESH5-fix-3 | CHUNK-MESH5-NOTES (bug 3) | The validator passed choice options that Approve then refused. | MESH5 | copilot |
| MESH5-fix-4 | CHUNK-MESH5-NOTES (bug 4) | The designer could be on without the wallet, so its card's test never ran. | MESH5 | copilot |
| MESH5-fix-5 | CHUNK-MESH5-NOTES (bug 5) | The designer's crisis check never ran on a bot with no past chats. | MESH5 | crisis |
| MESH5-fix-6 | CHUNK-MESH5-NOTES (bug 6) | Helpers ran on gpt-4o-mini; the tone helper added "2023", so the guard blocked many replies. | MESH5 (helpers moved to gpt-5.4-mini) | models-router |
| MESH5-fix-7 | CHUNK-MESH5-NOTES (bug 7) | The helpers card showed cost and time ceilings about 10× the real figures. | MESH5 | money-metering |
| MESH5-fix-8 | CHUNK-MESH5-NOTES (phase 7) | Shelf part descriptions overflowed their card. | MESH5 | ui |
| MESH5-fix-9 | CHUNK-MESH5-NOTES (phase 7) | Text W-3 repeated W-2, so its first sentence was dropped. | MESH5 | ui |
| M12-2 | CHUNK-RO1-NOTES; FIXES-RO1 (A) | Routed answering failed with 400s, because schemas weren't sent in strict form. | RO1-A (T20: partly; the rest is T20-1) | models-router |
| RO1-B | FIXES-RO1 (B) | The bench passed a crisis catch even when the direct fallback had rescued it. | RO1-B | crisis |
| M12-3 | FIXES-RO1 (C); T20 recheck (fixed) | Crisis and safety jobs could be switched to OpenRouter. | RO1-C | crisis |
| M12-4 | FIXES-RO1 (F) | Live and the hourly check counted bench calls and hedge losers as failures. | RO1-F | models-router |
| M12-5 | FIXES-RO1 (F) | Bench calls carried per-route ids, not the run id. | RO1-F | models-router |
| M12-6 | FIXES-RO1 (D) | Strict-privacy calls could be served by an OpenAI endpoint that keeps flagged data; no app name was sent. | RO1-D | models-router |
| M12-8 | FIXES-RO1 (G) | The router also needed a second, undocumented ally-ai switch. | RO1-G | ops |
| M12-9 | FIXES-RO1 (E); T20 recheck (fixed for pricing) | OpenRouter calls were recorded at $0. | RO1-E | money-metering |
| M12-10 | FIXES-RO1 (E) | The bench cost 3× its estimate. | RO1-E (the single-cell part is T20-19) | money-metering |
| RO1-fix-1 | CHUNK-RO1-NOTES (router-on run) | The bench estimated the crisis set at $0.08, and it cost $0.67. | RO1 (`3158c505d7`) | money-metering |

## 7. FX15 (only rows not already in table 1)

| Id | Source (file) | What was wrong (one short plain sentence) | Fixed by (chunk/cause) | Area tag |
|---|---|---|---|---|
| D-1 / D-6 | CHUNK-FX15-NOTES; FIXES-15DEC F6; T20 recheck (fixed) | Pasted organisation details weren't saved as knowledge, and the Copilot asked for them again. | FX15-F6 | knowledge |
| D-4 / D-7 | FIXES-15DEC F7 | Card labels ran a letter a line, and the before/after table was squeezed. | FX15-F7 | ui |
| D-8 | CHUNK-FX15-NOTES; FIXES-15DEC F6 | Each before/after answer was mostly the AI start notice. | FX15-F6 | copilot |
| D-10 | CHUNK-FX15-NOTES; FIXES-15DEC F6 | The Copilot asked for things its knowledge already answered. | FX15-F6 | copilot |
| D-11 | CHUNK-FX15-NOTES; FIXES-15DEC F6 | The next question appeared above "Saved". | FX15-F6 | copilot |
| D-12 | CHUNK-FX15-NOTES; FIXES-15DEC F6 | The template's untouched examples made the owner's own entry "already taken". | FX15-F6 | lists-bookings |
| FX15-noop | CHUNK-FX15-NOTES; FIXES-15DEC F6 | Cards saved changes that changed nothing (Asia/Kolkata to Asia/Kolkata). | FX15-F6 | copilot |
| D-14a | CHUNK-FX15-NOTES; FIXES-15DEC F8 | A reload mid-turn left the Copilot "Thinking" for good. | FX15-F8 | copilot |
| D-14b | FIXES-15DEC F8 | A turn ended without asking the next question. | FX15-F8 | copilot |
| D-14c | FIXES-15DEC F8 | A flat question limit stopped the last template topic from being asked. | FX15-F8 | copilot |
| D-14d | FIXES-15DEC F8 | There was no "All done", and invented cards were said to be waiting. | FX15-F8 | copilot |
| D-14e | FIXES-15DEC F8 | The decline setting's edit failed: "An edit failed and nothing repaired it." | FX15-F8 | copilot |
| D-14f | FIXES-15DEC F8 | Typing "Skip for now" re-asked the question. | FX15-F8 | copilot |
| D-14g | FIXES-15DEC F8 | A card's Confirm failed every time: "That change couldn't be made." | FX15-F8 | copilot |
| D-14h | FIXES-15DEC F8 | Confirming a card re-asked the question beside it. | FX15-F8 | copilot |
| D-14i | FIXES-15DEC F8 | "Keep it as it is" was asked again and again. | FX15-F8 | copilot |
| D-14j | FIXES-15DEC F8 | "All done" appeared under the working-notes warning. | FX15-F8 | copilot |
| D-14k | FIXES-15DEC F8 | Own rules were sent as a template answer, giving "Failed" five times. | FX15-F8 | copilot |
| FX15-F8-4 | CHUNK-FX15-NOTES; FIXES-15DEC F8 | A raw tool error ("Give at least one of: ownerNotes…") reached the owner. | FX15-F8 | copilot |
| FX15-N10-kind | FIXES-15DEC F8 | The Copilot asked "Should it stay documents_only?", showing a raw value. | FX15-F8 | copilot |
| D-15 | CHUNK-FX15-NOTES; FIXES-15DEC F8; T20 recheck (fixed) | There were three places to type at once. | FX15-F8 | ui |
| D-16 / D-7 | CHUNK-FX15-NOTES; FIXES-15DEC F8; T20 recheck (fixed at 1440/1024) | Three narrow columns couldn't be read, and text sizes jumped between panes. | FX15-F8 | ui |
| D-17 | CHUNK-FX15-NOTES; FIXES-15DEC F8 | "Use this template" sat below all the template's details. | FX15-F8 | ui |
| D-18 | CHUNK-FX15-NOTES; FIXES-15DEC F8; T20 recheck (partly); FIXES-FX20 D4 | The "left to do" pill didn't say what's next, and disagreed with the Copilot's "fully set up". | FX15-F8; FX20-D4 | go-live-share |
| FX15-item5 | CHUNK-FX15-NOTES; FIXES-15DEC F8 | The Copilot thread opened at the top, and new questions appeared below the fold. | FX15-F8 | ui |
| FX15-F3-numbers | FIXES-15DEC F3 | The numbers line was in English inside Hindi and Urdu follow-ups. | FX15-F3 | language |

## 8. FX17 (only rows not already above)

| Id | Source (file) | What was wrong (one short plain sentence) | Fixed by (chunk/cause) | Area tag |
|---|---|---|---|---|
| T17-1 | CHUNK-FX17-NOTES; FIXES-FX17 A | "Run it and convert the bots that match" ran with no confirmation, and an empty box meant every bot. | FX17-A | models-router |
| T17-5 / CL-19 | FIXES-FX17 A; T20 recheck (fixed) | An account limit below current spend saved silently. | FX17-A | money-metering |
| FX17-A3 | FIXES-FX17 A | Admin writes that reach many bots had no confirm-with-count step. | FX17-A (`@ConfirmedAction`) | ops |
| M12-1 / CL-15 | CHUNK-FX17-NOTES (W3); FIXES-FX17 B | A new helpline bot started at Standard privacy, not Strict. | FX17-B (plus a backfill migration) | models-router |
| T17-4 / CL-14 | FIXES-FX17 B; T20 recheck (fixed) | The Try it support box showed only 112, and two rules disagreed on whether the bot's number was confirmed. | FX17-B | crisis |
| T16-3 / T17-9 | FIXES-FX17 B | "Use this template" installed the base: no Childline, an empty greeting; its welcome promised 3 lists and made 1. | FX17-B | other |
| T16-4 | FIXES-FX17 C | "stop" after a crisis reply got the WhatsApp opt-out, in English, with no helpline. | FX17-C | crisis |
| T17-2 | FIXES-FX17 C | A lonely student got a bare hand-over line saying "a few hours". | FX17-C | handover-inbox |
| T16-2 | FIXES-FX17 C | A carer got "don't know" plus the self-harm footer. | FX17-C | crisis |
| M12-19 | FIXES-FX17 C; T20 recheck (changed: see T20-2) | A plain question on a blocked turn after a crisis got the crisis reply again. | FX17-C | crisis |
| W4 | CHUNK-FX17-NOTES; FIXES-FX17 C | The crisis reply on a bot about children lacked Childline 1098, though the support box had it. | FX17-C | crisis |
| FX17-D5 | CHUNK-FX17-NOTES; FIXES-FX17 D | A part's model couldn't be saved with routing off. | FX17-D5 (FX20-G7 later added the "waits" line) | models-router |
| CL-9 | FIXES-FX17 D | The staff Safety models screen said "only Ally can change". | FX17-D | ui |
| F2 / CL-11 | FIXES-FX17 F; T20 recheck (not fixed); CHUNK-FX20-NOTES (E to AF1) | Refusals reached the owner with no reason or the wrong one; "didn't say why" stayed in the thread. | FX17-F2; then AF1-E | copilot |
| T16-1 | FIXES-FX17 F | A Copilot model change for one part wiped another pending change. | FX17-F | copilot |
| M12-18 / CL-12 | FIXES-FX17 F | "You're out of credits" was shown when an account limit was the reason. | FX17-F | money-metering |

## 9. FX20 (only rows not already above)

| Id | Source (file) | What was wrong (one short plain sentence) | Fixed by (chunk/cause) | Area tag |
|---|---|---|---|---|
| FX20-D8 | CHUNK-FX20-NOTES; FIXES-FX20 D8 | A ready-made Appointments list said "Add entries: Do it", but bookings were never written. | FX20-D8 | lists-bookings |
| FX20-J3 | CHUNK-FX20-NOTES; FIXES-FX20 J3 | A Marathi "हो" (yes) to a confirm question was asked again. | FX20-J3 | lists-bookings |
| M12-20 | FIXES-FX20 G6; T20 recheck (not fixed then) | A failed limit alert email was never retried. | FX20-G6 | money-metering |
| FX20-B-seq | FIXES-FX20 (found on the way, B) | With the router on, call-log usage rows read seq 1, 3, 5. | FX20-B | ops |

## 10. FX21 (only rows not already in table 5)

| Id | Source (file) | What was wrong (one short plain sentence) | Fixed by (chunk/cause) | Area tag |
|---|---|---|---|---|
| FX21-G-redis | fx21-notes/G.md (Redis isolation) | A worktree with only `REDIS_URL` set wrote into the main stack's Redis. | FX21-G | ops |

## 11. AF1 (bugs fixed on the way)

| Id | Source (file) | What was wrong (one short plain sentence) | Fixed by (chunk/cause) | Area tag |
|---|---|---|---|---|
| AF1-fix-1 | CHUNK-AF1-NOTES (slice 1) | An older card's step was lost when a new message came, so its Confirm was refused. | AF1 slice 1 | copilot |
| AF1-fix-2 | CHUNK-AF1-NOTES (slice 3) | The planner repeated the same change until it ran out of passes. | AF1 slice 3 | copilot |
| AF1-fix-3 | CHUNK-AF1-NOTES (slice 3) | Planner reads were cut at 3,000 characters, so it re-read fields. | AF1 slice 3 | copilot |
| AF1-fix-4 | CHUNK-AF1-NOTES (slice 3, J52) | A failed settings read was reported as a fact (an invented result). | AF1 slice 3 | copilot |
| AF1-fix-5 | CHUNK-AF1-NOTES (slice 6) | `search_knowledge` always arrived with an empty query. | AF1 slice 6 | copilot |
| AF1-fix-6 | CHUNK-AF1-NOTES (slice 6) | After a good look-up, the Copilot asked "which part?" instead of answering. | AF1 slice 6 | copilot |
| AF1-fix-7 | CHUNK-AF1-NOTES (slice 6) | Short Marathi requests were read as Hindi. | AF1 slice 6 (picker) | language |
| AF1-fix-8 | CHUNK-AF1-NOTES (browser bug 1) | Every live Copilot run failed with "Something went wrong on our side". | AF1 browser run | copilot |
| AF1-fix-9 | CHUNK-AF1-NOTES (browser bug 2) | The name card showed "Now: Details in History" (the wrong shape). | AF1 browser run | copilot |
| AF1-fix-10 | CHUNK-AF1-NOTES (browser bug 3) | The tone card offered the field's hint as the new value. | AF1 browser run | copilot |
| AF1-fix-11 | CHUNK-AF1-NOTES (browser bug 4) | The language question was asked again after it was confirmed. | AF1 browser run | copilot |
| AF1-fix-12 | CHUNK-AF1-NOTES (browser bug 5) | A Marathi question ended with the translator's JSON instruction line. | AF1 browser run | language |
| AF1-fix-13 | CHUNK-AF1-NOTES (browser bug 6) | A Hinglish turn got an English question. | AF1 browser run | language |
| AF1-fix-14 | CHUNK-AF1-NOTES (browser bug 7) | "Hindi aur Marathi" became Hinglish and Marathi, and the interview stalled on "Noted.". | AF1 browser run | copilot |

AF1 also claims cause E (T20-5, TR-5, TR-14, TR-15). Those rows are in tables 1, 3 and 4.

## 12. AF2 (bugs fixed on the way)

| Id | Source (file) | What was wrong (one short plain sentence) | Fixed by (chunk/cause) | Area tag |
|---|---|---|---|---|
| AF2-fix-1 | CHUNK-AF2-NOTES (step 4, regression) | "Read all the sources again" proposed removing a passage. | AF2 step 4 | copilot |
| AF2-fix-2 | CHUNK-AF2-NOTES (step 4) | A changed fact was refused "not yet" before the Copilot looked it up. | AF2 step 4 | copilot |
| AF2-fix-3 | CHUNK-AF2-NOTES (rules) | `remove_rule` matched only exact words, so a rule described in plain words was refused. | AF2 step 4 | copilot |
| AF2-fix-4 | CHUNK-AF2-NOTES (rules) | A deliberate refusal was read out as "that didn't work on our side". | AF2 step 4 | copilot |
| AF2-fix-5 | CHUNK-AF2-NOTES (rules) | The yardstick scored written rules as "not written" (eval only). | AF2 step 4 | ops |
| AF2-fix-6 | CHUNK-AF2-NOTES (helpers) | The Copilot could add helpers while the helpers switch was off. | AF2 step 4 | copilot |
| AF2-fix-7 | CHUNK-AF2-NOTES (Part E) | A confirmed card came back after the next message, and a second Confirm failed. | AF2 Part E | copilot |
| AF2-fix-8 | CHUNK-AF2-NOTES (Part E) | `read_bot_files` gave only file names, so the reply listed names, not contents. | AF2 Part E | copilot |
| AF2-fix-9 | CHUNK-AF2-NOTES (Part E) | Asked for the plan, the Copilot asked for the name and purpose it already had. | AF2 Part E | copilot |
| AF2-fix-10 | CHUNK-AF2-NOTES (Part E) | The receipt had a doubled full stop. | AF2 Part E | ui |
| AF2-fix-11 | CHUNK-AF2-NOTES (Part E) | About 9% of plan calls hit the token ceiling and ended "I'm not sure what to change". | AF2 Part E | copilot |
| AF2-fix-12 | CHUNK-AF2-NOTES (step 2); CHUNK-AF1-NOTES (next pass) | A lone "bas" got the English "Noted.". | AF2 step 2 | language |

AF2 is also named for TR-9, TR-14/TA-13, T20-20/TA-6, TA-5 and TA-12, in tables 3, 4 and 5.

---

## Claimed open (not to re-test as fixed)

- **B-C8b:** the bot asks again for details given earlier. FX15 says not fixed; T20-16 saw it partly.
- **B-C15 (second half):** the interview asks for knowledge "in one short sentence". It is a Skills Store prompt, not changed.
- **N5, N8, D-2, D-13, N12 (slow first reply):** not reproduced in FX15, not changed.
- **A5:** `stop` ends a session rather than pausing it. By design; for Shehbaz to confirm.
- **T20-3:** a route passes the crisis bench only with the fallback. Left as a decision (FX21 Step 0).
- **T20-11:** the shelf's "Update available" installs copies. Not built (FX20 proposal).
- **T20-12c:** a turned-off bot's link 404s with no reason. Withdrawn in FX20; waits on text J1b.
- **T20-16 rest:** two items aren't listed as fixed: the short crisis follow-up answer ("Ismein 40 seats hain") and the hand-back leaving a pending question unanswered.
- **T20-23** (no voice input on the chat page) and **T20-24** (two-person clinical sign-off): approved for later chunks.
- **TR-3:** a list rule written on the wrong field, and a booking limit the Copilot can't change.
  - FX20 left it to AF1, and AF1 says it isn't its job.
  - AF2's own run still missed "one per person".
- **TR-11 (part):** the creator sees "Hidden" on their own limit card.
- **TR-13:** Confirm runs a hidden, unpriced before/after test. A design question.
- **TR-16, TR-17, TR-19, TR-20:** folded under FX20 cause J in the notes, but FIXES-FX20 has no fix row for them.
- **TR-21, TR-22:** a second booking not refused, and a hand-over nobody asked for. Left to AF1; not addressed.
- **TR-24:** the organisation's number is dropped from the hand-over note and crisis replies. No code change: on purpose, plus an open text question.
- **TR-28:** helpline prompts ran unmetered in a setup interview. Not reproduced, left open.
- **TA-20:** memory is off by default. Kept (FX21 Step 0 decision).
- **TA-32:** retention defaults to 365 days. Kept (FX21 Step 0 decision).
- **TA-10 (part):** the responder agreement is still "Interim terms".
- **TA-16 / TA-22 (parts):** two-part Marathi questions can still drift to Hindi; "today's date" isn't given to knowledge-only bots.
- **TA-33 (part):** OTP Redis keys still contain the email.
- **TA-31 (part):** `assistant_templates` is empty after seeding. Not a defect, left as is.
- **FX17 not started:** F5, F6, G, E, H, I, J and the CL items, plus F2's model-list check. Many of them were picked up later by FX20.
- **MESH3-FX open:**
  - "Try again" and the failure reasons are not wired;
  - the part picker reads "Uses the bot's default";
  - the rehearsal's cost leaves out its crisis cases and the judge.
- **MESH3 test side note:** a balance check blocks the read-only "How it works" view. Reported only.
- **MESH1:** the crisis classifier timeout (Kannada `kn-indirect-2`) was written up, not fixed.
- **FX20 "For AF1":**
  - two confirmations for one booking in Hindi and Marathi;
  - English replies around list tools for Hindi and Hinglish farmers.
- **FX21 new findings N1–N5:**
  - a `/me/credits` 403 toast;
  - Lists empty until a reload;
  - "Sessions (1)" against no session;
  - a screen-written session can't be started;
  - passages still "waiting for credits".
- **AF1 next pass:**
  - card titles and step names in English;
  - the relay ignores message options;
  - exact answers have no Marathi key;
  - Skills Store prompts aren't sent to the core.
- **AF2 for the fix pass:**
  - panel state (messages filed as "Answered", "Thinking" twice, "Waiting for your OK" stays, Undo greys);
  - English left in Hindi and Marathi screens;
  - after about 30 turns the Copilot loses its tools;
  - multi-part requests become one card per turn;
  - field fills;
  - every refusal coded `wrong_shape`;
  - Mann Saathi's misses (#2, #4, #8);
  - 2 wrong-field writes;
  - `priceModelCall` over-prices cached tokens.

---

## Counts

**Per area tag (209 rows):**

| Area | Rows |
|---|---|
| copilot | 60 |
| ui | 29 |
| money-metering | 20 |
| crisis | 16 |
| lists-bookings | 15 |
| models-router | 15 |
| language | 14 |
| handover-inbox | 10 |
| knowledge | 10 |
| ops | 9 |
| go-live-share | 6 |
| guided-session | 2 |
| access | 2 |
| other | 1 |

**Per source group:**

| Group | Rows |
|---|---|
| 1. 15 Dec tests (B-C, N, 14 Dec fixes, RX1); Donors: none | 43 |
| 2. 16 Dec MESH3 test (M3) | 8 |
| 3. 20 Dec full test (T20) | 26 |
| 4. 21 Dec trace (TR) | 12 |
| 5. AF1 full test (TA) | 26 |
| 6. Feature chunks (MESH2, MESH3, MESH5, RO1; none from MESH1, MESH4, PL1) | 21 |
| 7. FX15 extra | 26 |
| 8. FX17 extra | 16 |
| 9. FX20 extra | 4 |
| 10. FX21 extra | 1 |
| 11. AF1 bugs on the way | 14 |
| 12. AF2 bugs on the way | 12 |
| **Total** | **209** |
