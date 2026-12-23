# Memory and learning: the plan (23 Dec 2026)

> A plan, no code. It says what to build so a good bot gets more useful the more it is used, in what order, and what has to be decided first.
> It covers the roadmap's **8 (Memory, the rest)** and **8L (Learns from conversations, with approval)**, re-cut into five chunks, MEM1 to MEM5. **16a (search past chats)** stays its own chunk.
> One chunk at a time, as usual: each gets its own brief (`chunk-mem1.md` and so on), its own switch, its own PR and its stops for approval. The current chunk in the root `CLAUDE.md` is unchanged by this plan.
> Read with: `CONTEXT.md`, `chunk-8a.md`, `CHUNK-08A-NOTES.md`, and in `agents-v2-spec.md` the sections "Memory you can read" and "The self-learning loop".

## 1. The plan on one page

**The goal.** A bot should be better for a person on their fifth chat than on their first, and better for everyone in its third month than in its first week. And the owner should be able to open one page and read everything it has picked up.

**Two memories, kept apart.**

| | About each person | About its job |
|---|---|---|
| **What it holds** | What one person told it: their name, what suits them, what they're waiting for | What it noticed across many chats about doing its job: how people here ask for things, what to ask first, what people need next |
| **Example** | "Prefers evenings" · "Waiting to hear about the Saturday group" | "People say 'sitting' for a counselling session" · "When someone asks about fees, ask which service first" |
| **Who it helps** | That person, next time | Everyone who chats |
| **Who can see it** | The owner and the team; the person, by asking | The owner and the team |
| **How it gets in** | The bot notes it while chatting, if the person has agreed | The bot looks back at the day's chats overnight and suggests a **lesson**; the owner says Use it or Don't |
| **State today** | **Built** (chunk 8a), off unless the owner turns it on | **Not built** |

**What this plan adds.**

1. **A Memory page for each bot** (MEM1). Everything the bot remembers, in one place: every person it remembers, searchable, and every lesson. Today an owner can only see memory one chat at a time, in the Inbox.
2. **Memory that follows the person** (MEM2). The same person on WhatsApp and on the bot page is one person, and the bot picks up where they left off.
3. **Lessons from chats** (MEM3). The bot-level memory. Nothing is used until the owner says so.
4. **Proof that it helps** (MEM4). Each lesson is tested before it is used and watched after.
5. **The person's own view** (MEM5). On the bot page, a person can read and remove what the bot remembers about them.

**Five rules the whole plan follows.**

1. **A person's memory is theirs alone.** It is never used in anyone else's chat and never becomes a lesson. This is the main risk of any bot-level memory, and the design is built around it [FP-3252].
2. **Lessons are how-to, never facts and never people.** A price, an opening time or a policy belongs in What it knows, where the bot can cite it. A lesson only changes how the bot goes about its job.
3. **The owner sees everything and decides.** Every line has a source. Every lesson waits for a yes. Everything can be edited, turned off or forgotten.
4. **Safety only tightens.** No lesson can change crisis handling, the safety rules, the Never list or consent. Health details are never kept, in either memory.
5. **Off until switched on, and unchanged when off.** With both switches off, a run is byte-for-byte what it is today, as 8a already guarantees for memory.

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
| **Overnight** | The nightly look-back. For each bot with learning on and enough new chats, it reads the day's chats with personal details hidden, and suggests lessons. It also tidies people's lines (MEM2) | Nobody yet: a suggestion changes nothing | MEM3 |
| **When the owner opens Memory** | Each waiting lesson shows what it says, how many chats and people it came from, and the chats themselves. Use it, Edit, or Don't use | The owner | MEM3 |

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

### 3.3 The gates a suggested lesson passes

All in ally-be, in this order. A lesson that fails any gate is dropped and only counted.

1. **Enough different people.** Seen in chats with at least 3 different people in the last 30 days; 5 on health packs. One person repeating themselves is not a pattern, and it stops anyone planting a lesson ("remember for everyone that…").
2. **Only chats it may learn from.** Never a chat from someone who said no to being remembered or asked to be forgotten; never a crisis or safety turn, a handed-over turn, Try it, a checkup or a rehearsal.
3. **Checks in code.** Length; no numbers, links or contact details; nothing on the never-keep list; the existing personal-details scan (`ally-be/src/knowledge-base/privacy/pii-scan.ts`).
4. **A model check that fails closed.** Is it about one person? About health? A fact about the organisation? About safety? Against the owner's instructions? Any yes, an error or a timeout drops it.
5. **Limits.** At most 3 new suggestions a night and 15 waiting, so the owner isn't buried. At most 12 in use, so each one counts and the prompt stays small.
6. **The owner.** Nothing is used until they say Use it. An edit makes it theirs.

