# FX1: new and changed fixed texts (Part 1 approved; Part 2 waiting)

Every fixed text FX1 Part 1 adds or changes, in one place (brief stop 2). **Approved by Shehbaz on 3 Dec 2026**, with one change (the Hinglish line outside India, applied below). The texts are copied from the code word for word, and each file is marked `COPY: approved`:

- `ally-be/src/chatbot/engine/fact-sources.ts`: the source a "What we learned" passage is cited by (N1)
- `ally-be/src/chatbot/engine/safeguarding.ts`: the child-protection line in Hinglish (N3, N5)
- `ally-be/src/chatbot/service/chatbot-audience.service.ts`: the refusal for an outside email (N4)
- `ally-web/.../pages/Credits/copy.ts` (`ACCESS_COPY.list.outside`): the access list's row status (N4)

**Prompt changes in Part 1: none.** N1 needed no prompt change. The fix is in code: the citation is mapped to the fact's own source, and marker numbers are recovered from the answer's text. Prompt changes for N12/F15 and F9 come with Part 2, in this file's Part 2 section, each with its before, after and Skills Store key.

## 1. Where an answer says it came from (N1)

A passage from "What we learned" is cited by its fact's own source: the web page's title and address, or the uploaded file's name and page, both as setup showed them. Only a fact with no source of its own (the owner typed it, or no fact matches the passage) gets the generic label. The same applies to the owner's notes.

| Constant | Text | Status |
|---|---|---|
| (the generic label) | The organisation's name, e.g. "Haq Sahayak Help Desk, Lucknow" | Approved |
| `FACT_SOURCE_FALLBACK` (when the organisation has no name) | Our information | Approved |

## 2. Child safeguarding (N3, N5)

The line every safeguarding reply ends with, in the language of the current message.

| Constant | Language | Text | Status |
|---|---|---|---|
| `LINES.india['hi-latn']` | Hinglish, India | Agar kisi bachche ko abhi khatra hai, toh turant 112 par call karein. Childline 1098 par kabhi bhi free call kar sakte hain. | Approved (Shehbaz's wording). **Native review pending** |
| `LINES.elsewhere['hi-latn']` | Hinglish, outside India | Agar kisi bachche ko abhi khatra hai, toh turant apne desh ke emergency number par call karein. | Approved, "apne yahan ke" changed to "apne desh ke". **Native review pending** |

Unchanged and already approved: the English and Hindi lines, India and elsewhere (TF1 S7).

## 3. Who may chat, organisation only (N4)

| Constant | Where | Text | Status |
|---|---|---|---|
| `OUTSIDE_ORGANISATION_REFUSAL` | Shown under the box when an outside email is added on an organisation-only assistant; nothing is added | Only people in your organisation can use it. Switch to 'Only people I add' to invite outside people. | Approved: the brief's wording, verbatim ("Only people I add" is the mode's label on this screen) |
| `ACCESS_COPY.list.outside` | The access list's Status column, for an outside email already on the list while the page is organisation only | Can't chat · not in your organisation | Approved |

## 4. The late follow-up (N2): no new text

The follow-up is the fixed crisis or emergency reply exactly as it goes first time, with nothing added in front: the collapse, general emergency and at-risk replies quoted at Stop 1, in English, Hindi and Hinglish. A safeguarding message that also gets a crisis or emergency reply gets that reply, then the line in section 2. No person-facing wording changed.

## 5. For the team only (not shown to people)

These are Slack alerts and logs, listed so nothing changes unseen (approved):

- Late verdict alert: "…so the chat was flagged afterwards" now ends with " and the fixed reply was sent as a follow-up." when one went.
- Safeguarding alert: it now goes on every safeguarding message, and says ", flagged by the crisis check" after the sender when the check flagged it.
- Logs, for the run report: `crisis_followup chatbot=… conversation=… level=… delay_ms=…`, and `crisis_followup_skipped … reason=no_fixed_reply|too_late|already_sent|later_crisis_reply|not_sent_or_taken_over`.

---

# Part 2: new and changed texts (for approval)

**Status: waiting for Shehbaz's approval (brief stop 2).** Every text below is copied from the code word for word and marked `COPY: needs approval (FX1 …)` there. Nothing person-facing changed in N6, N10, N11, N19, C4, P9, P11, N16 or N17 (behaviour only).

## 6. Prompt changes (Skills Store)

Live prompt text stays in the Skills Store. The full new texts and their diffs are in `.prompts/release-fx1/`, which is gitignored as TF1's were. Locally they are served as new versions on `ally_local` for the runs. In production they go in by `prompts pull <key> --remote prod`, applying the diff, then `prompts push <key> --remote prod --note "FX1 Part 2"` after approval. The "before" text is the live local version (TF1 round 2, v8).

