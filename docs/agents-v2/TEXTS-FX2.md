# FX2 texts: every new or changed fixed text

Stop 2 of `chunk-fx2.md`. Each row: id, where it shows, who sees it, the text. Nothing here ships until approved.

## Part 1

| Id | Fix | Where | Who sees it | Text |
|---|---|---|---|---|
| T1 | M1 | `PUT /v1/chatbots/:id/members` and the home's team list, when an added person is unknown, Ally staff or in another organisation (one answer for all three) | Owner | Some of those people can't be added here. Invite them by email instead. |

### M2: limit replies now end with the crisis lines (approved at Stop 1, 3 Dec)

No new sentences. Each limit reply a customer or invited person can get is its existing sentence, a space, then the crisis block the fixed notices already use (`fixedCrisisInformation`): in India 112 and Tele-MANAS 14416, then the assistant's own confirmed numbers, then findahelpline; elsewhere the assistant's own numbers, then the link. In the person's language. The owner's own limit messages (Try it, setup and checkups at a limit) are unchanged and carry no block (Stop 1, choice 1).

| Id | Limit | Who sees it | English, India assistant with no numbers of its own |
|---|---|---|---|
| T2 | No seat | Invited person, chat page | You don't have a seat on this assistant. Ask {owner} for a seat. If you're in danger, call 112 now. If you're thinking of harming yourself, call Tele-MANAS on 14416 (free, 24×7). Or find a helpline near you at https://findahelpline.com |
| T3 | Seat's monthly messages (only with credits switched off; D1 removes it in Part 2) | Invited person | You've reached this month's messages. Ask {owner} for a Premium seat. If you're in danger, call 112 now. … Or find a helpline near you at https://findahelpline.com |
| T4 | Customer allowance (only with credits switched off; D1 removes it in Part 2) | Customer | This assistant isn't available right now. Please contact {business}: {contact}. If you're in danger, call 112 now. … Or find a helpline near you at https://findahelpline.com |

Hindi and Hinglish: the existing translated sentence (`limit-reply.ts`) followed by the existing translated block (`INDIA_CRISIS_LINES`, `INDIA_AFTER`), e.g. T2 in Hindi: "इस सहायक पर आपकी सीट नहीं है। {owner} से सीट के लिए कहें। अगर आप ख़तरे में हैं, तो अभी 112 पर कॉल करें। … या https://findahelpline.com पर अपने पास की हेल्पलाइन खोजें".

Unchanged and already carrying the block: the empty-budget notice ("This assistant can't reply right now. …"; M10 changes its sentence in Part 2), the paused page, and the not-on-the-list refusal.

When the classifier says at risk or an emergency on any of these turns, the person gets the existing fixed crisis or emergency reply instead: no new text.

## Part 2

### D2 and D4: who sees and moves money (decided 3 Dec)

