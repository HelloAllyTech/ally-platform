# CR4 texts: every new or changed fixed text

Stop 2 of `chunk-cr4.md`. Each row gives an id, where the text shows, who sees it, and the text.

**Approved (Shehbaz, 4 Dec 2026) with one change:** C1 reads "You've used your share for this assistant. Please ask {organisation} to add more.", Hindi and Hinglish to match (below). Also decided: E2 stays, at most one email a day per assistant with the names batched; the chat-page bar is amber under 20%, always with the percentage written beside it.

Words follow FX2 §6: assistant, never chatbot; credits, free balance and budget; creator and owner. Two words are new:

- **Share:** an invited person's equal part of the budget.
- **Pool:** the part of the budget kept for everyone else.

People never see dollars. Their share shows as a percentage. Only the creator sees dollar amounts (D2).

## 1. People who chat (engine and chat page)

Every reply below is its sentence, then the pack's crisis lines, exactly as FX2's T2 adds them: in India 112 and Tele-MANAS 14416, then the assistant's own confirmed numbers, then findahelpline; elsewhere the assistant's numbers, then the link. Each is in the person's language.

The crisis check still runs first (M2): the keywords, then the classifier. When either says the person is at risk or it's an emergency, they get the existing crisis or emergency reply instead, and none of these texts is sent.

| Id | When | Who sees it | English |
|---|---|---|---|
| C1 | An invited person has used their share | Invited person (chat page, WhatsApp) | You've used your share for this assistant. Please ask {organisation} to add more. |
| C2 | A visitor reaches the per-visitor cap set per day | Public page visitor, WhatsApp number not on the list, someone in through an organisation entry | You've reached today's limit for this assistant. Please try again tomorrow, or contact {organisation}: {contact}. |
| C3 | A visitor reaches the per-visitor cap set per month | Same as C2 | You've reached this month's limit for this assistant. Please try again next month, or contact {organisation}: {contact}. |
| C4 | The pool is used up, or the whole budget is (unchanged FX2 T41, listed so the set is complete) | Visitors; invited people when the budget itself is empty | This assistant isn't available right now. Please contact {organisation}: {contact}. |

**C2, C3 and C4 with no contact in the assistant's sources:** the sentence ends "…, or contact {organisation} directly." (C2, C3) or "…Please contact {organisation} directly." (C4). Only the organisation's own phone or email is used, never a helpline (FX2 M10).

**{organisation}:** the business name used in C4 (`{business}` in `limit-reply.ts`), falling back to "the business".

**Hindi:**
- C1: आपने इस सहायक के लिए अपना हिस्सा पूरा इस्तेमाल कर लिया है। कृपया और जोड़ने के लिए {organisation} से कहें।
- C2: आप आज के लिए इस सहायक की सीमा तक पहुँच गए हैं। कृपया कल फिर कोशिश करें, या {organisation} से संपर्क करें: {contact}।
- C3: आप इस महीने के लिए इस सहायक की सीमा तक पहुँच गए हैं। कृपया अगले महीने फिर कोशिश करें, या {organisation} से संपर्क करें: {contact}।

**Hinglish:**
- C1: Aapne is assistant ke liye apna hissa poora use kar liya hai. Please aur add karne ke liye {organisation} se kahein.
- C2: Aap aaj ke liye is assistant ki limit tak pahunch gaye hain. Please kal phir try karein, ya {organisation} se contact karein: {contact}.
- C3: Aap is mahine ke liye is assistant ki limit tak pahunch gaye hain. Please agle mahine phir try karein, ya {organisation} se contact karein: {contact}.

### The chat page: your own share (invited people only)

The line is small and sits under the header. It shows only to a signed-in invited person, and never to visitors, who have no share.

| Id | When | English | Hindi |
|---|---|---|---|
| C5 | Share left, rounded down to a whole percent | {pct}% of your share left | आपके हिस्से का {pct}% बाकी है |
| C6 | Under 1% left but not used up | Less than 1% of your share left | आपके हिस्से का 1% से कम बाकी है |
| C7 | Used up: the line is replaced by C1's sentence, without the crisis lines (the reply that stopped them carries those) | You've used your share for this assistant. Please ask {organisation} to add more. | as C1 |

A thin bar beside C5 shows the same percentage, always with the percentage written beside it. It is amber under 20% and empty at 0.

## 2. The creator (builder)

### The account menu and the Credits page

| Id | Where | Text |
|---|---|---|
| B1 | Account menu: one tab, "Credits". Replaces "Credits" + "Plan and seats" (FX2 T47); the plan tab is removed | Credits |
| B2 | Credits page intro. Replaces the intro and the "Plan and usage" link | Your free balance pays for building and testing. Each assistant has its own budget, which pays for people's conversations with it. |
| B3 | Credits page, the list of budgets: a line under each assistant's amounts | {n} invited people share {invitedPart}; {poolPart} is kept for everyone else. — or, with nobody invited: Everyone who messages it draws from the whole budget. |

