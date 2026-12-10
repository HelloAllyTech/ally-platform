# The template engine: Ally's core design (9 Dec 2026)

> Shehbaz, 9 Dec: templates are the main moat. They must be simple to use and very extensible: anyone can make any kind of template, change its flows, reminders and lists, save it as their own template, and export it. Some templates start with the assistant asking, some with a WhatsApp broadcast, some with the person. This design covers today's use cases and what comes next. It builds on `PLAN-SPRINT2.md` and `TEMPLATES-V2.md`; where they differ, this file wins.

## 1. The idea in one paragraph

**An assistant is a document, and a template is that document with blanks.** Everything an assistant is (what it knows, what it can do, how it behaves, when it reaches out, how it is tested) is described by one structured, versioned document: its **blueprint**. A template is a blueprint with setup questions in place of the organisation's own details. Because of that, "use a template", "change anything", "save my assistant as a template", "export", "import" and "update to the new version" are all the same operation on the same document. Owners never see the document: they see a gallery, a copilot and short forms.

**Why it's a moat.** Competitors ship features; this ships a way to make features without code. Each template carries its own tests and its own results, so templates get better with use, and the library of proven, safety-checked templates for Indian NGOs and small businesses is something nobody can copy quickly.

## 2. What exists today (build on it, don't replace it)

From the code on master:
- **Template manifests** (`UseCaseTemplate` in `chatbot/templates/templates.ts`): group, purpose, safety pack, hand-over, memory, instructions, lists with abilities, setup questions, starter checkups, and an optional **session script**.
- **Staff-managed templates** (`assistant_templates`: a manifest per version, draft and published states, validated by `validateTemplate`), and **installs** that record the template and version an assistant came from.
- **Library templates** that add a persona, rules, documents and suggested questions on top of a base template.
- **Guided sessions (SS1)**: a `SessionScript` with typed steps, a check-in, a state machine (`session-progress.ts`), results and scorecards, behind `ASSISTANT_SESSIONS_ENABLED`.
- **"Add from a template"** on an existing assistant (lists, abilities, lines, checkups).
- GR1 rules, lists with rules and abilities, the WA-B send engine, campaigns, the checkup, OX1's copilot, change cards and working copy.

So the blueprint is **the manifest grown up**, the procedure engine is **the session script generalised**, and add-ons are **"Add from a template" generalised**. Three things are missing: steering rules, starts and programmes, and owner-made templates.

## 3. The blueprint: ten kinds of block

A blueprint is a list of **blocks**. Each block has a type, an id, its settings, and where it came from (which template and version, and whether the owner changed it). Ten types cover every use case in §6. The stress tests in §6a add an eleventh, **Content**, and a per-person **record**.

| # | Block | What it holds | Exists today |
|---|---|---|---|
| 1 | **Profile** | Name, greeting, tone, languages, audience, purpose | Yes |
| 2 | **Knowledge** | Sources, documents, exact answers, updates with an expiry | Yes (OX1 adds exact answers) |
| 3 | **Lists** | A table's fields, rules (capacity, one per person) and what the assistant may do with it | Yes |
| 4 | **Skills** | A named thing it can do (Book, Register, Callback, Donate…): its list, its procedure, its connections; on or off | Partly (abilities) |
| 5 | **Rules** | Steering: when → then, always on | No (GR1 covers safety rules only) |
| 6 | **Procedures** | Step-by-step jobs: intake, application, guided session, survey, quiz | Partly (session scripts) |
| 7 | **Starts** | What begins a conversation and when (§4) | Partly (campaigns, reminders) |
| 8 | **Messages** | Fixed texts, WhatsApp message templates, media, per language | Partly |
| 9 | **Safety** | Pack, GR1 rules, consent, discreet mode. A template can only make these stricter | Yes |
| 10 | **Proof** | Outcomes it should reach, test personas and questions, report definitions | Partly (checkups) |

Two more parts sit beside the blocks:
- **Setup:** the questions a template asks a new owner, each mapped to the blanks it fills.
- **Needs:** what the template requires to work (a WhatsApp number, a calendar, a payment link, a clinical reviewer, an approved Meta message template). The builder shows these as a short checklist.

