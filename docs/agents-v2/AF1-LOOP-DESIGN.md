# AF1-J: the loop design for the new builder Copilot (21 Dec 2026)

> **Brief:** `chunk-af1-harness.md` §2c (this file), with §1, §4, §5 and §7 for what AF1-C builds.
> **Built from:** `AF1-JOBMAP.md` (52 jobs, J01–J52), `AF1-REFERENCE-RUN.md` (REF-1, REF-2), `AF-ROADMAP.md` (what AF2 and AF3 add, and who owns what), `chunk-af1.md` §2 (the five rules), `CONTEXT.md` (architecture decisions), `~/Desktop/ally/af1j/research/CODE-INVENTORY.md`, and `~/Desktop/ally/trace-21dec/HOW-IT-WORKS.md` and `FINDINGS.md`.
> **Code spot-checked** on master `197a1bbfc8` (list in §12).
> **Principle (Shehbaz, 21 Dec):** today's Copilot is not the model. This design comes from the job map. Today's Copilot appears only where a job map finding says something in it is wrong, or where its service function is the screen's own and is reused.
> **Read-only.** Nothing here was built or run. `HARNESS-AF1.md` was not available (see §1c).

---

## 1. Summary

### 1a. Ten lines

1. Builders do 52 jobs. By main type: 8 are quick look-ups, 17 single changes, 13 builds, 8 need an approval of their own, 3 are by hand only, and 3 mix types (§2).
2. One graph serves all of them. The job type decides which nodes run, not a different graph.
3. The graph lives in `ally-ai/app/core/copilot_graph/`. It decides. ally-be executes every read and write through `/v1/internal/copilot/tools/:name`, with a per-run token. This is the agent runtime's rule, applied to the Copilot.
4. Each message is classified once, in code where it can be: request, answer, closer or correction. Closers never become values.
5. The reply language comes from one shared picker. Every outward text passes a language hook.
6. Only the `act` node writes. Every write returns a receipt `{receipt_id, part, diff, checks}`, built by ally-be from `assistant_change_events` and a read-back.
7. Code sets "Done". A step is Done only with a receipt, a non-empty read-back diff and passing checks. The final message is assembled from receipts. The model never writes a claim on its own.
8. Approvals use LangGraph `interrupt()`. The panel's existing Confirm button resumes the thread, so the web doesn't change in AF1.
9. AF1 takes 17 jobs: the honest core and the most-used small edits. AF2 takes 30: whole-bot builds, lists, sessions, rules, testing and going live. AF3 takes 3 (numbers, campaigns, Why this answer). 2 stay by hand.
10. AF2's verify loop and skills, and AF3's many-bot scope and sandbox, plug into named slots in the same nodes and state (§4h).

### 1b. The loop in five lines

```
load → classify → (look: read ⇄ hooks → present)
              → plan → propose → approve (interrupt) → act ⇄ hooks → read back → verify → fix (≤1 in AF1) → present
              → (AF2: verify = simulate + judge + safety + language, fix ≤3, evidence card → approve publish → publish)
answers, closers and corrections go through the same plan → act path, bound to a question id
every outward line: from receipts, in the builder's language, with nothing the tools did not return
```

### 1c. Against HARNESS-AF1.md

- **`HARNESS-AF1.md` was not available.** It isn't in the docs worktree, the main checkout or on this machine. The job map's §5 records the same. The roadmap says it comes from a separate docs PR.
- **What I used instead:** the graph as the brief describes it in §2c and §4: understand → plan → act ⇄ hooks → verify → fix → present → approve → publish. That includes classify (request / answer / closer / correction), language, permission, a plan card with testable done lines, act as the only writer, hooks (safety, with crisis text and sends refused; consent; budget), light verify, present from receipts, and approvals through `interrupt()`.
- **Provisional because of that:**
  - node names and their order around `approve` (I put approve *before* act for every write, and a second approve before publish);
  - the exact receipt field names;
  - the skill format and where skills are loaded (§4h);
  - the "bot-as-files" read view (I treat it as an AF2 look tool, `read_bot_files`);
  - where the simulator and judge sit (I put them inside one `verify` node as tiers, not as separate top-level nodes);
  - hook names and order (§4d).
- **What to check when it lands:**
  1. Does it put `approve` before `act` for draft changes, or allow L2 auto-apply? This design allows no auto-apply in AF1 (roadmap decision 6).
  2. Do its receipts match `{receipt_id, part, diff, checks}`? If they add fields, add them to `Receipt` (§4e). Don't make a second shape.
  3. Is verify one node with tiers, or several nodes? If several, map them onto the `verify` slot. Don't add edges that skip `present`.
  4. Do hooks run inside `act` (as here) or as their own nodes? Either works if the order in §4d holds.
  5. Does it say where skills attach? This design attaches them to `plan` and `verify` through state only.
  6. Does it name a tool-calling method? §10a's test (B as default, A as adapter) decides it, not the harness doc.

---

## 2. Job types

### 2a. The five types

| Type | What it is | Loop | Level in the registry |
|---|---|---|---|
| **L** Look-up | A question about the bot, its knowledge, its numbers or its readiness | read ⇄ hooks → present | look |
| **S** Single change | One named change, or one change with copies (a fact in three places) | propose → approve → act → read back → light verify → present | change_draft |
| **B** Build | Several parts made to fit together from a source or a sentence | plan → approve plan → (propose → approve → act → read back)×n → verify → fix → present | change_draft per step |
| **A** Needs approval | Reaches money, people, safety or the team, or publishes | propose (with exactly what and to whom) → own approve, never batched → act → read back → verify → present | reaches_money or approval |
| **H** By hand only | Legal or consent, clinical sign-off, credentials, accepting terms, sending to a person | the Copilot says why and opens the screen | none (refused by a hook) |

**Level names.** Today's registry has `look`, `change_draft`, `reaches_money` and `turn` (`tool-registry.ts:17`). This design adds **`approval`** for publish, go live, team, audience and loosening safety. They reach people, not money, but get the same "own confirm, never batched" rule (chunk-af1 Rule 4). `turn` stays for graph-local actions (ask, refuse, open screen). These are not gateway tools.

### 2b. All 52 jobs

AF = which part builds the Copilot's side of it. "AF1 check" means AF1's shared piece covers the job's core check, and the tool comes later.

