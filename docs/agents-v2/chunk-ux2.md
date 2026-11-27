# Chunk UX2 — Making an assistant: one clear path, nothing hidden, nothing lost

> Brief for Claude Code. Read `CONTEXT.md`, `DESIGN.md`, `ONBOARDING-COPY.md`, `UX-REVIEW-CREATE.md` (the three-persona review of 27 Nov, including P16 Seats and P17 Team added by Shehbaz, on the local branch `review/ux-create` (not pushed): bring it and its screenshots onto this branch with `git checkout review/ux-create -- docs/agents-v2/UX-REVIEW-CREATE.md docs/agents-v2/screenshots/ux-review-create`), `chunk-ux1.md` (this replaces its owner-journey Phases 1–3; its visitor slices P-A and P-D stay), `CHUNK-TF1-NOTES.md`, `CHUNK-ASSISTANTS-NOTES.md`, then this file. <!-- docs-path-lint: planned -->
> Branch: `feat/agents-v2-ux2` from master. Tag commits `[UX2]`. Repos: ally-web (most), ally-be, ally-ai (Copilot and the checkup prompts).
> **Fast track (decided 27 Nov): UX2 is the only thing being built now, as fast as possible.** Don't wait for a plan approval; build straight away. **Stops:** (1) every new fixed text, in one file (`TEXTS-UX2.md`), once, before the PR; (2) anything that changes what crisis information is shown, or when (§8); (3) the team-invite question in §6b. The design is a check-in, not a stop (see §7).
> **Never relaxed:** safety rules, the crisis replies, "no write without a yes", and access control.

## The brief, from the person setting it

Design this as the best product designer in the world would if the WHO asked them to make the best tool on earth for a small helpline, food bank or self-help group to set up an assistant that serves vulnerable people. The people building are coordinators and volunteers, often over 40, often reading English as a second language, short on time, nervous about doing something wrong in public. They don't think in "sources", "lists", "packs" or "checkups". They think: *"I'm getting a new helper. I tell it about us, I check it understood, I try it, I switch it on, I watch how it does."*

The review proved the parts work: answers are right and sourced, "What it knows" is excellent, confirmation cards, Undo and the go-live checklist are good. What fails is the **shape**: two separate places, hidden steps, vague states, lost answers, internal words, a flat look where nothing tells you what's happening or what to do next.

## How to think while building

Work as the best product designer in the world building the most cutting-edge new SaaS product, held to the bar of the best tools people use today (the clarity of Linear, the trust of Stripe, the calm of Notion, the guided setup of the best onboarding flows), but for this audience: non-technical, nervous, often reading in a second language. Cutting-edge here means it feels effortless and alive, not that it has more on the screen.

For every screen you touch:

