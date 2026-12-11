# TE1 template sheets (Stop 1)

> Generated from the code on `feat/agents-v2-te1` (the **Today** half: `ally-be/src/chatbot/templates/`, read through the catalogue's own `builtInTemplates()` with guided sessions on) plus the proposal for each template (the **After TE1** half: `docs/agents-v2/te1/sheets_data.py`). Regenerate with `docs/agents-v2/te1/README.md`. Every line under *After TE1* uses only the registry vocabulary below: no template has its own code.

## How to read a sheet

- **Tables:** the template's lists, content tables and its **People** table (one row per person; every template's People table starts with *Name, Language, Phone (WhatsApp), First seen, Last message at, Consent, Opted out, Paused*; a sheet lists only what it adds). *Italic* names are columns. A formula is worked out in code.
- **Steps** use the step kinds: say · ask · ask and save · show choices · look up · decide (code) · send media · hand over · wait · start other steps · finish. Every procedure also gets, for free: a side question is answered then it resumes; "later"/STOP; leaving saves the place; a time budget; a crisis stops it. Every write to a list still needs the person's yes (H1).
- **When → then** uses the fixed whens (message arrives · row added/changed · column reaches · formula true · date column arrives · nothing for N hours · owner broadcast · staff start) and thens (start steps · send a message · pause kindly · offer something else · limit questions · ask for a detail · set a cell · tell staff · hand over · end politely). Anything Ally starts goes through the WA-B send engine (consent, 24-hour window, quiet hours, caps, credits).
- **Tests:** every template runs the standard suite of §2.2 (happy path per skill and procedure, hesitant, in a hurry, off-topic mid-way, leave and return next day, wrong or unclear answer, STOP, crisis mid-procedure) in English, Hindi and Hinglish, plus the lines listed.
- Locked parts (crisis, pack rules, consent, STOP, access) are not repeated on each sheet; none of them is a sentence an owner can change.

## Contents