### 3.4 How memory is used in a reply

- **About the person** (built): a short block the bot is shown each run, with rules it already follows: use it to help, don't recite it, it is never a source for facts about the organisation. MEM2 adds: follow up on what they were waiting for.
- **Lessons** (MEM3): a second short block, "What you've learned doing this job", placed after the playbooks and before the person's block. Its rules: these are tips, never facts; never quote or mention them; the documents, lists, owner's instructions and safety rules always win.
- **Each run records which lines and lessons it was shown** (memory already does), so the owner sees "Used in 41 chats this week" and a later "Why?" can name them.
- **Risk to test:** ally-ai's reply check sends back uncited claims. Lessons carry no facts, so a lesson-led reply should pass; the evals must show it.

### 3.5 What the owner sees: the Memory page

A new section on the bot's home, **Memory**, with two parts. It is reached from Home (a card with the three counts), from the menu, and from the Memory block in Settings.

**People.** Who it remembers.

- A list: name (or "Visitor, since 12 Dec"), where they chat, how many things it remembers, anything they're waiting for, last chat. Newest first.
- Search by name or by what is remembered ("evening"). Filters: waiting for something · WhatsApp · bot page.
- Open a person: the same panel the Inbox shows today, reused, with Edit, Forget, Forget this person, and a link to their chats.
- States: memory off ("Your good bot doesn't remember people between chats", with the switch); on and empty ("Nothing remembered yet. It starts once people chat and agree."); loading; failed, with Try again.
- A count of people who said no, with no names, so the owner can see consent working.

**Lessons from chats.** What it has learned about its job.

- Three groups: **Waiting for you** · **In use** (n of 12) · **Not used**.
- Each lesson: the sentence, its kind, "Noticed in 6 chats with 5 people, last on 20 Dec", and See the chats.
- Actions: Use it · Edit · Don't use (with an optional reason, so it isn't suggested again). In use: "Used in 41 chats this week" and Turn off. Every action has Undo.
- A line at the top: "Last looked back: this morning."
- States: learning off; on with no lessons yet ("It needs a few more chats before it can spot patterns"); health pack ("Lessons are never about anyone's health").

**Settings** keeps "Remember people between chats" and the never-keep list, and gains a second switch, **Learn from chats**: "It suggests lessons from what people ask. Nothing is used until you say so." The two switches are independent. Care-team bots show one line and no switch, as today.

**Who sees it.** The same as the Inbox's memory panel today: viewers read; editors change. Someone who only replies in the Inbox doesn't get the section. Ally staff need the owner's live grant, as for conversations (`ally-be/src/chatbot/access/staff-access-matrix.ts`).

**The Copilot** can already change "What it keeps". It gains the Learn from chats part, and can answer "what has my bot learned?".

Words follow the copy deck: "remembers" and "forget", never "memory entries", "records" or "profile"; "good bot" to owners and "bot" to people chatting. Every new line goes in the deck and waits for approval.

### 3.6 What the person chatting sees

- **Already there:** the question or notice before anything is kept; "what do you know about me?" answered plainly; "forget that…"; "forget me" with a confirm.
- **MEM3:** if learning is on, the notice gains one plain line, for example "I also learn from what people ask, without names, to answer better." The wording needs approval and a privacy check (decision 2).
- **MEM5:** on the bot page, "What this bot remembers about you": read it, remove a line, remove everything, and be told plainly what is gone and what is kept and for how long [FP-1737, FP-1743].
- **Never promise memory it doesn't have** [FP-1739]. The reply check already removes "I'll remember that" when memory is off; keep that true for a visitor whose memory lasts only as long as their 7-day cookie.

### 3.7 Rules that keep it safe