**The split that keeps it reliable.** Code decides; the model talks. Counts, limits, timing, eligibility, branching on a structured answer, consent, and every write are done in code. The model asks naturally, understands the reply, and pulls out the details. A step says *what* to get; the model chooses *how* to ask.

**One priority order, everywhere:** Ally's safety floor → safety pack and GR1 → consent, opt-out and channel rules (24-hour window, quiet hours, frequency cap) → the owner's rules → the active procedure → template defaults → the model's judgement.

## 3a. The core, simplified: tables, steps and "when → then" (added 9 Dec, after Notion and Clay)

Shehbaz asked for a core in the spirit of Notion and Clay. Both are powerful because their core is tiny: Notion is blocks and tables with typed columns, formulas and templates you duplicate; Clay is tables where each row is a record and each column does work (looks something up, runs AI, sends something), only when its condition is met. Applying that here collapses the eleven blocks into **three primitives**, with safety outside them. The eleven block types of §3 remain as the *kinds of thing* a template contains; underneath, each is one of these three.

**1. Tables: everything that is data.**
- Lists (bookings, slots), content (lessons, menu items, survey questions), each person's record (level, score, day 3 of 5), and results are all tables.
- **People is a table: one row per person.** A course is a teacher's register; a survey is a sheet filling in as answers arrive. Owners already understand registers and sheets.
- **Column types:**
  - plain: text, number, choice, date, phone, photo;
  - **link** to another table (a booking → a slot);
  - **formula**: worked out in code from other columns ("stress answers of 4 or more", "wrong in a row", "days since last reply"). These are the *signals* of §6a;
  - **summary** across linked rows (seats left, average score);
  - **AI column**: the model fills it from other columns, under a fixed instruction ("summarise their answers in one line", "theme of this comment"). Never used for decisions that must be exact.
- **Views:** saved filters of a table ("paused", "finished day 5", "needs a call"), which is also how audiences for a broadcast are chosen.

**2. Steps: everything that is conversation.**
- A procedure is a list of steps (§5). Each step reads from and writes to table cells: "ask their mood" fills the *Mood before* column of that person's row.
- So a survey's questions, a lesson's checks and a booking's details all land in a table the owner can see, sort and export.

**3. When → then: everything that makes something happen.**
- One sentence form covers rules, schedules, reminders, follow-ups and alerts:
  **When** *something happens or is true in a table* **then** *do something*.
- **When:**
  - a row is added or changed;
  - a column reaches a value;
  - a formula becomes true;
  - a date column arrives ("the day before *Booking date*", "every day at *Preferred time*");
  - a message arrives;
  - nothing has happened for N hours.
- **Then:**
  - start steps;
  - send a message;
  - pause;
  - offer something else;
  - limit questions;
  - set a cell;
  - tell a staff member;
  - hand over.
- This unifies what earlier sections treat separately:
  - a *steering rule* is "when *Questions asked* reaches 2, then stop asking";
  - a *schedule* is "when it's *Preferred time* and *Day* is under 5, then start today's session";
  - *pause a survey* is "when *High stress answers* reaches 3, then pause kindly";
  - a *programme* is a People table with *Day*, *Anchor date* and *Preferred time* columns.

**Templates, as in Notion:** a template is a set of tables (with their columns and a few example rows), steps and when → then sentences, with blanks. "Duplicate" gives you your own copy; anything can be changed; "Save as template" packs it again.

**What we take, and what we don't:**

| Take | Leave |
|---|---|
| Notion: one small set of pieces used for everything; typed columns, links, formulas, views; templates you duplicate and change | Notion's blank page: nobody starts from nothing; every assistant starts from a template or the copilot |
| Clay: a row per person; columns that do work; "only when" conditions; watching a table fill in live | Clay's learning curve: the table is the truth and the power view, but the copilot and sentences with blanks (§7a) stay the default way to change things |

**Why this is better for extensibility:** a new capability is a new column type, a new "when" or a new "then". A teacher, a waiter and a survey taker differ only in their tables, steps and sentences.

**Still outside the three primitives:** the safety floor and safety pack (no table, step or sentence can reach them), consent and opt-out, channel rules and cost limits. AI columns and anything a "then" sends are counted against credits and the per-person message cap.

## 4. Who speaks first: starts and programmes

