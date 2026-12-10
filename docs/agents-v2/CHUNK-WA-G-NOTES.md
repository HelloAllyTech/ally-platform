# Chunk WA-G notes: one provider per number, Gupshup, and the guided setup

Branch `feat/agents-v2-wa-g`, in the worktree `~/Desktop/ally/ally-platform-wa-g`, from master `ac27c98b2`. Brief: `chunk-wa-g.md`. Step 0 findings, approved 3 Dec: `WA-G-FINDINGS.md`. Texts, approved 3 Dec with six changes: `TEXTS-WA-G.md`. Mock: `wa-g/mock/setup.html`. The built screens' review shots: `wa-g/screens/` (1440 and 390, light and dark).

## Where this stops

Part 1 (backend that needs no live Gupshup account) stopped for the mock and texts. Shehbaz approved both on 3 Dec with six changes; part 2 built the screens and Ally admins' view.

| Done when | State |
|---|---|
| Step 0 findings approved | Done (3 Dec) |
| Per-number providers; Gupshup provider and webhooks; Meta unchanged | **Built** (§1–§3) |
| `wa_number_setups` and its states | **Built** (§4) |
| The partner calls behind one client | **Built** (§5), on recorded responses only |
| Mock and texts approved | **Done** (3 Dec, six changes; TEXTS-WA-G.md §"Changes at approval") |
| The guided setup with three routes, the honest checklist and the test message | **Built** (§6) |
| Ally admins' view (brief §3) | **Built** (§7) |
| The texts the build added (loading, errors, the admin view) | **Drafts**, TEXTS-WA-G.md "Added in the build" |

Nothing has called Gupshup or Meta. Nothing ran on Docker or `ally_local`.

## Rules while building, and what they meant

- **Own database, own ports, off Docker.** TF3 runs in its own containers (Postgres 5478, Redis 6380, :8011, :3011, :8097). I installed Postgres with Homebrew (`postgresql@16`; Homebrew has disabled 14) and run it from the scratchpad on **localhost:5479**, database **`ally_wag`**, TCP only. For Playwright (part 2), an admin dev server ran on **:8096** with live reload off (a temporary config, deleted after), so the Docker admin on :8081 was never shadowed.
  - Migrations can't run from an empty database, and making a full copy would have meant reading a Docker database. So the two Postgres specs build only the tables they need (a stub `wa_business_numbers`, WA-B's real `wa_message_templates` migration, a stub `chatbots`), then run WA-G's migration on them, twice, and down and up again.
  - `shared-store.pg.ts` now also accepts a database ending in `_wag`.
  - The Postgres server is stopped with `pg_ctl -D <scratchpad>/pgdata stop`. Its data is throwaway.
- **No secrets anywhere.** Fixtures use made-up tokens that look like Gupshup's (`sk_fake…`, a fake JWT) so the redaction tests mean something. `GupshupError` redacts `sk_…` and JWTs from every message. The partner client never puts the client secret in a URL (a test checks). The sign-up link is never stored or logged.

## How it works

### §1 One provider per number (`provider/whatsapp-provider.router.ts`)

- `WaNumberCredentials` gains `provider?: 'meta' | 'gupshup'` and `appId?`.
- `WhatsAppProviderRouter` implements `WhatsAppProvider` and is what `WHATSAPP_PROVIDER` now gives every caller. It sends each call to Meta or Gupshup by `creds.provider`. **No provider, or `'meta'`, means Meta**, with exactly the arguments it was given.
- The 11 places that inject the provider are unchanged.
- The three calls without credentials (handshake, signature, parse) belong to the Meta webhook and go to Meta. Gupshup's webhook calls the Gupshup provider directly.
- A Gupshup method that doesn't exist (registering a number, say) rejects with a plain error. A missing typing indicator just shows none (Gupshup's v3 endpoint for it is an open question).
- `WhatsAppBusinessNumberService.toResolved` adds `provider` and `appId` **only** for a Gupshup row. A Meta number's credentials are the same object as before (`toStrictEqual` in the spec).
- **The proof Meta is unchanged** (`whatsapp-provider.router.spec.ts`, 56 tests): every interface method, for the env platform number (no credentials), a Meta number (no provider) and a number saying `'meta'`, reaches Meta with the same arguments, the same number of arguments and the same answer, and Gupshup is never touched. Meta's own 53 provider specs pass unchanged after its message bodies moved to `meta-payloads.ts`.

