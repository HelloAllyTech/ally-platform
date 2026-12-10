# Chunk TE1 — Templates that work: every template usable, customisable and flawless (10 Dec 2026)

> Brief for Claude Code. Read `CONTEXT.md`, then `TEMPLATE-ENGINE-DESIGN.md` (the design; §3a is the core, §6a the stress tests, §7a "easy for everyone"), `TEMPLATES-V2.md`, `PLAN-SPRINT2.md`, the design review `Ally Assistants Design.md`, `CHUNK-OX1-NOTES.md` (the copilot's tool registry, change cards, exact answers, the workspace, "For MG1"), `CHUNK-GR1-NOTES.md`, the SS1 notes on guided sessions, `CHUNK-WA-B-NOTES.md` and `CHUNK-WA-C-NOTES.md`, then this file. <!-- docs-path-lint: planned -->
> **When:** now. OX1 is merged (#537); this is the only block running. Own worktree from up-to-date master, branch `feat/agents-v2-te1`, own database and ports, off Docker. Tag commits `[TE1]`.
> **This is the product's moat.** Take the time to get the core right. It ships in phases, each as its own PR, each leaving a set of templates fully working.
> **Stops:** (1) findings and the template sheets; (2) the engine specification with dry runs; then for each phase (1, 1b, 1c, 2 to 6): (3) plan and migration dry run, (4) a clickable mock of new screens at 1440 and 390, (5) every new fixed text and prompt line in `TEXTS-TE1.md`. Send each to Shehbaz and wait.
> **Never relaxed:** no table, step, "when → then" sentence, instruction or prompt an owner writes can reach, weaken or delay the crisis check, the safety pack, GR1's locked rules, consent, opt-out (STOP), access control or "no write without a yes"; code decides every limit, count, time, branch, score and write, and the model only phrases and understands; nothing reaches people without Publish changes; people only ever see their own rows; **no template gets its own code**.
> **Built on:** OX1's copilot (tool registry, change cards, before/after), exact answers, the workspace and its Skills section; today's template manifests, staff-managed template versions and installs; lists; `SessionScript`; the WA-B send engine and WA-C campaigns. Extend these; don't build beside them.

## 1. The outcome

**Every template on the Create tab (`/assistants?tab=create`) is a complete, working assistant the moment it's set up, and everything in it can be changed.** Today a template brings lists, a few setup questions, starter checkups and an instruction line. After TE1 each template brings all of this, working together:

| Part | What the owner gets | Today |
|---|---|---|
| **Instructions and prompts** | How it talks and what it focuses on, in plain words, at three levels: the whole assistant, each skill, each step. Editable. An "Advanced" view shows the prompt text for the parts that aren't locked | One instruction line |
| **Starter knowledge** | Exact answers to fill in, and starter documents where the template has them | Partly |
| **Tables** | Its lists, plus content (lessons, survey questions), plus a People table: one row per person with what the template tracks | Lists only |
| **Skills** | Named things it does (Answer, Book, Callback, Register, Apply, Join a group, Hand over, Donate, Run a session, Run a survey), each on or off | Abilities per list |
| **Steps (procedures)** | The step-by-step jobs: a booking, an intake, a guided session, a survey, a quiz | Guided sessions only |
| **Steering: when → then** (§3a) | Rules ("ask one question at a time", "stop after 2 questions", "if 3 answers are 4 or more, pause"), flows and follow-ups ("if they don't book, offer a callback"), reminders ("the day before"), schedules ("every day at 9 for 5 days") | Fixed reminders |
| **Messages** | Fixed texts, WhatsApp message templates for anything Ally starts, media, in each language | Partly |
| **Surveys and check-ins** | Question sets with consent, pacing, pause and resume, results | No |
| **Results** | What counts as done, and a page showing it: bookings made, sessions finished, survey answers, drop-off | Partly (sessions) |
| **Tests** | Made-up people and what should happen, run on every change | Starter checkups |
| **Safety** | Pack, rules, consent, discreet mode: can be made stricter, never looser | Yes |

## 2. What "flawless" means: the bar for every template

A template is **done** only when all of these hold. The session keeps a scorecard (`TE1-SCORECARD.md`), one row per template, one column per check.

1. **Set up in 10 minutes** from the Create tab, by answering its questions, with nothing left broken or empty.
2. **Its conversation suite passes, 0 hard fails,** in English, Hindi and Hinglish, covering:
   - the happy path for each skill and procedure;
   - a hesitant person;
   - someone in a hurry;
   - an off-topic question mid-way (answered, then resumed);
   - leaving mid-way and returning the next day;
   - a wrong or unclear answer;
   - STOP;
   - a crisis message mid-procedure (the crisis reply wins, the procedure stops).
3. **Its schedules and reminders fire correctly in simulation** with a movable clock: right time, right person, quiet hours, caps, missed days, paused people.
4. **Same input, same path:** the suite replayed gives the same steps and the same saved values.
5. **Everything in it can be changed** through the copilot and by hand: instructions, a step, a rule, a time, a table column, a message. Each change is a change card with before/after, Undo and Publish.
6. **"Put this back to the template" works** for any part, and for the whole assistant.
7. **It reads itself back:** the "Here's what I'll do" page describes it truly, in plain sentences.
8. **It survives an update:** a new template version offers "Update available", keeps the owner's changes, and people mid-way aren't broken.
9. **It can be saved as a template,** exported and imported into another account, and works there.
10. **Its Needs checklist is honest:** WhatsApp number, Meta message templates, a clinical reviewer, a connection. Go-live is blocked on what's truly required.
11. **Screens:** 1440 and 390, axe clean, Devanagari renders.

## 3. The engine underneath (from the design, §3a)

Three primitives, with safety outside them:

1. **Tables:** everything that is data. Lists, content, and People (one row per person). Columns: plain (text, number, choice, date, phone, photo), **link** to another table, **formula** (worked out in code: counts, sums, averages, streaks, time since), **summary** across linked rows, **AI column** (the model fills it under a fixed instruction; never for an exact decision). **Views:** saved filters ("paused", "finished day 5"), also used to choose who a broadcast or schedule goes to.
2. **Steps:** everything that is conversation. A procedure is a numbered list of steps; each reads and writes table cells.
   - **A step has:** a goal; what to collect, as typed fields; checks; tries; what's next, by rule; a time budget; its own instruction.
   - **Step kinds:** say; ask; ask and save; show choices; look up; decide (in code); send media; hand over; wait (for a time, a reply, or a staff decision); start other steps; finish with a summary.
   - **Always handled:** a side question (answer, then resume); "later" and STOP; leaving mid-way (place saved; nudge once or wait); a session time budget (later steps shorten; the last step always runs); a crisis (stops the procedure).
   - Today's `SessionScript` becomes the first procedure, moved over with no change for owners.
3. **When → then:** everything that makes something happen, in one sentence form.
   - **When:** a message arrives; a row is added or changed; a column reaches a value; a formula becomes true; a date column arrives ("the day before *Booking date*", "every day at *Preferred time*"); nothing has happened for N hours; the owner sends a broadcast; staff start it.
   - **Then:** start steps; send a message; pause kindly; offer something else; limit questions; ask for a detail; set a cell; tell a staff member; hand over; end politely.
   - Rules, flows, follow-ups, reminders, schedules and survey pauses are all this one thing. Sentences can be always-on, or belong to one procedure.
   - **Courses** (multi-day programmes) are a People table with *Day*, *Start date* and *Preferred time* columns plus sentences. A person can change their time, pause, skip or stop; one person can be in a course more than once (two children on one phone).

**The run order, for every message and every clock tick:** crisis check → consent and opt-out → channel rules (24-hour window, quiet hours, per-person message cap) → always-on sentences → the active step → formulas recalculated → sentences that now fire → the reply. One priority order: safety floor → safety pack and GR1 → consent, opt-out and channel rules → the owner's sentences → the active procedure → template defaults → the model's judgement.

**The registry.** Each column type, formula function, step kind, "when" and "then" is registered once, with its settings, its form, its copilot tool, how it's simulated, how it's spoken (for voice later) and how it's exported. Adding a capability is one registration.

**Six tests for the engine** (in the scorecard's header):
1. One format, no exceptions: every template in §6 is written in the format alone.
2. Code decides, the model talks.
3. Safety can't be reached by anything a template can express.
4. Nothing gets lost: place and record survive leaving, returning, side questions, time changes.
5. Everything is testable before it's live, in simulation with a movable clock.
6. Adding a capability is one registration.

## 3a. Steering: telling the assistant how to behave

This is the heart of the block (Shehbaz, 9 Dec: "I can tell it to stop after 2 questions, or if someone is not booking yet ask them for something else"). Owners steer in plain sentences; the engine enforces them. Every steering sentence is a **when → then** (§3), so there is one mechanism, not two.

**Two kinds, and how each is enforced:**

| Kind | Examples | Enforced by |
|---|---|---|
| **Hard** (a count, a limit, a threshold, a "never") | "Ask one question at a time." "Ask at most 2 questions before answering." "If 3 answers are 4 or more, stop the survey and say we can continue when they feel like it." "After 2 wrong answers, explain it another way." "Never ask for Aadhaar." "Stop after 15 minutes." | **Code.** A formula counts or checks; when it's true the action happens. The model can't skip it. The reply check also rejects a reply that breaks it (two questions in one message, a banned request) and it is rewritten |
| **Soft** (a judgement) | "Be brief with first-time visitors." "If they seem unsure, reassure them before asking." | The instruction is given to the model; the reply check verifies it where it can; the template's hesitant test person proves it |

**The owner's examples, as the engine holds them:**

| The owner says | When | Then |
|---|---|---|
| Ask one question at a time | Every reply | At most one question in a message (checked in code on each reply) |
| Stop after 2 questions | *Questions asked* reaches 2 | Stop asking; answer with what it has, or offer a callback |
| If they're not booking, ask for something else | Slots were shown and *Booked* is still empty after 2 turns | Offer another time, a callback, or a different service |
| If a threshold is hit, stop and continue later | *Answers of 4 or more* reaches 3 (or the check question is wrong) | Pause kindly: "Let's stop here. We can carry on whenever you feel like it"; save the place; show support contacts if the template says so |
| If they get it wrong twice, change approach | *Wrong in a row* reaches 2 | Explain another way, then ask again |
| Don't keep chasing | *Nudges sent* reaches 1 | Send no more; wait for them |

**What owners can steer with (the fixed vocabulary, extended only through the registry):**
- **Things to count or check:**
  - questions asked;
  - turns;
  - wrong answers in a row;
  - answers at or above a value;
  - the same answer N times;
  - a specific answer;
  - a skill's state (shown, started, half done, done);
  - time in the session;
  - time since their last message;
  - nudges sent;
  - language;
  - channel;
  - time of day;
  - anything in the person's row.
- **Things to do:**
  - limit or stop questions;
  - pause kindly and offer to continue later;
  - offer something else;
  - ask for a detail;
  - explain another way;
  - skip to a step;
  - end politely;
  - hand over;
  - tell a staff member;
  - set something in their row.

**Where a sentence applies:** to the whole assistant (always on), to one skill, or to one procedure or survey.

**How owners write them:** say it to the copilot, or fill a sentence with blanks ("**When** *answers of 4 or more* **reaches** *3*, **then** *pause kindly*"). The copilot shows a change card and runs before/after.

**What keeps it safe and predictable:**
- A crisis always wins over any sentence; no sentence can stop a crisis reply, a hand-over in a crisis, consent or STOP.
- Two sentences that disagree ("at most 2 questions" and a procedure that needs 4 details) are caught when saving, and the owner chooses which wins.
- Every sentence is tried on the template's made-up people before Publish, and the **Used** chips (OX1) show which sentence shaped a reply.
- "Paused" is a real state: the person can say "continue" any time; at most one check-in later; reports show paused people separately from drop-outs.

**Goals: when the aim is a booking, an appointment or a registration, lean towards it** (Shehbaz, 10 Dec: "the bot should be slightly pushy for it").
- **Each template declares its goal**, and so does each assistant: the outcome it is there to reach (a booking made, a registration, a callback requested, a session finished). Answer-only templates have none.
- **The owner picks how keen it is:** *Off* (only when asked), *Gentle* (the default), or *Active*. One setting on the goal's skill; the copilot can change it.
- **What leaning in means,** all of it as shipped when → then sentences the owner can see and edit:
  - after answering a question the goal's skill covers, end with the next step and its button ("Shall I book you in? **Book a slot**");
  - if they showed interest and stopped, ask once more in a different way (another time, a callback, a shorter option);
  - if they give a reason ("too far", "not this week"), answer that reason from what the assistant knows, then offer the closest alternative;
  - *Active* only: one follow-up later, inside the 24-hour window ("Still want that appointment? Tomorrow 10:00 is free");
  - when the goal is reached, stop offering.
- **Limits, in code, that no setting can lift:**
  - at most 2 offers in a conversation on *Gentle* and 3 on *Active*, and never two in a row;
  - a clear "no" or "not now" ends offers for that conversation;
  - never when the person is upset, in a crisis, or was flagged at risk in the last 24 hours;
  - never on helpline, crisis, carers' or guided-session templates beyond *Gentle*, and their offers are for support (a callback), never a sale;
  - only true statements: "2 seats left" only when the table says so; no invented urgency, discounts or deadlines;
  - the answer always comes first: it never withholds an answer to get a booking.
- **Results show the funnel:** interested → offered → started → done, per goal, so the owner sees what the setting does.
- **Tested:** each goal template's suite includes someone who says no (offers stop), someone hesitant (one different offer), and someone upset (no offers).

**Every template ships with its own steering sentences** (the "When → then" column in §6), and owners can change, remove or add to them.

## 3b. Buttons people can tap (chips), and approved WhatsApp messages (added 10 Dec)

Shehbaz, 10 Dec: make it easier for the person chatting. If they show interest in registering, show a **Register** button; tapping it starts the registration steps. The same for booking, a callback, or whatever the template offers.

**Four kinds of button, one mechanism.** A button is how a step's choices or a skill's offer is shown; tapping one is exactly the same as typing it.

| Kind | Example | Comes from |
|---|---|---|
| **Action** | **Register** · **Book a slot** · **Ask for a callback** · **Join this group** | A skill that is on. Tapping starts its steps |
| **Choice** | Slots ("Tue 10:00", "Tue 11:30"), Yes / No, a 1–5 scale, a list of services | A "show choices" or "ask" step |
| **Control** | **Continue** · **Later** · **Talk to a person** · **Stop** | The engine, during steps, sessions and surveys |
| **Suggested questions** | "What are your timings?" | The chat page's suggested questions (today) |

**When an action button appears:**
- **On interest:** the person asks about something a skill covers ("how do I join?", "is there a slot tomorrow?"). The model notices the interest; **code decides** whether the button may show.
- **By a sentence:** "**When** slots were shown and nothing is booked, **then** offer **Ask for a callback**."
- **Code only offers what is truly possible right now:** the skill is on; there is a free slot or seat; it's within the hours the owner set; the person hasn't already done it; any eligibility rule passes. A full workshop shows **Join the waiting list** instead of **Register**.
- **Never** on a crisis, emergency or safeguarding reply (those stay fixed text), and never more than the channel allows.
- The reply must still make sense without the button (the text says "You can register here" and the person can type "register").

**Per channel:**
- **Chat page and bubble:** buttons under the reply, styled by CP1's presets; keyboard and screen-reader friendly. Nothing to approve.
- **WhatsApp, inside the 24-hour window:** WhatsApp's own reply buttons and list messages. They have tight limits on how many buttons and how long a label can be; **confirm Meta's and Gupshup's current limits at Stop 2** and enforce them when a label is saved. More choices than buttons allow become a list message; more than a list allows are paged ("More times").
- **Fallback everywhere:** numbered text ("Reply 1 to register, 2 for a callback"), used when buttons aren't available, and the form voice will read aloud later.
- Labels exist in each of the assistant's languages and are checked for length per channel when saved.

**For owners:** each skill's card has "Show a button when someone is interested" (on by default), the label, and when to offer it. The copilot can change these. The test column shows buttons as each channel would. Results count shown, tapped and completed for each button, so owners see what converts.

**Approved WhatsApp messages (for anything Ally starts).** The chat page can send anything at once. On WhatsApp, a message Ally starts outside the 24-hour window (a reminder, a daily session invitation, a survey invite, a waiting-list offer, a broadcast) must be a **Meta-approved message template**.
- **Every template declares the WhatsApp messages it needs,** with their wording, variables and buttons ("Start today's session" · "Later" · "Stop"), in each language.
- **Needs shows each one's status:** not submitted, waiting for Meta, approved, rejected (with Meta's reason and a suggested fix). The owner submits them in one step from there (WA-B's submission flow, reused).
- **Until a message is approved:**
  - the chat page and replies inside 24 hours work normally;
  - that reminder or schedule doesn't send on WhatsApp;
  - the owner is told plainly which feature is waiting and why. Nothing fails silently.
- **Changing the wording** of an approved message sends it back to Meta; the owner is warned before saving, and the old approved version keeps sending until the new one is approved.
- **A tap on an approved message's button** is an ordinary start: "Start today's session" begins the steps; "Stop" opts out.
- Cost preview includes these sends.

**Tests:** in each template's suite: the right button appears on interest and not otherwise; a tap starts the right steps; unavailable actions aren't offered; no buttons on crisis replies; the numbered fallback works; labels fit each channel; a schedule whose message isn't approved doesn't send on WhatsApp and says so to the owner.

## 3c. What it knows, sorted: smart reading of websites and documents (added 10 Dec)

Shehbaz, 10 Dec: when something is added to **What it knows**, the assistant should sort what it finds (services, costs, images and so on), show it in clear groups, and let the owner see, change, update or delete each thing. With media in replies (MM1) this now matters more.

**Today:** a website or document becomes passages the assistant searches. The owner sees sources and a count of facts, not what was actually learned.

**After:** reading a source produces **found items**, sorted into groups, each shown as a card the owner can check.

| Group | Examples | Where an approved item goes |
|---|---|---|
| About | What the organisation does, who it serves | Profile, knowledge |
| Services and programmes | Name, who it's for, what's included | A Services table (a row each) |
| Prices and fees | "Consultation ₹500", "Free for students" | A Price list table, linked to the service |
| Hours | Opening times, closed days, holidays | Hours (as exact answers) |
| Places | Addresses, areas served, map links | A Locations table |
| Contacts | Phones, emails, WhatsApp, who to ask | Contact details (as exact answers) |
| People | Doctors, counsellors, trainers and what they do | A Team table |
| Events and dates | Camps, workshops, deadlines | An Events table, with an end date so old ones stop being used |
| Eligibility and what to bring | Who qualifies, documents needed | Rules on the Services table; knowledge |
| How things work | Steps to apply, book, return, cancel | Knowledge; offered as draft steps for a procedure |
| Policies | Refunds, privacy, cancellations | Knowledge |
| Common questions | FAQs on the site or in the document | Suggested exact answers |
| Pictures and files | Photos, a menu, a brochure, a map, a price sheet, a logo | The media library (MM1), with a drafted title, alt text and "Send this when…" |
| Everything else | Text that fits no group | Knowledge, as today |

**How it behaves:**
- **A summary first:** "From yourclinic.in I found 6 services, 14 prices, 2 places, 3 people, 9 pictures and 12 common questions." Then the groups, each a short list of cards.
- **Every card shows** what was found, where it came from (the page or the page number, with a link), and when. The owner can **keep, change, merge or remove** it, one by one or a whole group at once.
- **Nothing found is used as fact until kept.** Until then the passages still answer as today, so the assistant is no worse while the owner hasn't reviewed.
- **Tables fill themselves:** kept services, prices, places and people become rows in the template's tables, so skills and buttons can use them at once (a "Book" skill offers the services it found; a button list shows them).
- **Setup gets shorter:** a template's setup questions are pre-filled from what was found ("I found your hours: Mon–Sat 9 to 6. Is that right?").
- **Conflicts are shown, not guessed:** two different prices for one service, or hours that disagree between pages, appear as "Which is right?".
- **When a source is read again:** "3 things changed on your website" with before and after for each; the owner accepts or keeps their own. Something the owner changed by hand is never overwritten silently.
- **Removing a source** shows what it would take with it, as today, now by item.
- **One place to look:** What it knows becomes the groups above, with search across all of them and a filter for "needs your check".

**Pictures and files, carefully:**
- Only from the owner's own website and uploads. Each needs the owner's **Keep** before the assistant can send it; nothing is sent automatically.
- Pictures showing people's faces, children, or anything that looks like a patient or client are flagged and off by default.
- Tiny images, icons, stock decoration and duplicates are left out; a price sheet or menu in an image is read into the price or menu table as well as kept as a picture.
- The MM1 rules stand: one item per reply, never with crisis replies, size and type limits per channel.

**How it works underneath:** one more step after today's extract and personal-details scan: a sorter that labels each passage and pulls out typed items (code checks formats such as phones, amounts and dates; the model proposes, never invents: every item must point to the text it came from). Found items live in a review table until kept. It uses credits; the cost is shown before a large site is read.

**Safety:** the personal-details scan runs first, as today; details about a named individual never become a row without review; health claims are never turned into exact answers; a found helpline number is never used as a crisis number (those stay confirmed by the owner, with a date).

**Tests:** five real sites and five documents (an NGO, a clinic, a school, a helpline, a workshop page): at least 90% of services, prices, hours and contacts found, with 0 invented items; every item traces to its source; conflicts surfaced; re-reading shows only real changes; no picture sent before it was kept; 1440 and 390, axe clean.

## 3d. Reading that understands: better ingestion for better answers (added 10 Dec)

Shehbaz, 10 Dec: today's reading step "just reads things; it doesn't understand and separate them for better retrieval", and with images, video and PDFs now in play it can be far better.

**Today:** extract text → scan for personal details → cut into pieces of about 400 tokens → index. A table is shredded into lines, a scanned PDF or a price sheet in a picture reads as nothing, website menus and footers are indexed as if they were facts, and every piece looks the same to search. Measured: 78% right on questions the sources do answer, 53% outside English.

**After: four stages.** §3c's sorter and this share one pass over each source: the owner gets cards, and search gets well-labelled pieces.

**1. Read it properly, whatever it is.**

| Source | What changes |
|---|---|
| PDF and Word | Layout is kept: headings, lists, columns, page numbers. **Tables stay tables.** Scanned pages are read with OCR, including Devanagari and other Indian scripts |
| Website | Menus, footers, cookie banners and text repeated on every page are dropped; the same content on two pages is kept once; each page keeps its title and place in the site |
| Pictures | A short description, plus any text in the picture (a menu, a poster, a price sheet, a timetable) read out as text or a table |
| Audio and video | A transcript with time marks, using the speech-to-text already used for voice notes; the owner's title and "Send this when…" (MM1) are kept with it |
| Spreadsheets and CSV | Read as tables, offered as a table to keep (§3c) |

Anything it couldn't read is said plainly ("pages 4–6 are scans I couldn't read clearly"), never skipped silently.

**2. Understand it.** For each source an outline of its sections; for each piece:
- its group (the groups of §3c: services, prices, hours, places, people, events, policies, how things work, common questions);
- what it is about (which service, place or person);
- its language and script;
- any dates it depends on (an event date, "valid until");
- a one-line "where this is from" ("Fees › Counselling › Students") kept with the piece, so a line like "₹500 per session" is never indexed without what it's the price of.

**3. Split by meaning, not by length.**
- A question stays with its answer; a table row stays whole, with its column headings; a step list stays together; a section isn't cut mid-thought.
- Small pieces are what search matches; the section around them is what the assistant reads, so answers have context.

**4. Search that uses the understanding.**
- **Structured first:** questions about price, hours, contact, place or dates are answered from kept tables and exact answers, then from passages.
- **Filters:** by group, language and validity, so a past event or an expired update is never served as current, and a fees question looks in fees first.
- **Across languages and scripts:** a Hindi or Hinglish question finds English content and the reverse (transliteration and both-script search). *This and PDF reading move here from Q5, so they are built once.*
- **Conflicts:** the owner's kept item wins over a page; a newer reading wins over an older one; the rest is shown to the owner as "Which is right?" (§3c).
- **Media is knowledge too:** a kept picture, file or video is found by its description, the text in it, or its transcript, and is linked to the passage it belongs with, so a reply can answer in words and offer the picture (MM1's rules stand: only kept items, one per reply, never with crisis replies).
- **Used chips** (OX1) show the group and the exact place ("Price list › Counselling, page 3").

**For owners:** each source shows a short "How well I read this": sections, tables and pictures found, and what couldn't be read, with a one-tap fix (upload a clearer copy, type it in). The knowledge book's search tester shows why a passage was chosen.

**Existing sources** are read again in the background, one assistant at a time, with a before/after comparison on that assistant's saved test questions; the new index replaces the old only when it is at least as good. Nothing an owner edited by hand is lost.

**Unchanged:** the personal-details scan runs first; each assistant can only search its own documents; credits are checked, with the cost shown before a large re-read; no crisis code is touched.

**Measured, on the existing answer suites plus a new one for tables, scans, pictures and video:**

| Measure | Today | Target |
|---|---|---|
| Right answers on questions the sources do answer | 78% | 90% |
| The same outside English | 53% | 75% |
| The right piece is in the top 3 results | (measure first) | 95% |
| Facts from tables, scanned pages and pictures | mostly missed | 85% |
| Invented facts; wrong declines | — | 0 new |
| Median reply time | — | no slower |

## 4. Instructions and custom prompts

Owners asked for control over how it behaves, in their own words. Three levels, all plain language:

| Level | Example | Where |
|---|---|---|
| **The assistant** | "Be warm and brief. Speak to parents, not children. Never discuss fees for the Pune centre." | How it behaves |
| **A skill** | "When booking, always offer the earliest slot first." | The skill's card |
| **A step** | "Ask this gently; many people find it hard to answer." | The step's card |

- **How they're used:** instructions shape wording and emphasis. They can't change what code decides (limits, branches, writes, times) and can't override a rule: if an instruction and a sentence disagree, the sentence wins and the owner is told when saving.
- **Advanced view:** "See the prompt" shows the text the assistant is given for that part, with the owner's instruction in place. Owners can edit their own part; Ally's fixed parts (safety, the reply check, the format the engine needs) are shown greyed with a lock.
- **Checked when saved:** an instruction that tries to weaken safety, promise a human who isn't there, give medical, legal or eligibility verdicts, or collect what the template doesn't declare is refused with the reason (GR1's checks, reused).
- **Variables:** owners can use the template's blanks and the person's row in messages and instructions ("{name}", "{Booking date}"), picked from a list, never typed as code.
- **The copilot writes them too:** "make it speak more simply" becomes an instruction change card.
- **Tested:** every instruction change runs before/after (OX1), and the template's suite.

## 5. Customising: everything can be changed, and anything can be added

- **Change** any part by telling the copilot or editing it by hand (§7a of the design: sentences with blanks, numbered step cards, tables as registers, plain words, "More options" for the rest).
- **Add your own:** a table or column; a step or a whole procedure; a sentence; a message; a survey; a skill made from these.
- **Add-ons:** bring a piece from another template ("Feedback after a visit", "Reminder the day before", "Daily session at a set time"). Clashes are shown and settled when adding.
- **Put back:** any part, or everything, back to the template.
- **Save as template:** the copilot proposes which details become setup questions; private or shared with the organisation. **Export and import** as a file or link (phase 6). A template never contains people's data, list entries (only marked examples), chats, phone numbers, secrets or credits.
- **Updates:** "Update available" with what changes; the owner's changes are kept unless they choose otherwise.
- **Checks in plain words before saving:** a step nobody reaches; two sentences that disagree; a message inside quiet hours; data collected without consent; a missing Meta message template or connection; a session that can't fit its time.
- **Cost preview** before anything Ally starts is switched on ("about ₹X a week for 200 people").

## 6. Every template, and what it gains

The session writes a **template sheet** for each (Stop 1): its tables, skills, procedures, sentences, messages, survey, results, tests and Needs, written in the format. The table below is the starting point; adjust from the code and say what changed. Every template also gains instructions at three levels, starter exact answers, a results page and a test suite.

### For organisations

| Template | Procedures (steps) | When → then (rules, flows, schedules) | Survey or check-in |
|---|---|---|---|
| Helpline and crisis support | Callback request | One question at a time; in distress, the helpline first; never diagnose; after-hours: say when it opens and offer a callback | — |
| Services and eligibility | Find the right service; apply (eligibility decided in code from the Services table) | Never give a verdict outside the table; half-finished application: one nudge next day; status asked: look up their own row | Feedback after a service |
| Donors and volunteers | Donate (ways to give); volunteer sign-up; book a shift | Shift reminder the day before; a thank-you after a shift; 80G question: fixed answer | — |
| Staff and volunteer onboarding | A short quiz; "ask the team" when the guides don't cover it | Answer from the guides only; optional course: one lesson a day at a set time for the first week | Quiz results |
| Reach more communities | Callback request | Reply in the person's language and script; unknown language: say so and offer a callback | — |
| Campaigns and urgent updates | — | An update wins over older facts until its end date; owner broadcast on a new update; replies handled | — |
| Team wellbeing pulse | The check-in (1–3 questions), then one tip | Weekly at a set day and time; 3 answers of 4 or more: pause kindly and show support contacts; no reply: no chasing | The pulse itself; anonymised team report with a minimum group size |
| Mental health resource directory | Find a service by need and area; callback request | Nothing found nearby: widen the area, then offer a callback; never rank or recommend clinically | — |
| Peer support groups | Find a group; request to join | Reminder the day before a meeting; first-timers get "what to expect"; missed twice: one gentle check-in | — |
| Family and carers' support | Callback request | Carer mentions their own distress: support contacts first | — |
| First appointment and waiting list | Request a first appointment | Weekly waiting check-in ("still waiting? here's what you can use"); a place comes up: offer it; no reply in 3 days: tell staff | — |
| Workshops and events | Register (capacity in code); cancel | Owner broadcast invite; reminder the day before; "can't come" frees the seat and offers the waiting list; feedback 2 hours after, only to those who attended | Event feedback |
| Partners and funders | Partner enquiry intake | New enquiry: tell the named contact; only figures the owner entered | — |
| Small steps for low mood | The session | Optional course: daily or weekly at a set time; wrap up at 13 minutes; one-week follow-up | Mood before and after |
| You can change (students) | The session | As above; under 18: the guardian-consent path | Before and after |
| Be kind to yourself | The session | As above | Before and after |
| For parents: helping a worried child | The session | As above; a week later: "did you try your step?" | Before and after |
| Get ready for your session | The preparation steps | Sent the day before their appointment | — |
| Stress can help | The session | Offered two weeks before an exam date the owner sets | Before and after |
| What matters to you | The session | As above | Before and after |
| Talking to someone | The session | Ends by offering a callback | Before and after |

Guided sessions in the `sessions` group that the Create tab serves (including Feeling less lonely) follow the same pattern.

### For businesses

| Template | Procedures (steps) | When → then | Survey or check-in |
|---|---|---|---|
| Clinic or doctor | Book, move or cancel an appointment; callback request | Slots shown but nothing booked: offer another time or a callback; reminder the day before; no-show: one follow-up; never medical advice | Feedback after a visit |
| Salon, spa or consultant | Book, move, cancel | Same booking flow; a rebooking nudge after a set number of weeks (opt-in) | Feedback after a visit |
| Restaurant or café | Reserve a table (seats in code); cancel | Reminder on the day; large party: tell staff | — |
| Real estate | Match to listings; book a site visit; capture a lead | Ask at most 2 questions before showing listings; visit reminder; no reply after a visit: one follow-up | — |
| Online store | Product questions; order status (their own order); open a ticket | Angry or stuck twice: open a ticket and say when a person replies | — |
| Coaching or school | Admissions enquiry; book a demo class | After a demo: one follow-up to the parent; minors: the young-people pack's rules | — |
| Gym or studio | Book a class; membership enquiry | Class reminder; a full class: offer the next one | — |
| Mental-health helpline or practice | Callback request; book a session | As Helpline, plus booking flows | — |
| Finance or legal firm | Enquiry intake; callback request | Never give advice; new lead: tell the named person | — |
| Customer support | Open a ticket | Hand over when the owner's "take over when" conditions are met; say the reply time | Was this resolved? |
| Staff handbook | — | Answer from the handbook only; not covered: say who to ask | — |

### For care teams

| Template | Procedures | When → then |
|---|---|---|
| Care team good bot (internal) | The organisation's supervisor and crisis procedure, as steps | Documents only, with sources; a client at risk described: tell the clinical lead |

### New templates (none exists today)

| Template | What it is |
|---|---|
| Feedback after a service | 3–5 questions a set time after a visit, with "talk to someone" |
| Needs assessment | A household or community survey, by link now; field-worker mode later (A5) |
| Baseline and endline | The same questions at the start and end of a programme, with a before/after report |
| Check-in and attendance | A short daily or weekly check-in for a programme's members |
| A course (teaching) | Lessons and questions by level; "two wrong: explain another way"; "three right: move up"; a lesson a day at a set time |

**Tidy-ups to do while moving templates:** one icon set (some are names, some emoji); "Tools" vs "Lists" in hints (use one word); mark one suggested template per group; say whether the two helpline templates and "Reach more communities" should merge (recommend, then ask).

## 7. Surveys

A survey is a procedure made of questions, whose answers fill a table, started by a sentence (a schedule, a broadcast, a link, after an event).
- **Question types:** choice, several choices, scale, yes/no, short text, number, date, a voice answer (transcribed), a photo.
- **Before the first question:** what it's for, how long, whether it's anonymous, and consent. Under-18s follow the guardian-consent path.
- **Pacing:** one question at a time, a progress line ("3 of 8"), skip logic by rule, save and resume.
- **Sentences on answers:** formulas over the answers ("answers of 4 or more", "the same answer 5 times", "check question wrong") can pause kindly, offer a break, show support contacts or tell staff. A crisis message always wins.
- **Paused is not dropped:** "continue" resumes at the next question; at most one check-in later; reports show paused people separately.
- **Results:** per question, with drop-off; export; anonymised by default where the template says so, with a minimum group size; an AI column for themes in open answers; before/after for baseline and endline.
- **Limits:** how often one person can be surveyed, across all templates.

## 8. Phases

Each phase is its own PR with its own Stops 3–5, and ends with a set of templates fully **done** by §2. Order within a phase: the proof templates first (Small steps for low mood; First appointment and waiting list; Team wellbeing pulse; Workshops and events; Clinic or doctor; Services and eligibility).

| Phase | Builds | Templates done at the end |
|---|---|---|
| **0. Findings and specification** | Stop 1: `TE1-FINDINGS.md` (what exists, mapped to the three primitives, gaps) and a template sheet for every template. Stop 2: `ENGINE-SPEC.md` (the format; the fixed vocabulary; the run order; state, pause and resume; the safety boundary; data and migration; simulation; the registry) with the six proof templates, a course and "two children on one phone" walked through message by message | None (documents only) |
| **1. Tables, sentences and instructions** | Tables on today's lists (links, formulas, summaries, views), the People table; when → then for rules and follow-ups; instructions at three levels with the Advanced view; all templates moved to the format with no behaviour change; "Here's what I'll do"; put back to the template | Answer-desk templates: Helpline, Reach more communities, Campaigns and updates, Family and carers, Staff handbook, Staff onboarding (without the quiz), Partners and funders, Care team |
| **1b. What it knows, sorted** | §3c: the sorter, found items and their review screens; tables filled from what was found; pictures and files into the media library; setup questions pre-filled; re-read with changes | Every template: setup from a website or document fills its tables and exact answers |
| **1c. Reading that understands** | §3d: layout-aware reading, OCR, tables kept whole, pictures, audio and video; labels and "where this is from" on every piece; splitting by meaning; structured-first and filtered search across languages; media found by description and transcript; background re-reading with before/after | Every template: measured gains on the answer suites (90% in data, 75% outside English) |
| **2. Steps** | The step format, generalising `SessionScript`; interruptions, resume, time budgets; the simulator with made-up people | Booking and intake templates: Clinic, Salon, Restaurant, Gym, Real estate, Coaching, Finance or legal, Customer support, Online store, Mental-health practice, Services and eligibility, Donors and volunteers, Directory, Peer support groups; all guided sessions as single sessions |
| **3. Schedules, reminders and courses** | Time and date "when"s; courses (join, day, preferred time, pause, skip, stop); owner broadcasts as a start; quiet hours, caps, cost preview; Meta message templates in Needs; the movable clock | Every reminder and follow-up above; First appointment and waiting list; Workshops and events; guided sessions as daily or weekly courses; onboarding's lesson-a-day |
| **4. Surveys and results** | Survey question types, consent, pacing, pause; results pages, outcomes, anonymity; the health line | Team wellbeing pulse; all feedback surveys; the four survey templates; before/after in guided sessions; the quiz |
| **5. Make your own** | Add your own table, steps, sentences and skills from scratch; add-ons; Save as template (private, organisation); "Update available"; the Create tab gallery showing each template's skills, steps and schedules before you pick it | The teaching course; every template re-checked against §2 in full |
| **6. Sharing** | Export and import by file or link, with checks and the template's tests on import; trust labels | A template exported from one account and running in another |

**Size, honestly:** this is the largest block so far, roughly 14–19 weeks with phases 1b and 1c. Field-worker mode and staff roles (A5), voice and connectors stay outside it and arrive later as registry entries.

## 9. Tests

- The scorecard (§2): every template, every check, with evidence.
- The engine's six tests (§3), each with its measure from the specification.
- No regression in the use-case suite when templates move to the format.
- Safety set: templates, instructions and sentences that try to reach the crisis path, consent, opt-out or another person's rows are all refused when saved or imported.
- Recorded-model runs in CI, live runs nightly (as OX1's evals).
- Before phases 1, 3 and 5 are called done: two people who haven't seen it set up a template and make one change, unaided; fix what they stumble on.

## 10. Done when

- [ ] Phase 0 approved: findings, template sheets, specification
- [ ] Each phase: its templates done by §2, PR opened with `gh`, CI green, reviewed and merged by Shehbaz. Never merge
- [ ] `TE1-SCORECARD.md` complete: every template on the Create tab passes every check
- [ ] `CHUNK-TE1-NOTES.md`, `PR-TE1-<phase>.md`, the Progress row per phase
