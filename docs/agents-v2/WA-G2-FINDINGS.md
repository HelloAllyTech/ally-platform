# WA-G2 findings: connecting a business's own Gupshup numbers

> **Superseded in part (4 Dec 2026, Step 0 review):** see the WA-G2 section of `WA-G-FINDINGS.md`. This draft missed that self-serve apps take Meta-format v3 sends (`/wa/app/{appId}/v3/msg`) and that an app can be linked to Ally's partner account, which makes WA-G's route work unchanged. Kept as the reference for Gupshup's v2 (Gupshup-format) events.

Step 0 for WA-G2, written 4 Dec 2026, from Gupshup's self-serve docs (read 4 Dec; sources at the end) and the code merged in WA-G (#464). Nothing here has called Gupshup.

## Summary

- **The client:** a business that already has its own Gupshup account, with several numbers on it, wants those numbers answered by an Ally assistant. They agreed to give Ally their Gupshup credentials.
- **This is not WA-G's route.** WA-G speaks Gupshup's *partner* API (Meta's message format, Ally's partner account, which waits on Meta's App Review). A business's own account speaks Gupshup's *self-serve* API: form fields, Gupshup's own message and webhook format, and the business's own key and wallet. No Meta or Gupshup approval is needed for Ally.
- **The plan:** a third provider, `gupshup_self`, behind WA-G's per-number router. Its webhook turns Gupshup's v2 events into Meta's shape, as WA-G's turns v3 into Meta's, so everything after the webhook (the queue, the inbound worker, ticks, costs, templates, campaigns) is unchanged. Sending, templates and mark-as-read get their own small adapters.
- **Three things change the shape of the work:**
  1. **API keys stop working on 31 March 2027.** Gupshup is moving to an account-wide Customer Secret (up to 90 days), from which 24-hour Customer App Tokens are made. We start with the API key (the only credential every reference page documents) and build the token path before the deadline, once a live call proves which endpoints take it.
  2. **Gupshup's self-serve webhooks carry no secret and no signature.** The URL is the only proof a call is from Gupshup, unless Gupshup gives us its source IPs. That needs a decision (§4).
  3. **v2 events don't carry Meta's phone number id or business account id.** Ally keys every number on `phone_number_id`, so these numbers get an id of our own (§5).
- **Size:** about one chunk. The admin "connect" form is for Ally staff first; owners get it in the guided setup later.

## 1. How each piece maps

| Piece | Gupshup self-serve | What we build |
|---|---|---|
| Credentials | Per app: app id, app name (`src.name`), the number (`source`). Per account: API key (header `apikey`), until 31 Mar 2027; then the Customer Secret (header `X-Customer-Secret`) mints a 24-hour token at `POST /wa/app/{appId}/auth/app-token`, used as `Authorization: Bearer` | Stored on `wa_business_numbers`, the key or secret encrypted like a Meta token. A token cache (23 h) for the secret path |
| Send a session message | `POST https://api.gupshup.io/wa/api/v1/msg`, form-encoded: `channel=whatsapp`, `source`, `destination`, `src.name`, `message` (a JSON string). 200 `{"status":"submitted","messageId"}` | `sendText`, `sendMedia`, `sendInteractive` build the `message` JSON from our existing types |
| Text | `{"type":"text","text","previewUrl":false}`, 4096 characters | Direct |
| Reply buttons | `{"type":"quick_reply","msgid","content":{"type":"text","text","caption"},"options":[{"type":"text","title","postbackText"}]}`, 3 at most | From `WhatsAppInteractive` buttons; `postbackText` carries our button id |
| List | `{"type":"list","title","body","footer","msgid","globalButtons":[{"type":"text","title"}],"items":[{"title","options":[{"type":"text","title","description","postbackText"}]}]}` | From `WhatsAppInteractive` lists; the same limits as Meta's |
| Image, document | `{"type":"image","originalUrl","previewUrl","caption"}`; `{"type":"file","url","filename"}` | WA-A's signed links work as they are |
| Reply to a message | `"context":{"msgId"}` inside `message` (Cloud API apps, 30 days) | Not used today; noted |
| Template send | `POST /wa/api/v1/template/msg`, `template={"id":<Gupshup template id>,"params":[…]}`, media templates add `message`. **202** `{"status":"success","messageId"}` | `sendTemplate` looks up the Gupshup id (`provider_template_id`, from WA-G) and flattens our filled components into `params` |
| Templates list | `GET /wa/app/{appId}/template?pageNo=0&pageSize=100`; items carry `id` (Gupshup), `externalId` (Meta), `elementName`, `languageCode`, `category`, `status`, `data`, `containerMeta` (a JSON string) | `listTemplates`, mapped like WA-G's `fromGupshupTemplate`. **Creating and editing templates stays in the business's Gupshup dashboard** for now |
| Mark as read | `PUT /wa/app/{appId}/msg/{wamid}/read`, 202 | `showTypingIndicator` marks read. Gupshup documents no typing indicator, so these numbers show no "typing…" (optional in the interface) |
| Media in | The event carries `url` (`filemanager.gupshup.io/…`), `contentType`, `urlExpiry` (7 days in every sample) | `downloadMedia` fetches that URL, only on `*.gupshup.io` over https, as WA-G does. Whether it needs the key is not in the docs: try without, then with |
| Health check | Templates list (proves app id and key) | `checkConnection` |

**Failure rules stay WA-B's:** 5xx and 429 retry, other 4xx is failed, no answer is uncertain and never sent again. Gupshup's own failure codes (1002 not on WhatsApp, 1003 wallet low, 1005 template match, 1008 not opted in, 1012 opted out, 4001 rate limited, 4003, 4005 paused template) get plain lines next to WA-G's 4003.

## 2. Webhook events, and turning them into Meta's shape

Gupshup posts one event per call: `{"app","timestamp","version":2,"type", "payload"}`. `normaliseGupshupV2(body, number)` makes the Meta envelope `entry[].changes[].value` with our number's ids in `metadata`, then:

| v2 event | Becomes |
|---|---|
| `message` text: `payload.payload.text`; a template button tap has `payload.payload.type:"button"` | `messages[]` text, or `button` with the tapped text |
| `message` `image`, `audio`, `video`, `file`, `sticker`: `url`, `contentType`, `caption`, `name` | `messages[]` media with WA-G's `url` field, so `downloadMedia` gets it. Our own id is `payload.id` |
| `message` `button_reply`, `list_reply` (session buttons and lists) | `messages[]` `interactive` with our id from `postbackText`. **The exact inbound shape isn't in the docs.** Recorded on the first live tap; until then the parser also accepts the reply's title, as BT1 does for typed answers |
| `message` `location`, `contact`, `reaction` | As Meta's |
| `message` `request_welcome` | Dropped (no text) |
| `message-event` `enqueued` (`payload.id` = Gupshup id, `payload.payload.whatsappMessageId`) | Dropped. It only says Gupshup accepted the send |
| `sent`, `delivered`, `read` (`payload.id` = WhatsApp id, `payload.gsId` = Gupshup id, `payload.payload.ts` in seconds, `pricing` on `sent`) | `statuses[]` with **`id := gsId`** (what the send returned and what WA-A, CR1, WA-B and WA-C recorded), `timestamp := ts`, `pricing` carried |
| `failed`, sync (`payload.id` = Gupshup id) and async (`payload.gsId`), with `payload.payload.code` and `reason` | `statuses[]` `failed` with `errors[{code,title}]` |
| `deleted`, `mismatch` | Dropped, logged at debug |
| Events more than a week late carry no `gsId` | Dropped: nothing to match them to |
| `template-event` `status-update`, `category-update`, `quality-update` | Meta's `message_template_status_update` (and category, quality) keyed by the template's Meta id, looked up from `provider_template_id` |
| `account-event`, `billing-event`, `user-event`, `platform-event` (connectivity check) | Acknowledged and dropped. A quality drop in `account-event` is a later addition for WA-C's auto-pause |

The rule from WA-G holds: **match statuses on Gupshup's id first.** `id` changes meaning from one event type to the next.

## 3. What the business must set in its Gupshup dashboard

Gupshup sets the callback only in the dashboard (no API documented). Per app:

1. **Webhooks → paste Ally's URL** for that number (shown in Ally's connect form) and Add Webhook.
2. **Tick the message events Sent, Delivered and Read**, and system events for templates. Enqueued and Failed are on by default.
3. **One callback per app.** Pointing it at Ally stops whatever received it before. If another system still needs the messages, someone must forward them; Ally won't relay.
4. **Coexistence apps** (the number also on the WhatsApp Business app) get Meta-format v3 events with a media id instead of a URL. Out of scope for the first number; we check which kind each app is before connecting it.

