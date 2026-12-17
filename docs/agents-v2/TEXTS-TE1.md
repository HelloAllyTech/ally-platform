# TEXTS-TE1: phase 1 words (Stop 5, 10 Dec 2026)

> Every string phase 1 adds or changes, for approval. It follows the mock (`te1/mock/index.html`) screen by screen.
> - **Words:** "good bot" for owners and teams, "bot" for people chatting, never "assistant" (Good Bots, 8 Dec).
> - **Owner screens** are English, like the rest of the admin.
> - **Lines people chatting see** come in English, Hindi (Devanagari) and Hinglish. They need a native reader's check before they ship.
>
> Keys are where the string lives in code. `{…}` is filled by code.

## 1. Create tab (Create new bot)

| Key | Text |
|---|---|
| `create.suggested` | Suggested |
| `create.does.callback` | Takes callback requests |
| `create.does.applications` | Takes applications |
| `create.does.signups` | Takes sign-ups and enquiries |
| `create.does.session` | One {minutes}-minute session |
| `create.does.guides_only` | Answers from your guides only |
| `create.does.passes_on` | Passes on what they don't cover |
| `create.private.anonymous` | Answers aren't kept with names |
| `create.aims.callback` | Aims for a callback |
| `create.aims.application` | Aims for an application |
| `create.aims.registration` | Aims for a sign-up |
| `create.aims.booking` | Aims for a booking |
| `create.aims.enquiry_left` | Aims for an enquiry |
| `create.aims.session_finished` | Aims for a finished session |

Suggested, one per tab:
- Mental health support: Helpline and crisis support.
- Guided sessions: Small steps for low mood.
- Services and community: Services and eligibility.
- Donors and partners: Donors and volunteers.
- For your team: Staff and volunteer onboarding (Staff handbook was deleted on master).

## 2. Setup: Helpline (kept, Stop 4/5 answer 1)

| Key | Text |
|---|---|
| `setup.helpline.books.ask` | Do you also book sessions? |
| `setup.helpline.books.hint` | Say yes if people can book a session with a counsellor through you. We'll add a list of free times and a list of booked sessions. |
| `setup.helpline.books.yes` | We'll add **Free times** and **Booked sessions**. Add your times under What it knows, then Lists. |

