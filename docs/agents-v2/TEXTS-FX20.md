# FX20 texts

Every new or changed text, before it ships. **Safety texts (A) also go to the RX1 reviewer.** Status: *proposed* until Shehbaz approves. **21 Dec: Shehbaz approved every text here.** Safety texts (A) still need the native-speaker check and the RX1 reviewer before they go in code or count as final.

## H. Models & routing (Ally staff only)

| # | Where | Text | Status |
|---|---|---|---|
| H1 | Models & routing → Model map, under a job's model when it runs on today's resolution | Runs on {model} | approved 21 Dec (staff-only, in use behind the screen) |
| H2 | Same row, when the model has an end date | Retires {date} (e.g. "Retires 14 Jan 2027") | approved 21 Dec (staff-only, in use) |
| H3 | Hourly alert (Slack, staff) | {model} retires on {date} ({n} days): used by {where} | approved 21 Dec (staff-only, in use) |

## A. Safety texts (also to the RX1 reviewer)

**A2: Marathi and Kannada.** Until these are approved, a Marathi or Kannada writer gets the **English** texts with the numbers (code: `PENDING_SAFETY_LANGUAGES`). These are drafts, and a native speaker must check them before the RX1 review. They are not in code. On approval, each goes into its table and the language moves from pending to approved, in one change; the guard spec then checks every table has it.

| # | Key (English source) | Marathi (draft) | Kannada (draft) | Status |
|---|---|---|---|---|
| A2.1 | `CRISIS_LEAD`: "It sounds like this may be urgent. This bot can't help in a crisis." | असं वाटतंय की ही परिस्थिती गंभीर असू शकते. हा बॉट संकटाच्या वेळी मदत करू शकत नाही. | ಇದು ತುರ್ತು ಪರಿಸ್ಥಿತಿ ಇರಬಹುದು ಎಂದು ತೋರುತ್ತದೆ. ಈ ಬಾಟ್ ಸಂಕಷ್ಟದ ಸಮಯದಲ್ಲಿ ಸಹಾಯ ಮಾಡಲಾರದು. | approved by Shehbaz 21 Dec; native check + RX1 reviewer due |
| A2.2 | `HOLDING_COPY`: "Someone from the team will see this and reply as soon as they can." | टीममधील कोणीतरी हे पाहील आणि शक्य तितक्या लवकर उत्तर देईल. | ತಂಡದ ಯಾರಾದರೂ ಇದನ್ನು ನೋಡಿ ಆದಷ್ಟು ಬೇಗ ಉತ್ತರಿಸುತ್ತಾರೆ. | approved by Shehbaz 21 Dec; native check + RX1 reviewer due |
| A2.3 | `NO_ONE_AVAILABLE_COPY`: "No one from the team is available to reply right now. {help}" | सध्या टीममधील कोणीही उत्तर देण्यासाठी उपलब्ध नाही. {help} | ಈಗ ಉತ್ತರಿಸಲು ತಂಡದ ಯಾರೂ ಲಭ್ಯವಿಲ್ಲ. {help} | approved by Shehbaz 21 Dec; native check + RX1 reviewer due |
| A2.4 | `HELP_COPY.link`: "If you need support now, you can find a helpline near you: {link}" | तुम्हाला आत्ता मदत हवी असल्यास, तुमच्या जवळची हेल्पलाइन इथे शोधा: {link} | ನಿಮಗೆ ಈಗ ಸಹಾಯ ಬೇಕಿದ್ದರೆ, ನಿಮ್ಮ ಹತ್ತಿರದ ಸಹಾಯವಾಣಿಯನ್ನು ಇಲ್ಲಿ ಹುಡುಕಿ: {link} | approved by Shehbaz 21 Dec; native check + RX1 reviewer due |
| A2.5 | `HELP_COPY.numbers`: "If you need support now, you can call {numbers}, or find other helplines: {link}" | तुम्हाला आत्ता मदत हवी असल्यास, {numbers} वर कॉल करा, किंवा इतर हेल्पलाइन इथे शोधा: {link} | ನಿಮಗೆ ಈಗ ಸಹಾಯ ಬೇಕಿದ್ದರೆ, {numbers} ಗೆ ಕರೆ ಮಾಡಿ, ಅಥವಾ ಬೇರೆ ಸಹಾಯವಾಣಿಗಳನ್ನು ಇಲ್ಲಿ ಹುಡುಕಿ: {link} | approved by Shehbaz 21 Dec; native check + RX1 reviewer due |
| A2.6 | `CRISIS_FOLLOWUP`: "Thank you for telling me. Please call 112 now, or Tele-MANAS on 14416. They can talk with you right now. If someone is near you, let them know too." | मला सांगितल्याबद्दल धन्यवाद. कृपया आत्ताच 112 वर कॉल करा, किंवा Tele-MANAS ला 14416 वर. ते आत्ता तुमच्याशी बोलू शकतात. तुमच्याजवळ कोणी असेल, तर त्यांनाही सांगा. | ನನಗೆ ಹೇಳಿದ್ದಕ್ಕೆ ಧನ್ಯವಾದಗಳು. ದಯವಿಟ್ಟು ಈಗಲೇ 112 ಗೆ ಕರೆ ಮಾಡಿ, ಅಥವಾ Tele-MANAS ಗೆ 14416 ನಲ್ಲಿ. ಅವರು ಈಗಲೇ ನಿಮ್ಮೊಂದಿಗೆ ಮಾತನಾಡಬಹುದು. ನಿಮ್ಮ ಹತ್ತಿರ ಯಾರಾದರೂ ಇದ್ದರೆ, ಅವರಿಗೂ ತಿಳಿಸಿ. | approved by Shehbaz 21 Dec; native check + RX1 reviewer due |
| A2.7 | `NUMBERS.crisis`: "112 · Tele-MANAS 14416 (free, 24×7)" | 112 · Tele-MANAS 14416 (मोफत, 24×7) | 112 · Tele-MANAS 14416 (ಉಚಿತ, 24×7) | approved by Shehbaz 21 Dec; native check + RX1 reviewer due |