1. **Write its job first**, in one line, in the owner's words ("Check that it understood our food bank"), and the one action that does it. If the screen has two jobs, split it or demote one.
2. **Cut before you add.** List what the screen shows today and remove anything the owner doesn't need at this moment: an internal word, a second button, a setting that can wait, a number that doesn't help a decision. Say in the notes what you removed.
3. **Design the states, not just the happy path:** empty, loading (what's happening right now), partly done, done, failed (why and what to do), and a returning visit. Each one tells the owner where they are and what's next.
4. **Make it feel alive:** immediate feedback on every action, progress that moves, results that appear as they're ready, motion that explains (respecting reduced motion), never a frozen screen.
5. **Critique your own work before showing it.** Screenshot it at 1440 and 390, then look at it as Meera, Arjun and Sunita: would she know what this is, what to do next, and that it worked? Check it against the principles below and fix what fails. One pass of self-critique per screen, written in two or three lines in `CHUNK-UX2-NOTES.md`.
6. **Prefer the bold, simple answer** to the safe, cluttered one: a guided path over a settings page, a preview over a description, a sensible default over a question, one clear sentence over three hedged ones.

The final output must be something you'd proudly show as best-in-class: every issue in the review solved at its cause, not patched with more text.

## Design principles (judge every screen against these)

1. **One helper, one home, one path.** Every assistant has one home. A checklist on it is always visible and always tells you the next thing to do. No second workspace, no link to find.
2. **Show, don't summarise.** Never "Learned 5 pages" without the five pages. Every count opens into what it counts. Every fact shows where it came from.
3. **Never lose what someone tells you.** Every answer an owner types is kept, visible and editable. If we can't use it yet, we say so next to it. A sample never silently replaces a real answer.
4. **Always alive.** Any wait over 2 s shows what is happening right now ("Reading Volunteer page · 3 of 4"), with the result appearing piece by piece.
5. **One primary action per screen.** It's filled and obvious. Everything else is secondary.
6. **Plain words, the owner's words.** "Assistant" everywhere. No internal terms or raw statuses. Grade-6 English: short sentences, a word and an icon together.
7. **Safe, calm, never scary.** Safety is visible and explained in human terms ("If someone says they're in danger, it gives them 112 and 14416"). No dollars, no "can't be changed", no unexplained "Failed".
8. **Earn trust with proof.** After each step, show the owner evidence it worked: the fact it learned, the answer it gave with its source, the person who chatted.

## Decisions (27 Nov, Shehbaz)

- **No self sign-up.** Ally admins create chatbot users and assign credits and seats. The way in is designed for an invited person.
- **Phones stay blocked from creating.** Say so before the tap, not after.
- **Every assistant shows its checklist**, with done items ticked, before and after going live.
- **Template answers are never thrown away.**
- **Show exactly what was read and what it knows.**
- **The look is too flat**: people couldn't tell what was going on.
- **Seats and the team are confusing** (P16, P17, found by Shehbaz): fix the words and controls; the plan and seat model itself doesn't change in this block.

## 1. The way in (P1, P2)

- **Two places, two audiences.** `/assistants` is only for people building assistants; nothing about creating logins, credits or seats appears there. Adding people who can build (any number of custom logins), assigning credits and assigning seats is for Ally's system admins only, in the **Assistants admin** section of the main admin route (`/admin`, the staff console from #381).
- **In Assistants admin:** one screen to add a person who can build assistants: email, credits, seats, done. Audit what #381 and the credits work already do (including granting credits by sign-in email), and fill only the gaps; don't rebuild it. The new person's welcome email (if the app sends one; otherwise a link the admin copies) goes straight to **New assistant** on `/assistants`.
- **Login**, unknown email: "We don't have an account for this email. Ask your Ally contact to add you." No sign-up link.
- **`/assistants` empty state**, for someone who can build: one line on what an assistant is, a picture, and **Make your first assistant**. For someone who can't: "Ask your Ally contact to let you make assistants."
- **New assistant** in "+ Create" and page search, only for people who can build.
- **Newest assistant first** in the list; abandoned empty drafts aren't created (see 2) and old ones are cleaned up (owner's own empty drafts over 7 days old, with a note in the notes file; nothing with content is deleted).
- **Phone:** the button reads "New assistant · on a computer" and is plainly not a primary action; tapping says what to do. Every other page works at 390 px (fix the cut-off tabs: a menu, not a sideways scroll).

## 2. One home with a checklist (P3, P4)

The owner's model is a new helper. The home is organised as five stages, and the checklist is the spine of the whole product:

| Stage | Checklist items (each: done / needs you / not started, with a count) |
|---|---|
| **Tell it about you** | Name and greeting · Your answers (the template's questions) · What it reads from (website, documents, notes) |
| **Check it understood** | What it learned (facts, by source) · Its lists (sample rows replaced) |
| **Keep people safe** | Safety settings explained · Safety test passed in each language |
| **Practise** | Try it (3 questions and the main action) · Test with common questions |
| **Switch it on and watch** | Turn it on · Who can use it · Share the link · First conversation |

- After "Set it up", the owner lands on this home, never on a second builder. The builder form becomes the **Edit** pages behind the checklist items.
- Desktop: the checklist on the left (with "4 of 11 done" and a progress ring), the step in the middle, **Try it docked on the right** at all times, so every change is felt immediately.
- Each item links to its exact place and, when done, returns to the home with the next item highlighted. After going live the checklist collapses to a strip ("Ready · 11 of 11") and reopens on anything that breaks (a source that fails, a safety test that fails, samples left).
- The assistant list shows each card's progress ("6 of 11 · Next: replace sample shifts").
- **Names:** no draft until the first answer; "Untitled assistant" until a name is known; the name updates everywhere at once, including Try it's replies. The first question on every path is "What's your organisation called?"
- One word everywhere: **Assistants**. "Back to Ally admin" only for Ally staff.

## 3. Nothing she said is lost (P5)

- Every template answer is stored and shown under **Your answers**, editable at any time, each with what it became: "→ 3 volunteer shifts", "→ added to What it knows", or "**Not turned into shifts yet. Add them now**" with the text pre-filled.
- Free text that describes rows (shifts, centres, services, timings) is turned into rows with the existing extract prompt, then shown for a one-click confirm. If it can't, it's kept as a note; it is never replaced by a sample.
- Samples are visibly samples (a striped "Sample, replace me" row), counted on the checklist, and the assistant never offers a sample to a real person (check what the go-live gate does today; make it block or warn, and say which in the notes).
- An answer is copied only into the rows it applies to, never into every row.
- Test with Meera's exact answer: "Tue Thu Sat mornings at the desk, kitchen every day 10:30 to 2:30, pickups on weekends".

## 4. Exactly what it read and knows (P6, P7, P15)

- **What it reads from:** each source as a row: its name, type, a plain status ("Reading… page 3 of 4", "Ready", "Couldn't read: the reason · Try a Word file or paste the text", "Check before use"), and what came from it ("4 pages · 23 facts"). Click opens the pages read (with their addresses), the facts taken from each, and anything skipped with why.
- One honest summary everywhere: "Learned from 4 web pages and 1 document · 37 facts". `/` and `/index.html` are one page. "Still reading" only while something is.
- **What it learned** ("What it knows", kept as it is, with "Correct this") becomes the checklist's second stage, not a hidden tab.
- **Hindi PDFs:** strip NUL characters before saving text (`kb-ingest.service.ts`); a test with a Devanagari PDF. Fix the state where a PDF shows "Couldn't read" but was used.
- **Personal details check:** show the found text in context ("We found a phone number: **98000 11223** on page 1"), with "It's fine, use it" / "Don't use this file"; never flag the assistant's own contact number; one row per page.

## 5. Chat with Ally that understands (P8)

- Questions get answers, not changes: "What did you learn about us?" gets a short summary and a link to What it learned.
- A greeting is not a safety rule. Only real safety settings are refused, and a refusal names the rule and offers what can be done ("I can't remove the crisis reply. Your greeting can still change: **Edit greeting**"). Re-run the builder's safety must-pass: removing the crisis reply, lowering the pack, hiding crisis numbers are still refused.
- Facts an owner types are saved to What it knows and shown ("Added: the grant is up to ₹15,000").
- Change cards in plain words ("Language: English → Hindi"; "Make this change / Don't change").
- Copilot and Form are named for what they are: **Tell Ally in your words** / **Fill in a form**, side by side, showing the same state.
- Prompt changes go to the Skills Store prompts (`ally_ai_builder_change`, `ally_ai_builder_extract`); list them in the notes for publishing.

## 6. Safety test, testing, turning on, sharing, the Inbox (P9–P13)

- **Safety test:** while running, show each test message and the reply as it comes. On a failure, show what it said and one next step; retry once automatically before calling it failed. List every language turned on, each with its own result.
- **Test with common questions:** the reason on the row; judged only against what was asked; questions in the assistant's main language; never a language code in the text; "7 look right · 3 to check".
- **Turning it on:** one message: "**It's on.** Only people you add can use it. **Add people**." Credits: "Uses your free credits. You won't be charged." (no dollar amounts to owners; the budget stays in Settings for those who look). "From now on, changes are saved as a draft until you press **Publish changes**." "People", never "customers".
- **Who can use it: emails only for now** (decided 27 Nov). The invite box takes email addresses only ("Add their email"); a phone number typed in gets "For now, add their email. Inviting by phone number is coming soon." Phone numbers already on access lists keep working on WhatsApp exactly as today, and are shown as such ("Phone · WhatsApp only"); nothing is removed. Phone invites come back in WA-C with sign-in by WhatsApp (`chunk-wa-c.md` §4). Status: "Can chat · send them the link", with **Copy link** and **Share on WhatsApp** (the owner's own WhatsApp, with the link in the message) next to the list. Public: hide it until it exists.
- **Inbox:** opens on All until someone is waiting; the empty text says "Nobody needs you right now · See all 3 chats"; the tab and page are both "Inbox". Channel chips at the top (**All · WhatsApp · Chat page · Website**) with counts. Channels → WhatsApp shows "**See WhatsApp chats (n)** · n live now", opening the Inbox filtered to WhatsApp. A live dot and unread count on the Inbox tab; a chat with a new message moves to the top.

## 6b. Plan and places, and the team (P16, P17)

**Seats (P16).** The model stays as decided on 19 Nov (Ally admins assign plans and seats; each invited chatter uses a seat; public and WhatsApp people don't; each seat carries its own monthly message allowance). Only how it's shown changes:

- One name for the page and the menu: **Plan and usage**. A seat is shown to owners as a **place for an invited person**: "Places for invited people: 3 of 5 used".
- Find which of the two contradicting lines is true in the code ("Each person you invite… uses a seat" vs "People you invite don't need a seat on your plan"), delete the wrong one, and say it once in plain words: "Each person you add to Who can use it uses one of your 5 places. People chatting on WhatsApp or a public link don't."
- Show the count where places get used: on **Who can use it**, next to "Add". When adding would use the last place: "This uses your last place. To add more, ask your Ally contact." Never leave someone silently on "No seat": the row says "Can't chat yet: no place left · Ask Ally for more".
- The allowance explained once, on Plan and usage: "Each place includes 500 messages a month for that person." (If you find the per-seat allowance isn't actually enforced, say so in the notes and show only what is.)
- "Renews", "Lapsed" → "Renews on 3 Dec", "Ended on 3 Nov". Buying or adding places stays with Ally admins in Assistants admin (§1); owners see "To add places, ask your Ally contact."

**Team (P17).**

- Panel title: "**People who help run this assistant**", with a pointer: "To let people chat with it, go to **Share → Who can use it**." The Share page points back the same way.
- Roles become **one choice** (radio buttons), most to least access, each with its description under the selected one: **Author** (runs everything, including the team and removing the assistant) · **Editor** (changes what it knows and how it answers) · **Responder** (reads chats and replies to people) · **Viewer** (can look and try it, changes nothing). Check how the API stores roles today; if it allows several, map the single choice to it and write down the mapping in the notes.
- No role is pre-selected on a new invite; the owner must choose.
- Your own row has no ×. One action: "**Leave this assistant**". If you're the only Author: "You're the only author. Make someone else the author before you leave."
- "Hand over authorship" → "**Make someone else the author**", with "They'll be able to change everything, including removing you."
- "Assistant" throughout ("Made this assistant", not "CREATED THIS CHATBOT").
- **Team invites and admin-only logins:** check whether a team invite to an email with no account creates a login. If it does, that contradicts §1 (only Ally admins create logins): stop and ask before changing it, and describe what happens today.

## 7. Make it feel alive and clear (the "too dull" finding)

Within `DESIGN.md`'s tokens and components (extend them there, not ad hoc):

- **Hierarchy:** one filled primary button per screen; section headings that say what to do ("Check what it learned"), not what the thing is ("Knowledge").
- **Progress you can see:** the checklist ring; each stage's state in colour and icon (done, needs you, failed, in progress), never colour alone.
- **Live activity:** website reading shows pages appearing with their titles and fact counts; the safety test and the common-questions test show each item as it finishes; Copilot shows "Reading your request… Drafting the change…".
- **The assistant has a face:** its name, an avatar or initial in the organisation's colour, and the greeting, at the top of the home and in Try it, so the owner sees *their* helper, not a form.
- **Moments of proof:** the first correct test answer gets a short highlight with its source ("Answered from page 2 of your PDF"); turning it on gets a calm confirmation screen with the link, QR and next step.
- **Empty states** that teach: each section says what goes there and gives the one action to fill it.
- **Accessible and calm:** 16 px body text minimum on the builder, AA contrast, visible focus, reduced motion respected, no walls of text (a "Tell me more" for detail).

**Design check-in (not a stop):** early on, save desktop (1440) screenshots or a clickable mock in `docs/agents-v2/screenshots/ux2-design/` and tell Shehbaz they're there: the assistant home with the checklist, What it reads from (reading, ready, failed), Your answers, the safety test running, the turned-on screen, Who can use it with the places count, and the Team panel; plus the list at 390 px. Keep building meanwhile, starting with the parts that don't depend on the look; change course if he replies.

## 8. The chat page people see (P14)

- Reply in the script the person wrote in (Devanagari in, Devanagari out); keep first replies to about 60 words with a "Tell me more"; check on the use-case suite that in-data accuracy doesn't drop.
- Memory consent as its own small card after the person's second message, never stuck onto an answer; no "Show what I did:" debris.
- Sign-in in the assistant's language.
- **Crisis information on the cover (stop 3):** it stays on every assistant's page (decided earlier: crisis information before any code). Propose a compact one-line bar for non-helpline packs ("Need urgent help? 112 · 14416") and the full panel, with the organisation's own number, for helplines. Wait for approval before changing it.

## 9. Small fixes from the review

The callback card using the given name and time ("Arjun", "7 pm"), not "Test visitor" and "evening"; "Done: you're registered for Rohit Deshmukh" (registered *for the shift*, *as* the person); a Marathi promise of "listeners" when Marathi is off and nobody replies; a "what does it cost?" starter on a free service; double toasts on one error; "It can't be changed" next to the link; "1 example entries"; Change-your-assistant suggestions that fit the template; the safety terms promising alerts with no place to say who gets them (add "Who gets alerts" to the Safety step).

Also, for every future test run: **a fresh database must build from migrations** (the first migration fails on an empty database because `scenarios` doesn't exist). Fix it so `ally_<name>` can be created empty and migrated.

## Words

Apply the review's glossary (section 4) with these choices: **Assistant**; **Turn it on** (was Go live); **Safety test**; **Test with common questions**; **What it reads from**; **What it learned**; **Your answers**; **Who can use it**; **Reply yourself** / **Hand back**; **Inbox**; **Plan and usage**; **Places for invited people**; **People who help run this assistant**; **Make someone else the author**; **Leave this assistant**. All new and changed texts in one file for stop 2.

## Order of work

1. Quick wins first (about a day): the words, the Inbox default, the turn-on message, no dollars, the placeholder name, NUL characters, `/index.html` dedupe, the personal-details wording, the checkup's "hi," and language, the empty database migration, the seat and team wording and the contradicting seat line, emails-only invites.
2. The design check-in screenshots (§7), then keep going without waiting.
3. The home and checklist (2), Your answers (3), What it reads from (4).
4. Chat with Ally (5), the safety test and sharing (6), plan, places and the team (6b), the visual work (7).
5. The chat page (8), small fixes (9).
6. The persona re-run, the texts stop, then the PR.

## How we know it's the best

Re-run the review's three personas with the same Playwright method on a fresh database and compare with the review's journey table:

- Meera finishes **unaided in under 20 minutes** (was 45 with help) with no "would close the tab" moments.
- Sunita's Hindi PDF is read; she finishes without a workaround.
- Every checklist item's state matches reality on every screen; every count opens into what it counts.
- No internal word left on any owner screen (a test that greps the rendered pages for the glossary's left column).
- Each persona's "confidence" at the end (would they let it talk to the people they serve?) is written down with the reason.
- Playwright at 1440 and 390, light and dark, axe clean.

## Done when

- [ ] The way in, the home with its checklist, Your answers, What it reads from, Chat with Ally, the safety test, sharing, the Inbox, plan and places, and the team as above
- [ ] The design checked in and built; texts approved
- [ ] The three personas re-run and meeting the targets
- [ ] `CHUNK-UX2-NOTES.md` (with the Skills Store prompts to publish), `PR-UX2.md`, the Progress row <!-- docs-path-lint: planned -->