It also fixes the one template hint still pointing at "Tools" (Workshops and events; master's deletions removed the other five): "Add each event with its date and seats in Tools, under Events" becomes "Add each event with its date and seats under What it knows, then Lists." 

## 3. Here's what I'll do (Home, after setup and on demand)

| Key | Text |
|---|---|
| `plan.eyebrow.new` | Just set up |
| `plan.eyebrow.later` | How it works |
| `plan.title` | Here's what I'll do |
| `plan.made_from` | Made from **{template}**. This is what it gave your good bot. Change anything here, or tell the copilot. |
| `plan.made_from.none` | Here's what your good bot does now. Change anything here, or tell the copilot. |
| `plan.added` | It added |
| `plan.added.list` | **{list}**, a list. {list line, as the owner reads it} |
| `plan.added.answers` | **{n} setup answers** it now answers from: {short names}. |
| `plan.added.checkups` | **{n} check-up questions** to test it{, including someone at risk}. |
| `plan.added.pack` | **{pack}**, the strictest level for your audience. ({pack} is the pack's full name, e.g. "Mental health safety"; RX1 H5.) |
| `plan.behaves` | How it behaves |
| `plan.rule.chip` | Your rule |
| `plan.fixed.chip` | Always on |
| `plan.fixed.crisis` | When someone is at risk, it gives the crisis reply and stops everything else. |
| `plan.fixed.automated` | It says it's automated, and that it isn't a person or a therapist. |
| `plan.fixed.care_team_alert` | When a client at risk is described, it tells your clinical lead. |
| `plan.aims` | What it aims for |
| `plan.aims.callback.gentle` | A call back, when someone wants to talk to a person. **Gentle:** it offers once after answering, at most twice in a chat, and never when someone is upset. |
| `plan.aims.none` | Nothing in particular: it answers questions. |
| `plan.later` | Later |
| `plan.later.none` | Nothing is sent on its own yet. Reminders and follow-ups come with a later update, and you'll choose them. |
| `plan.not_on` | **Not on yet.** Your rules and the goal are saved, and shown here as they'll work. They start working when Ally turns them on. Until then your good bot works as it does today. |
| `plan.change` | Change something |
| `plan.put_back` | Put it back to the template |

Rules are written as plain sentences from their blanks ("It asks one question at a time."), never as their code.

## 4. Answers: instructions, See the prompt, the raw-value fix

| Key | Text |
|---|---|
| `answers.instructions.help` | For the whole bot. Instructions shape the wording. They can't change your rules or safety: if they disagree, the rule wins. |
| `answers.instructions.elsewhere` | Instructions for one list or step are on its card: |
| `answers.instructions.refused` | This can't be saved: {GR1's reason, as today}. |
| `answers.instructions.rule_wins` | Your rule "{rule}" says otherwise. The rule wins; this instruction won't change it. |
| `answers.prompt.show` | See the prompt |
| `answers.prompt.hide` | Hide the prompt |
| `answers.prompt.help` | What your good bot is given, with your words in place. Ally's parts are locked. |
| `answers.prompt.ally` | Ally |
| `answers.prompt.yours` | Yours |
| `answers.mode.documents_only` | Only its knowledge |
| `answers.mode.documents_only.help` | Declines anything its knowledge doesn't cover. Safest. |
| `answers.mode.documents_and_general` | Its knowledge, then general knowledge |
| `languages.en` / `hi` / `hi-Latn` | English / Hindi / Hinglish |
| `answers.own_rules.count` | {n} rules. |
| `answers.own_rules.open` | See and change them |

The two mode names are the ones the WhatsApp bot page already uses (`answerModeDocs`, `answerModeGeneral`). Only the Good Bots Form, which showed the raw value, changes.

## 5. Your own rules

| Key | Text |
|---|---|
| `rules.title` | Your own rules |
| `rules.intro` | Tell it how to behave: when something happens, what it does. Ally makes sure it does. |
| `rules.not_on` | **Not on yet.** Rules are saved but not used in chats until Ally turns them on. |
| `rules.session` (FX15 N9, on a session bot; approved by Shehbaz 16 Dec) | Rules shape what your good bot says in its own words. A session's steps stay as you wrote them: to make the session shorter, change its steps. |
| `rules.scope.bot` | For the whole bot |
| `rules.scope.list` | For {list} |
| `rules.from_template` | from the template |
| `rules.yours` | yours |
| `rules.on` / `off` | On / Off |
| `rules.turn_off` / `turn_on` | Turn off / Turn on |
| `rules.used` | Used {n} times this week |
| `rules.new` | New rule |
| `rules.add` | + Add a rule |
| `rules.saved` | Saved. Try a chat to see it. |
| `rules.free_text` | Also in your own rules, as you wrote them: |
| `rules.free_text.help` | Rules written in your own words are asked for, not checked. |

**The sentence's words** (registry `owner.sentence`; the blanks are in brackets):

| Entry | Text |
|---|---|
| `when.every_reply` | Every reply: |
| `when.message_arrives` | When a message comes |
| `when.outside_hours` | When a message comes outside your hours |
| `when.person_upset` | When the person seems upset |
| `when.row_added` | When a new [item] is added to [list] |
| `when.row_changed` | When [list]'s [column] changes |
| `when.column_reaches` | When [column] reaches [value] |
| `when.formula_true` | When [worked-out column] is true |
| `when.questions_asked` | When questions asked reaches [n] |
| `then.limit_questions` | ask at most [n] question(s) |
| `then.offer_else` | offer something else |
| `then.ask_detail` | ask for [detail] |
| `then.explain_again` | explain it another way |
| `then.end_politely` | end politely |
| `then.hand_over` | pass the chat to your team |
| `then.tell_staff` | tell [staff member] |
| `then.set_cell` | set [column] to [value] |
| `then.show_support` | give the helpline and support contacts first |
| `then.pause_kindly` | pause kindly |
| `then.offer_callback` | offer a call back |
| `then.stop_offers` | stop offers |
| `then.say_hours_offer_callback` | say when you open, and offer a call back |
| `check.never_diagnose` | Never diagnose or name a condition |
| `check.guides_only` | Answer from your guides only |
| `check.figures_from_sources` | Only use figures you've entered |

**Notes on cards:**

| Key | Text |
|---|---|
| `rules.counter.all` | Enforced in every language it speaks. |
| `rules.counter.some` | Enforced in {enforced}. In {asked} it's asked for, not yet checked: Ally can't yet count questions reliably there. |
| `rules.counter.none` | Asked for, not yet checked: Ally can't yet count questions reliably in {languages}. |
| `rules.upset.late` | If Ally only notices after it has replied, the rule applies from the next reply. |
| `rules.tell_staff.private` | It emails {name}. It won't include what the person said. |

**Save checks** (lints; each with a one-tap fix where there is one):

| Key | Text |
|---|---|
| `lint.upset_protective_only` | **Can't save this.** When someone seems upset, it can only pause kindly, give support contacts, offer a call back, stop offers or end politely. |
| `lint.conflict.limit` | **Two rules disagree.** "{rule A}" stops it before {rule B's when}, so "{rule B}" would never happen. |
| `lint.conflict.limit.fix` | Change to {value} |
| `lint.conflict.keep` | Keep both |
| `lint.collision` | **Two rules do opposite things at the same moment:** "{A}" and "{B}". Choose which one wins. |
| `lint.collision.wins` | {A} wins |
| `lint.anonymous_reveals` | **Can't save this.** Answers here aren't kept with names, so it can't {tell someone who answered / save an answer on the person's details}. It can give support contacts, pause, end politely, or offer a separate call back. |
| `lint.instruction_vs_rule` | Your instruction "{text}" says otherwise. The rule wins. |
| `lint.unreachable` | "{rule}" can never happen: {reason}. |
| `lint.crisis_protected` | Ally always handles someone at risk. No rule can change that. |

## 6. Actions: what it aims for, list cards

| Key | Text |
|---|---|
| `goal.label` | What it aims for |
| `goal.callback.title` | A call back |
| `goal.callback.help` | When someone wants to talk to a person, it offers a call back from your team. |
| `goal.registration.title` / `booking` / `application` / `enquiry_left` | A sign-up / A booking / An application / An enquiry |
| `goal.keen.label` | How keen it is |
| `goal.keen.off` | Off |
| `goal.keen.gentle` | Gentle |
| `goal.keen.active` | Active |
| `goal.keen.off.help` | Off: it only offers when someone asks. |
| `goal.keen.gentle.help` | Gentle: after answering, it offers once. At most twice in a chat, never twice in a row. |
| `goal.keen.active.help` | Active: it offers after answering, asks once more in a different way, and follows up once within a day. At most 3 times in a chat. |
| `goal.keen.active.support` | Active isn't available on support bots: offers stay gentle, and only ever for support. |
| `goal.rules` | It always answers first. It stops offering when someone says no or not now, when they seem upset, or once they've {done it}. |
| `list.from_template` | List · from the template |
| `list.can` | It can {abilities}. |
| `list.ability.find_own` | look up their own {items} |
| `list.ability.find` | look up {items} |
| `list.ability.create` | add one |
| `list.ability.update_own` | change their own |
| `list.ability.never_change` | It **never changes** one. |
| `list.line.label` | How should your good bot use this list? |
| `list.rules.none` | Rules on this list: none yet. |
| `list.rules.add` | Add a rule |

## 7. What it knows: lists, worked-out columns, views, People

| Key | Text |
|---|---|
| `lists.kind.worked_out` | Worked out |
| `lists.kind.summary` | Counted |
| `lists.views` | Views |
| `lists.views.all` | All |
| `lists.views.save` | + Save a view |
| `lists.views.answers_from` | Your good bot answers from this view. |
| `lists.view.coming_up` | Coming up: date is today or later, earliest first. |
| `lists.formula.how` | How {column} is worked out |
| `lists.formula.seats_left` | **Places** minus **registrations** for this event that aren't cancelled. |
| `lists.formula.when` | Ally works it out every time {a linked item} changes. Your good bot can say "{example}" only from this column. |
| `people.title` | People |
| `people.empty.title` | No one here yet |
| `people.empty.body` | People appears when a rule or list needs to remember something about each person, like their preferred time. Each person only ever sees their own details. |
| `people.empty.fixed` | Name, language, WhatsApp and when they last wrote come from your chats. Forget me removes a person's row. |
| `lists.key_reserved` | Names starting with "_" are kept for Ally. Choose another. |

## 8. Put back to the template

| Key | Text |
|---|---|
| `putback.title` | Put back to the template |
| `putback.intro` | Choose what to put back. Everything else stays as you have it. |
| `putback.changed_on` | You changed it on {date}. |
| `putback.changed_to` | You changed it to {value}. |
| `putback.answers` | Your answers |
| `putback.answers.never` | Never put back: they're yours. |
| `putback.now` | Now |
| `putback.template` | From the template |
| `putback.apply` | Put back {n} thing(s) |
| `putback.done` | Put back: {names}. |
| `putback.live` | On a live bot, this waits for Publish changes like any other change. |
| `putback.gone` | The template it came from isn't offered any more, so there's nothing to put back. |
| `undo` | Undo |

`putback.gone` covers the 27 bots on your local data made from templates deleted on master.

## 9. Lines people chatting see

They are needed now because they are declared in phase 1 (`ally-be/src/chatbot/blueprint/person-lines.ts`). They are sent from phase 2 (privacy lines, offers, pause) and phase 3 (course end). Placeholders are filled by code. **Hindi and Hinglish are gender-neutral** ("हम … सकते हैं" / "hum … sakte hain"; Stop 4/5 answer 2).

| Key | English | हिन्दी | Hinglish |
|---|---|---|---|
| `person.privacy.anonymous` | Your answers here aren't kept with your name: we only count them. | यहाँ आपके जवाब आपके नाम के साथ नहीं रखे जाते: हम बस उन्हें गिनते हैं। | Yahan aapke jawab aapke naam ke saath nahi rakhe jaate: hum bas unhe ginte hain. |
| `person.privacy.per_person` | {organisation} keeps your answers so the team can help you. Say "forget me" any time. | {organisation} में आपके जवाब रखे जाते हैं ताकि टीम आपकी मदद कर सके। कभी भी "मुझे भूल जाओ" लिखें। | {organisation} mein aapke jawab rakhe jaate hain taaki team aapki madad kar sake. Kabhi bhi "mujhe bhool jao" likhiye. |
| `person.separate_callback` | This is separate from your answers. | यह आपके जवाबों से अलग है। | Yeh aapke jawabon se alag hai. |
| `person.pause.kind` | Let's stop here. We can carry on whenever you feel like it: just say "continue". | चलिए यहीं रुकते हैं। जब मन करे, हम आगे बढ़ सकते हैं: बस "आगे" या "continue" लिखें। | Chaliye yahin rukte hain. Jab mann kare, hum aage badh sakte hain: bas "aage" ya "continue" likhiye. |
| `person.course.ended` | This course has ended. To start again, send START COURSE. | यह कोर्स ख़त्म हो गया है। फिर से शुरू करने के लिए START COURSE भेजें। | Yeh course khatam ho gaya hai. Phir se shuru karne ke liye START COURSE bhejiye. |
| `person.outside_hours` | We're open {hours}. I can ask the team to call you back. | हम {hours} खुले रहते हैं। हम टीम से आपको कॉल बैक करने को कह सकते हैं। | Hum {hours} khule rehte hain. Hum team se aapko call back karne ko keh sakte hain. |

**Buttons.** Length is counted as WhatsApp counts it: every code point after NFC, combining marks included (addendum A.11).

| Key | English | हिन्दी | Hinglish |
|---|---|---|---|
| `person.button.callback` | Ask for a call back (19) | कॉल बैक माँगें (14) | Call back maangein (18) |
| `person.button.not_now` | Not now (7) | अभी नहीं (8) | Abhi nahi (9) |
| `person.button.register` | Register (8) | रजिस्टर करें (12) | Register karein (15) |
| `person.button.waitlist` | Join the waiting list (21) · WhatsApp: **Join waiting list** (17) | वेटिंग लिस्ट में जुड़ें (23) · WhatsApp: **वेटलिस्ट में जुड़ें** (19) | Waiting list mein judein (24) · WhatsApp: **Waitlist mein judein** (20) |
| `person.button.book` | Book a slot (11) | समय बुक करें (12) | Slot book karein (16) |
| `person.button.leave_course` | Leave the course (16) | कोर्स छोड़ें (12) | Course chhodein (15) |
| `person.button.start_again` | Start again (11) | फिर से शुरू करें (16) | Phir se shuru karein (20) |

Rules:
- Labels have no emoji. Each fits WhatsApp's 20 **in every language**, or has its own WhatsApp short label in that language; the chat page's chips allow 40. Save refuses a label over 20 with no short one (`whatsAppLabelProblem`), and a test checks every built-in label in all three languages.
- **Erase phrase:** `person.privacy.per_person` names the phrase the existing "delete my data" feature (`erase-intent.ts`) recognises in each language: "forget me", "मुझे भूल जाओ", "mujhe bhool jao". A test runs each quoted phrase through `isEraseRequest`.
- **Resume words:** `person.pause.kind` names "continue" in all three, plus "आगे" (Hindi) and "aage" (Hinglish). A test checks each named word resumes a paused run. While a session is *running*, a message that is only "आगे" / "aage" still means skip this step, as in SS1 today (addendum A.10).
- START COURSE stays in Latin script in all three, as a typed command.

## 10. Hindi lines changed to gender-neutral (for the Hindi reader)

Answer 2 at Stop 4/5: "हम … कर सकते हैं" instead of "मैं … सकता/सकती हूँ", in every line TE1 adds (§9) and in these 8 existing lines. The consent and notice wording versions are not bumped: the meaning is unchanged, so no one who has already answered is asked again.

| # | Where | Before | After |
|---|---|---|---|
| 1 | `chatbot/privacy/memory-consent-copy.ts` (consent, adults), hi | क्या मैं आपकी बताई बातें, जैसे आपकी पसंद, याद रख सकता हूँ ताकि अगली बार आपकी मदद कर सकूँ? | क्या हम आपकी बताई बातें, जैसे आपकी पसंद, याद रख सकते हैं ताकि अगली बार आपकी मदद कर सकें? |
| 1 | same, Hinglish | Kya main … yaad rakh sakta hoon taaki agli baar aapki madad kar sakoon? | Kya hum … yaad rakh sakte hain taaki agli baar aapki madad kar sakein? |
| 2 | `memory-consent-copy.ts` (the template notice), hi | मैं आपका नाम और आपकी बताई ज़रूरी बातें याद रख सकता हूँ, … | हम आपका नाम और आपकी बताई ज़रूरी बातें याद रख सकते हैं, … |
| 2 | same, Hinglish | Main aapka naam … yaad rakh sakta hoon, … | Hum aapka naam … yaad rakh sakte hain, … |
| 3 | `chatbot/voice/template-voices.ts` (handbook decline), hi | मैं आपका सवाल कोऑर्डिनेटर को भेज सकता हूँ। | हम आपका सवाल कोऑर्डिनेटर को भेज सकते हैं। |
| 3 | same, Hinglish | Main aapka sawaal coordinators ko bhej sakta hoon. | Hum aapka sawaal coordinators ko bhej sakte hain. |
| 4 | `template-voices.ts` (health-worker decline), hi | … मैं उनसे आपको कॉल करवा सकती हूँ। | … हम उनसे आपको कॉल करवा सकते हैं। |
| 4 | same, Hinglish | … main unse aapko call karwa sakti hoon. | … hum unse aapko call karwa sakte hain. |
| 5 | `chatbot/knowledge/no-answer-reply.ts` (offer a person), hi | अगर आप चाहें, तो मैं टीम के किसी व्यक्ति से जवाब देने को कह सकता हूँ। | अगर आप चाहें, तो हम टीम के किसी व्यक्ति से जवाब देने को कह सकते हैं। |
| 5 | same, Hinglish | Agar aap chahein, to main team ke … keh sakta hoon. | Agar aap chahein, to hum team ke … keh sakte hain. |
| 6 | `debrief/service/debrief-reply.service.ts` (debrief question limit), hi | इस डीब्रीफ़ पर मैं इतने ही सवाल ले सकती हूँ। … आप मुझसे फिर पूछ सकते हैं। | इस डीब्रीफ़ पर हम इतने ही सवाल ले सकते हैं। … आप हमसे फिर पूछ सकते हैं। |
| 7 | `ally-web/.../botPage/copy/hi.ts` (bot page heading) | मैं इनमें मदद कर सकता हूँ | हम इनमें मदद कर सकते हैं |
| 8 | `ally-web/.../helpline-dashboard/.../hi.json` (`fallbackMore`) | अभी मैं इनमें मदद कर सकता हूँ, या सीधे टीम को लिखें। | अभी हम इनमें मदद कर सकते हैं, या सीधे टीम को लिखें। |
| new | `person.outside_hours` (§9), hi / Hinglish | मैं … कह सकता हूँ / Main … keh sakta hoon | हम … कह सकते हैं / Hum … keh sakte hain |

Not changed, and why:
- the Young consent line ("याद रखूँ … कर सकूँ") isn't gendered;
- the owner-facing label "जिन भाषाओं में मैं चैट कर सकता/सकती हूँ" (helpline dashboard settings) is owner text, not a bot line;
- test inputs where a *person* writes "ले सकता/सकती हूँ".
- **One to decide:** the model's own Hindi. ally-ai's knowledge-answer prompt (`app/prompts/agent/system.txt`) shows "मैं मदद कर सकता हूँ" / "main madad kar sakta hoon" as its example of matching the script. Changing it is a Skills Store prompt version, outside phase 1's code; I've left it and ask in the PR.
