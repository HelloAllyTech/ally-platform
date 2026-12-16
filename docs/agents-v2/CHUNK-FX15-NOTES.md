# Chunk FX15 notes: fixes from the 15 Dec tests

Brief: `chunk-fx15.md` (findings N1–N12, B-C1–B-C16, D-1–D-18, families F1–F8). Every finding has a row in `FIXES-15DEC.md`: cause, log evidence, fix, files, commit, how tested. Commits are `[FX15] <ids>: <what was wrong>`, one per cause.

Two PRs:

- **PR 1, #651 (merged 16 Dec):** F1, F3, F4, F5, F2, F6 first part.
- **PR 2, `fix/agents-v2-fx15-part2`:** F6 second part, F7, F8.

## Code map (PR 2)

| Area | Where | What changed |
|---|---|---|
| Lists and templates | `ally-be/src/chatbot/lists/list-records.service.ts`, `template.service.ts` | D-12: untouched template examples are replaced, not counted as "already taken" |
| Copilot tools | `assistant-copilot-tools.service.ts` | A change to the value already held is a no-op, with no card |
| Interview | `util/interview-state.util.ts` | D-10: a template question is never asked twice |
| Before/after | `assistant-copilot-before-after.service.ts`, `chatbot.service.ts` | D-8: test runs go without the AI notice (`withoutNotice`) |
| Heads-ups | `assistant-copilot/mistakes/mistakes.ts` | B-C12: the minors safety rules are expected only when the audience includes minors (Shehbaz chose option A) |
| Undo | `ally-be/src/assistant-copilot/service/config-registry.service.ts` | N12: Undo of a waiting change steps back one edit (`stepBack`), not a discard of all of them |
| Copilot turn | `service/assistant-copilot-orchestrator.service.ts` | D-14: a turn always settles its row; a page closed mid-turn gives one plain line, not endless "Thinking". In the interview, a turn that ends without asking is sent back with the plan's NEXT topic (`interview_no_next`) |
| Builder layout | `assistant-workspace/workspace.css`, `AssistantHome.tsx`, `BuildShell.tsx` | Two columns. Preview (40%, at least 420px) beside the Copilot; "Show settings" puts Settings in the Copilot's place, "Back to Copilot" brings it back. Container query for session steps (N11) |
| Type scale | `workspace.css` (end), `plan.css` | 15px to read, 13px for labels and notes, in both views |
| One box | `agent-chat/QuestionCard.tsx` (`answerOutside`), `ChatMessage.tsx`, `AssistantCopilotPanel.tsx` | D-15: the bottom box answers the open question ("Your answer to: …") |
| Thread | `AssistantCopilotPanel.tsx` | Item 5: the thread goes to the newest on load and on send, and follows a reply only if you're near the end |
| Turn order | `AssistantCopilotPanel.tsx` | D-11: what a turn saved comes before its next question |
| Tables | `markdown.css`, `agentChat.css` | D-4/D-7: tables use the full width, cells at least 8rem |
| Template sheet | `TemplatePreview.tsx`, `plan.css` | D-17: actions at the top, sticky |
| Checklist pill | `AssistantHome/ui/ChecklistRail.tsx`, `checklist.css` | D-18: "Next: …" and the next item marked |
| Interview state | `util/interview-state.util.ts`, `config/interview.config.ts` | "Current value:" in History's words (no raw codes); the question limit covers every topic plus two clarifications; the finished line ends "All done — try it now." when nothing was put off |
| Model-side refusals | `util/assistant-copilot-turn.util.ts`, `llm-agent/runtime/validated-turn.runner.ts` (`isModelMistake`) | A refusal meant for the model never reaches the owner's receipt |
| Decline lever | `config/lever-merges.ts` | Its error says what each mode does and how to send the owner's own line |
| Waiting cards | `repository/assistant-copilot.repository.ts` (`keepConfirmation`, `dropConfirmation`), `test/session-writes.fixture.ts` | One card added or removed per statement: a card made while another is confirmed is no longer lost |
| Answers to cards | `AssistantCopilotPanel.tsx`, orchestrator | A typed "Skip for now" is the card's skip; no "Let's carry on." while a question waits; choosing a card's option marks its topic answered |

## Decisions