Every conversation has a **start** and then either an **open chat** or a **procedure**, and ends in an **outcome**. Six kinds of start cover "assistant asks first", "broadcast first" and "person first":

| Start | Example | Built on |
|---|---|---|
| **The person** | A message, a link, a QR code, a keyword ("JOIN") | Today's channels |
| **A schedule** | "Every day at 9", "Mondays at 10" | A3 |
| **A date in their record** | "The day before their booking", "6 weeks after the child's birth date", "a week after the session" | A3 |
| **An event** | A booking made, a form half filled, no reply in 2 days, a list row changed, a webhook from a connected tool | A3, connectors |
| **The owner** | A broadcast to a group, then the assistant handles replies | WA-C campaigns |
| **Staff** | A field worker runs it for someone in front of them | A5 |

Later, without changing the model: **a phone call** (VO2) and **another assistant** (a hand-off between two assistants).

**Programmes.** "A 15-minute session daily at 9 for 5 days", a course, baseline and endline, and mother-and-child reminders are all a **programme**: a person is enrolled, with their own state (day 3 of 5), their own anchor date, their own preferred time, and pause, skip and stop. A programme is a set of starts relative to that anchor. This is the piece that makes multi-day templates possible.

**Guardrails on anything Ally starts:** consent to the programme first; STOP always works; quiet hours in the person's time zone; a cap on messages per person per day and week across all templates; one active procedure per person at a time (a scheduled start waits its turn); missed sessions don't pile up; a cost preview before a schedule is switched on ("about ₹X a week for 200 people"); a crisis stops everything.

## 5. Procedures: one step format

A procedure is a list of steps. One format serves guided sessions, intakes, surveys and quizzes, by text now and by voice later.

- **A step has:** a goal; what to collect, as typed fields (choice, scale, yes/no, text, number, date, phone, place, photo, voice); checks on the answer; how many tries; what to do next, by rule; and a time budget.
- **Step kinds:** say something; ask; ask and save to a list; look something up; decide (in code); offer choices; send media; hand over; wait (until a time or a reply); start another procedure; end with a summary.
- **Interruptions:** a side question is answered, then the procedure resumes; "stop" and "later" are always understood; leaving mid-way saves the place, and the resume rule says whether to nudge once or wait; a crisis ends the procedure and gives the crisis reply.
- **Time:** a session budget ("15 minutes") makes later steps shorten and the last step always run.
- **Today's `SessionScript`** becomes the first procedure type, migrated with no change for owners.

## 6. Every use case, as one of ten shapes

| Shape | Who starts | Examples | Blocks it leans on |
|---|---|---|---|
| 1. Answer desk | Person | Helpline details, FAQs, handbook, care team | Knowledge, Rules |
| 2. Getting something done | Person | Booking, registration, application, donation, support ticket | Skills, Procedures, Lists |
| 3. Guided session | Person or schedule | The 8 SSI sessions, session prep | Procedures, Safety, Proof |
| 4. Programme or course | Schedule | Daily session at 9, micro-learning, mother-and-child reminders, exam prep | Starts, Programmes |
| 5. Survey | Owner, schedule or staff | Feedback, pulse, baseline and endline, needs assessment | Procedures, Starts, Proof |
| 6. Broadcast and reply | Owner | Urgent update, event invite with RSVPs, campaign | Starts, Messages |
| 7. Follow-up | Event | No-show, half-finished booking, after a visit, waiting-list check-in | Starts, Rules |
| 8. Field work | Staff | Needs assessment, field report, attendance | Procedures, Lists, roles |
| 9. Finder | Person | Mental-health directory, nearest shelter or service | Lists, Knowledge |
| 10. Status and tracking | Person or event | Application, order or scholarship status | Lists, connections |

All 31 current templates and the four survey templates fit these ten. A template can combine shapes: a clinic is 1 + 2 + 7.

