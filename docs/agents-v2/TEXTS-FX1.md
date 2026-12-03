# FX1: new and changed fixed texts (approved)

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
