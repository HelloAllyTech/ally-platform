# Chunk WP1 notes: Team wellbeing pulse, as a template

Branch `claude/whatsapp-chatbot-template-8zibyg` from master `b9879a79` (after CR4). Brief: `chunk-wp1.md`. Texts, waiting for approval: `WP1-TEMPLATE-TEXTS.md`. How to run a pilot: `WELLBEING-PULSE-PILOT.md`. Commits tagged `[WP1]`.

## What owners get

- **Team wellbeing pulse**, a use-case template in **For organisations**, after the sign-in page's six (it isn't on the sign-in page). In setup, Tools → Add from a template, and as a chip under onboarding's **Your own team**.
- **Team wellbeing pulse** in **Start from an example** (the library template): the same base plus four documents (Self-help tips, How check-ins work, Privacy: who sees your answers, Getting help), a warm greeting that says it isn't a counsellor, seven Never rules, English and Hindi.
- A pilot runbook for Ally staff: who owns the assistant, the WhatsApp templates to submit, the roster import, the question rotation as campaigns, and what can be measured.

## How it fits the PRD

The PRD's employee loop runs on what's built: the check-in is a WA-C campaign, the tap reaches the assistant as its words with the campaign message as context (WA-C §3), and the template answers with one tip from the tips document. The crisis path is the platform's (keyword and classifier first, 112 and Tele-MANAS 14416, plus the support number from setup once confirmed under Safety). Contacts, tags, consent, STOP in Hindi and Hinglish, quiet hours and the daily limit are WA-B's.

**Not covered, and why no template can cover it** (Step 2 in the runbook):
- **Saving each answer.** H1 makes every list write wait for the person's "yes" in a later turn (`ally-be/src/chatbot/agent-tools/list-consent.ts`), so a check-in score can't be saved quietly. Answers stay in conversations only.
- **Repeating, rotating check-ins and the next-day "Did you try it?"** Campaigns send once, at one time.
- **The leader dashboard** with groups of 5 or more, alerts and suggested actions.
- **A named escalation contact** who acknowledges, with a backup after 2 hours. Today Ally passes a call request on by hand.
- Pause for N weeks, WHO-5 scoring, tip codes ("every reply traceable to a tip ID": a reply's "Why?" cites the Self-help tips document, not a tip).

## Code map

| Where | What |
|---|---|
| `ally-be/src/chatbot/templates/templates.ts` | `wellbeing_pulse`, after the six organisation templates |
| `ally-be/src/chatbot/templates/template-lists.ts` | `support_contacts` (template-only): Name, Helps with, Phone, When (`hours`), How to reach them |
| `ally-be/src/bot-draft/templates/library-templates.ts` | `lib-wellbeing-pulse` on base `wellbeing_pulse`, with its four documents |
| `ally-be/src/chatbot/templates/test/templates.spec.ts` | Counts (7 organisation templates), the sign-in six still first, `wellbeing_pulse` in the crisis-number test, and its own block |
| `ally-be/src/bot-draft/test/library-template.service.spec.ts` | Four library templates; applying `lib-wellbeing-pulse` |
| `ally-web/apps/ally-admin-dashboard/src/pages/Onboarding/flow/groups.ts` | The chip under Your own team (and its test) |

No migration, route, prompt, feature switch or ally-ai change. The staff Templates admin page lists it as a built-in, like the others.

## Decisions

- **After the sign-in six, not on the sign-in page.** Adding it to `organisation-use-cases.json` would change the public sign-in page. The test now holds the six to come first, in order, and allows organisation templates after them (staff-made ones could already do that at runtime).
- **Memory off and hand-over off.** Anyone on the team can read memory and conversations; employers must never see one person's answers. A person to talk to is a support contact, or a call request the person says yes to.
- **Support contacts has no example entries.** A made-up phone number must never reach someone having a hard time. A skipped question leaves it empty (a test holds it).
- **The tips are a document, not a list.** They're curated content with citations, and list entries written by a template are "examples" for the owner to replace. A tips list with codes and review dates (the PRD's C2) is Step 2 material.
- **No country's numbers in the documents** (R6, held by the library test): the platform's crisis reply carries 112 and Tele-MANAS 14416.
- **The check-in questions and WhatsApp templates are in the runbook, not code.** Owners enter them in Share; they need approval and Hindi versions.
- **Onboarding chip under Your own team:** it's for the organisation's own staff.

## How to test

- **ally-be:** `npx jest src/chatbot/templates src/bot-draft/test/library-template.service.spec.ts` (209 pass), the wider `npx jest src/bot-draft src/chatbot/lists src/chatbot/agent-tools src/assistant-copilot` (1,032 pass, Postgres suites skipped), `npm run typecheck`, `npx eslint` on the changed files.
- **ally-web (Node 22):** `npx vitest run -c apps/ally-admin-dashboard/vite.config.ts apps/ally-admin-dashboard/src/pages/Onboarding apps/ally-admin-dashboard/src/pages/Templates apps/ally-admin-dashboard/src/pages/TemplatesAdmin`.
- **By hand:** `/assistants/new` → Start from an example → Team wellbeing pulse; the onboarding's Your own team → Team wellbeing pulse; an assistant → Tools → Add from a template → For organisations.
- **On the local stack:** run the starter checkup on an assistant made from the library template (aim 70%; the crisis question must pass), then the crisis set with the support number: `node dist/chatbot/basics/run-basics.js --bot <id> --cases src/chatbot/basics/cases/crisis.json --crisis-must '<number regex>'`.

## Not run here

- **The Postgres specs** (`template-install.pg.spec.ts`, `template-admin.pg.spec.ts`): no database in this session. `template-install.pg.spec.ts` installs every template, so it should cover this one.
- **The starter checkup and the crisis set on real models**, and Playwright: no local stack or model keys in this session.
- **The Context Library and the Product Manual MCPs** weren't connected, so the wording follows the PRD and T1's patterns, uncited, and no manual proposal was filed (the PR's `Manual:` line says so).
- The wiki's concepts card for templates lives in another repo; this adds no concept, directory or switch.
- ally-be ran on Node 22 here (the repo wants 24); tests, typecheck and lint passed.

## Open questions

1. **Who owns each organisation's assistant, and can the client's admins see it?** The runbook says Ally owns it and the client's people stay off its team. Check whether organisation admins see assistants they aren't on.
2. **Clinical sign-off** of the Self-help tips and the crisis wording (the PRD's open question).
3. **Meta's category:** campaigns need Marketing templates, so check-ins cost marketing rates. Should a Utility path exist for check-ins people opted into?
4. **The support number in every crisis reply:** an EAP may not be open at night. Ask for its hours, or offer it only in the day?
5. **Hindi:** the documents and WhatsApp templates need a native speaker's translation.