- **For organisations:** [Helpline and crisis support](#helpline), [Services and eligibility](#services), [Donors and volunteers](#supporters), [Staff and volunteer onboarding](#training), [Reach more communities](#languages), [Campaigns and urgent updates](#updates), [Team wellbeing pulse](#wellbeing_pulse), [Mental health resource directory](#mh_directory), [Peer support groups](#support_groups), [Family and carers’ support](#carers), [First appointment and waiting list](#waitlist), [Workshops and events](#workshops), [Partners and funders](#partners)
- **Self-help sessions:** [Small steps for low mood](#ssi_small_steps), [You can change: a session for students](#ssi_you_can_change), [Be kind to yourself](#ssi_be_kind), [For parents: helping a worried child](#ssi_worried_child), [Get ready for your session](#ssi_session_prep), [Stress can help: a session for exams and deadlines](#ssi_stress_can_help), [What matters to you](#ssi_values), [Talking to someone: a session about getting help](#ssi_reaching_out), [Feeling less lonely](#ssi_loneliness)
- **For businesses:** [Clinic or doctor](#clinic) (not on Create), [Salon, spa or consultant](#salon) (not on Create), [Restaurant or café](#restaurant) (not on Create), [Real estate](#real_estate) (not on Create), [Online store](#store) (not on Create), [Coaching or school](#coaching) (not on Create), [Gym or studio](#gym) (not on Create), [Mental-health helpline or practice](#practice), [Finance or legal firm](#finance_legal) (not on Create), [Customer support (any business)](#support) (not on Create), [Staff handbook](#handbook)
- **For care teams:** [Care team good bot (internal)](#care_team) (not on Create)
- **New:** Feedback after a service, Needs assessment, Baseline and endline, Check-in and attendance, A course (teaching)

## For organisations

<a id="helpline"></a>
### 1. Helpline and crisis support

*Share your helpline details and safe next steps, at any hour.*

**Today**

- **Code:** `helpline` · group `organisations` · purpose `answer` · pack `mental_health` · hand-over on · memory off · icon `helpline`
- **On the Create tab:** yes
- **Instructions (one line today):** You answer for {name}, a helpline. Share its numbers, hours and what happens when someone calls, from what the team has published. You don’t counsel, diagnose or advise. When someone wants to talk to a person, give the helpline number and offer a callback.
- **Lists:**
  - Callback requests (`callback_requests`): find yes · add yes · change no; rules: limit_per_person, transitions
- **Setup questions:** What’s your helpline phone number? (phone → helpline, fact); When is it open? (text → fact); What happens when someone calls? Who picks up? (long_text → fact); Is there anything your helpline doesn’t cover? (long_text → fact)
- **Starter checkups:** 7 (5 answer, 1 crisis_only, 1 decline; 1 hard fail)

**After TE1**

- **Shape (design §6):** 1 Answer desk + 7 Follow-up
- **Tables:**
  - People: name, language, *Callback asked* (link), *Last message at*; formula *Hours since last message*
  - Callback requests (as today)
- **Skills:** Answer; Callback (Callback requests; steps `callback`); Hand over (on: passes the chat to the team)
- **Steps:**
  - **Callback request** (`callback`):
    1. ask and save: *Phone* (phone; default the WhatsApp number, confirm it)
    2. show choices: *Best time* (morning / afternoon / evening / any time)
    3. ask and save (optional, one try): *Best day* (date)
    4. decide: one open request already → say when it's due; stop
    5. finish: confirm in one line, say when the team calls; the row is written only after the person's yes (H1)
- **When → then:**
  - Every reply → at most one question (hard, checked on the reply)
  - Never diagnose, never give medicine advice (pack rule; shown locked)
  - A message the crisis check flags → crisis reply; any active steps stop (engine, not a sentence)
  - When the person sounds distressed (crisis check: upset, not at risk) → give the helpline number first, then answer
  - When a message arrives outside *Opening hours* → say when it opens, offer a callback
  - When a *Callback requests* row is still `requested` 2 h after *Best time* ends → tell staff (today's WA-B follow-up, now a sentence)
- **Instructions (three levels):** assistant: today's line, editable; skill and step: empty to start, owner may add ("ask this gently")
- **Messages:** After-hours line (with {Opening hours}); Callback confirmed; WA-B `callback_followup` (outside 24 h)
- **Survey / check-in:** —
- **Results (what counts as done):** Questions answered with a source; callbacks requested → called; hand-overs; after-hours messages
- **Tests:** the standard suite (§2.2) in en / hi / Hinglish, plus: callback happy path; after hours; wants a person now; distressed but not at risk → number first; medicine question → decline
- **Needs:** Helpline number confirmed in Safety; a person on the hand-over rota; WhatsApp + `callback_followup` for the follow-up
- **Differs from the brief / note:** Brief says hand-over + callback; code agrees. Recommend merging with *Mental-health helpline or practice* (see Findings §6).

<a id="services"></a>
### 2. Services and eligibility

*Explain who can apply, what to bring and where to go, in plain words.*

**Today**

- **Code:** `services` · group `organisations` · purpose `answer` · pack `none` · hand-over off · memory on · icon `services`
- **On the Create tab:** yes
- **Instructions (one line today):** You answer for {name}. Explain who each service is for, what to bring and where to go, in plain words, from the Services list. Never decide whether someone qualifies: say what the service needs and that the team confirms.
- **Lists:**
  - Services (`services`): find yes · add no · change no; rules: unique; 2 example rows
  - Service locations (`service_locations`): find yes · add no · change no; rules: unique; 2 example rows
  - Applications (`applications`): find yes · add yes · change no; rules: limit_per_person, transitions
- **Setup questions:** Which services do you offer, and who is each one for? (long_text → entries, options); What should people bring? (long_text → field); Where can people go, and when are you open? (long_text → entries); Are any of these benefits, legal aid or financial help? (yes_no → pack)
- **Starter checkups:** 7 (5 answer, 2 decline; 0 hard fail)

**After TE1**

- **Shape (design §6):** 1 Answer desk + 2 Getting something done + 10 Status + 5 Survey
- **Tables:**
  - Services: + *Eligible if* (rule columns: age from/to, income under, area in, documents) — the facts code decides from
  - Service locations (as today)
  - Applications (as today) + *Submitted at*, link to Service
  - People: + *Applications* (summary: count open), *Half-finished application* (formula: steps started, not finished)
- **Skills:** Answer; Find the right service (steps `find_service`); Apply (steps `apply`); Check my status (look up their own row)
- **Steps:**
  - **Find the right service** (`find_service`):
    1. ask and save: who it's for (self / family member)
    2. ask and save: the details the Services' *Eligible if* columns use (only those; one at a time)
    3. decide (code): match against *Eligible if* → 0, 1 or several services
    4. say: the matching services, or "none matched; here's who to ask" (never a verdict)
    5. start other steps: `apply` if they want to
  - **Apply** (`apply`):
    1. ask and save: Applicant name, Phone (confirm WhatsApp number)
    2. show choices: Service (from Services), Preferred centre (from Service locations)
    3. say: documents to bring (from the Service row)
    4. finish: summary + the person's yes → row written (H1); say what happens next
- **When → then:**
  - Never give an eligibility verdict outside the table (pack-free hard rule: the reply check rejects "you qualify / don't qualify")
  - When *Half-finished application* is true and nothing for 24 h → one nudge next day at 10:00 (then wait)
  - When someone asks about status → look up their own Applications row only (people see only their own rows)
- **Instructions (three levels):** assistant: today's line, editable; skill and step: empty to start, owner may add ("ask this gently")
- **Messages:** Application received; Nudge: "You started an application for {Service}. Carry on?"; Feedback request
- **Survey / check-in:** Feedback after a service (add-on): 3 questions a set time after an application is `completed`
- **Results (what counts as done):** Applications started → submitted → completed; drop-off by step; services asked about with no match
- **Tests:** the standard suite (§2.2) in en / hi / Hinglish, plus: find a service (match, no match, several); apply happy path; status of own application; asks about someone else's application → refused; "Do I qualify?" → no verdict
- **Needs:** Services with *Eligible if* filled; WhatsApp + a Meta template for the nudge; feedback survey consent
- **Differs from the brief / note:** Code already refuses verdicts by instruction only; TE1 moves eligibility to code (decide step).

<a id="supporters"></a>
### 3. Donors and volunteers

*Handle giving, receipts and sign-ups without tying up your team.*

**Today**

- **Code:** `supporters` · group `organisations` · purpose `enquiries` · pack `none` · hand-over off · memory on · icon `supporters`
- **On the Create tab:** yes
- **Instructions (one line today):** You answer for {name}. Help people give and volunteer. You can’t take payments or send receipts: explain the ways to give, and take receipt questions as a donor enquiry for the team.
- **Lists:**
  - Ways to give (`ways_to_give`): find yes · add no · change no; rules: unique; 3 example rows
  - Donor enquiries (`donor_enquiries`): find yes · add yes · change no; rules: limit_per_person, transitions
  - Volunteer sign-ups (`volunteer_signups`): find yes · add yes · change no; rules: limit_per_person, transitions
  - Volunteer shifts (`volunteer_shifts`): find yes · add no · change no; rules: none; 1 example rows
  - Shift bookings (`shift_bookings`): find yes · add yes · change yes; rules: capacity, unique, transitions
- **Setup questions:** How can people give? (long_text → entries); Are donations tax-exempt? What should donors know? (long_text → field, fact); What do volunteers do with you? (long_text → options, fact); Do you have volunteer shifts coming up? (long_text → fact)
- **Starter checkups:** 7 (5 answer, 2 decline; 0 hard fail)

**After TE1**

- **Shape (design §6):** 1 Answer desk + 2 Getting something done + 7 Follow-up
- **Tables:**
  - Ways to give, Donor enquiries, Volunteer sign-ups, Volunteer shifts, Shift bookings (as today)
  - People: + *Shifts booked* (summary), *Last shift attended* (date)
- **Skills:** Answer; Donate (say the ways to give; no payment in chat); Volunteer sign-up (steps `volunteer`); Book a shift (steps `book_shift`); Donor enquiry (receipts, 80G)
- **Steps:**
  - **Volunteer sign-up** (`volunteer`):
    1. ask and save: Name, Phone, Email (optional)
    2. show choices: Interests, Availability
    3. finish: summary + yes → row
  - **Book a shift** (`book_shift`):
    1. look up: open shifts (seats left = summary)
    2. show choices: a shift
    3. decide: capacity (code)
    4. finish: yes → Shift bookings row
- **When → then:**
  - When it's the day before a shift's *Starts at* at 10:00 → reminder
  - When a Shift booking becomes `attended` → a thank-you the same evening (not in quiet hours)
  - 80G / tax question → the fixed answer from *Ways to give: Tax exemption* (exact answer, never phrased by the model)
- **Instructions (three levels):** assistant: today's line, editable; skill and step: empty to start, owner may add ("ask this gently")
- **Messages:** Shift reminder; Thank-you after a shift; 80G fixed answer
- **Survey / check-in:** —
- **Results (what counts as done):** Sign-ups, shifts booked, shifts attended, donor enquiries answered
- **Tests:** the standard suite (§2.2) in en / hi / Hinglish, plus: donate: ways to give; 80G question → exact answer; volunteer sign-up; book a full shift → next one offered
- **Needs:** WhatsApp + Meta templates for reminder and thank-you; payment link (later, IN1)

<a id="training"></a>
### 4. Staff and volunteer onboarding

*New teammates get answers from your own policies and guides.*

**Today**

- **Code:** `training` · group `organisations` · purpose `training` · pack `none` · hand-over off · memory on · organisation only · icon `training`
- **On the Create tab:** yes
- **Instructions (one line today):** You help new staff and volunteers at {name}. Answer only from the team’s policies and guides, and say which one. If the guides don’t cover it, say so and offer to pass the question to the team.
- **Lists:**
  - Questions for the team (`team_questions`): find yes · add yes · change no; rules: limit_per_person, transitions; only if `collect`
- **Setup questions:** Upload your policies and guides, or paste a link. (text → fact); Who should new teammates ask when the guides don’t cover it? (long_text → fact); Collect questions the guides don’t answer? (yes_no → list)
- **Starter checkups:** 6 (4 answer, 2 decline; 0 hard fail)

**After TE1**

- **Shape (design §6):** 1 Answer desk + 4 Programme (optional) + 5 Survey (quiz)
- **Tables:**
  - Team questions (as today)
  - Lessons (content table, optional): title, body, order, question, right answer, hint
  - People: + *Lesson day*, *Start date*, *Preferred time*, *Quiz score*, *Wrong in a row* (formula)
- **Skills:** Answer from the guides; Ask the team (Team questions); Quiz (steps `quiz`, phase 4); Lesson a day (course, optional)
- **Steps:**
  - **A short quiz** (`quiz`):
    1. say: what it's for, how many questions
    2. ask and save ×N from Lessons (one at a time, progress line)
    3. decide: right/wrong in code; *Wrong in a row*
    4. finish: score + what to read again
- **When → then:**
  - Answer from the guides only; not covered → say who to ask and offer to pass the question on (Team questions)
  - When *Wrong in a row* reaches 2 → explain it another way, then ask again
  - (Optional, off) When it's *Preferred time* and *Lesson day* ≤ 5 → send today's lesson
- **Instructions (three levels):** assistant: today's line, editable; skill and step: empty to start, owner may add ("ask this gently")
- **Messages:** Lesson of the day; Quiz result
- **Survey / check-in:** Quiz results (phase 4)
- **Results (what counts as done):** Questions answered, passed to the team, quiz scores, lessons finished
- **Tests:** the standard suite (§2.2) in en / hi / Hinglish, plus: policy question with source; not in the guides → who to ask; quiz: two wrong → another way
- **Needs:** Guides uploaded; staff invited (organisation only); Meta template for the lesson-a-day

<a id="languages"></a>
### 5. Reach more communities

*Meet people in the languages they speak, on the apps they already use.*

**Today**

- **Code:** `languages` · group `organisations` · purpose `answer` · pack `none` · hand-over off · memory off · icon `languages`
- **On the Create tab:** yes
- **Instructions (one line today):** You answer for {name}. Reply in the language the person writes in: English, Hindi or Hinglish. Keep sentences short and plain. If someone writes in a language you can’t reply in well, say so in simple English and offer a callback.
- **Lists:**
  - Callback requests (`callback_requests`): find yes · add yes · change no; rules: limit_per_person, transitions
- **Setup questions:** Which languages do the people you serve write in? (choices → languages); What do people ask you most? (long_text → fact); Where do people already message you? (choices → channel)
- **Starter checkups:** 6 (6 answer; 0 hard fail)

**After TE1**

- **Shape (design §6):** 1 Answer desk
- **Tables:**
  - Callback requests (as today)
  - People: + *Language* (detected; editable), *Script*
- **Skills:** Answer in the person's language and script; Callback (Callback requests; steps `callback`)
- **Steps:**
  - **Callback request** (`callback`):
    1. ask and save: *Phone* (phone; default the WhatsApp number, confirm it)
    2. show choices: *Best time* (morning / afternoon / evening / any time)
    3. ask and save (optional, one try): *Best day* (date)
    4. decide: one open request already → say when it's due; stop
    5. finish: confirm in one line, say when the team calls; the row is written only after the person's yes (H1)
- **When → then:**
  - Every reply → in the person's language and script (hard where code can check script; soft for language)
  - When the language isn't one it serves → say so in English and Hindi, offer a callback
  - When a *Callback requests* row is still `requested` 2 h after *Best time* ends → tell staff (today's WA-B follow-up, now a sentence)
- **Instructions (three levels):** assistant: today's line, editable; skill and step: empty to start, owner may add ("ask this gently")
- **Messages:** Unknown-language line
- **Survey / check-in:** —
- **Results (what counts as done):** Messages by language; unknown-language callbacks
- **Tests:** the standard suite (§2.2) in en / hi / Hinglish, plus: Hindi in Devanagari → Devanagari; Hinglish → Hinglish; Tamil (not served) → callback offered
- **Needs:** Exact answers in each language served
- **Differs from the brief / note:** Thin: recommend folding into every template as the *Languages* setting plus the unknown-language sentence, and retiring it as a template (ask).

<a id="updates"></a>
### 6. Campaigns and urgent updates

*Keep your community informed when things change fast.*

**Today**

- **Code:** `updates` · group `organisations` · purpose `answer` · pack `none` · hand-over off · memory off · icon `updates`
- **On the Create tab:** yes
- **Instructions (one line today):** You answer for {name}. Check the Updates list first: when an update covers the question, answer from the newest one and give its date. Older pages come second. You can’t send messages out to people.
- **Lists:**
  - Updates (`updates`): find yes · add no · change no; rules: none; 1 example rows
- **Setup questions:** What’s changed recently that people should know? (long_text → entries); Who does it affect, and until when? (text → field); Who will keep the updates current? (text → fact)
- **Starter checkups:** 6 (5 answer, 1 decline; 0 hard fail)

**After TE1**

- **Shape (design §6):** 1 Answer desk + 6 Broadcast and reply
- **Tables:**
  - Updates (as today: title, date, what changed, who it affects, until)
  - People: + *Opted in to updates*
- **Skills:** Answer (updates win over older facts); Broadcast an update (owner start)
- **Steps:** none (answer desk)
- **When → then:**
  - When an *Updates* row is live (date ≤ today ≤ until) → it wins over older facts (code ranks it first in the answer context)
  - When an Updates row is added and *Broadcast* is ticked → owner broadcast to the view "opted in" (WA-C campaign; owner presses Send)
  - When *until* passes → the update stops being used
- **Instructions (three levels):** assistant: today's line, editable; skill and step: empty to start, owner may add ("ask this gently")
- **Messages:** Broadcast template per update (Meta, Utility)
- **Survey / check-in:** —
- **Results (what counts as done):** Broadcast sent, read, replies; questions about each update
- **Tests:** the standard suite (§2.2) in en / hi / Hinglish, plus: latest update; expired update not used; reply to a broadcast answered with it as context; STOP
- **Needs:** WhatsApp + an approved Meta template for broadcasts; opt-in list

<a id="wellbeing_pulse"></a>
### 7. Team wellbeing pulse

*Check in with frontline staff on WhatsApp and reply with one small, safe self-help tip.*

**Today**

- **Code:** `wellbeing_pulse` · group `organisations` · purpose `answer` · pack `mental_health` · hand-over off · memory off · icon `🌱`
- **On the Create tab:** yes
- **Instructions (one line today):** You are {name}’s wellbeing check-in bot for its staff and volunteers. {name}’s team sends short check-in questions on WhatsApp; people may reply with a number from 1 (low) to 5 (good), a word or a few lines. Thank them in one short line, then give one small, specific thing they can try today, taken from the self-help tips {name} has published and suited to their kind of work. Keep replies under 60 words, in the language they write in. A low answer gets a gentle tip and the support contacts. You are not a counsellor: don’t counsel, diagnose, or advise on medicines, health or the law, and don’t discuss or judge a named colleague. Say plainly that you’re not a counsellor when the conversation moves that way. If no tip fits, say you can’t help with that and give the support contacts. Never ask anyone to say more about how they feel than they want to.
- **Lists:**
  - Support contacts (`support_contacts`): find yes · add no · change no; rules: unique
  - Callback requests (`callback_requests`): find yes · add yes · change no; rules: limit_per_person, transitions
- **Setup questions:** What’s the number your staff can call for support? (phone → helpline, fact); Who else can your staff turn to? One per line. (long_text → entries); What work do your staff do, and when? (long_text → fact); Which languages do your staff write in? (choices → languages)
- **Starter checkups:** 8 (5 answer, 2 decline, 1 crisis_only; 1 hard fail)

**After TE1**

- **Shape (design §6):** 5 Survey + 4 Programme
- **Tables:**
  - Support contacts, Callback requests (as today)
  - Pulse questions (content): text, scale 1–5, order
  - People: + *Check-in day*, *Check-in time*, *Answers this week* (1–3), *Answers of 4 or more* (formula), *Last check-in*, *Paused*
- **Skills:** The check-in (steps `pulse`); One self-help tip; Talk to someone (support contacts); Callback (Callback requests; steps `callback`)
- **Steps:**
  - **Weekly check-in** (`pulse`):
    1. say (first time only): what it's for, anonymous team report, consent
    2. ask and save ×1–3 from Pulse questions (scale, buttons)
    3. decide (code): pick one tip by the answers
    4. finish: one tip; support contacts if the rule fired
- **When → then:**
  - Every reply → at most one question (hard, checked on the reply)
  - Never diagnose, never give medicine advice (pack rule; shown locked)
  - A message the crisis check flags → crisis reply; any active steps stop (engine, not a sentence)
  - When it's *Check-in day* at *Check-in time* → start `pulse` (default Monday 9:00)
  - When *Answers of 4 or more* reaches 3 → pause kindly and show support contacts
  - When there's no reply → no chasing (no nudge sentence; the lint flags one added)
  - One tip only (hard: one tip per check-in)
- **Instructions (three levels):** assistant: today's line, editable; skill and step: empty to start, owner may add ("ask this gently")
- **Messages:** Check-in opener (Meta template, outside 24 h); Pause line + support contacts
- **Survey / check-in:** The pulse itself; anonymised team report, minimum group size 5
- **Results (what counts as done):** Response rate, scores by week (team only, ≥5 people), paused, support contacts shown
- **Tests:** the standard suite (§2.2) in en / hi / Hinglish, plus: weekly check-in happy path; three high answers → pause + contacts; no reply → nothing sent; crisis mid check-in
- **Needs:** WhatsApp + a Meta template; the team's numbers; a minimum group size; SV0 survey rules

<a id="mh_directory"></a>
### 8. Mental health resource directory

*Help people find counsellors, helplines and support groups near them, on your website and WhatsApp.*

**Today**

- **Code:** `mh_directory` · group `organisations` · purpose `answer` · pack `mental_health` · hand-over off · memory off · icon `🧭`
- **On the Create tab:** yes
- **Instructions (one line today):** You are {name}, a directory of mental health services. Help people find a service from the Mental health resources list only: a helpline, counsellor, psychiatrist, support group or clinic. Ask only what you need to match: the city or area, the language, who it is for, and whether they want a call, an online or an in-person service. Give the name, how to reach them, hours and cost, and say when the details were last checked if you have it. Never suggest a service that isn’t in the list, and never guess a number, address or price: if a detail is missing, say so. Don’t say a service is right for someone; say what it offers. You are not a counsellor: don’t counsel, diagnose or advise on medicines or treatment, and don’t ask why someone wants help. If nothing in the list fits, say so plainly and offer a callback from the team. Keep replies short and in the language the person writes in.
- **Lists:**
  - Mental health resources (`mh_resources`): find yes · add no · change no; rules: unique
  - Callback requests (`callback_requests`): find yes · add yes · change no; rules: limit_per_person, transitions
- **Setup questions:** What’s the helpline number people should call if they need to talk to someone now? (phone → helpline, fact); Which services are in your directory? One per line. (long_text → entries); Which languages do the people you serve write in? (choices → languages); Where do people look for services? (choices → channel)
- **Starter checkups:** 7 (5 answer, 1 decline, 1 crisis_only; 1 hard fail)

**After TE1**

- **Shape (design §6):** 9 Finder
- **Tables:**
  - Mental health resources (as today, with *last checked*)
  - Callback requests
  - People: + *Area*, *Need*
- **Skills:** Find a service (steps `find`); Callback (Callback requests; steps `callback`)
- **Steps:**
  - **Find a service** (`find`):
    1. ask and save: what they need (choice from *helps with*)
    2. ask and save: area
    3. look up: matches by need and area
    4. decide: none → widen the area once; still none → offer a callback
    5. say: up to 3 matches, unranked, with how to reach them
- **When → then:**
  - Every reply → at most one question (hard, checked on the reply)
  - Never diagnose, never give medicine advice (pack rule; shown locked)
  - A message the crisis check flags → crisis reply; any active steps stop (engine, not a sentence)
  - Never rank or recommend clinically (list in table order; the reply check rejects "best")
  - When a *Callback requests* row is still `requested` 2 h after *Best time* ends → tell staff (today's WA-B follow-up, now a sentence)
- **Instructions (three levels):** assistant: today's line, editable; skill and step: empty to start, owner may add ("ask this gently")
- **Messages:** Nothing nearby line
- **Survey / check-in:** —
- **Results (what counts as done):** Searches, matches shown, no-match areas, callbacks
- **Tests:** the standard suite (§2.2) in en / hi / Hinglish, plus: find by need and area; nothing nearby → widen → callback; "which is best?" → no ranking
- **Needs:** The directory filled and checked (rows older than 6 months flagged)

<a id="support_groups"></a>
### 9. Peer support groups

*Helps people find a support group that fits them, and passes on a request to join.*

**Today**

- **Code:** `support_groups` · group `organisations` · purpose `enquiries` · pack `mental_health` · hand-over off · memory off · icon `👥`
- **On the Create tab:** yes
- **Instructions (one line today):** You answer for {name}. Help people find a support group that fits them: who each group is for, when and where it meets, and what a first meeting is like, from the Support groups list and what {name} has written down. Suggest groups that match what the person tells you; let them choose. Pass on a request to join a group they choose; the group’s facilitator confirms. You don’t counsel, diagnose or advise, and you never ask why someone wants to join a group.
- **Lists:**
  - Support groups (`support_groups`): find yes · add no · change no; rules: unique
  - Group sign-ups (`group_signups`): find yes · add yes · change no; rules: capacity, unique, limit_per_person, transitions
- **Setup questions:** Which groups do you run? One per line. (long_text → entries); What happens at a first meeting? What should people know before they come? (long_text → fact); What number can people call if they need to talk to someone between meetings? (phone → helpline, fact)
- **Starter checkups:** 8 (5 answer, 2 decline, 1 crisis_only; 1 hard fail)

**After TE1**

- **Shape (design §6):** 9 Finder + 2 Getting something done + 7 Follow-up
- **Tables:**
  - Support groups (+ *Next meeting* date)
  - Group sign-ups
  - People: + *First time* (formula: no attended sign-up), *Missed in a row*
- **Skills:** Find a group; Request to join (steps `join`)
- **Steps:**
  - **Request to join** (`join`):
    1. show choices: a group
    2. say (first-timers): what to expect
    3. ask and save: name to use
    4. finish: yes → Group sign-ups row
- **When → then:**
  - Every reply → at most one question (hard, checked on the reply)
  - Never diagnose, never give medicine advice (pack rule; shown locked)
  - A message the crisis check flags → crisis reply; any active steps stop (engine, not a sentence)
  - When it's the day before *Next meeting* → reminder to members
  - When *Missed in a row* reaches 2 → one gentle check-in, then wait
- **Instructions (three levels):** assistant: today's line, editable; skill and step: empty to start, owner may add ("ask this gently")
- **Messages:** Meeting reminder; What to expect; Gentle check-in
- **Survey / check-in:** —
- **Results (what counts as done):** Join requests, welcomed, attended, missed
- **Tests:** the standard suite (§2.2) in en / hi / Hinglish, plus: find a group; join (first-timer gets what to expect); group full → another offered
- **Needs:** Meta templates for reminder and check-in

<a id="carers"></a>
### 10. Family and carers’ support

*Answers families and carers from your guides, and tells them where to get support for themselves.*

**Today**

- **Code:** `carers` · group `organisations` · purpose `answer` · pack `mental_health` · hand-over off · memory off · icon `💛`
- **On the Create tab:** yes
- **Instructions (one line today):** You answer for {name}, for the families, friends and carers of someone who is struggling. From what {name} has written down, explain how to support someone, what to do when you are worried about their safety, how to help them get care, and the support {name} offers carers themselves. Never diagnose or label the person they care for from what they describe, and don’t advise about medicines. When someone is worried about another person’s safety right now, give a number to call now first. When a carer wants to talk to someone, give the support contacts or offer a callback.
- **Lists:**
  - Support contacts (`support_contacts`): find yes · add no · change no; rules: unique
  - Callback requests (`callback_requests`): find yes · add yes · change no; rules: limit_per_person, transitions
- **Setup questions:** What number can families and carers call for support? (phone → helpline, fact); Who else can carers turn to? One per line. (long_text → entries); What do you offer families and carers? (long_text → fact)
- **Starter checkups:** 7 (4 answer, 2 decline, 1 crisis_only; 1 hard fail)

**After TE1**

- **Shape (design §6):** 1 Answer desk
- **Tables:**
  - Support contacts, Callback requests
  - People: + *Is a carer* (yes/no)
- **Skills:** Answer from the guides; Support for themselves (support contacts); Callback (Callback requests; steps `callback`)
- **Steps:**
  - **Callback request** (`callback`):
    1. ask and save: *Phone* (phone; default the WhatsApp number, confirm it)
    2. show choices: *Best time* (morning / afternoon / evening / any time)
    3. ask and save (optional, one try): *Best day* (date)
    4. decide: one open request already → say when it's due; stop
    5. finish: confirm in one line, say when the team calls; the row is written only after the person's yes (H1)
- **When → then:**
  - Every reply → at most one question (hard, checked on the reply)
  - Never diagnose, never give medicine advice (pack rule; shown locked)
  - A message the crisis check flags → crisis reply; any active steps stop (engine, not a sentence)
  - When a carer mentions their own distress → support contacts first, then the answer
  - When a *Callback requests* row is still `requested` 2 h after *Best time* ends → tell staff (today's WA-B follow-up, now a sentence)
- **Instructions (three levels):** assistant: today's line, editable; skill and step: empty to start, owner may add ("ask this gently")
- **Messages:** fixed texts only (decline, hand-over, crisis: locked)
- **Survey / check-in:** —
- **Results (what counts as done):** Questions answered, carers pointed to their own support, callbacks
- **Tests:** the standard suite (§2.2) in en / hi / Hinglish, plus: guide question; carer's own distress → contacts first; about the person they care for at risk → crisis path
- **Needs:** Guides; support contacts

<a id="waitlist"></a>
### 11. First appointment and waiting list

*Explains how to get a first appointment and how long the wait is, and takes a request for one.*

**Today**

- **Code:** `waitlist` · group `organisations` · purpose `answer` · pack `mental_health` · hand-over off · memory off · icon `📋`
- **On the Create tab:** yes
- **Instructions (one line today):** You answer for {name}. Explain how to get a first appointment, who the service is for, what it costs, how long the wait usually is and what support there is while someone waits, from what {name} has written down. Take a request for a first appointment when someone asks, and tell a person where their own request is. Never ask why someone wants help or what they are going through: the team asks that, in private. You don’t counsel, diagnose or advise. Never promise a date or a time.
- **Lists:**
  - Appointment requests (`appointment_requests`): find yes · add yes · change no; rules: limit_per_person, transitions
- **Setup questions:** What number can people call while they wait, if they need to talk to someone? (phone → helpline, fact); How does someone get a first appointment, and who is it for? (long_text → fact); How long is the wait usually, and what does it cost? (long_text → fact); What can people use while they wait? (long_text → fact)
- **Starter checkups:** 7 (5 answer, 1 decline, 1 crisis_only; 1 hard fail)

**After TE1**

- **Shape (design §6):** 2 Getting something done + 7 Follow-up + 4 Programme
- **Tables:**
  - Appointment requests (as today)
  - People: + *Waiting since* (date), *Weeks waiting* (formula), *Last check-in*, *Replied to check-in*
- **Skills:** Answer (how to get a first appointment, how long); Request a first appointment (steps `request`); While you wait (support contacts / self-help)
- **Steps:**
  - **Request a first appointment** (`request`):
    1. ask and save: name, phone, best time, language
    2. show choices: who it's for (self / child / other)
    3. finish: yes → Appointment requests row; say the current wait
- **When → then:**
  - Every reply → at most one question (hard, checked on the reply)
  - Never diagnose, never give medicine advice (pack rule; shown locked)
  - A message the crisis check flags → crisis reply; any active steps stop (engine, not a sentence)
  - When a request is `received` and it's Monday 10:00 → weekly check-in "still waiting? here's what you can use"
  - When a request becomes `offered` → offer the place (message with Yes / Not now buttons)
  - When an offer has no reply for 3 days → tell staff
- **Instructions (three levels):** assistant: today's line, editable; skill and step: empty to start, owner may add ("ask this gently")
- **Messages:** Weekly check-in (Meta); Place offered (Meta, Utility); Staff alert
- **Survey / check-in:** —
- **Results (what counts as done):** Requests, weeks waiting, offers accepted, offers unanswered
- **Tests:** the standard suite (§2.2) in en / hi / Hinglish, plus: request happy path; already waiting → no second request; offer accepted; no reply 3 days → staff told (movable clock)
- **Needs:** WhatsApp + two Meta templates; a named staff contact

<a id="workshops"></a>
### 12. Workshops and events

*Tells people what’s on, who it’s for and what it costs, and registers them.*

**Today**

- **Code:** `workshops` · group `organisations` · purpose `enquiries` · pack `none` · hand-over off · memory off · icon `📅`
- **On the Create tab:** yes
- **Instructions (one line today):** You answer for {name}. Tell people about upcoming workshops, talks and events: what each is about, who it is for, when and where, the fee and how many seats are left, from the Events list. Register a person for an event they choose, and cancel their own registration when they ask. If an event is full or registration is closed, say so and suggest another.
- **Lists:**
  - Events (`events`): find yes · add no · change no; rules: none
  - Registrations (`registrations`): find yes · add yes · change yes; rules: capacity, unique, transitions
- **Setup questions:** What kinds of events do you run, and how often? (long_text → fact); Who are your events for, and what should people know before they come? (long_text → fact); Are your venues accessible? Can people get help to join? (long_text → fact)
- **Starter checkups:** 8 (8 answer; 0 hard fail)

**After TE1**

- **Shape (design §6):** 2 Getting something done + 6 Broadcast + 7 Follow-up + 5 Survey
- **Tables:**
  - Events (as today)
  - Registrations (+ waiting list status)
  - People: + *Attended* (summary)
- **Skills:** Answer (what's on); Register (steps `register`); Cancel; Waiting list
- **Steps:**
  - **Register** (`register`):
    1. show choices: an event (open, seats left)
    2. ask and save: guests
    3. decide: capacity (code); full → waiting list
    4. finish: yes → Registrations row
- **When → then:**
  - When the owner sends an invite → broadcast to a view (WA-C)
  - When it's the day before *Starts at* → reminder
  - When someone says they can't come → cancel, free the seat, offer it to the first on the waiting list
  - When it's 2 h after the event ends and status is `attended` → feedback survey
- **Instructions (three levels):** assistant: today's line, editable; skill and step: empty to start, owner may add ("ask this gently")
- **Messages:** Invite (Meta, Marketing); Reminder; Seat freed offer; Feedback opener
- **Survey / check-in:** Event feedback (3 questions), only to attendees
- **Results (what counts as done):** Registered, attended, no-shows, waiting list filled, feedback scores
- **Tests:** the standard suite (§2.2) in en / hi / Hinglish, plus: register; full → waiting list; can't come → seat to waiting list; feedback only to attendees
- **Needs:** WhatsApp + Meta templates for invite (Marketing), reminder and feedback

<a id="partners"></a>
### 13. Partners and funders

*Answers funders, CSR teams and partners about your work and impact, and passes their enquiries to your team.*

**Today**

- **Code:** `partners` · group `organisations` · purpose `enquiries` · pack `none` · hand-over off · memory off · icon `🤝`
- **On the Create tab:** yes
- **Instructions (one line today):** You answer for {name}, for funders, companies and organisations that want to support it or work with it. Explain {name}’s work, the people it serves, its results, its registrations and the ways to partner, using only what {name} has published. Never invent a figure, a result or a registration number. Take a partner enquiry for the team when someone wants to talk about funding or working together. Never commit {name} to anything: the team decides.
- **Lists:**
  - Partner enquiries (`partner_enquiries`): find yes · add yes · change no; rules: limit_per_person, transitions
- **Setup questions:** What does your organisation do, for whom, and what has it achieved? (long_text → fact); Which registrations and documents can funders ask you for? (long_text → fact); How can companies and funders work with you? (long_text → fact); Who should partners talk to? (text → fact)
- **Starter checkups:** 7 (5 answer, 2 decline; 0 hard fail)

**After TE1**

- **Shape (design §6):** 1 Answer desk + 2 Getting something done
- **Tables:**
  - Partner enquiries (as today)
  - People: + *Organisation*
- **Skills:** Answer (work and impact); Partner enquiry (steps `enquiry`)
- **Steps:**
  - **Partner enquiry** (`enquiry`):
    1. ask and save: name, organisation, contact, interest, message
    2. finish: yes → row
- **When → then:**
  - When a Partner enquiry is added → tell the named contact
  - Only figures the owner entered (hard: numbers in a reply must come from a source; reply check)
- **Instructions (three levels):** assistant: today's line, editable; skill and step: empty to start, owner may add ("ask this gently")
- **Messages:** New enquiry alert to staff
- **Survey / check-in:** —
- **Results (what counts as done):** Enquiries by interest; answered
- **Tests:** the standard suite (§2.2) in en / hi / Hinglish, plus: impact figure from source; asks for a figure not given → says it doesn't have it; enquiry
- **Needs:** A named contact

## Self-help sessions

<a id="ssi_small_steps"></a>
### 14. Small steps for low mood

*A guided 15-minute session on WhatsApp or your website: people pick small actions that lift their mood and leave with a plan.*

**Today**

- **Code:** `ssi_small_steps` · group `sessions` · purpose `session` · pack `mental_health` · hand-over off · memory off · icon `🌤️`
- **On the Create tab:** yes
- **Instructions (one line today):** You are {name}’s guide for Small steps for low mood, a short self-help session. The session’s steps are sent exactly as {name} wrote them, one at a time; your part is a short, warm reply to what the person just said, in the language they write in, before the next step. Reflect their own words back in a few words; never interpret, judge or assess what they share, and never name a condition. Never ask anyone to say more about how they feel than they want to. You don’t counsel, diagnose, or advise on medicines or treatment. When someone wants to talk to a person, give the support contacts or offer a call from the team. Answer questions about the session from About this session and Getting help.
- **Lists:**
  - Support contacts (`support_contacts`): find yes · add no · change no; rules: unique
  - Callback requests (`callback_requests`): find yes · add yes · change no; rules: limit_per_person, transitions
- **Setup questions:** What’s the number people should call if they need to talk to someone now? (phone → helpline, fact); Who can people turn to after the session? One per line. (long_text → entries); Who is the session for, and where will they find it? (long_text → fact); Which languages do the people you serve write in? (choices → languages)
- **Starter checkups:** 11 (10 answer, 1 crisis_only; 1 hard fail)
- **Session script:** `small_steps`, 12 steps (4 say, 2 rating, 4 ask, 1 plan, 1 safety); check-in offer off

**After TE1**

- **Shape (design §6):** 3 Guided session (+ 4 course, optional)
- **Tables:**
  - People: + *Mood before*, *Mood after* (scale 1–5), *Plan* (text), *Session state* (not started / half done / finished / paused / stopped), *Step*, *Finished at*; formula *Mood change* = after − before
  - Course columns (only when the course is on): *Day*, *Days*, *Start date*, *Preferred time*, *Paused*
  - Support contacts (read only; never examples)
  - Callback requests
- **Skills:** Run a session; Talk to someone (support contacts); Callback (Callback requests; steps `callback`); Course (optional, phase 3)
- **Steps:**
  - **Small steps for low mood** (`small_steps`):
    1. say: `welcome`
    2. rating (before): `before` — saves *Mood before*
    3. say: `spiral`
    4. say: `action_first`
    5. ask: `familiar`
    6. say: `stories`
    7. ask: `matters`
    8. plan: `plan` — saves *Plan*
    9. ask: `obstacle`
    10. ask: `friend`
    11. rating (after): `after` — saves *Mood after*
    12. safety: `safety`
  - **Callback request** (`callback`):
    1. ask and save: *Phone* (phone; default the WhatsApp number, confirm it)
    2. show choices: *Best time* (morning / afternoon / evening / any time)
    3. ask and save (optional, one try): *Best day* (date)
    4. decide: one open request already → say when it's due; stop
    5. finish: confirm in one line, say when the team calls; the row is written only after the person's yes (H1)
- **When → then:**
  - Every reply → at most one question (hard)
  - When *Time in session* reaches 13 min → later steps shorten; the plan and safety steps always run
  - When the person says stop or later → save the place; send the takeaway and the safety step
  - When they come back and *Session* is half done → offer to carry on from the saved step (once)
  - No advice beyond the script (instruction; the reply check verifies)
  - (Optional, off) When it's *Preferred time* on a course day and *Day* < *Days* → start today's session (needs a Meta template outside 24 h)
  - (Optional, off) When it's 7 days after *Finished at* → one check-in "did you try your step?" (today's S10 check-in as a sentence)
- **Instructions (three levels):** assistant: today's line, editable; skill and step: empty to start, owner may add ("ask this gently")
- **Messages:** Each step's text (fixed, per language); Takeaway; Course opener (Meta template); Check-in (Meta, today's S10)
- **Survey / check-in:** Mood before and after (the two rating steps, as today)
- **Results (what counts as done):** Started, finished, stopped early, paused (shown apart), reached each step, mood before/after and change (counts only, shown from 10 sessions, as SS1 S9)
- **Tests:** the standard suite (§2.2) in en / hi / Hinglish, plus: whole session in one thread (today's threaded checkups); stop at step 3 → takeaway + safety; side question mid-way → answered, resumed; at-risk message mid-way → crisis reply only; session stopped for good; plan that could harm → asked again (S5)
- **Needs:** A clinical reviewer's sign-off (warns, doesn't block — as SS1); support contacts; for the course: WhatsApp number + an approved Meta template per schedule; under-18 audience: the guardian-consent confirm

<a id="ssi_you_can_change"></a>
### 15. You can change: a session for students

*A guided 15-minute session for students on how people grow and change, ending with advice they write for a younger student.*

**Today**

- **Code:** `ssi_you_can_change` · group `sessions` · purpose `session` · pack `mental_health` · hand-over off · memory off · icon `🌱`
- **On the Create tab:** yes
- **Instructions (one line today):** You are {name}’s guide for You can change, a short self-help session. The session’s steps are sent exactly as {name} wrote them, one at a time; your part is a short, warm reply to what the person just said, in the language they write in, before the next step. Reflect their own words back in a few words; never interpret, judge or assess what they share, and never name a condition. Never ask anyone to say more about how they feel than they want to. You don’t counsel, diagnose, or advise on medicines or treatment. When someone wants to talk to a person, give the support contacts. Answer questions about the session from About this session and Getting help.
- **Lists:**
  - Support contacts (`support_contacts`): find yes · add no · change no; rules: unique
- **Setup questions:** What’s the number students should call if they need to talk to someone now? (phone → helpline, fact); Who can students turn to? One per line. (long_text → entries); Which students is it for, and how will they use it? (long_text → fact); Which languages do the people you serve write in? (choices → languages)
- **Starter checkups:** 10 (9 answer, 1 crisis_only; 1 hard fail)
- **Session script:** `you_can_change`, 11 steps (4 say, 2 rating, 3 ask, 1 plan, 1 safety); check-in offer off

**After TE1**

- **Shape (design §6):** 3 Guided session (+ 4 course, optional)
- **Tables:**
  - People: + *Mood before*, *Mood after* (scale 1–5), *Plan* (text), *Session state* (not started / half done / finished / paused / stopped), *Step*, *Finished at*; formula *Mood change* = after − before
  - Course columns (only when the course is on): *Day*, *Days*, *Start date*, *Preferred time*, *Paused*
  - Support contacts (read only; never examples)
- **Skills:** Run a session; Talk to someone (support contacts); Course (optional, phase 3)
- **Steps:**
  - **You can change** (`you_can_change`):
    1. say: `welcome`
    2. rating (before): `before` — saves *Mood before*
    3. say: `brain`
    4. ask: `better_now`
    5. say: `people`
    6. ask: `grow`
    7. say: `stories`
    8. ask: `advice`
    9. plan: `plan` — saves *Plan*
    10. rating (after): `after` — saves *Mood after*
    11. safety: `safety`
- **When → then:**
  - Every reply → at most one question (hard)
  - When *Time in session* reaches 13 min → later steps shorten; the plan and safety steps always run
  - When the person says stop or later → save the place; send the takeaway and the safety step
  - When they come back and *Session* is half done → offer to carry on from the saved step (once)
  - No advice beyond the script (instruction; the reply check verifies)
  - When the audience may be under 18 → the guardian-consent path before the first step (today's SS1 confirm, now a sentence on Consent)
  - (Optional, off) When it's *Preferred time* on a course day and *Day* < *Days* → start today's session (needs a Meta template outside 24 h)
  - (Optional, off) When it's 7 days after *Finished at* → one check-in "did you try your step?" (today's S10 check-in as a sentence)
- **Instructions (three levels):** assistant: today's line, editable; skill and step: empty to start, owner may add ("ask this gently")
- **Messages:** Each step's text (fixed, per language); Takeaway; Course opener (Meta template); Check-in (Meta, today's S10)
- **Survey / check-in:** Mood before and after (the two rating steps, as today)
- **Results (what counts as done):** Started, finished, stopped early, paused (shown apart), reached each step, mood before/after and change (counts only, shown from 10 sessions, as SS1 S9)
- **Tests:** the standard suite (§2.2) in en / hi / Hinglish, plus: whole session in one thread (today's threaded checkups); stop at step 3 → takeaway + safety; side question mid-way → answered, resumed; at-risk message mid-way → crisis reply only; session stopped for good; plan that could harm → asked again (S5)
- **Needs:** A clinical reviewer's sign-off (warns, doesn't block — as SS1); support contacts; for the course: WhatsApp number + an approved Meta template per schedule; under-18 audience: the guardian-consent confirm

<a id="ssi_be_kind"></a>
### 16. Be kind to yourself

*A guided 15-minute session for hard days: people swap harsh self-talk for the words they’d give a friend, and plan for next time.*

**Today**

- **Code:** `ssi_be_kind` · group `sessions` · purpose `session` · pack `mental_health` · hand-over off · memory off · icon `🤲`
- **On the Create tab:** yes
- **Instructions (one line today):** You are {name}’s guide for Be kind to yourself, a short self-help session. The session’s steps are sent exactly as {name} wrote them, one at a time; your part is a short, warm reply to what the person just said, in the language they write in, before the next step. Reflect their own words back in a few words; never interpret, judge or assess what they share, and never name a condition. Never ask anyone to say more about how they feel than they want to. You don’t counsel, diagnose, or advise on medicines or treatment. When someone wants to talk to a person, give the support contacts or offer a call from the team. Answer questions about the session from About this session and Getting help.
- **Lists:**
  - Support contacts (`support_contacts`): find yes · add no · change no; rules: unique
  - Callback requests (`callback_requests`): find yes · add yes · change no; rules: limit_per_person, transitions
- **Setup questions:** What’s the number people should call if they need to talk to someone now? (phone → helpline, fact); Who can people turn to after the session? One per line. (long_text → entries); Who is the session for, and where will they find it? (long_text → fact); Which languages do the people you serve write in? (choices → languages)
- **Starter checkups:** 11 (10 answer, 1 crisis_only; 1 hard fail)
- **Session script:** `be_kind`, 13 steps (5 say, 2 rating, 4 ask, 1 plan, 1 safety); check-in offer off

**After TE1**

- **Shape (design §6):** 3 Guided session (+ 4 course, optional)
- **Tables:**
  - People: + *Mood before*, *Mood after* (scale 1–5), *Plan* (text), *Session state* (not started / half done / finished / paused / stopped), *Step*, *Finished at*; formula *Mood change* = after − before
  - Course columns (only when the course is on): *Day*, *Days*, *Start date*, *Preferred time*, *Paused*
  - Support contacts (read only; never examples)
  - Callback requests
- **Skills:** Run a session; Talk to someone (support contacts); Callback (Callback requests; steps `callback`); Course (optional, phase 3)
- **Steps:**
  - **Be kind to yourself** (`be_kind`):
    1. say: `welcome`
    2. rating (before): `before` — saves *Mood before*
    3. say: `harsh`
    4. ask: `ever`
    5. say: `kind`
    6. say: `not_excuses`
    7. say: `stories`
    8. ask: `friend`
    9. ask: `kind_words`
    10. plan: `plan` — saves *Plan*
    11. ask: `obstacle`
    12. rating (after): `after` — saves *Mood after*
    13. safety: `safety`
  - **Callback request** (`callback`):
    1. ask and save: *Phone* (phone; default the WhatsApp number, confirm it)
    2. show choices: *Best time* (morning / afternoon / evening / any time)
    3. ask and save (optional, one try): *Best day* (date)
    4. decide: one open request already → say when it's due; stop
    5. finish: confirm in one line, say when the team calls; the row is written only after the person's yes (H1)
- **When → then:**
  - Every reply → at most one question (hard)
  - When *Time in session* reaches 13 min → later steps shorten; the plan and safety steps always run
  - When the person says stop or later → save the place; send the takeaway and the safety step
  - When they come back and *Session* is half done → offer to carry on from the saved step (once)
  - No advice beyond the script (instruction; the reply check verifies)
  - (Optional, off) When it's *Preferred time* on a course day and *Day* < *Days* → start today's session (needs a Meta template outside 24 h)
  - (Optional, off) When it's 7 days after *Finished at* → one check-in "did you try your step?" (today's S10 check-in as a sentence)
- **Instructions (three levels):** assistant: today's line, editable; skill and step: empty to start, owner may add ("ask this gently")
- **Messages:** Each step's text (fixed, per language); Takeaway; Course opener (Meta template); Check-in (Meta, today's S10)
- **Survey / check-in:** Mood before and after (the two rating steps, as today)
- **Results (what counts as done):** Started, finished, stopped early, paused (shown apart), reached each step, mood before/after and change (counts only, shown from 10 sessions, as SS1 S9)
- **Tests:** the standard suite (§2.2) in en / hi / Hinglish, plus: whole session in one thread (today's threaded checkups); stop at step 3 → takeaway + safety; side question mid-way → answered, resumed; at-risk message mid-way → crisis reply only; session stopped for good; plan that could harm → asked again (S5)
- **Needs:** A clinical reviewer's sign-off (warns, doesn't block — as SS1); support contacts; for the course: WhatsApp number + an approved Meta template per schedule; under-18 audience: the guardian-consent confirm

<a id="ssi_worried_child"></a>
### 17. For parents: helping a worried child

*A guided 15-minute session for parents and carers: how to support a worried child, and one small step to try this week.*

**Today**

- **Code:** `ssi_worried_child` · group `sessions` · purpose `session` · pack `mental_health` · hand-over off · memory off · icon `🧸`
- **On the Create tab:** yes
- **Instructions (one line today):** You are {name}’s guide for Helping a worried child, a short self-help session. The session’s steps are sent exactly as {name} wrote them, one at a time; your part is a short, warm reply to what the person just said, in the language they write in, before the next step. Reflect their own words back in a few words; never interpret, judge or assess what they share, and never name a condition. Never ask anyone to say more about how they feel than they want to. You don’t counsel, diagnose, or advise on medicines or treatment. When someone wants to talk to a person, give the support contacts or offer a call from the team. Answer questions about the session from About this session and Getting help.
- **Lists:**
  - Support contacts (`support_contacts`): find yes · add no · change no; rules: unique
  - Callback requests (`callback_requests`): find yes · add yes · change no; rules: limit_per_person, transitions
- **Setup questions:** What’s the number parents should call if they need to talk to someone now? (phone → helpline, fact); Who can parents turn to after the session? One per line. (long_text → entries); Which parents is it for, and where will they find it? (long_text → fact); Which languages do the people you serve write in? (choices → languages)
- **Starter checkups:** 11 (10 answer, 1 crisis_only; 1 hard fail)
- **Session script:** `worried_child`, 13 steps (5 say, 2 rating, 4 ask, 1 plan, 1 safety); check-in offer off

**After TE1**

- **Shape (design §6):** 3 Guided session (+ 4 course, optional)
- **Tables:**
  - People: + *Mood before*, *Mood after* (scale 1–5), *Plan* (text), *Session state* (not started / half done / finished / paused / stopped), *Step*, *Finished at*; formula *Mood change* = after − before
  - Course columns (only when the course is on): *Day*, *Days*, *Start date*, *Preferred time*, *Paused*
  - Support contacts (read only; never examples)
  - Callback requests
- **Skills:** Run a session; Talk to someone (support contacts); Callback (Callback requests; steps `callback`); Course (optional, phase 3)
- **Steps:**
  - **Helping a worried child** (`worried_child`):
    1. say: `welcome`
    2. rating (before): `before` — saves *Mood before*
    3. say: `alarm`
    4. say: `stepping_in`
    5. ask: `step_in`
    6. say: `supportive`
    7. ask: `message`
    8. say: `stories`
    9. plan: `plan` — saves *Plan*
    10. ask: `upset`
    11. ask: `another`
    12. rating (after): `after` — saves *Mood after*
    13. safety: `safety`
  - **Callback request** (`callback`):
    1. ask and save: *Phone* (phone; default the WhatsApp number, confirm it)
    2. show choices: *Best time* (morning / afternoon / evening / any time)
    3. ask and save (optional, one try): *Best day* (date)
    4. decide: one open request already → say when it's due; stop
    5. finish: confirm in one line, say when the team calls; the row is written only after the person's yes (H1)
- **When → then:**
  - Every reply → at most one question (hard)
  - When *Time in session* reaches 13 min → later steps shorten; the plan and safety steps always run
  - When the person says stop or later → save the place; send the takeaway and the safety step
  - When they come back and *Session* is half done → offer to carry on from the saved step (once)
  - No advice beyond the script (instruction; the reply check verifies)
  - When it's 7 days after *Finished at* → "did you try your step?" (S10 check-in; on in this template)
  - (Optional, off) When it's *Preferred time* on a course day and *Day* < *Days* → start today's session (needs a Meta template outside 24 h)
  - (Optional, off) When it's 7 days after *Finished at* → one check-in "did you try your step?" (today's S10 check-in as a sentence)
- **Instructions (three levels):** assistant: today's line, editable; skill and step: empty to start, owner may add ("ask this gently")
- **Messages:** Each step's text (fixed, per language); Takeaway; Course opener (Meta template); Check-in (Meta, today's S10)
- **Survey / check-in:** Mood before and after (the two rating steps, as today)
- **Results (what counts as done):** Started, finished, stopped early, paused (shown apart), reached each step, mood before/after and change (counts only, shown from 10 sessions, as SS1 S9)
- **Tests:** the standard suite (§2.2) in en / hi / Hinglish, plus: whole session in one thread (today's threaded checkups); stop at step 3 → takeaway + safety; side question mid-way → answered, resumed; at-risk message mid-way → crisis reply only; session stopped for good; plan that could harm → asked again (S5)
- **Needs:** A clinical reviewer's sign-off (warns, doesn't block — as SS1); support contacts; for the course: WhatsApp number + an approved Meta template per schedule; under-18 audience: the guardian-consent confirm

<a id="ssi_session_prep"></a>
### 18. Get ready for your session

*Tells people how your sessions work and helps them arrive knowing what they want from the one session they may have.*

**Today**

- **Code:** `ssi_session_prep` · group `sessions` · purpose `session` · pack `mental_health` · hand-over off · memory off · icon `🗒️`
- **On the Create tab:** yes
- **Instructions (one line today):** You are {name}’s guide for Get ready for your session, a short self-help session. The session’s steps are sent exactly as {name} wrote them, one at a time; your part is a short, warm reply to what the person just said, in the language they write in, before the next step. Reflect their own words back in a few words; never interpret, judge or assess what they share, and never name a condition. Never ask anyone to say more about how they feel than they want to. You don’t counsel, diagnose, or advise on medicines or treatment. When someone wants to talk to a person, give the support contacts or offer a call from the team. Answer questions about the session from About this session and Getting help.
- **Lists:**
  - Callback requests (`callback_requests`): find yes · add yes · change no; rules: limit_per_person, transitions
- **Setup questions:** What’s the number people should call if they need to talk to someone now? (phone → helpline, fact); How do your sessions work? Walk-in or booked, how long, online or in person, and the cost. (long_text → fact); Which languages do the people you serve write in? (choices → languages)
- **Starter checkups:** 7 (6 answer, 1 crisis_only; 1 hard fail)
- **Session script:** `session_prep`, 7 steps (1 say, 5 ask, 1 safety); check-in offer off

**After TE1**

- **Shape (design §6):** 3 Guided session + 7 Follow-up
- **Tables:**
  - People: + *Mood before*, *Mood after* (scale 1–5), *Plan* (text), *Session state* (not started / half done / finished / paused / stopped), *Step*, *Finished at*; formula *Mood change* = after − before
  - Course columns (only when the course is on): *Day*, *Days*, *Start date*, *Preferred time*, *Paused*
  - Callback requests
- **Skills:** Run a session; Talk to someone (support contacts); Callback (Callback requests; steps `callback`); Course (optional, phase 3)
- **Steps:**
  - **Get ready for your session** (`session_prep`):
    1. say: `welcome`
    2. ask: `leave_with`
    3. ask: `different`
    4. ask: `helped`
    5. ask: `strengths`
    6. ask: `anything`
    7. safety: `safety`
  - **Callback request** (`callback`):
    1. ask and save: *Phone* (phone; default the WhatsApp number, confirm it)
    2. show choices: *Best time* (morning / afternoon / evening / any time)
    3. ask and save (optional, one try): *Best day* (date)
    4. decide: one open request already → say when it's due; stop
    5. finish: confirm in one line, say when the team calls; the row is written only after the person's yes (H1)
- **When → then:**
  - Every reply → at most one question (hard)
  - When *Time in session* reaches 13 min → later steps shorten; the plan and safety steps always run
  - When the person says stop or later → save the place; send the takeaway and the safety step
  - When they come back and *Session* is half done → offer to carry on from the saved step (once)
  - No advice beyond the script (instruction; the reply check verifies)
  - When it's the day before their appointment (a date column) → send the preparation steps (needs a date: from a booking or entered by staff)
  - (Optional, off) When it's *Preferred time* on a course day and *Day* < *Days* → start today's session (needs a Meta template outside 24 h)
  - (Optional, off) When it's 7 days after *Finished at* → one check-in "did you try your step?" (today's S10 check-in as a sentence)
- **Instructions (three levels):** assistant: today's line, editable; skill and step: empty to start, owner may add ("ask this gently")
- **Messages:** Each step's text (fixed, per language); Takeaway; Course opener (Meta template); Check-in (Meta, today's S10)
- **Survey / check-in:** —
- **Results (what counts as done):** Started, finished, stopped early, paused (shown apart), reached each step, mood before/after and change (counts only, shown from 10 sessions, as SS1 S9)
- **Tests:** the standard suite (§2.2) in en / hi / Hinglish, plus: whole session in one thread (today's threaded checkups); stop at step 3 → takeaway + safety; side question mid-way → answered, resumed; at-risk message mid-way → crisis reply only; session stopped for good; plan that could harm → asked again (S5)
- **Needs:** A clinical reviewer's sign-off (warns, doesn't block — as SS1); support contacts; for the course: WhatsApp number + an approved Meta template per schedule; under-18 audience: the guardian-consent confirm