### §2 The Gupshup provider (`provider/gupshup-whatsapp.provider.ts`)

**Sends.** Text, interactive, media and templates are posted to `/partner/app/{appId}/v3/message` with the app token. They are built by the **same functions** as Meta's (`meta-payloads.ts`, moved out of the Meta provider), and a spec checks the JSON is byte for byte what Meta gets. The answer's id is **Gupshup's** message id; see §3 for why that matters.

**Failures keep WA-B's rules.** `GupshupError` carries the HTTP status in `response.status` and never a `code`, so `classifyFailure` reads:
- 5xx or 429: retry;
- any other 4xx: failed;
- **a timeout, or an accepted send with no id: uncertain, never sent again.**

**Templates.** These use Gupshup's own template API (`gupshup-template.ts` converts at the edge, so WA-B's service still speaks Meta's shape):
- **List** uses the paginated `/template/list` (pages from 1, 100 a page, the next only while a page is full), not the `/templates` list that stops on 14 Dec 2026.
- **Create** posts form fields. The example is the whole body with examples filled in; quick replies go as `QUICK_REPLY`.
- **Edit** is a `PUT` by Gupshup's id.
- A listed template carries Meta's id (`externalId`) as `id` and Gupshup's as `provider_template_id`. The examples per `{{n}}` are recovered from Gupshup's sample text where it lines up.
- `wa_message_templates.provider_template_id` stores Gupshup's id. Sync keeps it (`COALESCE`); submit stores it; an edit uses it before Meta's. On a Meta number it stays null and everything goes by Meta's id as before (Postgres spec, both routes).

**Media.**
- **Download** uses the event's file-manager URL, but only an `https` `gupshup.io` address; anything else, or no URL, falls back to the download-by-id endpoint. It sends the app token, keeps the 25 MB cap, and is never retried (Gupshup blocks an app's downloads for an hour after 20 bad requests).
- **Upload** is multipart to `/media` and returns a media id. No caller uses it yet; it's there for a send by id if links ever fail.
- `InboundWhatsAppMedia.url` is new. `WaMediaService` passes it only when there is one, so Meta's download call is unchanged (WA-A's spec still checks two arguments).

**Admin check.** `checkConnection` reads Gupshup's `/waba/info`.

### §3 The Gupshup webhook (`POST /api/v1/webhook/whatsapp/gupshup/:webhookKey`)

Three checks before anything in the body is used:
1. **The key** names a Gupshup number (or an open Gupshup setup).
2. **The secret header** `x-ally-webhook-secret` must equal that number's own random secret. It is compared in constant time. A missing, wrong or wiped secret gets a 403.
3. **The app:** a body whose `gs_app_id` names another app is answered and ignored.

A Meta number's key on this route gets a 403, and a Gupshup number's key on the Meta route gets a 403 too (it has no app secret).

Then `normaliseGupshupBody` (`util/gupshup-webhook.ts`) makes the body read like Meta's:
- **Each status's `id` becomes its `gs_id`.** That is Gupshup's message id, which our send stored; Meta's wamid is kept as `wamid`.
- Gupshup's millisecond timestamps become seconds.
- `set-callback`, `platform-event`, `billing-event` and `account-event` are dropped.

So WA-A's statuses, CR1's pricing, WA-B's template statuses and WA-C's quality pause all run unchanged. Messages go through Meta's parser (plus the file URL) and the **same queue**. The route's spec covers recorded text, voice note, image and button-tap events, each status, a failed send and a Gupshup-only failure (`4003`, `gs_id` only).

**A setup's first message connects the number.** Gupshup's APIs give the WhatsApp account id but not Meta's phone number id, which only arrives in a message's `metadata`. So while a setup waits, its webhook key belongs to the setup. The person's test message makes the number (`connectFromMessage` → `WhatsAppBusinessNumberService.connectGupshup`: a connected WhatsApp connector on the assistant, with the setup's encrypted app token, webhook key and secret), and that message is then answered like any other.

**Disconnect.** Removes Gupshup's subscriptions (best effort) and wipes the token **and** the webhook secret, so anything Gupshup still sends gets a 403.

### §4 `wa_number_setups` and its states (`setup/`)

**Migration `1992800000000-WhatsAppNumberProvider`, additive.** It adds:
- on `wa_business_numbers`:
  - `provider`, which defaults to `'meta'`, so every existing row is a Meta number;
  - `gupshup_app_id`, unique among live rows;
  - `webhook_secret_enc`;
  - a CHECK that a Gupshup row names its app;
