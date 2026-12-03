# WA-G Step 0: Gupshup findings

Brief: `chunk-wa-g.md`. Read on 3 Dec 2026, from Gupshup's partner docs (`partner-docs.gupshup.io`, the pages listed under Sources) and our code on master `ac27c98b2`. Nothing was called on Gupshup or Meta. No token, key or secret appears in this file.

## The short version

- **The brief's premise needs correcting.** Gupshup's docs say the onboarding APIs (create app, embed signed link) need "a Partner Portal account with an approved Solution ID". A Solution ID comes from Meta's Tech Provider programme. New partners enter it when they sign up, and Gupshup approves the partner account only after checking it. So Gupshup does **not** let us skip Meta Tech Provider status. Meta's App Review is still the gate, on either route.
- **What Gupshup does give us:** its credit line (an organisation adds no payment method with Meta), a sign-up flow Gupshup hosts (we only make the link), coexistence, and a simpler App Review (Gupshup accepts screen recordings of their APIs or WhatsApp Manager as the two review videos).
- **The first thing to ask Gupshup:** can Ally get a partner account and use the onboarding APIs while our Solution ID is still pending? Their docs say existing partners "can continue to create apps and go live … without the joint solution ID till your request is approved". If that applies to a new partner too, the self-serve route works as soon as the partner account is open.
- **The code side is straightforward.** Gupshup's v3 "passthrough" API takes Meta's message JSON and sends webhooks in Meta's shape. Every provider call in our code already takes the number's credentials. So a small router that picks Meta or Gupshup per number leaves the 11 places that use the provider unchanged. Meta numbers behave exactly as today.

## 1. The route

### 1a. Self-serve through Gupshup, step by step

This is the route behind "Ally sets it up for me". It needs the partner account (see 1b).