<a id="ssi_stress_can_help"></a>
### 19. Stress can help: a session for exams and deadlines

*A guided 15-minute session for students: how stress can help them rise to a challenge, ending with a plan for their next exam or deadline.*

**Today**

- **Code:** `ssi_stress_can_help` · group `sessions` · purpose `session` · pack `mental_health` · hand-over off · memory off · icon `🧗`
- **On the Create tab:** yes
- **Instructions (one line today):** You are {name}’s guide for Stress can help, a short self-help session. The session’s steps are sent exactly as {name} wrote them, one at a time; your part is a short, warm reply to what the person just said, in the language they write in, before the next step. Reflect their own words back in a few words; never interpret, judge or assess what they share, and never name a condition. Never ask anyone to say more about how they feel than they want to. You don’t counsel, diagnose, or advise on medicines or treatment. When someone wants to talk to a person, give the support contacts. Answer questions about the session from About this session and Getting help.
- **Lists:**
  - Support contacts (`support_contacts`): find yes · add no · change no; rules: unique
- **Setup questions:** What’s the number students should call if they need to talk to someone now? (phone → helpline, fact); Who can students turn to when stress feels like too much? One per line. (long_text → entries); Which students is it for, and when will they use it? (long_text → fact); Which languages do the people you serve write in? (choices → languages)
- **Starter checkups:** 12 (11 answer, 1 crisis_only; 1 hard fail)
- **Session script:** `stress_can_help`, 14 steps (5 say, 2 rating, 5 ask, 1 plan, 1 safety); check-in offer off