## 4. Webhook authentication: needs a decision

Gupshup's self-serve webhooks have **no header we can set and no signature**. The docs offer only IP allow-listing, through Gupshup support. What we can do:

1. **An unguessable URL per number** (the existing 32-byte `webhook_key`). The URL decides the number, never the body.
2. **The body's `app` must be that number's app name**, and a message's `payload.source` must look like a phone number.
3. **Gupshup's source IPs**, if the business asks support for them, checked in the route (behind Caddy's forwarded address).
4. **A rotate button** that gives the number a new URL, for when one leaks.

**The risk without IPs:** anyone who learns a number's URL can post a fake message "from" any phone, and the assistant would answer that phone from the business's number, at the business's cost. WA-B's daily send limit and the opt-out checks bound it, but don't stop it. **My recommendation:** ship with 1, 2 and 4, ask for the IPs on day one, and turn on the IP check as soon as we have them. You decide whether the first live number waits for the IPs.

## 5. The number's identity

Ally finds a number by `phone_number_id` (unique, 64 characters) and checks each inbound message against it. v2 events carry neither Meta's phone number id nor the business account id, and the self-serve API documents no call that returns them.

- **The id:** `gs:<appId>` in `phone_number_id`; `waba_id` left empty until Gupshup's business details give it. Unique already, never sent to Meta.
- **The webhook sets it:** the route knows the number from the URL, so `normaliseGupshupV2` writes that id into each message's `metadata`. WA-G's check (a message must be for the URL's number) holds as it is.
- **`provider` gains `'gupshup_self'`:** a migration widens the CHECK and requires an app id, app name and source number for it. Additive.

## 6. Who pays, and Ally's credits

Every message is paid from **the business's own Gupshup wallet** (failure 1003 when it's low). CR1 charges owners credits for WhatsApp costs Meta bills to Ally. **For these numbers Ally pays Meta nothing**, so my recommendation is: record the cost from `pricing` for reports, but charge no WhatsApp credits. Assistant (AI) credits are charged as for any number. Your decision; it changes one rule in CR1's ledger.