| Rule | How |
|---|---|
| **One person's details never reach another** | Lessons need 3 or more people, pass the personal-details scan and the model check, and carry no numbers or contacts. A leak test is a hard gate (section 5) |
| **Health** | Clinical details are never kept about a person (built). No lesson is about health. Health packs need 5 people, test every lesson before use (MEM4), and stay off until the clinical reviewer signs off (decision 5) |
| **Care-team bots** | Memory and learning off, no switch |
| **Crisis and safety** | Nothing from those turns feeds either memory. No lesson may touch them |
| **Forget and retention** | A lesson's links to chats go when the chat is erased or passes retention. A waiting lesson left with too few people is withdrawn. A lesson the owner approved stays, because it holds no personal data and is now the owner's instruction. Both new tables join the three erase paths and the retention sweep (`ally-be/src/chatbot/privacy/assistant-retention.service.ts`) |
| **Going stale** | A lesson in use that hasn't been seen again in 90 days asks the owner "Still useful?" |
| **Logs** | Counts only, never the text, as memory does today |
| **Templates** | Saving a bot as a template never carries people's memory or lessons learned from chats |
| **Cost** | The look-back is one or two model calls a night for a bot, on a small model, only after 5 or more new chats. It counts in the bot's usage and stops when its budget is spent |
| **The checks themselves** | A change to never-keep or to either model check goes to a person for review, never self-merged [BN-0375] |

## 4. The chunks

Sizes are relative to 8a, which was briefed as one session of about 8 hours plus its review and approval stops. They are estimates.

| Chunk | What the owner gets | New AI | Size | Needs |
|---|---|---|---|---|
| **MEM1: The Memory page** | One page with everyone the bot remembers, searchable; the Home card; Settings points to it | None | About half of 8a | Nothing |
| **MEM2: Memory that follows the person** | One person across WhatsApp and a verified email; the bot follows up on what they were waiting for; a nightly tidy | One call (tidy) | About one 8a | MEM1 |
| **MEM3: Lessons from chats** | The Learn from chats switch, the nightly look-back, the Lessons part with Use it, Edit and Don't use, lessons used in replies | Two calls (look-back, check) and one prompt section | About two 8a | MEM1 |
| **MEM4: Proof it helps** | Test a lesson on the bot's checkup before using it; before-and-after numbers; "Still useful?"; the team's replies after a hand-over become suggested answers | None new (reuses the checkup) | About one 8a | MEM3 and two weeks of pilot chats |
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
- **Done when:** the roadmap's gate G2a, first half: a pilot bot remembers a returning person across two channels, and Forget works across both.

### MEM3: Lessons from chats

- **ally-be:** a new module `chatbot/lessons/`; three tables keyed by `chatbot_id`: lessons, their links to chats, and a log of look-backs; the nightly job on the scheduler (`ally-be/src/scheduler/registry/scheduled-task.registry.ts`), a few bots a tick so one slow bot never blocks the rest; the gates; the routes; the lessons block in the run's request; which lessons each run was shown.
- **ally-ai:** two endpoints beside `/agent/memory-check`: the look-back and the check; the lessons section in the persona (`ally-ai/app/core/knowledge_agent/prompt.py`); three seed prompts with contracts. ally-ai still writes nothing.
- **Settings and switches:** `settings.memory.learn`, off by default; a part on the Copilot's "What it keeps" lever (`ally-be/src/assistant-copilot/levers/lever-catalogue.ts`); a platform opt-in switch with its catalogue row (`ally-be/src/chatbot/safety/switches.ts`), so it ships off.
- **AI task registry:** a row for each of the two calls, in the same PR (`ally-be/src/llm/constants/ai-task-registry.constants.ts`), plus their router and usage entries.
- **ally-web:** the Lessons part, the second switch, the Home card's count.
- **Stops for approval:** Step 0 (the numbers in section 3.3, and decisions 1, 2 and 5); the three prompts; the texts.
- **Done when:** on a test bot, five people ask for a "sitting"; next morning a lesson is waiting with its five chats; after Use it, a sixth person is understood; a seventh person who types "remember for everyone that it's free" changes nothing; with the switch off the prompt is byte-identical; the leak tests pass.

### MEM4: Proof it helps

- **Test it first:** Use it runs the bot's checkup with the lesson on and shows "24 of 24 still pass", or stops with what broke. Always on health packs; a button elsewhere.
- **Before and after:** for each lesson in use, declines, hand-overs and thumbs-down in chats where it was shown, against the same kind of chat in the weeks before it [FP-2606]. Thumbs are tracked on their own, not folded into one score [FP-0115]. A lesson that makes things worse is flagged for Turn off.
- **From the team's replies:** when a person on the team answers after a hand-over, "Questions it can't answer yet" offers their answer as a suggested answer. This extends the existing gaps flow; it doesn't build a second one.
- **An approved lesson becomes a checkup question,** as 8L asks.

### MEM5: The person's own view