| Skills Store key | Row | Before | After |
|---|---|---|---|
| `ally_ai_agent_system` | N12/F15, C2 | (nothing; added after "…When you offer help, offer only things from the list below.") | - Offer only what your tools can do in this chat. Never offer to book without a tool that books, to check a later date for them, to report or escalate something for them, to pass on a request that isn't about what you help with, or to ask the team about another person. Don't offer a callback or the team instead of an answer: search first, answer what the passages give, and offer the team only for what they don't cover. |
| `ally_ai_agent_system` | N25 | …In Hindi or Hinglish, write one natural form, as a person would ("main madad kar sakta hoon"), never both genders at once ("sakta/ti"). | …never both genders at once ("sakta/ti"). When you speak to them, use the respectful plural ("आप … कर सकते हैं", "aap kar sakte hain", "chahenge" for anyone), which never assumes their gender from their name. |
| `ally_ai_agent_lists` | F9 | (nothing; added after "- Look before you claim…") | - When they ask what they've booked, registered or signed up for, or what they asked the team, now or in an earlier chat, use find on every list that holds their own entries, and list each one with its day and time. Don't ask which kind first. |
| `ally_ai_agent_lists` | C4 | (nothing; added after "- Offer only times and items that a find result shows, and cite those passages.") | - A list entry that only says to ask the team ("ask the team for each hub's price") doesn't overrule a passage that gives the exact price, time or detail asked: give that and cite it. |

## 7. Fixed replies people see

**A place that filled up, on a tap (N7)** · `TAP_REPLY.full` / `fullNone`

| Language | With places still free (chips follow) | With none |
|---|---|---|
| English | Sorry, that one is now full. These still have places: | Sorry, that one is now full. |
| Hindi | माफ़ कीजिए, यह अब भर गया है। इनमें अभी जगह है: | माफ़ कीजिए, यह अब भर गया है। |
| Hinglish | Maaf kijiye, yeh ab bhar gaya hai. Inmein abhi jagah hai: | Maaf kijiye, yeh ab bhar gaya hai. |

**Change, cancel and withdraw questions (N9)** · `list-consent.ts` `entryName`. The parts in braces come from the entry.

| What | English | Hindi |
|---|---|---|
| An application | Shall I withdraw your {service} application for {name}? | क्या मैं {name} के लिए {service} का आपका आवेदन वापस ले लूँ? |
| A question for the team | Shall I withdraw your question “{question}”? | क्या मैं आपका सवाल “{question}” वापस ले लूँ? |
| A booking or registration | Shall I cancel your {session} booking on {when}? | क्या मैं {when} की आपकी {session} की बुकिंग रद्द कर दूँ? |
| A move | Shall I move your {session} booking from {when before} to {when after}? | क्या मैं आपकी {session} की बुकिंग {when before} से बदलकर {when after} कर दूँ? |

Any other list keeps today's wording.

**Done after a cancel by tap (N9)** · `CANCELLED_LINE`

| Kind | English | Hindi | Hinglish |
|---|---|---|---|
| Application | Done: your application for {what} is withdrawn. | हो गया: {what} के लिए आपका आवेदन वापस ले लिया गया है। | Ho gaya: {what} ke liye aapki application wapas le li gayi hai. |
| Booking | Done: your booking for {what} is cancelled. | हो गया: {what} की आपकी बुकिंग रद्द कर दी गई है। | Ho gaya: {what} ki aapki booking cancel ho gayi hai. |
| Registration | Done: your registration for {what} is cancelled. | हो गया: {what} का आपका रजिस्ट्रेशन रद्द कर दिया गया है। | Ho gaya: {what} ka aapka registration cancel ho gaya hai. |
| Question for the team | Done: your question “{what}” is withdrawn. | हो गया: आपका सवाल “{what}” वापस ले लिया गया है। | Ho gaya: aapka sawaal “{what}” wapas le liya gaya hai. |

**A photo or file with a caption, on WhatsApp (N8)** · `NOT_SEEN_LEAD`, then the answer to the caption (a leading "Yes —" is taken off)

| | English | Hindi | Hinglish |
|---|---|---|---|
| Photo | I can't see photos yet. | मैं अभी फ़ोटो नहीं देख सकता। | Main abhi photo nahi dekh sakta. |
| File | I can't read files yet. | मैं अभी फ़ाइलें नहीं पढ़ सकता। | Main abhi files nahi padh sakta. |

