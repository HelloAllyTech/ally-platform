# Chunk MESH5 — Shelf, designer and shared model wisdom (rewritten 18 Dec 2026)

> Part 5 of 5 of the model mesh (`MODEL-MESH-PLAN.md`). PRD pieces 4 and 6 (the test bench itself is MESH1's). **No longer parked:** on 18 Dec Shehbaz decided to build it now, with wisdom kept quiet until there is evidence (§2e). Decisions are in §7.
> Brief for Claude Code. Read `CONTEXT.md`, `MODEL-MESH-PLAN.md`, `TEMPLATE-ENGINE-DESIGN.md`, `CHUNK-TE1-NOTES.md`, `CHUNK-MESH1-NOTES.md` to `CHUNK-MESH4-NOTES.md`, `CHUNK-MESH3FX-NOTES.md`, `CHUNK-RO1-NOTES.md`, `CHUNK-PL1-NOTES.md` (slot contract and the section → part map), RX1's risk policy table, then this file.
> **When:** after RO1 and MESH4 are merged. PL1 should be merged too (it leaves the "+ Add from shelf" slot); if it isn't, build the shelf picker as a standalone component on PL1's slot contract and tell Shehbaz. Never build a second layout.
> **Where:** its **own worktree** (`../ally-platform-mesh5`) from up-to-date master, branch `feat/agents-v2-mesh5`, its **own database and ports**, off Docker. ally-be, ally-ai, ally-web. Tag commits `[MESH5]`. **Shehbaz tests master by hand in the main checkout while MESH5 runs:** never touch the main checkout, its Docker stack, `ally_local` or ports :8001, :8081, :3001, and never push to master.
> **Stops:** (1) Step 0 and the plan; (2) the list of official shelf parts taken from the templates, with which need a clinician, and the four helpers' prompts with their before/after results; (3) every new or changed builder text in `TEXTS-MESH5.md`; (4) the wisdom evidence rule and the first proposals screen; (5) anything touching safety rules, crisis text or crisis models.
> **Never relaxed:**
> - A shelf part or a designed part is a saved piece of the **TE1 bot document** (steps, a list, rules, exact answers). No new kind of part, no new code, no new tools.
> - Nothing reaches a live bot without a change card, its before/after test and Publish.
> - The designer never writes safety rules, crisis text, the crisis floor, or anything that sends messages or calls outside services.
> - Shared wisdom never changes a bot or a default by itself. It proposes; Ally approves; builders choose. Safety models and crisis jobs are outside it.
> - Only scores leave an account: job type, model, privacy level, language, cost, speed and outcome scores. No conversation text, no knowledge content, no builder or organisation identity.

## 1. The outcome

A builder opens a part and clicks **+ Add from shelf** to drop in a ready, tested piece (a volunteer shift list, a waiting-list flow, an exact-answers pack for donations), or asks the Copilot **"make me a part that…"** and gets a draft that has already been tested on their past chats. They can **save any part** of their bot to reuse in their other bots. Ally sees, in admin, which model does best for each job from the bench and the call log, approves suggestions, and builders see an approved suggestion on the part's AI and cost block with its evidence.

## 2. What to build

### 2a. The shelf

- **Two levels:**
  - **Ally official:** seeded from the 21 built-in templates (their lists, steps, rules and exact answers), each with a short description, the part type, languages, and the template's own tests. Only Ally staff can add, change or retire one. A part from a safety-pack template (mental health, medical, pharmacy, young people) needs a **clinician's sign-off** before it is shown; until then it is "Awaiting review" and visible only to staff.
  - **Your parts (account-private):** "Save this part" on any part of a bot. Visible only to that account's builders. No sharing across accounts in MESH5 (that comes with template sharing, A6).
- **Saving a part strips** personal data, list entries, contact details, keys and secrets; it keeps structure, wording, rules and tests. A test proves it.
- **Adding a part:** "+ Add from shelf" in the part list (PL1's slot) opens the shelf filtered to the part types this bot can take and its languages. Picking one makes a **change card** on the working copy, with a before/after test on sample questions; live only on Publish. Name clashes (a list that already exists) are shown and resolved in the card, never silently merged.
- **Versions:** each shelf part has versions. A bot records which version it took. When Ally updates an official part, builders who used it see "Update available" with what changed; taking it is another change card. Nothing updates by itself.
- **Trust labels** on each part: "Ally official", "Clinician reviewed" (where it applies), "Your part", and the date last tested.

### 2b. The designer

- Lives in the Copilot docked to the open part. "Make me a part that…" or, from the shelf, "Not here? Describe it".
- **Allowed part types:** steps/sessions, lists (fields, rules such as capacity and one-per-person), when → then rules that are not safety rules, exact answers. Anything else is refused in plain words, saying what it can make instead.
- **Flow:** the Copilot asks what it needs (one question at a time, PL1/FX15 rules), drafts the part as the TE1 document's fixed form, and **code validates it** against the part schema. Then it runs **MESH4's "test on past chats"** on the working copy (no sends, no writes, masked), the part's own generated tests, and a check that the bot's crisis behaviour is unchanged. The result is a change card with the test results; the builder approves; live on Publish.
- **Cost:** charged from credits like the Copilot. MESH4's thresholds: under $0.05 just runs, $0.05–$1 asks, over $1 refused. Show the cost first.
- Drafts in the bot's languages; Hindi and Hinglish kept gender-neutral (TE1 rule).
- A designed part can be saved to "Your parts" like any other.

### 2c. Four starter helpers (added 18 Dec)

Official shelf parts that run **inside a visitor's chat**, each a small fixed job. They are added to a bot from the shelf like any part (change card, before/after test, Publish), and are off until added.

| Helper | Job | When it runs | Input → output (fixed form) |
|---|---|---|---|
| **Fact-checker** | Checks the draft reply against the bot's knowledge and lists; corrects or removes a number, fee, date, address or contact that isn't in them | After the draft, before sending | draft + the passages and rows used → `{ok, corrected_reply?, issues[]}` |
| **Translator** | Rewrites the reply naturally in the person's language and script (Marathi, Tamil, Kannada, Bengali, Hindi, Hinglish…), keeping meaning, numbers and links exact | After the draft (and after the fact-checker) | reply + target language → `{reply}` |
| **Tone polisher** | Adjusts tone to the builder's setting (warm, simple, formal, short) | After the draft, last | reply + tone setting → `{reply}` |
| **Summariser** | Writes a 3–5 line summary for hand-over and the Inbox | At hand-over and at chat end, outside the visitor's wait | masked conversation → `{summary, asks[], open_items[]}` |

- **Fact-checker** is today's reply check made a choosable part: build it on that code, not beside it, so there is one check.
- **Each helper is its own job** in the AI task registry and the router (`helper-fact-check`, `helper-translate`, `helper-tone`, `helper-summarise`): own model choice in the part's AI and cost block, privacy level, cost per reply and **added seconds per reply**, shown before adding.
- **Hard rules, in code:**
  - The crisis check runs first and no helper runs on a crisis turn: the crisis reply, helpline numbers, the crisis floor and every fixed text (exact answers, consent and safety texts) bypass all helpers.
  - The fact-checker and translator may not add facts; the translator and tone polisher may not change numbers, links, names or list values (checked by code after the call; a mismatch falls back to the unpolished reply and is logged).
  - No helper can send messages, write to lists, call tools or outside services.
  - Each has a time budget inside the bot's reply time limit; if it runs out, the reply goes without that helper's change.
  - The summariser reads masked text and its summary is shown only to the bot's staff.
- Built in the **same definition format** the manager's helpers (AF1) will use: name, job, input form, output form, allowed reads, model via the router, budget. Write the format in `CHUNK-MESH5-NOTES.md`.
- **Not in MESH5:** researcher (web access), planner (multi-step autonomy, AF1), escalation judge (hand-over decisions stay with RX1's rules in code).

### 2d. Two small extras (added 18 Dec)

- **"Suggest to Ally"** on a builder's own part: sends a copy (stripped as in 2a) to a staff review queue in Ally admin. Staff can turn it into an official part (clinician sign-off where it applies) or decline with a note. The builder sees the status. Nothing is shared with other accounts until staff publish it.
- **Public benchmarks** as an evidence source in wisdom, always labelled "public benchmark" with its name and date, and never enough alone to make a proposal.

### 2e. Shared model wisdom (quiet by default)

- **Evidence, now:** the test bench (including per-model runs, MESH4's note), Ally's test sets (answers, Hindi/Marathi, crisis, RX1 risk set, the manager request set when it exists), and the call log's outcomes and nightly judge scores. Network data from other accounts counts only as it accumulates.
- **Scores** per job × model × privacy level × language: quality (judge and bench), cost per reply, speed (typical and slowest 5%), outcome signals (asked again, handed over, thumbs). Computed nightly from `model_calls`, scores only.
- **Evidence rule:** a number from real usage is shown (even to staff) only with at least **500 scored replies** for that job and model, from at least **5 accounts**. Below that, staff see "Not enough evidence yet" and the bench score alone, labelled as such. Builders see nothing from wisdom until a proposal is approved.
- **Proposals screen (Ally admin):** each proposal says what would change (a model for a job, or a part type's default), the evidence with dates, the expected change in quality, cost and speed, how many bots it would apply to, and a rollback plan. Approve, reject or snooze; every decision is versioned with who and when, and can be rolled back in one click.
- **After approval:** builders whose bots it fits see a **suggestion** on that part's AI and cost block ("Suggested: … because …, tested on …"), and can apply it through a change card. Ally's default table changes only through an approved proposal, and only for bots still on "Standard".
- **No Automatic mode** in MESH5. The setting is Propose, fixed.
- **Excluded:** safety models and crisis jobs. A safety-model idea goes to MESH3's guarded path and a clinician, never through wisdom.

## 3. Step 0 — find out, then stop (read-only)

1. How the TE1 document stores each part type, and how a part can be lifted out and dropped into another bot cleanly (ids, references between parts, list rows).
2. The 21 templates: which parts become official shelf parts, which come from safety-pack templates (clinician needed), and which have their own tests.
3. What MESH4's "test on past chats" and the Copilot's tool registry give the designer, and what's missing.
4. What `model_calls`, the judge scores and the bench store today, and what the nightly scores need.
5. Where PL1's "+ Add from shelf" slot is and its contract.
6. The plan: tables, screens, texts, tests, and how each piece is switched off (`MESH_SHELF_ENABLED`, `MESH_DESIGNER_ENABLED`, `MESH_WISDOM_ENABLED`, all off by default).

Write `MESH5-STEP0.md`. **Stop.** <!-- docs-path-lint: planned -->

## 4. Tests

- Saving a part strips personal data, list entries, contact details and secrets (a seeded part with each is checked).
- Adding a shelf part makes a change card; nothing changes live before Publish; a name clash is shown, not merged.
- An official part from a safety-pack template is hidden from builders until a clinician signs it off.
- "Update available" appears after Ally updates an official part; nothing updates by itself.
- The designer refuses each forbidden type (safety rule, crisis text, outbound sends, external calls) in English, Hindi and Hinglish.
- A designed part fails validation when it breaks the part schema, and is never shown as a change card.
- Designer and shelf tests on past chats send nothing and write nothing (checked against the outbox and the lists).
- The crisis suite and the RX1 risk set pass 3 of 3 in every language on a bot after adding a shelf part and after adding a designed part.
- Wisdom: no usage number is shown below the evidence rule; no proposal changes a bot or a default before approval; a rollback restores the previous state; safety jobs never appear in proposals.
- No conversation text, knowledge content or account identity in the scores tables (a seeded phrase and account name are searched for and not found).
- Helpers: none runs on a crisis turn or touches a fixed text (a test per helper per language); the translator and tone polisher never change a number, link, name or list value (a seeded set, with the fallback checked); the fact-checker corrects a wrong phone number and fee from a seeded draft and adds nothing; a helper over its time budget is skipped and the reply still goes; the summariser never sees unmasked text; each helper's cost and added seconds are shown before adding and match the call log.
- "Suggest to Ally" sends a stripped copy to the staff queue only; nothing reaches another account before staff publish.
- The Playwright donors run still passes at 1440, 1024 and 390.

## 5. Done when

- [ ] Step 0, the official shelf list, texts and the evidence rule approved
- [ ] Shelf (official and private, with "Suggest to Ally"), the four starter helpers, designer, wisdom pipeline and proposals screen built, each behind its own switch (`MESH_HELPERS_ENABLED` for the helpers), off by default
- [ ] Crisis suite and RX1 risk set 3 of 3, every language
- [ ] `CHUNK-MESH5-NOTES.md`, `PR-MESH5.md`, the Progress row; PR opened with `gh`, CI green. **Never merge.**

## 6. After MESH5: the mesh launch

The dress rehearsal from `MODEL-MESH-PLAN.md`: every converted bot matches, the crisis suite passes in every language, spending limits stop a test bot at each level. Then Shehbaz switches on, environment by environment.

## 7. Decisions (Shehbaz, 18 Dec)

1. Only Ally staff put parts on the official shelf; a clinician signs off anything from mental health, medical, pharmacy or young people.
2. No sharing of parts between accounts yet: account-private plus Ally official. Cross-account sharing comes with A6.
3. The designer makes steps, lists, rules and exact answers only. Never safety rules, crisis text, or tools that send messages or call outside services.
4. Wisdom shows a usage number only with at least 500 scored replies for that job and model, from at least 5 accounts. Until then, Ally admin only.
5. No Automatic mode for at least the first year: always Propose, Ally approves.
6. The designer is charged from credits like the Copilot, with the cost shown first.
7. Four starter helpers in MESH5: fact-checker, translator, tone polisher, summariser (§2c). Researcher, planner and escalation judge wait.
8. "Suggest to Ally" for builders' own parts, and public benchmarks as a labelled wisdom source (§2d).
9. MESH5 runs in its own worktree, database and ports so Shehbaz can test master by hand at the same time.
