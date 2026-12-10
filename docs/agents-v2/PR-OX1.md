# [OX1] (a) Exact answers, propose-first copilot, owner answers wait for Publish

## What this does

The backend half of OX1 (D9: two PRs; the screens are PR (b), stacked on this branch).

- **Exact answers.** Questions it answers word for word (timings, fees, address).
  - **Matching.** A message gets the saved answer only when it is certain: the same text as the question, or an approved wording. A borderline message goes to a small model check (P5). Any day, date, price, number or person that differs is never matched.
  - **Crisis.** Crisis questions are never stored as exact answers, and a crisis reply is never replaced by one.
  - **Language.** It answers in the visitor's language when that version is saved, otherwise in the English text unchanged.
  - **Moving owner answers.** Owner-confirmed checkup answers move into exact answers (migration with a dry run).
- **Propose-first copilot.**
  - **Grouped tools.** The copilot changes things through grouped tools, each over the config registry: profile, answer style, hours and contact, topics and rules, chat page, access, safety settings, knowledge, plus exact answers, status, lists, test questions and team. Every change is a card, and only the owner's Approve applies it.
  - **Confirm cards.** Safety, access, cost and team changes get the stronger confirm card. Loosening is the owner's only (D6).
  - **Pausing.** Pausing uses a light confirm. Resuming uses the stronger one. The copilot never does a first go-live.
- **Before and after.** After Approve, the change is tested on picked saved questions plus one written for it (P2), and each pair is compared (P3). Results are polled per card.
- **Guards in code** (not left to the model):
  - Pasted or quoted text is marked as information, not as the request.
  - An exact answer's numbers must come from what the person typed.
  - Asking to drop the blocked list or every access check is refused.
  - Crisis questions are refused as exact answers.
- **Questions it can't answer yet (backend).** `GET …/gaps` (Viewer and up; staff only with a live grant) and `POST …/gaps/answer|decline|dismiss` (Editor). Real questions from the last 30 days, grouped and masked, plus up to 10 predicted ones from failing checkups.
- **Helpline numbers (read only).** `GET …/crisis-numbers`: each number, its source and when it was last checked, from a new registry. A parity spec fails if it ever disagrees with the fixed crisis lines. The crisis lines themselves are untouched.
- **Used chips.** The test reply carries `used`, built only from what the run already records.
- **Exact-answer drafting (P4).** Other wordings and languages, drafted after save. Drafts that change a fact are dropped.
- **Evals.**
  - **Copilot.** 63 cases recorded from the real model and scored in CI, with a safety gate. The recorded run passed 61/63 (97%): all ran, 0 cards on refusal or injection cases, 0 missed refusals. The 2 remaining wrong changes are reported, and the run-to-run spread is in the Q5 notes.
  - **Exact-answer matching.** Swap cases with 0 wrong matches.

Never relaxed: nothing reaches the live assistant without Approve and Publish changes; crisis replies stay fixed text; viewers can't approve.

## Deploy

Run these in order.

1. **Before the migrations run in production, check what the move will create.** Run this against production (it opens a read-only connection) after `CreateChatbotExactAnswers1994970000000` exists, or on a copy of production:

   ```bash
   cd ally-be
   npm run exact-answers:dry-run              # each live good bot: how many exact answers, first 3 questions
   npm run exact-answers:dry-run -- --first 10
   npm run exact-answers:dry-run -- --all     # draft good bots too
   npm run exact-answers:dry-run -- --json    # the whole plan
   ```

   The report is the same plan `MoveOwnerAnswersToExactAnswers1994980000000` writes. If something looks wrong, hold the deploy. The migration only moves owner-confirmed checkup questions. Owner notes are not split and stay as they are.

2. **Migrations** (they run on boot):
   - `CopilotThreadPerPerson1994960000000`
   - `CreateChatbotExactAnswers1994970000000`
   - `MoveOwnerAnswersToExactAnswers1994980000000`

   They are additive, and each has a `down`.

3. **Prompts.** On boot, sync creates the four new prompts: `assistant_copilot_change_check`, `assistant_copilot_compare`, `assistant_copilot_exact_answer_draft` and `exact_answers_match`. `assistant_copilot_system` (P1) already exists, so its rewritten text must be pushed as a new version **after** this deploy, because it adds the `assistant_name` variable (code first):

   From the repo root:

   ```bash
   node scripts/prompts/prompts.mjs pull assistant_copilot_system --remote prod
   # replace .prompts/ally-be/assistant_copilot_system.txt with ally-be/src/prompts/assistant_copilot/system.txt
   node scripts/prompts/prompts.mjs push assistant_copilot_system --remote prod --note "OX1 P1 (approved at Stop 3)"
   ```

   Then open it in the Skills Store, use **Compare with live**, and **Publish**.

4. **Check the helpline sources.** The 112 and Tele-MANAS (14416) sources and their last-checked dates in `chatbot/crisis-numbers/crisis-numbers.registry.ts` were entered while building. Someone at Ally confirms them before this ships.

## How to test

- `npm test -- --forceExit --detectOpenHandles` (ally-be); the copilot evals: `npx jest src/assistant-copilot/evals`.
- Re-record the copilot evals against a running stack: `scripts/ox1-copilot-evals.mjs` (usage at its top).

Manual: proposal f899d98c-7a88-4719-ac08-26b28eaff19c

🤖 Generated with [Claude Code](https://claude.com/claude-code)

---

# [OX1] (b) The workspace: setup list, copilot or edit by hand, exact answers, gaps

## What this does

The screens half of OX1, stacked on PR (a).

- **The workspace (Edit).** A setup list on the left (Profile, Exact answers, Knowledge, Skills, Safety, Channels, Settings; a dot where a go-live step isn't done, a lock on Safety; folds to icons). The centre switches between **Copilot** (default) and **Edit by hand**; the copilot stays loaded while you edit. The test column on the right. Below 1360 px the list is a Setup menu; below 720 px, bottom tabs Setup · Copilot · Test.
- **The checklist** is a small "{n} left to do" pill in the header that opens on click (approved 8 Dec), and the copilot is wider with larger text.
- **Exact answers**: list, add, edit, switch on or off, delete with a confirm; drafts of other wordings and Hindi/Hinglish after save. Viewers see it read only.
- **Questions it can't answer yet**: add the answer, decline politely, dismiss with Undo, or ask the copilot.
- **Change cards** show before and after once approved (K7–K11, K16).
- **Try it**: "Why this answer?" chips (staff only, never in the visitors' chat) and "Improve this answer".
- **Safety & privacy**: "Helpline numbers it can give", with source and last-checked date.

Never relaxed: nothing changes the live assistant without Approve and Publish changes; viewers can't approve; crisis replies stay fixed text.

## For review

New wording added while building is listed in `TEXTS-OX1.md` §11b and marked `// COPY: needs approval` in code.

## Not in this PR

Skills cards (N8, H8) and section counts (N10); "Mark as changed" and "Mark as checked" for helpline numbers (crisis code, SP2). See `CHUNK-OX1-NOTES.md`.

Manual: proposal f899d98c-7a88-4719-ac08-26b28eaff19c

🤖 Generated with [Claude Code](https://claude.com/claude-code)