| Id | Where | Who sees it | Text |
|---|---|---|---|
| T5 | Plan and credits, for anyone who doesn't pay (API refusal and the page) | People an owner added | Plan and credits is for the person who pays for these assistants. |
| T6 | An assistant's budget, asked for by an editor, responder or viewer (API; the screen shows nothing) | – | Only this assistant's owners can see its budget. |
| T7 | A co-owner trying to set or top up a budget, or per-person limits | Co-owner | Only {creator} can change this assistant's budget. Ask {creator} to add more. |
| T8 | Beside the budget status a co-owner sees | Co-owner | Ask {creator} to add more. |
| T9 | When the creator's name is unknown, in T7 and T8 | Co-owner | the person who created this assistant |
| T18 | Budget and limits, a co-owner's hint | Co-owner | What is set aside pays for people's conversations with this assistant. |
| T19 | The status words (Running low = under 20% of what's set aside left) | Co-owner | Enough · Running low · Used up |
| T20 | After the status word | Co-owner | There's enough set aside for people's conversations. / Less than a fifth of what was set aside is left. / Nothing is left. People who message it see a fixed notice with crisis information. |

### D3: Ally admins' credit tools

| Id | Where | Text |
|---|---|---|
| T10 | Reverse, on anything but a grant or a renewal | Only a grant or a monthly renewal can be reversed. |
| T11 | Reverse, nothing left of the grant | This grant has already been reversed in full. |
| T12 | Reverse, free balance $0 | Nothing of this grant is unused: the free balance is $0. Lower a budget first, or use an adjustment. |
| T13 | Suspend, already suspended | This account is already suspended. |
| T14 | Resume, not suspended | This account isn't suspended. |
| T15 | Renewal, bad day | Choose a day from 1 to 31. In shorter months it renews on the last day. |
| T16 | Stop renewal, none running | This account has no monthly renewal running. |
| T17 | The builder's grant history, beside a renewal | Monthly top-up from Ally |
| T21 | Note field on every tool | Note (why; Ally only) |
| T22 | Grant and Reverse, optional field | Reason the builder sees (optional) |
| T23 | Under T22 | Builders never see the note above. Without a reason here, their history says it was added by Ally. |
| T24 | Account card, active | Active: this builder can build, test, and their assistants can answer. |
| T25 | Account card, suspended | Suspended: nothing is spent. Their assistants show a notice with crisis information instead of answering. |
| T26 | Buttons | Suspend account · Resume account |
| T27 | Confirm, suspend | Suspend this account? Building, testing and every assistant's replies stop until you resume it. Crisis replies still go out. |
| T28 | Confirm, resume | Resume this account? Its assistants answer again. |
| T29 | Done | Suspended. · Resumed. |
| T30 | Renewal card title, none | Monthly top-up · No monthly top-up. |
| T31 | Renewal card, running | Tops the free balance back up to {amount} on day {day} each month. Next: {date}. |
| T32 | Renewal fields | Top the free balance up to ($) — What is set aside for assistants is not touched. · Day of the month — 1 to 31. In shorter months it tops up on the last day. |
| T33 | Renewal buttons | Start monthly top-up · Save changes · Stop monthly top-up |
| T34 | Confirm, renewal | Top this builder's free balance back up to {amount} on day {day} each month? |
| T35 | Confirm, stop | Stop the monthly top-up? Nothing more is added. |
| T36 | Done | Saved. Next top-up: {date}. · Stopped. |
| T37 | Reverse, the quote | Takes back {amount}: the unused part ({left} of this grant left, {free} free balance). |
| T38 | Reverse, confirm | Take back {amount} from this builder? |
| T39 | Reverse, done | Reversed {amount}. |
| T40 | Grant history kinds | Reversed · Monthly top-up |

### M8

The builder's own grant history shows "Ally" in the By column and only the reason Ally chose to give them (T22), never Ally's own note or a staff name. No other new text.

### M10 and M9

| Id | Where | Who sees it | Text |
|---|---|---|---|
| T41 | Empty budget or a suspended account (engine; the chat page's own copy too). Replaces "This assistant can't reply right now." | Customers and invited people | This assistant isn't available right now. Please contact {organisation}: {contact}. *(then the crisis lines, as T2)*. With no contact in its sources: "…Please contact {organisation} directly." The organisation's own phone or email only, never a helpline. Hindi: "यह सहायक अभी उपलब्ध नहीं है। कृपया {organisation} से संपर्क करें: {contact}।" |
| T42 | Inviting someone with no login, or Ally staff (one answer for both). Replaces T-UX2 "There's no Ally login…" and "That's an Ally staff account…" at invite time | Owner | This person can't be invited. If they should help, ask your Ally contact to add them, then invite them again. |

### D1 and M3: only limits that are checked are shown

| # | Where | Who sees it | Text |
|---|---|---|---|
| T43 | Ally admin → a user → Spend, with credits on, in place of the cost cap and its controls | Ally staff | The cost cap isn't checked while credits are on. Credits and each assistant's budget limit spending instead: see Credits. |

With credits on, Plan and usage, Share → People and Ally admin → a user → Plan no longer show the monthly usage allowance, setup and checkup runs, customer conversations, or each place's monthly messages (and their 80% alerts). Places themselves are shown whenever the plan needs them. The texts are unchanged; they come back with credits off.

### R1–R5

| # | Where | Who sees it | Text |
|---|---|---|---|
| T44 | `PATCH v1/chatbots/:id` with `persona.systemPrompt` or `persona.tone` (API only; no screen sends them) | API callers | Instructions and tone are changed on the assistant's page, where they're checked before customers see them. |

R1 removes the Try it button (and the `?tryIt=1` link) for viewers and responders; no new words.

### Low-budget banner (Stop 3, answer 3)

| # | Where | Who sees it | Text |
|---|---|---|---|
| T45 | The creator's assistants list, one line per assistant whose budget is under a fifth left or used up | The creator only | Running low: "{assistant} is running low: {left} left of {set aside}." Used up: "{assistant} has used its budget, so people who message it get a short notice instead of an answer." Then "You have {free} free to move to it." (or "Ask Ally for more credits." with nothing free) and the link "Top it up" (its Settings, where the budget is). |

The email at 50%, 80% and 95% of an assistant's budget already goes to the creator (`CreditWarningService`, unchanged).

### M23: two new usage kinds

| # | Where | Who sees it | Text |
|---|---|---|---|
| T46 | Costs (Ally admin) and Credits (the creator), the names of the two new kinds | Ally staff; the creator | Costs: "Document reading", "Voice note transcription". Credits: "Reading your documents", "Voice notes" (under Setting up and Conversations in the chart). |

### §6: one set of words

The words, applied to the owner's and Ally staff's credits and plan screens and the two credit emails:

- **assistant**, never "chatbot", in anything a person reads (code names and keys stay).
- **credits** for money; **free balance** for what the creator has not set aside; **budget** for what is set aside for one assistant.
- **seats** for places for invited people; **team** for owners, editors, responders and viewers.
- **creator**: the one who pays (only they move money and see dollars); **owner**: a role on the team (co-owners included).

| # | Where | Who sees it | Text |
|---|---|---|---|
| T47 | The account menu's two tabs and the plan page title. Replaces "Plan and credits" and "Plan and usage", which read as the same thing | Creators and builders | "Credits" (money: free balance, budgets, grants) and "Plan and seats" (the plan, its publish limit and seats; nothing about usage with credits on, D1). The Credits page title is "Credits", and a non-payer reads "Credits are for the person who pays for these assistants." The plan page intro: "Your plan, how many assistants it can have on, and places for the people you invite. Ally sets plans and places for now." |
| T48 | `/assistants-admin` for someone with none of the staff grants. Replaces "You don't have access to any part of Assistants admin" and the line naming the grants | Owners who follow a link there | This page is for the Ally team. |
| T49 | Every "chatbot" in the Credits page, an assistant's Budget and limits, Ally admin → Credits, and the two credit warning emails | Creators, co-owners, Ally staff | "assistant" (with "an assistant's"), e.g. "Set aside for assistants", "By assistant", "Move an assistant's budget", "your assistants keep answering from their own budgets". |

### Part 3

| # | Where | Who sees it | Text |
|---|---|---|---|
| T50 | Ally admin → Credits, a grant or adjustment under a cent or over a million (M14) | Ally staff | "Give an amount in whole cents, like 20 or 20.50." / "Give an amount up to $1,000,000 at a time." A missing note now says "Add a note saying why." first. |
| T51 | Try it and owner-side work (setup, checkups, site reading) when the free balance can't cover the run (M19). Replaces "Your free balance is used up, so the test chatbot cannot answer…" and "This needs AI credits…" | Creators | Your free balance is too low for this. Contact Ally to add credits. (Setup's own copy ends "…, then try again.") |
| T52 | Plan and seats, over the plan's number after a downgrade (M20). Replaces "Free · 4 assistants on" | Creators | {plan} · {n} assistants on, more than this plan's {max}. They keep running; to turn on another, turn one off first or ask Ally to upgrade. |
| T53 | Costs, per customer (M18) | Ally staff | "1 conversation, 1 message this month" (singular when one). |
| T54 | Owner-run refusal with no billing account (§6 word) | Creators | This assistant has no billing account yet, so this cannot run. Ally will set one up. |

