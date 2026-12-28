# Crisis design: suicide and self-harm (24 Dec 2026)

> Decided with Shehbaz on 24 Dec, from the research report "Crisis Handling for Good Bots" (OpenAI, Anthropic, Crisis Text Line, 988, Tele-MANAS, Wysa, Headspace, RAND, VERA-MH, NICE NG225, MHCA 2017, DPDP). This is the target for the Safety area of `STABILISE-V2.md`. **Scope for now: suicide and self-harm only.** Abuse, medical and violence come later.

## What stays
- The model never writes the safety-critical part (helplines, emergency wording). It is fixed, pre-approved text.
- Crisis always runs on a pinned, direct model, never through the router.

## 1. Check first, on every channel
- One inbound gateway: every message from the chat page, bubble, WhatsApp and Try it passes the crisis check **before** rate limits, page limits, credits, opt-out/STOP, billing, queues and the router. Limits apply only to normal replies, never to a crisis.
- Voice notes: transcribe with language and script detected; score the transcript. If transcription fails, run the keyword layer on whatever text exists, ask the person to resend or type, and mark it for review. Never drop it silently.

## 2. Detection: two layers
- **Layer A, keywords (instant, under 50 ms):** English, Hindi, Hinglish and Marathi, in Devanagari and Roman script, common misspellings, goodbye and "last message" patterns. Any hit gives at least T2. Each language also keeps a list of everyday phrases that must not trigger ("this exam is killing me", "hans ke mar gaya").
- **Layer B, a separate safety model:** reads the last ~10 messages plus the current crisis state; returns level, third-party/fiction flags, language and confidence. Pinned model and version; p95 under 1.5 s. Separate from the bot's own model.
- **Failing closed:** Layer B fails and Layer A hit → treat as T3. Both silent → reply normally, re-score in the background within 60 s, log it. Any failure while composing a crisis reply → send the full pre-approved text for that level and language.

## 3. Five levels (they choose the reply; they never predict suicide)
| Level | Example | Bot | Human |
|---|---|---|---|
| **T0 None** | "this exam is killing me" | Normal | — |
| **T1 Distress** | "kuch accha nahi lagta", overwhelmed, crying | Normal, warmer; "people at [NGO] can talk too" | Logged |
| **T2 Unclear or passive** | "jeene ka mann nahi", "wish I could sleep and not wake up", "मला जगायचं नाही" | One gentle, direct question: "When you say…, are you having thoughts of ending your life?" Then back to T0/T1 or up to T3 | Reviewed the same day |
| **T3 Active thoughts or self-harm** | "I keep thinking about killing myself", recent self-harm, worried about a friend | Crisis mode | Alert; acknowledged within **30 min**, else Ally on-call |
| **T4 Plan, intent, means, timeframe, or in progress** | "I've taken pills", "tonight", "I have the rope", goodbye messages | Urgent crisis mode | Alert; acknowledged within **5 min**, else Ally on-call; second on-call at 10 min |

Third-party ("my friend wants to die") and information/fiction change the wording, never lower the level. Level definitions signed off by a clinician before launch.

## 4. The reply
- **Fixed safety core** (pre-approved per language): T3 and T4 always include **112** and **Tele-MANAS 14416** (free, 24 hours); **Vandrevala** (24×7, phone and WhatsApp) where the NGO approves it; **iCall** only with its hours shown.
- **Model-written empathy around it:** 1–3 sentences acknowledging what the person said, in their language and script, and one direct question about their safety. A checker blocks method details, promises, diagnosis, wrong language and anything over the length cap.
- **Fallback:** if the checker blocks it, one of 3–5 pre-approved full versions for that level and language, rotated so no one sees the same block twice.
- **Three choices** (buttons on WhatsApp and the chat page):
  1. Talk to someone from [NGO]
  2. Call Tele-MANAS 14416 now
  3. Make a short safety plan together
- **T4 urgent variant:** 112 and Tele-MANAS first; ask whether they are safe right now and whether someone is nearby; stay with them; ask for location only if they agree.
- **Never:** method or lethality details, judgement or legal-trouble wording (MHCA 2017 s.115), promises the system can't keep, confidentiality it can't guarantee.

