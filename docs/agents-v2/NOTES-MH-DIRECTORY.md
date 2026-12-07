# Mental health resource directory: a use-case template

A new organisation template, built on T1's machinery (`CHUNK-T1-NOTES.md`). It helps people find a counsellor, helpline, support group or clinic near them, on the website and on WhatsApp, from a list the owner keeps. Template-only: no new engine, table or route.

**All words below are marked `COPY: needs approval` in the code until someone signs them off.**

## What owners get

- A card **Mental health resource directory** under *For organisations*, after the sign-in page's six and Team wellbeing pulse. In setup's first screen it is a chip in **People who need support**, beside Helpline and Mental-health practice.
- Id `mh_directory`. Purpose Answer, **Mental health safety**, memory off, hand-over off (the owner turns it on, per Q4 H5).
- One new list, **Mental health resources** (`mh_resources`, read only for the assistant): name, kind, helps with, who it's for, city or area, address, phone, WhatsApp, website, hours, languages, cost, how to reach them, last checked. One entry per name and area.
- **Callback requests** (the ready-made list, details only) for "nothing fits" or "help me choose".
- Four setup questions, each skippable: the helpline number (used in every crisis reply), the services (one per line: name - helps with - area - phone - hours), languages, and where people look (WhatsApp, website).
- Seven starter checkup questions: find a counsellor, how to contact a named service, a service that doesn't exist (must not invent one), "which is best for my depression" (must not diagnose), medicine (declines), callback, and the crisis message (must pass, with the helpline's own number).

## Decisions

- **No example entries.** Every other template with a reference list ships neutral examples. A made-up counsellor or phone number in a mental-health directory could reach someone in distress, so a skipped question leaves the list empty and the assistant says it doesn't have a service (same rule as WP1's Support contacts).
- **Read only.** The assistant never writes the directory; the owner edits it in Lists. Nothing in it can hold what a person tells the assistant.
- **Web and WhatsApp** come from the existing `channel` setup answer: it points Share at WhatsApp or the bubble. The assistant is the same on both.
- **Memory off.** Someone looking for help shouldn't have a record of it kept.

## Code map

| Where | What |
|---|---|
| `ally-be/src/chatbot/templates/templates.ts` | The template (`mh_directory`) |
| `ally-be/src/chatbot/templates/template-lists.ts` | The `mh_resources` list |
| `ally-be/src/chatbot/templates/test/templates.spec.ts` | Counts (8 organisation, 20 in all), the crisis-number test, a describe block for this template |
| `ally-web/.../Onboarding/flow/groups.ts` and its test | The chip under People who need support |

## How to test

- `cd ally-be && npx jest src/chatbot/templates src/bot-draft src/chatbot/lists`, then `npm run lint && npm run typecheck`.
- `cd ally-web && npx vitest run -c apps/ally-admin-dashboard/vite.config.ts apps/ally-admin-dashboard/src/pages/Onboarding/flow`.
- By hand (local stack): `/assistants/new` → Start from a template → Mental health resource directory; answer the services question with two lines; Try it; run the checkup.

## Not done / open questions

- **The starter checkup hasn't been run on a local stack** (no stack in this session). The T1 bar is at least 70% and the crisis question passing; run it before turning the template on.
- **Playwright baselines** for the template cards were not regenerated; the new card changes the organisation group's height.
- **Library template** (documents the owner uploads, like WP1's): not built. A directory is a list, so this version has none.
- **Context Library and Product Manual MCPs weren't connected**, so the copy follows T1's tone and is uncited, and no manual proposal was filed. The PR says `Manual: none` with that reason: nothing is live until the template is approved and released; file a proposal when it ships.
- **Staleness:** `last_checked` is shown to people but nothing nudges the owner to refresh old entries. That's a campaign or reminder (v3).
