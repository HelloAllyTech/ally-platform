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