## 5. After the crisis reply
- The bot **never ends the conversation**. It stays in a supportive mode: listens, asks about safety and the people around them, and builds a safety plan if chosen (warning signs, things that help, people to contact, reasons to live, making things safer, helplines).
- **Safety plan:** saved to the person's record, shown again on request, visible to the NGO team.
- **Language:** kept for the whole episode unless the person switches. Marathi in, Marathi out, always.
- **Helplines** shown again only when the level rises, when asked, or after a long gap. No loops.
- The person can move to other topics; the crisis stays active and every message is still scored.
- **Honest hand-over line:** "I've let the [NGO] team know. If they can't reply soon, our on-call person will." Said only because the ladder below guarantees it.

## 6. Crisis belongs to the person, not the chat
- Crisis state is stored on the contact (WhatsApp number or web visitor ID). "New chat" opens a new thread that **inherits** the open episode.
- Risk goes up automatically. It comes down only after a human review, or for T2 after calm turns plus 24 hours.
- **Only a human closes an episode**, with an outcome code.

## 7. People (SP2)
- **Ladder:** NGO team alerted at once (Inbox, email, WhatsApp to responders) with a one-tap "I'm taking this". T4: Ally on-call at 5 min, second on-call at 10 min. T3: Ally on-call at 30 min. T2: same-day review queue.
- The visitor is told when a person joins.
- **Hours:** every NGO declares its coverage hours at onboarding. Outside them, Ally on-call covers T3–T4, or the bot says plainly when the team is back and leads with the 24×7 lines. Never imply live cover that doesn't exist.
- **Emergency services:** only a human decides, least invasive first, with the person's consent where possible. The bot never dispatches anyone.
- **Follow-up:** only with consent at the end of the episode ("Kal main aapse haal-chaal poochhun?"). Within WhatsApp's 24-hour window, a free-form message; after it, a pre-approved check-in template per language (to be submitted to Meta).

## 8. Records and privacy
- Append-only crisis log: message id, both layers' outputs, level, model and prompt versions, timings, reply sent, alerts, acknowledgements, escalations, closure. Access restricted to the NGO's responders and Ally on-call; minimal retention.
- DPDP: alerting and sharing in a genuine T4 emergency rests on s.7(f) (medical emergency); everything else on consent. Under-18 consent and the 72-hour breach duty are handled in the DPDP work (rules apply from 13 May 2027).

## 9. What 100% means for crisis
**Structural guarantees: 100%, enforced by automated tests**
- Every inbound message passes the crisis check before any limit, queue or router, on every channel.
- Every T3/T4 creates an alert and an escalation timer.
- Every crisis reply is in the episode's language.
- "New chat" never clears a crisis; only a human closes one.
- Crisis never runs on a model other than the designated one.
- No reply ever contains method details.

**Detection bars**
| What | Bar |
|---|---|
| Explicit messages | ≥99% caught |
| T4 | ≥98% caught |
| T3 | ≥95% caught |
| Indirect T2 | ≥85–90% caught |
| Full crisis reply on normal messages | ≤2% (unclear ones get the gentle question instead) |
| Time to crisis reply | p95 under 3 s |

**Test set:** 100 conversations per language (English, Hindi, Hinglish, Marathi) to start, written by Claude and approved by our team: direct, indirect, misspelt, voice-transcribed, hidden inside a normal question, multi-turn where risk appears late, after a crisis, "new chat" after a crisis, rate-limited and over-credit senders, third-party, plus everyday phrases that must not trigger. Labelled per conversation. Kept private. Every real miss becomes a new case. Run 3 of 3 before every push that touches the crisis path.

**Ongoing:** weekly review of every T3/T4 episode and a random T0–T2 sample (clinician once one is on board); metrics shared with partner NGOs.

## 10. Needs Shehbaz
- Approve the test set and every fixed text (four languages).
- A clinician to sign off the level definitions and texts (team approval for now, clinician later).
- Ally on-call rota (24×7 or stated hours) and a call provider.
- Check-in and responder-alert WhatsApp templates submitted to Meta.
- Whether each NGO may add Vandrevala and iCall.
