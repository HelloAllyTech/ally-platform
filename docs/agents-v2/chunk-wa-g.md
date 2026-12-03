# Chunk WA-G — Guided WhatsApp setup, through Gupshup or Meta

> Brief for Claude Code. Read `CONTEXT.md`, `DESIGN.md`, `ONBOARDING-COPY.md`, `CHUNK-WA-A-NOTES.md` and `CHUNK-WA-B-NOTES.md` (the provider, statuses, `waAddressOf`, templates and the send engine), `chunk-ux3.md` (Part 2's one-question-at-a-time style; this setup follows it), then this file. <!-- docs-path-lint: planned -->
> Branch: `feat/agents-v2-wa-g` from master, after UX3's Part 1 merges if it touches the same Channels screens; otherwise in a worktree. Tag commits `[WA-G]`.
> **Stops:** (1) after Step 0's findings (which Gupshup route, what we need from Shehbaz) before building the provider; (2) a clickable mock of the guided setup at 1440 and 390; (3) every new fixed text in one file. **Never** paste or log tokens, API keys or app secrets; they are entered by the person into Ally and stored encrypted (`WHATSAPP_CREDENTIALS_ENCRYPTION_KEY`), as today.
> **Never relaxed:** crisis handling, opt-out, "no message without the right to send it", access control.

## Why

Decided 1 Dec: WhatsApp setup must be guided and honest about timelines (the client's Phase 2), and organisations can connect **through Gupshup** as well as **directly with Meta**. Today a number is connected by hand by Ally (phone number ID, business account ID, token, app secret), only for Meta. Gupshup, a Meta solution partner, can onboard a number through its own embedded signup, which gives organisations a self-serve route **before Ally becomes a Meta Tech Provider**, and handles the credit line and approvals.

## What's known about Gupshup (read 1 Dec; confirm in Step 0)

- **Partner APIs:** a partner token (login), then per app: create or link an app, an **embed signed link** for the customer's own WhatsApp signup, an app token, a pipeline status, an `onboarding-event` that says when the app is **live**, and **subscriptions** for callbacks (`version` 3 gives Meta-format events).
- **Passthrough (v3):** send with Meta Cloud API payloads to `/partner/app/{appId}/v3/message` with the app token (form-encoded, JSON strings inside); responses and webhooks are in Meta's shape, plus `gs_app_id` and a `gs_id` on statuses. Templates are created through **Gupshup's own template API**, not Meta's format. Media has its own upload and download endpoints. Opt-in and template matching are not checked by Gupshup: our send engine (WA-B) already does both.
- Some partner features (tech-partner-hosted signup) are in beta for select partners.

## Step 0 — Find out, then stop (about an hour)

Read Gupshup's partner docs (`https://partner-docs.gupshup.io/llms.txt`: Get Partner Token, Create App, Generate Embed Signed Link, Set subscription v3, Events, passthrough messages, templates, media, wallet) and write `WA-G-FINDINGS.md`:
- The route we can use **now** with a Gupshup partner account (create app → embed link → customer signs up → live event → subscribe v3 → send by passthrough), and anything that needs beta access or Meta Tech Provider status.
- Exactly what Shehbaz must set up (partner portal account, wallet, any approval) and which secrets go into production's settings.
- How inbound webhooks are authenticated (Gupshup has no Meta signature: a secret in the callback URL, a tag, or their method), and how to tell a Gupshup event from a Meta one.
- What differs from Meta for templates, media, statuses and pricing.
Stop for approval.

## 1. One provider per number

- Today one `WHATSAPP_PROVIDER` is injected for everything. Make the provider chosen **per connected number**: each number stores its route (`meta` or `gupshup`) with its encrypted credentials, and every send, template call, media download and status goes through that number's provider.
- Add `GupshupWhatsAppProvider` implementing the same `WhatsAppProvider` interface: passthrough sends (text, interactive, media, templates) reusing the Meta payload builders; template create/list/status through Gupshup's template API; media upload/download through Gupshup's endpoints.
- Webhooks: a Gupshup callback route per number (or per app) that verifies the request as Step 0 found, maps v3 events into the same inbound path as Meta (so the crisis check, voice notes, files, statuses, STOP and BT1 taps all work unchanged), and ignores duplicates.
- WA-A's status table, WA-B's send engine and templates screen work for both routes without changes to their rules.

## 2. The guided setup (one question at a time, honest about time)

In Channels → WhatsApp, the same style as UX3's onboarding: one question per screen, Back and Skip, plain words, no jargon until it's needed.

1. **"Do you already use this number on WhatsApp?"** (explains what happens to the WhatsApp Business app on that number, honestly).
2. **"How would you like to connect?"**
   - **"Ally sets it up for me, through Gupshup"** (recommended): Ally creates the app and shows **"Connect with Meta"**, opening the embedded signup in a new window; the person signs in to Facebook, picks or creates their business and number, and verifies it by code. We watch for the live event.
   - **"I have my own Meta app"** (for organisations with a developer): the current fields, explained one at a time with where to find each, and the webhook address to paste.
   - **"Ask Ally to do it for me"**: a short form that tells the Ally team; the screen shows what Ally will do and how long it usually takes.
3. **A live checklist with honest times**, updated as Meta and Gupshup respond: Business confirmed with Meta (can take 1–3 days) · Number added and verified · Display name approved (usually 1–2 days) · Connected to this assistant · First message templates approved (minutes to a day) · Payment method (for messages you start). Each step shows done, waiting (with what we're waiting for), or needs you (with the one action).
4. **Test it:** "Send a message to your number from your phone" with the number and a QR; the reply arrives and the step ticks. Then **"It's connected"**, with the wa.me link and QR.
- Leaving and coming back resumes where they were; nothing is lost while waiting days for Meta.
- Every failure says what happened and what to do ("Meta hasn't approved the display name yet. This usually takes a day. We'll update this when it changes.").

## 3. For Ally admins

- In Assistants admin: every number with its route, status, the step it's waiting on, and when it changed; Gupshup wallet balance and daily usage per app if the API gives it.
- Disconnect and reconnect work for both routes (the recent "disconnect any number" fix stays).

## Tests

- Recorded Gupshup v3 webhooks (a text, a voice note, an image, a button tap, each status, a failed send) go through the same inbound path and produce the same results as their Meta equivalents.
- Sends through the passthrough: text, interactive, media, a template; payloads match Meta's shape; a timeout is never retried (WA-B's rule).
- Two numbers on two routes in the same account: each send uses its own provider.
- The guided setup: resume after leaving; each checklist state; the test message ticks the step.
- Live (Shehbaz, after deploy and the Gupshup partner account): connect a test number through Gupshup, send and receive a message, a voice note, and a template.

## Done when

- [ ] Step 0 findings approved
- [ ] Per-number providers; Gupshup provider and webhooks; Meta unchanged
- [ ] The guided setup with the three routes, the honest checklist and the test message
- [ ] Mock and texts approved; `CHUNK-WA-G-NOTES.md`, `PR-WA-G.md`, the Progress row <!-- docs-path-lint: planned -->

## Outside the code (Shehbaz)

- Register on Gupshup's partner portal and set up the wallet; ask Gupshup whether the tech-partner-hosted embedded signup is open to Ally.
- Decide who pays Gupshup's messaging fees (Ally passes them through on credits, or the organisation pays Gupshup).
- Keep the Meta Tech Provider application going: it's still the long-term self-serve route for direct Meta.