**What comes next, and why the design already allows it:**
- **Voice** (VO1, VO2): the same procedure, with a spoken version of each step and choices read aloud. A new start kind, no new engine.
- **Connections** (IN1, CN1): each connected tool adds its own starts ("a row was added"), step kinds ("add to calendar") and conditions. Templates declare them under Needs.
- **Payments and certificates:** new step kinds ("send a payment link", "send a certificate with their name").
- **Approvals:** a step kind that waits for a staff member's yes on WhatsApp.
- **Assistant to assistant:** a start kind and a hand-over step kind.
- **Network templates:** a funder or NGO network shares one template with all its partners and sees combined, anonymised results.
- **Templates from experience:** the copilot drafts a template from an uploaded SOP, or from chats staff handled well.
- **Smarter timing:** sending at the hour each person usually replies; trying two versions of a step.
- **Benchmarks:** "organisations using this template see 62% finish the session": only possible because every template declares its outcomes.

**The rule that keeps it extensible:** a **block registry**. Each block type, step kind, start kind, condition and action is registered once with its settings, its form, its copilot tool, how it is simulated, how it is spoken, and how it is exported. Adding a capability means adding one registration; every template, the builder, the copilot, export and tests pick it up. **No template gets its own code.** If one of the first templates can't be written in the format alone, the format is wrong and is fixed.

## 6a. Stress tests: a teacher, a waiter, a survey taker (added 9 Dec)

The engine must serve very different jobs with no job-specific code. Dry runs of three of them, plus four complex NGO cases, showed the core holds and named the pieces below.

**The six things every assistant is made of:** content, a record of each person, procedures, rules, starts, outcomes.

| | AI teacher | AI waiter | AI survey taker |
|---|---|---|---|
| **Content** | Lessons, examples, questions with right answers and hints, in order and by level | Menu items with prices, options, allergens, what's available now | Questions with answer types |
| **Each person's record** | Level, lessons done, scores, weak topics, streak | The table, the open order, preferences | Answers so far, place in the survey |
| **Procedure** | Teach → check → practise → recap | Greet → take the order → confirm → send to kitchen → bill | Consent → questions → thanks |
| **Rules** | "Two wrong in a row: explain another way." "Three right: move up a level." "Never give the answer before one try." | "Always ask about allergies." "Offer a drink once, never twice." "Sold out: suggest the nearest dish." | "High stress answers: pause kindly." "Same answer every time: offer a break." |
| **Starts** | Daily lesson at 9; a revision reminder before a topic fades | A QR code on the table | A broadcast, a schedule, or field staff |
| **Outcomes** | Lesson finished, topic mastered | Order placed, bill paid | Survey completed |

**What these add to the design:**

1. **Content as its own block, separate from Knowledge.** Knowledge is what the assistant searches to answer. Content is material it *delivers*: ordered or levelled items (lessons, quiz questions, menu items, survey questions), each with fields the engine understands (a right answer, a price, a level, a prerequisite). Owners add content as a list or by upload; the copilot can draft it from a document ("turn this chapter into 5 lessons with questions").
2. **A record of each person, per template.** Typed fields the template declares (level, score, open order, enrolments). People only ever see their own. It follows the consent, retention and "Forget me" rules that memory does.
3. **Signals.** Values worked out in code from a person's answers and record: counts, averages, streaks, a specific answer, time since. Rules read signals; the model never judges a threshold.
4. **Rules that belong to one procedure,** besides always-on rules.
5. **A paused state** with resume, shown separately in reports.
6. **Choosing what comes next from content, by rule:** the next lesson by level and what's due for revision; the next question by skip logic; the nearest available dish.
7. **Starts that chain on an outcome** ("only if they attended").
8. **Several enrolments per person** (two children on one phone).
9. **"No reply" can create a task for staff.**
10. **A step that waits for a staff decision.**
11. **A running total** (an order, a score) as a kind of record field, with code doing the sums.

All eleven are entries in the registry (§6), not new engines.

**A caution on scope.** The design allows an AI waiter, but ordering, carts and payments in chat were cut from the roadmap as "not our focus". The engine shouldn't block them; whether Ally ships templates for them is a separate decision.

## 7. Simple to use: three levels

| Level | What the owner does | How |
|---|---|---|
| **Use** | Picks a template, answers 3–5 questions, tests, goes live | Gallery, setup questions, OX1's test column |
| **Change** | Changes rules, steps, times, lists and messages | Says it to the copilot (a change card with before/after), or edits a short form. A procedure shows as a plain numbered list of steps, never a canvas of boxes and arrows |
| **Create** | Makes a new template | **Save as template** on any assistant; or describes it to the copilot; or adds pieces from other templates |

