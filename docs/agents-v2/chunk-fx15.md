# Chunk FX15 — Root causes of the 15 Dec test findings (15 Dec 2026)

> Brief for Claude Code. 28 findings from three manual test runs on 15 Dec: `MANUAL-TEST-15DEC-NANHE-KADAM-RESULTS.md` (N1–N12, the guided session), `MANUAL-TEST-15DEC-B-C-RESULTS.md` (B-C1–B-C16, waiting list, workshops, public page), and the plan `MANUAL-TEST-15DEC-FLOWS.md`. Read those, then `CONTEXT.md`, `chunk-rx1.md` and `RX1-REPORT.md` (the method and the risk policy table), `FIXES-14DEC.md` (what was patched yesterday), `CHUNK-SS1-NOTES.md` (sessions), `CHUNK-TE1-NOTES.md` (lists, rules, the question counter), `CHUNK-OX1-NOTES.md` (the Copilot, its tools, the claims check), then this file.
> **Where:** own worktree from up-to-date master, branch `fix/agents-v2-fx15`, own database and ports, off Docker. Tag commits `[FX15]`.
> **Master is protected.** One commit per cause, one PR per family below, opened with `gh` in the order given. Shehbaz merges. Never merge, never force-push.
> **Works straight through.** One finding at a time: reproduce, read the logs, fix at the cause, commit, next. No report stop before fixing.
> **Only pauses for:** (1) new or changed crisis wording, helpline numbers or child-safety text (shown in English, Hindi and Hinglish); (2) a database migration; (3) a change to a Skills Store prompt (with before/after eval numbers). Everything else: fix, test, commit, carry on.
> **Never relaxed:**
> - Crisis replies, the keyword backstop and the safety floor never get weaker. The crisis suite and the RX1 risk set pass 3 of 3 in every language after every family, with the held-out quarter untouched.
> - Crisis wording is fixed text Shehbaz approves; the model never writes it.
> - Code decides, the model talks: limits, counts, which list to read, when a session continues or stops are decided in code.
> - No ids, JSON, codes, tool names or the model's own reasoning on any screen.
> - Don't touch MESH files (`ally-be/src/llm/`, the router, `model_calls`, cost reports, Models & routing) or another session's worktree.

## 1. The outcome