### An assistant's Settings: "Budget and sharing" (replaces "Budget and limits")

| Id | Where | Text |
|---|---|---|
| B4 | Section title | Budget and sharing |
| B5 | Hint under the title. Replaces "Credits you set aside pay for…" | The budget pays for people's conversations with this assistant. It's shared equally among the people you invited, and the pool is kept for everyone else. Building and testing use your free balance instead. |
| B6 | The pool field's label | Kept for everyone else (pool) |
| B7 | The pool field's hint | Public chat page visitors, WhatsApp numbers that aren't on your list, and people who come in through an organisation draw from the pool. The people you invited never do. |
| B8 | Under the pool field when nobody is invited (the field is locked at 100%) | Nobody is invited by name, so everyone draws from the whole budget. |
| B9 | Under the pool field when there's no way in but your list (default 0%) | Only the people you invited can reach this assistant, so nothing needs to be kept for anyone else. |
| B10 | Each invited person's share, under the pool field | Each invited person's share: {share} ({n} people). It changes as soon as you add or remove someone. |
| B11 | Per-visitor cap: label, hint and period choices | Limit per visitor (optional) · The most one visitor can use from the pool. Leave it empty for no limit. · a day · a month |
| B12 | Save button and confirmation | Save sharing · Saved. |
| B13 | Validation | Enter a percentage from 0 to 100. · Enter $0 or more, or leave it empty for no limit. |
| B14 | "Who has used how much" heading and its columns. People show by name with a percentage, never dollars. Totals are in dollars. | Who has used how much · Person · Share used |
| B15 | A person's row | {name} — {pct}% used · or — Used up |
| B16 | The pool row and the total | Everyone else (pool): {used} of {pool} · Total used: {used} of {setAside} |
| B17 | No one has chatted yet | Nobody has used it yet. |
| B18 | Someone removed from the list who had spent part of their share (a note under the table) | When someone is taken off the list, what they didn't use is shared among the people still on it. |

Unchanged: the set-aside and top-up controls (with their copy), the co-owner status words (FX2 T18–T20) and the low-budget banner (FX2 T45).

**Removed:** "Limit per person" with its daily, weekly and monthly fields (the old `userLimits`). The equal share and the per-visitor cap replace it.

### Emails to the creator

| Id | When | Subject | Body |
|---|---|---|---|
| E1 | The budget reaches 100% (new; 50, 80 and 95% are unchanged) | "{assistant}" has used its budget | "{assistant}" has used all of the budget you set aside for it ({setAside}). People who message it now get a short notice with crisis information instead of an answer. Add credits from your free balance in its Settings → Budget and sharing, or contact Ally for more credits. |
| E2 | An invited person reaches their share. Once per person per top-up, at most one email a day per assistant (later ones that day are listed together in the next) | Someone has used their share of "{assistant}" | {names} used their share of "{assistant}". They now get a short notice instead of an answer. Adding credits to its budget gives everyone more. |

Neither email gives the person's dollar amount. E1 gives only the creator's own totals.

### Who can use it (the home and onboarding)

| Id | Where | Text |
|---|---|---|
| B19 | Under the invite box. Replaces the seat summary, "last place" and "no places left" lines, and the "no seat" badge | Each person you invite gets an equal share of this assistant's budget. |

**Removed (no replacement):**
- Onboarding Share's "This uses {n} of your {max} assistants" and the publish-limit refusal ("{plan} publishes up to {max} assistants. Ask Ally about Pro.").
- Settings → Team's seats.
- The Plan and seats page and its nav item.
- The builder home's plan alerts.

## 3. Ally admin

| Id | Where | Text |
|---|---|---|
| A1 | The Pricing section's list. Replaces "Plans & seats" and "Change a plan or add seats" | *(removed; Models, Costs and Credits stay)* |
| A2 | Launch → Money → `assistant_credits` → "When off". Replaces "Old limits apply exactly (plans, seats, spend cap)…" | Nothing limits spending: assistants answer everyone and spend is still recorded. The 50, 80, 95 and 100 percent warning emails stop. Don't switch this off in production. |
| A3 | Its note. Replaces "Off in production until the row exists." | On everywhere unless this row says off. A missing row means on. Takes effect within 30 seconds. |
| A4 | A user's page. The Plan and Spend tabs are removed; Credits (D3) stays | *(removed)* |
| A5 | Costs: plan margins are removed | *(removed)* |

## 4. The API (no screen shows these)

| Id | Where | Text |
|---|---|---|
| X1 | `PUT v1/me/credits/chatbots/:id/sharing` with a bad pool or cap | as B13 |
| X2 | The same, by anyone but the creator (D4) | Only {creator} can change this assistant's budget. Ask {creator} to add more. *(FX2 T7, reused)* |

The removed routes (`v1/me/plan`, seats, publish-use, the plans and spend-cap admin routes) answer 404 like any unknown route. There is no new text.

## Not changed

- Every crisis reply, and when it is sent.
- The paused page and the not-on-the-list refusal.
- Owner-side refusals (T51, T54).
