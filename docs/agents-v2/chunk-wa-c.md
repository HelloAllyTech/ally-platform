# Chunk WA-C — WhatsApp campaigns (ROADMAP Phase 2, Stage C)

> Brief for Claude Code. Read `CONTEXT.md`, `ROADMAP.md`, `WHATSAPP-GAPS-PLAN.md` (Stage C), **`CHUNK-WA-B-NOTES.md`** (the send engine, contacts, opt-in ledger, templates and the automatic messages this builds on), `CHUNK-WA-A-NOTES.md` (statuses by Meta message id, `waAddressOf`, `FAILED_SEND_REASONS`), `CHUNK-ASSISTANTS-NOTES.md` (SB1: credits, quick replies), then this file. Plan briefly. <!-- docs-path-lint: planned -->
> Branch: `feat/agents-v2-wa-c` from master **(WA-A and WA-B merged)**. Tag commits `[WA-C]`. Build on what's merged: `ally-be/src/whatsapp/outbound/outbound.types.ts` already has the `campaign` purpose and `SendRequest.campaignId`; send only through `OutboundSender` (its checks, 60-per-minute pacing, the daily limit, idempotency, and never retrying a timeout). UX3 may still be open on `feat/agents-v2-ux3`: if it isn't merged when you start, work in a worktree from master, and rebase before the PR. Don't touch Docker or `ally_local` while Shehbaz is testing (use `ally_wac` for Postgres tests).
> **Speed over polish** for the internal launch; opt-out, quiet hours and crisis-first are never relaxed. **Two stops:** the security rules for §4 before building it; every new fixed text, in one file. About 3–4 days.

## Why

"Every broadcast is a conversation" is claim 5: a campaign reaches the people who agreed to hear from an organisation, and their replies are answered by the assistant with the campaign in mind (registering for the drive, asking about the moved camp), which Wati and AiSensy don't do.

## Boundaries

- **WA-C owns:** a new module `ally-be/src/whatsapp/campaigns/` (campaigns, recipients, results, the auto-pause), its migrations, a **Campaigns** tab next to WA-B's WhatsApp templates and WhatsApp contacts tabs, one small hook in the engine that adds the campaign as context to a reply (§3), and §4's phone invites.
- **Uses, changes only additively:** WA-B's `OutboundSender`, `Segment`, `ContactQuery`, `TemplateRef`, contacts, tags and the opt-in ledger (the `campaign` purpose, shown to owners as "Campaigns and news"); WA-A's `wa_message_statuses` for delivered and read.
- **Campaigns need marketing consent:** only contacts opted in for `campaign` and not opted out; a Marketing-category template outside the 24-hour window. Transactional switches (WA-B's confirmations, reminders, follow-ups) are unchanged.
- Without the Meta payment method and approved templates (still being set up by Shehbaz), sends outside 24 hours fail at Meta: build and test against recorded webhooks and a fake send; the live checks wait.

## 1. Build a campaign

- Pick an assistant, an **audience** (a segment: tags, list entries such as "registered for Saturday's drive", last chat; only people opted in for that purpose), an **approved template** with its variables, and **now or a scheduled time**.
- **Preview before sending:** how many will get it, how many are skipped and why (opted out, no opt-in for this purpose, quiet hours, at-risk in the last 24 hours, duplicate), the template category, and the **cost estimate in rupees** from the WhatsApp rates (CR1), against the credits (SB1).
- **A test send** to the owner's own number first.
- "Describe it" drafting: "remind everyone registered for Saturday's drive that it starts at 9 am" → a suggested template, audience and preview for the owner to approve. Nothing sends without the owner's Send.

## 2. Send and watch

- Sends through `OutboundSender` (paced to the daily limit, idempotent per recipient).
- **Results** per campaign: sent, delivered, read (from WA-A's `wa_message_statuses`, by Meta message id), replied, opted out, failed with reasons; per recipient on click.
- **Re-send to people who didn't read**, as a new campaign from the same audience.
- **Auto-pause** when failures pass a threshold (more than 10% failed or any quality warning from Meta's webhook), with the reason shown and a Resume.

## 3. Replies answered in context

- When someone replies within 7 days of a campaign message, the assistant's run gets one line of context: the campaign's name and the text they received. It answers from that and its own information, and can use its tools as usual (register, book, request a callback, with consent and BT1 cards).
- **Crisis wins:** an at-risk reply gets the crisis reply, and the campaign context is never used to push anything to that person.
- STOP stops this campaign and all future marketing for that person (WA-B's opt-out).

## 4. Phone invites, signed in by WhatsApp (added 27 Nov)

UX2 stopped taking phone numbers in the invite box (emails only), because the chat page signs people in by email only and a phone-only invitee was stuck. This brings phone invites back, with WhatsApp proving the number. **Stop for approval of the security rules below before building.**

- **Inviting:** the invite box takes phone numbers again. Each person on the list gets **Share invite on WhatsApp** (opens the owner's own WhatsApp with "Hi <name>, you can now chat with <assistant>: <link>") and **Copy link**. Nothing is sent by Ally, so no template or opt-in is needed.
- **Signing in on the chat page:** "**Continue with WhatsApp**" opens WhatsApp with a ready message to Ally's verification number: "Verify my number · K7F2". The person presses send. The webhook receives it, checks the sender's number is on that assistant's access list and the code is fresh, and signs that browser in; the chat page moves on by itself ("You're in, Rohan"). If the assistant is on WhatsApp, also offer "**Chat on WhatsApp instead**" (a wa.me link, no sign-in).
- **Security:** the code is single-use, valid 10 minutes, tied to the browser session that asked for it, accepted only from a number on that assistant's access list; rate-limited per number and per browser; a forwarded link alone gets no one in. The verify message is handled before any assistant sees it: it never becomes a conversation and never uses credits. Wrong or expired codes get one fixed reply on WhatsApp ("That code has expired. Go back to the page and tap Continue with WhatsApp again.").
- **Which number:** one Ally verification number for every assistant (today the Ally number); configurable per environment. Later an assistant's own number can take over.
- Email invitees keep the email code, unchanged.
- **Tests:** a recorded webhook signs in the right browser; a number not on the list, an expired code, a reused code and a code from another number are each refused; the verify message never reaches the engine or the Inbox; rate limits.
- Shehbaz checks live: invite a second phone by number, share on WhatsApp, sign in on the chat page in two taps.

## Tests

- Preview counts and skip reasons; the cost estimate against the rates table; scheduled sends at the right time in the assistant's time zone.
- Idempotency: a retried campaign never sends twice to one person.
- Auto-pause on a forced failure spike; resume.
- A reply after a campaign gets the campaign context; an at-risk reply after a campaign gets the crisis reply; STOP after a campaign opts out.
- Live (after deploy, payment method in, templates approved): a 3-person test campaign to the team's phones, results matching Meta's, replies answered in context.

## Done when

- [ ] Campaigns: audience, template, preview with skips and cost, test send, now or scheduled
- [ ] Results, re-send to non-readers, auto-pause
- [ ] Replies answered with the campaign as context; crisis first; STOP
- [ ] Phone invites back, with sign-in by WhatsApp (security rules approved)
- [ ] Texts approved; `CHUNK-WA-C-NOTES.md`, `PR-WA-C.md`, the Progress row <!-- docs-path-lint: planned -->
