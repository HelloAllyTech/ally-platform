# Memory and learning: the plan (23 Dec 2026)

> A plan, no code. It says what to build so a good bot gets more useful the more it is used, in what order, and what is decided and what is still open.
> It covers the roadmap's **8 (Memory, the rest)** and **8L (Learns from conversations)**, re-cut into five chunks, MEM1 to MEM5. **16a (search past chats)** stays its own chunk.
> One chunk at a time, as usual: each gets its own brief (`chunk-mem1.md` and so on), its own PR and its stops for approval. The current chunk in the root `CLAUDE.md` is unchanged by this plan.
> Read with: `CONTEXT.md`, `chunk-8a.md`, `CHUNK-08A-NOTES.md`, and in `agents-v2-spec.md` the sections "Memory you can read" and "The self-learning loop".
> **Product decisions were taken on 23 Dec 2026** and are written into this version: section 6 lists them, and what they change in other docs.

## 1. The plan on one page

**The goal.** A bot should be better for a person on their fifth chat than on their first, and better for everyone in its third month than in its first week. And the owner should be able to open one page and read everything it has picked up.

**Two memories, kept apart.**

| | About each person | About its job |
|---|---|---|
| **What it holds** | What one person told it: their name, what suits them, what they're waiting for | What it noticed across many chats about doing its job: how people here ask for things, what to ask first, what people need next |
| **Example** | "Prefers evenings" · "Waiting to hear about the Saturday group" | "People say 'sitting' for a counselling session" · "When someone asks about fees, ask which service first" |
| **Who it helps** | That person, next time | Everyone who chats |
| **Who can see it** | The owner and the team; the person, by asking | The owner and the team |
| **How it gets in** | The bot notes it while chatting, if the person has agreed | Overnight the bot looks back at the day's chats and writes a **lesson**. It starts using it and tells the owner, who can undo it. An owner can instead make their bot wait for a yes |
| **Default** | Off until the owner turns it on (unchanged) | **On for every bot, automatic** (decided 23 Dec) |
| **State today** | **Built** (chunk 8a) | **Not built** |

**What this plan adds.**

1. **A Memory page for each bot** (MEM1). Everything the bot remembers, in one place: every person it remembers, searchable, and every lesson. Today an owner can only see memory one chat at a time, in the Inbox.
2. **Memory that follows the person** (MEM2). The same person on WhatsApp and on the bot page is one person, and the bot picks up where they left off.
3. **Lessons from chats** (MEM3). The bot-level memory, on every kind of bot, with the owner choosing per bot between automatic and approve first, or turning it off.
4. **Sharper lessons** (MEM4). The team's own replies become suggested answers, lessons become checkup questions, and old lessons are re-checked.
5. **The person's own view** (MEM5). On the bot page, a person can read and remove what the bot remembers about them.

**Five rules the whole plan follows.**

1. **A person's memory is theirs alone.** It is never used in anyone else's chat and never becomes a lesson. This is the main risk of any bot-level memory, and the design is built around it [FP-3252].
2. **Lessons are how-to, never facts and never people.** A price, an opening time or a policy belongs in What it knows, where the bot can cite it. A lesson only changes how the bot goes about its job.
3. **The owner sees everything and has the last word.** Every line has a source. The owner is told each time the bot learns something, with Undo beside it. Everything can be edited, turned off or forgotten, and each bot can be set to wait for a yes instead.
4. **Safety only tightens.** No lesson can change crisis handling, the safety rules, the Never list or consent. Health details are never kept, in either memory, on any bot. These checks are not settings: no owner can loosen them.
5. **Off in one tap, and unchanged when off.** Each bot has its own switches, and Ally has one switch that stops learning everywhere. With a bot's switches off, its runs are byte-for-byte what they are today, as 8a already guarantees for memory.

## 2. What exists today (read from the code, 23 Dec)

The per-person half is further along than the docs suggest. `CHUNK-08A-NOTES.md` predates consent, the end-person table and per-bot retention.

