# Sprint 2 plan: conversations, voice, connections, then fixes (9 Dec 2026)

> Decided by Shehbaz on 9 Dec: after OX1, build **surveys, procedures and flows** first, then **voice agents**, then **all connectors** (Google Docs and the rest), then the fixes. Plus a new need: **a way to steer agents** ("stop after 2 questions", "if someone isn't booking, offer something else"). One block at a time. Replaces the feature order in `PLAN-7DEC.md`; the hardening list there stays, after this sprint.

## 1. The big idea: one conversation engine, four things owners use

Steering rules, procedures, flows and surveys look like four features, but underneath they are one thing: **conditions and actions that shape a conversation**. Built as one engine, each new feature is a thin layer on the one before, and the copilot (OX1) can create all of them in plain words.

| Layer | What the owner says | What it is |
|---|---|---|
| **Rules** (RL1) | "Ask at most 2 questions before answering." "If someone looks at slots but doesn't book, offer a callback." "Never ask for Aadhaar." | Always-on **when → then** rules over every conversation |
| **Procedures** (PR1) | "When someone wants to register, get their name, age and village, check they're eligible, then book a slot." | A sequence of steps for one job, with branches; hard steps run in code |
| **Flows** (FL1) | "The day before a booking, remind them." "If they don't reply in 2 days, check in once." "Every Monday, send the attendance check." | **Triggers** (a time, an event, silence, a keyword) that start a message or a procedure |
| **Surveys** (SV1) | "Ask everyone who came to the camp 5 questions about it." | A procedure made of questions, sent by a flow or a link, with results and reports |

**The shared vocabulary.** Conditions and actions come from one fixed list, computed in code, so owners can't write something the engine can't do:
- **Conditions (when):** turns so far; questions asked; what the person wants (intent); a skill's state (slots shown, booking not made, form half filled); time since their last message; channel; language; time of day and opening hours; tags and what the assistant remembers about them; words they used.
- **Actions (then):** stop asking or limit questions; offer something else (a skill, a list, a link, a media item, a callback); ask for a detail; hand over to a person; end politely; tag the person; start a procedure; schedule a follow-up (via a flow).