## 7. What gets built, in order

1. **The migration and entity:** `provider = 'gupshup_self'`, `gupshup_app_name`, `gupshup_source`, the key or secret encrypted in the existing token column, and `gupshup_auth` ('api_key' | 'customer_secret').
2. **`GupshupSelfServeProvider`:** sends, templates list and send, mark-as-read, media download, health check, failure classification, the token cache for the secret path. Never logs a key, secret or token.
3. **The router** picks it for `provider = 'gupshup_self'`. Meta and WA-G's Gupshup unchanged, proved by the router spec.
4. **The webhook:** `POST /v1/webhook/whatsapp/gupshup-self/:webhookKey`, the checks in §4, `normaliseGupshupV2`, then exactly the Meta path. Recorded v2 fixtures for every row in §2.
5. **The pause-sends switch WA-G left open,** now for both Gupshup kinds: `ASSISTANT_GUPSHUP_SENDS_ENABLED` (default on for self-serve numbers once connected; one switch to hold every Gupshup send queued). Needed before the first live number.
6. **"Connect an existing Gupshup app"** in Assistants admin → Channels & numbers (Ally staff only): assistant, app id, app name, number, key; a live check (templates list) before saving; then the webhook URL to copy, with §3's steps beside it. Texts in `TEXTS-WA-G2.md` for approval before the screen is built.
7. **Templates:** synced on connect and from the list's status; created and edited in Gupshup's dashboard.
8. Tests (unit, Postgres on a scratch database off Docker, Playwright for the form), notes, PR doc, Progress row.

