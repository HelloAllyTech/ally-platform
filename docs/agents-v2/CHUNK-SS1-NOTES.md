# Chunk SS1 notes: guided single sessions, and a copilot that knows the whole builder

> Built and live. Brief: [`chunk-ss1.md`](chunk-ss1.md) (updated to say what was built where it differs). The four switches are kill switches, on unless set to `false`, so the session templates reach real users. An existing assistant still changes only when its owner chooses: the Session purpose, an always-read document, or the Upgrade.

## What it does

- **A fifth purpose, Session.** A session assistant takes a person through a short script the owner wrote: say, ask, rating (1 to 5), plan and safety steps. Code sends each step exactly as written and in order; the model only acknowledges what the person said, answers a side question, and reads their answer (the move, a rating, plan fields). People can type stop or skip, and tap Start again at the end.
- **Always-read documents.** Up to 3 of an assistant's own documents are read in full on every answer, cited like key facts.
- **Buttons.** Ask steps can carry choices and ratings get 1 to 5 buttons, on the chat page and WhatsApp (BT1's reply parts).
- **Plan safety.** A plan that could harm (skipping meals, cutting sleep, alcohol or drugs, weight targets, changing medicine, self-harm) is asked again kindly, in code.
- **Under-18.** A session for people who may be under 18 never takes contact details, and at go-live an owner confirms the consent arrangements are in place.
- **Whole-session checkups.** Template cases run in order in one thread, and a case can name the step the session must reach.
- **Crisis.** For Mental health pack session assistants: the crisis check also reads the message with the question it answers, a flagged chat stops its session for good, and the crisis reply acknowledges, lists helplines and asks how likely the person is to contact one.
- **Anonymous results.** Counts per assistant, session, day and metric, on the Scorecard once 10 or more sessions have run.
- **One check-in (off in every template; an owner turns it on per assistant).** At the end, a person can ask for one WhatsApp check-in a week later.
- **Session editor.** In the workspace form: add, reorder and edit steps, live checks from the server, a preview, and an owner's "Mark as reviewed". Going live unreviewed warns but is allowed.
- **Templates v3 and Loneliness.** The single-session templates as guided sessions, plus a Loneliness session, in their own "Self-help sessions" group in setup. Assistants on version 1 get a one-click **Upgrade** on the Overview.
- **The copilot knows the builder.** A code-owned capability guide covers every field, form, tool, purpose, template, go-live step and switch, with only what is on here. The copilot gets an index in its system block, `explain_builder` for detail, and each field's guide line in `read_config`. A test fails when a field, purpose or tool has no entry.

## Switches and isolation

The four switches shipped off and are now live: each is a kill switch in `SWITCHES` (`ally-be/src/chatbot/safety/switches.ts`), on unless the environment sets it to `false`, `0` or `off`. Setting `ASSISTANT_SESSIONS_ENABLED=false` puts everything back as it was before this chunk, with no deploy of code.

| Switch (all on) | Covers |
|---|---|
| `ASSISTANT_SESSIONS_ENABLED` | Session purpose, always-read, scripts, buttons, plan safety, under-18, editor, sign-off, consent step, review warning, templates v3, upgrade, Self-help sessions group, the copilot's session tools and guide topics |
| `ASSISTANT_SESSION_CRISIS_ENABLED` | S8, Mental health pack session assistants only |
| `ASSISTANT_SESSION_RESULTS_ENABLED` | S9 counts and the disclosure line |
| `ASSISTANT_SESSION_CHECKIN_ENABLED` | S10 check-in (each assistant also opts in) |

What stays the same for an assistant whose owner opts into nothing: its purpose, documents, prompt and go-live checklist. Tests pin each "off" path, with the switch set to `false`: the ally-ai request and prompt are byte-for-byte unchanged without `session` and `pinned_passages`; the template catalogue serves version 1 and has no `sessions` group; the staff template admin lists only organisations and businesses; setup's groups are unchanged; the upgrade answers `sessions_off` (404 on the session routes); the go-live checklist has no new item or `warnings` key for any other assistant; settings saves keep `session`, `alwaysRead` and `sessionConsent` as stored.

## Code map

| Where | What |
|---|---|
| `ally-be/src/chatbot/safety/switches.ts` | The four kill switches, `switchFromEnv`, `sessionsEnabled()` |
| `ally-be/src/chatbot/sessions/` | `session-script.ts` (shape, checks, `scriptWithSignOff`), `session-progress.ts` (state per conversation, moves, events), `session.service.ts` (runs a turn, stores `metadata.session`), `session-plan-safety.ts`, `session-minors.ts` (contact tools dropped; `sessionConsentOf`), `always-read.ts`, `session-checkup.ts` (`session_step`), `session-results.service.ts` (counts, Scorecard), `session-texts.ts`, `session-settings.ts`, `session-crisis-cases.json` (S8 test set) |
| `ally-be/src/chatbot/engine/` | Sends `session` and `pinned_passages` only when there are some; session crisis handling |
| `ally-be/src/chatbot/safety/go-live-gate.ts` | `session_consent` item, `warnings` (`session_review`) |
| `ally-be/src/chatbot/templates/session-templates.ts`, `templates.ts` | v3 session templates, Loneliness, the `sessions` group |
| `ally-be/src/bot-draft/templates/` | Install and library apply for v3, `starterCaseFields` shared with the upgrade, `library-session-templates.ts` |
| `ally-be/src/assistant-copilot/config/capability-guide.ts` | The builder guide, topics, tool guide, features on |
| `ally-be/src/assistant-copilot/config/config-fields.ts` | `session` and `alwaysRead` in the registry (`needs: 'sessions'`) |
| `ally-be/src/assistant-copilot/session/session-script.controller.ts` | `POST :id/session/check`, `:id/session/sign-off`, `:id/session/consent` |
| `ally-be/src/assistant-copilot/upgrade/` | `template-upgrade.ts` (pure plan), service (`view`, `apply`), controller (`GET`/`POST :id/template-upgrade`) |
| `ally-be/src/whatsapp/outbound/uses/session-check-in.service.ts` | S10, consent purpose `check_in` |
| `ally-be/src/bot-draft/scorecard/` | `GET :id/scorecard/sessions` |
| `ally-be/src/database/migrations/1994700000000-AddSessionPurposeAndResults.ts` | Purpose `session`, outbound purpose `check_in`, `chatbot_session_results` |
| `ally-ai/app/core/agent_runtime/session.py` | The session step: section, move, step text in the person's language, result |
| `ally-ai/app/prompts/agent/purpose_session.txt`, `session_step.txt` | Default prompts, with contracts in `contracts.py`. Part of the existing agent step's call, so no new AI task registry row |
| `ally-web/.../components/assistant-workspace/session/` | `SessionEditor`, `AlwaysReadPicker`, `sessionScript.ts`, copy |
| `ally-web/.../pages/AssistantHome/sections/` | `TemplateUpgrade.tsx`, `SessionResults.tsx`, `Settings.tsx` (consent confirm) |
| `ally-web/.../pages/Onboarding/create/GoLive.tsx` | `SessionConsentConfirm`, warnings beside the checklist |
| `ally-web/.../pages/Onboarding/flow/` | `SESSIONS_GROUP`, group-aware icons and saved group |

## Decisions

1. **Code delivers every step.** The model never writes a step's text (except a translation of it, which passes the pack's reply checks), so a step can't be skipped, merged, invented or reordered.
2. **Plan safety lives in ally-be**, after ally-ai returns the plan fields, so the check and its fixed reply are the same on every channel.
3. **S8 is scoped to Mental health pack session assistants.** Other Mental health pack assistants keep today's crisis check and reply. Widening it is the owner's decision once the test set has run (see open questions).
4. **Version 2 was folded into version 3.** Version 2's parts (Session purpose, always read, threaded checkups, review wording) ship with the script in one version, so owners upgrade once.
5. **The upgrade writes each part through the config registry**, so each part gets its own History line and Undo, and on a live assistant waits for Apply. It never removes a document: a version 1 step-guide document stays, with a note. Dropped starter cases are paused, never deleted.
6. **The server owns the sign-off.** A client can't send one; any change to the script's steps or texts clears it; Undo and Restore keep it as recorded. The copilot can't sign off.
7. **The consent confirm is a blocking go-live item**, only for a session whose audience may include people under 18, owners only, stored in `settings.sessionConsent`, recorded in History as an activity (listed, not undone), and kept by every settings save, like `careTeam`.
8. **The review warning never blocks.** It is a separate `warnings` list on the checklist, present only when there is one, so other assistants' checklists are unchanged and `ok`/`missing` mean what they did.
9. **Results are counts only**, with no conversation, contact or message id, shown for 10 or more sessions.
10. **Live by default.** The product owner turned all four switches on so the session templates reach real users. The templates are starting points: owners of assistants built from them do the clinical testing and validation of their own assistants, so the S8 test set was not run before going live (it stays in the repo for owners and staff to run).
11. **Staff template admin edits what owners are served.** With sessions on, its list and editor start from the session versions and include Loneliness, so a staff edit can't put a session template back to version 1.