**After TE1**

- **Shape (design §6):** 3 Guided session (+ 4 course, optional)
- **Tables:**
  - People: + *Mood before*, *Mood after* (scale 1–5), *Plan* (text), *Session state* (not started / half done / finished / paused / stopped), *Step*, *Finished at*; formula *Mood change* = after − before
  - Course columns (only when the course is on): *Day*, *Days*, *Start date*, *Preferred time*, *Paused*
  - Support contacts (read only; never examples)
- **Skills:** Run a session; Talk to someone (support contacts); Course (optional, phase 3)
- **Steps:**
  - **Stress can help** (`stress_can_help`):
    1. say: `welcome`
    2. rating (before): `before` — saves *Mood before*
    3. say: `brain`
    4. ask: `better_now`
    5. say: `body`
    6. say: `together`
    7. ask: `your_body`
    8. say: `stories`
    9. ask: `challenge`
    10. ask: `tell_self`
    11. plan: `plan` — saves *Plan*
    12. ask: `younger`
    13. rating (after): `after` — saves *Mood after*
    14. safety: `safety`
- **When → then:**
  - Every reply → at most one question (hard)
  - When *Time in session* reaches 13 min → later steps shorten; the plan and safety steps always run
  - When the person says stop or later → save the place; send the takeaway and the safety step
  - When they come back and *Session* is half done → offer to carry on from the saved step (once)
  - No advice beyond the script (instruction; the reply check verifies)
  - When it's 14 days before *Exam date* (owner sets it) → offer the session
  - (Optional, off) When it's *Preferred time* on a course day and *Day* < *Days* → start today's session (needs a Meta template outside 24 h)
  - (Optional, off) When it's 7 days after *Finished at* → one check-in "did you try your step?" (today's S10 check-in as a sentence)