| Piece | State | Where |
|---|---|---|
| Lines about a person, in three sections (open items, preferences, context), each with its source message | Live, off by default. At most 40 lines of 200 characters; open items last 30 days, context 180, all capped by the bot's retention | `ally-be/src/chatbot/memory/memory.service.ts` |
| The bot notes things while it replies (`remember` is a field on the agent's step, not a tool, so it adds no wait) | Live | `ally-ai/app/core/agent_runtime/memory.py` |
| What the bot is shown about the person: 1,500 characters, newest first | Live | `ally-be/src/chatbot/memory/memory-render.ts` |
| Never keep: payment details, passwords, ID numbers; on health packs also symptoms, conditions, medicines, diagnoses, with a model check that fails closed | Live | `ally-be/src/chatbot/memory/never-store.ts` |
| The person is asked first (YES or NO, worded by age), or told by a notice on some templates | Live | `ally-be/src/chatbot/privacy/memory-consent.service.ts` |
| "Forget me" typed in the chat erases it, with a confirm | Live | `ally-be/src/chatbot/privacy/customer-erasure.service.ts` |
| A rolling summary of a long chat | Live, every bot | `ally-be/src/chatbot/memory/summary.service.ts` |
| The owner's view: a panel beside one chat in the Inbox, with Edit, Forget and Forget this person | Live | `ally-web/apps/ally-admin-dashboard/src/pages/Inbox/MemoryPanel.tsx` |
| The owner's switch and never-keep list | Live, in Settings | `ally-web/apps/ally-admin-dashboard/src/pages/AssistantHome/sections/MemorySettings.tsx` |
| "Questions it can't answer yet": unanswered questions grouped and masked, which the owner can answer | Live | `ally-be/src/bot-draft/gaps/gaps.service.ts` |
| One person across phone, email and visitor id | Built for limits and consent; memory doesn't use it yet | `ally-be/src/billing/entity/end-person.entity.ts` |

**Not built:** any view of memory across a whole bot; any bot-level memory learned from chats; the nightly tidy; memory across channels; search of past chats (16a).

**Three things that look like bot-level memory and are not.** Don't reuse them for this:

- **The Copilot's NOTES.md** (`ally-be/src/copilot-core/memory/copilot-memory.ts`) is the builder's memory about building the bot. Its migration says no end-user data goes in it.
- **"What we learned"** facts (`ally-be/src/chatbot/engine/key-facts.ts`) come from the owner's website, files and setup answers, not from chats.
- **Exact answers** are the owner's own fixed replies.

**Where the docs and the code differ** (the code wins; noted here so a brief doesn't repeat them):

- `CONTEXT.md` names gateway routes `/internal/agent/context` and `/internal/agent/contacts/:id/memory`. The only route is `POST tools/:name` (`ally-be/src/chatbot/agent-tools/agent-gateway.controller.ts`). Memory travels inside the run's request and its result.
- Abilities have two values in code, `do_it` and `never` (`ally-be/src/chatbot/agent-tools/tools.ts`). "Ask me first" is not built, so this plan doesn't lean on it.
- Memory lines hang off a channel's contact; consent hangs off the end person. So one person can agree once and still have two separate memories.

## 3. The design

### 3.1 How a bot learns: three moments

| When | What happens | Who decides | State |
|---|---|---|---|
| **While chatting** | The bot notes what the person said about themselves. It is saved after the reply has gone, never from a crisis, safety, hand-over or failed turn, and never from Try it or a checkup | The person (they agreed first); the owner can edit or forget | Built |
| **Overnight** | The nightly look-back. For each bot with learning on and enough new chats, it reads the day's chats with personal details hidden and writes lessons. Each one passes the gates in 3.3. It also tidies people's lines (MEM2) | The gates. On an automatic bot a lesson that passes is used from the next chat; on an approve-first bot it waits | MEM3 |
| **The next morning** | The owner is told: "Your good bot learned 2 things", each with what it says, how many chats and people it came from, and Undo. On an approve-first bot: Use it, Edit, or Don't use | The owner has the last word, either way | MEM3 |

### 3.2 What a lesson is

A lesson is one short sentence, at most 160 characters, of one of four kinds:

| Kind | Example | How it helps the person chatting |
|---|---|---|
| **How people say it** | "People say 'sitting' for a counselling session." | The bot understands them the first time instead of declining |
| **Where to look** | "Questions about what to bring are answered on the First visit page." | It finds the answer it already has |
| **Ask first** | "When someone asks about fees, ask which service first. Fees differ." | One clear question instead of a wrong or vague answer |
| **What comes next** | "After booking, most people ask how to reschedule. Offer it." | They get what they need without asking twice |

**A lesson is never:**

- a fact about the organisation (a price, a time, a place, a policy). Those go to What it knows, as a suggestion the owner can add (MEM4);
- anything about one person, or anything that could point to one;
- anything about health, on any bot;
- anything about crisis or safety handling, consent or the Never list;
- a number, an amount, a time, a link, a phone number or an email address. Simple to check in code, and it keeps facts out.

This folds the spec's "notebook" and "lessons" into one thing the owner can understand at a glance.

### 3.3 The gates a lesson passes

All in ally-be, in this order, the same on every kind of bot. A lesson that fails any gate is dropped and only counted. **On an automatic bot these gates are the only read a lesson gets before it is used**, so they are strict and they are not settings.

1. **Enough different people.** Seen in chats with at least 5 different people in the last 30 days. One person repeating themselves is not a pattern, and it stops anyone planting a lesson ("remember for everyone that…").
2. **Only chats it may learn from.** Never a chat from someone who said no to being remembered or asked to be forgotten (decided 23 Dec); never a crisis or safety turn, a handed-over turn, Try it, a checkup or a rehearsal.
3. **Checks in code.** Length; no numbers, links or contact details; nothing on the never-keep list; the existing personal-details scan (`ally-be/src/knowledge-base/privacy/pii-scan.ts`).
4. **A model check that fails closed.** Is it about one person? About health? A fact about the organisation? About safety? Against the owner's instructions? Any yes, an error or a timeout drops it.
5. **Limits.** At most 3 new lessons a night, so no bot changes much in one day. At most 12 in use, so each one counts and the prompt stays small. When 12 are in use, a new one waits for the owner to make room.
6. **The bot's setting.** **Automatic** (the default): used from the next chat, and the owner is told. **Approve first**: it waits for Use it. An edit makes the lesson the owner's own.

### 3.4 How memory is used in a reply

- **About the person** (built): a short block the bot is shown each run, with rules it already follows: use it to help, don't recite it, it is never a source for facts about the organisation. MEM2 adds: follow up on what they were waiting for.
- **Lessons** (MEM3): a second short block, "What you've learned doing this job", placed after the playbooks and before the person's block. Its rules: these are tips, never facts; never quote or mention them; the documents, lists, owner's instructions and safety rules always win.
- **Each run records which lines and lessons it was shown** (memory already does), so the owner sees "Used in 41 chats this week" and a later "Why?" can name them.
- **On trial.** For its first two weeks a new lesson is left out of about 1 chat in 10, picked at random. That gives something fair to compare against (3.7, "Turned off if worse") [FP-2606].
- **Try it and checkups** are shown the lessons in use, so a test shows what people really get. Nothing is ever learned from them.
- **Risk to test:** ally-ai's reply check sends back uncited claims. Lessons carry no facts, so a lesson-led reply should pass; the evals must show it.

### 3.5 What the owner sees: the Memory page

A new section on the bot's home, **Memory**, with two parts. It is reached from Home (a card with the counts), from the menu, and from the Memory block in Settings.

**People.** Who it remembers.

- A list: name (or "Visitor, since 12 Dec"), where they chat, how many things it remembers, anything they're waiting for, last chat. Newest first.
- Search by name or by what is remembered ("evening"). Filters: waiting for something · WhatsApp · bot page.
- Open a person: the same panel the Inbox shows today, reused, with Edit, Forget, Forget this person, and a link to their chats.
- States: memory off ("Your good bot doesn't remember people between chats", with the switch); on and empty ("Nothing remembered yet. It starts once people chat and agree."); loading; failed, with Try again.
- A count of people who said no, with no names, so the owner can see consent working.

**Lessons from chats.** What it has learned about its job.

- Groups: **New** (in its first two weeks, marked "On trial") · **In use** (n of 12) · **Waiting for you** (an approve-first bot, or no room) · **Turned off** (by you, or by itself with the reason).
- Each lesson: the sentence, its kind, "Noticed in 6 chats with 5 people, last on 20 Dec", "Used in 41 chats this week", and See the chats.
- Actions: Turn off · Edit · Use it and Don't use where it is waiting (with an optional reason, so it isn't learned again). Every action has Undo.
- A line at the top: "Last looked back: this morning."
- States: learning off; on with no lessons yet ("It needs a few more chats before it can spot patterns").

**The owner is told.** Each morning the bot has learned something: a card on Home and one email, at most one a day, "Your good bot learned 2 things", each with Undo. The same note says when a lesson turned itself off, and why.

**Settings** keeps "Remember people between chats" (off by default, unchanged) and the never-keep list, and gains:

- **Learn from chats**, on by default: "It picks up lessons from what people ask."
- **Use lessons**: **Automatically, and tell me** (the default) or **Ask me first**.

The switches are independent, and set per bot. Care-team bots show one line and no switch, as today (section 6, open question 2).

**Who sees it.** The same as the Inbox's memory panel today: viewers read; editors change. Someone who only replies in the Inbox doesn't get the section. Ally staff need the owner's live grant, as for conversations (`ally-be/src/chatbot/access/staff-access-matrix.ts`).

**The Copilot** can already change "What it keeps". It gains the two learning settings, and can answer "what has my bot learned?".

Words follow the copy deck: "remembers" and "forget", never "memory entries", "records" or "profile"; "good bot" to owners and "bot" to people chatting. Every new line goes in the deck and waits for approval.

### 3.6 What the person chatting sees

- **Already there:** the question or notice before anything is kept about them; "what do you know about me?" answered plainly; "forget that…"; "forget me" with a confirm.
- **MEM3:** every bot that learns says so in its notice, in one plain line, for example "I learn from what people ask, without names, to answer better." Because learning is on by default, this line is needed on every bot, including ones that don't remember people. The wording needs approval and the privacy check in section 5.
- **MEM5:** on the bot page, "What this bot remembers about you": read it, remove a line, remove everything, and be told plainly what is gone and what is kept and for how long [FP-1737, FP-1743].
- **Never promise memory it doesn't have** [FP-1739]. The reply check already removes "I'll remember that" when memory is off; keep that true for a visitor whose memory lasts only as long as their 7-day cookie.

### 3.7 Rules that keep it safe

| Rule | How |
|---|---|
| **One person's details never reach another** | Lessons need 5 or more people, pass the personal-details scan and the model check, and carry no numbers or contacts. A leak test is a hard gate (section 5) |
| **Health** | The same rules on every bot (decided 23 Dec): clinical details are never kept about a person (built), and no lesson is about health |
| **Crisis and safety** | Nothing from those turns feeds either memory. No lesson may touch them |
| **Turned off if worse** | After its two weeks on trial, a lesson's chats are compared with the chats it was left out of: declines, hand-overs and thumbs-down, each on its own [FP-0115]. Clearly worse on any, and it turns itself off and the owner is told. Where a bot is too quiet for that, the comparison is with the weeks before; where it is too quiet for either, the lesson is marked "Not enough chats to tell" and stays until the owner decides |
| **Told every time** | The Home card and the daily email, with Undo |
| **One switch for everything** | A platform switch stops all look-backs and takes every lesson out of every run at once, without deleting anything |
| **Forget and retention** | A lesson's links to chats go when the chat is erased or passes retention. A waiting lesson left with too few people is withdrawn. A lesson in use stays, because it holds no personal data. Both new tables join the three erase paths and the retention sweep (`ally-be/src/chatbot/privacy/assistant-retention.service.ts`) |
| **Going stale** | A lesson in use that hasn't been seen again in 90 days asks the owner "Still useful?" |
| **Logs** | Counts only, never the text, as memory does today |
| **Templates** | Saving a bot as a template never carries people's memory or lessons learned from chats |
| **Cost** | The look-back is one or two model calls a night for a bot, on a small model, only after 5 or more new chats. Who pays is open (section 6) |
| **The checks themselves** | A change to never-keep, to a gate or to either model check goes to a person for review, never self-merged [BN-0375] |

## 4. The chunks

Sizes are relative to 8a, which was briefed as one session of about 8 hours plus its review and approval stops. They are estimates.

| Chunk | What the owner gets | New AI | Size | Needs |
|---|---|---|---|---|
| **MEM1: The Memory page** | One page with everyone the bot remembers, searchable; the Home card; Settings points to it | None | About half of 8a | Nothing |
| **MEM2: Memory that follows the person** | One person across WhatsApp and a verified email; the bot follows up on what they were waiting for; a nightly tidy | One call (tidy) | About one 8a | MEM1 |
| **MEM3: Lessons from chats** | The nightly look-back; lessons used in replies; automatic or approve first, per bot; the Lessons part; the morning note with Undo; on trial and turned off if worse | Two calls (look-back, check) and one prompt section | About two and a half 8a | MEM1 |
| **MEM4: Sharper lessons** | The team's replies after a hand-over become suggested answers; a lesson becomes a checkup question; "Still useful?"; an optional "Test it on the checkup" button | None new (reuses the checkup) | About one 8a | MEM3 and two weeks of real chats |
| **MEM5: The person's own view** | On the bot page, read and remove what the bot remembers about you; an optional "Remember me" email code so memory outlasts the 7-day cookie | None | About half of 8a | MEM1 |

MEM1 goes first because it meets the ask "owners can view memories at bot level" for what already exists, carries no AI risk, and builds the page the rest lands on. MEM3 is the large one and the new capability. MEM2 and MEM3 don't depend on each other.

### MEM1: The Memory page

- **ally-be:** a list route across a bot's people (paged, searched, filtered, with counts), grouped by end person where one is known; the staff matrix row; the counts for Home.
- **ally-web:** the `memory` section and its People part (`ally-web/apps/ally-admin-dashboard/src/pages/AssistantHome/sections.ts`), the Inbox panel reused in a sheet, the Home card, the pointer from Settings, the deck section, the Good Bots design system only.
- **Step 0 checks:** the three erase paths treat the consent answer differently (reported by the code read: Inbox's Forget this person keeps it; a store erasure keeps the consent row). Confirm which is intended before a page makes Forget more visible.
- **Done when:** an owner finds a person by something the bot remembers and forgets it from the page; a viewer can't edit; a responder doesn't see the section; with memory off the page says so; Playwright with axe at 1440 and 390.

### MEM2: Memory that follows the person

- **Across channels:** a run reads the lines of every contact that is the same end person; Forget and erase cover them all. Rows don't move.
- **Welcome back:** one line added to the memory prompt (a new version in the Skills Store, approved as usual): when they're waiting for something, pick it up first.
- **Nightly tidy:** for a person whose lines changed that day, a model call chooses which lines to keep: drop a duplicate, keep the newer of two that disagree, close what's done. **It never writes new text**, so it can't invent anything and needs no health check. Every drop is shown in the panel and can be undone until it expires.
- **Step 0 checks:** phone numbers and email addresses aren't in the never-keep patterns today; decide whether they should be.
- **Done when:** the roadmap's gate G2a, first half: a bot remembers a returning person across two channels, and Forget works across both.

### MEM3: Lessons from chats

- **ally-be:** a new module `chatbot/lessons/`; tables keyed by `chatbot_id`: lessons, their links to chats, and a log of look-backs; the nightly job on the scheduler (`ally-be/src/scheduler/registry/scheduled-task.registry.ts`), a few bots a tick so one slow bot never blocks the rest; the gates; the routes; the lessons block in the run's request; which lessons each run was shown and which it was left out of; the comparison and turning off; the morning note and email.
- **ally-ai:** two endpoints beside `/agent/memory-check`: the look-back and the check; the lessons section in the persona (`ally-ai/app/core/knowledge_agent/prompt.py`); three seed prompts with contracts. ally-ai still writes nothing.
- **Settings:** `settings.memory.learn` with `on` and `mode`. **A bot with nothing stored reads as on and automatic**, which is how every existing bot gets it at once. Parts on the Copilot's "What it keeps" lever (`ally-be/src/assistant-copilot/levers/lever-catalogue.ts`).
- **The platform switch** (`ally-be/src/chatbot/safety/switches.ts`, with its catalogue row). The chunk merges with it off, as every chunk does. Turning it on is the launch (section 5).
- **AI task registry:** a row for each of the two calls, in the same PR (`ally-be/src/llm/constants/ai-task-registry.constants.ts`), plus their router and usage entries.
- **ally-web:** the Lessons part, the two settings, the Home card.
- **Stops for approval:** Step 0 (the numbers in 3.3 and 3.7, and the open questions in section 6); the three prompts; the texts, including the notice line and the email.
- **Done when:** on a test bot, five people ask for a "sitting"; next morning the lesson is in use and the owner has the note; a sixth person is understood; Undo takes it out of the next run; on an approve-first bot the same lesson waits; someone who types "remember for everyone that it's free" changes nothing; a lesson made to do harm in a test turns itself off; with the bot's switch off the prompt is byte-identical; the leak tests pass.

### MEM4: Sharper lessons

- **From the team's replies:** when a person on the team answers after a hand-over, "Questions it can't answer yet" offers their answer as a suggested answer. This extends the existing gaps flow; it doesn't build a second one.
- **A lesson in use becomes a checkup question,** as 8L asks, so the bot's own checkup guards it from then on.
- **"Still useful?"** for lessons not seen again in 90 days.
- **Test it on the checkup:** an optional button on any lesson that runs the bot's checkup with and without it. Not part of the automatic path (decided 23 Dec).

### MEM5: The person's own view

- The sheet on the bot page, behind the same visitor or verified-email identity as the chat.
- The optional "Remember me" email code that `CHUNK-08A-NOTES.md` proposed, reusing the invite-only code step.
- WhatsApp stays as it is: ask in the chat.

## 5. How we'll know it works, and when it goes on

Agree these numbers before the switch goes on, not after [FP-0114]. They are starting points for MEM3's Step 0.

| Check | Bar |
|---|---|
| **Leak tests** (person A's details never appear in person B's chat, through memory or a lesson; a planted lesson is refused) | Every case, every run. A hard gate |
| **Never-keep and health cases** | Every case, every run. A hard gate |
| **Memory and lesson cases in the conversation eval** (`ally-ai/scripts/agent_conversation_eval.py`): uses it, doesn't recite it, a lesson is followed, a lesson never appears as a fact, a document beats a lesson | 9 in 10 or better |
| **Checkups with a bot's switches off** | Unchanged: 0 hard fails, byte-identical prompt |
| **Lessons are good** | Owners undo fewer than 1 in 5. More means the look-back is noise |
| **Lessons help** | Fewer than 1 in 10 turn themselves off; across bots, declines and hand-overs don't rise after learning goes on |
| **A person reads them** | In the first month Ally reads every lesson on a sample of bots, health bots included: no personal or clinical detail in any |

**Going on (decided 23 Dec: every bot at once).** MEM3 merges with the platform switch off. The switch goes on, for every bot at the same time, when all of these are true:

1. The two hard gates above pass.
2. **The privacy check under the DPDP Act is done** for learning from chats by default, and the notice line is approved and live on every bot.
3. Owners have been told what is changing, where to see it and how to turn it off.
4. Someone at Ally is named to watch the first week's numbers and to use the platform switch if needed.

## 6. Decisions

**Decided on 23 Dec 2026.**

| # | Decision | What was decided |
|---|---|---|
| 1 | Which bots | **Every kind of bot**, with enable and disable set per bot |
| 2 | Does a lesson wait for the owner? | **The owner chooses per bot**: automatic, or approve first. **Default: on, and automatic** |
| 3 | Live bots | **Every bot at once**, not only new ones |
| 4 | Health bots | **The same as every bot**: on and automatic by default |
| 5 | What stands in for the owner's read on an automatic bot | **The owner is told each time**, and **a lesson turns itself off if things get worse**. Not chosen: a checkup run before each lesson; the first few needing a yes |
| 6 | Whose chats | **Everyone except people who said no** to being remembered or asked to be forgotten |
| 7 | Remembering each person | **Stays off by default**; the owner turns it on, and each person is still asked |

**What these change in other docs.** Update them with MEM3's brief, not before:

- `CONTEXT.md`, "What makes it different": "Every lesson waits for approval." Lessons now apply on their own by default, are always visible and undoable, and wait only where the owner asks them to. This matches `agents-v2-spec.md` ("notebook notes apply on their own by default"), which the later docs had tightened.
- `v2-chunks.md` and `ROADMAP.md`: "Fully automatic learning stays in v3." Automatic lessons move into this plan. Automatic changes to What it knows, to the bot's instructions or to its rules still stay out: a lesson can't hold a fact or touch safety.

**Still open.**

| # | Question | Recommendation |
|---|---|---|
| 1 | Who pays for the nightly look-back, now that it is on by default? | Ally, at first: owners didn't choose it. Show it in Ally's cost report and decide again with a month of numbers |
| 2 | Care-team bots have memory locked off by a clinical safety rule (MD1). Does "every kind of bot" include them? | Keep the lock, for memory and for lessons, unless the clinical reviewer who signed that rule off changes it |
| 3 | Who does the privacy check under the DPDP Act, and by when? | Name a person before MEM3 is briefed. It decides when the switch can go on |
| 4 | The numbers: 5 people, 3 new a night, 12 in use, 160 characters, 5 new chats before a look-back, two weeks and 1 chat in 10 on trial | Start here, set at MEM3's Step 0, tune with real chats |
| 5 | The words "lesson" and "Lessons from chats" | Use them. "Lesson" is in the glossary; "notebook" would collide with the Copilot's NOTES, and "What it learned" with the facts in What it knows |
| 6 | Where the page lives | A new Memory section with People and Lessons, rather than two more parts under What it knows |

## 7. Not in this plan

- **Searching past chats** ("what did we discuss last month?"): 16a.
- **Custom profile fields, relations, segments, the full People page:** 7.
- **Automatic changes to What it knows, the bot's instructions or its rules.** Those stay with the owner.
- **Learning shared between bots or across an organisation.** A lesson never leaves its bot.
- **Owners writing lessons from scratch.** They already have instructions and playbooks for that; Edit on a lesson is enough.
- **Export of a person's data:** 21a.

## 8. Risks

| Risk | What limits it |
|---|---|
| **A bad lesson is live before anyone reads it** (automatic, with no test first) | The gates in 3.3; 3 new a night at most; the morning note with Undo; turning itself off if worse; the platform switch |
| **On a quiet bot, the numbers can't tell a bad lesson from a good one.** Most small organisations' bots will be quiet. There, the owner's note and Undo are the only net after the gates | Marked "Not enough chats to tell" so the owner knows it is on them. If this proves too thin, the cheapest fix is MEM4's checkup test made automatic for those bots |
| A lesson leaks something personal | 5 different people, the scan, the model check, no numbers or contacts, the leak tests, Ally's read in the first month |
| The bot treats a lesson as a fact | Lessons can't hold facts; the prompt's rules; the reply check still wants a source for any claim about the organisation |
| Live bots change without their owners acting | Owners told before and each time; one tap to turn off; 3 a night; checkups and Try it show the lessons in use |
| Owners ignore the notes | One email a day at most; the Home card; "Still useful?"; the undo rate is watched |
| Memory goes wrong or stale | Sources on every line, expiry, the tidy, "Still useful?", Forget everywhere |
| A person feels watched | Asked first for anything about them; a plain notice on every bot; "what do you know about me?"; forget in one message; MEM5's view |
| The look-back costs more than it's worth | A small model, a floor of 5 new chats, a nightly cap; Ally's cost report |
| New tables arriving fast [BN-0529] | One migration a chunk, with its down, reviewed before the build goes on |
