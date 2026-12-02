## WA-C: WhatsApp campaigns, and phone invites signed in by WhatsApp

Owners can now send one approved WhatsApp message to the people who agreed to hear from them. They see who gets it, who doesn't and why, and the cost in rupees before Send. Replies are answered by the assistant with that message in mind ("every broadcast is a conversation").

Phone invites are back too: a person invited by number signs in on the chat page with one WhatsApp message.

- Brief: `docs/agents-v2/chunk-wa-c.md`
- Notes: `docs/agents-v2/CHUNK-WA-C-NOTES.md`
- Security rules (approved 2 Dec): `docs/agents-v2/SECURITY-WA-C.md`
- Texts (approved 2 Dec, with nine changes): `docs/agents-v2/TEXTS-WA-C.md`. The Hindi still needs a native speaker's check.

**Deploy order:**
1. ally-be: one additive migration (`1992300000000-CreateWaCampaigns`). The kill switches `ASSISTANT_CAMPAIGNS_ENABLED` and `ASSISTANT_WA_SIGNIN_ENABLED` are on by default. Nothing is sent until an owner presses Send, and the sign-in button doesn't show until `WHATSAPP_VERIFY_DISPLAY_NUMBER` is set.
2. ally-ai: the `recent_campaign` field. A request without it runs as before, and ally-ai ignores it until deployed.
3. ally-web.
4. Production settings:
   - `WHATSAPP_INR_PER_USD=92` (RBI reference rate 92.0456 on 1 Dec 2026);
   - `WHATSAPP_VERIFY_DISPLAY_NUMBER`, Ally's number's digits;
   - `WHATSAPP_VERIFY_PHONE_NUMBER_ID`, only if it isn't the platform number.
5. In Meta:
   - the app subscribed to `phone_number_quality_update` and `account_update`;
   - the payment method in;
   - a Marketing template approved.

### What owners see

**Share → Campaigns**, a fourth tab beside WhatsApp templates and contacts.
- **One status set:** Draft · Scheduled · Sending · Paused · Done · Cancelled.
- **A draft:**
  - who gets it: a tag, a list's entries with a status and a date, or a recent chat. Always only people who agreed to "Campaigns and news".
  - an approved Marketing template, and what fills each detail.
- **Describe it** drafts one from a sentence. Nothing is sent.
- **Before you send**, the one step before Send:
  - how many get it, and who won't and why: opted out, haven't agreed, at risk in the last 24 hours, not on WhatsApp, blocked, the same number twice;
  - who waits for quiet hours, and who goes tomorrow because of the daily limit;
  - "Estimated cost: about ₹…", and whether the credits cover it;
  - "Send a test to my number (+91 ••••1234)";
  - now, or a time on the assistant's clock.
- **Results:**
  - sent, delivered, read, replied, opted out, failed with reasons, and each person by their last 4 digits;
  - Pause, and Stop for good;
  - "Send again to people who didn't read it".
- **Auto-pause** when more than 1 in 10 fail, or when WhatsApp warns about the number. The reason is shown with Resume.

**Who may chat** takes phones again: "Rohan Mehta 98111 12222" keeps the name. Each phone has **Share invite on WhatsApp** (the owner's own WhatsApp) and **Copy link**. Ally sends nothing.

### What people get

- **A campaign message**, through WA-B's engine: opt-out, opt-in, at-risk, quiet hours, credits, the daily limit, 60 a minute, never twice.
- **A reply within 7 days** is answered with that message in mind. The run is told the day and the text the person received, never the campaign's name.
  - A crisis message gets the crisis reply, with no run at all.
  - An upset message gets no campaign context.
  - STOP opts them out of this campaign and every later one.
- **On the chat page:**
  - "Continue with WhatsApp" opens WhatsApp with "Verify my number · K7F2QX". They press send, and the page moves on by itself ("You're in, Rohan").
  - "Chat on WhatsApp instead" when the assistant has its own number.

### Safety

- **Campaigns:**
  - every check is WA-B's, at send time, and the preview uses the same checks;
  - Marketing templates only, only to people opted in for campaigns;
  - crisis always wins, and the campaign context is never used with a crisis or upset message.
- **Sign-in by WhatsApp** (`SECURITY-WA-C.md`):
  - a 6-character code, 10 minutes, single use, tied to the browser that asked;
  - accepted only from a phone on that assistant's list;
  - handled before anything else: never a conversation, never the Inbox, never the crisis check, no credits;
  - one reply for every refusal, so nobody learns who is invited;
  - rate-limited per browser, IP and number;
  - removing the number signs them out.

### Tests

- **ally-be:**
  - campaigns on Postgres (`ally_wac`): preview and skip reasons, the cost against the rates at the set rate, a wall time in Asia/Kolkata, never twice, auto-pause on a failure spike and on the recorded quality webhook, holding while paused, cancel, results with WA-A's statuses, re-send, the test send's consent, the context lookup (7 days, other assistants), and STOP after a campaign;
  - unit specs for describe-it, the quality parser, the engine's context rules (crisis, upset) and the WhatsApp handler (context only when not opted out);
  - the §4 spec: the recorded webhook signs in the right browser; a number not on the list, an expired code, a reused code and a code from another number are each refused with the same reply; rate limits; redelivery; the verify message never reaches the engine or `wa_messages`; an ordinary message on the verification number goes on as today;
  - the route walk and the staff matrix;
  - the full suite in each commit hook.
- **ally-ai:** the request field, the line, and that the campaign's name is never shown (648 agent runtime tests).
- **ally-web:** Campaigns (list, form, preview, scheduling, credits, no phone, no number, results and Resume), the invite box with phones, and the chat page's WhatsApp sign-in (open, wait, "You're in", expired, not offered, refused); the full admin suite in each commit hook.
- **Not run yet:** Playwright and the live checks. The local stack was in use, and Meta's payment method and a Marketing template are still pending. See the notes, How to test 5 and 6.

### Follow-ups

- **INR billing by 31 Dec 2026.** India accounts must move to INR billing by then, after which Meta's rate card is in rupees. The cost line should then read Meta's INR prices directly instead of converting, and `WHATSAPP_INR_PER_USD` becomes a fallback.
- **WA-B's sender spec flakes about 1 in 10 runs, on master too.** It compares a microsecond `now()` with a millisecond JavaScript date. Nothing is lost: the send goes on the next minute.
- **Tracked links**, an assistant's own number for sign-in, and seat attribution by phone are for later chunks.

Manual: proposal f1431f4f-4684-494c-8944-c989959696c5
Manual: proposal 7ecfe066-60da-48d7-8968-87eaf6463622
Manual: proposal 004cfdf9-bcea-4c4d-97ea-e0211b97c8ff

🤖 Generated with [Claude Code](https://claude.com/claude-code)