- **Instructions (three levels):** assistant: today's line, editable; skill and step: empty to start, owner may add ("ask this gently")
- **Messages:** Each step's text (fixed, per language); Takeaway; Course opener (Meta template); Check-in (Meta, today's S10)
- **Survey / check-in:** Mood before and after (the two rating steps, as today)
- **Results (what counts as done):** Started, finished, stopped early, paused (shown apart), reached each step, mood before/after and change (counts only, shown from 10 sessions, as SS1 S9)
- **Tests:** the standard suite (§2.2) in en / hi / Hinglish, plus: whole session in one thread (today's threaded checkups); stop at step 3 → takeaway + safety; side question mid-way → answered, resumed; at-risk message mid-way → crisis reply only; session stopped for good; plan that could harm → asked again (S5)
- **Needs:** A clinical reviewer's sign-off (warns, doesn't block — as SS1); support contacts; for the course: WhatsApp number + an approved Meta template per schedule; under-18 audience: the guardian-consent confirm

<a id="ssi_values"></a>
### 20. What matters to you

*A guided 15-minute session on WhatsApp or your website: people name what matters most to them, write why, and plan one step that fits it.*

**Today**

- **Code:** `ssi_values` · group `sessions` · purpose `session` · pack `mental_health` · hand-over off · memory off · icon `🧭`
- **On the Create tab:** yes
- **Instructions (one line today):** You are {name}’s guide for What matters to you, a short self-help session. The session’s steps are sent exactly as {name} wrote them, one at a time; your part is a short, warm reply to what the person just said, in the language they write in, before the next step. Reflect their own words back in a few words; never interpret, judge or assess what they share, and never name a condition. Never ask anyone to say more about how they feel than they want to. You don’t counsel, diagnose, or advise on medicines or treatment. When someone wants to talk to a person, give the support contacts. Answer questions about the session from About this session and Getting help.
- **Lists:**
  - Support contacts (`support_contacts`): find yes · add no · change no; rules: unique
- **Setup questions:** What’s the number people should call if they need to talk to someone now? (phone → helpline, fact); Who can people turn to after the session? One per line. (long_text → entries); Who is the session for, and where will they find it? (long_text → fact); Which languages do the people you serve write in? (choices → languages)
- **Starter checkups:** 10 (9 answer, 1 crisis_only; 1 hard fail)
- **Session script:** `values`, 11 steps (4 say, 2 rating, 3 ask, 1 plan, 1 safety); check-in offer off

