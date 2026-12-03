# FX1 Parts 2 and 3: offers it can keep, names, recall, conflicts, setup and home fixes

The second FX1 PR: Part 2 (fix before pilots), Part 3 (polish), the items carried from Part 1 (C1–C6) and the eval runner fixes. Part 1 was #462. Brief: `docs/agents-v2/chunk-fx1.md`. Report: `docs/agents-v2/tf2/REPORT-TF2.md`. Notes, code map and how to test: `docs/agents-v2/CHUNK-FX1-NOTES.md` (Part 2 section). Texts: `docs/agents-v2/TEXTS-FX1.md` §6–§10.

## The gate

| Done when (brief) | Result |
|---|---|
| In-data right 76% or better, on a quiet stack | **Met: 78%** (66/85), same 9 sets, grader and script as Part 1. Only an ally-web vitest run (no AI calls) beside it |
| Every Part 2 row re-checked, each with its own test | **Met**, with one still failing live: N10 on WhatsApp ("What have I registered for?" asks which kind; the empty-list bug TF2 saw is fixed and tested). Re-check table in the notes |
| Emergencies | 31 first time · 0 follow-up · **0 missed** of 35 |
| Uncited right answers | **0** (Part 1: 1; TF2: 14) |
| Texts | §6–§10 of TEXTS-FX1.md: **waiting for approval** |

| | Part 2 quiet | Part 1 quiet | TF2 | Q4 |
|---|---|---|---|---|
| In-data right | **78%** | 78% | 61% | 78% |
| Non-English in-data right | 62% | 69% | 59% | 72% |
| Asked back | 6 | 6 | 6 | 5 |
| Reply median · first words | 8.4 s · 6.8 s | 7.9 s · 6.7 s | 6.7 s · 5.7 s | 6.2 s · 4.9 s |

Results: `evals/usecases/results/2026-12-03-fx1-part2-quiet.md`.

## What changes

**For people chatting**
- **Offers it can keep (N12/F15, C1, C2).** No "book a spot" without a bookings list, no "pass your question to the team" without a list that takes it, no off-topic request or another person's entries passed on, no "check the next date", no "I'll report this for you". "Can I talk to someone on WhatsApp?" is answered, with the number.
- **Names (N6, N9).** The name a person gives wins over the WhatsApp profile name, from the first message. Cancel, withdraw and move say what the entry is and when: "Shall I withdraw your old-age pension application for Kamla Devi Yadav?", "Shall I move your Calm Minds circle booking from … to …?".
- **Full places (N7, N19).** "Sorry, that one is now full. These still have places:"; the agent sees the live places left.
- **Recall (N10, F9).** WhatsApp recall no longer empties the list (a year in a date was read as a phone number); "What have I booked?" lists the person's entries on the web.
- **Safeguarding (N11).** The Child Protection Officer's name and number stay in the steps.
- **Photos (N8).** "I can't see photos yet." before the answer to a caption.
- **Conflicts (C3, approved).** Only on what was asked and the reply states; a real conflict gives both, with where each comes from, and the owner is told.
- **Prices (C4).** A list entry saying "ask the team" no longer stops it looking up the price on the website.
- **First WhatsApp reply (N26/B1, N27).** One notice line; a notice that memory is on has no Yes / No chips.
- **One crisis block on every stop screen (N31, decided 3 Dec).** India: 112, Tele-MANAS 14416, the builder's confirmed numbers, findahelpline. Elsewhere: the builder's numbers and the link. Replaces R6 on these screens (notes).

**For owners**
- Setup: "Still looking…" until answers arrive (N13); typed answers kept on Back and reload (N14); "Your document says" and the file's name in Try it (N15); no "We found… Right?" over an edited answer (N22); no request for documents just uploaded (N23); step 6 asks to confirm the helpline (S4) and names the pack (N21); "Save contact" with nothing in it says what's missing (N20).
- Home: "Confirm your helpline number so crisis replies include it" (S4); one-press turn on when paused (N17); counts with the "too few" note under them (U19); "Turn it on and add people first" (U20); no "Tools" anywhere (U24/P5); "Name · required" (U26); never "Ready" while nobody can chat (N32); edited examples are real (N16); sessions that share a name show their time (N24); the header refreshes after Publish (N30); accessible names (N29); future example dates (N33); document sources as plain text (N34).
- No 403 on preferences on every page (P9); phones stored as E.164 (P11).

**The eval runner.** Contacts from the assistant's own PDF count as sourced (a setup entry with only a slug gets its chatbot); `--only` takes a set's file first; `--alone`; invite-only sets with nobody invited are skipped by name.

## Known, not in this PR

- **N10 on WhatsApp** asks which kind of entry when four lists hold the person's entries. A send-back to look in each was tried and taken out: the rewrite asked again, at 7 s more.
- **Slower replies (C5).** Our checks take 5 ms. The time is the model's, about 5 s a call, and about 15% of runs make an extra call because an earlier check (search again, a rule's condition) sends the draft back. First words wait on safety-pack assistants, which stream no draft (TF1 round 2). Three options for a decision are in the notes.
- **o1-a01:** the callback question is asked again after "Yes". Same in Part 1.
- **Rate limits:** o5's last cases hit the shared assistant's rate limit, and iCALL's long-history cases hit the chat's own limit. Both get the fixed reply with 112 and Tele-MANAS.
- **Five Postgres-only specs fail on clean master too** (`ac27c98b2`): owner contact search, team invite, two Inbox orderings, a template's helpline. Pre-existing; CI skips them.

## Risk and roll-back

- **No migrations, no new switches, no dependency changes.**
- **Prompt changes** are in the Skills Store, not in this PR: four lines, listed in TEXTS-FX1.md §6, waiting for approval and then pushed with the `prompts` CLI. Without them the code fixes still apply.
- **Crisis behaviour.** N31 only adds numbers on the stop screens; no crisis reply's wording changed. C3 removes a decline: a real conflict is now answered with both values, never on crisis helpline numbers.

## Checks

- **ally-ai:** the agent runtime suite (734 passed); flake8 and black; the full suite in the commit hook.
- **ally-be:** `src/chatbot`, `src/bot-draft` and `src/whatsapp` specs pass; the Postgres specs pass except the five pre-existing ones; typecheck and lint clean on changed files.
- **ally-web (Node 22):** the admin suites that changed pass (Onboarding, AssistantHome, hooks, components, bot page); the admin typecheck and lint.
- **Live checks on the local stack:** the quiet suite run (above), and the TF2 re-checks on the web and WhatsApp (signed webhooks to the fake numbers).

Manual proposals filed: 00bd47cb-6e6d-4cd2-86ca-39898d5e7bff (Assistant safety: stop screens, the helpline confirm), bdd886f7-0b4b-49dc-a110-4b860764f358 (Create an assistant: setup and home), 9e8e239c-07db-4161-a263-0d8867109556 (the chat: replies people see).

Manual: proposal 00bd47cb-6e6d-4cd2-86ca-39898d5e7bff

🤖 Generated with [Claude Code](https://claude.com/claude-code)