Every finding is traced to the place it comes from and fixed there, so the same kind of problem can't come back somewhere else. Where yesterday's fix was a patch (a word list, one list's field), it is replaced by a fix at the source. Each family ends with its findings re-tested in the browser and a test that fails without the fix.

**What "fixed at the source" means here:**
- Find the **one decision** in the code that produced the wrong behaviour (the function, the prompt rule, the data shape), not the screen where it showed.
- List **every other place** the same decision is used. Fix those too, or say why not.
- If two causes are possible, **test both** and keep the one the numbers support (RX1 method).
- Add the test **at the level of the cause** (the decision), plus one end-to-end case per finding.
- A word list, a special case for one template, or a one-off string replacement is a patch. Use one only if the cause can't be reached, and say so in the commit.

## 2. The findings, grouped by likely cause

The groups are a starting guess. Regroup as the logs show the real causes.

### F1. What happens after a risk reply (safety: Stop 2 applies)
| Finding | Seen |
|---|---|
| N1 | After a risk reply the chat is stuck: every message gets "If that changes, 14416 and 112…"; it offers to start again, then "start again" brings back the full crisis reply, in English |
| N6 | After a child-protection reply (1098), the follow-ups give 14416 and 112 and drop 1098 |
| N4 | A self-harm footer (or, another time, a Childline footer) under the first step of an ordinary session |
| N3 | "kisi insaan se baat karni hai" mid-session hands over with "a few hours" and no number, while the session's ending promises "write talk to a person and I'll tell you who you can contact" (open P14) |
| B-C16 | The public page's "If you need support now" box has 112 and 14416, not 1098 or the organisation's number, on a parents-of-children bot |
| Decision | A parent's plan to withhold food as punishment got the child-protection reply and stopped the session. Bring Shehbaz the options with what RX1's policy table says |

Likely cause to check first: the conversation state after a risk reply (RX1's state machine) doesn't carry *which* reply family was given or the session's own state, and the footer and support box read the safety pack, not the reply family or the bot's audience.

### F2. How a guided session runs
| Finding | Seen |
|---|---|
| N2 | Plan safety missed "main poori raat jaag ke… khud nahi soungi" (cutting her own sleep) in Hinglish |
| N8 | After a side question mid-session, the session doesn't return to its step |
| N5 | Asking for the session gets "I don't have that information" first, then the session |
| N9 | "Your own rules" had no effect: told "I only have 2 minutes", it started the 15-minute session |
| A5 note | `stop` ends the session (with a recap) rather than pausing; `what next` can't resume. Confirm this is the intended design and that the texts say so |

Likely cause: the session step and the answer step are two paths; side questions, the start, and owner rules go through the answer path without the session's state.

### F3. Language and script
| Finding | Seen |
|---|---|
| N7 | Session steps in English for a parent writing Hinglish, although the screen says Hindi and Hinglish versions are used; crisis buttons in English |
| B-C6 | The confirm card switched to Devanagari in a Hinglish chat, buttons too, and showed a raw "hi"; on another bot the question in Devanagari with Latin buttons, then English |
| B-C11 | Gendered Hindi: "le sakta hoon", "nahi bata sakta" (TE1 decided gender-neutral) |

Likely cause: `hi` and `hi-Latn` are treated as one language in some places (cards, buttons, session versions), and the language is decided per message by different parts. RX1 added one language registry: check every path uses it, and that the bot's Languages setting (Nanhe Kadam's says English only) matches what it promises.

### F4. Lists: reading them, asking for them, saving to them
| Finding | Seen |
|---|---|
| B-C1 | The workshops bot answered "fees and date?" and "what's coming up?" from the typed text and said the fee isn't listed; it read the Events list only when registering (same as 11 Dec S1-2) |
| B-C8 | Asks for name and phone in one question, against the template's "one question at a time"; asks again for details given earlier in the chat |
| B-C7 | "best time weekday after 4pm" saved as "afternoon" in Appointment requests. Yesterday's fix (P17) added a free-text field to the callback list only |
| B-C9 | After joining the waiting list it never says "it isn't an appointment yet", which the template's list instruction promises |
| B-C10 | A correct no-diagnosis reply marked "It didn't know this one" with "Add a fact" |
| B-C13 | The Events form has one start time and no end time or second day |

Likely causes: list lookup is a tool the answer step doesn't choose for questions (only for writes); list instructions aren't in the prompt where the confirm text is written; a time-of-day choice field loses the person's words in every list that has one; the "didn't know" filing reads the reply shape, not whether a refusal was the right answer.

### F5. The Copilot's words and honesty
| Finding | Seen |
|---|---|
| B-C2 | "I've opened Events for you, with the 4 workshop entries filled in": nothing was opened, Events had 0 rows. Yesterday's fix (13) extended a verb list |
| B-C3 | Internal notes shown to the owner: "Failed · A step — That question isn't in this example", "Nothing changed: the latest message repeated…", "I've noted that the author didn't see that turn, so I need to finish cleanly" |
| B-C5 | "I've noted the clinic details… they settle the knowledge step", with nothing saved |
| B-C14 | "Mental health safety safety pack"; "try it on the right" (Preview is on the left); "What it aims for: booking"; card notes "The author asked… something the assistant knows" |
| N10 | Raw values on owner screens: "{name}" in the session preview, "session" under What it is for, a language code asked for ("en or hi"); the Donors and volunteers template preview shows "enquiry_left" under What it aims for |

Likely cause: the Copilot's reply is checked by words, not against the tool results of that turn; fields meant for the model (notes, reasons, "the author") are rendered to the owner; RX1's leak scanner checks ids and JSON, not reasoning text.

### F6. The setup interview
| Finding | Seen |
|---|---|
| B-C4 | Stalls after a knowledge card is confirmed: no next question, no Resume button |
| B-C15 | Numbering starts at "question 2 of 5"; asks for knowledge "in one short sentence" |
| B-C12 | "Blocks going live: Its safety rules don't match its subject — Health or money questions get the wrong rules" on an arts workshop bot |

### F7. Screens and speed
| Finding | Seen |
|---|---|
| N11 | In the split layout the Settings column is so narrow that notes wrap one or two words a line |
| N12 | One Undo on the latest session edit discarded all three unpublished session changes without saying so; the first reply took 45–60 s, later ones 4–16 s |

## 2b. Findings from the donors and volunteers test

Shehbaz is running `MANUAL-TEST-15DEC-DONORS.md`. His observations are added here as they come, grouped into the families above. Treat them like the rest.

| Finding | Seen | Family |
|---|---|---|
| D-1 | Pasting the organisation's details in the interview's "Something it knows" step gave a "First draft: 3 changes" card (What it is for, Instructions, Suggested questions) and **no knowledge passage**: the facts (UPI, 80G, no FCRA, ₹750 kit, warehouse) may not be saved as knowledge | F6 (with B-C5) |
| D-2 | The draft's **Instructions are doubled**: "Now" holds the template's paragraph with "{name}" and a second, reworded paragraph for MT Annapurna. A change should replace, not append | F5 |
| D-3 | **"{name}"** shown raw in the change card's Was and Now | F5 (with N10) |
| D-4 | The change card's layout breaks: the label "Instructions" wraps one or two letters per line and "Now :" runs vertically | F7 (with N11) |
| D-5 | **False claim:** "I can't do that from here, but I've opened Knowledge → knowledge for you, with the key facts about giving, tax, volunteers and contact details filled in." The Knowledge screen showed "Your good bot doesn't know anything yet"; nothing was filled in. Same cause as B-C2 | F5 (with B-C2) |
| D-6 | The Copilot **asks the owner to paste again** ("add the source or pasted text there") instead of saving the text it was given. The button reads "Open Knowledge → knowledge" (doubled, lower-case) | F5 / F6 |
| D-7 | With Settings open, the **Copilot column is about a third wide**: the before/after table wraps one word per line, "Worse" runs vertically, the question column reads "distr / ibuti / on". This is what Shehbaz meant by "parts not visible". Fine with Settings hidden | F7 (with N11, D-4) |
| D-8 | Every before/after answer repeats the full **AI notice paragraph**, so each cell is mostly the notice. Compare the answer text only | F5 |
| D-9 | After the text was added by hand, all 8 passages went into **one chapter, "Tax Information"** (UPI, warehouse, volunteers, phone included) | F4 / knowledge sorting |
| D-10 | The interview **asks what knowledge already answers**: "How can people give?" (question 1 of 9) right after the UPI/cheque/in-kind text was saved; the options are styles ("Spell out every way") not the facts | F6 |
| D-11 | **Order is confusing:** the next question card appears *above* the "Saved your answer" card, so the owner sees "Saved" at the bottom and has to scroll up to find what to do next | F6 / F7 |
| D-12 | Clicking "Use your recommendation" on question 2 showed **"Failed · A step — That method is already taken."** and the same question card again with two options highlighted. Raw internal error on the owner's screen (same family as B-C3) | F5 / F6 |
| D-13 | The Copilot thread loads slowly after a page reload (several seconds of empty pane) | F7 |
| D-14 | The Copilot **isn't proactive**: after a step it often stops without saying what to do next, forgets what was already given (asks again, asks for a re-paste), and the flow breaks (stalls, repeats a question, "Failed" lines) | F8 |
| D-15 | **Two or three inputs at once:** the question card's "Your own answer… Add", the main box ("Answer above, or say something else…") and "Add a document". The owner can't tell which one to use | F8 |
| D-16 | **The three-way split (Preview, Settings, Copilot) feels off:** sizes jump (some text very small, some very big), and columns get too narrow to read (with D-7, N11) | F8 |
| D-17 | Template page: the **Try it button is below the template's details**, so you have to scroll to find it | F8 |
| D-18 | Some details the flow needs are missing where you are (e.g. what's left to do, what was saved) and you have to hunt for them | F8 |

Passed on the same bot (Try it): "How can I give? Can I pay cash?" gave UPI, cheque, in-kind, no cash, warehouse and hours. The fake-caller question was told not to send money and given the official UPI only; the Dubai donor got the FCRA answer.

### F8. The Copilot's flow and the edit screen's layout (Shehbaz's observations, 15 Dec)

This family is a design fix, not one bug. Trace why the flow breaks first, then build to the picture below.

**What good looks like:**
1. **The Copilot always leads.** Every Copilot turn ends with exactly one clear next step ("Next: tell me your volunteer shifts — date, time, place, how many people") or "All done — try it on the left". Code keeps the setup plan and what's done (the same list behind "12 left to do"), not the model's memory. After a reload it picks up from that list with one line: "We were on shifts. Here's the question again."
2. **It never forgets.** Before it asks anything, it checks what's already saved (knowledge, lists, answers). If the answer is already there, it says "I already have this: UPI, cheque, rations. Right?" with Yes / Change. It never asks for a re-paste: pasted text is saved straight away as knowledge (with a card showing what was saved).
3. **One input.** One box at the bottom. When a question is open, the box answers it (placeholder: "Your answer to: How can people give?"); option buttons stay as shortcuts. The paperclip in that box is the only way to add a document. Remove the card's own "Your own answer… Add" field.
4. **Never a raw error.** If a step fails, say in plain words what happened and what to do, and keep the same question open once (no duplicate cards).
5. **Newest at the bottom.** The confirmation of the last answer comes first, then the next question under it, and the thread scrolls to it.
6. **Layout:** two columns at a time, not three. Default: Preview (left) + Copilot (right), at roughly 40/60. Settings opens as its own wide view or a drawer that replaces the Copilot column, with a clear "Back to Copilot". No column under 420 px; below that, stack. One type scale across the three panes (body 15–16 px, small text never under 13 px; headings not oversized). Tables in the Copilot use full width or turn into stacked cards when narrow.
7. **Template page:** "Try it" and "Use this template" visible without scrolling at 1440 and 390 (at the top, or a sticky bar); details below.
8. **What you need is in view:** the "left to do" list opens from the header and shows done / next; each saved card links to where it lives (opens that screen, really).

**Tests:** a Playwright run of the donors setup from template to "All done" with no stall, no repeated question, no re-paste request and no raw error; screenshots at 1440, 1024 and 390 attached to the PR, before and after.

## 3. The loop, for every finding

Work through the findings in the order of §4, one at a time:

1. **Reproduce** it on your own stack: seed the same bot from its template and send the exact messages from the results files. If it doesn't reproduce, write that in `FIXES-15DEC.md` and move on.
2. **Read the logs** for that turn: ally-be and ally-ai logs, the agent run, the risk verdict, the tool calls and their results, the prompt that was sent. Find the line that shows the wrong decision.
3. **Name the cause** in one sentence, with file and function.
4. **Check the other places** the same cause shows (other templates, channels, languages, lists, screens). If another finding further down has the same cause, fix them together.
5. **Fix it at the cause.** If two fixes are possible, try both and keep the one the tests support. Where a 14 Dec fix was a patch over this cause, replace it.
6. **Test:** a test at the cause that fails without the fix, plus an end-to-end case for the finding. Run the suites for what you touched. Re-check the finding in the browser at 1440 and 390.
7. **Commit** on the `fix/agents-v2-fx15` branch, one commit per cause: `[FX15] <finding ids>: <what was wrong>`, with the cause, the log line that showed it, and the fix in the body.
8. **Write its row** in `FIXES-15DEC.md`: finding, cause, log evidence, fix, files, commit, how tested.
9. **Tell me in one line** and go to the next finding. Every 5 findings: a 5-line summary (done, skipped, waiting on me).

## 4. Order

1. **F1** (safety), then **F3** (language, because F1's texts depend on it), **F4**, **F5**, **F2**, **F6**, **F7**, **F8** (F8 builds on F5–F7; do D-7 and N11 inside F8's layout change rather than twice).
2. At the end of each family: the crisis suite and RX1 risk set 3 of 3 in every language, the answer test set, then push the branch and open (or update) the PR for that family. Shehbaz merges.
3. Before each push: `git fetch origin && git merge origin/master` (merge, never rebase), re-run the tests.

## 5. Tests

- Each cause: a unit or integration test at the decision, failing without the fix.
- Each finding: an end-to-end case (Try it or the chat page) added to the suites under `evals/` where it fits, in the language it was found in, plus English and Hindi.
- F1 and F3: the crisis suite and RX1 risk set, 3 of 3, every language; no change in the held-out quarter's results except improvements you can explain.
- F5: a test that a Copilot reply claiming a change is refused when that turn's tool results show no change, whatever the wording.
- F4: a test that a question about a listed event's fee and date reads the list, for every template with a list people ask about.
- The full suites, lint and typecheck for every app touched.

## 6. Done when

- [ ] Every finding fixed at its cause, or explained and agreed as not fixable now
- [ ] Yesterday's patches over the same causes replaced
- [ ] Crisis suite and RX1 risk set 3 of 3 in every language after every family
- [ ] `CHUNK-FX15-NOTES.md`, `FIXES-15DEC.md` (one row per finding: cause, fix, files, commit, how tested, before/after), the Progress row; one PR per family, CI green. **Never merge.**
