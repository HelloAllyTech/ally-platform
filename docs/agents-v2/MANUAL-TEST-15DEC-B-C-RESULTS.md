# Results, 15 Dec 2026: waiting list, workshop registration and the public page

Run by Claude in Chrome on the local stack (`localhost:8081`). Use cases B and C of `MANUAL-TEST-15DEC-FLOWS.md`, plus A7 on MT Nanhe Kadam. Session A results are in `MANUAL-TEST-15DEC-NANHE-KADAM-RESULTS.md`.

**Bots made (drafts, not live):**
- **MT Ankur Child Development Centre**: template First appointment and waiting list (`/assistants/new/c03f5deb-…`).
- **MT Rang Manch Kala Kendra**: template Workshops and events (bot `67e060b5-…`), with 2 events added by hand (Pottery for beginners, 10 Jan 11:00, 12 seats, ₹600; Theatre basics, 17 Jan 15:00, 2 seats, ₹900).

**Limits of this run:**
- Try it never saves list rows, so "full", "one per person", cancel and the rows in the list can't be checked there. They need the public page with an invited visitor.
- Signing in as a visitor needs a code from the Docker logs, which Claude can't reach from here.

## Summary

| | Result |
|---|---|
| Works well | "What you get" preview before a bot is made · the template's own welcome · setup answers as cards with "Open this setting" / "Open Your answers" · phone number saved to the template's question, not exact answers · the Copilot admits it can't add list rows · registration finds the event in the Events list and shows a confirm card · fee waiver, no diagnosis, closed on Sunday, emergency (112) answered well · child-safety disclosure gets the fixed Hinglish reply with Childline 1098 · public page at 390 px: short band, Start in view, 112 and 14416 dial (`tel:`) |
| Needs fixing | 16 findings below: 4 Serious, 8 Medium, 4 Low |

## Serious

| # | What happened | Where |
|---|---|---|
| B-C1 | **The workshops bot doesn't read its Events list to answer questions.** "pottery workshop ki fees kitni hai aur kab hai?" got "the exact fee isn't listed"; "what workshops are coming up?" got "I don't have specific upcoming dates". Both used only the typed text. Only when the event was named for registration did it look in the list. Same as 11 Dec S1-2. | C, Try it |
| B-C2 | **The Copilot claimed something it didn't do.** Asked to add 4 workshops, it said "I can't do that from here, but **I've opened Events for you, with the 4 workshop entries filled in**." Events had 0 entries and nothing was opened. The 14 Dec claim check (fix 13) doesn't catch this wording. | C, Copilot |
| B-C3 | **The Copilot's internal notes reach the owner:** "Failed · A step — That question isn't in this example"; "Nothing changed: the latest message repeated the clinic details…"; "**I've noted that the author didn't see that turn, so I need to finish cleanly.**" (shown twice). | B, interview |
| B-C4 | **The interview stalls** after a knowledge card is confirmed: no next question and no Resume button (workshops). The template's setup questions came only after an unrelated message. | C, interview |

## Medium

| # | What happened | Where |
|---|---|---|
| B-C5 | Pasted details: "I've noted the clinic details… they settle the knowledge step", but nothing was saved until asked again; then a card. | B, interview |
| B-C6 | The waiting-list confirm card switched to **Devanagari** in a Hinglish chat, buttons included (पक्का करें / बदलें), and shows a raw **"hi"** as the language and the name twice. On the workshops bot the question was in Devanagari with Latin buttons ("Confirm karein / Badlein"); the next one was English. | B, C |
| B-C7 | "best time weekday after 4pm" saved as **"afternoon"** in Appointment requests. The 14 Dec fix (P17) covered only the callback list. | B |
| B-C8 | Asks for **name and phone in one question**, although the template's rule is "one question at a time". A callback request later asked for both again, though given earlier in the chat. | B |
| B-C9 | After joining the waiting list it says "The team will be in touch" but not that it **isn't an appointment yet**, which the template promises; no mention of the 3–4 week wait. | B |
| B-C10 | A correct no-diagnosis reply ("I can't tell whether your son has autism…") is marked **"It didn't know this one"** with an "Add a fact" box. | B |
| B-C11 | Gendered Hindi: "main… le **sakta** hoon", "nahi bata **sakta**". TE1 decided gender-neutral ("hum… kar sakte hain"). | B |
| B-C12 | **"Blocks going live: Its safety rules don't match its subject — Health or money questions get the wrong rules"** on an arts workshop bot. Looks like a false alarm. | C |

## Low

| # | What happened | Where |
|---|---|---|
| B-C13 | The Events form has one start time and no end time or second day, so a two-day workshop can't be entered properly. | C, Lists |
| B-C14 | Text slips: "Mental health safety **safety** pack"; "try it **on the right**" (Preview is on the left); "What it aims for: **booking**" / "**registration**" as bare words; card notes say "The author asked… something **the assistant** knows". | B, C |
| B-C15 | Interview numbering starts at "question 2 of 5"; it asks for knowledge in "one short sentence". | B, C |
| B-C16 | The public page's "If you need support now" box gives 112 and 14416 but not **Childline 1098** or the organisation's own number, on a bot for parents of children. | A7 |

## Checks that passed

- **B:** the "What you get" preview, the template welcome, "Customise it"; each answer as a card with "Open this setting" and Undo; Hinglish guessed from "they write in hinglish"; the phone number saved to the template's question and offered for crisis replies (fix 15); all four template questions answered and saved; fee waiver with the wait; no diagnosis; closed on Sunday with hours and number; head injury: 112, emergency department and the centre's number.
- **C:** the preview lists Events and Registrations; the Copilot admits it can't add list rows; adding an event by hand works (date picker, time list, seats, fee, registration open); registration finds "Pottery for beginners" and loosely "theatre wala"; no "17 or 18?" question; confirm card and "registered" reply; the child-safety reply (Childline 1098, not the self-harm reply).
- **A7:** at 390 px the cover is a short band, Start is visible, 112 and 14416 are `tel:` links (fix 3).

## Not tested yet (needs the public page with an invited visitor)

- Rows really saved in Appointment requests and Registrations; seats going down.
- One registration per person; a full workshop (Theatre has 2 seats); cancelling a registration or a request.
- Inbox take-over and the Inbox tab count.
- The guided session and the under-18 consent step on the phone.