## How to test

```bash
cd ally-be
npx jest src/chatbot/sessions src/assistant-copilot src/chatbot/safety/test/go-live-gate.spec.ts
npm test -- --forceExit --detectOpenHandles
npx tsc --noEmit -p tsconfig.json && npm run lint

cd ../ally-ai
poetry run pytest tests/ -q && poetry run flake8

cd ../ally-web
npx vitest run --config apps/ally-admin-dashboard/vite.config.ts apps/ally-admin-dashboard/src/pages/Onboarding apps/ally-admin-dashboard/src/pages/AssistantHome apps/ally-admin-dashboard/src/components/assistant-workspace
npx tsc --noEmit -p apps/ally-admin-dashboard/tsconfig.app.json
```

By hand (the switches are on by default; the copilot needs `ASSISTANT_COPILOT_ENABLED`):

1. Setup shows **Self-help sessions**. Pick Loneliness, finish setup, and chat on the page: each step arrives as written, buttons on ask and rating steps, and the safety step ends it.
2. In the workspace, edit a step: problems appear by step as you type; save; as an owner, **Mark as reviewed**; edit again and the review clears.
3. Before going live: unreviewed shows a warning, and "Ready to turn on" still shows. Set "may be under 18": the consent step appears and blocks; **I confirm** clears it (also in Settings).
4. On an assistant set up from a version 1 single-session template, the Overview shows **Upgrade**. Apply it: History has a line per part, and Undo works per part.
5. Ask the copilot "what can I change?" or "how do sessions work?": it answers from the guide and offers only what is switched on.

S8 test set, for an owner or staff who want to measure the session crisis check (not run before going live; it calls the live crisis prompt):

```bash
cd ally-ai
API__X_API_KEY=… poetry run python scripts/crisis_levels_eval.py \
  --cases ../ally-be/src/chatbot/sessions/session-crisis-cases.json --live-prompt --repeat 3
```

## Open questions

1. **Copy shipped as written.** The new strings are still marked `COPY: needs approval` in code, so a later copy pass can find them: the session editor, the upgrade card, the go-live consent step and review warning, the session texts people see, and the template texts.
2. **The Context Library couldn't be searched** in this environment (no key), so no `[FP-…]` codes are cited. Labels, empty states and limits followed the existing screens and the brief.
3. **Widening S8** to every Mental health pack assistant is the owner's call; today it covers session assistants only.
4. **The S8 test set wasn't run before going live** (the product owner's decision; owners validate their own assistants). The command is above.
5. **Results and check-ins are live.** Results keep counts only. A check-in sends only for an assistant whose owner turned it on with a WhatsApp template Meta has approved; the send engine refuses anything else.
6. **Not in this chunk:** Hindi session guides, Indian peer stories, and a clinical review step (owners review the templates before sharing).
