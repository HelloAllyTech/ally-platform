# PR RX1 family H: template answers go where the template says, on both create paths

Part 2, family H of RX1 (the family H-I-J findings file, H0–H9). Each fix started with a test that failed on master.

## What changes

### H5. The plan card reads a real install
- `TemplateService.install` writes each list's provenance (`collections.settings.from = {template, version, block: 'table:<key>'}`, the shape the one-off migration used). Before, only that migration wrote it, so "It added" showed no lists on a new bot.
- `plan.service.ts`: `ORDER BY "createdAt"` (the `created_at` typo gave `/outline` a 500). A draft's pack is read from `bot_drafts.draft_config.safetyPackId` when the live column is empty, so "pack" is no longer null. Lists are in the template's order.
- `plan.pg.spec.ts` installs the helpline with books = yes through `TemplateService` on Postgres and checks the plan lists `callback_requests, slots, appointments` with "Mental health safety". Both tests fail with the provenance writer removed.

### H3 + E1. One number for "reach a person" and the helpline (decision 1)
- `chatbot/engine/contact-phone.ts`: saving Safety's "How people reach a person" phone also writes `helplineNumbers`, as the owner's (`helplineSource: 'owner'`, confirmed now). It replaces the old phone and keeps other confirmed helplines. Template numbers nobody confirmed are replaced, never confirmed by the save.
- Setup: a number the owner **typed** is owner-confirmed and fills `humanContact.phone` when empty. A number **read from their pages** (the web sends `_read` for phone answers found and not edited) stays `template`, unconfirmed, as before.
- Go-live gate `human_contact` and the mistakes check count a confirmed helpline too.
- Web: the Safety phone field shows the helpline number, with a hint (see approval list). The setup phone hints lose "once you confirm it in Settings, under Safety".
- **Crisis reply texts are unchanged.** Only which stored number they read changes.