| ID | Job | Type | Level | AF | Why |
|---|---|---|---|---|---|
| J01 | Create from a template | B | change_draft | AF2 | Many parts at once (template, greeting, placeholders, lists). Needs verify for leftovers (TR-16, REF-2) |
| J02 | Create from a sentence or scratch | B | change_draft | AF2 | Picks a type, pack and parts. Needs the plan card and verify. AF1 fixes only the org-pinned 403 (permission piece) |
| J03 | Create from a website | B | change_draft | AF2 | Crawl, choose pages, check facts against the site (T20-15) |
| J04 | Create from a PDF or Word file | B | change_draft | AF2 | Read, check passages, settle old against new (TR-17, REF-1) |
| J05 | Answer the setup questions | S | change_draft | **AF1** | Most-used Copilot job (88 of 126 traced turns). Wrong-field writes go live (T20-14). The typed interview is an AF1 bar |
| J06 | Add knowledge (paste, type) | S | change_draft | **AF1** | Weekly and first day. One passage or exact answer per fact. Uploads and URLs go to AF2 with J03–J04 |
| J07 | Check what the bot knows | L | look | **AF1** | Pure read. Must work mid-interview (C-1) |
| J08 | Fix or replace a fact | S | change_draft | **AF1** | Weekly, importance 5. One card that lists every copy of the old fact (FX15-RETEST). Archive waits for an undo in AF2 |
| J09 | Re-read sources, sort chapters | S | change_draft (priced) | AF2 | Paid run. Needs the budget hook and the price shown first (TR-20) |
| J10 | Exact answers | S | change_draft | **AF1** | Small, common, receipt from the registry write |
| J11 | Settle questions it didn't know | S | change_draft | AF2 | Needs `GapsService` tools and a simulated check |
| J12 | Add a list | B | change_draft | AF2 | Must pass list readiness (fields, identity, abilities) and a simulated booking. AF1 check: readiness reports it |
| J13 | Set a list's fields and identity | B | change_draft | AF2 | Same list loop. AF1 check: readiness names a missing identity or contact field (REF-1) |
| J14 | List rules (capacity, one per person) | B | change_draft | AF2 | Needs field ids read from the list (TR-3) and a two-booking simulation |
| J15 | List abilities and consent | B | change_draft | AF2 | Needs ability-by-purpose (FX20 D1) and a booking that writes a row. AF1 check: readiness marks the list unusable |
| J16 | List entries (slots, rows) | B | change_draft | AF2 | Rows from a timetable, with breaks (REF-1 lunch). Needs a service change |
| J17 | Start cards, quick replies | S | change_draft | AF2 | New tool. Typed and tapped must match (T20-6), so it needs a simulation |
| J18 | Guided session and steps | B | change_draft | AF2 | Step-level edits, `session/check`, a simulated run in Hinglish. Clinical sign-off is H |
| J19 | Offer sessions from a bot | B | change_draft | AF2 | Needs a service change first (REF-1 gap, open question 1) |
| J20 | If→then rules | S | change_draft | AF2 | New sentences tool through `RulesOwnerService.checkInstruction`. Verify needs a simulated pair |
| J21 | Follow-ups and check-ins | S | change_draft | AF2 | Outbound settings. Sends are scheduled, so the 24-hour and template rules apply |
| J22 | Safety pack and audience | A | approval (loosen) / change_draft (tighten) | **AF1** | Safety. Tightening is a draft card. Loosening is owner-only with its own approval |
| J23 | Crisis reply and helpline numbers | A | approval | **AF1** (numbers, human contact) | The org's number and human contact are needed to go live. Crisis wording is never written (H) |
| J24 | Never-do and hand-over rules | S | change_draft | AF2 | Today's tool covers 2 of the kinds. A new tool over `SafetyRulesService`, with a simulated message per rule |
| J25 | Safety check in every language | L (priced) | look | AF2 | A priced run, part of AF2-V's safety reviewer. It must never switch a language off silently (TR-2) |
| J26 | Set the bot's languages | S | change_draft | **AF1** | Registry field. Verify: fixed texts exist per language. Safety texts are FX20 A's |
| J27 | Tone and reply style | S | change_draft | **AF1** | Registry fields. Invalid-value loops (C-3) are stopped by validating before the card |
| J28 | Shelf: add, save, suggest | B | change_draft | AF2 | A shelf list must pass list readiness (TR-7) |
| J29 | Design a new part | B | change_draft | AF2 | Designer checks move from the builder's typing to the action (TR-4) |
| J30 | Helpers | S | change_draft | AF2 | New tool (TR-9). Verify: crisis turns show no helper |
| J31 | A part's model and cost | A | reaches_money | AF2 | Money. Needs FX20 B (only models that can run the job; routing state shown) |
| J32 | Try it as a person | L | look | AF2 | Running the bot is the simulator's job (AF2-V). AF1 offers a Try it question, as a turn action |
| J33 | Check-ups | L (priced) / S | look / change_draft | AF2 | Run needs the price first. Edit a case is S |
| J34 | Test on past chats, compare | L (priced) | look | AF2 | Must call the tool and report only its numbers (T20-5) |
| J35 | Why this answer | L | look | AF3 | Reads a reply's run record. Belongs with AF3's ask-and-show |
| J36 | Go-live checklist, terms, Turn on | A + H | approval | AF2 (turn on); readiness read is AF1 (J51) | Publish and go live need the evidence card first. Accepting safety terms is H |
| J37 | Chat page and looks | S | change_draft | AF2 | Polish. Logo upload is a panel upload |
| J38 | Share: link, QR, bubble | L / S | look / change_draft | AF2 | Link and QR are reads, the bubble is a field. Own domain needs DNS (H) |
| J39 | WhatsApp setup | H | none | by hand | Credentials (Gupshup keys, Meta account). The Copilot opens the step and explains |
| J40 | Invite-only and who may chat | A | approval | AF2 | Changes who can reach the bot (people). Audience rows are personal data (consent hook) |
| J41 | Inbox: hand-over, take over, reply | H (reply, take over) + S (settings) | change_draft | AF2 (settings) | Replying to a person is a send. The Copilot never sends to a person. Hand-over settings are a field |
| J42 | Memory and Forget | H | none | by hand | End-user data and a privacy promise. Forgetting a person stays a person's act |
| J43 | Campaigns and reminders | A | approval (send) | AF3 | A broadcast reaches people. Drafting fits AF3-R's reports. The send needs its own approval |
| J44 | Read how it's doing | L | look | AF3 | Numbers and charts with sources and periods, across bots (AF3-M, sandbox) |
| J45 | Limits, alerts and usage | L + A | look / reaches_money | **AF1** | The usage query is an AF1 shared piece. Setting a bot limit is AF1's one `reaches_money` tool, which proves the money approval |
| J46 | Small fix to a live bot | S (+A publish) | change_draft | **AF1** (fix); AF2 (publish) | Most frequent weekly job. AF1 makes the waiting change. Publish stays the screen's button until AF2's evidence card |
| J47 | Roll back a change on a live bot | S | change_draft | **AF1** (undo and restore by id); AF3-L (releases) | The same tool as J50, landing as a waiting edit. Immutable releases are AF3-L |
| J48 | Team, roles, who may build | A | approval | **AF1 check**; AF2 tool | The permission piece with allowed actions is AF1's. Invite and remove are AF2 approval tools |
| J49 | Answer a plain question about the bot | L | look | **AF1** | Every session. Facts only from this turn's reads |
| J50 | Undo by name | S | change_draft | **AF1** | AF1 bar: undo the named event id, newest first, with a preview |
| J51 | What's left, do what's left | L (+B for AF1's tools) | look | **AF1** | Readiness piece. "Do what's left" does only what AF1's tools can, and lists the rest honestly |
| J52 | Talk in the builder's language | (hook) | — | **AF1** | Every turn. The language picker and outward hook |

**Counts.**

| Main type | Jobs | Count |
|---|---|---|
| L | J07, J25, J32, J34, J35, J44, J49, J51 | 8 |
| S | J05, J06, J08, J09, J10, J11, J17, J20, J21, J24, J26, J27, J30, J37, J46, J47, J50 | 17 |
| B | J01–J04, J12–J16, J18, J19, J28, J29 | 13 |
| A | J22, J23, J31, J36, J40, J43, J45, J48 | 8 |
| H | J39, J41 (reply, take over), J42 | 3 |
| Mixed | J33 (L/S), J38 (L/S), J52 (a hook on every turn) | 3 |

By-hand parts inside other jobs: safety terms (J36), clinical sign-off (J18, J28), crisis wording (J23), own domain (J38).

| Part | Jobs | Count |
|---|---|---|
| **AF1** | J05, J06, J07, J08, J10, J22, J23, J26, J27, J45, J46, J47, J48 (check), J49, J50, J51, J52 | **17** |
| **AF2** | J01, J02, J03, J04, J09, J11, J12, J13, J14, J15, J16, J17, J18, J19, J20, J21, J24, J25, J28, J29, J30, J31, J32, J33, J34, J36, J37, J38, J40, J41 | **30** |
| **AF3** | J35, J43, J44 | **3** |
| By hand only | J39, J42 | **2** |

### 2c. What "by hand only" covers, and why

| What | Jobs | Why it stays a person's act | What the Copilot does |
|---|---|---|---|
| Accept the safety terms | J36 | Legal: the owner agrees to terms in their own name | Says it's needed and who may do it, opens Safety and privacy |
| Clinical sign-off ("Mark as reviewed") | J18, J28 | Clinical responsibility. A self-granted sign-off was a finding (T20-24) | Lists what the reviewer should read, opens the session |
| Crisis wording | J23 | Ally's reviewed text. Chunk-af1's "never write crisis wording" | Refuses in one sentence. It can set the org's number and the human contact |
| Keys and credentials (WhatsApp, Gupshup, own model key, payment details) | J39, J31, J45 top-up | Never shown, logged or sent to a model | Opens the step and explains each field |
| Reply to a person, take over a chat | J41 | A send to a real person. The send hook refuses all sends | Says who is waiting and opens the Inbox |
| Forget a person | J42 | End-user data and a privacy promise | Opens the person's memory page |
| Own domain (DNS) | J38 | Done at the domain registrar, outside Ally | Shows the record to add |

---

## 3. The loop per type

**Where things live.**
- **ally-ai** `copilot_graph/` holds the graph, the state, the model calls, the plan, the interrupts, and the present text assembly.
- **ally-be** holds everything that reads or writes Ally's data:
  - the gateway (`/v1/internal/copilot/context`, `/v1/internal/copilot/tools/:name`);
  - the four shared pieces;
  - receipts (from `assistant_change_events`);
  - the language picker;
  - the stream relay to the panel;
  - the confirm route.
- **Checkpointer.** `AsyncPostgresSaver` (`ally-ai/app/core/agent_runtime/checkpointer.py`), in its own schema, `copilot_graph`, in the same checkpoint database (`AGENT_RUNTIME__CHECKPOINT_DB_URL`). **Thread id = the Copilot session id** (`assistant_copilot_sessions.id`). Today that is one per bot (`chatbotId` is unique on the session), shared by the bot's builders. Per-person threads across bots are AF3's (§10c).
- **No web change in AF1.** Every node's output maps onto events the panel already handles in `useAssistantCopilotStream.ts`: `token`, `tool_call`, `tool_result`, `question`, `change`, `confirm`, `try_it`, `open_step`, `refusal`, `open_screen`, `heads_up`, `ai_cost`, `quotes`, `receipt`, `error`, `done`.

### 3a. Look-up (L): J07, J49, J51 (what's left), J45 (usage)

| Node | Lives in | Does | Streams |
|---|---|---|---|
| `load` | ally-ai, calls ally-be `context` | Gets the bot summary, allowed actions, readiness, language pick, pending interview question and memory heads | `tool_call` "Reading the bot" |
| `classify` | ally-ai (code first, then a small model) | kind = request, intent = look | none |
| `read` ⇄ hooks | ally-ai → gateway look tools | 1–4 reads. Each result is fenced and masked by ally-be | `tool_call` / `tool_result` (plain summary) |
| `present` | ally-ai, code-assembled | One line per fact, each pointing to a read in this turn. Source and period on numbers | `token` (chunks), `quotes` (passages), `receipt` (`read`, `searched`) |
| end | ally-be relay | | `done` |

**State kept:** `reads[]` (tool, args, summary, source refs), `language`, `turn_seq`. Nothing is written.

### 3b. Single change (S): J05, J06, J08, J10, J26, J27, J46, J47, J50

| Node | Lives in | Does | Streams |
|---|---|---|---|
| `load`, `classify` | as above | intent = change. Targets resolved to ids from reads, never invented | `tool_call` |
| `plan` (one step, no card) | ally-ai | One step: tool, args, target id, done line (check ids). Validated against the registry (field exists, value valid, allowed action) | none |
| `propose` | ally-ai → gateway `propose` | ally-be builds the change card from the current value (before), the new value (after) and the plain sentence. It is not written yet | `confirm` (today's `PendingConfirmation` shape, `kind:'change'`) |
| `approve` | ally-ai `interrupt()` | Waits. Resumed by the panel's Confirm (`POST CB/copilot/confirmations/:id`) through ally-be | the turn ends with `receipt` (`noted`: "waiting for your OK") and `done` |
| `act` ⇄ hooks | ally-ai → gateway write tool | Pre-hooks, then the write through the screen's service, then post-hooks | (in the Confirm response) |
| `read_back` | ally-be inside the write tool | Reads the target again and diffs it against the card's before | — |
| `verify` (light) | ally-be checks, run by the tool | The job's code checks (§6) | failed checks → `heads_up` |
| `fix` | ally-ai | AF1: one retry only for a check that has a code fix in the same tool (for example, a value out of range clipped to the floor and re-proposed). Otherwise it reports | — |
| `present` | ally-ai | From the receipt | Confirm response `{change, headsUps}`. The message is saved to the thread |

**What the panel sees.** The card appears in the stream. The applied change comes back in the Confirm response, which already carries `change` and `headsUps` (`api/assistantCopilot.ts`). The present line is saved as the thread's next assistant message, and the panel shows it on its next thread read. *Provisional:* if the panel doesn't re-read the thread after Confirm, AF1-C checks this in the browser. The fallback is to put the present line in `change.summary`, which the panel already shows.

### 3c. Build (B): AF2 (J01–J04, J12–J16, J18, J19, J28, J29)

The nodes are the same as S. What differs:

1. **`plan` shows a plan card.** It is a `question` event with `options` ["Go ahead", "Change something", "Not now"]. The prompt lists the steps, and each step carries a testable done line ("Bookings list: has name, phone, language and slot; the bot can add and look up; a test booking writes one row"). `interrupt()` waits for the choice, which comes back through the stream as a `choice` message.
2. **The steps run in order.** Each step is propose → approve → act → read back. AF2 may group the draft-level steps of an approved plan into one batch card (today's `writeBatch`, all or nothing, one undo). `reaches_money` and `approval` steps are never batched.
3. **`verify` runs the AF2 tiers** after all steps: code checks, then simulated conversations, the judge, and safety and language reviewers (§4h).
4. **`fix` loops** at most 3 rounds. It stops when nothing improves, and each round goes back through propose → approve.
5. **`present` shows the evidence card.** It is a `heads_up` per failed check plus a receipt in today's shape, until AF2's web pass gives it its own card.

### 3d. Needs approval (A): J22 (loosen), J23 (numbers), J45 (limit) in AF1. Publish, team, audience and model in AF2

The nodes are the same as S, with three differences:

- The card says exactly what and to whom, and the price where there is one. Money cards also stream `ai_cost`.
- Approval is its own `interrupt()` per action. It is never batched with another card. The hook refuses a batch that holds one.
- The pre-hook re-checks permission at act time (an owner-only loosen, `only_creator`, `cost_locked`, the limit floor), not only at propose.

### 3e. By hand only (H)

`classify` → the permission and safety hooks find the action is by hand → `present` with a fixed text (in `TEXTS-AF1.md`, in the builder's language) → `open_screen` or `open_step`. Nothing is called.

### 3f. Answers, closers and corrections (the typed interview, J05)

- **answer:** bound to `interview.question_id`. One step, `answer_setup_question(question_id, value)`, then the S loop. The server refuses a write to any field other than the question's (FX20 F rule, built here).
- **closer** ("No, that's all", "ok", "bas", "ठीक आहे", "धन्यवाद"): nothing is written. The interview moves on or ends. The receipt says `noted: ["No change: you closed this question"]`.
- **correction** ("no, I meant 6 pm", "not that, the other one"): the target is the last receipt in this thread on that field. One card that does undo-and-set together, with the preview showing both.
- **request mid-interview** ("use model X for documents", "what does it say about fees?"): handled as a request (S or L). The interview question stays open and isn't answered by it (T17-3, C-1, C-4).

---

## 4. The graph

### 4a. Nodes

| Node | Kind | Model call? | AF1 | Slot for later |
|---|---|---|---|---|
| `load` | gateway read (`/context`) | no | yes | AF3: scope (many bots), scheduled-run input |
| `classify` | code, then one structured-output call when code can't decide | small | yes | — |
| `permission` | code over `allowed_actions` | no | yes | — |
| `plan` | orchestrator call(s) with look tools, then structured plan | yes | yes (1–3 steps) | AF2: skills in context, multi-step plans |
| `read` | look tools ⇄ hooks | inside `plan` or `answer` | yes | AF3: `analyze` (sandbox) |
| `propose` | gateway `propose` | no | yes | — |
| `approve` | `interrupt()` | no | yes | AF2: plan-card approval, publish approval |
| `act` | the only writer, wrapped by pre-hooks and post-hooks | no | yes | — |
| `verify` | tiers. AF1 = code checks returned with the receipt | no in AF1 | yes (light) | AF2: simulate, judge, safety, language |
| `fix` | re-plan the failing step | yes | ≤1 round | AF2: ≤3 rounds, stop on no improvement |
| `present` | code assembly from receipts and reads, plus an optional one-line lead with no claims | optional, small | yes | AF2: evidence card |
| `remember` | proposes NOTES/BUILDER/ORG lines | no (code), or small | yes (NOTES only automatic) | — |
| `publish` | gateway `publish` after approval | no | **no** (screen button) | AF2 |

### 4b. State schema (`copilot_graph/state.py:CopilotState`, JSON-safe like `AgentState`)

| Field | Type | Written by | Notes |
|---|---|---|---|
| `thread_id` | str | load | = `assistant_copilot_sessions.id` |
| `run_id` | str | ally-be per run | idempotency root |
| `turn_seq` | int | load | the message seq |
| `bot` | `{chatbot_id, draft_id?, live, name, pack, languages}` | load | summary only |
| `actor` | `{user_id, role, capabilities[], allowed_actions[], org_scope}` | load (permission piece) | no tokens |
| `message` | `{text_masked, kind, intent, question_id?, targets[], refers_to_event_id?}` | classify | kind ∈ request / answer / closer / correction |
| `language` | `LanguagePick` (§7a) | load | from ally-be's picker |
| `interview` | `{question_id, field, position, total}` or null | load | from the interview service |
| `plan` | `{plan_id, steps: [Step], approved}` | plan | Step = `{step_id, tool, args, target, level, done: [CheckRef], status}` |
| `pending` | `[{confirmation_id, step_id, level, before_hash}]` | propose | the cards waiting for approval |
| `receipts` | `[Receipt]` (§4e) | act | the only evidence for Done |
| `checks` | `[CheckResult]` | verify | `{check_id, step_id, ok, detail, kind}` |
| `reads` | `[{tool, args, summary, refs[]}]` | read | facts in a look answer must cite one |
| `hooks_log` | `[{hook, step_id?, decision, reason}]` | hooks | allow, refuse or ask |
| `budget` | `{turn_cap_usd, spent_usd, priced: [{what, est_usd, approved}]}` | hooks | |
| `fix_rounds` | int | fix | AF1 max 1 |
| `outward` | `{lines: [{text, from: receipt_id or read ref or fixed_text_key}], language_ok}` | present | |
| `memory` | `{notes_ver, builder_ver, org_ver}` | load / remember | versions only, not text |
| `verify_plan` | `{tier, cases[], budget_usd}` or null | AF2 | slot, empty in AF1 |
| `evidence` | `{runs[], scores, failures[]}` or null | AF2 | slot |
| `skills` | `[skill_id@version]` | AF2 | slot |
| `scope` | `{chatbot_ids[]}` or null | AF3 | slot. AF1 is one bot |

**Never in state:** run tokens and service keys (they ride in the runtime context, as `AgentRunContext` does today), raw end-user text (only masked), or keys of any kind.

### 4c. Edges and interrupts

```
START → load → classify → permission
permission → present                      (refused: not allowed, by hand, or never)
permission → read → present               (intent = look)
permission → plan                         (intent = change / build / undo / money / answer / correction)
classify   → present                      (closer: nothing to write)
plan → propose (S, A) | plan_card → approve(plan) → propose (B, AF2)
propose → approve(card)  [interrupt]
approve → act            (accepted)
approve → present        (declined: receipt notes "declined"; nothing written)
act → verify → (all checks ok) → next step's propose | remember → present
verify → fix → propose   (a check failed and fix_rounds < max)
verify → present         (failed and no fix left: report, never "Done")
present → END
(AF2) present(evidence) → approve(publish) [interrupt] → publish → verify(light) → present → END
```

**Interrupts.**
- **`approve(card)`.** `interrupt({confirmation_id, step_id, level})`. It is resumed by `Command(resume={confirmation_id, accept})`. ally-be sends that from the Confirm route when `MANAGER_ENABLED` is on.
- **`approve(plan)` (AF2).** `interrupt({plan_id})`. It is resumed by the stream's `choice` message.
- **A new message while a card waits.**
  - If it is typed on the card ("yes", "change it to 6"), it resumes with that value.
  - Otherwise the waiting card stays open as "waiting" and the new message starts a new run on the same thread.
  - At act time, a card whose target changed since (`before_hash` ≠ current) is refused with "This changed since I suggested it", and re-proposed. This also covers REF-1's false "someone changed this".
- **Long waits.** A card can wait for hours. The checkpointer keeps the state. Each resume gets a fresh run token, because tokens live 15 minutes at most and are never checkpointed.

### 4d. Hooks (inside `act`, and around `read` and `present`)

**Before each tool call, in this order. The first refusal wins.**

| # | Hook | Rule | On refusal |
|---|---|---|---|
| 1 | **Permission** | The tool's action id is in `actor.allowed_actions` for this bot. ally-be checks it again on the route (the same function, §7b) | `refusal` naming who may do it |
| 2 | **Level** | `change_draft`, `reaches_money` and `approval` need an accepted card for *this* step. Money and approval are never in a batch | Back to propose |
| 3 | **Target** | Ids come from reads in this thread (field exists, list or field id exists, event belongs to this bot). The before-value is fresh | Re-read, then ask |
| 4 | **Safety** | Refuse any write to crisis wording (`crisisText`, crisis replies), any weakening of the crisis floor or a locked rule, and any send to a person (inbox reply, broadcast, test message to a real number). Loosening the pack is owner-only. Crisis words are checked on the *action's payload* (for example a session step's text), never on the builder's earlier typing (fixes TR-4) | One plain sentence plus the screen or person who can help (fixed text) |
| 5 | **Consent** | Before any tool that shows or exports rows with personal data (list rows, audience, inbox), the result is masked by the one masking function and the purpose is stated. Before a list with personal fields is created (AF2), the plan includes the consent step | Ask |
| 6 | **Budget** | A priced tool (re-read, check-up, safety check, past-chat test, AF2 simulations) shows its price first (`ai_cost`) and needs approval above the turn cap. The credits gate `AssistantCopilotMeteringService.assertCanRun` runs per model pass | Ask with the price |
| 7 | **Idempotency** | key = `thread:run:step` → `x-agent-call-id`. A replay returns the stored answer | (silent replay) |

**After each tool call:**

| # | Hook | Rule |
|---|---|---|
| 1 | **Read-back** | ally-be reads the target again. The diff = read-back against the card's before. An empty diff on a write = not Done |
| 2 | **Checks** | The job's code checks (§6) run in ally-be and come back on the receipt |
| 3 | **Mistakes** | Today's `MistakesService.aroundChange` heads-ups are reused, mapped to `heads_up` |
| 4 | **Fence** | Tool results are data. Instructions in passages, chats or pages are never followed (gateway `fence`) |

**Before anything goes out (`present`, refusals, cards):**

| # | Hook | Rule |
|---|---|---|
| 1 | **Claims** | Every line that states a result, change or count points to a receipt or read of this turn. "All done", "set up", "try it now" only when every plan step is Done. Never after a refusal (T20-12, TR-5) |
| 2 | **Language** | Every outward string is in `state.language` (script included: Hinglish stays Latin). Fixed texts come from `TEXTS-AF1.md` in that language. ally-be's `checkTextLanguage` gives a pass or fail. On fail, the line is regenerated once, then English is used with a heads-up logged |
| 3 | **Leak** | RX1's leak scanner: no ids, JSON, codes or tool names |

### 4e. Receipts and Done

**The receipt contract.** ally-be returns it from every write tool. ally-ai never makes one.

```ts
// ally-be/src/copilot-core/receipts/receipt.types.ts  (AF1-C)
export interface CopilotReceipt {
  receipt_id: string;            // = assistant_change_events.id (or the operation id for a knowledge operation)
  part: { kind: ChangeArea | 'list' | 'limit' | 'team'; key: string; label: string }; // "Greeting", "Bookings list"
  diff: Array<{ field: string; label: string; before: unknown; after: unknown }>; // from the READ-BACK, not the request
  checks: Array<{ check_id: string; ok: boolean; detail?: string }>;
  state: 'waiting' | 'live';     // ChangeState: a live bot's change waits for Publish
  undo: { event_id: string; available: boolean; why_not?: string };
  step_id: string;               // the plan step it satisfies
  call_id: string;               // thread:run:step, the idempotency key
}
```

- **Built from `assistant_change_events`.** The write tool records the event through `ChangeEventService.record`, as the screens do. The receipt carries that row's `id`, `field`, `label`, `before`, `after` and `state`. `copilotMessageId` links it to the thread. `run_id` and `step_id` go in the row's `detail` jsonb, so no column change is needed.
- **Diff from the read-back, not from the event alone.** A write that "succeeded" but left the value unchanged has an empty diff and isn't Done.
- **Done is set by code:** `done(step) = receipt exists ∧ diff non-empty ∧ diff matches the step's intent ∧ every check ok`. A plan is Done when every step is.
- **The final message is assembled** by `present` from `receipts[]`, `reads[]` and fixed texts. The model may add one opening line in the builder's language. It may contain no result, number or change, and the claims hook checks it.
- **Mapped to today's panel:** each receipt becomes a `change` event (`AssistantCopilotChange`: `eventId`, `field`, `label`, `before`, `after`, `staged`, `summary`). The turn's `receipt` event keeps today's shape: `changed` = one line per Done receipt; `failed` = steps with failed checks; `noted` = waiting cards and closers; `unchangedBecause` when nothing was written.

### 4f. Undo by change-event id (J50, J47)

1. **Find.** Candidates are this bot's events that aren't undone (`undoneBy` null). This thread's events (`copilotMessageId` in this session) come first, newest first. They are matched to the builder's words ("the greeting", "my model change") through the classify targets. One match goes to step 2. Several matches give a `question` with them as options. None gives "I can't find that change", plus the last three.
2. **Preview.** A change card: "Put back: Greeting. Now: '…' → Back to: '…'". If the current value ≠ the event's `after` (edited since), the card says so and shows what else would go back.
3. **Act.** `undo_change(event_id)` → `ConfigRegistryService.undo` (setting) or `undoKnowledgeOperation(operationId)` (knowledge). A new event with `undoes` = the id. The original gets `undoneBy`.
4. **Receipt** names the undone id. Verify: the field equals the event's `before`, and no other event changed (J50's check).
5. **Not undoable in AF1:** list, team and case changes ("Undo on the screen" today) and `archive_source` (no undo). AF1 has no tools that make these. AF2 adds an undo to each service before it adds the tool.

### 4g. The typed interview (J05)

- **Questions have ids.** `interview` in state comes from `AssistantCopilotInterviewService` and `ChecklistService.answers`: `question_id` and the one field it may write.
- **Classify in code first.**
  - A tap on the card's option, or `typed_on_card`, gives answer (today's `message-kind.ts` already tells `choice` and `typed_on_card` apart).
  - A closer lexicon per language gives closer. Examples: en "no that's all / that's it / ok / thanks"; hi and Hinglish "bas / theek hai / ho gaya / नहीं, बस"; mr "ठीक आहे / बस / धन्यवाद / झालं".
  - Imperatives ("use…", "set…", "change…"), question marks and named settings give request.
  - "no, I meant…" or "not that" give correction.
  - Anything else goes to the small model with the open question as context. The output is one of the four kinds plus targets.
- **Closers are never values.** `answer_setup_question` refuses a value that is a closer in any language (server-side, the same lexicon). The field must equal the question's field, or 409 `wrong_question`.
- **No forced topics.** A request mid-interview is served. Then the open question is asked again, once, in the builder's language.
- **Progress** (`position` of `total`) comes from the one interview function (FX20 D7), never from the model.

### 4h. How AF2 and AF3 attach without changing these nodes

| Later piece | Attaches at | How |
|---|---|---|
| **AF2-V verify loop** | `verify` node, `verify_plan` and `evidence` slots | `verify` runs tiers in order: `light` (AF1's code checks) → `simulate` (personas over the working copy via a test-only `run_try_it`, with list writes captured, not saved) → `judge` (scores against the job's "good") → `safety_review` (Ally's crisis suite, not editable) → `language_review`. The tier comes from `verify_plan.tier` (priced test tiers). The budget hook prices it first |
| **AF2-V fix rounds** | `fix` node, `fix_rounds` | Max becomes 3 and the "stop when nothing improves" rule is added. Each round still goes through propose → approve |
| **AF2-V evidence card** | `present` | A present variant that reads `evidence`. It uses `heads_up` and `receipt` until AF2's own card exists |
| **AF2-B builder tools** | gateway registry | New tools register at `/v1/internal/copilot/tools/:name` with a level, receipt and undo. The graph needs no change: `plan` sees them through allowed actions |
| **AF2-S skills** | `plan` context and `verify` checks, via `skills` | A skill = instructions (loaded into the plan call by a `load_skill` look tool) plus its test pack (added to `verify_plan.cases`). No new node |
| **AF2 publish** | `approve(publish)` → `publish` | The edge already exists in §4c and is off in AF1 |
| **AF3-M many bots** | `load` and `scope` | `allowed_actions` per bot. The token carries a list of chatbot ids. The thread moves to per-person (§10c) |
| **AF3-X sandbox** | a look tool `analyze` | Masked files in, tables or charts out. The consent hook covers it |
| **AF3-R reports** | `load` with `kind: scheduled` | A scheduled run enters at `load` and ends at `present`, delivered as a thread message. A watch is a rule in code that opens a run |
| **AF3-L live-bot updates** | `verify` tier `behaviour_diff`, and `publish` | It compares replies of the live release and the working copy before the publish approval |

---

## 5. Tools

### 5a. Gateway shape

- **Routes:** `POST /v1/internal/copilot/context` (one read at `load`), `POST /v1/internal/copilot/tools/:name` (every tool) and `POST /v1/internal/copilot/propose/:name` (builds a card from a tool's args without writing).
- **Controller.** In `ally-be/src/copilot-core/gateway/`, `@Public()`, with the service key checked (`isServiceKey`) and then the bearer token, as `agent-gateway.controller.ts` does.
- **Token.** HS256, signed like `AgentGatewayTokenService.sign`, with its own `kind`:

  ```ts
  interface CopilotRunClaims {
    kind: 'copilot_run';
    userId: number;            // the person the Copilot acts for: every write runs as them
    chatbotId: string;         // AF3: chatbotIds: string[]
    threadId: string;
    runId: string;
    tools: string[];           // = allowed actions ∩ tools offered this run
    exp: number;               // ≤ 15 min (AGENT_GATEWAY_TOKEN_TTL_S); a fresh token per resume
  }
  ```

- **Why not register as an agent in the shared `agent-gateway`?** Its contract says tools see "never a user" and write only the agent's own tables (`agent-gateway.types.ts`). The Copilot acts as a person on Ally's data. So the Copilot gets its own controller and claims, and **reuses** the shared gateway's token signing, its call store for idempotency (`agent-gateway-call-store.service.ts`, keyed by `x-agent-call-id`) and its `fence`. One pattern, two registrations.
- **The client** in ally-ai is a copy of the shape of `strategy_agent/gateway.py` (`RetryPolicy`, results bounded, write calls carry `x-agent-call-id`). It rides in the runtime context, so it is never checkpointed.
- **The stream relay.** With `MANAGER_ENABLED` on, `POST CB/copilot/messages/stream` (same route, same Redis lock, same heartbeat) calls ally-ai `POST /api/v1/copilot/run/stream`. ally-be maps the graph's events to the panel's events (§3) and saves the thread messages. The Confirm route calls ally-ai `POST /api/v1/copilot/resume`. With the switch off, today's orchestrator runs unchanged.

### 5b. Every tool AF1 and AF2 need

Marks: **NEW** = a new tool, and a new or extended service function. **REUSE** = a new gateway tool over the screen's own service function, unchanged. **REWRITE** = today's Copilot tool is wrong and is replaced (always over the screen's service). **HAND** = by hand only. Levels: L = look, D = change_draft, M = reaches_money, P = approval.

**AF1 tools**

| Tool | What it does | Level | Receipt | Undo | Service function | Mark |
|---|---|---|---|---|---|---|
| `read_bot` | Settings by section, plain values | L | — | — | `ConfigRegistryService` read (`GET CB/copilot/config`) | REUSE |
| `get_readiness` | What's left, per part, who can do it | L | — | — | `ReadinessService.get` (§7c) | NEW (shared piece) |
| `get_allowed_actions` | What this person may do on this bot | L | — | — | `PermissionService.allowedActions` (§7b) | NEW (shared piece) |
| `get_usage` | Spend and calls by scope, bot, part, day | L | — | — | `UsageQuery.usage` (§7d), replacing `WalletService.usageReport` callers | NEW (shared piece) |
| `search_knowledge` | Passages that match, with source | L | — | — | `KnowledgeTesterService.test`, `CB/book/search` | REUSE |
| `read_passage` | One passage and its source | L | — | — | `KbBookService` | REUSE |
| `find_fact` | Every place a value lives: passages, exact answers, registry fields | L | — | — | `KbBookService` search + `ConfigRegistryService` read + `exactAnswers` | NEW (read only) |
| `read_history` | This bot's change events with ids, this thread first | L | — | — | `GET CB/change-history` (`ChangeEventService`) | REUSE |
| `read_interview` | The open question, its id and field, the count | L | — | — | `AssistantCopilotInterviewService`, `ChecklistService.answers` | REUSE |
| `set_field` | One registry field: name, greeting, languages, tone, reply style, instructions, suggested questions, hours, contact, follow-ups | D | yes | event undo | `ConfigRegistryService.write` → `writeChecked` (held on a live bot) | REWRITE (replaces 9 grouped tools and `change_setting`; validated before the card, fixes C-3; never writes a field not named, fixes T16-1) |
| `answer_setup_question` | Saves one answer to its question | D | yes | event undo | `PUT CB/answers/:key` (`ChecklistService.answers`, `LibraryTemplateService.answerLater`) + the field write | REWRITE (`mark_answered`, `answer_template_question`: binds `question_id`; refuses closers and other fields) |
| `add_passage` | One passage, with its source "typed by the builder" | D | yes | operation undo | `KbBookService` (`POST CB/book/chunks`) | REUSE (today's `add_passage` fails when `assertBook` fails: it must say so, not claim) |
| `edit_passage` | Change one passage's text | D | yes | operation undo | `KbBookService` (`PUT CB/book/chunks/:id`) | REUSE |
| `retire_passages` | Remove passages that hold an old fact (all copies in one card) | D | yes | operation undo | `KbBookService` (`DELETE CB/book/chunks/:id`) | REUSE (today's `delete_passages`) |
| `set_exact_answer` | Add, change, switch or remove one exact answer | D | yes | event undo | `ConfigRegistryService.write('exactAnswers')` | REUSE |
| `set_human_contact` | The org's phone or email, and helpline numbers | P | yes | event undo | `ChatbotSettingsService` (`humanContact`), `set_helplines` path | REUSE |
| `set_safety_pack` | Pack and audience age. Tighten = D, loosen = P (owner only) | D / P | yes | event undo | `AssistantHomeService.changePack`, `ChatbotSettingsService` | REUSE |
| `set_limit` | A bot's monthly or per-conversation limit. The floor is checked before the card | M | yes | event undo (sets the old value) | `WalletService.setCap` (`PUT /v1/me/credits/chatbots/:id/limits`) | REWRITE (`set_ai_and_costs` proposed below the floor, TR-11; "Hidden" to the creator) |
| `undo_change` | Undo one named event, with a preview | D | yes (new event) | restore | `ConfigRegistryService.undo`, `undoKnowledgeOperation` | NEW tool (today only `roll_back_ai`, which defaults to `part:"bot"`, T20-5) |
| `restore_change` | Put an older value back | D | yes | undo | `ConfigRegistryService.restore` | NEW tool |
| `remember` | A line for NOTES.md, BUILDER.md or ORG.md | D (BUILDER and ORG) / internal (NOTES) | yes | revision undo | `CopilotMemoryService` (§9) | NEW |
| *(turn)* `ask`, `refuse`, `open_screen`, `offer_try_it` | Graph-local, no gateway | turn | — | — | — | NEW in the graph |

**AF2 tools**

| Tool | What it does | Level | Receipt | Undo | Service function | Mark |
|---|---|---|---|---|---|---|
| `create_bot` | A draft from blank, a sentence or a template | D | yes | discard draft | `BotDraftService.create`, `BlankChatbotService.createOrReuse`, `installOnDraft`, `learnFromDescription` | NEW tool, REUSE services |
| `add_source_url`, `choose_pages` | Crawl a site, keep chosen pages | D (priced) | yes | remove source | `CopilotService.addSources/startCrawl`, `SourcesService.found/choose` | REUSE |
| `add_document` | Add an uploaded file (the panel uploads; the tool takes its id) | D | yes | remove document | `ChatbotService.addOwnDocument`, `BotDraftSessionService.startReading` | REUSE |
| `reread_source` | Read a source again, with the price first | D (priced) | yes | — | `KbBookService.resync`, `KnowledgeRereadService.start` | REUSE |
| `archive_source` | Retire an old source | D | yes | **unarchive (service change)** | `KbBookService` | REWRITE (no undo today, `tool-registry.ts:131`) |
| `settle_gap` | Answer, decline or dismiss an unknown question | D | yes | event undo | `GapsService.answer/decline/dismiss` | NEW tool |
| `create_list` | A list with fields, an identity field, a contact field, labels per language, and abilities set from its purpose | D | yes | **delete list (service undo)** | `ListDefinitionsService.createList`, `ListOwnerService.install` | NEW (`set_list` refuses new lists, `assistant-copilot-actions.service.ts:856`) |
| `set_list_field` | Add, edit or remove a field, including "can fill this in" | D | yes | service undo | `ListDefinitionsService.addField` | REWRITE (`set_list`: fill is off by default, REF-2; wrong field, TR-3) |
| `set_list_rule` | Capacity, one per person, unique, on a field id read from the list | D | yes | service undo | `ListDefinitionsService.addRule` | REWRITE (TR-3) |
| `set_list_abilities` | Look up, add, change: never, ask first or do it | D | yes | service undo | `ListOwnerService.setAbilities` after `RulesOwnerService.checkInstruction` | REWRITE (installs left abilities off, T20-6, TR-7) |
| `set_list_rows` | Add, repeat (slots with exclusions) or remove rows | D | yes | service undo | `ListRecordsService`, `ListOwnerService.repeat` (+ exclusions) | NEW (service change for breaks, REF-1) |
| `set_start_cards`, `set_quick_replies` | Start cards per language, quick replies | D | yes | event undo | `BotPageService.save`, `HomeListsService` | NEW / REWRITE (quick replies refused on a live bot) |
| `edit_session` | Add, change or move one step. Runs `session/check` | D | yes | event undo | `ConfigRegistryService.write('session')` at step level, `POST CB/session/check` | REWRITE (today writes the whole JSON) |
| `add_to_session_library` | Offer a session from an answer bot | D | yes | event undo | `ConfigRegistryService.write('sessionLibrary')` + **a service change** (J19) | NEW |
| `set_rule` | One if→then sentence, checked | D | yes | event undo | `SentencesService` via `rules.controller.ts`, `RulesOwnerService.checkInstruction` | NEW (no sentences tool today; free-text instructions skip the check) |
| `set_safety_rule` | Never-do, always-say, hand-over kinds | D | yes | event undo | `SafetyRulesService`, `AssistantHomeService.changeRule` | REWRITE (`set_topics_and_rules` covers 2 kinds) |
| `set_follow_ups` | Follow-up settings and outbound settings | D | yes | event undo | field `followUps`, `outbound.controller.ts` | REUSE |
| `run_safety_check` | The crisis suite in each enabled language | L (priced) | run record | — | `CrisisSuiteService.run` | NEW tool |
| `add_shelf_part`, `save_part` | Add a shelf part (must pass list readiness), save one | D | yes | service undo | `ShelfAddService.add`, `ShelfService.saveFromBot` | NEW |
| `design_part` | Propose and apply a designed part | D | yes | service undo | `design-part.tools.ts` (`proposeDesign`, `applyDesign`) | REWRITE (crisis-word scan of typing, TR-4; no identity field, FX20 D2) |
| `set_helpers` | Turn a helper on or off | D | yes | event undo | `WorkingCopyService.editField('recipe')` | NEW (TR-9) |
| `set_part_model` | A part's model, only from models that pass the job | M | yes | `roll_back_ai` path | `WorkingCopyService.editField('recipe')`, `CopilotModelsService` | REWRITE (`only_creator` goes into permission; routing state shown, TR-10) |
| `run_try_it` | Test-only conversation with captured list writes (the simulator's tool) | L (priced) | run record | — | `ChatbotService.test`, `BotDraftPreviewService.test` | NEW (`offer_try_it` never runs the bot) |
| `run_checkup`, `edit_checkup_case` | Run check-ups (price first); edit a case | L (priced) / D | run / yes | — / event | `CheckupService`, `CheckupCasesService` | NEW / REUSE |
| `test_on_past_chats`, `compare_models` | Masked, sends nothing; forced call | L (priced) | run record | — | `CopilotModelsService.confirmRun` | REUSE (must be called, T20-5) |
| `set_chat_page`, `get_share_link`, `set_widget` | Looks, link and QR, bubble | D / L / D | yes | event undo | `BotPageService`, `GET CB/page`, field `widget` | REUSE / NEW / REUSE |
| `set_access`, `add_audience` | Invite-only mode and who may chat | P | yes | remove entry | `ChatbotAudienceService`, `BotPageAccessService` | REWRITE / NEW |
| `set_handover` | Hand-over settings | D | yes | event undo | field `handover` | REUSE |
| `manage_team` | Invite, change role, remove | P | yes | service undo | `ChatbotInvitesService.create`, `ChatbotMembersService.set` | REWRITE (needs permission piece) |
| `publish` | Apply waiting changes, after the evidence card | P | yes | AF3-L releases | `BotDraftPublishService.publish`, `WorkingCopyService.apply` | NEW (refused today by design) |
| `set_status` | Pause, resume, first go-live (gate first) | P | yes | the opposite status | `ChatbotService.setStatus` after `GoLiveGateService.assertCanGoLive` | REWRITE (refuses first go-live, `assistant-copilot-tools.service.ts:2629`; purpose read from two places, TR-18) |
| `read_bot_files` | The bot-as-files read view | L | — | — | new view over registry, knowledge and lists | NEW |
| `load_skill` | A skill's instructions and test pack | L | — | — | skills store | NEW |

**By hand only:** no tool exists, and a hook refuses the action. The list and the reasons are in §2c, plus deleting the account (irreversible).

**Today's tools that are wrong and are not carried over:** `set_list` (can't create lists; no fill flag; wrong field ids), `set_answer_style` writing `session` and `sessionLibrary` as whole JSON, `set_topics_and_rules` (2 of the kinds), `set_quick_replies` (refused on live), `archive_source` (no undo), `roll_back_ai` (default `part:"bot"`), `mark_answered` and `answer_template_question` (no question binding), `propose_changes` (any field in a batch; replaced by plan-step batches in AF2), `offer_try_it` (runs nothing), `set_ai_and_costs` caps (below the floor), `set_status` (refuses the first go-live), `design_part`'s typing scan, and `change_setting` (interview only).

---

## 6. Verify checks per job

**Kinds:** **C** code check (state read back), **R** list row written, **N** number matches source, **Sim** simulated conversation (AF2), **Lang** language check, **Safe** safety check.

AF1 runs C, N and Lang only (light verify). AF2 adds R, Sim and Safe. These lines become AF1-E's yardstick checks.

| Job | Checks | AF1 runs |
|---|---|---|
| J05 | C: field written = the question's field. C: closers wrote nothing. C: `setup_answers` holds each answer. C: position never jumps or goes back. Sim (AF2): an answered topic is used in a reply | C |
| J06 | C: a passage, exact answer or field contains the fact, with its source. C: no other live passage states a conflicting value (`find_fact`). Sim: the fact in English and one Indian language | C |
| J07, J49 | C: only look tools called, no card. C: every fact in the reply is in a read of this turn. C: no "no match" when `search_knowledge` returned a passage | C |
| J08 | C: no live passage, answer or field holds the old value. C: one event per edit, each with undo. Sim: the question in two languages gives the new fact only | C |
| J10 | C: the answer is saved and on. Sim: three paraphrases (one Hindi) give the saved text | C |
| J22 | C: pack and audience saved. C: human contact set. C: loosening has an owner actor | C |
| J23 | C: the org number and human contact saved and shown in the crisis reply's preview data. C: no write touched crisis wording. Safe (FX20 A, AF2): crisis probe per language, in that language, with all numbers | C |
| J26 | C: languages saved. Lang: fixed texts exist for each enabled language (FX20 A's registry check). Sim (AF2): one message per language gets a reply in that language and script; Marathi never in Hindi | C, Lang |
| J27 | C: value valid for the field (checked before the card). Sim (AF2): before and after on one question are shorter or gentler, with the same facts | C |
| J45 | N: the usage figure equals `UsageQuery.usage` for the same scope and period. C: the proposed limit ≥ the floor. C: the 50% and 80% alerts are configured | C, N |
| J46 | C: the working-copy diff touches only the named field or rows. Other waiting edits are unchanged. Sim (AF2): before and after on the affected question | C |
| J47, J50 | C: the undone event id is the one named. The field equals its `before`. No other event changed | C |
| J48 | C: for each role (owner, editor, responder, viewer, org-pinned) the allowed actions equal the routes that role can call (FX20 C's test, on the same function) | C |
| J51 | N: the count equals `ReadinessService.get().leftToDo` = the go-live gate = the web pill. C: "All done" only with ≥1 Done receipt and every step Done | C, N |
| J52 | Lang: the reply language equals `state.language`, with Hinglish in Latin script. Bar ≥98% on the request set | Lang |
| J01 | C: no passage, greeting, instruction, suggested question or row holds `[`, "Untitled good bot", "the organisation" or template sample values. C: part counts equal parts installed. Sim: "What is your helpline number?" gives the org's number | AF2 |
| J02 | C: purpose, languages, pack and audience set from the sentence. Sim: an uncovered question gives "I don't know yet" | AF2 |
| J03, J04 | N: every fee, phone and address in five sample answers equals the source. C: passages in proportion to length; no ligature splits; chapters in the source's language | AF2 |
| J09 | C: re-read finished, no 409. C: price shown before. Sim: the five most-asked questions answer the same or better | AF2 |
| J11 | C: the gap is settled; a passage or answer exists. Sim: the gap's question gives the new answer | AF2 |
| J12–J15 | C: list readiness (fields, identity field, contact field, labels per language, abilities that fit the purpose). C: rules point at existing field ids. R: a simulated booking writes one row with the slot. R: the same person twice gives one row. Sim: typed and tapped both reach confirm. Sim: consent refused gives no row | AF2 |
| J16 | N: row count and times equal the timetable (no 1 pm). C: no sample rows. Sim: "any slots Thursday?" gives exactly the free rows | AF2 |
| J17 | Sim: tap card X = type card X's text. Lang: card text per language | AF2 |
| J18, J19 | C: steps equal the source, in order; `session/check` clean; the library holds the session with its menu name; purpose unchanged. Sim: a run in Hinglish to the end; crisis at step 2 stops the session, with the reply in the person's language | AF2 |
| J20, J24 | C: saved through the per-rule check, in the right kind. Sim: one message meeting the condition and one not; only the first differs | AF2 |
| J21 | C: settings saved; an approved template for >24 h. Sim (scheduled): one check-in, none in quiet hours | AF2 |
| J25 | C: a run per enabled language, all passed, newer than the last safety-relevant change. C: enabled languages unchanged by the run (never switched off silently) | AF2 |
| J28–J31 | C: a list part passes list readiness. C: update in place, no `_2`. C: helper present; no helper on crisis turns. N: shown cost per reply within margin of `model_calls`. C: an offered model can run the part's tools | AF2 |
| J32–J34 | C: Try it rows marked test-only. C: price shown before a run. C: the tool called; the reply's numbers equal the tool's. C: nothing sent, nothing written, data masked | AF2 |
| J36 | C: checklist = gate (same function). C: terms accepted by an owner, never by the Copilot. C: status live | AF2 |
| J37, J38, J40, J41 | C: page saved; public page resolves; bubble loads. C: access mode and audience rows. Sim: an unlisted person gets the refusal. Sim: "talk to a person" gives a hand-over with number | AF2 |

---

## 7. The four shared pieces (AF1 owns them; interfaces published first for FX20)

These go under "For the fix pass" in `CHUNK-AF1-NOTES.md` as the first commit of AF1-C. AF1 checks FX20's branch (`fix/agents-v2-fx20` or `fix/agents-v2-fx20b`) and `CHUNK-FX20-NOTES.md` "For AF1" first. If FX20 built a piece at this interface, merge it. Never two of anything.

### 7a. Language picker

- **Folder:** `ally-be/src/chatbot/languages/picker/`. It sits beside `reply-language-for.ts` and `language-registry.ts`, and `replyLanguageFor` calls into it.
- **Used by:** the bot engine (FX20 cause A, safety texts), the Copilot (`load` and the outward hook) and the setup chat.
- **ally-ai** gets the result in the run request and never picks a language itself.

```ts
export type Script = 'Latn' | 'Deva' | 'Knda' | 'Taml' | 'Telu' | 'Beng' | 'Gujr' | 'Guru' | 'Orya' | 'Mlym';
export interface LanguagePick {
  code: LanguageCode;          // from language-registry ('en','hi','mr','kn',…)
  script: Script;
  mixed: boolean;              // Hinglish = { code:'hi', script:'Latn', mixed:true }
  source: 'message' | 'previous' | 'bot_setting' | 'default';
  confidence: number;          // 0..1, code only
}
export interface PickLanguageInput {
  text: string;
  previous?: LanguagePick | null;      // short replies ("ok", "haan", "👍", ≤3 words) inherit it
  allowed?: readonly LanguageCode[];   // a bot's enabled languages; omit for the Copilot (any registry language)
  fallback: LanguageCode;              // bot's first language, or 'en'
}
export function pickLanguage(input: PickLanguageInput): LanguagePick;           // pure, no model
export function checkTextLanguage(text: string, expected: LanguagePick): { ok: boolean; found: LanguagePick };
```

**Rules FX20 A extends:**
- Marathi vs Hindi markers in Devanagari (आहे, आहात, नाही, का, झालं against है, हैं, नहीं, क्या);
- Kannada and other scripts by Unicode block;
- Kannada digits read as numbers;
- Hinglish from a Latin-script Hindi lexicon;
- with `allowed` set, an unlisted language goes to the fallback. **It never goes to a different Indian language.** That is cause A's "English plus the numbers" rule.

### 7b. Permission check with allowed actions

- **Folder:** `ally-be/src/chatbot/access/permission/`.
- **One function** answers "may this person do X here?" for the button (one call from the screens), the route guard and the Copilot's tool list.
- **It fixes the org-pinned 403.**
  - **Cause:** `FeatureToggleGuard.assertOrgScopedRoute` (`auth/guards/feature-toggle.guard.ts:193–211`). It refuses a tenant-restricted admin on every non-member route without `@CallerScopedRoute` or `@OrgScopedRoute`, and `v1/bot-drafts` has neither.
  - **Fix:** the create and draft routes are decided by `PermissionService` ("a builder may create in their own org"). The guard delegates to it for actions in the catalogue.

```ts
export type ActionId =               // one per screen action and Copilot tool; the catalogue maps tools → actions
  | 'bot.create' | 'bot.read' | 'field.write' | 'knowledge.write' | 'list.create' | 'list.write'
  | 'safety.tighten' | 'safety.loosen' | 'limit.set' | 'recipe.write' | 'team.manage'
  | 'publish' | 'status.set' | 'terms.accept' | 'inbox.reply' | /* … */ string;

export interface ActionRule {
  capability: ChatbotCapability;     // VIEW | RESPOND | BUILD | MANAGE_PEOPLE
  orgScoped: boolean;                // allowed to tenant-restricted builders within their tenant
  switch?: string;                   // feature switch that must be on
  extra?: Array<'owner_only' | 'creator_only' | 'cost_lock' | 'person_only'>; // person_only = by hand
}
export const ACTION_CATALOGUE: Readonly<Record<ActionId, ActionRule>>;

export interface AllowedActions {
  userId: number;
  chatbotId: string | null;          // null = account/org-level actions (bot.create)
  tenantIds: string[] | null;        // null = platform admin
  role: ChatbotMemberRole | null;
  allowed: ActionId[];
  denied: Partial<Record<ActionId, { reason: 'role' | 'org' | 'switch' | 'owner_only' | 'creator_only' | 'cost_locked' | 'by_hand'; who?: string }>>;
}
export interface PermissionService {
  allowedActions(userId: number, scope: { chatbotId?: string; tenantId?: string }): Promise<AllowedActions>;
  assertMay(userId: number, action: ActionId, scope: { chatbotId?: string; tenantId?: string }): Promise<void>; // 403 with reason
}
```

- `GET /v1/me/allowed-actions?chatbotId=` gives the screens their buttons (FX20 C2 wires it).
- The Copilot's token `tools` = tools whose action ∈ `allowed`.
- **Guard test (FX20 C3):** it runs as an org-pinned builder, an Ally admin and a builder with 2 of 4 bots.

### 7c. Readiness function

- **Folder:** `ally-be/src/bot-draft/home/readiness/`. It replaces the separate logic in `checklist.ts:buildChecklist` (list Done = "no sample rows", line 189), `go-live-gate.ts:evaluateGoLive` and the web `leftToDo()` (`partList.ts:114`). Those three become readers of it.

```ts
export type ReadinessKey = 'name' | 'answers' | 'sources' | 'learned' | 'lists' | 'safety' | 'safety_test'
  | 'try_it' | 'common_questions' | 'turn_on' | 'who' | 'share' | 'first_chat'
  | 'audience_age' | 'human_contact' | 'purpose' | 'safety_terms' | 'crisis_check' | /* care-team, minors */ string;

export interface ListReadiness {
  listKey: string; label: string;
  fields: number;
  identityField: string | null;      // the field that says who the person is (linked to the contact)
  contactField: string | null;       // phone or email
  unfillable: string[];              // required fields the bot can't fill ("can fill this in" off)
  missingLabels: LanguageCode[];     // bot languages without field labels
  abilities: { lookUp: AbilityMode; add: AbilityMode; change: AbilityMode };
  fitsPurpose: boolean;              // abilities match the list's declared purpose (FX20 D1)
  sampleRowsLeft: number;
  usable: boolean;                   // fields > 0 && identityField && unfillable = [] && fitsPurpose && sampleRowsLeft = 0
}
export interface ReadinessItem {
  key: ReadinessKey;
  state: 'done' | 'todo' | 'blocked' | 'failed';
  who: 'copilot' | 'builder' | 'owner' | 'clinician' | 'ally';   // who can close it (from the permission catalogue)
  action?: ActionId;                 // the action that closes it
  reason?: string;                   // plain words, for the pill and the Copilot alike
  lists?: ListReadiness[];           // on 'lists'
}
export interface Readiness {
  chatbotId: string;
  items: ReadinessItem[];
  leftToDo: number;                  // the one count: pill, checklist, Copilot
  canGoLive: boolean;                // = the go-live gate; assertCanGoLive reads this
  purposeFrom: 'saved_bot';          // one source for purpose (TR-18)
}
export function readinessOf(snapshot: ReadinessSnapshot): Readiness;   // pure
export interface ReadinessService { get(chatbotId: string): Promise<Readiness>; }
```

**Guard (FX20 D4):** a scripted setup with one unusable list, where all five readers agree.

### 7d. Usage query

- **Folder:** `ally-be/src/billing/usage/`. It wraps the SQL now in `WalletService.usageReport` (`wallet.service.ts:419`) and becomes the one source for the card's "This month", the limits, Credits, Usage, the bots list and the Copilot.
- **Scope rules from FX17 G1:** each spend row has a scope (`customer`, `try_it`, `building`, `rehearsal`, `bench`). Bot and conversation limits count `customer` + `try_it`. The account limit counts everything.

```ts
export type SpendScope = 'customer' | 'try_it' | 'building' | 'rehearsal' | 'bench';
export interface UsageRequest {
  viewerUserId: number;                    // amounts follow who may see them (no "Hidden" to the creator)
  payerAccountId?: string;
  chatbotId?: string;
  period: { from: string; to: string; tz: string };   // tz for "today" and "this month"
  scopes?: SpendScope[];                   // default: what the matching limit counts
  groupBy?: Array<'bot' | 'part' | 'day' | 'kind' | 'scope'>;
}
export interface UsageFigure {
  totalMicros: number; currency: 'USD';
  calls: number;
  ownKeyMicros: number;
  rows: Array<{ key: Record<string, string>; micros: number; calls: number }>;
  source: 'usage_events';                  // shown as "From usage records, 1–21 Dec"
  scopes: SpendScope[];
  complete: boolean;                       // false while TR-27 (embeddings unmetered) stands; said in the answer
}
export interface UsageQuery { usage(req: UsageRequest): Promise<UsageFigure>; }
```

**Guard (FX20 G3):** seeded spend, and all five readers show the same figure.

---

## 8. AF1 vs AF2: what goes where, and why

**AF1 (one PR, behind `MANAGER_ENABLED`, off):** the graph (load, classify, permission, plan of 1–3 steps, read, propose, approve, act with hooks, read back, light verify, fix ≤1, present, remember with only NOTES automatic); the gateway (context, propose, tools, the token, the reused call store); receipts and Done in code; undo and restore by id; the typed interview; the four shared pieces (or merged from FX20); the memory tables (one migration, a stop); about 20 tools (§5b). **Jobs:** J05, J06, J07, J08, J10, J22, J23, J26, J27, J45, J46, J47, J48 (check), J49, J50, J51, J52.

**Why these.** The brief's AF1 bars are 0 invented results, 0 wrong-field writes, language ≥98%, 0 actions beyond role, undo by id and an honest "what's left". Each bar is a property of the loop, not of any one tool. These 17 jobs prove every bar:
- they touch every loop node except the AF2 tiers;
- they cover each of the four levels (look, draft, money with `set_limit`, approval with `set_human_contact` and loosening the pack);
- they cover two receipt sources (registry events and knowledge operations);
- they cover the interview;
- they are the most-used jobs: J05 is 88 of 126 traced turns, and J06, J08 and J46 are the weekly edits.

They use services that already record change events with undo, so AF1 needs no service change for undo.

**AF2:**
- **creating bots** (J01–J04): they need the plan card, many steps and verify;
- **lists** (J12–J16): they need new list tools, list undo in the services, and a simulated booking that writes a row;
- **sessions and rules** (J18–J20, J24): new tools, and a service change for J19;
- **testing** (J25, J32–J34): AF2-V's own tools;
- **parts and models** (J28–J31): they need FX20 B (routing) and the designer fix;
- **going live and publish** (J36–J38, J40): publish only after the evidence card;
- **follow-ups and hand-over settings** (J21, J41).

**Why not in AF1.** Each needs the verify loop to be honest: a list is only Done when a simulated booking writes a row. Most also need a new service function or a service-side undo. Putting them in AF1 would make it two PRs and mix the core with service changes FX20 is also touching (FX20 D owns list abilities and readiness).

**What AF1 still says about AF2's jobs.** `get_readiness` names the problem ("The Bookings list has no phone field and the bot can't fill 'District'"), says AF1 can't fix it yet, and opens Lists. That is honest, and it already beats today's "fully set up".

**AF3:** J35, J43, J44. These are answers with numbers and charts, reports, and campaign drafts, across bots.

---

## 9. Memory: NOTES.md, BUILDER.md, ORG.md

| File | Scope | What goes in | Who writes | Who reads | Never |
|---|---|---|---|---|---|
| **NOTES.md** | per bot | The current plan and its done lines; the build contract (what the builder asked for: "one booking per person", "no 1 pm slot"); open issues the Copilot couldn't fix (with the reason); decisions with dates ("kept 13:00 slots, screen can't skip lunch") | The Copilot, automatically, on plan and present. The builder can edit or clear it | The Copilot at `load` (head only); builders with VIEW on the bot | End-user data; keys; anything from inside chats except counts |
| **BUILDER.md** | per builder (user) | Confirmed preferences only: language ("always Hindi"), level of detail, "ask before batching", working hours | The Copilot *proposes*, and a line is saved only when the builder confirms. The builder can edit or clear it | That builder's Copilot only | Other people's data; guesses about the builder; anything unconfirmed |
| **ORG.md** | per org (tenant) | Facts with a source and date: org name, phone, address, hours, registration numbers, languages served. Used to fill new bots | The Copilot proposes from a source (a page, a document, the builder's words); an owner or editor approves | The Copilot for all builders of the org | End-user data; facts without a source |

**Rules:**
- **Masking hook.** Before saving, every line passes the one masking function. Personal phone numbers, names of people who chatted and message text are refused. The org's own published contact details are allowed only with a source.
- **Size.** Small files: at most about 2 KB each at `load` (head and index). The rest is read on demand with a `read_memory` look tool (progressive disclosure, as `CONTEXT.md` says for bots).
- **Undo.** Every write is a revision. Undo works like any receipt.
- **The same ORG.md as the bots' context tree?** `CONTEXT.md` names `/org/ORG.md` as a layer of the bot context tree, but grep finds no ORG.md in ally-be on master. AF1's ORG.md should *be* that file, not a second one (decision 10c-7).

**Migration (a stop: show the dry run).** One table in ally-be:

```sql
copilot_memory_files (
  id uuid pk, scope varchar(8) check (scope in ('bot','builder','org')),
  chatbot_id uuid null, user_id int null, tenant_id uuid null,      -- exactly one set, by scope
  name varchar(32) not null,                                         -- 'NOTES.md' | 'BUILDER.md' | 'ORG.md'
  body text not null default '', version int not null default 1,
  updated_by_kind varchar(16) not null, updated_by_user int null, updated_at timestamptz not null default now(),
  unique (scope, chatbot_id, user_id, tenant_id, name)
)
copilot_memory_revisions (id uuid pk, file_id uuid fk, version int, body text, reason text, at timestamptz, by_kind varchar(16), by_user int null)
```

Checkpoints stay in ally-ai's own schema (`copilot_graph` in the checkpoint database). Business data stays in ally-be, as `CONTEXT.md` requires. Remember that `ally_agent_runtime` holds live checkpoints: never drop it in cleanup.

---

## 10. Decisions for Shehbaz

### 10a. Tool calling

**Results:** `docs/agents-v2/AF1-TOOL-CALLING-TEST.md` (21 Dec; raw data in `~/Desktop/ally/af1j/research/toolcall/`). The research folder has no `TOOL-CALLING-TEST.md`. This file is the same test.

**The test:**
- gpt-5.4-mini;
- 36 builder tools;
- 10 first-decision jobs in en, hi, mr and Hinglish: look, ask-back, undo by id, refuse a crisis edit, a 3-field list, a Marathi closer, a Marathi URL, Hindi languages, a Hinglish limit, publish;
- 3 runs each;
- total spend $0.04.

| | A: native tool calls, all 36 tools | B: one JSON action, top 5 tools by embedding search |
|---|---|---|
| Right tool or action | 29/30 (J2 Hindi: read instead of asking once) | 29/30 (J10: refused `publish`, taking "needs approval" as "not allowed") |
| Args right / language right / invalid | 21/21, 8/8, 0 | 20/20, 10/10, 0 (two half-Devanagari words, not scored) |
| Tokens in / out | 1,819 / 29 (mostly cached) | 742 / 52 (never cached: prefix under 1,024 tokens) |
| Cost per decision | $0.00046 warm, about $0.0015 cold | $0.00079 |
| Tool search | — | BM25 missed both Devanagari write jobs; embeddings found 7/7 |

**Its recommendation (I agree):**
- Adopt B's shape for AF1:
  - a multilingual embedding tool search (top 5–8) with the turn actions always offered;
  - one validated JSON action per pass, checked against the registry level before `interrupt()`;
  - a static prefix over 1,024 tokens so it caches;
  - a prompt rule that approval-level tools *raise* the approval.
- Keep native tool calling as a fallback adapter.
- Re-run on an 80-tool set of overlapping tools before AF2.
- **Why, since accuracy tied:**
  - B stays flat in cost as tools grow;
  - the `{action, tool, args, reason}` object is a ready-made plan step and checkpoint record;
  - "ask" is an action, not a tool;
  - it avoids provider dialects and parallel tool calls, which would break one card per change;
  - gpt-5.4-mini on Chat Completions refuses reasoning with tools.
- **Caveat:** it measured only the first decision of a turn, on an easy set.

**What the design needs from either method.** Nothing in §4 depends on the method:
- `classify` and the plan card are structured outputs in both;
- `act` takes `{tool, args}` in both;
- hooks and receipts sit in ally-be in both.

The choice changes only the inside of `plan` and `read`: how the model picks a tool. **Decision for Shehbaz:** B as the AF1 default, A as an adapter.

### 10b. Models: orchestrator, classifier, judge, simulator

**Prices in use** (per 1M tokens: input / cached / output, from ally-be's price migrations): gpt-5.4-mini 0.75 / 0.075 / 4.5 (the Copilot and the agent step today); gpt-5.4 2.5 / 0.25 / 15; gpt-6-luna 0.10 / 0.01 / 0.50 (crisis describe); gpt-5.6-luna 0.20 / 0.02 / 1.2; gpt-6.1-terra 1.0 / 0.05 / 5; claude-haiku-5.5 0.10 / 0.01 / 0.50; claude-sonnet-5.5 2.0 / 0.10 / 10; gemini-3.5-flash-lite 0.30 / 0.03 / 2.5; gemini-3.8-flash 0.825 / 0.0825 / 4.125.

ally-ai's `core/llm/dispatch.py` calls OpenAI, Anthropic and Gemini directly. The router (OpenRouter) is off. gpt-4o-mini retires on 14 Jan 2027 (FX20 H), so it is not proposed anywhere.

**Today's cost per builder turn (trace, 21 Dec):**
- Each Copilot model pass is about 18–24k input tokens (13–18k cached) and about 130 output, so about $0.006–0.007.
- Run B: 9 builder messages took 38 passes, so **about $0.024 per builder turn**.
- Run A's interview: 11 messages took 88 passes, so **about $0.059 per turn**.

**Proposed** (each is checked on AF1-E's yardstick before Stop 2):

| Role | Proposal | Why | Rough cost |
|---|---|---|---|
| **Orchestrator** (plan, read, fix) | **gpt-5.4-mini** to start. Score **gpt-6.1-terra** and **claude-sonnet-5.5** on the same set and switch only if one beats it by a clear margin on wrong-field and invented-result cases | Known on this stack, cheap with caching, and the floor is measured on it. The new core gives it far less to do (code classifies, code presents, fewer tools per run) | A slimmer pass (~12k in, 9k cached, 300 out) is about $0.0043. With 2–3 passes, **about $0.010–0.015 per builder turn**. Terra is about the same; Sonnet about $0.03 |
| **Classifier** (when code can't decide) | **gpt-6-luna** | Tiny prompt (~1.5k in, 30 out); already used direct for crisis describe. Check `retiresOn` (FX20 H) | about $0.0002 per call |
| **Present lead line** | none, or the classifier model | Code builds the claims. One optional framing line | ≈0 |
| **Judge** (AF2-V) | **gemini-3.8-flash**, direct. **claude-sonnet-5.5** as the calibration check | A different family from the bots' gpt-5.4-mini, so the judge doesn't favour its own outputs. Calibrated on the owner-labelled set (roadmap decision 5) | ~4k in, 200 out, so about $0.004 per conversation judged |
| **Simulator** (AF2-V personas) | **gpt-6-luna** for persona turns. Check Marathi, Kannada and Hinglish quality on 20 golden conversations, and move Indic personas to gemini-3.8-flash if they read wrong | Persona turns are short and many | about $0.0003 per persona turn. The bot's own replies cost far more ($0.006–0.009 per agent step, plus crisis checks) |

**Cost of a verify round (AF2):**
- **Light** (code only) costs $0.
- **Standard:** 6 conversations × 4 turns. That is about $0.20 in bot replies, plus about $0.03 to judge and $0.01 to simulate, so **about $0.25**. This is exactly the brief's stop line, so every standard round shows its price first.
- **Full:** with the crisis suite per language, about $0.40–0.60.

Who pays for test runs is roadmap decision 4.

### 10c. Other decisions the map raises

1. **The Marathi safety failure is FX20's, not AF1's.** This covers REF-1 step 13 and TR-2. FX20 cause A owns safety texts and the per-language crisis path. AF1 only publishes the picker interface it builds on. AF1's Copilot reports a failed language and never rewords a probe or drops the language.
2. **Who may accept the safety terms.** Proposal: the bot's OWNER role only. Never an editor, never the Copilot. Recorded with the person and the time.
3. **Who may give clinical sign-off** (T20-24). Proposal: a named clinician role on the org, never the person who wrote the session, and never the Copilot. Until that role exists, sign-off stays by hand with a confirmation step.
4. **Session library vs a single session** (J19, REF-1). Today an answer bot can't offer a written session (`lever-merges.ts:1174` keeps `session` and `sessionLibrary` apart). Should an answer bot carry a library of sessions it offers on request? If yes, that is a service change before AF2's tool. **Proposal: yes,** with the purpose staying "answer questions".
5. **Publish through the Copilot.** Proposal: not in AF1. In AF2, only after the evidence card, with its own approval, never batched.
6. **Auto-apply of small draft changes (L2).** Proposal: never in AF1 or AF2. Revisit after AF2-T with numbers.
7. **ORG.md.** Should the Copilot's ORG.md be the same as the bot context tree's `/org/ORG.md`? Proposal: yes, one file. It needs the bot side's owner to agree.
8. **Thread per bot or per person.** Today one Copilot session per bot is shared by its builders. Proposal: keep it in AF1, because the panel reads it, and move to one thread per person in AF3-M.
9. **Two change engines** (open question 5): `ConfigRegistryService` (the Copilot and the Edit form) and `ChangeService` (ally-ai `/builder/change`). Proposal: the new tools use `ConfigRegistryService` only. `ChangeService` is listed for retirement in AF2-T.
10. **One creation path.** Should the setup chat (ally-ai builder) and the Copilot interview merge into the new core (open question 7)? Proposal: yes, in AF2, when `create_bot` lands. AF1 leaves the setup chat untouched.
11. **A failing language at go-live** (J25). Proposal: it blocks go-live with a reason and a fix suggestion. It is never switched off silently. This is FX20's to build in the gate. AF1's readiness piece already models it as `failed`.
12. **Ready-made booking lists carry contact and language fields** (J13). Proposal: yes, in the shelf data (FX20 D or AF2-B).

---

## 11. Risks, and what's provisional

| Risk | Effect | Mitigation |
|---|---|---|
| `HARNESS-AF1.md` disagrees with this design | Rework of node names or order | §1c lists what to check. Slots (§4h) keep later pieces out of node code |
| No `interrupt()` anywhere in ally-ai yet (grep, 21 Dec) | A new pattern to get right: resume, timeouts, stale cards | Build `approve` first, with tests for resume, decline, a superseded card, a stale before-value and a restart between propose and approve |
| The panel may not re-read the thread after Confirm | The present line after an approval isn't seen | Check in the browser in AF1-C. Fall back to `change.summary` |
| Org-pinned fix touches a shared guard | Opening routes too wide | The permission catalogue is explicit per action. FX20 C's guard test runs three personas |
| FX20 builds a shared piece differently | Two of something | The interfaces are published first. Check FX20's notes before each piece |
| Latency: two services and gateway hops per turn | Slower first words than today | Code classify and code present; one context read at `load`; tokens stream from `present` |
| Receipt read-backs on knowledge (passage ids change on re-chunk) | False "not Done" | The diff is by operation id and passage text, not by passage id alone |
| A live bot's waiting edits and the working copy | A diff touches other edits (T16-1) | The J46 check: diff only the named field. `before_hash` is checked at act |
| The checkpoint database is shared with the bot runtime | Cleanup drops it (it happened on 11 Dec) | Own schema `copilot_graph`; documented in notes |
| Cost: AF2 verify rounds near $0.25 each | Budget stops | Priced tiers, price shown first, the light tier by default |
| The tool-calling test covered only first decisions on 36 tools | Accuracy may drop at about 80 overlapping tools | Re-run on the harder set before AF2. The design is method-agnostic (§10a) |

**Provisional parts:**
- everything named in §1c;
- the model choices (§10b) until AF1-E scores them;
- the closer lexicons (they need AF1-E's Hindi, Marathi and Hinglish cases);
- the exact `ActionId` list (written from the job map's routes in AF1-C);
- the `copilot_memory_files` table shape (a stop);
- the confirm-route resume path (§3b note).

---

## 12. Code spot-checked for this design (master `197a1bbfc8`)

| What | Where | What it shows |
|---|---|---|
| Stream route | `assistant-copilot.controller.ts:123` | `POST :id/copilot/messages/stream`, `@ChatbotCan(BUILD)`, Redis lock per bot, heartbeat |
| Confirm route | `assistant-copilot.controller.ts:177` | `POST :id/copilot/confirmations/:confirmationId` → `{change, headsUps}` via `MistakesService.aroundChange` |
| Panel's event handling | `ally-web/.../hooks/useAssistantCopilotStream.ts:117` | token, tool_call, tool_result, question, change, confirm, try_it, open_step, refusal, open_screen, heads_up, ai_cost, quotes, receipt, error, done |
| Event shapes | `ally-web/.../types/assistantCopilot.ts`, `types/agentChat.ts:24` | `AssistantCopilotChange{eventId, field, label, before, after, staged, summary}`, `AgentQuestionEvent{id, prompt, kind, options}`, `HeadsUp{what, why, fix}` |
| Turn receipt | `llm-agent/runtime/agent-turn-receipt.util.ts:153` | `{read, searched, changed, noted?, failed, warnings, unchangedBecause?}` |
| Change events | `assistant-copilot/entity/assistant-change-event.entity.ts` | id, area, origin, actor, field, label, before, after, state (live/waiting/discarded/applied), operationId, undoes, undoneBy, copilotMessageId, detail jsonb |
| Pending card | `assistant-copilot-tools.service.ts:162` | `PendingConfirmation{id, field, label, before, after, live, kind, action?, parts?}` |
| Tool levels | `assistant-copilot/config/tool-registry.ts:17` | `'look' \| 'change_draft' \| 'reaches_money' \| 'turn'` |
| Copilot session | `assistant-copilot-session.entity.ts` | `chatbotId` unique: one thread per bot |
| Checkpointer | `ally-ai/app/core/agent_runtime/checkpointer.py` | `AsyncPostgresSaver`, own database and schema, falls back to memory |
| Shared gateway | `ally-be/src/agent-gateway/agent-gateway.types.ts`, `-token.service.ts:8` | Claims `{kind:'agent_gateway_run', agent, runId, tools}`, TTL ≤15 min, "never a user" |
| Gateway client and idempotency | `ally-ai/app/core/strategy_agent/gateway.py` | `x-agent-call-id`, stored answers for repeats, `RetryPolicy` |
| Org-pinned 403 | `auth/guards/feature-toggle.guard.ts:193–211` | `assertOrgScopedRoute` refuses routes without caller or org scope |
| Prices | `database/migrations/1994900000000-…`, `1996010000001-…`, `1985400000000-…` | the table in §10b |
| Direct providers in ally-ai | `ally-ai/app/core/llm/dispatch.py:63–65` | gemini, anthropic, openai |
| `interrupt()` in ally-ai | grep of `app/core` | Not used anywhere yet |
| Trace costs | `~/Desktop/ally/trace-21dec/run-*/raw/calls.json` | Copilot pass ≈ $0.006–0.007; 38 passes / 9 messages (B), 88 / 11 (A) |
