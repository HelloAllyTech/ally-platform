# WA-C §4: phone invites, signed in by WhatsApp — the security rules

For approval before §4 is built (brief stop 1). Read from the code on master. A person invited by phone number signs in on the chat page by sending one WhatsApp message to Ally's verification number. Nothing here changes email sign-in.

## The flow in one paragraph

On an invite-only chat page, the person taps **Continue with WhatsApp**. The page asks ally-be for a sign-in code, which is tied to this browser. WhatsApp opens with the ready message "Verify my number · K7F2QX" to Ally's verification number, and the person presses send. The webhook reads it before anything else sees it. It checks that the code is fresh and unused, and that the sender's number is on that assistant's access list. If both hold, it marks this browser as signed in. The page, which has been asking every 2 seconds, then gets "You're in, Rohan" and moves on. A forwarded link or code gets no one in: it only works from a listed phone, and only for the browser that asked.

## The rules

| # | Rule | How it's built |
|---|---|---|
| 1 | **The code** is 6 characters from an alphabet with no look-alikes (`ABCDEFGHJKLMNPQRSTUVWXYZ23456789`, so no 0/O/1/I), random from `crypto.randomInt`. That is 32⁶, about a billion, and it is pre-filled in the message, so length costs nothing. | `WaSignInService.start` |
| 2 | **Valid 10 minutes, single use.** It is stored in Redis as `bp:wa:code:<code>` → `{chatbotId, visitorId}`, with a 600 s TTL and `SET NX`, so two browsers can never get the same code. It is taken with `GETDEL`, so the first message to use it burns it. A second message with the same code finds nothing. | Redis, as the email codes are (`bot-page-otp.service.ts`) |
| 3 | **Tied to the browser that asked.** The code carries the visitor id from that browser's signed `ally_bp_…` cookie (an httpOnly JWT). Only a request carrying that cookie can collect the sign-in. A new code for the same browser replaces its old one, so only the latest works. | `BotPageVisitorService` |
| 4 | **Accepted only from a number on that assistant's access list.** The sender's phone (`from`, as Meta sends it) must match a PHONE entry in `chatbot_audience` (`isSamePhone`, as the WhatsApp gate already compares). A sender with only a business-scoped id and no phone is refused, because their number can't be proven. | `ChatbotAudienceService` |
| 5 | **Only on invite-only pages that list phones.** The button appears only on a page whose access is "Invited people", for an assistant with at least one phone on its list. Organisation and public pages are unchanged. | `bot-page-public.service.ts` |
| 6 | **Handled before any assistant sees it.** On the verification number, a message whose whole text is "Verify my number · XXXXXX" (case and spacing tolerant) is handled first in the WhatsApp handler, before the chatbot is resolved. It is never deduped into `wa_messages`, never creates a contact or conversation, never reaches the engine, the Inbox or the crisis check, and never uses credits. Dedupe is by Meta's message id in Redis (24 hours). Any other message to that number goes on exactly as today. | `WhatsAppInboundService.handle`, first lines |
| 7 | **One fixed reply for every refusal.** An unknown, expired or used code, a number not on the list, a code from another number, and a message over the rate limit all get the same WhatsApp reply: "That code has expired. Go back to the page and tap Continue with WhatsApp again." So the reply never says who is invited. At most one per number per minute; after that, silence. It is sent inside the 24-hour window (they just wrote), as plain text, with no conversation written. | `provider.sendText` with the number's credentials |
| 8 | **A short reply on success:** "You're signed in. Go back to the page." It is sent only to the listed number that sent the fresh code, so it tells them nothing new. | Same |
| 9 | **Signing the browser in.** On success the person's WhatsApp identity (their number) is linked, verified, to the browser's web identity, with the same `resolveVerifiedContact` the email code uses. So it is one person, and their memory follows them. `bp:wa:done:<visitorId>` is set for 10 minutes. The page's next session request (the same cookie) takes it with `GETDEL`, re-issues the cookie with `verifiedAt`, and answers "ready" with their first name. | `session()` |
| 10 | **Removing someone signs them out.** On every request, the existing check (`recheck`/`requireReady`) now also accepts a verified WhatsApp identity, and only while that phone is still on the list. Taking the number off the list stops the next message, as email does today. | `recheck` |
| 11 | **Rate limits** (fixed Redis windows, as the page already uses). Codes per browser: 5 per 15 minutes. Codes per IP: 20 per hour. Verify messages per sender number: 5 per 15 minutes. Polls per IP: 600 per hour (about one every 2 seconds for a sign-in in 10 minutes). Over a limit, the page says "Try again in a few minutes" and WhatsApp gets the fixed reply (rule 7). | `BotPageRateLimitService` |
| 12 | **Which number.** One Ally verification number for every assistant: `WHATSAPP_VERIFY_PHONE_NUMBER_ID`, which defaults to the platform number (`WHATSAPP_PHONE_NUMBER_ID`). Its digits for the wa.me link come from `WHATSAPP_VERIFY_DISPLAY_NUMBER`. Without that value, the button isn't shown. Later an assistant's own number can take over. | env, per environment |
| 13 | **Kill switch:** `ASSISTANT_WA_SIGNIN_ENABLED` (on unless false/0/off). While off, the button is hidden and verify messages go on as ordinary messages. | `chatbot/safety/switches.ts` |
| 14 | **Logs never hold a whole number or a code**: the last 4 digits, and a hash of the visitor id, as the page logs already do. | — |

## What it doesn't do

- **Ally sends nothing to invite anyone.** "Share invite on WhatsApp" opens the owner's own WhatsApp with "Hi <name>, you can now chat with <assistant>: <link>". "Copy link" copies the link. No template and no opt-in is needed.
- **A wrong guess can't be repeated.** A code exists only after a listed browser asked, and it is bound to that browser. An attacker who isn't holding a listed phone gets nothing from guessing. An attacker holding a listed phone could already chat with the assistant on WhatsApp.
- **"Chat on WhatsApp instead"** (when the assistant has its own number) is a plain wa.me link with no sign-in. That chat goes through the same WhatsApp access check as today.

## Tests (from the brief)

- A recorded webhook signs in the right browser, and only that one.
- Refused: a number not on the list, an expired code, a reused code, a code sent from another number.
- The verify message never reaches the engine and writes nothing to `wa_messages`, so the Inbox never shows it.
- The rate limits.
- An ordinary message to the verification number still reaches that number's assistant exactly as today.