### H2 + D2. The name is read when the bot replies
- Instructions and session scripts are stored with `{name}` and filled at read time (`withOrgName`): the bot's current name, else "this organisation" in prompts and "the organisation" in the session welcome. A rename shows at once.
- `templateDescription` no longer writes "We:" for a bot with no name.
- Put back: no false "Your instructions differ" after a rename, for new installs (`{name}`) and older ones (filled with the old name). Put back writes the `{name}` form.
- **Deferred:** the name essential refusing a reader-made name ("We", "Untitled good bot") is in the interview flow (C8's area).

### H1. Answers given after the install go where setup puts them
- `TemplateService.applySetupAnswer(chatbotId, key, value)`: merges the answer into `setup_answers`, runs `planInstall` before and after, and applies only the difference: new lists (with provenance and abilities), new entries, the helpline (H3 rules), handover hours (H4), notes and exact answers (H9). Applying the same answer twice changes nothing. `answerLater` now goes through it, keeping its UX3 behaviour.
- New copilot tool `answer_template_question` (interview only): applies the author's answer and marks `template:<key>` answered. A phone counts as typed only if its digits are in what the author wrote in the chat.
- `setup-answer.pg.spec.ts` builds a helpline bot both ways (setup steps with answers; empty install then the answers one by one) and checks the lists, answers, crisis number, contact, hours and notes are equal.

### H4. Opening hours from setup
- `chatbot/templates/hours-answer.ts`: a strict reader for "When is it open?". It reads one span on some days (English, Hinglish, Devanagari days; am/pm, subah/shaam, noon, midnight, 24/7, closed days) and returns null for anything that could be read two ways (`10–6`, no days, two spans, past midnight, leftover numbers). 31 phrasings are tested.
- New fill `{to:'hours'}`; the helpline's hours question fills `fact` and `hours`. Install writes `settings.handover.hours` when the hand-over has none.
- The outside-hours rule reads the hand-over hours first, then TE1's `settings.hours` (`botOpeningHours`), so it can fire.

### H7. List answers are facts too
- A setup answer whose question fills only a list is also written as a fact (`question answer`), so the bot can answer with it before anyone fills the list.
- Workshops gets an "upcoming events" question (rows into `events`).

### H8. Garbled answers
- Setup answers that only say something is absent ("The document doesn't say", "N/A", "not mentioned") are skipped.
- List items split on commas lose a leading "and"/"&".
- **Deferred:** confirming prose turned into list rows, and the ally-ai setup-answers prompt (both need model work).

### H9. Exact answers from setup (decision 2, part)
- New fill `{to:'exact_answer', question, wordings}`. Team wellbeing's new `who_sees` question saves the owner's words as the exact answer to "Can my manager see what I tell you?", and the privacy checkup expects those words.
- **Deferred:** a "never" line becoming an exact answer. It needs the question a person would ask, which only a model can write; that would be model-written text on a safety path.

### H6. Rules per template
- Waiting list installs "at most one question each reply".
- The plan card's later line says when a template has no rules of its own yet (Workshops, Services).
- **Deferred:** Services' "no eligibility verdict" needs a new reply check in ally-ai.

### H0
The design (each question declares where its answer goes) was already there. H1 makes the interview path use it; H2–H4 add the missing destinations.

## Needs your approval
- **Copy** (marked `// COPY: needs approval (RX1 H…)`, and in `ONBOARDING-COPY.md` "RX1 H"): the Safety phone hint; the 7 setup phone hints without "once you confirm it…"; the later line for templates with no rules; the Workshops events question; the Team wellbeing `who_sees` question, hint and exact-answer wordings. The web answer summary still says "→ given in crisis replies, once you confirm it in Settings"; it is right for read numbers, not for typed ones, and is left for your wording.
- **Decision 1 in action:** a number typed in setup or the interview now reaches crisis replies without a separate confirm.
- **What bots say changes** (notes gain list answers as facts, the name is filled at read time, Waiting list gains a rule, outside-hours can fire). Please run the answer suites before merging.

## After merge
- Prompt `assistant_copilot/interview` (default `.txt`, line 13): "save each answer with answer_template_question …" replaces "save each answer where it fits". No hi/Hinglish variants exist. Push it to the Skills Store.

## Known, not from this PR
- `template-install.pg.spec.ts`: 2 of 44 fail the same way on master: `care_team installs on a fresh assistant` (ForbiddenException, MD1) and `raises a less strict pack` (expects `'1800-123-4567, open 24 hours'`).
- The pg specs don't run in CI (no Postgres service in `test-ally-be.yml`).

## Before and after
| | Before | After |
|---|---|---|
| Copilot-made helpline, books = yes | `setup_answers` {}, no lists | same as setup: 3 lists, answers saved |
| `/outline` | 500 | plan card with lists and pack |
| Phone typed in setup or on Safety | never in crisis replies | in crisis replies, and as the contact |
| Number read from a page | unconfirmed | unconfirmed (unchanged) |
| Rename after install | old name / "the organisation"; Put back shows a difference | current name; no difference |
| "Mon–Sat 10am–7pm" | a note only | hand-over hours; outside-hours rule fires |
| New tests | | 2 + 4 pg, 31 hours, 6 contact phone, 4 tool, 2 template answers, plus cases in 10 existing specs |
| ally-be jest (bot-draft/templates, chatbot templates/sentences/safety/sessions/engine, assistant-copilot, bot-draft/test) | | 3268 passed, 2 failed (the 2 above) |
| ally-web (AssistantHome, Onboarding, assistant-workspace) | | 2295 passed |

## How to test
- Create a helpline good bot from the copilot's Create tab. Answer "yes" to booking and give the number and "Mon–Sat 10am–7pm". Home's plan card lists Free times and Booked sessions; Safety shows the number; a crisis message gives it; on Sunday the outside-hours rule fires.
- Rename the bot: the welcome and replies use the new name, and Put back offers no instructions change.

Manual: proposal 319e4e89-ffc6-4f9a-a09f-f4b9e0f6301e