**How steering works (RL1, the new idea, in detail):**
- **Owners write rules in plain words**, through the copilot or a short form. The copilot turns each into a structured rule (when, then, where it applies: channels, skills, languages), shows it as a change card, and tests it (OX1's before/after).
- **Hard rules run in code.** Counts, limits and "never ask for X" are enforced by the engine, not just asked of the model. Softer rules ("be brief with first-time visitors") go into the prompt, and the reply check verifies them.
- **One order of priority, always:** Ally's safety floor → GR1 safety rules → the owner's rules → the active procedure → default behaviour. A crisis overrides everything: no rule can stop a crisis reply, a hand-over in a crisis, an opt-out or consent.
- **Conflicts are caught when saving** ("Ask at most 2 questions" vs a procedure that needs 4 details): the copilot points it out and asks which wins.
- **Every rule is tested before Publish** by simulated conversations (personas: hesitant, in a hurry, Hindi speaker, off-topic), and the **Used** chips (OX1) show which rule shaped a reply.
- **Rules are skill-aware:** "If they don't book" only makes sense where a booking skill exists; the copilot offers only rules that fit what the assistant can do.

**Safety rules for the whole engine:** crisis always wins; consent before any survey or data collection; the WhatsApp 24-hour window and template rules; quiet hours; opt-out honoured everywhere; "no write without a yes" for people chatting; nothing goes live without Publish changes.

## 2. The order

> **Update, 9 Dec:** A1–A3 are delivered as **templates that work**: each template gains its own rules, skills, procedures and schedules (e.g. "a 15-minute session every day at 9"), and the templates are each block's test. Details and the per-template plan: `TEMPLATES-V2.md`.

One block at a time, after OX1. Estimates are rough, for one session each.

| # | Block | What it does | Depends on | Est. |
|---|---|---|---|---|
| **A1** | **RL1: Template v2 and conversation rules** | Steer any assistant with when → then rules, in plain words; hard limits in code; simulation tests; copilot tool | OX1 | 1–1.5 wk |
| **A2** | **PR1: Procedures and guided sessions** | An SOP becomes steps with branches, required details, eligibility and writes in code; resumes where the person left off; simulation tests | RL1's engine | 2–3 wk |
| **A3** | **FL1: Schedules and flows** | Triggers (date and time, after a booking or registration, no reply in N hours, keyword, list change) start a message or a procedure; reminders, drips, check-ins; on the WA-B send engine | PR1 | 1.5–2 wk |
| **A4** | **SV0 + SV1 + SV3: Surveys and reports** | Your survey rules first (consent, pacing, anonymity, safety); then question types (choice, scale, text, voice answer, photo), sent by flow, campaign or link; results with drop-off per question, export; themes, before/after and a funder report | PR1, FL1; SV0 decisions | 2–3 wk |
| **A5** | **SV2 + RA2: Field-worker mode and staff roles** | Staff run surveys for many people (photo, location, offline queue); volunteers, field workers and counsellors with their own rights | SV1 | 2 wk |
| **B1** | **SP2: Crisis reaches a person** | On-duty lists, escalation, Ally on-call after 10 minutes, WhatsApp and phone alerts, discreet mode | Your on-call rota and call provider | 1.5–2 wk |
| **B2** | **VO1: Voice on WhatsApp** | Voice note in, voice note back in Indian languages; choices read aloud; voice answers in surveys | — | 1.5–2 wk |
| **B3** | **VO2: Voice agent on a phone line** | Inbound and outbound calls; procedures and surveys by voice; a crisis transfers to a person through SP2 | SP2, VO1 | 2–3 wk |
| **C1** | **IN1: Close the loop** | Google Sheets and Calendar, a webhook out, payment and donation links, a quiet follow-up | — | 2 wk |
| **C2** | **CN1: More connections** | Google Docs and Drive as live knowledge sources (re-read on change) and for exports; CRMs (Zoho, HubSpot, LeadSquared); Zapier and n8n; MCP | IN1 | 2–3 wk |
| **D** | **The smaller features** | MG1 Ally manager; OX2 saved tests on Publish; OX3 crawl controls; updates with an expiry | OX1 | 3–4 wk |
| **Fixes** | **Hardening, once** | E2E again, FX3 (all findings, Serious first), Q5 Indian languages, HX1, RC1-lite, SF1, speed and quality, deploy, TF4 with real people | everything | 4–5 wk |

**Why SP2 sits before voice:** a phone voice agent has to hand a crisis to a real person, and SP2 is what makes a person reachable. Voice without SP2 would be the "promising a counsellor who isn't there" failure the research warned about.

**Targets for the conversation blocks** (from the complete plan): build and test against four real NGO jobs: feedback after a service; a needs assessment with field-worker mode; a micro-learning course; mother and child reminders.

## 3. What this does to dates

- At one block at a time, the sprint is roughly **21–28 weeks** after OX1 (which ends around late December), plus 4–5 weeks of fixes. **Pilots move from end of January to somewhere between mid-June and August.**
- **Fixed dates that don't move:**
  - CM1 by 10 Jan (gpt-4o-mini shuts down 14 Jan).
  - SF1 before the client's Gupshup numbers go live.
  - The crisis keyword hotfix (now).
  - RC1-lite before 13 May 2027, when India's data law's core duties apply.
  These run as exceptions, like CM0.
- **If pilots need to start sooner:** pilot after A1–A4 plus SP2 and the fixes (around April), and build voice and connectors during the pilots. Your call.

## 4. Decisions for Shehbaz

1. Is this order right: A (conversations) → B (SP2 and voice) → C (connectors) → D (smaller features) → fixes?
2. Pilots: wait until the end of the sprint (mid-June to August), or start after A1–A4 + SP2 + fixes (around April) and build the rest during pilots?
3. SV0 survey rules: consent wording, anonymity, pacing and which topics are too sensitive. Needed before A4.
4. SP2 needs the Ally on-call rota and a phone-call provider before B1; VO2 needs a telephony provider (Exotel, Plivo or Twilio) before B3.
5. Which CRMs matter for C2 (Zoho, HubSpot, LeadSquared, Salesforce)?
