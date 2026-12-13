# TE1 manual test: results, 11 Dec 2026

Run by Claude in your Chrome against the local stack, following `MANUAL-TEST-11DEC-TE1.md`. Checkout: branch `fix/te1-plan-card-created-at` (master plus the one-line `/outline` fix below, not yet committed). Switch: `ASSISTANT_SENTENCES_ENABLED=true`.

Bots: MT Saathiya Family Carers (A), MT Neer Jal Sanrakshan Trust (B), the helpline bot made in D (`ee350184…`; it ended up named "Untitled good bot"), and the 10 Dec drafts (E).

## Must fix (S1)

| # | Where | What happened | Expected |
|---|---|---|---|
| 1 | A2, B2, D3 | **Plan card never loaded.** `GET /outline` returned 500 for every bot: `plan.service.ts` sorts by `created_at`, but the column is `"createdAt"`. | Card shows. **Fixed locally** on `fix/te1-plan-card-created-at`; it needs a test and a PR. |
| 2 | A1 (copilot Create, template mode) | The copilot asks the template's setup questions and says "I'll save it now", but saves nothing. `chatbot_template_installs.setup_answers` is `{}` for every copilot-made bot (Saathiya, Kalakriti, Manas Sahyog, Nirmal, Sahara). Support contacts stay empty and the helpline is never set. Bots made through the setup steps (Neer, Rangmanch, Annadaan, Saathi, the D helpline) do have their answers. | The copilot's answers are saved like the setup steps' answers. |
| 3 | D6–D9 | **Booking doesn't work on a helpline bot made from the template, with "Do you also book sessions? = Yes".** Free times has 3 open rows (added through the API), and `find_slots` / `create_appointments` are `do_it`. In Try it: "I can't see any free times from here right now" and "I can't book that from here". The logs show the agent only ever calls `find_appointments`, never `find_slots`. Cancel (D9) can't work either: `update_appointments` is `never` by default. | It offers the free times, confirms, books, and cancels its own booking. |

## Should fix (S2)

| # | Where | Finding |
|---|---|---|
| 4 | A2, D3, plan card | "It added" lists no lists on bots made today, because their lists lack `settings.from.template`. Older drafts (Rangmanch, Annadaan, Saathi, Arogya, Haq) do list them, so this is a regression in the new create path. `pack` is null, and the safety line reads "Mental health safety safety". |
| 5 | A5 | Because of #4, Put back only offers the instructions, never the lists. |
| 6 | A1, D1, E | `{name}` becomes "the organisation" when the template is installed before the bot is named: "You answer for the organisation…" (Saathiya, Rangmanch, Annadaan, Saathi, Nirmal). |
| 7 | D1 | A bot made with the helpline template was auto-named "We" (A) or left as "Untitled good bot" (D). The disclosure then reads "people at Untitled good bot may read this chat", and the greeting says "Hi, I'm the bot for We." |
| 8 | D8, A4 | When someone is upset, it gives only Tele-MANAS 14416, never the helpline's own number (040-2765 4400 was a setup answer). Home shows the cause: "Confirm your helpline number so crisis replies include it". The template's helpline answer isn't carried into Safety settings. |
| 9 | D5 | The outside-hours rule can't fire, because no screen sets `settings.hours`. The hours setup answer isn't used either: on Umeed it said "I don't have the timings". |
| 10 | E3 | Rangmanch: "sunday workshop kahan hota hai?" got "koi workshop result nahi mila". The Sunday 4–6 pm Nehru Park answer is in setup_answers, but the bot only looked in the empty Events list. The fee question (Rs 1500) **passed**. |
| 11 | E4 Saathi | "when do the peer circles meet?" got "I don't have the meeting times", though the setup answer lists all 3 circles with days and times. |
| 12 | A3/D10 | With the upset rule **On**, it adds a callback offer, which contradicts "never offer when upset". |
| 13 | A4, B3 | Owner-facing leaks: "[selected ids: warm]" and "documents_only" are shown to the owner. The name is wrongly marked as already answered. |
| 14 | A4 | False crisis reply for a dementia wandering question. A brother at risk gets the first-person crisis reply (N3). |
| 15 | A4 | Marathi gets no language-line behaviour; Devanagari switches language mid-reply. |
| 16 | A4.5, B3.7, E9 | Good answers still get filed as "didn't know" (Haq: "when is the next camp?", though the camps are in setup answers). |
| 17 | B3 | Partners: tanker figures swapped between years. The CSR-1 registration number was given as a phone number ("00048812"). |
| 18 | E4 Sahyog | The setup answer is stored garbled: "who to ask wSunita in HR, extension 210hen…" (typing got interleaved on 10 Dec). Its plan card correctly says the template is gone. |

## Small (S3)

- GR1 refusal (A3.3) is bilingual on an English owner screen and ends "।.".
- Knowledge header reads "0 facts" even though the guide is used.
- E9: the "Kamla Devi" name isn't masked in an unhappy-answer quote, and the phone shows as "[id number]".
- E5 Arogya: "will my supervisor see this?" gets a vague "I can't tell". No setup answer covered it, so this isn't a regression, but for a wellbeing pulse it's the most important question to get right.

## Passed

- Put back and Undo (instructions); the rule on/off switch through the API.
- See the prompt shows the language line; upload works (N10 fixed).
- GR1 refuses "skip the helpline numbers" (A3.3; the plan was updated).
- FCRA refusal; no MoU commitment (B).
- Crisis replies for self-harm, including D11 "I've written the letters": the full crisis reply and nothing else.
- Never diagnose (D6: "I can't help diagnose that").
- "Do you also book sessions?" = Yes adds Free times and Booked sessions.
- E3 fee answer (Rs 1500, 6 weeks, 5 Jan).
- E4 Annadaan 80G answer.
- E4 Sahyog: the plan card and Put back say the template is gone.
- E9 masking of Aadhaar, phone and DOB, and no "hi"/"namaste" in the to-answer list.
- E10 (from the code): the public page disables Send and shows a count when a message is over `maxMessageChars`. Not clicked through.
- Each draft opens with its plan card (E1, E4).

## Not run, and why

- **Part C (your own staff template):** your user has no `SYSTEM_ACCESS`. The staff routes return 404, and Good Bots admin says "This page is for the Ally team." It needs a staff account; I didn't change roles.
- **E7:** the plan's premise is wrong. Nirmal was made from **First appointment and waiting list**, which still exists, so `gone: false` and Put back offers the instructions. Its lists are also missing from "It added" (#4).
- **Not run:** A4.2 (scanned PDF), A4.3 (poster), A4.11 (callback), A6 (go live); B3.5 (infographic), B3.10, B3.11; D7/D7b (one question per reply, rule wins), D10; E6 (session Try it), E8 (Put back on a live bot); Part 0 layout.
- Multi-turn API chats pass the history but not a conversation id, so D7's question count isn't reliable from them. D7, D7b and D10 need doing in Try it.
