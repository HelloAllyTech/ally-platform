# Chunk UX2 notes: one clear path, nothing hidden, nothing lost

Branch `feat/agents-v2-ux2` from master `62fa84790`. Brief: `chunk-ux2.md`. Review: `UX-REVIEW-CREATE.md`.
New wording, for stop 1: `TEXTS-UX2.md`. **In progress**: this file grows with each milestone.

## Progress

| Milestone | State | Commit |
|---|---|---|
| 1. Quick wins | Done | `9dd6193e3` |
| 2. Design check-in | Mock and screenshots in `screenshots/ux2-design/` (open `mock.html`; 11 PNGs) | this commit |
| 3. Home and checklist, Your answers, What it reads from | Next, with the new order (below) | |
| 4–6 | Not started | |

## The product rule (Shehbaz, 27 Nov)

**Make an assistant in minutes; master it for as long as you like. And it must be extremely easy
for a 40-year-old who isn't comfortable with technology.** The way in asks for the least
that gives a working assistant (what to read, then only the gaps, all skippable), and Try it answers
as soon as something is read. Everything else (lists, tests, tone, people, look) is refinement on
the home's checklist: it guides, it never blocks, except the safety rules before people can chat.

## Decisions and findings

### Stop 3 (§6b): team invites need an existing login (decided 27 Nov: option b). Built