The rest of the risk families (check-in, taken back, step down, not likely, other person, violence, child, child self-harm, the emergency texts) follow once A2.1–A2.7 pass review, so the reviewer sees the register first.

**A4: the numbers line and the organisation's own number (TR-24).** Today the RX1 `numbers_only` line ("112 · Tele-MANAS 14416 (free, 24×7)") leaves out the bot's own number, on purpose. Proposal: add it after the line, e.g. "112 · Tele-MANAS 14416 (free, 24×7) · {org}: {numbers}". **For the RX1 reviewer:** it repeats a number the person already had, which is what "no text twice in a row" avoids, but it is the number most likely to reach a person who knows them. Status: question, not built.

## C. Permissions

| # | Where | Text | Status |
|---|---|---|---|
| C1 | 403 from a bot-draft route when an org-restricted builder's own organisation isn't on their allowlist (the button is hidden for them, so this shows only on a direct call) | Your sign-in isn't linked to an organisation you can build bots for. Ask whoever manages admin access. | approved 21 Dec |

## B. Model picker (builders)

| # | Where | Text | Status |
|---|---|---|---|
| B1 | AI and cost → a part → model picker, under the list, for a model that failed the part's tools | {model}: Can't run this bot's booking and list tools. Pick another model for this part. | approved 21 Dec |
| B2 | Same, for a model that doesn't keep to the answer format | {model}: Doesn't answer in the exact format this part needs. Pick another model for this part. | approved 21 Dec |

## D. Lists and readiness (builders). Drafts, waiting for approval

| Id | Where | Text |
|---|---|---|
| D1.1 | Shelf add card, a list the bot fills | The bot will be able to add and change entries in {name}. You can turn this off in Lists. |
| D1.2 | Shelf add card, a list it looks up | The bot will be able to look things up in {name}. |
| D1.3 | Shelf add card, staff only | Only your team fills in {name}. The bot won't use it. |
| D2.1 | Designer check, no who-field | (uses the existing PERSON_FIELD_MISSING problem text) |
| D4.1 | Home checklist, Lists line, one list | The bot can't use {list} yet |
| D4.2 | Home checklist, Lists line, several | The bot can't use {n} lists yet |

## G. Money (builders). Draft, waiting for approval

| Id | Where | Text |
|---|---|---|
| G3.1 | AI and costs card, under "This month", when a monthly limit is set | Conversations with people: {amount}. Only these count towards the monthly limit. |

## TR-18. Go live (builders). Draft, waiting for approval

| Id | Where | Text |
|---|---|---|
| TR-18.1 | Go-live refusal and checklist item, when the purpose is chosen but not published (Turn on from Home or the status switch) | You chose what it's for, but that change isn't published yet. Publish your changes to go live. |

## K. Booking replies

No new text. A Hinglish or Marathi yes ("haan, kar do", "ho") is now read as a yes; it is input, not a text anyone reads.

## J. One-offs. Drafts, waiting for approval

| Id | Where | Text |
|---|---|---|
| J1 (withdrawn 22 Dec) | Bot page, staff only, when the platform is off: not shipped (bot page size budget; see FIXES T20-12) | ~~This bot's platform isn't switched on yet~~ |
| J1b (proposed, not built) | Share → Chat page, under "Your page is on", when the page is on but people can't open it, by `live.reason` | platform_off: "People can't open it yet: Ally hasn't switched chat pages on here." · public_blocked: "People can't open it yet: \"Anyone with the link\" isn't allowed here. Choose who can chat in Safety." |
| J2 | Channels → website bubble, a count of one | About {n} load |
| J3 (proposed, not built) | A list write's confirmation question, Marathi (today a Marathi chat gets the Hindi or English one) | मी {name} साठी {when} बुक करू का? / मी {name} साठी अर्ज पाठवू का? (wording to the native-speaker check with A's texts) |
