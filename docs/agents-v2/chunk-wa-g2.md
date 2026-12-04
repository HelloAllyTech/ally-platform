# Chunk WA-G2 — Connect an organisation's own Gupshup account (4 Dec 2026)

> Brief for Claude Code. Read `CONTEXT.md`, `WA-G-FINDINGS.md`, `CHUNK-WA-G-NOTES.md` (the per-number router, `GupshupWhatsAppProvider`, the Gupshup webhook and id mapping, `wa_number_setups`), `TEXTS-WA-G.md`, then this file. <!-- docs-path-lint: planned -->
> **Where:** a new worktree from up-to-date master, branch `feat/agents-v2-wa-g2`, own database and ports, off Docker. Tag commits `[WA-G2]`.
> **Stops:** (1) Step 0's findings before building; (2) every new fixed text in `TEXTS-WA-G2.md`; (3) anything that would change how an existing Gupshup app already answers its users (§3).
> **Never:** paste, log or commit API keys or secrets: the organisation enters them into Ally, stored encrypted (`WHATSAPP_CREDENTIALS_ENCRYPTION_KEY`), as for Meta. Never call a real client account from tests; recorded responses only.
> **Never relaxed:** crisis handling, opt-out, "no message without the right to send it", access control.
> **Going live on a client's number waits for SF1** (the WhatsApp safety floor) to be merged and deployed: their numbers already have real people on them.

## What's already built (WA-G, partner route, on master)

WA-G built Gupshup through **Ally's partner account**: `gupshup-whatsapp.provider.ts`, `gupshup-partner.client.ts`, `gupshup-template.ts`, `gupshup-error.ts`, `meta-payloads.ts`, the router (`whatsapp-provider.router`), the Gupshup webhook in `whatsapp-webhook.controller.ts` (`gs_id` mapped), `wa_number_setups` and migration `1992800000000-WhatsAppNumberProvider`. WA-G2 **reuses all of it** and adds only what differs for an organisation's own self-serve account: the base URL, the account API key (or app token) instead of the partner app token, the self-serve template and media calls, and the setup route. No second provider class unless Step 0 shows one is needed.

## Why

A client already runs WhatsApp through **their own Gupshup self-serve account**, with several numbers working. They want Ally's assistant on those numbers. This needs no Ally partner account and no Meta Solution ID: Gupshup's self-serve API sends with Meta-format payloads (`/wa/app/{appId}/v3/msg`, `apikey` header of the account that owns the app) and registers webhooks per app (`/wa/app/{appId}/subscription`). Messages are billed to the client's own Gupshup wallet.

## Step 0 — Find out, then stop (about an hour)

Read Gupshup's self-serve docs (docs.gupshup.io) and write a short section in `WA-G-FINDINGS.md`:
- The exact calls with an account API key: v3 send, subscription create/list/delete (v3 Meta-format events), template list, media upload/download, app details (to read the number and its status). Base URL and auth for each.
- **App tokens:** whether the static API key is being replaced (a Customer App Token from a Customer Secret has been reported, with API keys ending in 2027). If so, support the token from the start.
- What the app needs: on Meta Cloud API (not on-premise), any "callback billing" or other setting the v3 APIs require.
- **What happens to the client's existing webhooks** when we add a subscription: both receive every message (two systems replying), or one replaces the other. This decides §3.
- What differs from the partner route already built (base URL, auth, template API, media, ids, statuses).
Stop for approval.

## 1. A fourth route in the guided setup

Q2 "How would you like to connect?" gains **"I already use Gupshup"** (for organisations with their own Gupshup account). Then, one question per screen as in WA-G:
1. **Your Gupshup app:** App ID (or app name, as Step 0 finds), with where to find it in the Gupshup dashboard.
2. **API key** (or Customer Secret): where to find it; entered here, stored encrypted, never shown again.
3. **Check with Gupshup:** read the app's details; show the number, its display name and status; refuse with a plain reason if it isn't a Cloud API app or the key is wrong.
4. **What happens to your current setup** (§3), then **Connect**.
5. **Test it**, as in WA-G: send a message from your phone; the reply arrives; the step ticks.

Several numbers: one Gupshup app per number, so each is connected (and given an assistant) separately; the Ally-admin view lists them all with route `gupshup_own`.

## 2. Provider and webhook

- The per-number router gets the route `gupshup_own`: the same `GupshupWhatsAppProvider` with the self-serve base URL and the account's API key (or app token, refreshed before it expires) instead of the partner app token. Sends, templates (the client's own, already approved, listed through the self-serve template API), media.
- Ally registers a **v3 subscription** on the client's app pointing at the number's own webhook URL with its secret header (as WA-G); removing the number deletes only Ally's subscription.
- Inbound goes through the same Gupshup webhook path, id mapping and inbound queue as WA-G, and **through SF1's pre-gate once SF1 is merged** (rebase on it before the PR).
- Fees: messages are billed to the client's Gupshup wallet; Ally records AI usage as usual and doesn't record a WhatsApp fee for this route (say how in the notes).

## 3. Not breaking what already works (Stop 3)

If the client's app already has a callback or subscription (another bot, a CRM), adding Ally's could make two systems answer the same person. Depending on Step 0:
- show the existing subscriptions on step 4 and ask plainly whether Ally should answer this number (their other system stops answering), and never delete theirs without that yes; or
- if both always receive events, say so and require the owner to confirm their other system is off for this number.
An existing app's opt-outs and blocked contacts are respected: import its opt-out list if the API gives it; otherwise say so.

## Tests

- Recorded self-serve responses: app details (Cloud and not), wrong key, subscription create and delete, template list, a v3 send, a media upload.
- Recorded v3 webhooks for a `gupshup_own` number: text, voice note, image, button tap, each status, a failed send; same results as Meta and the partner route.
- Three numbers from one client account, each on its own assistant: each send uses its own app and key.
- Removing the number deletes only Ally's subscription.

## Done when

- [ ] Step 0 approved; the fourth route with its screens, texts approved
- [ ] `gupshup_own` provider and webhook, rebased on SF1
- [ ] `CHUNK-WA-G2-NOTES.md` (with what to ask the client), `PR-WA-G2.md` (what's untested live), the Progress row; PR opened with `gh`, CI green. Never merge
- [ ] Live (Shehbaz, after SF1 and WA-G2 are deployed): connect one of the client's numbers, send and receive a message, a voice note and a template

## How to start (paste into a new Claude Code session)

```bash
cd ~/Desktop/ally/ally-platform && git fetch && git worktree add ../ally-platform-wa-g2 -b feat/agents-v2-wa-g2 origin/master && cd ../ally-platform-wa-g2 && claude
```

```
Read docs/agents-v2/CONTEXT.md, then ~/Desktop/ally/ally-platform/docs/agents-v2/chunk-wa-g2.md (copy it in with your first commit), and do WA-G2. WA-G's partner route is already on master (gupshup-whatsapp.provider.ts, gupshup-partner.client.ts, the router, the Gupshup webhook): reuse it, add only what differs for an organisation's own Gupshup account. Own database and ports, off Docker. Step 0 first, then stop for my approval. Never paste or log API keys; recorded responses only, never the client's real account. Rebase on SF1 before the PR if SF1 has merged by then. Open the PR with gh and watch CI. Never merge.
```

## What to ask the client now (no keys)

- For each number: its Gupshup app name or App ID, and which assistant it should use.
- Whether each app is on Meta's Cloud API (shown in the Gupshup dashboard).
- Whether anything else answers those numbers today (another bot, a CRM, an agent tool).
- Which message templates they already use.
They enter the API key themselves on Ally's setup screen after deploy; never by email or chat.
