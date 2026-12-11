# Templates that work (9 Dec 2026)

> Decided by Shehbaz on 9 Dec: straight after OX1, templates stop being a starting form and become **working assistants**. Each template brings its own **behaviour (steering rules), skills, lists, procedures and schedules**, for example "a 15-minute session every day at 9". This is how Sprint 2's conversation engine (`PLAN-SPRINT2.md` §1) reaches owners: the templates are what it ships with, and they are its tests.

## 1. What a template is today, and what it becomes

**Today** (31 templates: 19 for organisations, 11 for businesses, 1 for care teams), each has: name, one-liner, who it's for, purpose (answer, enquiries, training, guide), safety pack, hand-over and memory on or off, lists, 3–4 setup questions, and a number of checkup questions. It sets up **what the assistant knows**, not **how it behaves**.

**Template v2** adds five parts, each built on Sprint 2's engine:

| Part | What it adds | Built in |
|---|---|---|
| **Rules** | How it behaves in every conversation: "one question at a time", "if slots were shown but nothing booked, offer a callback", "never give an eligibility verdict" | A1 |
| **Skills** | Named things it can do, each on or off, each with its list and fields: Answer, Book, Callback, Register, Apply, Join a group, Hand over, Donate | A1 (from OX1's Skills section) |
| **Procedures** | Step-by-step jobs: an intake, an application, a guided 15-minute session, a quiz | A2 |
| **Schedules** | When it reaches out: "every day at 9 for 5 days", "the day before a booking", "a week after the session" | A3 |
| **Starter content** | Exact answers to fill in, checkup and test questions, and the default schedule's message templates | A1–A3 |

**Template updates:** when Ally improves a template, assistants made from it get an "Update available" card in the copilot (OX1's change cards): what changes, before → after, Approve. Nothing changes on its own.

## 2. Scheduled sessions ("15 minutes every day at 9")

A schedule is a **flow** (A3) that starts a **procedure** (A2) at set times, with **rules** (A1) that keep it on time.

- **The owner sets:**
  - when: daily, weekdays, set days, or a date;
  - the time;
  - how long a session lasts (e.g. 15 minutes);
  - how many sessions (e.g. 5 days, or until stopped);
  - who gets it: people who opted in, a list, or a group.
- **The person controls their own:**
  - "Remind me at 8 instead";
  - pause;
  - skip today;
  - stop. STOP always works.
- **Keeping to time:** a session rule wraps up at about 13 minutes and ends by 15, with a short summary or plan. If the person leaves mid-way, it resumes next time or nudges once, never more.
- **Safety and rules:**
  - consent to the programme before the first session;
  - quiet hours and the person's time zone;
  - missed sessions don't pile up;
  - a crisis overrides the session at once.
- **WhatsApp:** starting a session outside the 24-hour window needs a Meta-approved message template (one per schedule type). Each template needs Meta approval, which is your step, like WA-B's.
- **Web:** the session runs on the chat page from a link; the reminder goes by WhatsApp or email.

## 3. Each template's v2 (first proposal, for Shehbaz to adjust)

**Guided sessions: the 8 "SSI" templates** (Small steps for low mood; You can change; Be kind to yourself; For parents: a worried child; Get ready for your session; Stress can help; What matters to you; Talking to someone)
- **Procedure:** the session script as steps (welcome and consent, a 1-question mood check, the exercise in 4–6 steps, the person's written plan, close with support contacts), one question at a time.
- **Rules:** keep to 15 minutes; no advice beyond the script; on any sign of risk, the crisis reply and support contacts, and the session stops.
- **Schedule:** optional daily or weekly sessions at a set time; a one-week follow-up ("did you try your step?").
- **Output:** the plan sent back as a message; a before/after mood item feeds a simple report.
- **Needs:** a clinician's review of each script (T3).

**Helplines and mental-health services** (Helpline and crisis support; Mental-health helpline or practice; Family and carers' support; Peer support groups; Mental health resource directory; First appointment and waiting list)
- **Rules:** one question at a time; never diagnose; in distress, offer the helpline first; no selling tone; discreet mode on (SP2).
- **Procedures:** callback request; waiting-list request; join a group; find a service by area.
- **Schedules:** waiting-list check-in every week ("still waiting? here's what you can use meanwhile"); group reminder the day before.

**Team wellbeing pulse**
- **Procedure:** a 1–3 question check-in (a survey, A4), then one small self-help tip.
- **Rules:** one tip only; low scores offer support contacts, never pressure.
- **Schedule:** the check-in at a set day and time (e.g. Monday 9 am).
- **Output:** an anonymised team report with a minimum group size.

**Services and community** (Services and eligibility; Donors and volunteers; Workshops and events; Partners and funders; Campaigns and urgent updates; Reach more communities)
- **Services:** application procedure with eligibility decided in code (never by the model); rule: never give an eligibility verdict outside the rules.
- **Donors and volunteers:** donation link and 80G receipt reminder (IN1); volunteer shift booking with a reminder the day before.
- **Workshops:** registration procedure; reminder the day before; a feedback survey after.
- **Partners:** enquiry intake passed to the named contact.
- **Campaigns and updates:** updates with an expiry; broadcast on change.
- **Reach more communities:** rule to answer in the person's language and script.

**Learning** (Staff and volunteer onboarding; Staff handbook)
- **Rules:** answer from the guides only; say who to ask when they don't cover it.
- **Procedure:** a short quiz.
- **Schedule:** optional, e.g. "one lesson a day at 9 for the first week".

**Businesses** (Clinic or doctor; Salon, spa or consultant; Restaurant or café; Real estate; Online store; Coaching or school; Gym or studio; Finance or legal firm; Customer support)
- **Rules:**
  - "If slots were shown but nothing booked, offer another time or a callback";
  - real estate: "ask at most 2 questions before showing listings";
  - finance and legal: never give advice.
- **Procedures:** booking; site visit; admissions enquiry; support ticket.
- **Schedules:** reminder the day before; a no-show follow-up; feedback after a visit; coaching: follow up with parents after a demo class.
- **Connectors (C):** order status for the store; calendar for bookings.

**Care team (internal)**
- **Rules:** answers from documents only.
- **Procedure:** the organisation's supervisor and crisis procedure as steps.
- **Schedules:** none.

## 3a. Surveys: how they fit, and new survey templates

**How surveys are built.** A survey is a procedure made of questions (A2), sent on a schedule, by campaign or by link (A3). Block **A4** adds what makes it a survey:
- question types: choice, scale, yes/no, short text, number, date, a voice answer, a photo;
- consent and anonymity first, under your survey rules (SV0);
- pacing (one question at a time, a progress line, save and resume), and skip logic;
- results with drop-off per question, and export;
- analysis: themes from open answers, before/after (baseline and endline), and a funder report with a minimum group size.

Block **A5** adds field-worker mode: staff fill in surveys for many people, with photo, location and an offline queue.

**Surveys inside existing templates:**
- Team wellbeing pulse: the weekly check-in.
- Workshops and events: feedback after an event.
- The 8 guided sessions: a before/after mood item.
- Clinic or doctor: feedback after a visit.

**New survey templates** (none of the 31 is a survey today), from the four NGO jobs in the complete plan:

| Template | What it does | Schedule |
|---|---|---|
| **Feedback after a service** | 3–5 questions after a visit, session or distribution, with a "talk to someone" option | Sent a set time after the service |
| **Needs assessment** | Household or community needs: who, what they need, where; with field-worker mode | Run by staff in the field, or sent by link |
| **Baseline and endline** | The same questions at the start and end of a programme, with a before/after report for funders | At enrolment, then at the end date |
| **Check-in and attendance** | A short regular check-in (attendance, progress, anything needed) for a programme's members | Daily or weekly at a set time |

These four come with A4. The mother and child reminders job from the same list is a schedule (A3), not a survey.

## 4. Things to tidy in the current templates

- **Icons** are mixed: some are named icons (`helpline`, `training`), others are emoji. Use one icon set.
- **Hints** say "Add their times in **Tools**" in some places and "in **Lists**" in others. Use one name.
- **Two helpline templates overlap:** "Helpline and crisis support" and "Mental-health helpline or practice". Merge them, or make the difference clear.
- **"Reach more communities"** is thin: it's mostly a language choice. Merge it into the others as a setting, or give it a real job.
- **No template is marked `suggested`.** Pick one per group.

## 5. How this changes Sprint 2

Same order, with templates as each block's deliverable and test:

| Block | Engine | Templates it makes work |
|---|---|---|
| **A1** | Template v2 format, Skills, **steering rules** | Every template's rules and skills; the "Update available" card |
| **A2** | **Procedures** | The 8 guided sessions; intakes, applications, waiting list, registration, booking, quiz |
| **A3** | **Schedules and flows** | "Every day at 9 for 15 minutes"; reminders, check-ins, follow-ups; the Meta message templates |
| **A4** | **Surveys and reports** | Wellbeing pulse; workshop feedback; before/after mood; funder reports |

**First six to finish end to end** (proposed):
1. Small steps for low mood
2. First appointment and waiting list
3. Team wellbeing pulse
4. Workshops and events
5. Clinic or doctor
6. Services and eligibility

The rest follow within each block.

## 6. Decisions for Shehbaz

1. Are these the right first six?
2. A clinician to review the guided-session scripts (the 8 SSI templates) before they go live.
3. Meta message templates for scheduled sessions: one per schedule type, submitted by you.
4. The tidy-ups in §4: merge the two helpline templates? Drop or rework "Reach more communities"?
