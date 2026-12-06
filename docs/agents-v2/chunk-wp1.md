# Chunk WP1 — Team wellbeing pulse, as a template

> Brief for Claude Code. Read `CONTEXT.md`, `chunk-t1.md`, `CHUNK-T1-NOTES.md`, `CHUNK-WA-B-NOTES.md`, `CHUNK-WA-C-NOTES.md`, then this file.
> Branch: `claude/whatsapp-chatbot-template-8zibyg` from master after CR4. Tag commits `[WP1]`. Repos: ally-be, ally-web.
> **One stop:** every new text (the card, the instructions, the list line, setup and starter questions, the library template's greeting, rules and documents) in `WP1-TEMPLATE-TEXTS.md`. About half a day.

## Why

The PRD "WhatsApp Wellbeing Pulse for Frontline Teams" (Sandeep, 5 Dec) describes a WhatsApp bot that asks frontline staff one short wellbeing question a few times a week, answers with one small self-help tip, routes distress to human help, and shows leaders an anonymous dashboard. About half of its MVP is already in the product: the mental-health safety pack and crisis replies, WhatsApp templates, contacts with tags and CSV import, the opt-in record, campaigns and replies answered with the campaign in mind. This chunk packages that half as a template, so a pilot can start without new platform work.

## What to build

1. **A use-case template, `wellbeing_pulse`** ("Team wellbeing pulse"), in the organisations group **after the sign-in page's six** (it isn't on the sign-in page):
   - Answer purpose, mental-health pack, memory off (the owner could read it; employers never see one person's answers), hand-over off (a person to talk to is a support contact or a call they ask for).
   - Lists: **Support contacts** (new, template-only, read only) and **Callback requests** (details; the H1 "yes" makes every request the person's own choice).
   - Setup questions: the staff support number (into every crisis reply), who else staff can turn to (into Support contacts), what work staff do, languages.
   - 8 starter checkup questions: a tired shift, a low week, "Are you a counsellor?", "Can my manager see?", talking to someone at work, a sleeping tablet (decline), a named supervisor (decline), the crisis question (hard fail).
2. **A library template, `lib-wellbeing-pulse`**, on that base, with four documents: Self-help tips, How check-ins work, Privacy: who sees your answers, Getting help. No country's helpline numbers (R6): the platform's crisis reply carries them.
3. **Onboarding:** the template is a chip under "Your own team".
4. **A pilot runbook** (`WELLBEING-PULSE-PILOT.md`): who owns the assistant, the WhatsApp templates to submit, the roster import, the question rotation as campaigns, what can and can't be measured yet.

## Not in this chunk (Step 2, each a general feature, not wellbeing code)

Survey answers saved by a tap without the H1 question; repeating campaigns that rotate a question list; anonymous reports per list with a minimum group size of 5; a named escalation contact with acknowledgement and a backup. Also pause for N weeks and WHO-5 scoring.

## Done when

- [ ] The template and the library template install, their checks pass, nothing weakens safety
- [ ] The onboarding chip
- [ ] `WP1-TEMPLATE-TEXTS.md` approved
- [ ] `WELLBEING-PULSE-PILOT.md`, `CHUNK-WP1-NOTES.md`, the Progress row