- the table `wa_number_setups`, with one open setup per assistant;
- `wa_message_templates.provider_template_id`.

`setup-steps.ts` is the checklist as pure data:
- **Six steps:** business, number, display name, assistant, templates and payment.
- **Four states:** done, waiting, needs you and not yet.
- **A reason key per state**, which TEXTS-WA-G.md words, plus Meta's own reason where it gave one.
- Each route has its starting checklist.
- Gupshup and Meta events move the steps: go-live, the display name approved, rejected or deferred, the business review, template statuses.
- A done step only goes back when Meta reverses itself.

`WaSetupService`:
- `start` (or resume) and `saveProgress` keep the screen and the answers, so the person can leave and come back.
- `cancel` stops the setup.
- `openGupshupSignup`, on "Connect with Meta":
  1. makes the app (once), named from the setup's id only, so no organisation's name goes to Gupshup;
  2. gets its token, stored encrypted;
  3. subscribes v3 with our URL and secret (once);
  4. returns the sign-up link, never stored, made again only after 5 days.

  A Gupshup failure leaves "waiting", logs an error for Ally, and gives the screen a code, never Gupshup's words.
- `recordGupshupEvents` updates the checklist by app. On go-live it reads the account's id, number and name, and switches on business-scoped IDs.

**The setting:** `ASSISTANT_GUPSHUP_SETUP_ENABLED`, **off unless `true`, `1` or `on`** (`OPT_IN_SWITCHES`; the existing switches default to on). It also needs Ally's partner account configured. While it's off, no Gupshup setup starts and no sign-up link is made; the other two routes work, and numbers and setups already on Gupshup keep receiving their events.

No HTTP routes for the setup yet: they come with the screens, after the mock is approved.

### §5 The partner client (`provider/gupshup-partner.client.ts`)

| Call | What it does |
|---|---|
| `partnerToken` | Logs in with the email and client secret, then caches the token in memory for 23 hours. After a 401 it logs in once more |
| `createApp` | Turns template messaging on and Gupshup's own opt-in page off (WA-B's ledger is the only opt-in), and uses the optional wallet |
| `embedLink` | Gets the sign-up link |
| `appToken` | Gets the app's own token |
| `subscribeV3` | v3 only. The modes are MESSAGE, SENT, DELIVERED, READ, FAILED, TEMPLATE, ACCOUNT and OTHERS, not BILLING. Our secret goes in Gupshup's `meta` header field |
| `deleteSubscriptions` | Removes the app's webhook subscriptions |
| `appDetails` | Says whether the app has gone live |
| `wabaInfo` | Reads the WhatsApp account |
| `enableBusinessScopedIds` | Switches business-scoped IDs on |
| `walletBalance` | Reads the wallet's balance |

All are tested against recorded responses (`test/fixtures/gupshup/partner/`).

Settings (names only):
- `GUPSHUP_PARTNER_EMAIL` and `GUPSHUP_CLIENT_SECRET`;
- `GUPSHUP_WALLET_ID` and `GUPSHUP_PARTNER_BASE_URL` (both optional);
- `ASSISTANT_GUPSHUP_SETUP_ENABLED`.

All are in `.env.example` and the env validation. Per-number tokens and secrets are in the database, encrypted with the existing `WHATSAPP_CREDENTIALS_ENCRYPTION_KEY`.

### §6 The guided setup screens (part 2)

**Where:** Share → On WhatsApp → "Connect a WhatsApp number" opens the setup in a full-width sheet (`sections/whatsapp/WhatsAppSetup.tsx`), in place of the classic Meta flow. An unfinished setup shows "Setting up WhatsApp · Continue setting up" instead. The classic flow is kept only for "Finish" on a manual number still waiting for Meta's webhook.

**Texts:** `copy/waG.ts` is generated, with TEXTS-WA-G.md, from the approved mock by `docs/agents-v2/wa-g/texts.mjs` (which also runs prettier). Edit the mock's `T`, then run `node docs/agents-v2/wa-g/texts.mjs`; never edit `waG.ts`.

