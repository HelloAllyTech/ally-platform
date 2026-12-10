# TE1 findings (Stop 1): what exists, mapped to the three primitives, and the gaps

> 10 Dec 2026. Branch `feat/agents-v2-te1` from master `429d5c3ea` (OX1 #537 is in it, merge `4011d9a80`).
> Read with `TE1-TEMPLATE-SHEETS.md` (one sheet per template: today, from the code, and after TE1).
> Looked at on my own stack: ally-be on :8021, admin on :8091 (`vite preview`), Postgres `ally_te1` on :5498, Redis and LocalStack shared with a `te1` prefix and `te1-*` queues, no AI service (Phase 0 makes no AI calls). Screens: `te1/screens/`.

## 1. In one paragraph

Today a template is a **starting form**: a manifest (`UseCaseTemplate`) that installs lists with three abilities each, an instruction line, 2–4 setup questions and starter checkups, plus, for the 9 guided sessions, a fixed linear script. Most of the engine the brief describes already exists in pieces, built for one job each: typed tables with code-enforced rules (lists), a code-driven step runner (`SessionScript`), a send engine that enforces consent, the 24-hour window and quiet hours (WA-B), owner broadcasts to segments (WA-C), versioned staff-managed templates with installs, a per-part upgrade (SS1), and OX1's registry-backed copilot with change cards and Undo. **What's missing is the general form of each:** no formula, summary or AI columns, no People table, no views; steps that can't save to a row, branch, wait or run per person; and **no when → then at all**: every reminder and follow-up today is a fixed code path keyed on list names. TE1's work is to generalise these four pieces into tables, steps and sentences, and move the 34 templates onto them, without touching crisis code.

## 2. What the Create tab really shows: 24 of 34

`/assistants?tab=create` shows **24 templates**, not all the catalogue serves (`te1/screens/01-create-tab.jpg`).

| | Served by the catalogue | On the Create tab |
|---|---|---|
| For organisations | 13 | 13 |
| Self-help sessions | 9 (8 SSI + Feeling less lonely) | 9 |
| For businesses | 11 | **2** (Mental-health helpline or practice; Staff handbook) |
| For care teams | 1 (behind `ASSISTANT_CARE_TEAM_ENABLED`) | **0** |
| **Total** | **34** | **24** |

- The filter is in the frontend: `ally-web/apps/ally-admin-dashboard/src/pages/Onboarding/flow/startList.ts` hides `FOR_PROFIT` (clinic, salon, restaurant, real estate, store, coaching, gym, finance or legal, customer support) and the `care_teams` group. Those stay in the catalogue for assistants already made from them and for Tools → Add from a template.
- The Create tab groups templates by the landing page's own tabs, not the catalogue's groups: Mental health support 6, Guided sessions 9, Services and community 4, Donors and partners 2, For your team 3.
- **This changes the scope of "every template on the Create tab".** The brief's §6 and phase 2 include all 11 business templates. See question Q1.

## 3. What exists, mapped to the three primitives

### 3.1 Tables (everything that is data)

| Brief's piece | Today | Where | Gap |
|---|---|---|---|
| Lists as tables | **Yes.** Lists are `collections` with typed `collection_fields`, `collection_records`, `record_links`, `collection_constraints`. 36 template and ready-made lists | `chatbot/lists/`, `chatbot/templates/template-lists.ts`, `lists/ready-made-lists.ts` | — |
| Plain columns | text, long text, number, money, date, datetime, duration, select, yes/no, phone, email, url | `chatbot/enum/list.enum.ts` | No **photo**, no **scale** |
| Link | **Yes**, `relation` (to another list or to `contact`) | `list-fields.ts`, `record_links` | — |
| Rules enforced in code | unique, capacity (`max_from` a column), limit per person, status transitions | `list-rules.ts` | These are constraints, not formulas |
| Formula | **No** | — | Needed for every hard sentence ("answers of 4 or more", "wrong in a row", "weeks waiting") |
| Summary across linked rows | **No** (capacity computes seats left inside the rule only) | — | "Seats left", "shifts booked" |
| AI column | **No** | — | Themes of open answers |
| Views | **Partly.** WA-B `Segment` (tags, a list-entry filter, chatted in the last N days, opted in) is a saved audience; lists have a default sort only | `whatsapp/outbound/outbound.types.ts` | Saved filters on any table, usable as an audience |
| People table | **No.** A contact is `chatbot_contacts` (name, `tags`, `custom_fields` jsonb, source) plus memory entries (USER.md). Each list says which column is the person (`person_field`) | `chatbot/entity/chatbot-contact.entity.ts`, `chatbot/memory/` | One row per person with typed template columns. `custom_fields` is the natural seed |
| Content (lessons, questions, delivered in order) | **No** (session steps live inside the script) | — | Content tables the steps read from |
| Example rows | **Yes**, marked as examples, `@saturday 10:00` dates | `TemplateListUse.examples` | — |
| "People see only their own rows" | **Yes**: the gateway scopes by `person_field`; adds and changes need the person's yes (H1) | agent-tools, H1 | Must hold for People and content too |

### 3.2 Steps (everything that is conversation)

| Brief's piece | Today | Where | Gap |
|---|---|---|---|
| A procedure as numbered steps, delivered by code | **Yes, for guided sessions only.** `SessionScript`: 5 kinds (say, ask, rating, plan, safety), 3–20 steps, text sent exactly as written, the model only reads the person's move (answered, skip, stay, stop) | `chatbot/sessions/session-script.ts`, `session-progress.ts` | 11 step kinds; branching; save to a cell |
| Collecting a list row | **Free-form.** With "add: yes" on a list, the model gathers the fields its own way, then H1 asks for the person's yes | `agent-tools`, H1 | A booking, an application or an intake has no steps, so "same input, same path" (§2.4) can't hold today |
| Save an answer to a cell | Ratings and the plan go into `chatbot_conversations.metadata.session` and the anonymous counts. **No per-person row** | `session.service.ts`, `session-results.service.ts` | Steps write cells |
| Side question, then resume | **Yes** in sessions (the model answers, the waiting step is sent again) | `session-progress.ts` | Generalise |
| Stop, later | **Partly.** stop and skip exist; there is no "later", so leaving keeps the place only in the conversation | `SESSION_MOVES` | "later", and a resume rule |
| Leaving and coming back next day | **State is per conversation, not per person.** A new conversation starts the script again | `metadata.session` | Per-person state; one person in a course twice (two children) needs per-enrolment state |
| Time budget | **No** (templates say 15 minutes in words only) | — | Code-tracked time; later steps shorten |
| Crisis stops it | **Yes.** A flagged chat stops its session for good (S8, Mental health pack session assistants) | `stopForCrisis`, engine | Generalise to every procedure (engine, not crisis code) |
| Plan safety | **Yes**, in code (S5) | `session-plan-safety.ts` | Stays a check on the plan step kind |

### 3.3 When → then (everything that makes something happen)

There is **no general when → then.** What exists is fixed code paths and settings:

| Brief's "today" | Today in code | Where |
|---|---|---|
| A booking confirmation | On any new list row with a date and a contact, if the owner turned confirmations on | `whatsapp/outbound/uses/first-uses.service.ts` (`onEntryCreated`) |
| A reminder the day before | A 15-minute job: rows whose date is tomorrow, from 10:00 local, held by quiet hours | `runReminders`, `REMINDER_SEND_FROM` |
| A callback follow-up | Rows in the list **keyed `callback_requests`** still open 2 h after the time asked | `CALLBACK_GRACE_MS`; the list key is in the SQL |
| A one-week check-in after a session | One opt-in check-in (S10), off in every template | `whatsapp/outbound/uses/session-check-in.service.ts` |
| Owner broadcasts | WA-C campaigns: segment audience, a Meta template, preview, cost, test, now or scheduled; replies answered with the campaign as context | `whatsapp/campaigns/` |
| Safety rules | GR1 pack rules (floor, protected, adjustable) with checks and examples. Safety only; owners can't add steering | `bot-draft/safety-pack/pack-rules.ts` |
| Hand-over conditions, quick replies, hours | Settings | `chatbot/handover/`, `chatbot/quick-replies/` |

**Good news for the core:** WA-B's `OutboundSender` already checks, in order: the use is on, a WhatsApp address, not opted out, opted in for the purpose, not flagged at risk in 24 h, the 24-hour window and the template outside it, quiet hours, credits and the number's limit. Every "then send" can go through it unchanged. **The special case to remove:** `callback_requests` and "a row with a date" are hard-coded triggers. They become three sentences that templates ship with.

### 3.4 The other parts of a template

| Part | Today | Gap |
|---|---|---|
| **Instructions** | One line per template, installed as the assistant's "Extra instructions". The workspace shows it as INSTRUCTIONS in the Skills section (`te1/screens/03-skills-section.jpg`) | No skill or step level; no "See the prompt" view; I haven't yet confirmed which GR1 checks run on owner text (Stop 2) |
| **Exact answers** | OX1: staged, per language, P5 matching | Templates don't ship starter exact answers to fill in (they ship setup questions that become notes lines) |
| **Skills** | OX1's Skills section shows answering fields and the guided session; **no skill cards** (OX1 notes: "Skills cards … aren't built") | Skill = a named bundle of a list, its steps and its sentences, on or off |
| **Messages** | WA-B fixed copy in code (`wa-b-copy.ts`) in en/hi; 3 Meta templates by name (`booking_confirmed`, `appointment_reminder`, `callback_followup`); session step texts, one language per script, translated by the model | A template-owned message set per language |
| **Surveys** | None | Phase 4 |
| **Results** | Scorecard (answered with sources, declined, thumbs…); session counts from 10 sessions (S9) | Per-template outcomes, drop-off by step |
| **Tests** | Starter checkups (`answer`, `decline`, `clarify`, `crisis_only`; threads and `session_step` for sessions); OX1 before/after on Approve | Made-up people, a movable clock, saved values compared run to run |
| **Safety** | Packs, GR1 rules, crisis, consent, under-18 confirm, discreet copy | Already only-stricter; stays outside the format |
| **Versions and updates** | `assistant_templates` (staff-managed manifest per version, draft/published/retired, `validateTemplate`); `chatbot_template_installs` (template, version, setup answers, what was added); SS1's **per-part upgrade** (v1 → v3 through the config registry, each part with History and Undo) | "Update available" for any template, keeping owner changes: SS1's upgrade is the seed |
| **Add from a template** | `installOnAssistant` adds lists, abilities, lines, checkups to an existing assistant | Add-ons are this, generalised |
| **Copilot** | OX1: 13 grouped tools over one config registry; propose → Approve → before/after; owner-only loosening (D6) | One tool per registry entry for tables, steps and sentences |

## 4. What an owner sees today (my stack, the Helpline template)

1. **Create tab:** 24 tiles with pixel icons, search, sort, five category tabs.
2. **Setup (7 steps):** pick → "Where can it learn about you?" (website or document) → "Only what's missing" (the template's setup questions, one at a time, each skippable) → name → Try it (three questions written from what it read) → "Keep people safe" (audience, a way to reach a person, safety terms, crisis test) → done. Create used the wizard (UX3), not the copilot, even with `ASSISTANT_COPILOT_ENABLED=true` (see Q6).
3. **Afterwards:** Home says only "Set up from: Helpline and crisis support". Edit → How it answers lists "Your answers" (each setup question, skipped or answered, `02-your-answers.jpg`). Edit → Fine-tune is OX1's workspace (Profile, Exact answers, Knowledge, Skills, Safety, Channels, Settings).
4. **What the owner can't see:** the template's Callback requests list, what the assistant will do with it, or anything that happens later. Nothing says "here's what I'll do".
5. **Rough edges seen:** the Skills section shows raw values to owners (`documents_only` under "How it answers", `en` under Languages); the template hints say "Add their times in **Tools**" (6 hints) or "in **Lists**" (3), but I didn't find either name in the workspace navigator; a "You don't have permission to do that." toast on the Create tab for a user who can create (the credits call 403s).

## 5. What gets in the way (design pressure for Stop 2)

1. **Session state is per conversation.** Courses, "come back tomorrow" and two children on one phone need state per person and per enrolment. This is the biggest data change. Today's `metadata.session` moves under it with no change for owners.
2. **SS1 results are counts only, on purpose** (decision 9: no contact id). A People table with *Mood before/after* per person is a privacy change for guided sessions (Q3).
3. **Hard-coded triggers:** the `callback_requests` key and "any row with a date" in WA-B, and the 10:00 reminder time, move into sentences. Existing assistants must keep the same sends, migrated from `settings.outbound`.
4. **Hard-coded template knowledge in the frontend:** `FOR_PROFIT`, `NOT_A_START`, the curated order and the icon grids in `startList.ts` and `CardIcon.tsx`. The gallery should read these from the manifest.
5. **`SessionScript` limits:** 20 steps, one language per script (the model translates), at most one safety step. A procedure needs messages per language (Q4 in the brief's "Messages") and more kinds; the migration must keep every SS1 assistant byte-for-byte the same.
6. **Crisis code is untouched by design.** The run order the brief wants already starts with ally-be's crisis and consent checks before any AI call; sentences and steps sit after them. A sentence can only be a "then" after those checks have passed.
7. **Meta templates:** only three are named in code, and campaigns use the owner's own. Every schedule a template ships needs a Meta template approved for that number; the Needs list must say so per template.
8. **Prompts live in the Skills Store.** Step instructions and the "See the prompt" view need new prompt seeds (`ally-be/docs/adding-a-prompt.md`), not edits to existing prompt text.

## 6. Tidy-ups, with recommendations

| Tidy-up | Found | Recommend |
|---|---|---|
| **Icons** | The manifest's `icon` is 7 names (`helpline`, `services`, `supporters`, `training`, `languages`, `updates`, and `training` again for Care team) and 27 emoji. The Create tab ignores it and draws pixel icons from `CardIcon.tsx` by id, falling back to the group's | One pixel-icon set; the manifest names a pixel icon; drop the emoji |
| **"Tools" vs "Lists"** | 6 hints say Tools, 3 say Lists; neither is a section name in the OX1 workspace | "Lists" in every hint, and a Lists entry in the workspace (phase 1, tables) |
| **Suggested** | No template is marked suggested on the Create tab; `suggested_for` only picks one by industry in the old setup | One per Create-tab group: Mental health support → Helpline and crisis support; Guided sessions → Small steps for low mood; Services and community → Services and eligibility; Donors and partners → Donors and volunteers; For your team → Staff handbook |
| **Two helplines** | "Helpline and crisis support" (answer, callback, hand-over) and "Mental-health helpline or practice" (callback, slots, appointments, under businesses) overlap | **Merge** into "Helpline and crisis support" with one setup question "Do you also book sessions?" whose yes installs Slots and Appointments (today's `only_if`, no new mechanism) |
| **Reach more communities** | Only a language choice plus a callback | **Retire as a template.** Its two sentences (reply in the person's language and script; unknown language → say so and offer a callback) ship with every template. Existing assistants keep working |

These are recommendations; I'll make none of them until you say.

## 7. Where the documents and the code disagree

- `TEMPLATES-V2.md` says 31 templates (19/11/1). The code serves **34**: 13 for organisations, 9 sessions, 11 businesses, 1 care team. The brief's §6 matches the code.
- The brief's "Today: fixed reminders" is right, but they only send when the owner has turned on `settings.outbound` (confirmations, reminders, callback follow-ups), and they apply to any list, not per template.
- Team wellbeing pulse is an answer-desk template today (purpose `answer`, no schedule, no questions). The survey and the weekly check-in are all new.
- Get ready for your session has no rating steps, so it has no before/after (the brief's table says "—", which matches).
- `Ally Assistants Design.md` (named in the brief's first line) **isn't in the repo** or under `~/Desktop/ally`.

## 8. Questions for you

- **Q1. Scope.** The Create tab shows 24 templates; the 9 for-profit ones and Care team are hidden there on purpose ("Ally is for mental health nonprofits…"). Should the scorecard bar (§2) apply to the 24, or to all 34? I recommend **the 24 on the Create tab plus Care team.** The 9 business templates still move to the format (phase 1, no behaviour change) but get the full §2 bar only if you put them back on the Create tab.
- **Q2. The tidy-ups in §6:** merge the two helplines, retire Reach more communities, one suggested per group. Agreed?
- **Q3. Per-person answers.** Steps write cells in the People table, so guided-session answers (mood, plan) would be stored per person, which SS1 deliberately didn't do. Options:
  - (a) keep sessions anonymous: their People columns hold only place and state, and answers go to counts as today;
  - (b) per person, visible to the owner, under the assistant's memory and retention rules.
  
  I recommend **(a) for guided sessions and (b) for everything else.**
- **Q4. The design review** `Ally Assistants Design.md`: where is it?
- **Q5. Proof set.** The brief's six (Small steps, First appointment and waiting list, Team wellbeing pulse, Workshops and events, Clinic or doctor, Services and eligibility) include Clinic, which isn't on the Create tab. Keep Clinic, or use Mental-health helpline or practice (booking, on the Create tab) instead? I recommend **swapping in the practice/helpline merged template.**
- **Q6. Create flow.** With the copilot switched on, Create still used the 7-step wizard on my stack. Is copilot-led Create meant to be on, and should templates' setup questions move into it in TE1?

## 9. Setup notes (my stack)

- Own Postgres 16 on :5498 (`ally_te1`), migrated (915 migrations) and seeded from the worktree's `dist`. ally-be on :8021, admin build served by `vite preview` on :8091, no AI service.
- Shared but separated: Redis (prefix `te1`), LocalStack (`te1-*` queues created for every queue ally-be consumes).
- In `ally_te1` only: the seed admin was given the Chatbots feature (`whatsapp_bot`) so the Create tab shows.
- The two `.env` files were copied (read-only) from the main checkout and edited in the worktree; neither is committed.