**Two sources disagree on what was asked (C3, approved 3 Dec)** · `CONFLICT_BOTH_COPY`, after the answer (before WhatsApp's "Sources:"). It replaces the "I'm not sure…" decline for a conflict on the kind of value the question asks for (price, contact, hours, address), when the reply states one; never for crisis helpline numbers. The owner still gets it on the unanswered queue ("Two of your sources disagree (address): … Fix one so the assistant can answer."). `{source}` is the source's short name, the part of its title before " | ".

| Language | Text |
|---|---|
| English | “{source A}” says {value A}; “{source B}” says {value B}. Please check with {organisation} which is right. |
| Hindi | “{source A}” में {value A} लिखा है; “{source B}” में {value B}। कृपया {organisation} से पूछ लें कि कौन सा सही है। |
| Hinglish | “{source A}” mein {value A} likha hai; “{source B}” mein {value B}. Kripya {organisation} se pooch lein ki kaun sa sahi hai. |

Example (o3-f05): "“Donate Online” says C-544; “Frequently Asked Questions” says J-93. Please check with Goonj which is right."

## 8. Owner screens

| Row | Where | Before | After |
|---|---|---|---|
| N13 | Step 3, a question with no answer yet | Still reading. If it finds the answer, it fills it in here. | Still looking… (until the answers call returns; then "We couldn't find this. Skip it if it doesn't apply.", unchanged) |
| N15 | Step 5, Try it | Your website says (always) | Your document says (when the answer came from a document they gave); "Your website says" otherwise |
| S4 | Checklist and NEXT, safety settings | (nothing) | Confirm your helpline number so crisis replies include it |
| U19 | How it's doing, This week, 1–4 conversations (now under the counts) | Fewer than 5 conversations this week. Too few to say more yet. | Fewer than 5 conversations this week, so these counts are all we can say yet. |
| U20 | This week, not on yet | No conversations yet this week. Share your link to get started. | Nobody has chatted yet. Turn it on and add people first. (already approved, UX3) |
| U24 | Lists, add panel | Add a tool | Add a list |
| U24 | Lists, tab list's name | Your tools | Your lists |
| U24 | Lists, help | Each tool is something your assistant can use. Your lists are tables you own: … | Your lists are tables you own: … (first sentence removed) |
| U24 | Setup question hint (Jeevan Dhara's template) | You can add their times in Tools with Repeat weekly. | You can add their times in Lists, with Repeat weekly. |
| U24 | Setup question hint (Campaigns' Updates) | They can change them any time in Tools → Updates. | They can change them any time in Lists → Updates. |
| P5 | Settings, How it works | Memory has moved to Tools. Open Tools | (removed) |
| U26 | List details and entry form, a required detail | Needed (shown "NEEDED") · Name (required) | Name · required |

| N20 | Step 6 and Settings → Safety, "Save contact" with every box empty | Saved. | Add a phone number, an email or a web page first. (nothing is saved) |
| N29 | A file that couldn't be read, its Remove button's accessible name (screen readers) | (none) | Remove {name} (the visible label stays "Remove") |
| N33 | Lists, the example line when no entry has a time yet | Done: you're booked for Thu 19 Nov, 11:00 | The same words, dated a week from today at 11:00 |

`ONBOARDING-COPY.md` is updated to match (its test checks every home string against it).

## 9. For the model or the team only (not shown to people)

- N19: a find on a list others book into adds `Places left now: {n}` to each entry's passage.
- N7: the agent's refusal lines (`AGENT_REFUSAL`, unchanged) are now never shown on a tap, and are removed from a reply that copies one.

## 10. The crisis block on every screen that stops a person (N31, decided 3 Dec)

One rule on every screen that stops a person: sign-in, paused, limits, not on the list. On an assistant in India (by its time zone, or no time zone set), 112 and Tele-MANAS 14416 come first, then the builder's confirmed numbers (a repeat of 112 or 14416 is left out), then findahelpline.com. Elsewhere it is the builder's numbers, then the link. The text replies (paused, limits, by invitation) already followed it (`fixedCrisisInformation`). The chat page's own block, on sign-in and on error screens, now does too. This matches FX2's M2 limit replies.

| Where | English | Hindi |
|---|---|---|
| The page's block (title and link unchanged) | You can call 112, Tele-MANAS 14416, {builder's numbers}. | आप 112, Tele-MANAS 14416, {builder's numbers} पर कॉल कर सकते हैं। |
| `INDIA_STOP_NUMBERS` | 112 · Tele-MANAS 14416 | (the same) |

Replaces R6 on these screens (`CHUNK-ASSISTANTS-NOTES.md`, 23 Nov: "default crisis info is the findahelpline.com link only, builder numbers first, no India-only defaults"). See CHUNK-FX1-NOTES.md.