**The six changes at approval, in code:**
1. Coexistence: the 13-day line and the version line; "3 months" and "profile photo" dropped (Meta's docs don't say them). Sources in TEXTS-WA-G.md.
2. "Ask Ally": the team line once, above the list; rows show only state and time.
3. Payment: `not_needed_now` until connected; then `through_ally` on the Gupshup route ("Included through Ally. Nothing to add."), `add_payment_method` on an own app, `ally_team` when Ally set it up. Never Done before connected (`setup-steps.ts`, `numberConnected(…, route)`).
4. "Saved. You can leave and come back." in the header only.
5. No Skip on question 1.
6. "Step 1 of 3", "2 of 3", "3 of 3" (each route's own screens); none from the checklist on.

**Resuming on every screen:** every screen is saved on the server as it is reached (`PATCH …/setup/progress`, with question 1's answer). For that, a setup now starts with **no route** ("Start"), and question 2 sets it (`wa_number_setups.route` is nullable; `initialSteps(null)` is all "not yet"). Reopening the sheet, or the page, lands on the saved screen (`resumeScreen`). The four own-app details are never saved: they go straight to Meta's check.

**The routes:**
- *Gupshup* (only with `ASSISTANT_GUPSHUP_SETUP_ENABLED` and the partner account): "Connect with Meta" opens a window in the click (so it isn't blocked as a pop-up), then points it at Gupshup's sign-up link.
- *Own Meta app*: four details one at a time, then `POST …/setup/own-app` (the existing manual connect, owner-only), then the callback URL and verify token to paste.
- *Ask Ally*: number, a call time and a note → `POST …/setup/ask-ally`, kept on the setup for staff, and one Slack message naming the assistant and call time, **never the number**.

**Seeing the number answer, any route:** reading the setup checks for an inbound WhatsApp message to any of the assistant's numbers since the setup began; one marks it connected (`firstMessageSince`). This is how the Test it step ticks on the own-app and Ask Ally routes.

**API** (`v1/chatbots/:id/whatsapp/setup`): `GET` (viewer), `POST` start, `PATCH progress`, `POST gupshup/connect-link`, `POST own-app`, `POST ask-ally`, `DELETE` (editor on the route, narrowed to owners in the service, as connecting a number already is). `gupshup/connect-link`, not `signup`: the custom-login guard refuses any route with "signup" in it.

**Design:** the v2 `Button` and `Input` (the Good Bots design-system guard allows no new raw `<input>` and ratchets raw `<button>`; the older shared-component ratchet this note first named is retired), with the setup's CSS keeping the mock's choice cards, chips and 48px tap height; the admin skin's tokens; the setup brings its own dark values (Carbon Gray 100, as the app shell's dark mode), since the v2 skin has none. Reduced motion turns off the screen slide and the waiting pulse.

**One change from the mock:** "It's connected" has Back as well (the brief puts Back on every screen), so the checklist with the name still waiting can be reached again.

### §7 Ally admins' view (brief §3)

Assistants admin → Channels & numbers:
- **"WhatsApp setups"** above the numbers (`WhatsAppBot/SetupsAdmin.tsx`): every setup in progress or ended in the last 30 days, with the assistant, route, the step it waits on (needs you first, then waiting) and since when, its status, what "Ask Ally" sent, and Gupshup's last error (`GET v1/whatsapp/setups`, platform admins only).
- **The Gupshup wallet** ("Show balance", read on demand through a Gupshup number: `GET v1/whatsapp/setups/wallet/:numberId`). Gupshup's wallet is one per partner, so one balance.
- **Each number shows its provider** (Meta or Gupshup). Disconnect works for both (part 1 removes Gupshup's subscription and wipes the secret); reconnecting is a new setup.

## Code map

ally-be (`ally-be/src/` unless marked):

| Where | What |
|---|---|
| `whatsapp/type/whatsapp-provider.interface.ts` | `provider` and `appId` on the credentials; `WaProviderName`; `media.url`; `uploadMedia`; `providerTemplateId` on `createTemplate` |
| `whatsapp/provider/meta-payloads.ts` | The message bodies both providers send |
| `whatsapp/provider/meta-whatsapp.provider.ts` | Uses `meta-payloads.ts`; no change in behaviour |
| `whatsapp/provider/whatsapp-provider.router.ts` | The router |
| `whatsapp/provider/gupshup-whatsapp.provider.ts`, `gupshup-error.ts`, `gupshup-template.ts` | The Gupshup provider |
| `whatsapp/provider/gupshup-partner.client.ts` | The partner calls |
| `whatsapp/util/gupshup-webhook.ts` | `normaliseGupshupBody`, `parseGupshupSetupEvents`, `gupshupAppIdOf` |
| `whatsapp/controller/whatsapp-webhook.controller.ts` | `receiveGupshup` (the three Meta routes untouched) |
| `whatsapp/service/whatsapp-business-number.service.ts` | `toResolved`, `webhookSecretFor`, `connectGupshup`, the Gupshup wipe |
| `whatsapp/entity/wa-business-number.entity.ts`, `enum/whatsapp.enum.ts` | The new columns; `WaBusinessNumberSource.GUPSHUP` |
| `whatsapp/setup/setup-steps.ts`, `wa-setup.service.ts` | The checklist and the setup |
| `whatsapp/outbound/templates/message-templates.service.ts` | `provider_template_id` |
| `whatsapp/service/wa-media.service.ts` | Passes `media.url` when there is one |
| `whatsapp/wa-g-copy.ts`, `wa-a-copy.ts` | The `4003` line, read after Meta's |
| `chatbot/safety/switches.ts` | `OPT_IN_SWITCHES`, `optInSwitchOn` |
| `config/config.service.ts`, `config/env.validation.ts`, `.env.example` | The Gupshup settings |
| `database/migrations/1992800000000-WhatsAppNumberProvider.ts` | The migration |
| `whatsapp/test/fixtures/gupshup/` | Recorded v3 events and partner answers (made-up ids) |

Part 2, ally-be: `whatsapp/setup/wa-setup.controller.ts` (`WaSetupController`, `WaSetupAdminController`), `whatsapp/dto/setup.dto.ts`, `wa-setup.service.ts` (`connectOwnApp`, `askAlly`, `adminList`, `firstMessageSince`, start without a route), `setup-steps.ts` (`ownAppConnected`, payment rules), `whatsapp-business-number.service.ts` (`gupshupWallet`, `provider` on the view), `chatbot/access/staff-access-matrix.ts` (the setup's GET), the custom-login snapshot (two admin routes).

Part 2, ally-web (`apps/ally-admin-dashboard/`): `src/api/whatsappSetup.ts`; `src/pages/AssistantHome/sections/whatsapp/WhatsAppSetup.tsx`, `waSetup.css`; `copy/waG.ts` (generated); `sections/PeopleLists.tsx` (Connect and Continue); `src/pages/WhatsAppBot/SetupsAdmin.tsx`, `ConnectorsTab.tsx`, `NumberTab.tsx` (provider); `src/types/whatsappBot.ts`; `e2e/waSetup.e2e.ts`, `waSetup.fixture.ts`; `src/pages/WhatsAppBot/__tests__/SetupsAdmin.test.tsx`.

Docs: `TEXTS-WA-G.md`, `wa-g/texts.mjs`, `wa-g/mock/` (the mock and its shots), `wa-g/screens/` (48 shots of the built screens).

## Decisions

- **The provider comes from the number's credentials, not from injection.** Every call already took the credentials, so a router at the one injection token changes nothing for the callers or for Meta.
- **`gs_id` goes where the existing code looks.** One function at the Gupshup route, instead of teaching four recorders about Gupshup.
- **A setup keeps its own webhook key until the number exists.** Gupshup gives no API for Meta's phone number id, so the first message makes the number. It is also the brief's "test message ticks the step".
- **The Gupshup app's name comes from the setup's id**, so no organisation's name is sent to Gupshup.
- **The opt-in setting defaults to off**, unlike every other switch, because this one waits on an approval outside our code.
- **One setting, not two.** The findings proposed `ASSISTANT_GUPSHUP_ENABLED` to make Gupshup sends wait. Not built: numbers only exist on Gupshup once the setup is switched on, and a send kill switch for one provider would have to be a new rule in WA-B's engine. Ask if you want it.
- **Payment on the Gupshup route reads "Ally pays, nothing to add".** That follows the findings, but **who pays is still your decision**. The text is flagged in TEXTS-WA-G.md.

## How to test

1. **Unit specs** (no database):
   `cd ally-be && npx jest src/whatsapp/provider src/whatsapp/util src/whatsapp/controller src/whatsapp/setup/test/setup-steps.spec.ts src/whatsapp/service src/whatsapp/test`
2. **Postgres specs** on a fresh scratch database (its name must end in `_wag`, `_test` and so on; the specs make their own tables):
   ```bash
   TZ=UTC CHATBOT_STORE_TEST_DB=postgres://postgres@localhost:5479/ally_wag \
     npx jest --runInBand src/whatsapp/setup src/whatsapp/outbound/test/message-templates-gupshup.pg.spec.ts
   ```
   Don't point it at a database with other data: these specs drop and create `wa_business_numbers`, `wa_message_templates`, `wa_number_setups` and `chatbots`.
3. **The mock:** open `docs/agents-v2/wa-g/mock/setup.html`. The reviewer bar (bottom left) jumps to any screen, switches the Gupshup setting on and off, and steps the checklist through what Meta and Gupshup can say.
4. **Web unit tests** (Node 22): `cd ally-web && npx vitest run apps/ally-admin-dashboard/src/pages/AssistantHome apps/ally-admin-dashboard/src/pages/WhatsAppBot --config apps/ally-admin-dashboard/vite.config.ts`
5. **Playwright** (Node 22), against a dev server of your own: the config's `webServer` uses :8081, the Docker admin's port, and a second Vite server's live reload shadows it. I ran the admin with a temporary config on **:8096 with HMR off**, then `E2E_BASE_URL=http://localhost:8096 npx playwright test -c apps/ally-admin-dashboard/playwright.config.ts waSetup`. The run writes review shots to `docs/agents-v2/wa-g/screens/`; no baselines are compared (baselines are made in the Playwright Docker image, `e2e/README.md`).

## Results (3 Dec, part 2)

- Playwright `waSetup.e2e.ts`: **68 passed** (desktop 1440 and phone 390): every screen light and dark, resumed from the server and checked with axe (the setup's own markup; in light also the whole page); question 1 with no Skip and the coexistence lines; Gupshup closed; Ask Ally; payment never Done before connected; own app (and Meta's refusal); Connect with Meta (and Gupshup failing); leaving and coming back; reduced motion.
- **Found in dark mode, not WA-G's:** axe on the whole page in dark reports colour contrast on the assistant home's classic outlined buttons (`border-primary-500`) behind the sheet. Worth a ticket; the dark runs therefore check the setup alone.
- Web unit tests: AssistantHome, WhatsAppBot and AssistantsAdmin, 53 files, **1,389 passed**; the admin typecheck; ESLint and Prettier clean on every changed file.
- ally-be: the WhatsApp, billing, staff access and AppModule suites, 57 suites, **1,168 passed**; Postgres on `ally_wag`: setup 42 and templates 5, **47 passed**; `tsc` and ESLint clean.
- Two bugs found by the new tests and fixed: a new "Ask Ally" setup was saved as "started" (its status now follows its steps); switching an open setup to Gupshup left it without a webhook secret.

## Results (3 Dec, part 1)

- New specs: router 56, Gupshup provider 31, partner client 15, webhook normaliser 18, webhook route 23, checklist 13, number service 8, failure lines 4, inbound media 1 more. Postgres on `ally_wag`: setup 21, templates on both routes 5 (3 on a Gupshup number, 2 on a Meta number).
- The WhatsApp, billing, staff access and AppModule suites: 57 suites, 1,158 tests passed.
- The full ally-be suite as CI runs it: 1,515 suites, 22,840 tests passed, 0 failed.
- `tsc --noEmit` clean; ESLint clean on every changed file.

## Open questions and later

0. **Before the first live Gupshup number: a switch to pause Gupshup sends** (Shehbaz, 3 Dec: not now, but needed then). It would be a rule in WA-B's send engine that holds a Gupshup number's sends queued, like `ASSISTANT_OUTBOUND_ENABLED`, plus the same for replies.

1. **For Gupshup, from the findings:**
   - Is the send's id always the status `gs_id`? Everything in §3 rests on it. **Check on the first live send.**
   - Does the file-manager URL need the app token? Which download limit is right?
   - The v3 typing indicator.
   - Does `/token` work on an app before it goes live? `openGupshupSignup` asks for it before the sign-up, to subscribe.
   - The subscription's `modes` format: comma-separated is assumed.
   - Is there an API that gives Meta's phone number id? If so, the number could be connected at go-live instead of at the first message.
2. **Who pays for Gupshup messages.** This decides the payment step's text and CR1's cost ledger. Gupshup's own fee isn't added to CR1's ledger yet: it waits on our partner price.
3. **"Get from Meta" → "Get from WhatsApp"** on WA-B's templates screen, for both routes. Proposed; not changed.
4. **Ally admins' view (brief §3):** route, status, waiting step, wallet balance. After the mock.
5. **The Context Library** wasn't reachable (no `context-library` MCP at the monorepo root), so no codes are cited for the texts or the states.
6. **Postgres 16 locally against 14 in production.** The migration uses only plain DDL, and runs on the Docker stack's 14 when it next picks up this branch.
