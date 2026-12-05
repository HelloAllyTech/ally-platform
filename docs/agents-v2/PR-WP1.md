# WP1 — Team wellbeing pulse, as a template

Brief `chunk-wp1.md`; texts for approval `WP1-TEMPLATE-TEXTS.md`; pilot runbook `WELLBEING-PULSE-PILOT.md`; notes `CHUNK-WP1-NOTES.md`.

## What it does

The template-only step of the PRD "WhatsApp Wellbeing Pulse for Frontline Teams": the part a pilot can run today, with no new platform work.

- **Team wellbeing pulse**, a use-case template in For organisations, after the sign-in page's six (not on the sign-in page). Mental-health pack; memory and hand-over off, so no one on the team builds up a record of one person's answers; **Support contacts** (new, read only, no made-up entries) and Callback requests (details, with H1's "yes"); four setup questions (the staff support number for crisis replies, who else staff can turn to, their work, languages); 8 starter checkup questions, including the crisis question as a hard fail and declines for a sleeping tablet and a named supervisor.
- **Team wellbeing pulse** in Start from an example (library template): the same base plus four documents (Self-help tips, How check-ins work, Privacy: who sees your answers, Getting help), a greeting that says it isn't a counsellor, seven Never rules, English and Hindi. No country's numbers in the documents (R6): the platform's crisis reply gives 112 and Tele-MANAS 14416.
- A chip under onboarding's **Your own team**.
- **The pilot runbook:** Ally owns each assistant (every team role can read conversations), four WhatsApp templates to submit, the roster import with tags and consent, an eight-question rotation as scheduled campaigns, how call requests and crisis flags are handled, and which PRD metrics can be measured yet.

## Not in this PR (Step 2)

Saving check-in answers by a tap (H1's "yes" guards every list write), repeating campaigns that rotate questions, anonymous reports per list with a minimum group of 5, a named escalation contact with a backup, pause for N weeks, WHO-5 scoring.

## Tests

- ally-be: templates and library specs 209/209; `src/bot-draft`, `src/chatbot/lists`, `src/chatbot/agent-tools`, `src/assistant-copilot` 1,032 passed (Postgres suites skipped, no database); typecheck and eslint clean.
- ally-web: Onboarding, Templates and TemplatesAdmin vitest 586 + 78 passed, including the new chip test.
- docs-path-lint and concepts-lint ok.
- **Not run:** the Postgres specs, the starter checkup and crisis set on real models, Playwright.

## Before merging

- Approve `WP1-TEMPLATE-TEXTS.md` (and the runbook's WhatsApp wording); a clinical reviewer signs off the Self-help tips.
- File a Product Manual proposal for the new template card: the product-manual MCP wasn't connected in this session, so the `Manual:` line below is a placeholder and the manual check stays red until it's replaced.