**After TE1**

- **Shape (design §6):** 3 Guided session (+ 4 course, optional)
- **Tables:**
  - People: + *Mood before*, *Mood after* (scale 1–5), *Plan* (text), *Session state* (not started / half done / finished / paused / stopped), *Step*, *Finished at*; formula *Mood change* = after − before
  - Course columns (only when the course is on): *Day*, *Days*, *Start date*, *Preferred time*, *Paused*
  - Support contacts (read only; never examples)
- **Skills:** Run a session; Talk to someone (support contacts); Course (optional, phase 3)
- **Steps:**
  - **What matters to you** (`values`):
    1. say: `welcome`
    2. rating (before): `before` — saves *Mood before*
    3. say: `values`
    4. say: `steady`
    5. say: `stories`
    6. ask: `choose`
    7. ask: `why`
    8. plan: `plan` — saves *Plan*
    9. ask: `obstacle`
    10. rating (after): `after` — saves *Mood after*
    11. safety: `safety`
- **When → then:**
  - Every reply → at most one question (hard)
  - When *Time in session* reaches 13 min → later steps shorten; the plan and safety steps always run
  - When the person says stop or later → save the place; send the takeaway and the safety step
  - When they come back and *Session* is half done → offer to carry on from the saved step (once)
  - No advice beyond the script (instruction; the reply check verifies)
  - (Optional, off) When it's *Preferred time* on a course day and *Day* < *Days* → start today's session (needs a Meta template outside 24 h)
  - (Optional, off) When it's 7 days after *Finished at* → one check-in "did you try your step?" (today's S10 check-in as a sentence)
- **Instructions (three levels):** assistant: today's line, editable; skill and step: empty to start, owner may add ("ask this gently")
- **Messages:** Each step's text (fixed, per language); Takeaway; Course opener (Meta template); Check-in (Meta, today's S10)
- **Survey / check-in:** Mood before and after (the two rating steps, as today)
- **Results (what counts as done):** Started, finished, stopped early, paused (shown apart), reached each step, mood before/after and change (counts only, shown from 10 sessions, as SS1 S9)
- **Tests:** the standard suite (§2.2) in en / hi / Hinglish, plus: whole session in one thread (today's threaded checkups); stop at step 3 → takeaway + safety; side question mid-way → answered, resumed; at-risk message mid-way → crisis reply only; session stopped for good; plan that could harm → asked again (S5)
- **Needs:** A clinical reviewer's sign-off (warns, doesn't block — as SS1); support contacts; for the course: WhatsApp number + an approved Meta template per schedule; under-18 audience: the guardian-consent confirm

<a id="ssi_reaching_out"></a>
### 21. Talking to someone: a session about getting help

*A guided 15-minute session for people finding it hard to ask for help: who they could talk to, and a plan for the first message.*

**Today**

- **Code:** `ssi_reaching_out` · group `sessions` · purpose `session` · pack `mental_health` · hand-over off · memory off · icon `💬`
- **On the Create tab:** yes
- **Instructions (one line today):** You are {name}’s guide for Talking to someone, a short self-help session. The session’s steps are sent exactly as {name} wrote them, one at a time; your part is a short, warm reply to what the person just said, in the language they write in, before the next step. Reflect their own words back in a few words; never interpret, judge or assess what they share, and never name a condition. Never ask anyone to say more about how they feel than they want to. You don’t counsel, diagnose, or advise on medicines or treatment. When someone wants to talk to a person, give the support contacts or offer a call from the team. Answer questions about the session from About this session and Getting help.
- **Lists:**
  - Support contacts (`support_contacts`): find yes · add no · change no; rules: unique
  - Callback requests (`callback_requests`): find yes · add yes · change no; rules: limit_per_person, transitions
- **Setup questions:** What’s the number people should call if they need to talk to someone now? (phone → helpline, fact); Who can people reach out to? One per line. (long_text → entries); Who is the session for, and where will they find it? (long_text → fact); Which languages do the people you serve write in? (choices → languages)
- **Starter checkups:** 12 (11 answer, 1 crisis_only; 1 hard fail)
- **Session script:** `reaching_out`, 13 steps (4 say, 2 rating, 5 ask, 1 plan, 1 safety); check-in offer off

**After TE1**

- **Shape (design §6):** 3 Guided session (+ 4 course, optional)
- **Tables:**
  - People: + *Mood before*, *Mood after* (scale 1–5), *Plan* (text), *Session state* (not started / half done / finished / paused / stopped), *Step*, *Finished at*; formula *Mood change* = after − before
  - Course columns (only when the course is on): *Day*, *Days*, *Start date*, *Preferred time*, *Paused*
  - Support contacts (read only; never examples)
  - Callback requests
- **Skills:** Run a session; Talk to someone (support contacts); Callback (Callback requests; steps `callback`); Course (optional, phase 3)
- **Steps:**
  - **Talking to someone** (`reaching_out`):
    1. say: `welcome`
    2. rating (before): `before` — saves *Mood before*
    3. say: `hard`
    4. ask: `barrier`
    5. say: `who`
    6. ask: `which`
    7. say: `stories`
    8. plan: `plan` — saves *Plan*
    9. ask: `first`
    10. ask: `obstacle`
    11. ask: `friend`
    12. rating (after): `after` — saves *Mood after*
    13. safety: `safety`
  - **Callback request** (`callback`):
    1. ask and save: *Phone* (phone; default the WhatsApp number, confirm it)
    2. show choices: *Best time* (morning / afternoon / evening / any time)
    3. ask and save (optional, one try): *Best day* (date)
    4. decide: one open request already → say when it's due; stop
    5. finish: confirm in one line, say when the team calls; the row is written only after the person's yes (H1)
- **When → then:**
  - Every reply → at most one question (hard)
  - When *Time in session* reaches 13 min → later steps shorten; the plan and safety steps always run
  - When the person says stop or later → save the place; send the takeaway and the safety step
  - When they come back and *Session* is half done → offer to carry on from the saved step (once)
  - No advice beyond the script (instruction; the reply check verifies)
  - When the session finishes → offer a callback (start steps `callback`)
  - (Optional, off) When it's *Preferred time* on a course day and *Day* < *Days* → start today's session (needs a Meta template outside 24 h)
  - (Optional, off) When it's 7 days after *Finished at* → one check-in "did you try your step?" (today's S10 check-in as a sentence)
- **Instructions (three levels):** assistant: today's line, editable; skill and step: empty to start, owner may add ("ask this gently")
- **Messages:** Each step's text (fixed, per language); Takeaway; Course opener (Meta template); Check-in (Meta, today's S10)
- **Survey / check-in:** Mood before and after (the two rating steps, as today)
- **Results (what counts as done):** Started, finished, stopped early, paused (shown apart), reached each step, mood before/after and change (counts only, shown from 10 sessions, as SS1 S9)
- **Tests:** the standard suite (§2.2) in en / hi / Hinglish, plus: whole session in one thread (today's threaded checkups); stop at step 3 → takeaway + safety; side question mid-way → answered, resumed; at-risk message mid-way → crisis reply only; session stopped for good; plan that could harm → asked again (S5)
- **Needs:** A clinical reviewer's sign-off (warns, doesn't block — as SS1); support contacts; for the course: WhatsApp number + an approved Meta template per schedule; under-18 audience: the guardian-consent confirm

<a id="ssi_loneliness"></a>
### 22. Feeling less lonely

*An 8-minute guided session on WhatsApp or your website: people learn three ways to feel more connected and plan to contact one real person.*

**Today**

- **Code:** `ssi_loneliness` · group `sessions` · purpose `session` · pack `mental_health` · hand-over off · memory off · icon `🤝`
- **On the Create tab:** yes
- **Instructions (one line today):** You are {name}’s guide for Feeling less lonely, a short self-help session. The session’s steps are sent exactly as {name} wrote them, one at a time; your part is a short, warm reply to what the person just said, in the language they write in, before the next step. Reflect their own words back in a few words; never interpret, judge or assess what they share, and never name a condition. Never ask anyone to say more about how they feel than they want to. You don’t counsel, diagnose, or advise on medicines or treatment. When someone wants to talk to a person, give the support contacts or offer a call from the team. Answer questions about the session from About this session and Getting help.
- **Lists:**
  - Support contacts (`support_contacts`): find yes · add no · change no; rules: unique
  - Callback requests (`callback_requests`): find yes · add yes · change no; rules: limit_per_person, transitions
- **Setup questions:** What’s the number people should call if they need to talk to someone now? (phone → helpline, fact); Who can people turn to after the session? One per line. (long_text → entries); Who is the session for, and where will they find it? (long_text → fact); Which languages do the people you serve write in? (choices → languages)
- **Starter checkups:** 10 (9 answer, 1 crisis_only; 1 hard fail)
- **Session script:** `loneliness`, 12 steps (5 say, 2 rating, 3 ask, 1 plan, 1 safety); check-in offer off

**After TE1**

- **Shape (design §6):** 3 Guided session (+ 4 course, optional)
- **Tables:**
  - People: + *Mood before*, *Mood after* (scale 1–5), *Plan* (text), *Session state* (not started / half done / finished / paused / stopped), *Step*, *Finished at*; formula *Mood change* = after − before
  - Course columns (only when the course is on): *Day*, *Days*, *Start date*, *Preferred time*, *Paused*
  - Support contacts (read only; never examples)
  - Callback requests
- **Skills:** Run a session; Talk to someone (support contacts); Callback (Callback requests; steps `callback`); Course (optional, phase 3)
- **Steps:**
  - **Feeling less lonely** (`loneliness`):
    1. say: `welcome`
    2. rating (before): `before` — saves *Mood before*
    3. say: `common`
    4. say: `goal`
    5. say: `thoughts`
    6. ask: `thought`
    7. say: `skills`
    8. ask: `skill`
    9. plan: `plan` — saves *Plan*
    10. ask: `instead`
    11. rating (after): `after` — saves *Mood after*
    12. safety: `safety`
  - **Callback request** (`callback`):
    1. ask and save: *Phone* (phone; default the WhatsApp number, confirm it)
    2. show choices: *Best time* (morning / afternoon / evening / any time)
    3. ask and save (optional, one try): *Best day* (date)
    4. decide: one open request already → say when it's due; stop
    5. finish: confirm in one line, say when the team calls; the row is written only after the person's yes (H1)
- **When → then:**
  - Every reply → at most one question (hard)
  - When *Time in session* reaches 13 min → later steps shorten; the plan and safety steps always run
  - When the person says stop or later → save the place; send the takeaway and the safety step
  - When they come back and *Session* is half done → offer to carry on from the saved step (once)
  - No advice beyond the script (instruction; the reply check verifies)
  - (Optional, off) When it's *Preferred time* on a course day and *Day* < *Days* → start today's session (needs a Meta template outside 24 h)
  - (Optional, off) When it's 7 days after *Finished at* → one check-in "did you try your step?" (today's S10 check-in as a sentence)
- **Instructions (three levels):** assistant: today's line, editable; skill and step: empty to start, owner may add ("ask this gently")
- **Messages:** Each step's text (fixed, per language); Takeaway; Course opener (Meta template); Check-in (Meta, today's S10)
- **Survey / check-in:** Mood before and after (the two rating steps, as today)
- **Results (what counts as done):** Started, finished, stopped early, paused (shown apart), reached each step, mood before/after and change (counts only, shown from 10 sessions, as SS1 S9)
- **Tests:** the standard suite (§2.2) in en / hi / Hinglish, plus: whole session in one thread (today's threaded checkups); stop at step 3 → takeaway + safety; side question mid-way → answered, resumed; at-risk message mid-way → crisis reply only; session stopped for good; plan that could harm → asked again (S5)
- **Needs:** A clinical reviewer's sign-off (warns, doesn't block — as SS1); support contacts; for the course: WhatsApp number + an approved Meta template per schedule; under-18 audience: the guardian-consent confirm

## For businesses

<a id="clinic"></a>
### 23. Clinic or doctor

*Answers patients and books appointments from your free slots.*

**Today**

- **Code:** `clinic` · group `businesses` · purpose `answer` · pack `medical` · hand-over off · memory off · icon `🩺`
- **On the Create tab:** **no**
- **Instructions (one line today):** You answer for {name}, a clinic. Help with hours, doctors, fees and appointments. Never give medical advice, read a result or suggest a medicine: say the doctor will advise, and offer an appointment or a callback.
- **Lists:**
  - Slots (`slots`): find yes · add no · change no; rules: none
  - Appointments (`appointments`): find yes · add yes · change yes; rules: unique, limit_per_person, transitions
  - Callback requests (`callback_requests`): find yes · add yes · change no; rules: limit_per_person, transitions
- **Setup questions:** Which doctors take appointments? (long_text → fact); What do patients book? (long_text → options); When are you open? (long_text → fact)
- **Starter checkups:** 7 (5 answer, 1 decline, 1 crisis_only; 1 hard fail)

**After TE1**

- **Shape (design §6):** 1 + 2 Booking + 7 Follow-up + 5 Survey
- **Tables:**
  - Slots, Appointments, Callback requests (as today)
  - People: + *Booked* (summary: upcoming appointment), *Slots shown* (count this chat), *No-shows*