- **Add-ons:** a template can be a whole assistant or a piece ("Feedback after a visit", "Reminder the day before", "Donation link"). Owners add pieces to any assistant; clashes (two lists with one name, two rules that disagree) are shown and settled when adding.
- **Updates:** when a template improves, each assistant made from it gets an "Update available" card listing what changes. Blocks the owner changed are kept unless they choose the new version. Nothing updates by itself.
- **Checks before saving ("lint"):** a step nobody can reach; two rules that disagree; a schedule inside quiet hours; data collected with no consent step; a missing connection or Meta message template; a session that can't fit its time. Shown in plain words with a fix.

## 7a. Easy for everyone: the owner's side (added 9 Dec)

**Who it must work for:** a 40-year-old school teacher and a 50-year-old NGO worker, not technical, often on a phone, more at home in Hindi or Hinglish than English, with twenty minutes between other work. If they can't set it up alone, the design has failed, however capable the engine is.

**Targets:** live from a template in 10 minutes; a first change of their own in 1 minute; no help page needed for either.

**1. Owners never see the engine.** The eleven blocks appear as five everyday questions:

| The owner sees | It holds |
|---|---|
| **What it knows** | Knowledge, exact answers |
| **What it teaches or offers** | Content: lessons, questions, a menu, survey questions |
| **What it does** | Skills and their steps |
| **How it behaves** | Rules |
| **When it messages people** | Starts, schedules, courses |

Plus **How it's doing** (results) and **Safety** (locked parts shown with a lock).

**2. Plain words only.** No "procedure", "trigger", "enrolment", "signal" or "blueprint" on any screen.

| Inside the team | What the owner reads |
|---|---|
| Procedure | Steps |
| Start, trigger | When it begins |
| Programme | A course, or a series |
| Enrolled | Joined |
| Rule | "If… then…" |
| Record | What it remembers about each person |
| Outcome | What counts as done |

**3. Setting up is a conversation.** The copilot asks 3–5 questions, one at a time, with an example under each. The owner can type, speak (a voice note), paste, or send a photo of a printed sheet. The copilot understands Hindi and Hinglish from the first release.

**4. Everything is a sentence with blanks.** No forms full of settings.
- A rule: "**If** someone *gets 2 answers wrong in a row*, **then** *explain it another way*." Both parts are picked from short lists, or said to the copilot.
- A schedule: "**Every** *day* **at** *9:00* **for** *5 days*, **to** *people who joined*."
- A step: a numbered card with one line ("Ask how they feel, from 0 to 10"). Add a step by choosing from about eight plain kinds: say, ask, ask and save, show choices, look up, send a picture or file, wait, finish.

**5. Content comes from what they already have.** Paste text, upload a PDF, or photograph a worksheet or a menu; the copilot turns it into lessons and questions, a menu, or a survey, and the owner checks each item before it's used.

**6. It reads itself back.** One page, "Here's what I'll do", describes the whole assistant in plain sentences: "Every day at 9 I'll message the people who joined. I'll teach one lesson, ask 3 questions, and if someone gets two wrong I'll explain it another way. I stop when they say STOP." If the owner can read this page and agree, it's set up right. It's built from the blueprint, so it's always true.

**7. Try it as the person, at every moment.** A phone-shaped preview beside the builder: "Try it as a student." With "Jump to day 3" and "Pretend it's 9 am", so a five-day course can be tested in two minutes.

**8. It can't be broken.** Nothing reaches people until Publish; every change has Undo; every part has "Put this back to the template"; mistakes are caught in plain words with one-tap fixes ("This message would go out at 11 pm. Move it to 9 am?").

**9. Less on screen.** Each section shows the three or four things most owners change; the rest is under "More options". The copilot is always there for anything they can't find.

**10. Tested with the real people.** Before A1 is called done, and again after A2 and A3: two teachers and two NGO workers aged 40–55, on their own phones, unaided. What they stumble on gets fixed before the next block.

**Decisions:** whether the builder's own screens come in Hindi in the first release (the copilot does either way), and whether a short set-up can be done entirely on WhatsApp later (with RA3).

## 8. Making, sharing and exporting templates