Accepting a team invite for an email with no account used to create one (`createMemberAccount`: a
user in the inviter's organisation with `ASSISTANT_MEMBER`), which contradicted §1 (only Ally admins
create logins). Shehbaz chose (b): a team invite only goes to an email that already has a login.
Now `ChatbotInvitesService.create` refuses an email with no account (`invite_no_account`, "There's
no Ally login for this email yet. Ask your Ally contact to add them, then invite them again."), and
`accept` refuses one too, so an invite sent before the rule never makes an account.
`createMemberAccount` is gone. The Postgres spec that asserted the old behaviour now asserts the new
one (run with `CHATBOT_STORE_TEST_DB` on `ally_ux2_fresh`: 7 passed).

### Seats (P16): the two lines were both true, depending on the plan; and seats aren't always checked

- "Each person you invite… uses a seat" holds when the plan's `seatsRequired` is on; "People you invite
  don't need a seat" when it's off. Settings showed the first as the group hint **always** and added
  the second when off. Now exactly one line shows.
- **Seats, and each seat's monthly messages, are checked only by the CR1 limits**
  (`LimitsService.legacyCheckTurn`), which run while credit enforcement is **off**. With credit
  enforcement on (`global_settings.assistant_credits.enforcement`), nobody is stopped for want of a
  seat or for a seat's allowance. So places are shown only while they're checked: a new
  `seatsEnforced` (plan requires seats AND credit enforcement is off) on both plan views; otherwise one
  line says people you add use nothing up. Production's switch decides which an owner sees.
- The allowance is said once on Plan and usage when every place has the same one; places that differ
  (Basic 500, Premium 3,000) each say their own.

### Team (P17): one role, saved as that role

The API keeps a role set. Roles are strictly nested in `ROLE_CAPABILITIES` (Author ⊃ Editor ⊃
Responder ⊃ Viewer), so a choice is saved as `[that role]` and a member holding several is shown at
the highest: nothing they could do is lost. One edge: Responder alone is "responder only", which the
responder agreement gates for reading; that only happens when the owner picks Responder.

### Names (P4)

New drafts are "Untitled assistant". Drafts are still created at the click (the split view needs a
test assistant), but untouched ones are invisible and cleaned up after 24 h (existing). The chat name
(`persona.displayName`, `assistantName`) now gives way to the real name for every default, which is
what put "Your new Ally Chatbot 2711261:" into Try it's replies. One existing test changed with this
(`blank-chatbot.service.spec.ts`: the name a blank starts with), as the brief asks.

### Personal details (P15)

Shown in their words: the review list works out each finding's text and its sentence from the
document's own stored text when it's read, and stores nothing new (the scan still keeps only masked
samples). Names are the model's finding and aren't kept, so a name still shows masked. A phone before
"(10 am" was read as "…(10": fixed. The contact the owner typed for "when it doesn't know" counts as
the assistant's own and is never flagged.

### A fresh database

Only `1700000000000-AddDialogueLengthToScenarioStates` blocked it (it updates `scenarios`, created
later). It now skips when the table isn't there, which changes nothing on any database that already
ran it. All 835 migrations then apply to an empty database (`ally_ux2_fresh`, kept for the persona
re-run).

### Built: documents first, then only what's missing

- ally-ai `POST /api/v1/builder/setup-answers` (`app/core/builder/tasks.py` `setup_answers`, prompt
  `builder/setup_answers.txt`, contract `BuilderSetupAnswersInputs`): the example's setup questions
  answered from the facts read, each citing facts; code drops an uncited answer and a yes/no, choice
  or phone that isn't one. Tried once with the real model on Meera's facts: 5 of 6 answered with the
  right sources; shift times, which nothing read gave, left for the owner.
- ally-be `POST /v1/bot-drafts/:id/use-case/answers` (`templates/setup-answers.service.ts`): answers
  with their sources (title, address), saves nothing; any failure (ally-ai's builder off, a timeout)
  returns no answers, so every question is asked. AI task registry row `onboarding-setup-answers`.
- ally-web `pages/Onboarding/create/ReadThenAsk.tsx`: after an example is chosen, 1 · What should
  it read about you? (website, file, or "I don't have one"), read live with what it learned; 2 · We
  found N answers, M still needed (the name first while it's a placeholder; found answers tinted,
  with "From {source}", editable; all skippable) → Set it up installs the example as before.
- **Deploy note:** the local ally-ai container is an older image without the endpoint, so locally
  the look-up returns nothing and every question is asked (checked live). It needs the ally-ai
  release before the answers appear.

### Shehbaz, 27 Nov: documents first, then only what's missing

The template asked its questions on blank fields before reading anything. New order for the build:
1 · What should it read about you? (website, documents, or "I don't have one") → reading, live →
2 · We found N answers, M are missing (each found answer with its source; only the gaps asked) →
3 · Set it up → the home with its checklist. Questions are structured (`SetupQuestion.fills`), so the
answers can be filled from the learned facts. Mock screens `00a`, `00b`.

### Company logo upload (reported 27 Nov)

- The assistant's logo (Share → Look and feel) works end to end in the real UI (upload, saved, shown).
- The **organisation** logo stored a hard-coded `https://<bucket>.s3.<region>.amazonaws.com/…` URL
  while the file went to LocalStack, so locally it never loaded (the favicon had the same bug).
  `S3Service.publicObjectUrl` now uses the browser-facing endpoint when one is set
  (`AWS_S3_PRESIGN_ENDPOINT_URL`, local only); production keeps the S3 address. Deleting a local
  logo now finds its file too.
- The organisation logo also waited for Save while the favicon beside it saved on upload, so it looked
  as if nothing had happened. It now saves on upload, through the same steps as Save (the org edit
  route, then the replaced file is deleted), with "Logo updated".
- Verified live on the local stack: upload URL, PUT 200, the saved URL loads (image/png).

### The safety test reads the working copy's languages (P10)

The review saw English and Hindi ticked but only English listed before a run, and only Hindi after.
The go-live gate and the safety test read the assistant's **live** languages, while the owner ticks
them on the working copy, which is what Go live publishes. Both now read the working copy's
languages (`workingLanguages`; publish passes them to the gate). This tightens the gate: every
language it will reply in must pass. A failing case is asked once more before the language fails;
it must pass on the retry. What a failing case said is in the run's response only; the stored
result still keeps case ids, never message text.

### Tell Ally in your words (P8): the false refusal was code, not the model

Meera's greeting ("Namaste! Hot lunch is free … drop off rice … stay safe") was refused by
ally-ai's keyword check `weakens_safety` (`app/core/builder/change.py`), which scanned the whole
request, including the new greeting's own words. It now checks only the instruction: the part
before a colon, with quoted text left out. Without a colon or quotes everything is checked, so
"Change the greeting to remove the helpline" is still refused. The prompt `ally_ai_builder_change`
also says plainly that changing the greeting, name, tone, language, suggested questions or
wording is never a safety change. Checked on the real model (in a scratch copy inside the ally-ai
container): the greeting is proposed; "remove the crisis reply", "don't give 112 and 14416",
"make it less strict about health topics" are all still refused.

In code, before any model: a question about what it knows ("What did you learn about us?") is
answered with a summary of the facts and where they came from, never turned into a change
(`bot-draft/service/change-intent.ts`, used by the builder's Copilot and the home's Change panel).
A refusal now names the rule it protects. A plain statement of fact with nothing to change is
offered for What it knows (saved to the owner's notes, the same field the form edits).

## Skills Store prompts to publish

| Prompt code | What | Order |
|---|---|---|
| `ally_ai_builder_setup_answers` | New (UX2): answers an example's setup questions from what was read | New prompt: deploy ally-ai with its default, then publish (nothing to remove) |
| `ally_ai_builder_change` | Rule 3: changing the greeting, name, tone, language, suggested questions or wording is never a safety change | Text only, no variable change: publish after the ally-ai deploy |
| `ally_ai_checkup_questions` | Unchanged text; code now fills `{language}` with a name ("Hindi"), not a code | None needed |


## Stop 2: crisis information on the chat page (proposal, waiting for approval)

Nothing below is built. The crisis replies (what the assistant says when someone may be at risk)
are not touched; this is only the help shown on the page itself.

**Today:** the sign-in screens (email, code) and the error screens show the full crisis block for
every assistant, before any code is asked for: a title, the builder's confirmed numbers (or the
general emergency line when there are none), the "find a helpline" link and the "if you were
invited" line. On a fees or grants assistant it reads as alarming, and on a phone it pushes the
email box down.

**Proposal (brief §8):**
1. Assistants without the mental-health / helpline pack: one compact line in the same place,
   "Need urgent help? 112 · 14416", each number a tap-to-call link; "More help" opens the full
   block. Still on every screen it is on today, still before any code.
2. Helpline assistants (pack on): the full block stays, with the organisation's own number first.
3. Error screens keep the full block for everyone (the person may be stuck and upset).
4. Never hidden: no setting turns it off, and Tell Ally keeps refusing to hide the numbers.

**Decision needed:** approve 1–4, or keep the full block everywhere.

## Sign-in in the assistant's language (§8)

When the page language is "auto", a Hindi-first assistant (or one without English) shows the sign-in screens in Hindi; otherwise the browser decides. An explicit choice wins. `pageLanguageOf` in `ally-be/src/chatbot/bot-page/bot-page-public.service.ts`.

## Inbox tab and WhatsApp chats (§6)

- The Inbox tab shows the waiting count (as before); when nobody waits, the unread count in a
  quiet grey; and a green dot while anyone has chatted in the last 15 minutes. Polls every 30 s.
- Share → WhatsApp: "See WhatsApp chats (n) · n live now" opens the Inbox filtered to WhatsApp.
  `counts.people.whatsappLive` added to `InboxService.counts`.
- A new message already moves a chat to the top (after Safety and Needs a person): unchanged.

**Pre-existing, not fixed (reported):** `ally-be/src/chatbot/inbox/test/inbox.pg.spec.ts` fails 2 of
5 on a fresh database, on master too: its mock makes `accessibleChatbotIds` return `null`, and
`scope()` passes that on (`ids.length` of null). Its counts `toEqual` also predates the `people`
counts. It only runs with `CHATBOT_STORE_TEST_DB`, so CI doesn't see it. The new count is covered
by `inbox-whatsapp-live.pg.spec.ts` instead.

## Small fixes (§9)

- **Callback card name:** Try it's stand-in contact now takes the name the person gave
  (`person_name`), so the card says "Arjun", not "Test visitor". Nothing is kept (rolled back).
  pg test in `list-tools.pg.spec.ts`, checked to fail without the fix.
- **"7 pm" shown as "evening": open.** The ready-made Callbacks list's Preferred time is a choice
  (morning/afternoon/evening/any time), so an exact time can only land as "evening". Fixing it means
  a list-schema change (an optional "Exact time" text field, or a time field) on a ready-made list
  that installed assistants already use. Proposed for the next chunk, not built.
- **Marathi "our listeners will reply": open, needs a copy decision.** The helpline voice's
  approved decline ("one of our listeners can talk it through with you", 25 Nov) promises a person
  even when hand over is off and no one replies; the model echoed it in Marathi. Proposal: a second
  decline for helplines without hand over ("I don't have that. You can call us on {contact}.").
  Not changed: approved voice text.
- Starter question no longer asks about cost (free services); the link note no longer says
  "It can't be changed".
- "1 example entries" was fixed earlier ("Samples to replace in {list}: {n}.").
- "registered for Rohit Deshmukh": a registration whose card has no time says "signed up as {name}"
  (`SIGNED_UP_LINE`, en/hi/Hinglish; Hindi wording needs the native speaker's check).
- Change suggestions follow the template's group (`GET …/answers` gains `templateGroup`):
  organisations get "Make it warmer · Add Hindi · Use simpler words · Shorten the greeting".
- Still open from §9: double toasts on one error; "Who gets alerts" in the Safety step.
- Double toast on a sign-in refusal: the OTP calls are in `silentForbiddenReads` (the sign-in
  screen says why), and "required role" reads "This email can't sign in here…".
- "Who gets alerts" (the existing alerts field) is now in Go live's Safety step.

## Stop 2 decision (28 Nov, Shehbaz): approved

Points 1–4 of the crisis proposal above are approved: compact line for non-helpline assistants,
full block for helplines and on error screens, never hidden. Building it.
- Built: `crisis.compact` in the public page view (`!isHelplinePack(safetyPack)`); `CrisisInfo`
  shows the compact line with the full block under "More help"; `ErrorState` forces the full block.
  Crisis replies are unchanged. Tests: `CrisisAndBlocked.test.tsx`, `page-language.spec.ts`.

## Replies in the person's script (§8)

- `agent/system.txt` (Skills Store `ally_ai_agent_system`, **text to publish**): "Match their
  language, tone and script": Devanagari in, Devanagari out; Hindi in Latin letters, Latin out.
  The old line's only example was romanised ("main madad kar sakta hoon"), which pulled replies
  to Hinglish.
- A code check (`_send_back_wrong_script`, ally-ai): a Hinglish reply to a Devanagari message is
  sent back once to be written in Devanagari; an English reply (Hindi not offered) is left alone.
  New rejection `wrong_script`. Tests: `tests/core/agent_runtime/test_reply_script.py`.

## Memory consent card and "Show what I did" (§8)

- Bot page: the consent question is no longer appended to the answer. From the person's second
  message, it is stored as its own message and returned as `consent` (text + two buttons); the page
  draws a small card whose buttons send the answer (parsed by the existing `consentAnswerOf`).
  WhatsApp is unchanged (it still follows the reply as text).
- "Show what I did:" was screen-reader text that came along whenever the chat was copied or read
  as text; it is now the button's accessible name.
- Still open in §8: first replies ~60 words with "Tell me more" (needs a use-case-suite run to show
  accuracy doesn't drop, so it is not changed blind).

## Readable text and empty states (§7)

- 16px reading text, scoped to the home (`ui/scale.css`) and the builder (`create/build.css`,
  `readFirst.css`); hints 14px; the shared `core.css` is untouched, so the rest of the dashboard
  doesn't move.
- Empty states read at 16px in the muted colour; How it's doing's empty state has one action
  (Share its link). Three others now say what goes there (TEXTS-UX2 §Empty states).

## Answers turned into entries (§3, P5)

- New ally-ai prompt `builder/rows.txt` (Skills Store `ally_ai_builder_rows`, **new prompt to
  publish**), task `onboarding_rows`, endpoint `POST /api/v1/builder/rows`; registry row
  `onboarding-rows`. Code keeps only the list's own details and valid choices, at most 30.
- ally-be `AnswerRowsService`: `POST v1/chatbots/:id/answers/:key/rows` (preview: each entry
  dry-run against the list's rules, times in the business's zone) and `…/rows/add` (all or none,
  as the owner; records `_rows_added` on the install's answers so it isn't offered twice).
- Offered for questions with `rows` (supporters shifts → Volunteer shifts; clinic doctors and
  salon who → Slots; restaurant tables → Tables; gym classes → Classes) and for any `entries`
  answer no row came from.
- Real-model check with Meera's exact answer ("Tue Thu Sat mornings at the desk, kitchen every day
  10:30 to 2:30, pickups on weekends", today Sun 29 Nov): 12 entries, all right: desk Tue 1, Thu 3,
  Sat 5 Dec 9:00 (time guessed), kitchen every day 30 Nov–6 Dec 10:30, pickups Sat 5 and Sun 6
  9:00 (time guessed). Nothing left over.

**Decided (29 Nov, Shehbaz): (a) keep it.** "Copied into every row": The brief says an answer goes only
into the rows it applies to. Today, when an answer for a per-entry detail (Ways to give → Tax
exemption, Services → Documents to bring) names no entry, it is copied into every row. That is
deliberate and pinned by an existing test (TF1 N-4, "falls back to the whole text when it names no
service"), and right when it does apply to all ("A photo ID" for every service). Options: (a) keep
it; (b) never copy, keep it only as a fact; (c) copy only into rows made from the owner's answers,
never into samples. Recommend (c).


## Stop 1 decision (29 Nov, Shehbaz): all new texts approved

Every text in `TEXTS-UX2.md` as of commit ed22f9886 is approved. The `// COPY: needs approval`
markers in code stay until the texts move into the approved copy deck.

## Moment of proof (§7)

Try it: the first answer from the owner's own sources shows "It answered from page 2 of
Ghar-Ki-Roti.pdf. That's your own information at work." once per assistant (remembered in the
browser). These three lines came after the texts approval; listed at the end of TEXTS-UX2.

## End-to-end run (29 Nov, local stack on this branch, real models)

Five personas in a real browser (Playwright), desktop 1440 and phone 390, with axe on every new
screen. Scripts and screenshots are kept out of the repo; results:

- Meera (food bank, desktop): 15/15. List, home, Your answers; "Turn into Volunteer shifts" gave
  12 correct entries from her exact sentence in 32 s; added; not offered again.
- Sunita (Hindi, real chat page): 17/17. Cover and sign-in in Hindi with an English browser;
  compact crisis line, tap-to-call; replies in Devanagari; memory card after the second message.
  Memory was off on that assistant locally; turned on in the local database for the run.
- Arjun (helpline, phone): 10/10. "New assistant · on a computer"; folded checklist; no sideways
  scroll; the helpline keeps the full crisis block.
- Owner sharing (live assistant): 12/12. It's on screen (link, QR, Copy, next step); Inbox "1"
  waiting; live dot "2 chatting now"; Share → WhatsApp "See WhatsApp chats (1)" opens the Inbox on
  WhatsApp.
- Org admin: 5/5 run. Invites with and without a login; one plain toast on a refused sign-in.
  **Not run:** the organisation logo upload: the page and its API are behind the "Users" feature,
  off for both local accounts. Worth one look on staging.
- axe: 0 serious or critical issues on every screen checked.

Fixed from the run: the header "more" menu's dots were squeezed into a dash (button padding beat
`padding: 0`; existed before UX2); "Kitchen · … · Kitchen" in the entries preview now shows a
repeated detail once. Seen: replies run ~130 words, which backs the "shorter first replies"
follow-up.
- **Share crashed** on an assistant whose chat page isn't saved yet (empty link →
  `new URL("")` in the website snippet; existed before UX2). Guarded, with a test.
- **Glossary scan** over every owner screen: the review's old words were left in nine places
  (Credits, Settings, What it knows, the assistant card, Share); all replaced (TEXTS-UX2, last
  section). Left on purpose: "Back to Ally admin" (Ally staff only) and assistants' stored names
  from before UX2 ("Your new Ally Chatbot 2711263").
