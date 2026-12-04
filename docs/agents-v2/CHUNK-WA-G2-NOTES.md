# WA-G2 notes: an organisation's own Gupshup account

Brief: `chunk-wa-g2.md`. Findings and decisions: the WA-G2 sections of `WA-G-FINDINGS.md`. Texts: `TEXTS-WA-G2.md` (approved 4 Dec 2026, with five changes). Mock: `wa-g2/mock/setup.html`. Screens as built: `wa-g2/screens/`. PR: `PR-WA-G2.md`.

## What was decided (4 Dec 2026)

- **Step 0 approved, with the order changed.** The client's own key is the route now (`gupshup_own`). Linking their app to Ally's partner account (WA-G's route, unchanged code) is the better long-term route but needs Ally's partner account, which waits on Meta's App Review like WA-G. **Linking is a later upgrade: not built.** What it would take is in "Later" below.
- **Webhook:** Gupshup's self-serve API does have `POST /wa/app/{appId}/subscription` (a hidden reference page). Ally registers its own v3 subscription with the secret header. If Gupshup refuses the call (404 or 405), the setup shows the URL to paste in Gupshup's dashboard, with the number's unguessable key in the path.
- **Credentials:** both the static API key and the Customer Secret (24-hour tokens, refreshed an hour early). Stored encrypted, entered by the owner, never logged. Ally admins get a Slack alert 14 days before the secret's expiry date, and again when it has expired.
- **§3:** the owner confirms nothing else answers the number; Ally removes another subscription only after an explicit yes, by its id.
- **Disconnect, both Gupshup routes:** removes only Ally's subscription, by its id. Before WA-G2 it removed every subscription on the app.

## Code map

ally-be (`src/whatsapp/`):

| File | What |
|---|---|
| `provider/gupshup-whatsapp.provider.ts` | The same provider for both routes. `route(creds)` picks the partner API or the self-serve API (`api.gupshup.io`, `/wa/app/{appId}/v3/msg`, `apikey` or `Bearer`). Own accounts: templates listed (pages from 0), never made or changed here; no file upload (sends go by link, as WA-A's); media download by the event's `url`; check by `business/profile` |
| `provider/gupshup-self-serve.client.ts` | Everything else on an own account: mint a token, the app's profile, subscriptions (list, add v3, delete one by id), approved templates, the blocked list |
| `provider/gupshup-own-auth.service.ts` | The credential a call is signed with. API key as it is; a Customer Secret mints a token under a Postgres advisory lock (at most one mint across instances; Gupshup allows 3 live tokens per app), stored encrypted on the row. `verify()` is "Check with Gupshup" and maps refusals to the screen's codes |
| `provider/gupshup-error.ts` | Also redacts exact values (a self-serve key looks like nothing the patterns catch) |
| `provider/gupshup-partner.client.ts` | `deleteSubscription(appId, token, id)` replaces `deleteSubscriptions` (the whole list) |
| `provider/whatsapp-provider.router.ts` | `gupshup_own` goes to the Gupshup provider |
| `setup/setup-steps.ts` | Route `gupshup_own`; reasons `own_gupshup_details`, `already_live`, `paid_by_gupshup`; `gupshupOwnLinked()` |
| `setup/wa-setup.service.ts` | `checkGupshupOwn`, `gupshupOwnWebhooks`, `removeGupshupOwnWebhook`, `connectGupshupOwn`, `importBlocked`; cancel and the partner route keep and remove only Ally's subscription id; `gupshupOwnAvailable()` |
| `setup/wa-setup.controller.ts` | `POST gupshup-own/check`, `GET gupshup-own/webhooks`, `POST gupshup-own/webhooks/remove`, `POST gupshup-own/connect`; GET also says `gupshupOwnAvailable` |
| `controller/whatsapp-webhook.controller.ts` | Same `gupshup/:webhookKey` route. Own accounts: the URL key is the secret; a header that's present must be right; once Gupshup has sent it (`webhook_header_seen_at`) it is required; the body must name the number's app; no WhatsApp fee recorded |
| `service/whatsapp-business-number.service.ts` | Credentials for `gupshup_own`; `connectGupshup({ own, subscriptionId })`; disconnect by id; `replaceGupshupCredential`; `alertGupshupSecretExpiry` (daily, `whatsapp-gupshup-secret-expiry`); `markWebhookHeaderSeen` |
| `controller/whatsapp-business-number.controller.ts` | `POST v1/whatsapp/numbers/:id/gupshup-key` (owners and platform admins) |
| `wa-g2-copy.ts` | The two Slack lines |
| `database/migrations/1993720000000-WhatsAppGupshupOwn.ts` | Additive: provider and route `gupshup_own`; `gupshup_auth`, secret expiry and alert, the token and its expiry, `gupshup_subscription_id`, `webhook_header_seen_at`, `subscribe_mode`; the setups' app-id index now covers open setups only (a stopped setup lets go of its app) |

Switch: `ASSISTANT_GUPSHUP_OWN_SETUP_ENABLED` (`OPT_IN_SWITCHES.gupshupOwnSetup`, off unless `true`/`1`/`on`). Config: `GUPSHUP_SELF_SERVE_BASE_URL` (optional, default `https://api.gupshup.io`). Turning the switch off stops new setups; connected numbers keep working.

ally-web (`apps/ally-admin-dashboard/src/`): `pages/AssistantHome/sections/whatsapp/GupshupOwnSetup.tsx` (the five screens, `ReplaceGupshupKey`, `gupshupSecretWarning`), `WhatsAppSetup.tsx` (the route wired in; resume), `sections/PeopleLists.tsx` (warning and Replace on Share → WhatsApp), `api/whatsappSetup.ts`, `copy/waG2.ts` (generated), `WhatsAppBot/SetupsAdmin.tsx` and `NumberTab.tsx` (route and provider names).

## Decisions made while building

1. **One provider, two routes.** Only base URL, paths and the credential header differ, so `GupshupWhatsAppProvider` gained `route(creds)` rather than a second class. The partner route is unchanged and its tests are untouched except the delete-by-id fix.
2. **Tokens are stored, not just cached in memory.** Restarts and several instances would otherwise mint a token each; Gupshup allows three live per app. The advisory lock is per row; the test runs three callers at once and sees one mint.
3. **The number is connected by its first message,** as on WA-G's route: v3 events carry Meta's `phone_number_id`, which the self-serve API documents nowhere else.
4. **Webhook authentication on own accounts** (approved): the URL key is the secret, the header is checked when present and required once seen, the app id is required, the phone number id must match. The `meta` header field isn't on the self-serve page, so whether Gupshup honours it is checked live; the number upgrades itself the first time it does.
5. **Fees:** the controller doesn't call the pricing recorder for `gupshup_own`, so no WhatsApp fee lands in CR1's ledger; AI usage is recorded as for any assistant.
6. **Blocked people** (`/user/blocklist`) become `opted_out` contacts on the number when it connects, through WA-B's ledger (`recordKeyword(…, 'opt_out')`). Gupshup's self-serve API has no opt-out list, only blocks; the screen says what we import.
7. **The key never stays in the page.** It is sent once with "Check with Gupshup", then cleared; an unchecked setup resumes on the App ID. The webhook URL (its key is a secret) is returned only by the owner-only Connect call, never in the setup view.
8. **Templates** are listed from their account; the WA-B templates screen's "create" on an own-account number gets a plain error ("made and changed in the organisation's own Gupshup account"). Changing that screen is a follow-up.
9. **Replacing the key updates the whole account** (approved 4 Dec): every live own-account number holding the same stored credential as the one replaced. The new credential is checked with Gupshup on each number's own app first, and a number whose app Gupshup refuses is left as it was (logged). Comparing stored credentials is how "the same account" is known: Ally stores no Gupshup account id.
10. **Expiry date** is what the owner types (Gupshup shows it), stored as the end of that day UTC and shown in UTC, so it never moves a day.

## How to test

```bash
cd ally-be
npm test -- src/whatsapp src/billing src/chatbot src/app --forceExit      # 189 suites
# Postgres (scratch databases on the Docker Postgres, :5477):
#   ally_wag2_test  — stub-style specs (they drop and recreate their tables)
#   ally_wag2_fresh — migrated to the full schema (npm run build; DB_* env; npm run migration:run)
TZ=UTC CHATBOT_STORE_TEST_DB=postgres://postgres:<pw>@localhost:5477/ally_wag2_test \
  npx jest src/whatsapp/setup/test src/whatsapp/outbound/test/message-templates-gupshup.pg.spec.ts
cd ../ally-web
npx vitest run --config apps/ally-admin-dashboard/vite.config.ts
E2E_BASE_URL=http://127.0.0.1:8096 npx playwright test e2e/waSetupGupshupOwn.e2e.ts e2e/waSetup.e2e.ts
```

Results: ally-be 189 suites, 3,094 tests; Postgres: setup 30, own setup 22, Gupshup templates 5 + the rest (73); the full-schema Postgres specs as on master. ally-web: 824 files, 12,604 tests; Playwright 12 (WA-G2) + 68 (WA-G), axe clean. The Playwright run used a temporary Vite server on 127.0.0.1:8096 with live reload off (config deleted after), so the Docker admin on :8081 was never shadowed.

**Pre-existing, not WA-G2:** on a fully migrated scratch database, `backfill-check`, `dashboard-parity` and `erasure` (shared store) fail the same 5 tests on master as on this branch; `first-uses` and `plans` pass alone on a fresh database and fail only after other suites have left data behind. `npm run format:check` lists 49 files on master, none of WA-G2's.

## What to ask the client (no keys)

For each number: its Gupshup **App ID**, which assistant it should use, whether anything else answers it today (another bot, a CRM, an agent tool) and whether that should stop, and which templates they use. They should **make a Customer Secret** (Dashboard → Generate Account Secret) rather than use an API key: keys stop on 31 March 2027. They enter it themselves on Ally's setup screen, never by email or chat. A Customer Secret is account-wide, so it reaches every app on their account; say so.

## Later (not built)

- **Linking to Ally's partner account**, once it exists: a "Link your app" step (the client pastes Ally's Partner Linking Token in gupshup.ai, Ally approves by `decideapplinkrequest`, or they give an App Linking Token), then WA-G's route unchanged. A linked app can't mint Customer App Tokens, so the number's provider moves from `gupshup_own` to `gupshup` and its key is wiped. Ask Gupshup first whose wallet pays after linking.
- WA-B's templates screen: hide "create" for own-account numbers, or link to Gupshup.
- A pause-sends switch for Gupshup (WA-G's open item) covers own accounts too.

## Open questions

1. Is SF1 (the safety floor) merged? Not on master at PR time. The route stays off (`ASSISTANT_GUPSHUP_OWN_SETUP_ENABLED`) until it is deployed; rebase on it before turning it on.
2. The things to verify live (`WA-G-FINDINGS.md`, "WA-G2 decisions"): the v3 send's answer, list and delete subscriptions, whether `meta` headers arrive, `business/profile`'s real fields, the token on every call, Failed statuses without a FAILED mode, the blocked list's shape.
3. Texts and screens: approved 4 Dec 2026 with five changes (`TEXTS-WA-G2.md`, "Changes at approval"), including WA-G's `q2.sub` ("All four…"). Questions 1 and 2 still say "of 3" (the route isn't chosen yet), while this route's screens count "3 of 6" to "6 of 6".