- **Save as template.** The copilot proposes which of the organisation's own details become setup questions (name, hours, phone, fees, places) and which stay as fixed content, and the owner confirms.
- **What a template never contains:** people's data, list entries (only a few example rows, marked as examples), chats, phone numbers, connection secrets, or credits.
- **Where it can go:**
  1. **Private:** mine only.
  2. **My organisation:** everyone on the team.
  3. **A file or link:** an export another Ally account can import.
  4. **Ally's library:** reviewed by Ally before it's listed.
- **Trust labels in the gallery:** *Ally verified* (reviewed, clinically where needed), *From your organisation*, *Shared with you*.
- **Importing is safe by construction:**
  - The crisis floor isn't in the format, so no template can touch it.
  - A template can't lower a safety pack below what its audience and topic require.
  - Every imported template is checked, and its own tests run, before it can go live.
  - A template with mental-health or medical session content needs a named reviewer's sign-off (as MD1 does).
  - An imported template gets no connections or WhatsApp sends until the owner grants them.
- **Versions:** every template has versions; an assistant records which it came from (as installs do today).

## 9. Proof: templates that test and measure themselves

- **Each template declares its outcomes** ("a booking made", "a session finished", "a callback requested", "survey completed"). Reports, funder numbers, rules ("if no outcome yet…") and benchmarks all read these.
- **Each template ships its tests:** personas (in a hurry, hesitant, Hindi or Hinglish speaker, off-topic, a minor, at risk) and what should happen for each. They run on every change (OX1's before/after) and on every template update.
- **A health line** on each template and assistant: tests passing, outcomes reached, where people drop off.
- **The loop:** real gaps and drop-offs suggest changes to the owner (L1), and, anonymised and with consent, to the template itself (L2). Templates improve with use.

## 10. What gets built, in order

The Sprint 2 order stands; each block is now a layer of this engine.

| Block | Builds | Proves it with |
|---|---|---|
| **A1. Blueprint and rules** | The blueprint format and block registry on today's manifests; Skills; steering rules; "Update available"; add-ons; **Save as template** (private and organisation) | All 31 templates moved to the format with no behaviour change; rules on the first six |
| **A2. Procedures** | The step format, generalising `SessionScript`; interruptions, resume, time budgets; simulation personas | The 8 guided sessions; booking, registration, application, waiting list |
| **A3. Starts and programmes** | The six starts; enrolment, anchors, preferred times, pause and stop; guardrails and cost preview | "15 minutes every day at 9 for 5 days"; reminders; waiting-list check-in |
| **A4. Surveys and proof** | Survey question types, results, outcomes, reports, the health line | The four survey templates; wellbeing pulse |
| **A5. Field work and roles** | The staff start, offline queue, roles | Needs assessment in the field |
| **A6. Sharing** | Export and import files, the review flow, Ally's library and trust labels | A template exported from one account and running in another |
| Then | SP2, voice, connectors, the smaller features, fixes (as in `PLAN-SPRINT2.md`) | Voice and connectors arrive as new registry entries |

## 11. Risks, plainly

- **Too general, too early.** The cure is the rule in §6: the first six templates must be written in the format alone, and the format only grows when a real template needs it.
- **A builder that gets complicated.** Procedures stay numbered lists; the copilot is the main way to change things; no canvas.
- **Unsafe shared templates.** Handled by §8; Ally's library is reviewed, and the file route still runs checks and tests.
- **WhatsApp limits.** Anything Ally starts outside 24 hours needs a Meta-approved message template and costs money; the Needs checklist and cost preview make this visible up front.
- **Size.** A1–A6 is roughly 11–15 weeks at one block at a time. It replaces, not adds to, A1–A5 in the sprint plan (A6 is new, about 2 weeks).

## 12. Decisions for Shehbaz

1. **Names.** "Template" for owners and "blueprint" only inside the team? "Programme" for multi-day schedules?
2. **Sharing scope for the first release:** private and organisation in A1, files in A6, Ally's library after the fixes. Agreed?
3. **Who reviews templates for Ally's library,** and who is the clinical reviewer for session content?
4. **Network templates** (a funder sharing one template with its partners): in A6, or later?
5. **The first six templates** from `TEMPLATES-V2.md` as the proof set: confirm or change.