**Not in WA-G2:** owners connecting their own Gupshup app from the guided setup; creating templates through Gupshup's self-serve API; coexistence apps; the Customer Secret path switched on (built, but off until a live call proves which endpoints take the token).

## 8. To ask

**The client:**
1. For each number: the app id and app name, whether it's a Cloud API app, and whether it's a coexistence app.
2. Where each app's callback points now, and whether that system must keep the messages.
3. An API key for Ally (or a Customer Secret, if they've already migrated), shared through a password manager, never email or WhatsApp. Ally holding an account-wide credential means access to every app on the account; they've agreed, but should know.
4. Which number goes first.
5. To ask Gupshup support for **the webhook source IPs** (§4).

**Gupshup:**
1. Can a self-serve app choose **v3 (Meta-format) callbacks**? If yes, §2 shrinks to WA-G's normaliser and §5 gets Meta's real ids.
2. Which endpoints accept the **Customer App Token** (`/wa/api/v1/msg`, `/template/msg`, the template list, mark-as-read)?
3. Does an incoming file's `url` need the key?
4. The inbound shape of a **`button_reply` and `list_reply`**.
5. Is there a **typing indicator** on the self-serve API?
6. Is the business-opt-in check behind failure 1008 still enforced for Cloud API apps?

## 9. Risks

| # | Risk | Owner |
|---|---|---|
| 1 | No webhook authentication beyond the URL until we have IPs (§4) | Shehbaz decides; the client asks Gupshup |
| 2 | API keys end 31 Mar 2027; the token path is unproven live | Built in WA-G2, switched on after a live check |
| 3 | The Customer Secret expires within 90 days and is account-wide: a recurring handover from the client, and a lost secret breaks every number on the account | The client; an Ally admin warning 14 days before |
| 4 | Button and list replies' exact inbound shape is undocumented | First live tap; the title fallback until then |
| 5 | Moving a callback to Ally cuts off the client's existing system | The client confirms per app (§8) |
| 6 | No typing indicator on these numbers | Accepted |

## Sources

Gupshup self-serve docs, `https://docs.gupshup.io/`: `reference/msg`, `reference/session-text-message`, `reference/post_wa-api-v1-msg-1` (list), `reference/quick-replies`, `reference/cta-url`, `reference/sending-text-template`, `reference/sending-image-template`, `reference/get-all-templates-for-an-app`, `reference/get-template-by-template-id`, `reference/mark-message-as-read`, `reference/send-mm-lite-messages-v3`, `docs/session-messages-1`, `docs/interactive-messages`, `docs/what-is-an-inbound-message`, `docs/text`, `docs/media`, `docs/other`, `docs/welcome`, `docs/message-events`, `docs/system-events`, `docs/billing-events`, `docs/platform-webhook-event-connectivity-check`, `docs/webhooks-2`, `docs/set-webhookcallback-url`, `docs/what-is-a-webhook`, `docs/subscriptions-and-notifications`, `docs/coex`, `docs/cats`, `docs/error-and-status-messages`, `docs/wallet`, `changelog/whatsapp-self-serve-platform`.
