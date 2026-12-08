# [OX1] (a) Exact answers, propose-first copilot, owner answers wait for Publish

> Draft: written while PR (a) is being built. The summary, tests and Manual line are filled in before `gh pr create`.

## What this does

_To be completed at the end of PR (a)._

## Deploy

Run these in order.

1. **Before the migrations run in production, check what the move will create.** Run this against production (it opens a read-only connection) after `CreateChatbotExactAnswers1994670000000` exists, or on a copy of production:

   ```bash
   cd ally-be
   npm run exact-answers:dry-run              # each live good bot: how many exact answers, first 3 questions
   npm run exact-answers:dry-run -- --first 10
   npm run exact-answers:dry-run -- --all     # draft good bots too
   npm run exact-answers:dry-run -- --json    # the whole plan
   ```

   The report is the same plan `MoveOwnerAnswersToExactAnswers1994680000000` writes. If something looks wrong, hold the deploy. The migration only moves owner-confirmed checkup questions. Owner notes are not split and stay as they are.

2. **Migrations** (they run on boot):
   - `CopilotThreadPerPerson1994660000000`
   - `CreateChatbotExactAnswers1994670000000`
   - `MoveOwnerAnswersToExactAnswers1994680000000`

   They are additive, and each has a `down`.

3. **Prompts.** On boot, sync creates the four new prompts: `assistant_copilot_change_check`, `assistant_copilot_compare`, `assistant_copilot_exact_answer_draft` and `exact_answers_match`. `assistant_copilot_system` (P1) already exists, so its rewritten text must be pushed as a new version **after** this deploy, because it adds the `assistant_name` variable (code first):

   From the repo root:

   ```bash
   node scripts/prompts/prompts.mjs pull assistant_copilot_system --remote prod
   # replace .prompts/ally-be/assistant_copilot_system.txt with ally-be/src/prompts/assistant_copilot/system.txt
   node scripts/prompts/prompts.mjs push assistant_copilot_system --remote prod --note "OX1 P1 (approved at Stop 3)"
   ```

   Then open it in the Skills Store, use **Compare with live**, and **Publish**.