1. **Partner token.** `POST /partner/account/login` with the partner email and the client secret. The token lasts 24 hours. We cache it and log in again when it expires.
2. **Create the app.** `POST /partner/app` with a name (6 to 150 characters, no special characters, unique across Gupshup), `templateMessaging=true` (it starts as false, and templates can't be sent without it), and optionally `walletId`. Rate limit: 10 a minute. The result is the `appId`, which we store on the setup row.
3. **Contact details** (optional). `PUT /partner/app/{appId}/onboarding/contact` sets the business's contact email. Gupshup can send it a verification code.
4. **Embed signed link.** `GET /partner/app/{appId}/onboarding/embed/link?user=…&lang=…`. A link is valid for 5 days. Gupshup allows at most 5 new links and 40 regenerations per app, so we reuse a link and regenerate it only when it has expired.
5. **The person signs up.** The setup screen opens the link in a new window. On Gupshup's page the person signs in to Facebook, chooses or creates their business, chooses or adds the number (or connects their WhatsApp Business app, which is coexistence), and verifies it with a code.
6. **Subscribe v3 straight after creating the app**, so the live event reaches us. Subscriptions can be set on an app before it goes live and are kept afterwards. `POST /partner/app/{appId}/subscription` with:
   - `version=3`;
   - our per-number URL;
   - a unique `tag`;
   - `modes`: MESSAGE, SENT, DELIVERED, READ, FAILED, TEMPLATE, ACCOUNT, OTHERS. Add BILLING only if we reconcile costs from it; see §4;
   - `meta`, which carries our secret header (see §3).
   Gupshup confirms the subscription with a `set-callback` event.
7. **Live.** An `account-event` with `ACCOUNT_VERIFIED` arrives when the app has gone live. We also poll `GET /partner/app/{appId}/details` (or `/health`) while the person is in the setup, in case the event is late.
8. **App token.** `GET /partner/app/{appId}/token` gives a long-lived app token (`sk_…`). We store it encrypted on the number, the same way a Meta access token is stored today.
9. **Number ids.** The live app's details and its first webhook carry `phone_number_id` and the WABA id. We then create the `wa_business_numbers` row (§5).
10. **Business-scoped IDs.** `PUT /partner/app/{appId}/config/bsuid` with `enableBSUIDV3: true`, which works only once the app is live. Without it, Gupshup's webhooks leave out `from_user_id`, and WA-A §4 needs it.
11. **Send** with `POST /partner/app/{appId}/v3/message` and the app token. The body is Meta's message JSON: text, interactive, image or document by link, and templates. The response is Meta's shape, but its `messages[0].id` is **Gupshup's** message id (see §4).

### 1b. What needs approval, beta access or Meta Tech Provider status

| What | Needs | Source |
|---|---|---|
| A Gupshup partner account (new partners) | A Meta **Solution ID**, so Ally must be a Meta Tech Provider: business verification (done 23 Nov), App Review for advanced `whatsapp_business_messaging` and `whatsapp_business_management`, access verification, the Meta app set to Live, then a Partner Solution shared with Gupshup's partner app | "Get Solution ID from Meta" |
| The onboarding APIs (create app, embed link) | "An approved Solution ID" and a single Gupshup wallet | "Onboarding APIs" |
| Signup hosted on **our own** Meta app, with Gupshup's credit line | Tech Provider status. Gupshup lists it as an option for Tech Providers. The brief says it is in beta for select partners; the docs I read don't say so either way. **Ask Gupshup** | "Solution Partners and Tech Providers" |
| Signup hosted **by Gupshup** (the embed link) | The partner account only; Gupshup hosts the Facebook flow | Onboarding APIs |
| Coexistence (keep the WhatsApp Business app) | Nothing extra. If an app doesn't show the option, an enablement API turns it on | "Coexistence" |
| Universal Tokens (the new credential) | A partner **admin** with a client secret made in the last 90 days | "Universal Tokens" |
| Business-scoped IDs on v3 | A live app; one API call | "API to enable BSUID flag" |

**The order this sets:** Meta App Review (Shehbaz, now) → share the Partner Solution with Gupshup → Gupshup approves the partner account → we build and test against a test app. The code (§5) can be built and tested on recorded payloads before approval. Only the live check waits.

**If Gupshup says no to 1a before approval,** the only Gupshup route left is the manual one. The Ally team onboards each organisation inside Gupshup's own portal (create the app, "Go Live", the Facebook flow) and pastes the app id into Ally. Even that needs the partner account to get an app token for the v3 API. So the partner account is the gate for every Gupshup route.

## 2. What Shehbaz must set up and ask

### Set up

1. **Finish Meta Tech Provider.**
   - App Review: two videos, one of a message sent and received, one of a template being created. Gupshup accepts recordings of WhatsApp Manager or their APIs.
   - Access verification, then switch the Meta app to Live.
2. **Create the Partner Solution** in the Meta App Dashboard (WhatsApp use case → Partner Solutions):
   - Name it "Ally Gupshup OD" (no special characters).
   - Enter Gupshup's partner app id from their guide. The partner shows as "OneDirect".
   - Set **"Send messages" to "ONLY MY PARTNER"**. "ONLY ME" can't be changed later and Gupshup will reject it.
3. **Sign up at partner.gupshup.io** with that Solution ID and name. Then wait for Gupshup's approval email.
4. **Security.**
   - Complete the Partner Portal security wizard.
   - Generate a **client secret**. Gupshup recommends at most 3 months' expiry for admins, and from **18 Jan 2027 every client secret expires within 3 months**, so this is a recurring task: put a reminder in the calendar.
   - Add a second admin. Up to three admins are allowed, and only admins can make Universal Tokens.
   - Turn off **app auto-linking**, as Gupshup advises (Nov 2026 changelog).
5. **Wallet.**
   - Recharge it: prepaid, in US dollars, $10 minimum.
   - Set the billing email. Gupshup emails it when the balance reaches $5.
   - Mark one wallet as the default.
6. **Decide who pays Gupshup** (the brief's open decision). See §4 Pricing.

### Ask Gupshup

1. Can a new partner be approved, and use **Create App and the embed link**, while our Solution ID is pending?
2. Is **signup hosted on our own Meta app** (with Gupshup's credit line) open to Ally, or only the embed link?
3. The passthrough guide says prepaid partners must ask support to convert to **postpaid**. The v3 send can also return "Callback Billing must be enabled for this API". What must be switched on for us?
4. Is the send response's `messages[0].id` always the **`gs_id`** on that message's statuses? (The docs call one "GUPSHUP_MESSAGE_ID" and the other "Gupshup message ID".)
5. Media:
   - Does an incoming file's `url` (`filemanager.gupshup.io/…`) need the app token?
   - Which download limit is right? "Download Media" says 5 an hour; "Partner Rate Limits" says 10 successful downloads a minute. Voice notes depend on the answer.
6. Which v3 endpoint does **mark as read and typing** use? The guide's link points at a voice-call page.
7. Our **partner price**: the Gupshup fee per message, any cap (`gsCap` appears in usage), and an **INR wallet** (the login response has an `enableInrWallet` flag).
8. **Data:**
   - Which storage region is used for Indian apps?
   - How long does Gupshup keep message content and media?
   - Will they sign a data processing agreement?
   (Mental-health message text passes through them.)
9. When will the legacy **app token (`sk_`)** stop working, now that Universal Tokens replace it?
10. What do the embed link's `user` and `lang` parameters accept? Is Hindi available?

### Production settings (names only; values go in Ansible Vault, never in the repo)

| Name | What it is |
|---|---|
| `GUPSHUP_PARTNER_EMAIL` | The partner login email (an admin) |
| `GUPSHUP_CLIENT_SECRET` | Exchanged for the 24-hour partner token. Rotated at least every 3 months |
| `GUPSHUP_WALLET_ID` | Optional. The wallet new apps bill to; without it, the default wallet |
| `GUPSHUP_PARTNER_BASE_URL` | Optional. Gupshup's public partner API address by default |
| `ASSISTANT_GUPSHUP_ENABLED` | Kill switch, like WA-B's and WA-C's. While off, no new Gupshup setups start and Gupshup numbers' sends wait |

**Not settings:** each app's token and each number's webhook secret. They are made per number, stored encrypted in the database with the existing `WHATSAPP_CREDENTIALS_ENCRYPTION_KEY`, and never logged.

**Later, when Gupshup retires the app token:** a `GUPSHUP_UNIVERSAL_TOKEN` (60 days at most) from which we mint short-lived app tokens (24 hours at most). That needs rotation work, so it's a follow-up, not WA-G.

## 3. Webhooks: authentication, and telling Gupshup from Meta

**Gupshup doesn't sign its webhooks.** There's no HMAC like Meta's `X-Hub-Signature-256`. What they offer:
- custom headers on every callback (the subscription's `meta` field: "users can set custom headers for the URL which can be used for authentication");
- a published list of source IPs.

**Our plan, three checks before anything in the body is trusted:**

1. **A route of its own:** `POST /v1/webhook/whatsapp/gupshup/:webhookKey`. The key is the number's existing unguessable `webhook_key`, the same pattern as a manual Meta number's URL today. The URL decides which number this is, never the body.
2. **A secret header.** When we subscribe, we set `meta={"X-Ally-Webhook-Secret": <a random 32-byte value made for this number>}`. On each request we compare the header with the stored value, in constant time (as `safeEquals` does). A missing or wrong header gets a 403, as a bad Meta signature does.
3. **A consistency check.** The body's `gs_app_id` must equal the number's app id. Each message's `metadata.phone_number_id` must equal the number's, as `receiveForNumber` already filters.

**IP allowlist: optional, at the proxy (infra), not in code.** Gupshup added four IPs in April 2026, so a hard-coded list would break silently. A wrong IP should be logged, not refused, until infra owns the list.

**Telling a Gupshup event from a Meta one:**
- **By URL.** Gupshup events only ever arrive on `/gupshup/:key`. Meta's arrive on the bare path or `/:key`.
- **In the body,** as a second check: Gupshup adds a top-level `gs_app_id`, a `gs_id` on statuses, and fields Meta never sends (`platform-event`, `account-event`, `billing-event`, and `statuses[].type = "set-callback"`).
- We never route by sniffing the body, because the body is untrusted until the header is checked.

**What the Gupshup route must also do:**
- **Answer 2xx fast.** Gupshup retries after 10 seconds and wants an answer in under a second. We already reply before doing any work.
- **Acknowledge and ignore** `platform-event` (`connectivity-check`, sent from time to time, which they ask partners to answer), `set-callback`, and any type we don't know.
- **Subscribe to v3 only.** With both v2 and v3, Gupshup sends every event twice. Our dedupe by message id would cope anyway.

## 4. What differs from Meta

### Message ids and statuses (the one real trap)

- **The id doesn't match.** A Gupshup send returns **Gupshup's** id. The `sent`, `delivered`, `read` and `failed` statuses that follow carry Meta's wamid in `id` and Gupshup's id in `gs_id`. WA-A's `wa_message_statuses`, CR1's pricing lookup and WA-B's `wa_outbound_sends.provider_message_id` all match on `statuses[].id`. Left alone, no Gupshup status would ever match a sent message: no ticks, no failures, no costs, and WA-C's results would stay at "sent".
- **The fix is one function.** The Gupshup webhook normalises the body before the existing recorders see it: `statuses[].id := gs_id`, with the wamid kept beside it. Nothing downstream changes.
- **New statuses.** `enqueued` arrives before `sent`. WA-A's `isStatus` already ignores it.
- **Failures before Meta.** A send Gupshup refuses before Meta sees it arrives as `failed` with only `gs_id` and a **Gupshup** code (the docs show `4003`). It still matches after the normalisation. It needs a plain line in `failedSendReason`.
- **Incoming messages** carry Meta's wamid, so our dedupe key is unchanged.

### Errors and WA-B's send engine

- **At send time, Gupshup answers `{"status":"error","message":…}`** with an HTTP status and no Meta error code. A `GupshupError` keeps the HTTP status in `response.status`, so `classifyFailure` keeps its rules unchanged:
  - 5xx and 429 retry;
  - other 4xx fail;
  - a timeout or an answer with no id is **uncertain and never re-sent** (WA-B's rule holds; Gupshup takes no idempotency key either).
- **More failures arrive later.** Gupshup accepts a send first and passes Meta's verdict on afterwards. Meta refusals that a direct send would get at once (for example 131047, outside the window) come back as `failed` statuses with Meta's code. WA-B's row says `sent`, then WA-A's status marks the message failed. WA-C's auto-pause already counts both. The cost: a transient Meta error (130429, 131056) that arrives as a status isn't retried. The same is true of Meta's own late failures today.
- **The payment failure changes.** With Gupshup's credit line, Meta's 131042 ("no payment method") should not happen. An **empty Gupshup wallet** takes its place: its code or message is unknown until we see one. It needs its own line, and it should alert Ally, not the organisation, if Ally pays.
- **The rest of WA-B is unchanged:** window, quiet hours, opt-in, at-risk, credits, daily limit (Meta's tiers are the same), pacing, backoff. Gupshup "does not check template matching or opt-in", which WA-B already does.

### Templates

Templates go through **Gupshup's own template API** (form fields), not Meta's JSON:

- **Create:** `POST /partner/app/{appId}/templates` with:
  - `elementName` (the name), `languageCode`, `category` (MARKETING, UTILITY or AUTHENTICATION);
  - `templateType=TEXT`, `vertical`;
  - `content` (the body with `{{1}}`, at most 1,024 characters, the same as Meta), `header` and `footer` (60 each);
  - `buttons` as a JSON array;
  - `example` (the whole body with examples filled in, not one example per detail as Meta wants);
  - `enableSample=true`.

  The response's status is `PENDING`.
- **Edit:** `PUT /partner/app/{appId}/templates/{templateId}`, using **Gupshup's** template id, not Meta's.
- **List:** `GET /partner/app/{appId}/template/list?pageNo=1&pageSize=100`, the paginated endpoint. The old `/templates` list is **deprecated from 14 Dec 2026**. Each row has Gupshup's `id`, Meta's id as `externalId`, `elementName`, `languageCode`, `status`, `category`, `data` (the body and footer joined), and `reason` when rejected.
- **Status updates** arrive in Meta's shape (`message_template_status_update`, with **Meta's** template id) on the TEMPLATE mode. WA-B's `parseTemplateStatusUpdates` works unchanged.
- **What this means for WA-B:**
  - `wa_message_templates` needs a `provider_template_id` column (Gupshup's id, for edits). `meta_template_id` keeps Meta's id (Gupshup's `externalId`), which status updates match on.
  - Ally's `template-limits.ts` checks still run first, unchanged.
  - The Gupshup provider maps to and from these fields inside `createTemplate`, `editTemplate` and `listTemplates`. The service stays the same apart from passing the right id to edit.
- **What this means for the templates screen:**
  - "Get from Meta" should read "Get from WhatsApp" for both routes. That's a text change, for the texts file.
  - The rejection reason comes from Gupshup's `reason`.
  - Gupshup may suggest a `correctCategory` (Meta's miscategorisation alert). Showing it is a nice-to-have.
  - Sending templates uses Meta's components through the passthrough, so `sendComponents` is unchanged.

### Media

- **Incoming:** v3 media events are Meta's shape plus a `url` on Gupshup's file manager. Gupshup says:
  - store the file at once (WA-A already does);
  - never fetch media older than 7 days;
  - stop asking for a media id that returned 400 or 404 ("Invalid Media Id"). More than 20 invalid requests an hour blocks downloads for that app for an hour.

  So `InboundWhatsAppMedia` gains an optional `url`. The Gupshup `downloadMedia` fetches it (with the app token if Gupshup says so), honours WA-A's 25 MB cap, and never retries a 400 or 404.
- **Outgoing:** v3 image and document sends accept Meta's `{ "link": … }`, so WA-A's signed-link sends work as they are. A media-id upload (`POST /partner/app/{appId}/media`, up to 100 MB) is there if a link ever fails.
- **Voice notes:** `audio.voice: true` comes through as on Meta.

### Pricing

- **Meta's rates are passed through,** and **Gupshup adds its own fee per message.** Its daily usage API shows `waFees` and `gsFees` separately in US dollars. Billing events (BILLING mode) say whether each message was charged and by whom (`source: whatsapp` or `gupshup`) but carry **no amounts**.
- **Ally's Gupshup wallet pays both.** So with the Gupshup route the organisation adds no payment method with Meta, and Ally carries the cost unless we bill it on.
- **What CR1 and WA-C need:**
  - CR1's cost ledger records Meta's rate from `whatsapp_rates` today. For a Gupshup number, add Gupshup's fee (a setting per message, once we know our partner price), and later reconcile daily from the usage API.
  - WA-C's preview estimate needs the same addition.
  - The decision on who pays (the brief) decides whether the credits charge includes the Gupshup fee.
- **Two pricing notes from Gupshup's pages that affect both routes:**
  - Meta charges for **service messages from 1 Oct 2026**, with waivers for eligible non-profits and some non-government accounts extended through Q1 2027. Check CR1's rates.
  - Meta **ends marketing messages on the Cloud API on 13 Oct 2027.** They move to Marketing Messages Lite. WA-C's campaigns will need that move on both routes. Noted for a later chunk, not WA-G.

### Statuses of the account (for the guided setup's checklist)

These come on the ACCOUNT and TEMPLATE modes, and map straight onto the brief's checklist:

| Checklist step | Event |
|---|---|
| Number added and verified, the app live | `account-event` with `status-event` / `ACCOUNT_VERIFIED` |
| Display name approved | `phone_number_name_update`: APPROVED, REJECTED or DEFERRED, with the reason |
| Business confirmed with Meta | `account_review_update`: APPROVED or REJECTED |
| First templates approved | `message_template_status_update` |
| Warnings | `account_update` (violation, restriction, ban) and `phone_number_quality_update`. WA-C's auto-pause already reads both |
| Payment method | Not an event on this route. The step reads "Ally's WhatsApp account" when Ally pays. A low wallet is an Ally admin alert |

## 5. The per-number provider plan

### The shape

- **Every provider call already takes the number's credentials** (`creds: WaNumberCredentials`). So the provider is chosen by **what's in the credentials**, not by what's injected:
  - `WaNumberCredentials` gains `provider?: 'meta' | 'gupshup'` and `appId?: string`;
  - a new `WhatsAppProviderRouter` implements `WhatsAppProvider` and passes each call to Meta or Gupshup by `creds.provider`.
- **Missing or `'meta'` means Meta,** so the env platform number and every existing number are unchanged.
- **The module's `WHATSAPP_PROVIDER` factory returns the router.** The 11 places that inject the provider don't change. Those are the inbound service, the Inbox sender, media, the send engine, templates, sign-in, admin, business numbers and the webhook. So WA-A's statuses, WA-B's engine and templates screen, and WA-C's campaigns run on both routes with no change to their rules, as the brief asks.

### Files

| File | Change |
|---|---|
| `ally-be/src/database/migrations/1992800000000-WhatsAppNumberProvider.ts` (new) | See Migration below | <!-- docs-path-lint: planned -->
| `whatsapp/enum/whatsapp.enum.ts` | `WaBusinessNumberSource.GUPSHUP`; the setup steps and their states |
| `whatsapp/entity/wa-business-number.entity.ts` | `provider`, `gupshupAppId`, `webhookSecretEnc` |
| `whatsapp/type/whatsapp-provider.interface.ts` | `provider` and `appId` on `WaNumberCredentials`; optional `url` on `InboundWhatsAppMedia` |
| `whatsapp/provider/meta-payloads.ts` (new) | The message bodies for text, interactive, media and templates, moved out of `meta-whatsapp.provider.ts` so both providers build the same JSON | <!-- docs-path-lint: planned -->
| `whatsapp/provider/meta-whatsapp.provider.ts` | Uses `meta-payloads.ts`. No change in behaviour; its specs stay as they are |
| `whatsapp/provider/gupshup-partner.client.ts` (new) | Partner token (cached 24 h), create app, contact, embed link, subscription, app token, app details and health, BSUID flag, wallet balance, daily usage. Never logs a token or the secret header | <!-- docs-path-lint: planned -->
| `whatsapp/provider/gupshup-whatsapp.provider.ts` (new) | `GupshupError`; sends through `/v3/message`; `downloadMedia` by the event's URL; templates through Gupshup's template API; `parseInbound` reuses Meta's parser plus `media.url`; no `verifyRequest` signature (the header check lives in the route) | <!-- docs-path-lint: planned -->
| `whatsapp/provider/whatsapp-provider.router.ts` (new) | The router | <!-- docs-path-lint: planned -->
| `whatsapp/util/gupshup-webhook.ts` (new) | `normaliseGupshupBody` (the `gs_id` swap; drop platform, set-callback and billing events) and `parseSetupEvents` (live, display name, review) | <!-- docs-path-lint: planned -->
| `whatsapp/whatsapp.module.ts` | The factory returns the router; register the new classes |
| `whatsapp/controller/whatsapp-webhook.controller.ts` | `POST gupshup/:webhookKey`: header check, normalise, then the same four recorders and the same enqueue as `receiveForNumber`. The existing three routes are untouched |
| `whatsapp/service/whatsapp-business-number.service.ts` | `toResolved` fills `provider` and `appId`; `connectGupshup` at go-live; `disconnect` also deletes the Gupshup subscription; the credentials cache is unchanged |
| `whatsapp/outbound/templates/message-templates.service.ts`, `meta-template.ts` | `provider_template_id` stored on sync and create; edits pass it to a Gupshup number |
| `whatsapp/wa-a-copy.ts` | Plain reasons for Gupshup's own failure codes and an empty wallet |
| `billing/service/whatsapp-pricing.service.ts` | Gupshup's fee added for Gupshup numbers |
| `config/` (app config) | The settings in §2 |
| New setup service and controller, and the web screens | Parts 2 and 3 of the brief, after the mock is approved |

### Migration (additive only)

- **`wa_business_numbers`** gains three columns:
  - `provider varchar(16) NOT NULL DEFAULT 'meta'`;
  - `gupshup_app_id varchar(64) NULL`, unique among live rows;
  - `webhook_secret_enc text NULL`.

  Every existing row becomes `meta`. `phone_number_id` and `waba_id` **stay required**: a Gupshup number gets its row only at go-live, when both are known.
- **`wa_number_setups`** (new) holds a setup while it waits, sometimes for days:
  - `chatbot_id`, `route` (`gupshup`, `meta_own_app` or `ask_ally`), `gupshup_app_id`;
  - the embed link's creation time (to reuse it within 5 days);
  - one state per checklist step (done, waiting or needs you), with when it changed and the reason;
  - `business_number_id` once connected.

  Keeping it out of `wa_business_numbers` means no nullable ids there, and nothing that reads numbers today sees a half-made one. It is also what lets a person leave and come back where they were.
- **`wa_message_templates`** gains `provider_template_id varchar(64) NULL`.

### What stays the same for Meta numbers

Everything:
- the three existing webhook routes and their signature check;
- `MetaWhatsAppProvider`'s behaviour and specs;
- the env platform number;
- manual numbers;
- every WA-A, WA-B and WA-C rule;
- the dedupe key;
- crisis, opt-out and access control.

The only change a Meta number sees is that `creds.provider` is `'meta'` and the router passes the call straight through.

### Tests this enables (from the brief)

- Recorded v3 webhooks (text, voice note, image, button tap, each status, a failed send including a Gupshup-only failure, `platform-event`, `set-callback`) go through `normaliseGupshupBody` and produce the same rows as their Meta fixtures.
- Payload equality: the Gupshup provider posts byte-for-byte the JSON the Meta provider would.
- Two numbers on two routes in one account each use their own provider.
- A missing or wrong header gets a 403. A `gs_app_id` that doesn't match is ignored.

## 6. Open questions and risks

| # | Question or risk | Who answers |
|---|---|---|
| 1 | Can a new partner use the onboarding APIs before the Solution ID is approved? If not, no Gupshup route works until Meta's App Review is done | Gupshup (Shehbaz asks) |
| 2 | Meta App Review time is outside our control, on either route | Meta. Shehbaz submits |
| 3 | Is our own-app signup with Gupshup's credit line open to Ally (the "beta" in the brief)? | Gupshup |
| 4 | Prepaid or postpaid for the passthrough, and "Callback Billing" | Gupshup |
| 5 | Is the send response id always the status `gs_id`? Everything in §4 rests on it. **Verify on the first live send** | Gupshup; then our live check |
| 6 | Media URL authentication, and the real download limit (5 an hour would break voice notes for a busy number) | Gupshup |
| 7 | The typing indicator endpoint on v3. Until we know, Gupshup numbers show no "typing…", which is optional in the interface | Gupshup |
| 8 | Who pays Gupshup's fee: passed on in credits, or Ally carries it? The checklist's payment step and CR1's ledger depend on it | Shehbaz (brief's open decision) |
| 9 | Our partner price and an INR wallet. India moves to INR billing on 31 Dec 2026 (WA-C notes) | Gupshup |
| 10 | **Another processor of mental-health message text.** The Meta provider's own comment chose Meta over a BSP partly for "one fewer vendor holding … phone numbers and question text". Needs a DPA, the storage region and Gupshup's retention, and an update to the privacy notice | Shehbaz, with legal |
| 11 | **Client secret expiry.** Every 3 months from 18 Jan 2027. A missed rotation stops every Gupshup number's sends at the next login. Mitigation: an admin alert 14 days before (we can store the expiry date, not the secret's age) and a clear failure line | Shehbaz (process); WA-G (alert) |
| 12 | The legacy app token is "phasing out" with no date. Moving to Universal Tokens means a 60-day rotation and minting per-app tokens | Gupshup (date); a later chunk |
| 13 | The template list's old endpoint stops on 14 Dec 2026. Use the paginated one from the start | WA-G (build) |
| 14 | Coexistence limits to tell people in question 1 of the setup: the WhatsApp Business app must be version 2.24.17 or newer and **at least 3 months old with active messaging**; no payment method on the app; no blue tick; the profile picture can't change afterwards; Meta's eligibility rules aren't published, and Meta has open bugs | Texts (Shehbaz approves); Gupshup for current issues |
| 15 | Gupshup's source IPs change, so enforce them at the proxy or not at all | Infra |
| 16 | Marketing messages leave the Cloud API on 13 Oct 2027 (Marketing Messages Lite instead), for both routes | A later chunk (WA-C follow-up) |
| 17 | The Context Library wasn't reachable in this session (no `context-library` MCP at the monorepo root), so no codes are cited | Next session in `ally-be/` |

## What changes in the brief

1. **"A self-serve route before Ally becomes a Meta Tech Provider"** isn't supported by Gupshup's docs. The partner account and the onboarding APIs need an approved Solution ID. Gupshup shortens the rest (credit line, hosted signup, an easier review), but App Review is the critical path either way. Keep the Meta Tech Provider application moving: it's now the gate for Gupshup too.
2. **The checklist's "Payment method" step** is not the organisation's on the Gupshup route if Ally pays. It becomes an Ally-side wallet check.
3. **Statuses must be matched by `gs_id`.** The brief's line "statuses go through that number's provider" needs this one normalisation to be true.
4. **Setups live in their own table** (`wa_number_setups`), not as half-filled numbers.
5. **Question 1 of the setup** ("Do you already use this number on WhatsApp?") has a real answer through Gupshup: coexistence, with the limits in risk 14.

## Sources (Gupshup partner docs, read 3 Dec 2026)

`docs/`: what-is-sp-tp, get-solution-id-from-meta, onboarding-apis, introduction, commissions (wallet), generate-secret-and-token, partner-authentication-guide-universal-tokens-ut-overview, partner-rate-limits, webhook-key-points, set-callback-url-1, events (v3), pmp-events, platform-events-1, whatsapp-passthrough-apis-for-partners, media-management, gupshup-ip-allowlisting, co-existence-closed-beta-phase, api-to-enable-bsuid-flag-for-an-app, pricing, mark-message-as-readtyping-indicator. `reference/`: post_partner-account-login, get_partner-app-appid-token, post_partner-app, get_partner-app-appid-onboarding-embed-link, put_partner-app-appid-onboarding-contact, setsubscription-api-v3, post_partner-app-appid-v3-text-message, post_partner-app-appid-v3-message-14, post_partner-app-appid-templates-6, get_partner-app-appid-templates, gettemplatespaginated, put_partner-app-appid-templates-templateid-1, post_partner-app-appid-media-1, downloadmedia, get_partner-app-appid-wallet-balance, get_partner-app-appid-usage, mintuniversalapptoken. `changelog/`: november-2026, october-2026. All at `https://partner-docs.gupshup.io/<path>.md`.
