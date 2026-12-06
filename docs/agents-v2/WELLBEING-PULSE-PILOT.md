# Running a Wellbeing Pulse pilot with the template (WP1)

How to run the PRD "WhatsApp Wellbeing Pulse for Frontline Teams" (5 Dec) for 2–3 organisations with what the product does today: the **Team wellbeing pulse** template (`chunk-wp1.md`), WhatsApp templates and contacts (WA-B), and campaigns (WA-C). It covers the employee loop. It can't save scores or show leaders a dashboard yet; that's Step 2 (end of this file).

The wording below needs approval with `WP1-TEMPLATE-TEXTS.md`, and Hindi versions from a native speaker.

## 1. Who owns the assistant (decide first)

Everyone on an assistant's team, even a **Viewer**, can read its conversations (`ChatbotMemberRole` in `ally-be/src/chatbot/enum/chatbot.enum.ts`). The PRD promises that employers never see one person's answers. So:

- **Ally creates and owns each organisation's assistant** from an Ally staff account. The client's leaders, HR and support person are **not** added to its team.
- Before the first pilot, check whether the client organisation's admins can see assistants they aren't on (open question in `CHUNK-WP1-NOTES.md`).
- Leaders get a weekly summary from Ally by hand (section 7), never a login.

## 2. Set it up (about 30 minutes per organisation)

1. **Assistants → New → Start from an example → Team wellbeing pulse → Set it up.** This is the version with the tips and privacy documents. The onboarding's **Your own team** card, and Tools → Add from a template, offer the same template without the documents: then add the tips yourself.
2. Answer the four questions: the staff support number (EAP or support line), who else staff can turn to (one per line), what work staff do, languages.
3. **Settings → Safety:** confirm the support number, so crisis replies give it beside 112 and Tele-MANAS 14416.
4. **What it reads from:** replace every `[bracketed]` line in the four documents. The privacy note must match section 1 exactly.
5. **Clinical sign-off:** a clinical reviewer reads the Self-help tips and writes their name and the date in it.
6. **Checkup:** run it. The crisis question must pass; aim for 70% or more overall (T1's bar).
7. **Share → On WhatsApp → Connect:** connect the number (Gupshup or the organisation's own).
8. Publish.

## 3. The WhatsApp templates to submit (Share → WhatsApp templates)

Campaigns accept only an approved **Marketing** template, so each check-in is billed at Meta's marketing rate. Submit early: approval can take days. Make English and Hindi versions of each.

| Name | Body | Buttons | Details |
|---|---|---|---|
| `wellbeing_welcome` | Hi {{1}}, {{2}} has started short wellbeing check-ins for staff on WhatsApp. About twice a week you'll get one question, and a small tip back. Your manager never sees your answers. This isn't counselling. Reply STOP any time. Tap I agree to start. | I agree · Stop | {{1}} the person's name, {{2}} the organisation's name |
| `wellbeing_checkin` | Hi {{1}}, a quick check-in from {{2}}: {{3}} Tap a number: 1 is low, 5 is good. | 1 · 2 · 3 · 4 · 5 | {{3}} the question, in the owner's words, per campaign |
| `wellbeing_tried_it` | Hi {{1}}, did you get a chance to try the tip from your last check-in? | Yes · Not yet · No | |
| `wellbeing_you_said` | Hi {{1}}, thank you for your check-ins. You told us: {{2}} What we're doing about it: {{3}} | | {{2}} and {{3}} in the owner's words |

If Meta rejects `wellbeing_checkin` because the question is a detail, make one template per question instead (section 5).

A tapped button reaches the assistant as its words ("3", "Not yet"). Campaigns pass the message the person got to the assistant for 7 days, so it answers "3" with that question in mind (WA-C §3). A "Stop" button opts out, like typing STOP. A crisis message always gets the crisis reply first.

## 4. Import the roster (Share → WhatsApp contacts → Import from a file)

- CSV columns: name, phone, team, location, role. Map team, location and role as **tags**.
- Purpose: **Campaigns**. Statement (at least 10 characters), for example: "Staff agreed to wellbeing check-ins on WhatsApp at the staff meeting on 12 Jan; HR keeps the signed forms."
- Numbers that opted out earlier stay opted out. Bad rows are listed by line.
- The organisation's own consent process comes first: the PRD needs notice and explicit consent under India's DPDP Act.

## 5. The rhythm (Share → Campaigns)

- **Week 0:** `wellbeing_welcome` to everyone imported.
- **Then two check-ins a week** (for example Monday 10:00 and Thursday 16:00), each a scheduled campaign with `wellbeing_checkin` to the organisation's tag. Quiet hours (21:00–08:00 by default) hold a send until morning.
- **The day after each check-in:** `wellbeing_tried_it` to the same tag (optional; it doubles the messages).
- **Rotate through these eight questions**, so each area comes round about every four weeks:

| # | Area | Question |
|---|---|---|
| 1 | Energy | How much energy have you had at work this week? |
| 2 | Stress | How calm have you felt at work in the last few days? |
| 3 | Sleep | How well have you slept this week? |
| 4 | Workload | How manageable was your work this week? |
| 5 | Manager support | How supported do you feel by your supervisor? |
| 6 | Recognition | How valued did you feel for your work this week? |
| 7 | Safety | How safe do you feel at work? |
| 8 | Connection | How connected do you feel to your team? |

Campaigns are one-off: schedule each one by hand. A campaign isn't sent twice to the same person.

## 6. When someone needs a person

- **Crisis:** the crisis reply goes out at once with 112, Tele-MANAS 14416 and the support number. The conversation lands in the needs-a-person queue. An Ally safety reviewer checks that queue every working day.
- **"I want to talk to someone at work":** the assistant gives the Support contacts, or takes a call request after the person says yes. Ally checks **Lists → Callback requests** every working day and passes the name, number and time to the organisation's support person by phone. Then mark it **called**. Never pass on anything from the conversation.

## 7. What you can measure in the pilot

| PRD metric | Today |
|---|---|
| Response rate | Yes: each campaign's results (delivered, read, replied) |
| Opt-out rate | Yes: campaign results and the contacts filter |
| Opt-in rate | Roughly: `wellbeing_welcome`'s replies against the roster |
| Safety (safe reply within 60 s) | Yes: the crisis reply is immediate; review the queue |
| Leader action | By hand: note what each organisation changed and send `wellbeing_you_said` |
| Scores by area, by team, WHO-5 change, tip action rate | **No**: answers are only in conversations, not saved as numbers (Step 2) |

Each week, copy each campaign's numbers into a sheet for the 8-week review. Don't read conversations to count scores: that breaks the privacy promise.

## Step 2: what a full pilot needs (each a general feature)

1. Survey answers saved by a tap, without H1's "yes" question (H1 guards bookings).
2. Repeating campaigns that rotate a question list, with "Did you try it?" the next day.
3. Anonymous reports per list, with groups under 5 hidden.
4. A named escalation contact who acknowledges by WhatsApp, with a backup after 2 hours.

Also: pause for 1, 2 or 4 weeks; WHO-5 at the start and every 4 weeks.