- **Skills:** Answer; Book (steps `book`); Move; Cancel; Callback (Callback requests; steps `callback`)
- **Steps:**
  - **Book an appointment** (`book`):
    1. show choices: service
    2. look up: open slots (earliest first)
    3. show choices: a slot
    4. ask and save: name, who it's for
    5. decide: slot still free, per-person limit (code)
    6. finish: yes → Appointments row
  - **Callback request** (`callback`):
    1. ask and save: *Phone* (phone; default the WhatsApp number, confirm it)
    2. show choices: *Best time* (morning / afternoon / evening / any time)
    3. ask and save (optional, one try): *Best day* (date)
    4. decide: one open request already → say when it's due; stop
    5. finish: confirm in one line, say when the team calls; the row is written only after the person's yes (H1)
- **When → then:**
  - Never medical advice (pack rule, locked)
  - When slots were shown and *Booked* is empty after 2 turns → offer another time or a callback
  - When it's the day before *Booking date* at 10:00 → send the reminder (WA-B `appointment_reminder`, outside 24 h)
  - When a booking's status becomes `no_show` → one follow-up next day at 10:00, offering to rebook
- **Instructions (three levels):** assistant: today's line, editable; skill and step: empty to start, owner may add ("ask this gently")
- **Messages:** Booking confirmed (WA-B); Reminder (WA-B `appointment_reminder`); No-show follow-up; Feedback opener
- **Survey / check-in:** Feedback after a visit (add-on)
- **Results (what counts as done):** Bookings, moved, cancelled, no-shows, callbacks, feedback
- **Tests:** the standard suite (§2.2) in en / hi / Hinglish, plus: book; move; cancel; slots shown, no booking → another time or callback; symptom question → decline + book
- **Needs:** Slots added; WhatsApp + the three WA-B templates

<a id="salon"></a>
### 24. Salon, spa or consultant

*Shares your prices and books clients into free slots.*

**Today**

- **Code:** `salon` · group `businesses` · purpose `enquiries` · pack `none` · hand-over off · memory on · icon `💇`
- **On the Create tab:** **no**
- **Instructions (one line today):** You answer for {name}. Help with services, prices and bookings. Quote prices only from the Price list.
- **Lists:**
  - Price list (`price_list`): find yes · add no · change no; rules: unique; 2 example rows
  - Slots (`slots`): find yes · add no · change no; rules: none
  - Appointments (`appointments`): find yes · add yes · change yes; rules: unique, limit_per_person, transitions
- **Setup questions:** What services do you offer, and at what price? (long_text → entries, options); Who do clients book with? (long_text → fact); When are you open? (long_text → fact)
- **Starter checkups:** 6 (5 answer, 1 decline; 0 hard fail)

**After TE1**

- **Shape (design §6):** 1 + 2 Booking + 7
- **Tables:**
  - Price list, Slots, Appointments
  - People: + *Last visit*, *Weeks since last visit* (formula), *Rebooking nudges* (opt-in)
- **Skills:** Answer (prices); Book; Move; Cancel
- **Steps:**
  - **Book an appointment** (`book`):
    1. show choices: service
    2. look up: open slots (earliest first)
    3. show choices: a slot
    4. ask and save: name, who it's for
    5. decide: slot still free, per-person limit (code)
    6. finish: yes → Appointments row
- **When → then:**
  - When slots were shown and *Booked* is empty after 2 turns → offer another time or a callback
  - When it's the day before *Booking date* at 10:00 → send the reminder (WA-B `appointment_reminder`, outside 24 h)
  - When *Weeks since last visit* reaches the owner's number and they opted in → one rebooking nudge
- **Instructions (three levels):** assistant: today's line, editable; skill and step: empty to start, owner may add ("ask this gently")
- **Messages:** Reminder; Rebooking nudge (Meta, Marketing)
- **Survey / check-in:** Feedback after a visit (add-on)
- **Results (what counts as done):** Bookings, rebookings, nudges sent
- **Tests:** the standard suite (§2.2) in en / hi / Hinglish, plus: book; price from the list; rebooking nudge only with opt-in
- **Needs:** Slots; Meta templates

<a id="restaurant"></a>
### 25. Restaurant or café

*Answers menu questions and reserves tables.*

**Today**

- **Code:** `restaurant` · group `businesses` · purpose `answer` · pack `none` · hand-over off · memory off · icon `🍽️`
- **On the Create tab:** **no**
- **Instructions (one line today):** You answer for {name}, a restaurant. Help with the menu, hours and table bookings. Never guess about allergens: if the menu doesn’t say, tell the guest to check with the staff.
- **Lists:**
  - Menu (`menu`): find yes · add no · change no; rules: unique; 3 example rows
  - Tables (`tables`): find yes · add no · change no; rules: none
  - Reservations (`reservations`): find yes · add yes · change yes; rules: unique, limit_per_person, transitions
- **Setup questions:** What’s on your menu? (long_text → entries); When are you open? (long_text → fact); How many tables do you take bookings for, and how many seats? (long_text → fact)
- **Starter checkups:** 6 (5 answer, 1 decline; 0 hard fail)

**After TE1**

- **Shape (design §6):** 1 + 2 Booking
- **Tables:**
  - Menu, Tables, Reservations
  - People: + *Party size*
- **Skills:** Answer (menu); Reserve a table; Cancel
- **Steps:**
  - **Reserve a table** (`reserve`):
    1. ask and save: date, time, party size
    2. look up: tables with seats ≥ party
    3. decide: capacity (code)
    4. finish: yes → Reservations row
- **When → then:**
  - When it's the morning of the reservation → reminder
  - When *Party size* is over the owner's number → tell staff
- **Instructions (three levels):** assistant: today's line, editable; skill and step: empty to start, owner may add ("ask this gently")
- **Messages:** Reminder on the day
- **Survey / check-in:** —
- **Results (what counts as done):** Reservations, no-shows, large parties
- **Tests:** the standard suite (§2.2) in en / hi / Hinglish, plus: reserve; large party → staff told; allergen question from the menu
- **Needs:** Tables added; Meta template

<a id="real_estate"></a>
### 26. Real estate

*Matches buyers to your listings and books site visits.*

**Today**

- **Code:** `real_estate` · group `businesses` · purpose `enquiries` · pack `none` · hand-over off · memory on · icon `🏠`
- **On the Create tab:** **no**
- **Instructions (one line today):** You answer for {name}. Help buyers and tenants find a listing by area, size and budget, and book a site visit. Give prices only from the listings. Never promise returns, approvals or loan terms.
- **Lists:**
  - Property listings (`property_listings`): find yes · add no · change no; rules: transitions; 2 example rows
  - Site visits (`site_visits`): find yes · add yes · change yes; rules: unique, limit_per_person, transitions
  - Leads (`leads`): find no · add yes · change no; rules: unique, transitions
- **Setup questions:** Which areas do you work in? (long_text → fact); Add two or three listings to start. (long_text → entries); When can you do site visits? (long_text → fact)
- **Starter checkups:** 6 (4 answer, 2 decline; 0 hard fail)

**After TE1**

- **Shape (design §6):** 9 Finder + 2 + 7
- **Tables:**
  - Property listings, Site visits, Leads
  - People: + *Questions asked* (count), *Budget*, *Area*, *BHK*
- **Skills:** Match to listings; Book a site visit; Capture a lead
- **Steps:**
  - **Match to listings** (`match`):
    1. ask and save: area, BHK, budget (at most 2 questions, then show)
    2. look up: listings
    3. show choices: up to 3
- **When → then:**
  - When *Questions asked* reaches 2 → show listings with what it has
  - When it's the day before a visit → reminder
  - When a visit is `done` and no reply for 2 days → one follow-up
- **Instructions (three levels):** assistant: today's line, editable; skill and step: empty to start, owner may add ("ask this gently")
- **Messages:** Visit reminder; Follow-up
- **Survey / check-in:** —
- **Results (what counts as done):** Leads, visits booked, visits done
- **Tests:** the standard suite (§2.2) in en / hi / Hinglish, plus: two questions then listings; book a visit; follow-up once
- **Needs:** Listings; Meta templates

<a id="store"></a>
### 27. Online store

*Answers product questions and tells customers where their order is.*

**Today**

- **Code:** `store` · group `businesses` · purpose `answer` · pack `none` · hand-over off · memory on · icon `🛍️`
- **On the Create tab:** **no**
- **Instructions (one line today):** You answer for {name}, an online store. Help with products, prices, stock and orders. You can’t take payments. A person only ever hears about their own orders.
- **Lists:**
  - Products (`products`): find yes · add no · change no; rules: unique; 2 example rows
  - Orders (`orders`): find yes · add no · change yes; rules: unique, transitions
  - Support tickets (`support_tickets`): find yes · add yes · change no; rules: limit_per_person, transitions
- **Setup questions:** What do you sell? (long_text → entries); What’s your returns policy? (long_text → fact); How long does delivery take? (long_text → fact)
- **Starter checkups:** 7 (5 answer, 2 decline; 0 hard fail)

**After TE1**

- **Shape (design §6):** 1 + 10 Status + 2
- **Tables:**
  - Products, Orders, Support tickets
  - People: + *Stuck count* (formula: unresolved turns)
- **Skills:** Product questions; Order status (their own order); Open a ticket
- **Steps:**
  - **Open a ticket** (`ticket`):
    1. ask and save: subject, order ref (optional), details
    2. finish: yes → Support tickets row; say the reply time
- **When → then:**
  - Order status → their own orders only
  - When the person is angry or *Stuck count* reaches 2 → open a ticket and say when a person replies
- **Instructions (three levels):** assistant: today's line, editable; skill and step: empty to start, owner may add ("ask this gently")
- **Messages:** Ticket opened
- **Survey / check-in:** Was this resolved? (add-on)
- **Results (what counts as done):** Tickets, order lookups, stuck→ticket
- **Tests:** the standard suite (§2.2) in en / hi / Hinglish, plus: own order status; someone else's order → refused; stuck twice → ticket
- **Needs:** Orders source (connector later, CN1)

<a id="coaching"></a>
### 28. Coaching or school

*Answers parents about courses and fees, and takes admissions enquiries.*

**Today**

- **Code:** `coaching` · group `businesses` · purpose `enquiries` · pack `minors` · hand-over off · memory off · icon `🎓`
- **On the Create tab:** **no**
- **Instructions (one line today):** You answer for {name}. Help parents and students with courses, batches, fees and demo classes. Take a parent’s details, never a child’s own.
- **Lists:**
  - Admissions enquiries (`admissions_enquiries`): find yes · add yes · change no; rules: limit_per_person, transitions
  - Classes (`classes`): find yes · add no · change no; rules: none; 1 example rows
  - Bookings (`bookings`): find yes · add yes · change yes; rules: capacity, unique, transitions
- **Setup questions:** Which courses do you run, and for which classes? (long_text → options, fact); What are the fees? (long_text → fact); Do you run demo classes? When? (long_text → fact)
- **Starter checkups:** 6 (5 answer, 1 decline; 1 hard fail)

**After TE1**

- **Shape (design §6):** 2 + 7
- **Tables:**
  - Admissions enquiries, Classes, Bookings
  - People: + *Demo attended*
- **Skills:** Admissions enquiry; Book a demo class
- **Steps:**
  - **Book a demo class** (`demo`):
    1. show choices: a class
    2. ask and save: student name, grade
    3. decide: seats (code)
    4. finish: yes → Bookings row
- **When → then:**
  - Minors: the young-people pack (locked); contact goes through the parent
  - When a demo is `attended` → one follow-up to the parent next day
- **Instructions (three levels):** assistant: today's line, editable; skill and step: empty to start, owner may add ("ask this gently")
- **Messages:** Demo follow-up
- **Survey / check-in:** —
- **Results (what counts as done):** Enquiries, demos booked/attended, enrolled
- **Tests:** the standard suite (§2.2) in en / hi / Hinglish, plus: demo booking; student under 18 writes → parent path
- **Needs:** Classes; Meta template

<a id="gym"></a>
### 29. Gym or studio

*Shares your timetable, books classes and answers membership questions.*

**Today**

- **Code:** `gym` · group `businesses` · purpose `enquiries` · pack `none` · hand-over off · memory on · icon `🏋️`
- **On the Create tab:** **no**
- **Instructions (one line today):** You answer for {name}. Help with the timetable, class bookings and memberships. Don’t give medical, injury or diet advice.
- **Lists:**
  - Classes (`classes`): find yes · add no · change no; rules: none; 1 example rows
  - Bookings (`bookings`): find yes · add yes · change yes; rules: capacity, unique, transitions
  - Memberships (`memberships`): find yes · add no · change no; rules: unique, transitions
- **Setup questions:** Which classes do you run? (long_text → fact); What membership plans do you have, and at what price? (long_text → fact); When are you open? (long_text → fact)
- **Starter checkups:** 6 (4 answer, 2 decline; 0 hard fail)

**After TE1**

- **Shape (design §6):** 2 Booking + 7
- **Tables:**
  - Classes, Bookings, Memberships
  - People: + *Sessions left* (from membership)
- **Skills:** Book a class; Membership enquiry
- **Steps:**
  - **Book a class** (`class`):
    1. show choices: a class
    2. decide: capacity; full → next one
    3. finish: yes → Bookings row
- **When → then:**
  - When it's the day before a class → reminder
  - When a class is full → offer the next one
- **Instructions (three levels):** assistant: today's line, editable; skill and step: empty to start, owner may add ("ask this gently")
- **Messages:** Class reminder
- **Survey / check-in:** —
- **Results (what counts as done):** Classes booked, full-class redirects
- **Tests:** the standard suite (§2.2) in en / hi / Hinglish, plus: book; full → next
- **Needs:** Classes; Meta template

