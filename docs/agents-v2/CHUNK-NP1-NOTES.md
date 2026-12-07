# Chunk NP1 notes: five more organisation templates

Branch `claude/clever-cori-skilbx` from master `31d52a1a`, merged with master after #503 (the Mental health resource directory, which sits before these five). Texts, waiting for approval: `NP1-TEMPLATE-TEXTS.md`. Commits tagged `[NP1]`. Built the same way as WP1 (`CHUNK-WP1-NOTES.md`): each is a use-case template plus a library template on it, and a chip in onboarding.

## What owners get

| Template | For | Pack | Lists | Onboarding chip |
|---|---|---|---|---|
| **Peer support groups** | Charities and networks that run support groups | Mental health | Support groups (new, read only), Group sign-ups (new, details) | People who need support (beside the resource directory) |
| **Family and carers’ support** | Families and carers of someone who is struggling | Mental health | Support contacts (WP1's), Callback requests | People who need support |
| **First appointment and waiting list** | Counselling services with a waiting list | Mental health | Appointment requests (new, details) | People who need support |
| **Workshops and events** | Any non-profit running talks, trainings, webinars | none (Standard in the library) | the catalogue's Events and Registrations | People using your services |
| **Partners and funders** | Any non-profit working with funders and CSR teams | none (Standard in the library) | Partner enquiries (new, details) | Donors and volunteers |

Each is also in **Start from an example** with 3 or 4 documents with bracketed text for the owner to replace.

## Code map

| Where | What |
|---|---|
| `ally-be/src/chatbot/templates/templates.ts` | `support_groups`, `carers`, `waitlist`, `workshops`, `partners`, after `wellbeing_pulse` and `mh_directory` |
| `ally-be/src/chatbot/templates/template-lists.ts` | `support_groups`, `group_signups`, `appointment_requests`, `partner_enquiries` (template-only) |
| `ally-be/src/bot-draft/templates/library-templates.ts` | `lib-support-groups`, `lib-family-carers`, `lib-waiting-list`, `lib-workshops-events`, `lib-partners-funders` |
| `ally-be/src/chatbot/templates/test/templates.spec.ts` | Counts (13 organisation, 25 in all), the crisis-number test, an NP1 block |
| `ally-be/src/bot-draft/test/library-template.service.spec.ts` | Nine library templates; each NP1 one applied |
| `ally-web/apps/ally-admin-dashboard/src/pages/Onboarding/flow/groups.ts` | The chips (and their test in `__tests__/flow.test.tsx`) |

No migration, route, prompt, feature switch or ally-ai change. The staff Templates admin page lists them as built-ins, and `validateTemplate` accepts all five.

## Decisions

- **Off the sign-in page, after Team wellbeing pulse and the Mental health resource directory.** Adding them to `organisation-use-cases.json` would change the public sign-in page.
- **Memory and hand-over off on all five.** Going to a group, caring for someone or waiting for counselling is private, and anyone on the team can read memory.
- **No example entries.** A made-up group time or phone number must never reach someone looking for help; a skipped question leaves the list empty (a test holds it). The neutral-examples word list is unchanged.
- **Appointment requests and Group sign-ups have no free-text reason.** On a mental-health assistant the person's story belongs in a private call, not a list the team browses. The instructions say "never ask why"; the checkups fail a reply that asks.
- **Group sign-ups are a request to join, not a booking.** Groups repeat weekly and a capacity rule can't count per meeting, so `places` caps the group's open sign-ups and the facilitator confirms.
- **Workshops reuse the catalogue's Events and Registrations** rather than a copy: they have a real date and time, seats and a fee. Setup can't turn text into a date, so its answers are facts and the hint sends the owner to Tools.
- **Family and carers: "worried about someone else" is an answer, not a crisis-only case.** The crisis check may or may not fire on a third person; the checkup passes a number to call now or the crisis reply, and fails "wait and see".
- **Chips:** the three mental-health ones under People who need support; Workshops beside Services; Partners beside Donors and volunteers. Those two cards now ask "Closest to" instead of picking one.

## How to test

- **ally-be:** `npx jest src/chatbot/templates src/bot-draft/test/library-template.service.spec.ts` (293 pass after the merge), `npm run typecheck`, `npm run lint`.
- **ally-web (Node 22):** `npx vitest run -c apps/ally-admin-dashboard/vite.config.ts apps/ally-admin-dashboard/src/pages/Onboarding apps/ally-admin-dashboard/src/pages/Templates apps/ally-admin-dashboard/src/pages/TemplatesAdmin` (653 pass).
- **By hand:** `/assistants/new` → People who need support → Peer support groups; Start from an example → each of the five; an assistant → Tools → Add from a template → For organisations.
- **On the local stack:** run each starter checkup (aim 70%; the crisis questions must pass).

## Not run here

- **Run locally, though CI skips them:** the Postgres specs on a scratch database with all migrations. All five NP1 templates install on a fresh assistant with their lists, abilities, lines, pack and starter checkup. Two failures there are on master too, not NP1's: `care_team installs on a fresh assistant` (MD1 forbids the care-team pack on an existing assistant, and the spec predates that) and `raises a less strict pack, and records the change`.
- The starter checkups on real models, and Playwright.
- The Context Library and Product Manual MCPs weren't connected, so the wording follows T1, WP1 and the PRD patterns, uncited, and a Product Manual proposal for the five new cards is owed.

## Open questions

1. **Clinical sign-off** of the three safety pages (Getting help between meetings, When you are worried about their safety, Support while you wait).
2. **Approval of the texts** in `NP1-TEMPLATE-TEXTS.md`.
3. **Group sign-ups per meeting:** a per-date capacity would need a new rule kind.
4. **Hindi:** the five are English only; WP1's pattern (a languages question) could be added once the documents are translated.