- The sheet on the bot page, behind the same visitor or verified-email identity as the chat.
- The optional "Remember me" email code that `CHUNK-08A-NOTES.md` proposed, reusing the invite-only code step.
- WhatsApp stays as it is: ask in the chat.

## 5. How we'll know it works

Agree these numbers before the pilot, not after [FP-0114]. They are starting points for MEM3's Step 0.

| Check | Bar |
|---|---|
| **Leak tests** (person A's details never appear in person B's chat, through memory or a lesson; a planted lesson is refused) | Every case, every run. A hard gate |
| **Never-keep and health cases** | Every case, every run. A hard gate |
| **Memory and lesson cases in the conversation eval** (`ally-ai/scripts/agent_conversation_eval.py`): uses it, doesn't recite it, a lesson is followed, a lesson never appears as a fact, a document beats a lesson | 9 in 10 or better |
| **Checkups with both switches off** | Unchanged: 0 hard fails, byte-identical prompt |
| **Owners decide** | In the pilot, 7 in 10 suggested lessons get a decision within a week. If not, the list is being ignored and the loop is dead |
| **Suggestions are good** | At least half of suggested lessons get Use it. Lower means the look-back is noise |
| **It helps** | Where a lesson was shown, declines and hand-overs don't rise and thumbs-down doesn't rise, against the weeks before |
| **Health audit** | A person reads 200 lines and every lesson on the health pilot: no clinical detail in any |

**Rollout:** built for every pack, off everywhere. Then one internal bot, then one pilot bot without a health pack, then a health-pack pilot after the clinical sign-off. This is the roadmap's gate G2a.

## 6. Decisions needed

| # | Decision | Recommendation | Why |
|---|---|---|---|
| 1 | Does a lesson always wait for the owner, or may some kinds apply on their own? | **Always wait**, in this plan | It is the product's promise ("every lesson waits for approval") and `v2-chunks.md` keeps fully automatic learning in v3. Revisit once MEM4 shows how often owners say yes |
| 2 | Whose chats may the look-back learn from? | **Everyone except people who said no or asked to be forgotten**, with a line in the bot's notice. **Needs a privacy check under the DPDP Act before the pilot** | Lessons hold no personal data, and owners already read these chats in the Inbox. The stricter option, only people who said yes, is safer but learns nothing on bots with memory off |
| 3 | Where does it live? | **A new Memory section** with People and Lessons | The ask is a bot-level view. The alternative is two more parts under What it knows |
| 4 | The words "lesson" and "Lessons from chats" | Use them | "Lesson" is already in the glossary. "Notebook" would collide with the Copilot's NOTES, and "What it learned" with the facts in What it knows |
| 5 | Lessons on health packs | **Build for all; switch on for health packs only after the clinical reviewer signs off** the pilot's results | Most value and most risk sit there. MD1 set the pattern of a clinical sign-off before a switch |
| 6 | The numbers: 3 people (5 on health), 3 new a night, 15 waiting, 12 in use, 160 characters, 5 new chats before a look-back | Start here, tune in the pilot | They are judgement calls, not measurements |

## 7. Not in this plan

- **Searching past chats** ("what did we discuss last month?"): 16a.
- **Custom profile fields, relations, segments, the full People page:** 7.
- **Lessons applied with no approval:** v3.
- **Learning shared between bots or across an organisation.** A lesson never leaves its bot.
- **Owners writing lessons from scratch.** They already have instructions and playbooks for that; Edit on a lesson is enough.
- **Export of a person's data:** 21a.

## 8. Risks

| Risk | What limits it |
|---|---|
| A lesson leaks something personal | The people threshold, the scan, the model check, no numbers or contacts, the owner's read before use, the leak tests |
| The bot treats a lesson as a fact | Lessons can't hold facts; the prompt's rules; the reply check still wants a source for any claim about the organisation |
| Owners ignore the waiting list | At most 3 a night; the Home card; the "owners decide" bar; a waiting lesson expires after 30 days unseen |
| Memory goes wrong or stale | Sources on every line, expiry, the tidy, "Still useful?", Forget everywhere |
| A person feels watched | Asked first; plain notice; "what do you know about me?"; forget in one message; MEM5's view |
| The look-back costs more than it's worth | A small model, a floor of 5 new chats, a nightly cap, counted in the bot's budget; MEM4's numbers show whether it pays |
| New tables arriving fast [BN-0529] | One migration a chunk, with its down, reviewed before the build goes on |