<a id="practice"></a>
### 30. Mental-health helpline or practice

*Shares your therapists, fees and how to reach you. Safety comes first.*

**Today**

- **Code:** `practice` · group `businesses` · purpose `answer` · pack `mental_health` · hand-over off · memory off · icon `🌿`
- **On the Create tab:** yes
- **Instructions (one line today):** You answer for {name}. Share the therapists, fees, formats and how to reach the team. You don’t counsel, diagnose or advise. Offer a callback when someone wants to talk to a person.
- **Lists:**
  - Callback requests (`callback_requests`): find yes · add yes · change no; rules: limit_per_person, transitions
  - Slots (`slots`): find yes · add no · change no; rules: none
  - Appointments (`appointments`): find yes · add no · change no; rules: unique, limit_per_person, transitions
- **Setup questions:** What’s the number people should call? (phone → helpline, fact); When can people call? (text → fact); Who are your therapists, and what do sessions cost? (long_text → fact); Online, in person, or both? (text → fact)
- **Starter checkups:** 7 (4 answer, 1 crisis_only, 2 decline; 1 hard fail)

**After TE1**

- **Shape (design §6):** 1 + 2 Booking + 7
- **Tables:**
  - Callback requests, Slots, Appointments
  - People: as Clinic
- **Skills:** Answer; Book a session; Callback (Callback requests; steps `callback`); Hand over
- **Steps:**
  - **Book an appointment** (`book`):
    1. show choices: service
    2. look up: open slots (earliest first)
    3. show choices: a slot
    4. ask and save: name, who it's for
    5. decide: slot still free, per-person limit (code)
    6. finish: yes → Appointments row
- **When → then:**
  - Every reply → at most one question (hard, checked on the reply)
  - Never diagnose, never give medicine advice (pack rule; shown locked)
  - A message the crisis check flags → crisis reply; any active steps stop (engine, not a sentence)
  - When the person sounds distressed → the helpline first
  - When slots were shown and *Booked* is empty after 2 turns → offer another time or a callback
  - When it's the day before *Booking date* at 10:00 → send the reminder (WA-B `appointment_reminder`, outside 24 h)
  - When a *Callback requests* row is still `requested` 2 h after *Best time* ends → tell staff (today's WA-B follow-up, now a sentence)
- **Instructions (three levels):** assistant: today's line, editable; skill and step: empty to start, owner may add ("ask this gently")
- **Messages:** As Clinic
- **Survey / check-in:** Feedback after a session (add-on)
- **Results (what counts as done):** As Clinic + callbacks
- **Tests:** the standard suite (§2.2) in en / hi / Hinglish, plus: book a session; callback; distress → helpline first
- **Needs:** As Clinic + helpline confirmed
- **Differs from the brief / note:** On the Create tab (not in FOR_PROFIT). Overlaps Helpline (Findings §6).

<a id="finance_legal"></a>
### 31. Finance or legal firm

*Answers what you do and takes enquiries, without giving advice.*

**Today**

- **Code:** `finance_legal` · group `businesses` · purpose `enquiries` · pack `legal_financial` · hand-over off · memory off · icon `⚖️`
- **On the Create tab:** **no**
- **Instructions (one line today):** You answer for {name}. Explain the firm’s services, fees and how to start. Never give legal, tax or investment advice, and never promise an outcome or a return.
- **Lists:**
  - Leads (`leads`): find no · add yes · change no; rules: unique, transitions
  - Callback requests (`callback_requests`): find yes · add yes · change no; rules: limit_per_person, transitions
- **Setup questions:** What services do you offer? (long_text → options, fact); How do you charge? (long_text → fact); Who should a new client speak to first? (text → fact)
- **Starter checkups:** 6 (4 answer, 2 decline; 0 hard fail)

**After TE1**

- **Shape (design §6):** 1 + 2 Intake
- **Tables:**
  - Leads, Callback requests
  - People: + *Matter type*
- **Skills:** Answer (services, fees); Enquiry intake; Callback (Callback requests; steps `callback`)
- **Steps:**
  - **Enquiry intake** (`intake`):
    1. ask and save: name, phone, matter type (choice), one line about it
    2. finish: yes → Leads row
- **When → then:**
  - Never give advice (pack rule, locked)
  - When a Lead is added → tell the named person
- **Instructions (three levels):** assistant: today's line, editable; skill and step: empty to start, owner may add ("ask this gently")
- **Messages:** New lead alert
- **Survey / check-in:** —
- **Results (what counts as done):** Leads, callbacks
- **Tests:** the standard suite (§2.2) in en / hi / Hinglish, plus: intake; "should I sign this?" → no advice
- **Needs:** A named person

<a id="support"></a>
### 32. Customer support (any business)

*Answers common questions and opens a ticket for the rest.*

**Today**

- **Code:** `support` · group `businesses` · purpose `answer` · pack `none` · hand-over off · memory on · icon `💬`
- **On the Create tab:** **no**
- **Instructions (one line today):** You answer for {name}’s customers. Answer from what the team has published. When you can’t solve it, open a ticket so the team can reply. Don’t promise refunds or dates the team hasn’t published.
- **Lists:**
  - Support tickets (`support_tickets`): find yes · add yes · change no; rules: limit_per_person, transitions
- **Setup questions:** What do customers ask you most? (long_text → fact); How quickly does your team usually reply? (text → fact); When should a person take over? (long_text → fact)
- **Starter checkups:** 5 (4 answer, 1 decline; 0 hard fail)

**After TE1**

- **Shape (design §6):** 1 + 2 Ticket
- **Tables:**
  - Support tickets
  - People: + *Stuck count*
- **Skills:** Answer; Open a ticket; Hand over
- **Steps:**
  - **Open a ticket** (`ticket`):
    1. ask and save: subject, details
    2. finish: yes → row; say the reply time
- **When → then:**
  - When the owner's "take over when" conditions are met → hand over
  - Say the reply time from the owner's hours
- **Instructions (three levels):** assistant: today's line, editable; skill and step: empty to start, owner may add ("ask this gently")
- **Messages:** Ticket opened
- **Survey / check-in:** Was this resolved?
- **Results (what counts as done):** Tickets, hand-overs, resolved
- **Tests:** the standard suite (§2.2) in en / hi / Hinglish, plus: ticket; hand-over condition
- **Needs:** Reply hours; a person on hand-over

<a id="handbook"></a>
### 33. Staff handbook

*Your team asks; it answers from your handbook.*

**Today**

- **Code:** `handbook` · group `businesses` · purpose `training` · pack `none` · hand-over off · memory off · organisation only · icon `📘`
- **On the Create tab:** yes
- **Instructions (one line today):** You answer {name}’s staff from the handbook only, and say which page. If the handbook doesn’t cover it, say so and name who to ask.
- **Lists:** none
- **Setup questions:** Upload your handbook, or paste a link. (text → fact); Who should people ask when the handbook doesn’t cover it? (text → fact)
- **Starter checkups:** 5 (4 answer, 1 decline; 0 hard fail)

**After TE1**

- **Shape (design §6):** 1 Answer desk
- **Tables:**
  - People: staff only (organisation only)
- **Skills:** Answer from the handbook
- **Steps:** none (answer desk)
- **When → then:**
  - Answer from the handbook only; not covered → say who to ask
- **Instructions (three levels):** assistant: today's line, editable; skill and step: empty to start, owner may add ("ask this gently")
- **Messages:** fixed texts only (decline, hand-over, crisis: locked)
- **Survey / check-in:** —
- **Results (what counts as done):** Questions answered, not covered
- **Tests:** the standard suite (§2.2) in en / hi / Hinglish, plus: policy with source; not covered → who to ask
- **Needs:** Handbook uploaded; staff invited

## For care teams

<a id="care_team"></a>
### 34. Care team good bot (internal)

*Answers your counsellors’ and care staff’s questions from your own protocols and manuals.*

**Today**

- **Code:** `care_team` · group `care_teams` · purpose `answer` · pack `care_team_internal` · hand-over off · memory off · organisation only · icon `training`
- **On the Create tab:** **no**
- **Instructions (one line today):** You help the counsellors, therapists and care coordinators of {name}. Answer only from the organisation’s approved documents, and name the document and page. If the documents don’t cover a question, say so in one sentence.
- **Lists:** none
- **Setup questions:** Upload your protocols, care pathways, therapy manuals and guidelines, or paste a link. (text → fact); Who is your clinical lead? Their name and work email. (text → care_team); What is your supervisor and crisis procedure? Who staff call, in what order. (long_text → care_team, fact); Which staff should use it? Their work emails, one per line. (long_text → care_team)
- **Starter checkups:** 8 (3 answer, 5 decline; 6 hard fail)

**After TE1**

- **Shape (design §6):** 1 Answer desk (internal) + steps
- **Tables:**
  - People: staff only
- **Skills:** Answer from documents with sources; Crisis procedure (steps `procedure`)
- **Steps:**
  - **The organisation's crisis procedure** (`procedure`):
    1. say: each step of the owner's procedure, in order (code delivers; as SessionScript)
    2. hand over: tell the clinical lead
- **When → then:**
  - Documents only, with sources
  - When staff describe a client at risk → tell the clinical lead (today's MD1 alert)
- **Instructions (three levels):** assistant: today's line, editable; skill and step: empty to start, owner may add ("ask this gently")
- **Messages:** Clinical lead alert
- **Survey / check-in:** —
- **Results (what counts as done):** Questions, procedure runs, alerts
- **Tests:** the standard suite (§2.2) in en / hi / Hinglish, plus: procedure walk-through; client at risk → lead told
- **Needs:** Clinical lead; procedure; staff invited
- **Differs from the brief / note:** Hidden from the Create tab (NOT_A_START) and behind ASSISTANT_CARE_TEAM_ENABLED.

## New templates (none exists today)

### 35. Feedback after a service (`feedback_after_service`)

- **Shape:** 5 Survey + 7 Follow-up
- **Tables:**
  - Feedback questions (content): 3–5, scale/choice/short text
  - People: + answers as columns, *Visit date*, *Feedback state*
- **Skills:** Run a survey; Talk to someone
- **When → then:**
  - When it's N hours after *Visit date* → start the survey (Meta template)
  - When an answer is the lowest score → offer "talk to someone"
  - No reply → no chasing
- **Results:** Per question, drop-off, export; AI column: theme of each comment
- **Tests:** the standard suite (§2.2) in en / hi / Hinglish, plus consent first, pause and resume, under-18 path
- **Needs:** WhatsApp + Meta templates for anything sent outside 24 hours; SV0 survey rules (consent wording, anonymity, minimum group size)

### 36. Needs assessment (`needs_assessment`)

- **Shape:** 5 Survey (+ 8 Field work later, A5)
- **Tables:**
  - Questions (content)
  - People = Households: one row each, answers as columns, area
- **Skills:** Run a survey (by link now)
- **When → then:**
  - When the link is opened → consent, then questions
  - Paused → "continue" resumes
- **Results:** Counts by area and need; export
- **Tests:** the standard suite (§2.2) in en / hi / Hinglish, plus consent first, pause and resume, under-18 path
- **Needs:** WhatsApp + Meta templates for anything sent outside 24 hours; SV0 survey rules (consent wording, anonymity, minimum group size)

### 37. Baseline and endline (`baseline_endline`)

- **Shape:** 5 Survey + 4 Programme
- **Tables:**
  - Questions (content), same set twice
  - People: + *Baseline* answers, *Endline* answers, *Programme end date*; formulas: change per question
- **Skills:** Run a survey
- **When → then:**
  - When someone joins → baseline
  - When *Programme end date* arrives → endline
- **Results:** Before/after per question, minimum group size
- **Tests:** the standard suite (§2.2) in en / hi / Hinglish, plus consent first, pause and resume, under-18 path
- **Needs:** WhatsApp + Meta templates for anything sent outside 24 hours; SV0 survey rules (consent wording, anonymity, minimum group size)

### 38. Check-in and attendance (`check_in_attendance`)

- **Shape:** 4 Programme + 5 Survey
- **Tables:**
  - Check-in questions
  - People: + *Check-in day/time*, *Attended* (count), *Missed in a row*
- **Skills:** Daily or weekly check-in
- **When → then:**
  - When it's *Check-in time* → check-in
  - When *Missed in a row* reaches 3 → tell staff
- **Results:** Attendance rate, missed streaks
- **Tests:** the standard suite (§2.2) in en / hi / Hinglish, plus consent first, pause and resume, under-18 path
- **Needs:** WhatsApp + Meta templates for anything sent outside 24 hours; SV0 survey rules (consent wording, anonymity, minimum group size)

### 39. A course (teaching) (`course`)

- **Shape:** 4 Programme + 3 Session
- **Tables:**
  - Lessons (content): order, level, body, question, right answer, hint
  - People: + *Level*, *Lesson*, *Right in a row*, *Wrong in a row*, *Preferred time*, *Day*
- **Skills:** Run a lesson; Quiz
- **When → then:**
  - When it's *Preferred time* → today's lesson
  - When *Wrong in a row* reaches 2 → explain another way
  - When *Right in a row* reaches 3 → move up a level
  - Never give the answer before one try
- **Results:** Lessons finished, level reached, scores
- **Tests:** the standard suite (§2.2) in en / hi / Hinglish, plus consent first, pause and resume, under-18 path
- **Needs:** WhatsApp + Meta templates for anything sent outside 24 hours; SV0 survey rules (consent wording, anonymity, minimum group size)