- **B-C12:** option A, approved by Shehbaz on 16 Dec. The child-safety lines are expected only when `audienceAge` is `includes_minors`; the word list that read "children" in a workshop's topic is gone.
- **Texts:** every FX15 text was approved by Shehbaz on 16 Dec (marked in the code).
- **F8 layout plan:** posted with the before screenshots before building. Settings replaces the Copilot column rather than opening as a drawer: one control ("Show settings" / "Back to Copilot"), and both columns stay readable at 1024.
- **The type scale is scoped to the builder.** The admin app sets sizes in px with no tokens (149 declarations of 14px alone), so a few secondary lines are still 14px (the exact-answers lead, the audience choices, the help button). A size token set for the whole app is a separate job.
- **An interrupted turn is saved as an error line** (code `interrupted`), not as the shared "Stopped." The panel already shows stored errors, so no web change was needed, and the line says what to do.

## How to test

- **ally-be:** `npx jest src/assistant-copilot src/llm-agent src/chatbot/safety src/chatbot/risk-ladder src/user-lists` (`TZ=UTC`).
- **ally-web:** `npx vitest run apps/ally-admin-dashboard/src/components apps/ally-admin-dashboard/src/pages/AssistantHome apps/ally-admin-dashboard/src/pages/Onboarding`.
- **By hand:** Good bots → Create new bot → Donors and volunteers → Use this template → Customise it. Then answer from `MANUAL-TEST-15DEC-DONORS.md` D1 and check:
  - one box answers each question;
  - the thread stays at the newest;
  - "Show settings" swaps the right column;
  - reloading mid-reply gives the plain line, not "Thinking".
- **Playwright donors run** (template → Use this template → Customise it → every question answered → "All done"), last runs on 16 Dec with every fix in:
  - 1440: "All done" in 1.9 min, 17 steps, no flags.
  - 1024: "All done" in 2.7 min, 22 steps. Flags: the newest message below the fold while confirming a row of first-draft cards higher up (the thread follows only a reader at the end, by design); one reply that offered the next step in words.
  - 390: "All done" in 2.7 min, 23 steps; the same two kinds of flag.
  - Earlier runs found the causes fixed in this PR (each in `FIXES-15DEC.md`). Each run is the model's own conversation, so runs differ; the flags above are from the last run at each width.
  - Screenshots and transcripts are outside the repo (they show test accounts); paths in the PR description.

## Not reproduced, or not changed

- **D-2** (Instructions doubled): not reproduced in 2 donors runs.
- **N5, N8:** not reproduced in English or Hinglish.
- **N12 first reply** (45–60 s): 2.3–2.7 s on my stack, most likely a cold start.
- **D-13** (thread slow after a reload): 0.2 s in a production build; 3.5–4 s only in Vite's dev server.
- **A5** (`stop` ends rather than pauses): by design; for Shehbaz to confirm.
- **B-C15** ("knowledge in one short sentence"): the Skills Store interview prompt says so. Changing it is a prompt change, which needs before/after eval numbers; proposed, not changed.
- **B-C11:** the prompt defaults changed in PR 1 need publishing in the production Skills Store.

## Open questions and things seen outside FX15

- **Course Copilot** has the same cause as D-14 in its own orchestrator: a page closed mid-turn leaves its row streaming until the next turn's sweep. Not changed here (not the builder).
- `HandbookUpdate.test.tsx` (master) passes only in UTC: 11 failures on a laptop in India time. CI is green because it runs in UTC.
- `template-install.pg.spec.ts` has 2 failures on the test DB, with and without these changes.
- `scripts/check-color-literals.mjs` fails on master's helpline `LearnerTable` renderers, not on files changed here.
- The runner's fallback warning, "The copilot didn't end the turn with a reply, so its working notes are shown instead.", still reaches the owner when the model fails twice to end a turn (seen once in the later donors runs). It is existing text in `llm-agent/runtime/validated-turn.runner.ts`, shared with every agent; rewording it for owners is a text change for Shehbaz to approve.
- After confirming a row of cards higher up the thread, the next question can be below the fold (the thread follows only a reader at the end, item 5). Scrolling to a new question even then is a design call for Shehbaz.
- No 1024 "before" screenshot: the before set was taken at 1440 and 390 before the layout change.
- "The copilot didn’t ask the next question: {label}." (receipt warning, `interview_no_next`): approved by Shehbaz on 16 Dec.
